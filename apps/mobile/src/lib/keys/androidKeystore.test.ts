// The Kotlin module (LyfosKeystoreModule.kt) cannot run here. These tests pin the CONTRACT between it and TS:
// the exact error message formats it produces, and how the wrapper reads the isTestBuild constant.
// If you change a message format in the Kotlin, change it here too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyUnlockError, ensureUnlocked, nextRetry, initialRetry, showsFailureLine } from "./unlockGate";
import { readTestBuildFlag } from "../../../modules/lyfos-keystore/testBuild";

// Same shape as promptFailure() / failItem() in the Kotlin: "<CODE>: <NAME> (<n>): <system text>".
const prompt = (code: string, name: string, n: number, text: string) => new Error(`${code}: ${name} (${n}): ${text}`);

test("Android prompt cancel codes classify as cancelled", () => {
  for (const [name, n] of [["ERROR_USER_CANCELED", 10], ["ERROR_NEGATIVE_BUTTON", 13], ["ERROR_CANCELED", 5]] as const)
    assert.equal(classifyUnlockError(prompt("E_BIOMETRIC_CANCELLED", name, n, "Authentication canceled")), "cancelled", name);
  assert.equal(classifyUnlockError(new Error("E_BIOMETRIC_CANCELLED: ERROR_USER_CANCELED (10): Cancel")), "cancelled");
});

test("Android lockout, timeout and other prompt errors classify as failed-biometric", () => {
  assert.equal(classifyUnlockError(prompt("E_BIOMETRIC_LOCKOUT", "ERROR_LOCKOUT", 7, "Too many attempts. Try again later.")), "failed-biometric");
  assert.equal(classifyUnlockError(prompt("E_BIOMETRIC_LOCKOUT", "ERROR_LOCKOUT_PERMANENT", 9, "Too many attempts. Fingerprint sensor disabled.")), "failed-biometric");
  assert.equal(classifyUnlockError(prompt("E_BIOMETRIC_LOCKOUT", "ERROR_TIMEOUT", 3, "Timed out")), "failed-biometric");
  assert.equal(classifyUnlockError(prompt("E_BIOMETRIC_ERROR", "ERROR_NO_BIOMETRICS", 11, "No fingerprints enrolled")), "failed-biometric");
  assert.equal(classifyUnlockError(prompt("E_BIOMETRIC_ERROR", "ERROR_HW_UNAVAILABLE", 1, "Hardware unavailable")), "failed-biometric");
});

test("Android invalidated key (biometrics re-enrolled) classifies as no-local-key and goes straight to Recovery", async () => {
  const e = new Error("E_KEY_INVALIDATED: KeyPermanentlyInvalidatedException: Key permanently invalidated");
  assert.equal(classifyUnlockError(e), "no-local-key");
  assert.equal(await ensureUnlocked({ unlock: async () => { throw e; } }), "no-local-key");
  assert.equal(nextRetry(initialRetry, "no-local-key").offerRecovery, true);
  assert.equal(showsFailureLine("no-local-key"), false);
});

test("Android generic keystore and missing-activity errors stay unknown (red line, no false cancel)", () => {
  assert.equal(classifyUnlockError(new Error("E_KEYSTORE: IllegalStateException: stored item is malformed")), "unknown");
  assert.equal(classifyUnlockError(new Error("E_NO_ACTIVITY: no foreground activity to show the unlock prompt")), "unknown");
  assert.equal(showsFailureLine("unknown"), true);
});

test("a cancel never counts toward the three-failure Recovery offer on Android either", () => {
  let s = initialRetry;
  for (let i = 0; i < 5; i++) s = nextRetry(s, classifyUnlockError(prompt("E_BIOMETRIC_CANCELLED", "ERROR_USER_CANCELED", 10, "x")));
  assert.deepEqual(s, initialRetry);
});

test("isTestBuild reads only a literal true from the native constant", () => {
  assert.equal(readTestBuildFlag({ isTestBuild: true }), true);
  assert.equal(readTestBuildFlag({ isTestBuild: false }), false);
  assert.equal(readTestBuildFlag({}), false);          // iOS: constant absent
  assert.equal(readTestBuildFlag(null), false);        // module not in this build
  assert.equal(readTestBuildFlag(undefined), false);
  assert.equal(readTestBuildFlag({ isTestBuild: "true" }), false); // never truthy-coerce a safety flag
  assert.equal(readTestBuildFlag({ isTestBuild: 1 }), false);
});
