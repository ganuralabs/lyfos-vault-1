// Unlock gate (keys v2): pure, injectable decision logic behind the /unlock-v2 screen.
// `unlock` is keyService.unlockVaultKey: reading the Face ID / passcode locked item is what shows the
// system prompt (iOS: SecItemCopyMatching with kSecUseOperationPrompt). We only classify what happens.
import { wipe } from "./bytes";

export type UnlockOutcome = "unlocked" | "cancelled" | "failed-biometric" | "no-local-key" | "unknown";
export const MAX_FAILURES = 3;

export interface EnsureUnlockedDeps {
  unlock: () => Promise<Uint8Array | null>;
  /** Called once when the system prompt is about to show (UI can note it). Optional. */
  onNeedPrompt?: () => void;
}

/**
 * Maps a thrown keystore error to an outcome. Never logs the message.
 * iOS: messages carry "OSStatus <n>". Android: LyfosKeystoreModule.kt has NO biometric path today
 * (getLocalLocked/setLocalLocked reject with "unsupported: iOS Keychain is iOS-only", classified "unknown"),
 * so the Android patterns below are the AndroidX BiometricPrompt / Keystore names a future native
 * unlock must put in the error message or code: ERROR_USER_CANCELED(10), ERROR_NEGATIVE_BUTTON(13),
 * ERROR_CANCELED(5) -> cancelled; ERROR_LOCKOUT(7), ERROR_LOCKOUT_PERMANENT(9), ERROR_TIMEOUT -> failed-biometric;
 * KeyPermanentlyInvalidatedException (biometrics re-enrolled) -> no-local-key (needs the Recovery Page).
 */
export function classifyUnlockError(e: unknown): UnlockOutcome {
  const raw = e instanceof Error ? `${e.name} ${e.message}` : typeof e === "string" ? e : String((e as any)?.message ?? "");
  const m = raw.toLowerCase();
  // Invalidated key first: its text also contains "biometric". The key is gone for good, not a retryable failure.
  if (/keypermanentlyinvalidated|key permanently invalidated|permanently invalidated|key_permanently_invalidated/.test(m)) return "no-local-key";
  // errSecUserCanceled -128, errSecAuthFailed -25293, errSecInteractionNotAllowed -25308 (e.g. app not active)
  if (/osstatus -128\b|user ?cancel|usercancel|cancell?ed|canceled by user|negative button|error_user_canceled|error_negative_button|error_canceled/.test(m)) return "cancelled";
  if (/osstatus -25293\b|osstatus -25295\b|auth(entication)? failed|authfailed|not recognized|lockout|too many attempts|biometric|user not authenticated|error_timeout/.test(m)) return "failed-biometric";
  return "unknown";
}

export async function ensureUnlocked(d: EnsureUnlockedDeps): Promise<UnlockOutcome> {
  d.onNeedPrompt?.();
  try {
    const key = await d.unlock();
    if (!key) return "no-local-key";
    wipe(key); // we only prove the user can open it; callers re-read when they need the key
    return "unlocked";
  } catch (e) {
    return classifyUnlockError(e);
  }
}

export interface RetryState { failures: number; offerRecovery: boolean; }
export const initialRetry: RetryState = { failures: 0, offerRecovery: false };

/** Retry policy: failures count up on a failed attempt; a cancel is not a failure. After 3, offer the Recovery Page. */
export function nextRetry(s: RetryState, outcome: UnlockOutcome): RetryState {
  if (outcome === "no-local-key") return { ...s, offerRecovery: true };
  if (outcome === "unlocked" || outcome === "cancelled") return s;
  const failures = s.failures + 1;
  return { failures, offerRecovery: s.offerRecovery || failures >= MAX_FAILURES };
}

/** The red line shows only after a real failure, not after a cancel or a missing key. */
export function showsFailureLine(outcome: UnlockOutcome | null): boolean {
  return outcome === "failed-biometric" || outcome === "unknown";
}
