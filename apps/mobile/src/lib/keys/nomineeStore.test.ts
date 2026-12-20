import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";
import { fromBase64, toBase64, randomBytes } from "./bytes";
import { generateDocKey, generateVaultKey, generateIdentityKeyPair } from "./vaultKeys";
import { wrapDocKey } from "./docCrypto";
import {
  configureNomineeStore, inviteNominee, listNominees, markVerified, safetyCodeFor, shareDocWithNominee, reboxForNewVersion,
  flushPendingBoxes, sendYearlyCheck, checkStatus, acceptInvite, myNomineeships, answerYearlyChecks, openReleasedBoxes,
  rotateNomineeKeys, NomineeNotReadyError, InviteError, OwnerKeyUnpinnedError, OwnerKeyChangedError, KEY_PREFIX, NOMINEE_ITEM,
  type NomineeBackend, type NomineeRow, type BoxRow, type CheckRow, type NomineeStatus,
} from "./nomineeStore";

const OWNER = "owner-1", NOM = "nom-1", NOM2 = "nom-2";
const MATRIX = new Set(["invited>removed", "accepted>verified", "accepted>removed", "verified>removed", "verified>key_changed", "key_changed>verified", "key_changed>removed"]);

/** In-memory server that enforces the rules of migrations 0034 and 0035. */
class FakeDb {
  nominees = new Map<string, NomineeRow & { invite_code_hash: string }>();
  boxes: BoxRow[] = [];
  checks: CheckRow[] = [];
  docs = new Map<string, string>(); // owner|doc|version -> wrapped_key
  kits = new Map<string, string>(); // owner -> vault_kits.identity_public_key (base64)
  fail = { insertBox: false };
  as(uid: string): NomineeBackend {
    const db = this;
    const err = (code: string) => Object.assign(new Error(code), { code });
    const strip = (n: any): NomineeRow => { const { invite_code_hash, ...r } = n; return r; };
    return {
      userId: async () => uid,
      insertNominee: async (r) => {
        if (r.owner_id !== uid || !/^[0-9a-f]{64}$/.test(r.invite_code_hash)) throw err("42501");
        if (!r.owner_identity_pub) throw err("23502");
        if (r.owner_identity_pub.length !== 44 || db.kits.get(r.owner_id) !== r.owner_identity_pub) throw err("23514");
        if ([...db.nominees.values()].some((n) => n.invite_code_hash === r.invite_code_hash)) throw err("23505");
        db.nominees.set(r.id, { ...r, status: "invited", nominee_user_id: null, nominee_box_pub: null, nominee_sign_pub: null, key_version: 0, released_at: null, created_at: "2026-01-01T00:00:00Z" });
      },
      fetchNominees: async () => [...db.nominees.values()].filter((n) => n.owner_id === uid || n.nominee_user_id === uid).map(strip),
      setStatus: async (id, to) => {
        const n = db.nominees.get(id);
        if (!n || n.owner_id !== uid) throw err("P0002");
        if (!MATRIX.has(`${n.status}>${to}`)) throw err("23514");
        n.status = to;
      },
      acceptInvite: async (code, b, s) => {
        const n = [...db.nominees.values()].find((x) => x.invite_code_hash === bytesToHex(sha256(utf8ToBytes(code))));
        if (!n || n.status !== "invited" || n.nominee_user_id || b.length !== 44 || s.length !== 44) throw err("P0002");
        if (n.owner_id === uid) throw err("23514");
        Object.assign(n, { nominee_user_id: uid, nominee_box_pub: b, nominee_sign_pub: s, key_version: 1, status: "accepted" });
        return n.id;
      },
      changeKeys: async (b, s) => {
        let c = 0;
        for (const n of db.nominees.values()) {
          if (n.nominee_user_id === uid && ["accepted", "verified", "key_changed"].includes(n.status) && (n.nominee_box_pub !== b || n.nominee_sign_pub !== s)) {
            Object.assign(n, { nominee_box_pub: b, nominee_sign_pub: s, key_version: n.key_version + 1, status: "key_changed" }); c++;
          }
        }
        return c;
      },
      answerCheck: async (cid, sig) => {
        const c = db.checks.find((x) => x.challenge_id === cid);
        const n = c && db.nominees.get(c.nominee_id);
        if (!c || c.reply_sig || !n || n.nominee_user_id !== uid || sig.length !== 88) throw err("P0002");
        c.reply_sig = sig; c.replied_at = new Date(db.now).toISOString();
      },
      insertBox: async (r) => {
        if (db.fail.insertBox) throw new Error("offline");
        const n = db.nominees.get(r.nominee_id);
        if (r.owner_id !== uid || !n || n.owner_id !== uid || !["accepted", "verified"].includes(n.status) || n.key_version !== r.key_version) throw err("42501");
        if (!db.docs.has(`${uid}|${r.doc_id}|${r.doc_version}`)) throw err("23503");
        if (r.box.length !== 140 || r.owner_sig.length !== 88) throw err("23514");
        if (db.boxes.some((b) => b.nominee_id === r.nominee_id && b.doc_id === r.doc_id && b.doc_version === r.doc_version && b.key_version === r.key_version)) throw err("23505");
        db.boxes.push({ ...r });
      },
      fetchBoxes: async (q) => db.boxes.filter((b) => {
        if (q.nomineeId && b.nominee_id !== q.nomineeId) return false;
        if (q.docId && b.doc_id !== q.docId) return false;
        const n = db.nominees.get(b.nominee_id)!;
        return b.owner_id === uid || (n.nominee_user_id === uid && n.released_at !== null && n.status !== "removed");
      }),
      fetchDocRow: async (d, v) => { const w = db.docs.get(`${uid}|${d}|${v}`); return w ? { wrapped_key: w } : null; },
      insertCheck: async (r) => { if (r.owner_id !== uid) throw err("42501"); db.checks.push({ ...r, reply_sig: null, replied_at: null }); },
      fetchChecks: async (q) => db.checks.filter((c) => (!q.nomineeId || c.nominee_id === q.nomineeId) && (c.owner_id === uid || db.nominees.get(c.nominee_id)!.nominee_user_id === uid)),
    };
  }
  now = Date.parse("2026-06-01T00:00:00Z");
  release(id: string) { this.nominees.get(id)!.released_at = "2026-05-01T00:00:00Z"; }
}

