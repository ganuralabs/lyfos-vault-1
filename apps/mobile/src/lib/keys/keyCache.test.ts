import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { toBase64 } from "./bytes";
import { createKeyCache } from "./keyCache";
import { configureKeyService, unlockVaultKey, lockVault, wipeLocalKeys, rotateKit, restoreFromPhrase, createVaultOnSignup, VAULT_ITEM } from "./keyService";

function setup() {
  const local = new Map<string, string>(), store = new Map<string, string>();
  let now = 1_000_000, reads = 0, listener: ((s: string) => void) | null = null, subs = 0;
  const packed = new Uint8Array(64).map((_, i) => i + 1);
  local.set(VAULT_ITEM, toBase64(packed));
  configureKeyService({
    os: "ios",
    clock: () => now,
    appState: { subscribe: (cb) => { listener = cb; subs++; return () => { listener = null; }; } },
    storage: { getItem: async (k) => store.get(k) ?? null, setItem: async (k, v) => { store.set(k, v); }, removeItem: async (k) => { store.delete(k); } },
    keystore: {
      setLocalLocked: async (k, v) => { local.set(k, v); },
      getLocalLocked: async (k) => { reads++; return local.get(k) ?? null; },
      setSynced: async () => {}, getSynced: async () => null,
      deleteItem: async (k) => { local.delete(k); },
      createDeviceKey: async () => ({ publicKey: "REVWS0VZ", hardwareBacked: true }),
      isE2eeBackupAvailable: async () => true,
    },
    androidBackup: { saveBackupKey: async () => ({ saved: [] }), loadBackupKey: async () => ({ source: null, bytes: null }), clearBackupKey: async () => {} },
  });
  return { reads: () => reads, tick: (ms: number) => { now += ms; }, emit: (s: string) => listener?.(s), local, subs: () => subs, expected: packed.slice(0, 32) };
}
beforeEach(() => configureKeyService(null));

test("hit within 60 s: one keystore read", async () => {
  const s = setup();
  assert.deepEqual([...(await unlockVaultKey())!], [...s.expected]);
  s.tick(59_999);
  assert.deepEqual([...(await unlockVaultKey())!], [...s.expected]);
  assert.equal(s.reads(), 1);
  assert.equal(s.subs(), 1);
});
test("miss at 60 s: reads (prompts) again", async () => {
  const s = setup();
  await unlockVaultKey(); s.tick(60_000);
  assert.deepEqual([...(await unlockVaultKey())!], [...s.expected]);
  assert.equal(s.reads(), 2);
});
test("wipes on background and inactive, not on active", async () => {
  const s = setup();
  await unlockVaultKey(); s.emit("active"); await unlockVaultKey(); assert.equal(s.reads(), 1);
  s.emit("background"); await unlockVaultKey(); assert.equal(s.reads(), 2);
  s.emit("inactive"); await unlockVaultKey(); assert.equal(s.reads(), 3);
});
test("wipes on lockVault, wipeLocalKeys, rotateKit and restore", async () => {
  const s = setup();
  await unlockVaultKey(); lockVault(); await unlockVaultKey(); assert.equal(s.reads(), 2);
  await wipeLocalKeys(); assert.equal(await unlockVaultKey(), null);
  const s2 = setup(); await unlockVaultKey();
  await rotateKit(); await unlockVaultKey(); assert.equal(s2.reads(), 3); // rotate reads secrets (1), then a cache miss (1)
  const s3 = setup(); const r = await createVaultOnSignup(); void r; // signup replaces the stored item
  await unlockVaultKey();
  const before = s3.reads();
  await restoreFromPhrase(r.phrase, r.kitBlob); await unlockVaultKey();
  assert.equal(s3.reads(), before + 1);
});
test("returned copies are independent of the cache and of each other", async () => {
  const s = setup();
  const a = (await unlockVaultKey())!;
  a.fill(0); // docStore zeroes after use
  const b = (await unlockVaultKey())!;
  assert.deepEqual([...b], [...s.expected]);
  b[0] = 99;
  const c = (await unlockVaultKey())!;
  assert.deepEqual([...c], [...s.expected]);
  assert.equal(s.reads(), 1);
});
test("cache never exposes after wipe and zeroes its own buffer; stale in-flight put is dropped", () => {
  let now = 0;
  const c = createKeyCache(() => now);
  const key = new Uint8Array([1, 2, 3]);
  const e = c.epoch();
  c.put(key, e);
  assert.equal(c.isCached(), true);
  c.wipe();
  assert.equal(c.get(), null);
  assert.equal(c.isCached(), false);
  c.put(key, e); // read started before the wipe
  assert.equal(c.isCached(), false);
  c.put(key, c.epoch());
  now = 60_000;
  assert.equal(c.get(), null);
  assert.equal(c.isCached(), false);
});
