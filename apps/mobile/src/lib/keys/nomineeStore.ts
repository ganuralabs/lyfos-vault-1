// Nominee flow, slice 3: the client store (NOMINEE-FLOW-DESIGN; migration 0034). No UI.
// Pure TS with an injectable backend so it runs under node:test. The server only ever sees public keys,
// the sha256 of an invite code, signed boxes and status. Never logs key material or invite codes.
//
// Owner identity key: migration 0035 adds v2_nominees.owner_identity_pub, set by the owner at invite time and
// checked by the server against the owner's vault_kits row. The nominee pins the first value it sees (TOFU,
// AsyncStorage). If the row's key later differs from the pin, opening throws OwnerKeyChangedError.
//
// Nominee secrets (box secret + sign seed, 64 bytes) live in the same keystore as the vault secrets
// (setLocalLocked / Face ID gated) under their own item name NOMINEE_ITEM. The owner identity pubs a nominee
// has pinned are public and live in AsyncStorage.
import { ed25519, x25519 } from "@noble/curves/ed25519";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";
import { concat, fromBase64, randomBytes, toBase64, wipe } from "./bytes";
import { unwrapDocKey } from "./docCrypto";
import {
  answerCheck, makeCheckChallenge, makeNomineeKeys, openBox, safetyCode, sealBox, signBox, verifyBox, verifyCheckAnswer,
  type SafetyCode,
} from "./nomineeCrypto";
import { identityFromSeed } from "./vaultKeys";
import type { KitSecrets } from "./recoveryKit";

export const KEY_PREFIX = "lyfos-keys-v2-";
const PENDING_BOXES = `${KEY_PREFIX}pendingBoxes`;
const PINS = `${KEY_PREFIX}nomineePins`;
/** Keystore item holding boxSecret(32) | signSeed(32), base64. */
export const NOMINEE_ITEM = "lyfos.nominee.v2";
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

export type NomineeStatus = "invited" | "accepted" | "verified" | "key_changed" | "removed";

// ---------------------------------------------------------------- typed errors
export class NomineeStoreError extends Error { constructor(name: string, m: string) { super(m); this.name = name; } }
export class NomineeNotReadyError extends NomineeStoreError {
  constructor(public status: NomineeStatus | "unknown") { super("NomineeNotReadyError", `nominee is not ready to receive boxes (${status})`); }
}
export class NomineeInputError extends NomineeStoreError { constructor(m: string) { super("NomineeInputError", m); } }
export class NomineeKeysMissingError extends NomineeStoreError { constructor() { super("NomineeKeysMissingError", "nominee keys are not on this device"); } }
export class OwnerKeyUnpinnedError extends NomineeStoreError { constructor() { super("OwnerKeyUnpinnedError", "owner identity key is not pinned"); } }
export class OwnerKeyChangedError extends NomineeStoreError { constructor() { super("OwnerKeyChangedError", "owner identity key differs from the pinned key"); } }
export class InviteError extends NomineeStoreError { constructor() { super("InviteError", "invite is invalid or already used"); } }
export class NomineeVaultLockedError extends NomineeStoreError { constructor() { super("NomineeVaultLockedError", "vault is locked"); } }
export class DocNotFoundError extends NomineeStoreError { constructor() { super("DocNotFoundError", "document version not found"); } }
export class NomineeBackendError extends NomineeStoreError { constructor(public code?: string) { super("NomineeBackendError", "nominee request failed"); } }

// ---------------------------------------------------------------- rows (as stored)
export interface NomineeRow {
  id: string; owner_id: string; name: string; phone_e164: string; relation: string; status: NomineeStatus;
  owner_identity_pub: string | null; nominee_user_id: string | null; nominee_box_pub: string | null; nominee_sign_pub: string | null;
  key_version: number; released_at: string | null; created_at: string;
}
export interface NomineeInsert { id: string; owner_id: string; name: string; phone_e164: string; relation: string; invite_code_hash: string; owner_identity_pub: string; }
export interface BoxRow {
  owner_id: string; nominee_id: string; doc_id: string; doc_version: number; key_version: number;
  box: string; owner_sig: string; unverified_at_share: boolean; created_at?: string;
}
export interface CheckRow {
  id: string; nominee_id: string; owner_id: string; challenge_id: string; box: string; expected_hash: string;
  reply_sig: string | null; replied_at: string | null; created_at?: string;
}
export type CheckInsert = Pick<CheckRow, "id" | "nominee_id" | "owner_id" | "challenge_id" | "box" | "expected_hash">;