const mem = () => { const m = new Map<string, string>(); return { m, s: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } }; };
const kmem = () => { const m = new Map<string, string>(); return { m, k: { setLocalLocked: async (k: string, v: string) => { m.set(k, v); }, getLocalLocked: async (k: string) => m.get(k) ?? null, deleteItem: async (k: string) => { m.delete(k); } } }; };

let db: FakeDb, vaultKey: Uint8Array, identity: ReturnType<typeof generateIdentityKeyPair>;
let ownerStore: ReturnType<typeof mem>, nomStore: ReturnType<typeof mem>, nomKs: ReturnType<typeof kmem>;
const ownerKs = kmem();
const docKeys = new Map<string, Uint8Array>();
let pinProvider: (() => Uint8Array | null) | null = null; // null = the store's default (reads the row column)

function asOwner() { configureNomineeStore({ backend: db.as(OWNER), storage: ownerStore.s, keystore: ownerKs.k, clock: () => db.now, getSecrets: async () => ({ vaultKey: vaultKey.slice(), identitySeed: identity.seed.slice() }) }); }
function asNominee(uid = NOM) { configureNomineeStore({ backend: db.as(uid), storage: nomStore.s, keystore: nomKs.k, clock: () => db.now, ...(pinProvider ? { getOwnerIdentityPub: async () => pinProvider!() } : {}) }); }
function addDoc(docId: string, version: number) {
  const dk = generateDocKey(); docKeys.set(`${docId}|${version}`, dk);
  db.docs.set(`${OWNER}|${docId}|${version}`, toBase64(wrapDocKey(vaultKey, dk, { docId, version })));
}
/** Owner invites, nominee accepts. Returns the nominee id. */
async function invited(pin?: () => Uint8Array | null) {
  if (pin) pinProvider = pin;
  asOwner(); const inv = await inviteNominee({ name: "Asha", phone: "+91 98765 43210", relation: "Sister" });
  asNominee(); const { nomineeId } = await acceptInvite(inv.inviteCode);
  asOwner(); return nomineeId;
}

beforeEach(() => {
  configureNomineeStore(null);
  db = new FakeDb(); vaultKey = generateVaultKey(); identity = generateIdentityKeyPair();
  ownerStore = mem(); nomStore = mem(); nomKs = kmem(); docKeys.clear(); pinProvider = null;
  db.kits.set(OWNER, toBase64(identity.publicKey));
});

