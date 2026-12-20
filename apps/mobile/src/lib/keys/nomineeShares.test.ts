import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { toBase64, fromBase64 } from "./bytes";
import { generateIdentityKeyPair } from "./vaultKeys";
import { makeNomineeKeys, safetyCode } from "./nomineeCrypto";
import { configureNomineeStore, NOMINEE_ITEM, type NomineeBackend, type BoxRow, type NomineeRow } from "./nomineeStore";
import { sharedDocIdsFor, removeNominee, nomineeSelfSafetyCode } from "./nomineeShares";

const mem = () => { const m = new Map<string, string>(); return { m, s: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } }; };
const box = (o: Partial<BoxRow>): BoxRow => ({ owner_id: "o", nominee_id: "n", doc_id: "d1", doc_version: 1, key_version: 1, box: "", owner_sig: "", unverified_at_share: false, ...o });

const noKs = { setLocalLocked: async () => {}, getLocalLocked: async () => null, deleteItem: async () => {} };
let statusCalls: Array<[string, string]>;
let boxes: BoxRow[];
const backend = (): NomineeBackend => ({
  userId: async () => "o",
  fetchBoxes: async (q) => boxes.filter((b) => !q.nomineeId || b.nominee_id === q.nomineeId),
  setStatus: async (id, s) => { statusCalls.push([id, s]); },
} as unknown as NomineeBackend);

beforeEach(() => { configureNomineeStore(null); statusCalls = []; boxes = []; });

test("shared ids come from this owner's boxes at the person's current key version", async () => {
  boxes = [box({}), box({ doc_id: "d2", doc_version: 2 }), box({ doc_id: "old", key_version: 0 }), box({ doc_id: "theirs", owner_id: "someone-else" })];
  configureNomineeStore({ backend: backend(), storage: mem().s, keystore: noKs });
  const ids = await sharedDocIdsFor({ id: "n", key_version: 1 } as NomineeRow);
  assert.deepEqual([...ids].sort(), ["d1", "d2"]);
});

test("removing a person sets the status to removed and nothing else", async () => {
  configureNomineeStore({ backend: backend(), storage: mem().s, keystore: noKs });
  await removeNominee("n");
  assert.deepEqual(statusCalls, [["n", "removed"]]);
});

test("the nominee's own safety code uses their local keys and the pinned owner key", async () => {
  const owner = generateIdentityKeyPair();
  const nk = makeNomineeKeys();
  const ks = new Map<string, string>([[NOMINEE_ITEM, toBase64(new Uint8Array([...nk.boxSecret, ...nk.signSeed]))]]);
  configureNomineeStore({
    backend: backend(), storage: mem().s,
    keystore: { setLocalLocked: async (k, v) => { ks.set(k, v); }, getLocalLocked: async (k) => ks.get(k) ?? null, deleteItem: async (k) => { ks.delete(k); } },
    getOwnerIdentityPub: async () => owner.publicKey,
  });
  const row = { id: "n", owner_identity_pub: toBase64(owner.publicKey) } as NomineeRow;
  const mine = await nomineeSelfSafetyCode(row);
  const theirs = safetyCode(owner.publicKey, nk.boxPublic, nk.signPublic);   // what the owner's phone computes from the server's copy
  assert.deepEqual(mine.words, theirs.words);
  assert.equal(mine.words.length, 4);
  assert.deepEqual(fromBase64(toBase64(mine.hash)), theirs.hash);
});

test("a swapped owner key (pin differs) is refused", async () => {
  const a = generateIdentityKeyPair(), b = generateIdentityKeyPair();
  const nk = makeNomineeKeys();
  const ks = new Map<string, string>([[NOMINEE_ITEM, toBase64(new Uint8Array([...nk.boxSecret, ...nk.signSeed]))]]);
  const store = mem();
  const keystore = { setLocalLocked: async (k: string, v: string) => { ks.set(k, v); }, getLocalLocked: async (k: string) => ks.get(k) ?? null, deleteItem: async (k: string) => { ks.delete(k); } };
  configureNomineeStore({ backend: backend(), storage: store.s, keystore, getOwnerIdentityPub: async () => a.publicKey });
  await nomineeSelfSafetyCode({ id: "n" } as NomineeRow);                  // pins a
  configureNomineeStore({ backend: backend(), storage: store.s, keystore, getOwnerIdentityPub: async () => b.publicKey });
  await assert.rejects(() => nomineeSelfSafetyCode({ id: "n" } as NomineeRow), { name: "OwnerKeyChangedError" });
});