export interface NomineeBackend {
  userId(): Promise<string | null>;
  insertNominee(row: NomineeInsert): Promise<void>;
  /** Every nominee row the caller can see (as owner or as nominee). Explicit columns only. */
  fetchNominees(): Promise<NomineeRow[]>;
  setStatus(nomineeId: string, status: NomineeStatus): Promise<void>;
  acceptInvite(code: string, boxPub: string, signPub: string): Promise<string>;
  changeKeys(boxPub: string, signPub: string): Promise<number>;
  answerCheck(challengeId: string, sigB64: string): Promise<void>;
  /** A duplicate (nominee, doc, version, key_version) must throw an error with code "23505". */
  insertBox(row: BoxRow): Promise<void>;
  fetchBoxes(q: { nomineeId?: string; docId?: string }): Promise<BoxRow[]>;
  /** The owner's own vault_docs row for that version, or null. */
  fetchDocRow(docId: string, version: number): Promise<{ wrapped_key: string } | null>;
  insertCheck(row: CheckInsert): Promise<void>;
  fetchChecks(q: { nomineeId?: string }): Promise<CheckRow[]>;
}
export interface NomineeStorage {
  getItem(k: string): Promise<string | null>;
  setItem(k: string, v: string): Promise<void>;
  removeItem(k: string): Promise<void>;
}
export interface NomineeKeystore {
  setLocalLocked(key: string, b64: string): Promise<void>;
  getLocalLocked(key: string): Promise<string | null>;
  deleteItem(key: string): Promise<void>;
}
export interface NomineeStoreDeps {
  backend: NomineeBackend;
  storage: NomineeStorage;
  keystore?: NomineeKeystore;
  /** Owner secrets (vault key + identity seed). The store wipes them after use. Defaults to keyService.unlockSecrets. */
  getSecrets?: () => Promise<KitSecrets | null>;
  /** Owner identity public key for a nominee row. Default: the row's owner_identity_pub column. */
  getOwnerIdentityPub?: (n: NomineeRow) => Promise<Uint8Array | null>;
  clock?: () => number;
}
type D = Required<NomineeStoreDeps>;

let injected: NomineeStoreDeps | null = null;
export function configureNomineeStore(d: NomineeStoreDeps | null): void { injected = d; }

// ---------------------------------------------------------------- default backend (Supabase)
const NOMINEE_COLS = "id, owner_id, name, phone_e164, relation, status, owner_identity_pub, nominee_user_id, nominee_box_pub, nominee_sign_pub, key_version, released_at, created_at";
const BOX_COLS = "owner_id, nominee_id, doc_id, doc_version, key_version, box, owner_sig, unverified_at_share, created_at";
const CHECK_COLS = "id, nominee_id, owner_id, challenge_id, box, expected_hash, reply_sig, replied_at, created_at";

async function supabaseBackend(): Promise<NomineeBackend> {
  const sb = (await import("../supabase")).getSupabase() as any;
  if (!sb) throw new Error("backend unavailable");
  const ok = (error: any) => { if (error) throw new NomineeBackendError(error.code); };
  return {
    async userId() { const { data } = await sb.auth.getUser(); return data?.user?.id ?? null; },
    async insertNominee(row) { ok((await sb.from("v2_nominees").insert(row)).error); },
    async fetchNominees() { const { data, error } = await sb.from("v2_nominees").select(NOMINEE_COLS); ok(error); return (data ?? []) as NomineeRow[]; },
    async setStatus(id, status) { ok((await sb.rpc("v2_set_nominee_status", { p_nominee_id: id, p_status: status })).error); },
    async acceptInvite(code, b, s) {
      const { data, error } = await sb.rpc("v2_accept_invite", { p_invite_code: code, p_box_pub: b, p_sign_pub: s });
      ok(error); return data as string;
    },
    async changeKeys(b, s) { const { data, error } = await sb.rpc("v2_change_nominee_keys", { p_box_pub: b, p_sign_pub: s }); ok(error); return Number(data ?? 0); },
    async answerCheck(cid, sig) { ok((await sb.rpc("v2_answer_check", { p_challenge_id: cid, p_sig: sig })).error); },
    async insertBox(row) { ok((await sb.from("v2_nominee_boxes").insert(row)).error); },
    async fetchBoxes(q) {
      let r = sb.from("v2_nominee_boxes").select(BOX_COLS);
      if (q.nomineeId) r = r.eq("nominee_id", q.nomineeId);
      if (q.docId) r = r.eq("doc_id", q.docId);
      const { data, error } = await r; ok(error); return (data ?? []) as BoxRow[];
    },
    async fetchDocRow(docId, version) {
      const { data, error } = await sb.from("vault_docs").select("wrapped_key").eq("doc_id", docId).eq("version", version).maybeSingle();
      ok(error); return data ?? null;
    },
    async insertCheck(row) { ok((await sb.from("v2_nominee_checks").insert(row)).error); },
    async fetchChecks(q) {
      let r = sb.from("v2_nominee_checks").select(CHECK_COLS);
      if (q.nomineeId) r = r.eq("nominee_id", q.nomineeId);
      const { data, error } = await r; ok(error); return (data ?? []) as CheckRow[];
    },
  };
}