test("invite shows a code once and the server holds only its sha256", async () => {
  asOwner();
  const { nomineeId, inviteCode } = await inviteNominee({ name: "Asha", phone: "+919876543210", relation: "Sister" });
  assert.match(inviteCode, /^([0-9A-Z]{4}-){6}[0-9A-Z]{2}$/);
  const row = db.nominees.get(nomineeId)!;
  assert.equal(row.invite_code_hash, bytesToHex(sha256(utf8ToBytes(inviteCode.replace(/-/g, "")))));
  assert.ok(!JSON.stringify([...db.nominees.values()]).includes(inviteCode.replace(/-/g, "")));
  assert.ok([...ownerStore.m.values()].every((v) => !v.includes(inviteCode.replace(/-/g, ""))));
  const list = await listNominees();
  assert.equal(list.length, 1);
  assert.ok(!("invite_code_hash" in list[0]));
  await assert.rejects(inviteNominee({ name: "x", phone: "12345", relation: "y" }), { name: "NomineeInputError" });
});

test("accept: lowercase and hyphen-free code works, keys land in the keystore, a second use fails", async () => {
  asOwner(); const inv = await inviteNominee({ name: "A", phone: "+919876543210", relation: "r" });
  asNominee(); const r = await acceptInvite(inv.inviteCode.toLowerCase().replace(/-/g, " "));
  assert.equal(db.nominees.get(r.nomineeId)!.status, "accepted");
  assert.equal(fromBase64(nomKs.m.get(NOMINEE_ITEM)!).length, 64);
  assert.ok(![...nomStore.m.values()].some((v) => v.includes(nomKs.m.get(NOMINEE_ITEM)!)));
  await assert.rejects(acceptInvite(inv.inviteCode), InviteError);
  await assert.rejects(acceptInvite("short"), InviteError);
  assert.equal((await myNomineeships()).length, 1);
});

test("failed accept leaves no keys behind", async () => {
  asNominee();
  await assert.rejects(acceptInvite("ABCD-EFGH-JKMN-PQRS-TVWX-YZ01-23"), InviteError);
  assert.equal(nomKs.m.size, 0);
});

test("share is refused for invited, key_changed and removed nominees", async () => {
  asOwner(); addDoc("d1", 1);
  const inv = await inviteNominee({ name: "A", phone: "+919876543210", relation: "r" });
  await assert.rejects(shareDocWithNominee({ nomineeId: inv.nomineeId, docId: "d1", version: 1 }), (e: any) => e instanceof NomineeNotReadyError && e.status === "invited");
  const id = await invited(); // second nominee, accepted via a different phone store
  void id;
  asOwner();
  const n = (await listNominees()).find((x) => x.status === "accepted")!;
  db.nominees.get(n.id)!.status = "key_changed";
  await assert.rejects(shareDocWithNominee({ nomineeId: n.id, docId: "d1", version: 1 }), (e: any) => e.status === "key_changed");
  db.nominees.get(n.id)!.status = "removed";
  await assert.rejects(shareDocWithNominee({ nomineeId: n.id, docId: "d1", version: 1 }), (e: any) => e.status === "removed");
  assert.equal(db.boxes.length, 0);
});

test("markVerified calls the server only when the codes matched; safety code matches on both sides", async () => {
  const id = await invited();
  assert.equal(await markVerified(id, false), false);
  assert.equal(db.nominees.get(id)!.status, "accepted");
  const n = (await listNominees())[0];
  const sc = await safetyCodeFor(n);
  assert.equal(sc.words.length, 4);
  assert.equal(await markVerified(id, true), true);
  assert.equal(db.nominees.get(id)!.status, "verified");
});

test("unverified flag is set when sharing before verification, clear after", async () => {
  const id = await invited(); addDoc("d1", 1); addDoc("d2", 1);
  assert.deepEqual(await shareDocWithNominee({ nomineeId: id, docId: "d1", version: 1 }), { created: true, unverifiedAtShare: true });
  await markVerified(id, true);
  assert.deepEqual(await shareDocWithNominee({ nomineeId: id, docId: "d2", version: 1 }), { created: true, unverifiedAtShare: false });
  assert.deepEqual(db.boxes.map((b) => b.unverified_at_share), [true, false]);
  assert.deepEqual(await shareDocWithNominee({ nomineeId: id, docId: "d2", version: 1 }), { created: false, unverifiedAtShare: false });
});

test("box verifies and opens for the nominee after release; docs differ per box", async () => {
  const id = await invited(); addDoc("d1", 1); addDoc("d2", 3);
  await shareDocWithNominee({ nomineeId: id, docId: "d1", version: 1 });
  await shareDocWithNominee({ nomineeId: id, docId: "d2", version: 3 });
  asNominee();
  assert.deepEqual((await openReleasedBoxes()).opened, []); // not released yet: server returns nothing
  db.release(id);
  const r = await openReleasedBoxes();
  assert.equal(r.rejected.length, 0);
  assert.equal(r.opened.length, 2);
  for (const o of r.opened) assert.deepEqual(o.docKey, docKeys.get(`${o.docId}|${o.version}`));
});

