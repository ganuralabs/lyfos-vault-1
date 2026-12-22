// Client side of the signed check-in (RELEASE-ENGINE-DESIGN section 2). Pure: bytes and status mapping only.
// No networking, no UI. The sign-on-unlock wiring and the banner come in slice 4.
//
// The signed bytes use the same length-framed encoding as canonicalBytes (keys/deviceSign.ts) with their own
// domain string, so a signature made for a destructive action can never verify as a check-in, and the reverse.
// The server builds the identical bytes in supabase/functions/_shared/checkinBytes.ts; both are pinned by the
// same fixed test vector.
import { frame } from "../keys/bytes";

export const CHECKIN_DOMAIN = "lyfos/v2/checkin";

/** ownerId = the signed-in user's id (the server takes it from the verified token, never from the body). ts = unix ms. */
export function checkinBytes(ownerId: string, ts: number, nonce: string): Uint8Array {
  return frame(CHECKIN_DOMAIN, ownerId, String(ts), nonce);
}

/** The JSON body to POST to v2-checkin: signature is the device key's DER ECDSA over checkinBytes, base64. */
export function checkinBody(ts: number, nonce: string, sig: string): { ts: number; nonce: string; sig: string } {
  return { ts, nonce, sig };
}

// ---------------------------------------------------------------- results and what the app must tell the person
export type RefusalReason = "malformed" | "no_key" | "key_mismatch" | "bad_signature" | "stale_ts" | "unauthorized";

export type CheckinOutcome =
  | { kind: "ok" }
  | { kind: "refused"; reason: RefusalReason }
  | { kind: "offline" }
  | { kind: "server_error" };

/** Map the HTTP answer of v2-checkin to an outcome. 409 "replayed" means already checked in, so it is ok. */
export function outcomeFromResponse(status: number, body: unknown): CheckinOutcome {
  const code = body && typeof body === "object" ? (body as { code?: unknown }).code : undefined;
  if (status === 200) return { kind: "ok" };
  if (status === 409 && code === "replayed") return { kind: "ok" };
  if (status === 401) return { kind: "refused", reason: "unauthorized" };
  if (status === 422 || status === 400 || status === 413) {
    const known: RefusalReason[] = ["malformed", "no_key", "key_mismatch", "bad_signature", "stale_ts"];
    const reason = known.find((r) => r === code) ?? "malformed";
    return { kind: "refused", reason };
  }
  return { kind: "server_error" };
}

/** A failed attempt that is offline for less than this is not worth telling the person about. */
export const BRIEF_OFFLINE_MS = 24 * 60 * 60 * 1000;

export interface CheckinStatus {
  /** false only for ok, or for a brief offline period. */
  show: boolean;
  tone: "none" | "notice" | "important";
  title: string;
  body: string;
  /** What the person can do about it, in plain words. */
  action: string;
}

const HIDDEN: CheckinStatus = { show: false, tone: "none", title: "", body: "", action: "" };

/**
 * What the UI must show. `offlineForMs` is how long check-ins have been failing for lack of a connection
 * (0 or omitted when unknown). Everything except ok and a brief offline period must be shown.
 */
export function checkinStatus(outcome: CheckinOutcome, offlineForMs = 0): CheckinStatus {
  switch (outcome.kind) {
    case "ok":
      return HIDDEN;
    case "offline":
      if (offlineForMs < BRIEF_OFFLINE_MS) return HIDDEN;
      return {
        show: true, tone: "notice",
        title: "Lyfos could not say you are okay",
        body: "This phone has been offline for more than a day, so Lyfos could not record that you are still using it.",
        action: "Connect to the internet and open Lyfos again.",
      };
    case "server_error":
      return {
        show: true, tone: "notice",
        title: "Lyfos could not reach its server",
        body: "Your check-in did not go through. Nothing is released because of this, but your inactivity clock did not restart.",
        action: "Try again in a little while.",
      };
    case "refused":
      switch (outcome.reason) {
        case "stale_ts":
          return {
            show: true, tone: "important",
            title: "Your phone's date or time looks wrong",
            body: "Lyfos could not accept your check-in because the time on this phone is off by more than a few minutes. Your inactivity clock did not restart.",
            action: "Turn on automatic date and time in your phone settings, then open Lyfos again.",
          };
        case "unauthorized":
          return {
            show: true, tone: "important",
            title: "You are signed out",
            body: "Lyfos could not record your check-in because you are no longer signed in. Your inactivity clock did not restart.",
            action: "Sign in again.",
          };
        case "no_key":
        case "key_mismatch":
          return {
            show: true, tone: "important",
            title: "This phone is not set up to check in",
            body: "Your check-ins are not being accepted from this phone, so your inactivity clock is not restarting. This can happen after moving to a new phone.",
            action: "Open Release settings to set this phone up again.",
          };
        case "bad_signature":
        case "malformed":
        default:
          return {
            show: true, tone: "important",
            title: "Lyfos could not confirm it is you",
            body: "Your check-in was refused, so your inactivity clock did not restart. If this keeps happening, release of your documents will be delayed, not hurried.",
            action: "Close and reopen Lyfos. If it keeps happening, contact support.",
          };
      }
  }
}
