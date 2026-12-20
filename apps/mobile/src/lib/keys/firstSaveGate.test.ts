import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { configureKeyService, createVaultOnSignup, markKitConfirmed, type Os } from "./keyService";
import { canSaveFirstDocument } from "./firstSaveGate";

function setup(os: Os, e2ee: boolean) {
  const store = new Map<string, string>(), local = new Map<string, string>();
  configureKeyService({
    os, clock: () => 1,
    storage: { getItem: async (k) => store.get(k) ?? null, setItem: async (k, v) => { store.set(k, v); }, removeItem: async (k) => { store.delete(k); } },
    keystore: {
      setLocalLocked: async (k, v) => { local.set(k, v); }, getLocalLocked: async (k) => local.get(k) ?? null,
      setSynced: async () => {}, getSynced: async () => null, deleteItem: async () => {},
      createDeviceKey: async () => ({ publicKey: "REVWS0VZ", hardwareBacked: true }),
      isE2eeBackupAvailable: async () => e2ee,
    },
    androidBackup: { saveBackupKey: async () => ({ saved: ["blockStore"] }), loadBackupKey: async () => ({ source: null, bytes: null }), clearBackupKey: async () => {} },
  });
}
beforeEach(() => configureKeyService(null));

test("blocked after sign-up on a phone without proven backup", async () => {
  setup("ios", false);
  await createVaultOnSignup();
  assert.deepEqual(await canSaveFirstDocument(), { allowed: false, reason: "kit_required" });
});
test("allowed once the kit is confirmed", async () => {
  setup("ios", false);
  await createVaultOnSignup();
  await markKitConfirmed();
  assert.deepEqual(await canSaveFirstDocument(), { allowed: true });
});
test("iOS with confirmed E2EE backup is allowed before the kit", async () => {
  setup("ios", true);
  await createVaultOnSignup();
  assert.deepEqual(await canSaveFirstDocument(), { allowed: true });
});
test("Android stays blocked until the kit is confirmed (restore unproven)", async () => {
  setup("android", true);
  await createVaultOnSignup();
  assert.deepEqual(await canSaveFirstDocument(), { allowed: false, reason: "kit_required" });
});