test("tampered box or signature is rejected on open", async () => {
  const id = await invited(); addDoc("d1", 1); addDoc("d2", 1);
  await shareDocWithNominee({ nomineeId: id, docId: "d1", version: 1 });
  await shareDocWithNominee({ nomineeId: id, docId: "d2", version: 1 });
  const flip = (b64: string) => { const b = fromBase64(b64); b[50] ^= 1; return toBase64(b); };
  db.boxes[0].box = flip(db.boxes[0].box);
  db.boxes[1].owner_sig = flip(db.boxes[1].owner_sig);
  db.release(id); asNominee();
  const r = await openReleasedBoxes();
  assert.equal(r.opened.length, 0);
  assert.deepEqual(r.rejected.map((x) => x.reason), ["signature", "signature"]);
});

test("a box signed by someone else's identity is rejected against the pinned owner key", async () => {
  const other = generateIdentityKeyPair().publicKey;
  const id = await invited(() => other); // nominee pinned a different key at accept
  addDoc("d1", 1);
  await shareDocWithNominee({ nomineeId: id, docId: "d1", version: 1 });
  db.release(id);
  asNominee();
  const r = await openReleasedBoxes();
  assert.equal(r.opened.length, 0);
  assert.equal(r.rejected[0].reason, "signature");
});

test("without a pinned owner key opening is refused (schema gap stub)", async () => {
  const id = await invited(() => null); addDoc("d1", 1);
  await shareDocWithNominee({ nomineeId: id, docId: "d1", version: 1 });
  db.release(id); asNominee();
  await assert.rejects(openReleasedBoxes(), OwnerKeyUnpinnedError);
});

test("nominee cannot open boxes sealed under a stale key_version", async () => {
  const id = await invited(); addDoc("d1", 1);
  await shareDocWithNominee({ nomineeId: id, docId: "d1", version: 1 }); // key_version 1
  asNominee(); assert.equal(await rotateNomineeKeys(), 1); // reinstall -> key_version 2, key_changed
  assert.equal(db.nominees.get(id)!.status, "key_changed");
  asOwner();
  await assert.rejects(shareDocWithNominee({ nomineeId: id, docId: "d1", version: 1 }), NomineeNotReadyError);
  db.release(id); asNominee();
  const r = await openReleasedBoxes();
  assert.equal(r.opened.length, 0);
  assert.equal(r.rejected[0].reason, "stale_key");
  // owner re-verifies, re-shares under key_version 2, nominee opens it
  asOwner(); await markVerified(id, true);
  assert.equal((await shareDocWithNominee({ nomineeId: id, docId: "d1", version: 1 })).created, true);
  asNominee();
  const r2 = await openReleasedBoxes();
  assert.equal(r2.opened.length, 1);
  assert.equal(r2.rejected.length, 1);
});

test("rebox for a new version covers nominees that hold an earlier version only", async () => {
  const a = await invited();
  asOwner(); const inv2 = await inviteNominee({ name: "B", phone: "+919876543211", relation: "r" });
  const nk2 = kmem(); const ns2 = mem();
  configureNomineeStore({ backend: db.as(NOM2), storage: ns2.s, keystore: nk2.k, getOwnerIdentityPub: async () => identity.publicKey });
  const b = (await acceptInvite(inv2.inviteCode)).nomineeId;
  asOwner(); addDoc("d1", 1);
  await shareDocWithNominee({ nomineeId: a, docId: "d1", version: 1 }); // only A holds d1
  addDoc("d1", 2);
  assert.deepEqual(await reboxForNewVersion("d1", 2), { boxed: 1, queued: 0, skipped: 0 });
  assert.deepEqual(db.boxes.filter((x) => x.doc_version === 2).map((x) => x.nominee_id), [a]);
  assert.ok(!db.boxes.some((x) => x.nominee_id === b));
  assert.deepEqual(await reboxForNewVersion("d1", 2), { boxed: 0, queued: 0, skipped: 0 }); // idempotent
});

