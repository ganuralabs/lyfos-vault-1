import { test } from "node:test";
import assert from "node:assert/strict";
import { ensureUnlocked, classifyUnlockError, nextRetry, initialRetry, showsFailureLine } from "./unlockGate";

test("unlocked wipes and reports", async () => {
  const key = new Uint8Array([1, 2, 3]);
  let prompted = 0;
  assert.equal(await ensureUnlocked({ unlock: async () => key, onNeedPrompt: () => { prompted++; } }), "unlocked");
  assert.equal(prompted, 1);
  assert.deepEqual([...key], [0, 0, 0]);
});
test("null key is no-local-key", async () => {
  assert.equal(await ensureUnlocked({ unlock: async () => null }), "no-local-key");
});
test("errors are classified", async () => {
  const t = (m: string) => ensureUnlocked({ unlock: async () => { throw new Error(m); } });
  assert.equal(await t("SecItemCopyMatching local: OSStatus -128: User canceled the operation."), "cancelled");
  assert.equal(await t("SecItemCopyMatching local: OSStatus -25293: Authentication failed."), "failed-biometric");
  assert.equal(await t("LyfosKeystore native module is not in this build"), "unknown");
  assert.equal(classifyUnlockError("weird"), "unknown");
  assert.equal(classifyUnlockError(undefined), "unknown");
});
test("retry policy: 3 failures offer recovery, cancel does not count", () => {
  let s = initialRetry;
  s = nextRetry(s, "cancelled"); assert.equal(s.failures, 0);
  s = nextRetry(s, "failed-biometric"); s = nextRetry(s, "unknown");
  assert.equal(s.offerRecovery, false);
  s = nextRetry(s, "failed-biometric");
  assert.deepEqual(s, { failures: 3, offerRecovery: true });
  s = nextRetry(s, "unlocked"); assert.equal(s.offerRecovery, true);
});
test("no-local-key offers recovery at once; red line only on failures", () => {
  assert.equal(nextRetry(initialRetry, "no-local-key").offerRecovery, true);
  assert.equal(showsFailureLine("no-local-key"), false);
  assert.equal(showsFailureLine("cancelled"), false);
  assert.equal(showsFailureLine("failed-biometric"), true);
  assert.equal(showsFailureLine(null), false);
});
test("Android BiometricPrompt / Keystore names (forward-compatible; the Kotlin has no biometric path yet)", () => {
  for (const m of ["ERROR_USER_CANCELED", "BiometricPrompt error 10: ERROR_USER_CANCELED", "ERROR_NEGATIVE_BUTTON", "ERROR_CANCELED", "Negative button pressed"])
    assert.equal(classifyUnlockError(new Error(m)), "cancelled", m);
  for (const m of ["ERROR_LOCKOUT", "ERROR_LOCKOUT_PERMANENT", "Too many attempts. Try again later.", "Authentication failed", "ERROR_TIMEOUT"])
    assert.equal(classifyUnlockError(new Error(m)), "failed-biometric", m);
  for (const m of ["android.security.keystore.KeyPermanentlyInvalidatedException: Key permanently invalidated", "KeyPermanentlyInvalidatedException"])
    assert.equal(classifyUnlockError(new Error(m)), "no-local-key", m);
  // Today's Android module rejects with this; it cannot be told apart, so it stays unknown.
  assert.equal(classifyUnlockError(new Error("unsupported: iOS Keychain is iOS-only")), "unknown");
});
test("invalidated key offers recovery at once and never counts as a failure line", async () => {
  const o = classifyUnlockError(new Error("KeyPermanentlyInvalidatedException"));
  assert.equal(nextRetry(initialRetry, o).offerRecovery, true);
  assert.equal(nextRetry(initialRetry, o).failures, 0);
  assert.equal(showsFailureLine(o), false);
});