async function deps(): Promise<D> {
  const d: NomineeStoreDeps = injected ?? {
    backend: await supabaseBackend(),
    storage: ((await import("@react-native-async-storage/async-storage")) as any).default as NomineeStorage,
  };
  return {
    keystore: d.keystore ?? ((await import("../../../modules/lyfos-keystore")) as unknown as NomineeKeystore),
    getSecrets: d.getSecrets ?? (async () => (await import("./keyService")).unlockSecrets()),
    getOwnerIdentityPub: d.getOwnerIdentityPub ?? (async (n) => {
      if (!n.owner_identity_pub) return null;
      try { return fromBase64(n.owner_identity_pub); } catch { return null; }
    }),
    clock: d.clock ?? (() => Date.now()),
    backend: d.backend, storage: d.storage,
  };
}

// ---------------------------------------------------------------- helpers
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** 16 random bytes as 26 Crockford base32 characters (128 bits), grouped 4-4-4-4-4-4-2 for sending. */
export function formatInviteCode(bytes: Uint8Array): string {
  let bits = 0, acc = 0, out = "";
  for (const b of bytes) {
    acc = (acc << 8) | b; bits += 8;
    while (bits >= 5) { out += CROCKFORD[(acc >> (bits - 5)) & 31]; bits -= 5; }
    acc &= (1 << bits) - 1;
  }
  if (bits > 0) out += CROCKFORD[(acc << (5 - bits)) & 31];
  return out.match(/.{1,4}/g)!.join("-");
}
/** Canonical form that is hashed: upper case, no separators, I/L read as 1 and O as 0. */
export function normalizeInviteCode(code: string): string {
  return code.toUpperCase().replace(/[\s-]/g, "").replace(/[IL]/g, "1").replace(/O/g, "0");
}
export function inviteCodeHash(code: string): string { return bytesToHex(sha256(utf8ToBytes(normalizeInviteCode(code)))); }