test("rebox failure is queued under pendingBoxes (ids only) and flushes later", async () => {
  const a = await invited(); addDoc("d1", 1);
  await shareDocWithNominee({ nomineeId: a, docId: "d1", version: 1 });
  addDoc("d1", 2);
  db.fail.insertBox = true;
  assert.deepEqual(await reboxForNewVersion("d1", 2), { boxed: 0, queued: 1, skipped: 0 });
  const q = ownerStore.m.get(`${KEY_PREFIX}pendingBoxes`)!;
  assert.deepEqual(JSON.parse(q), [{ nomineeId: a, docId: "d1", version: 2 }]);
  assert.equal(await flushPendingBoxes(), false); // still offline
  db.fail.insertBox = false;
  assert.equal(await flushPendingBoxes(), true);
  assert.equal(ownerStore.m.has(`${KEY_PREFIX}pendingBoxes`), false);
  assert.equal(db.boxes.filter((x) => x.doc_version === 2).length, 1);
});

test("queued box is dropped when the nominee is no longer shareable", async () => {
  const a = await invited(); addDoc("d1", 1);
  await shareDocWithNominee({ nomineeId: a, docId: "d1", version: 1 }); addDoc("d1", 2);
  db.fail.insertBox = true; await reboxForNewVersion("d1", 2); db.fail.insertBox = false;
  db.nominees.get(a)!.status = "removed";
  assert.equal(await flushPendingBoxes(), true);
  assert.equal(db.boxes.length, 1);
});

test("yearly check cycle: send, answer, owner sees it answered; stale after a year", async () => {
  const id = await invited();
  assert.deepEqual(await checkStatus(id), { answered: false, lastAnsweredAt: null, pending: 0 });
  await sendYearlyCheck(id);
  assert.equal((await checkStatus(id)).pending, 1);
  asNominee();
  assert.deepEqual(await answerYearlyChecks(), { answered: 1, failed: 0 });
  assert.deepEqual(await answerYearlyChecks(), { answered: 0, failed: 0 });
  asOwner();
  const s = await checkStatus(id);
  assert.equal(s.answered, true); assert.equal(s.pending, 0);
  db.now += 366 * 24 * 3600 * 1000;
  assert.equal((await checkStatus(id)).answered, false);
});

test("a forged check reply does not count as answered", async () => {
  const id = await invited(); await sendYearlyCheck(id);
  db.checks[0].reply_sig = toBase64(randomBytes(64)); db.checks[0].replied_at = new Date(db.now).toISOString();
  assert.equal((await checkStatus(id)).answered, false);
});

test("check send is refused for a key_changed nominee, and a changed key cannot answer an old challenge", async () => {
  const id = await invited(); await sendYearlyCheck(id);
  asNominee(); await rotateNomineeKeys();
  assert.deepEqual(await answerYearlyChecks(), { answered: 0, failed: 1 });
  asOwner();
  await assert.rejects(sendYearlyCheck(id), NomineeNotReadyError);
});

test("owner key is pinned at accept from the row's owner_identity_pub and opens boxes", async () => {
  const id = await invited(); addDoc("d1", 1);
  assert.equal(db.nominees.get(id)!.owner_identity_pub, toBase64(identity.publicKey));
  const pins = JSON.parse(nomStore.m.get(`${KEY_PREFIX}nomineePins`)!);
  assert.equal(pins[id], toBase64(identity.publicKey));
  await shareDocWithNominee({ nomineeId: id, docId: "d1", version: 1 });
  db.release(id); asNominee();
  const r = await openReleasedBoxes();
  assert.equal(r.opened.length, 1);
});

test("a different owner key on the row after the pin is rejected (OwnerKeyChangedError), nothing opens", async () => {
  const id = await invited(); addDoc("d1", 1);
  await shareDocWithNominee({ nomineeId: id, docId: "d1", version: 1 });
  db.release(id);
  db.nominees.get(id)!.owner_identity_pub = toBase64(generateIdentityKeyPair().publicKey);
  asNominee();
  await assert.rejects(openReleasedBoxes(), OwnerKeyChangedError);
});

test("an invite carrying a key that is not the owner's kit key is rejected", async () => {
  db.kits.set(OWNER, toBase64(generateIdentityKeyPair().publicKey));
  asOwner();
  await assert.rejects(inviteNominee({ name: "A", phone: "+919876543210", relation: "r" }), { code: "23514" });
  assert.equal(db.nominees.size, 0);
});

test("a nominee row without an owner key (pre-0035) cannot be opened", async () => {
  const id = await invited(); addDoc("d1", 1);
  await shareDocWithNominee({ nomineeId: id, docId: "d1", version: 1 });
  db.release(id);
  db.nominees.get(id)!.owner_identity_pub = null;
  nomStore.m.delete(`${KEY_PREFIX}nomineePins`);
  asNominee();
  await assert.rejects(openReleasedBoxes(), OwnerKeyUnpinnedError);
});
