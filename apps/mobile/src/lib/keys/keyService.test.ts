import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { toBase64, fromBase64 } from "./bytes";
import { identityFromSeed } from "./vaultKeys";
import { wrapDocKey, unwrapDocKey, encryptDocument, decryptDocument } from "./docCrypto";
import { RecoveryError } from "./recoveryKit";
import {
  configureKeyService, createVaultOnSignup, getKitState, markKitConfirmed, requiresKitBeforeFirstSave, kitRequired,
  unlockVaultKey, unlockSecrets, restoreFromBackup, restoreFromPhrase, markRestoreProven, rotateKit, VAULT_ITEM, KEY_PREFIX, type Os, type E2eeBackup,
} from "./keyService";

function setup(os: Os, opts: { e2ee?: boolean; syncFails?: boolean; backupSaved?: boolean } = {}) {
  const local = new Map<string, string>(), synced = new Map<string, string>(), store = new Map<string, string>();
  let backup: Uint8Array | null = null;
  let deviceKeys = 0;
  let now = 1000;
  configureKeyService({
    os,
    clock: () => now++,
    storage: {
      getItem: async (k) => store.get(k) ?? null,
      setItem: async (k, v) => { store.set(k, v); },
      removeItem: async (k) => { store.delete(k); },
    },
    keystore: {
      setLocalLocked: async (k, v) => { local.set(k, v); },
      getLocalLocked: async (k) => local.get(k) ?? null,
      setSynced: async (k, v) => { if (opts.syncFails) throw new Error("nope"); synced.set(k, v); },
      getSynced: async (k) => synced.get(k) ?? null,
      deleteItem: async (k) => { local.delete(k); synced.delete(k); },
      createDeviceKey: async () => { deviceKeys++; return { publicKey: "REVWS0VZ", hardwareBacked: true }; },
      isE2eeBackupAvailable: async () => opts.e2ee ?? true,
    },
    androidBackup: {
      saveBackupKey: async (b) => { backup = b.slice(); return { saved: opts.backupSaved === false ? [] : ["blockStore"] }; },
      loadBackupKey: async () => ({ source: backup ? "blockStore" : null, bytes: backup ? backup.slice() : null }),
      clearBackupKey: async () => { backup = null; },
    },
  });
  return { local, synced, store, getBackup: () => backup, deviceKeys: () => deviceKeys };
}
beforeEach(() => configureKeyService(null));

test("iOS signup stores locked + synced copies and a device key", async () => {
  const s = setup("ios");
  const r = await createVaultOnSignup();
  assert.equal(r.phrase.split(" ").length, 24);
  assert.equal(r.e2eeBackup, "confirmed");
  assert.equal(fromBase64(r.identityPublicKey).length, 32);
  assert.equal(r.devicePublicKey, "REVWS0VZ");
  assert.equal(fromBase64(s.local.get(VAULT_ITEM)!).length, 64);
  assert.equal(s.synced.get(VAULT_ITEM), s.local.get(VAULT_ITEM));
  assert.equal(s.getBackup(), null);
  assert.equal(JSON.parse(r.kitBlob).v, 1);
});

test("Android signup uses androidBackup plus a local copy, no synced item", async () => {
  const s = setup("android");
  const r = await createVaultOnSignup();
  assert.equal(r.e2eeBackup, "confirmed");
  assert.equal(s.getBackup()!.length, 64);
  assert.equal(s.synced.size, 0);
  assert.ok(s.local.has(VAULT_ITEM));
});

test("e2ee status: unconfirmed, and unsupported when sync or backup fails", async () => {
  setup("ios", { e2ee: false });
  assert.equal((await createVaultOnSignup()).e2eeBackup, "unconfirmed");
  setup("ios", { syncFails: true });
  assert.equal((await createVaultOnSignup()).e2eeBackup, "unsupported");
  setup("android", { backupSaved: false });
  assert.equal((await createVaultOnSignup()).e2eeBackup, "unsupported");
});

test("device key is created only once", async () => {
  const s = setup("ios");
  await createVaultOnSignup(); await createVaultOnSignup();
  assert.equal(s.deviceKeys(), 1);
});

test("phrase is never persisted anywhere", async () => {
  const s = setup("ios");
  const r = await createVaultOnSignup();
  await markKitConfirmed();
  const dump = JSON.stringify([...s.local, ...s.synced, ...s.store]);
  assert.ok(!dump.includes(r.phrase));
  for (const w of r.phrase.split(" ").slice(0, 3)) assert.ok(!new RegExp(`\\b${w}\\b`).test(dump.replace(/[A-Za-z0-9+/=]{20,}/g, "")));
  for (const k of s.store.keys()) assert.ok(k.startsWith(KEY_PREFIX));
});

test("kit state: starts unconfirmed, confirm records time", async () => {
  setup("ios");
  await createVaultOnSignup();
  assert.deepEqual(await getKitState(), { kitConfirmed: false, kitConfirmedAt: null, kitNagCount: 0 });
  await markKitConfirmed();
  const st = await getKitState();
  assert.equal(st.kitConfirmed, true);
  assert.ok(typeof st.kitConfirmedAt === "number");
});

test("requiresKit logic table", () => {
  const e: E2eeBackup[] = ["confirmed", "unconfirmed", "unsupported"];
  for (const os of ["ios", "android"] as Os[]) for (const e2eeBackup of e) for (const restoreProven of [false, true]) {
    assert.equal(kitRequired({ kitConfirmed: true, e2eeBackup, os, restoreProven }), false);
    const expected = e2eeBackup !== "confirmed" || (os === "android" && !restoreProven);
    assert.equal(kitRequired({ kitConfirmed: false, e2eeBackup, os, restoreProven }), expected, `${os} ${e2eeBackup} ${restoreProven}`);
  }
});