function newUuid(): string {
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
const isDuplicate = (e: any) => e?.code === "23505";
const READY: NomineeStatus[] = ["accepted", "verified"];

async function me(d: D): Promise<string> {
  const id = await d.backend.userId();
  if (!id) throw new NomineeInputError("not signed in");
  return id;
}
async function ownerNominee(d: D, nomineeId: string): Promise<NomineeRow> {
  const uid = await me(d);
  const n = (await d.backend.fetchNominees()).find((r) => r.id === nomineeId && r.owner_id === uid);
  if (!n) throw new NomineeNotReadyError("unknown");
  return n;
}
async function withOwnerSecrets<T>(d: D, fn: (s: KitSecrets) => Promise<T>): Promise<T> {
  const s = await d.getSecrets();
  if (!s) throw new NomineeVaultLockedError();
  try { return await fn(s); } finally { wipe(s.vaultKey, s.identitySeed); }
}
function ownerPublic(s: KitSecrets): Uint8Array {
  const id = identityFromSeed(s.identitySeed);
  wipe(id.seed);
  return id.publicKey;
}

// ---------------------------------------------------------------- owner
export interface InviteInput { name: string; phone: string; relation: string; }
/** The code is returned once for the owner to send; only its sha256 hex is stored. */
export async function inviteNominee(i: InviteInput): Promise<{ nomineeId: string; inviteCode: string }> {
  const d = await deps();
  const name = i.name?.trim(), relation = i.relation?.trim(), phone = i.phone?.replace(/[\s()-]/g, "");
  if (!name || !relation) throw new NomineeInputError("name and relation are required");
  if (!/^\+[1-9][0-9]{6,14}$/.test(phone ?? "")) throw new NomineeInputError("phone must be in international format");
  const uid = await me(d);
  const raw = randomBytes(16);
  const inviteCode = formatInviteCode(raw);
  wipe(raw);
  const nomineeId = newUuid();
  const ownerIdentityPub = toBase64(await withOwnerSecrets(d, async (s) => ownerPublic(s)));
  await d.backend.insertNominee({
    id: nomineeId, owner_id: uid, name, phone_e164: phone, relation, invite_code_hash: inviteCodeHash(inviteCode),
    owner_identity_pub: ownerIdentityPub,
  });
  return { nomineeId, inviteCode };
}

export async function listNominees(): Promise<NomineeRow[]> {
  const d = await deps();
  const uid = await me(d);
  return (await d.backend.fetchNominees()).filter((n) => n.owner_id === uid);
}

/** Moves to verified only when the person confirmed the codes match. Returns true when the server was called. */
export async function markVerified(nomineeId: string, safetyCodeMatched: boolean): Promise<boolean> {
  if (!safetyCodeMatched) return false;
  const d = await deps();
  await d.backend.setStatus(nomineeId, "verified");
  return true;
}

/** The safety code for this nominee's CURRENT keys. Throws NomineeNotReadyError before they accepted. */
export async function safetyCodeFor(n: NomineeRow): Promise<SafetyCode> {
  const d = await deps();
  if (!n.nominee_box_pub || !n.nominee_sign_pub) throw new NomineeNotReadyError(n.status);
  return withOwnerSecrets(d, async (s) => safetyCode(ownerPublic(s), fromBase64(n.nominee_box_pub!), fromBase64(n.nominee_sign_pub!)));
}

export interface ShareInput { nomineeId: string; docId: string; version: number; }
export interface ShareResult { created: boolean; unverifiedAtShare: boolean; }

/** Seals the doc key to the nominee's CURRENT box key and key_version, signs it, uploads the box. */
export async function shareDocWithNominee(i: ShareInput): Promise<ShareResult> {
  const d = await deps();
  const n = await ownerNominee(d, i.nomineeId);
  if (!READY.includes(n.status) || !n.nominee_box_pub) throw new NomineeNotReadyError(n.status);
  const row = await d.backend.fetchDocRow(i.docId, i.version);
  if (!row) throw new DocNotFoundError();
  return withOwnerSecrets(d, async (s) => {
    const docKey = unwrapDocKey(s.vaultKey, fromBase64(row.wrapped_key), { docId: i.docId, version: i.version });
    try {
      const ownerIdentityPublic = ownerPublic(s);
      const box = sealBox(docKey, fromBase64(n.nominee_box_pub!), {
        ownerIdentityPublic, nomineeId: n.id, docId: i.docId, version: i.version, keyVersion: n.key_version,
      });
      const sig = signBox(s.identitySeed, { nomineeId: n.id, docId: i.docId, version: i.version, keyVersion: n.key_version, box });
      const unverifiedAtShare = n.status !== "verified";
      try {
        await d.backend.insertBox({
          owner_id: n.owner_id, nominee_id: n.id, doc_id: i.docId, doc_version: i.version, key_version: n.key_version,
          box: toBase64(box), owner_sig: toBase64(sig), unverified_at_share: unverifiedAtShare,
        });
      } catch (e) { if (isDuplicate(e)) return { created: false, unverifiedAtShare }; throw e; }
      return { created: true, unverifiedAtShare };
    } finally { wipe(docKey); }
  });
}

interface PendingBox { nomineeId: string; docId: string; version: number; }
async function readPending(d: D): Promise<PendingBox[]> {
  const raw = await d.storage.getItem(PENDING_BOXES);
  if (!raw) return [];
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch { return []; }
}
async function writePending(d: D, rows: PendingBox[]): Promise<void> {
  if (rows.length === 0) await d.storage.removeItem(PENDING_BOXES); else await d.storage.setItem(PENDING_BOXES, JSON.stringify(rows));
}

/**
 * After a new doc version is saved: box it to every nominee that already holds a box for an earlier version
 * of this doc. Best effort; a failure is queued (ids only) for flushPendingBoxes. Nominees who are not
 * accepted/verified right now (invited, key_changed, removed) are skipped, never queued.
 */
export async function reboxForNewVersion(docId: string, version: number): Promise<{ boxed: number; queued: number; skipped: number }> {
  const d = await deps();
  const uid = await me(d);
  const mine = (await d.backend.fetchBoxes({ docId })).filter((b) => b.owner_id === uid && b.doc_version < version);
  const ids = [...new Set(mine.map((b) => b.nominee_id))];
  const nominees = new Map((await d.backend.fetchNominees()).filter((n) => n.owner_id === uid).map((n) => [n.id, n]));
  const out = { boxed: 0, queued: 0, skipped: 0 };
  const queue = await readPending(d);
  for (const id of ids) {
    const n = nominees.get(id);
    if (!n || !READY.includes(n.status)) { out.skipped++; continue; }
    try { const r = await shareDocWithNominee({ nomineeId: id, docId, version }); if (r.created) out.boxed++; }
    catch (e) {
      if (e instanceof NomineeNotReadyError) { out.skipped++; continue; }
      if (!queue.some((q) => q.nomineeId === id && q.docId === docId && q.version === version)) queue.push({ nomineeId: id, docId, version });
      out.queued++;
    }
  }
  await writePending(d, queue);
  return out;
}

/** Retries queued boxes. Returns true when none are left. Entries that are now refused (status) are dropped. */
export async function flushPendingBoxes(): Promise<boolean> {
  const d = await deps();
  const left: PendingBox[] = [];
  for (const q of await readPending(d)) {
    try { await shareDocWithNominee(q); }
    catch (e) { if (!(e instanceof NomineeNotReadyError) && !(e instanceof DocNotFoundError)) left.push(q); }
  }
  await writePending(d, left);
  return left.length === 0;
}
export async function clearPendingBoxes(): Promise<void> { await (await deps()).storage.removeItem(PENDING_BOXES); }

/** Sends a fresh yearly challenge sealed to the nominee's current key. Returns its challengeId. */
export async function sendYearlyCheck(nomineeId: string): Promise<string> {
  const d = await deps();
  const n = await ownerNominee(d, nomineeId);
  if (!READY.includes(n.status) || !n.nominee_box_pub) throw new NomineeNotReadyError(n.status);
  return withOwnerSecrets(d, async (s) => {
    const c = makeCheckChallenge(fromBase64(n.nominee_box_pub!), { ownerIdentityPublic: ownerPublic(s), nomineeId: n.id, keyVersion: n.key_version });
    await d.backend.insertCheck({
      id: newUuid(), nominee_id: n.id, owner_id: n.owner_id, challenge_id: c.challengeId,
      box: toBase64(c.box), expected_hash: toBase64(c.expectedHash),
    });
    return c.challengeId;
  });
}

export interface CheckStatus { answered: boolean; lastAnsweredAt: string | null; pending: number; }
/** Answered = a reply signed by the nominee's CURRENT sign key landed within the last 365 days. */
export async function checkStatus(nomineeId: string): Promise<CheckStatus> {
  const d = await deps();
  const n = await ownerNominee(d, nomineeId);
  const checks = (await d.backend.fetchChecks({ nomineeId })).filter((c) => c.nominee_id === nomineeId && c.owner_id === n.owner_id);
  let last: number | null = null;
  if (n.nominee_sign_pub) {
    const pub = fromBase64(n.nominee_sign_pub);
    for (const c of checks) {
      if (!c.reply_sig || !c.replied_at) continue;
      let ok = false;
      try { ok = verifyCheckAnswer(pub, fromBase64(c.expected_hash), fromBase64(c.reply_sig)); } catch { ok = false; }
      const t = Date.parse(c.replied_at);
      if (ok && Number.isFinite(t) && (last === null || t > last)) last = t;
    }
  }
  const answered = last !== null && d.clock() - last <= YEAR_MS;
  return { answered, lastAnsweredAt: last === null ? null : new Date(last).toISOString(), pending: checks.filter((c) => !c.replied_at).length };
}

// ---------------------------------------------------------------- nominee: keys on this device
async function loadKeys(d: D): Promise<{ boxSecret: Uint8Array; signSeed: Uint8Array } | null> {
  const b64 = await d.keystore.getLocalLocked(NOMINEE_ITEM);
  if (!b64) return null;
  const p = fromBase64(b64);
  try {
    if (p.length !== 64) return null;
    return { boxSecret: p.slice(0, 32), signSeed: p.slice(32) };
  } finally { wipe(p); }
}
async function withKeys<T>(d: D, fn: (k: { boxSecret: Uint8Array; signSeed: Uint8Array }) => Promise<T>): Promise<T> {
  const k = await loadKeys(d);
  if (!k) throw new NomineeKeysMissingError();
  try { return await fn(k); } finally { wipe(k.boxSecret, k.signSeed); }
}
async function storeKeys(d: D, boxSecret: Uint8Array, signSeed: Uint8Array): Promise<void> {
  const packed = concat(boxSecret, signSeed);
  try { await d.keystore.setLocalLocked(NOMINEE_ITEM, toBase64(packed)); } finally { wipe(packed); }
}

async function readPins(d: D): Promise<Record<string, string>> {
  const raw = await d.storage.getItem(PINS);
  if (!raw) return {};
  try { const v = JSON.parse(raw); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
/** Trust on first use: pin the first key seen. A later, different key throws OwnerKeyChangedError. */
async function resolveOwnerPub(d: D, n: NomineeRow): Promise<Uint8Array> {
  const pins = await readPins(d);
  const pub = await d.getOwnerIdentityPub(n);
  if (pins[n.id]) {
    const pinned = fromBase64(pins[n.id]);
    if (pub && toBase64(pub) !== pins[n.id]) throw new OwnerKeyChangedError();
    return pinned;
  }
  if (!pub || pub.length !== 32) throw new OwnerKeyUnpinnedError();
  pins[n.id] = toBase64(pub);
  await d.storage.setItem(PINS, JSON.stringify(pins));
  return pub;
}

// ---------------------------------------------------------------- nominee
const publicsOf = (k: { boxSecret: Uint8Array; signSeed: Uint8Array }) => ({
  boxPub: toBase64(x25519.getPublicKey(k.boxSecret)), signPub: toBase64(ed25519.getPublicKey(k.signSeed)),
});

/**
 * Makes (or reuses) this device's nominee keys, accepts the invite on the server, pins the owner key when
 * getOwnerIdentityPub can supply it. Keys created for a failed accept are removed again.
 */
export async function acceptInvite(code: string): Promise<{ nomineeId: string }> {
  const d = await deps();
  const norm = normalizeInviteCode(code ?? "");
  if (norm.length < 20) throw new InviteError();
  let fresh = false;
  let keys = await loadKeys(d);
  if (!keys) {
    const nk = makeNomineeKeys();
    keys = { boxSecret: nk.boxSecret, signSeed: nk.signSeed };
    await storeKeys(d, keys.boxSecret, keys.signSeed);
    fresh = true;
  }
  try {
    const { boxPub, signPub } = publicsOf(keys);
    let nomineeId: string;
    try { nomineeId = await d.backend.acceptInvite(norm, boxPub, signPub); }
    catch { if (fresh) await d.keystore.deleteItem(NOMINEE_ITEM).catch(() => undefined); throw new InviteError(); }
    const row = (await d.backend.fetchNominees().catch(() => [] as NomineeRow[])).find((r) => r.id === nomineeId);
    if (row) await resolveOwnerPub(d, row).catch(() => undefined);
    return { nomineeId };
  } finally { wipe(keys.boxSecret, keys.signSeed); }
}

/** Nominee rows where the signed-in user is the nominee. */
export async function myNomineeships(): Promise<NomineeRow[]> {
  const d = await deps();
  const uid = await me(d);
  return (await d.backend.fetchNominees()).filter((n) => n.nominee_user_id === uid);
}

/**
 * New keys on this device (reinstall). Every nominee row flips to key_changed and the owner must re-verify
 * before anything is boxed to the new keys. Old keys are replaced only after the server accepted the new ones.
 */
export async function rotateNomineeKeys(): Promise<number> {
  const d = await deps();
  const nk = makeNomineeKeys();
  try {
    const n = await d.backend.changeKeys(toBase64(nk.boxPublic), toBase64(nk.signPublic));
    await storeKeys(d, nk.boxSecret, nk.signSeed);
    return n;
  } finally { wipe(nk.boxSecret, nk.signSeed); }
}

/** Answers every unanswered yearly challenge addressed to me. Per-item failures are counted, not thrown. */
export async function answerYearlyChecks(): Promise<{ answered: number; failed: number }> {
  const d = await deps();
  const mine = (await myNomineeships()).filter((n) => n.status !== "removed");
  const out = { answered: 0, failed: 0 };
  if (mine.length === 0) return out;
  return withKeys(d, async (k) => {
    for (const n of mine) {
      const pending = (await d.backend.fetchChecks({ nomineeId: n.id })).filter((c) => c.nominee_id === n.id && !c.replied_at && !c.reply_sig);
      for (const c of pending) {
        try {
          const ownerIdentityPublic = await resolveOwnerPub(d, n);
          const sig = answerCheck({ challengeId: c.challenge_id, box: fromBase64(c.box) }, k.boxSecret, k.signSeed,
            { ownerIdentityPublic, nomineeId: n.id, keyVersion: n.key_version });
          await d.backend.answerCheck(c.challenge_id, toBase64(sig));
          out.answered++;
        } catch { out.failed++; }
      }
    }
    return out;
  });
}

export type RejectReason = "stale_key" | "format" | "signature" | "decrypt";
export interface OpenedBox { nomineeId: string; docId: string; version: number; docKey: Uint8Array; }
export interface RejectedBox { nomineeId: string; docId: string; version: number; reason: RejectReason; }

/**
 * After release: fetches my boxes, checks the owner's signature against the PINNED owner identity key, then
 * opens. Boxes sealed under an older key_version are not tried. The caller must wipe each docKey.
 * Throws OwnerKeyUnpinnedError when a released nominee row has no owner key, OwnerKeyChangedError when it differs from the pin.
 */
export async function openReleasedBoxes(): Promise<{ opened: OpenedBox[]; rejected: RejectedBox[] }> {
  const d = await deps();
  const released = (await myNomineeships()).filter((n) => n.released_at && n.status !== "removed");
  const out = { opened: [] as OpenedBox[], rejected: [] as RejectedBox[] };
  if (released.length === 0) return out;
  return withKeys(d, async (k) => {
    for (const n of released) {
      const ownerPub = await resolveOwnerPub(d, n);
      for (const b of (await d.backend.fetchBoxes({ nomineeId: n.id })).filter((x) => x.nominee_id === n.id)) {
        const rej = (reason: RejectReason) => out.rejected.push({ nomineeId: n.id, docId: b.doc_id, version: b.doc_version, reason });
        if (b.key_version !== n.key_version) { rej("stale_key"); continue; }
        let box: Uint8Array, sig: Uint8Array;
        try { box = fromBase64(b.box); sig = fromBase64(b.owner_sig); } catch { rej("format"); continue; }
        if (!verifyBox(ownerPub, { nomineeId: n.id, docId: b.doc_id, version: b.doc_version, keyVersion: b.key_version, box }, sig)) { rej("signature"); continue; }
        try {
          const docKey = openBox(box, k.boxSecret, { ownerIdentityPublic: ownerPub, nomineeId: n.id, docId: b.doc_id, version: b.doc_version, keyVersion: b.key_version });
          out.opened.push({ nomineeId: n.id, docId: b.doc_id, version: b.doc_version, docKey });
        } catch { rej("decrypt"); }
      }
    }
    return out;
  });
}

/** Sign-out wipe: removes the nominee keys, pins and queued boxes from this device. */
export async function wipeNomineeData(): Promise<void> {
  const d = await deps();
  await d.keystore.deleteItem(NOMINEE_ITEM).catch(() => undefined);
  await d.storage.removeItem(PINS);
  await d.storage.removeItem(PENDING_BOXES);
}

// Read access for nomineeShares.ts (the people screens). Exports only; behaviour is unchanged.
export { deps as nomineeDeps, withKeys as withNomineeKeys, resolveOwnerPub as resolveNomineeOwnerPub };