test("requiresKitBeforeFirstSave end to end", async () => {
  setup("ios");
  await createVaultOnSignup();
  assert.equal(await requiresKitBeforeFirstSave(), false);
  setup("ios", { e2ee: false });
  await createVaultOnSignup();
  assert.equal(await requiresKitBeforeFirstSave(), true);
  await markKitConfirmed();
  assert.equal(await requiresKitBeforeFirstSave(), false);
  setup("android");
  await createVaultOnSignup();
  assert.equal(await requiresKitBeforeFirstSave(), true);
  await markRestoreProven();
  assert.equal(await requiresKitBeforeFirstSave(), false);
});

test("unlockVaultKey returns the vault key; null when absent", async () => {
  setup("ios");
  assert.equal(await unlockVaultKey(), null);
  await createVaultOnSignup();
  assert.equal((await unlockVaultKey())!.length, 32);
});

test("restoreFromBackup on both platforms; null when nothing", async () => {
  for (const os of ["ios", "android"] as Os[]) {
    const s = setup(os);
    assert.equal(await restoreFromBackup(), null);
    await createVaultOnSignup();
    const orig = await unlockVaultKey();
    s.local.clear();
    const r = await restoreFromBackup();
    assert.deepEqual(r!.vaultKey, orig);
    assert.deepEqual(await unlockVaultKey(), orig);
  }
});

test("phrase restore round trip; wrong phrase fails", async () => {
  const s = setup("ios");
  const r = await createVaultOnSignup();
  const orig = await unlockVaultKey();
  s.local.clear(); s.synced.clear();
  const got = await restoreFromPhrase(r.phrase, r.kitBlob);
  assert.deepEqual(got.vaultKey, orig);
  assert.equal(toBase64(got.vaultKey), toBase64(orig!));
  assert.deepEqual(await unlockVaultKey(), orig);

  const other = setup("ios");
  const r2 = await createVaultOnSignup();
  await assert.rejects(() => restoreFromPhrase(r.phrase, r2.kitBlob), (e: any) => e instanceof RecoveryError && e.reason === "decrypt");
  await assert.rejects(() => restoreFromPhrase("not a phrase", r2.kitBlob), (e: any) => e instanceof RecoveryError);
  assert.ok(other.local.has(VAULT_ITEM));
});

test("rotateKit: new phrase opens the new blob, old phrase does not, vault key unchanged", async () => {
  const s = setup("ios");
  const first = await createVaultOnSignup();
  await markKitConfirmed();
  const before = s.local.get(VAULT_ITEM);
  const vk = await unlockVaultKey();
  const r = (await rotateKit())!;
  assert.notEqual(r.phrase, first.phrase);
  assert.equal(r.identityPublicKey, first.identityPublicKey);
  assert.equal(s.local.get(VAULT_ITEM), before);
  assert.equal((await getKitState()).kitConfirmed, false);   // rotation leaves the new page unconfirmed
  const opened = await restoreFromPhrase(r.phrase, r.kitBlob);
  assert.deepEqual(Array.from(opened.vaultKey), Array.from(vk!));
  await assert.rejects(() => restoreFromPhrase(first.phrase, r.kitBlob), RecoveryError);
});

test("restoreFromPhrase marks the Recovery Page confirmed; a wrong phrase does not", async () => {
  const s = setup("ios");
  const r = await createVaultOnSignup();
  s.local.clear(); s.synced.clear();
  assert.equal((await getKitState()).kitConfirmed, false);
  await assert.rejects(() => restoreFromPhrase("not a phrase", r.kitBlob), RecoveryError);
  assert.equal((await getKitState()).kitConfirmed, false);
  await restoreFromPhrase(r.phrase, r.kitBlob);
  const st = await getKitState();
  assert.equal(st.kitConfirmed, true);
  assert.ok(st.kitConfirmedAt != null);
});

test("rotateKit keeps identity + vault key; old docs decrypt after rotate + restore", async () => {
  const s = setup("ios");
  const first = await createVaultOnSignup();
  const secretsBefore = (await unlockSecrets())!;
  const docKey = new Uint8Array(32).fill(7);
  const ctx = { docId: "d1", version: 1 };
  const wrapped = wrapDocKey(secretsBefore.vaultKey, docKey, ctx);
  const blob = encryptDocument(docKey, new TextEncoder().encode("hello"), ctx);
  const r = (await rotateKit())!;
  assert.equal(r.identityPublicKey, first.identityPublicKey);
  s.local.clear(); s.synced.clear();
  await assert.rejects(() => restoreFromPhrase(first.phrase, r.kitBlob), RecoveryError);
  const got = await restoreFromPhrase(r.phrase, r.kitBlob);
  assert.equal(toBase64(got.vaultKey), toBase64(secretsBefore.vaultKey));
  assert.equal(toBase64(got.identitySeed), toBase64(secretsBefore.identitySeed));
  assert.equal(toBase64(identityFromSeed(got.identitySeed).publicKey), first.identityPublicKey);
  const dk = unwrapDocKey(got.vaultKey, wrapped, ctx);
  assert.equal(new TextDecoder().decode(decryptDocument(dk, blob, ctx)), "hello");
});

test("rotateKit returns null when nothing is unlocked", async () => {
  setup("ios");
  assert.equal(await rotateKit(), null);
});
