// Server side of the signed v2-device request bytes. Must stay byte-for-byte identical to the client builder in
// apps/mobile/src/lib/release/deviceBytes.ts; both are pinned by the same fixed test vectors.
// Same length-framed encoding as checkinBytes, with its own domain, plus the SIGNER ROLE and the ACTION inside the
// bytes: a signature made as "identity" can never verify as "requester" or "new_device", one made for register can
// never verify for revoke, and a check-in or destructive-action signature (other domain) can never verify here.
import { frame } from "./checkinBytes.ts";

export const DEVICE_DOMAIN = "lyfos/v2/device";
export type DeviceAction = "register" | "revoke" | "rotate_kit" | "cancel";
export type SignerRole = "identity" | "new_device" | "requester";

/** ownerId comes from the verified token, never from the body. fields are the action's fields in the order below. */
export function deviceBytes(role: SignerRole, action: DeviceAction, ownerId: string, fields: string[], ts: number, nonce: string): Uint8Array {
  return frame(DEVICE_DOMAIN, role, action, ownerId, ...fields, String(ts), nonce);
}

export const registerFields = (devicePub: string, label: string | null): string[] => [devicePub, label ?? ""];
export const revokeFields = (requesterPub: string, targetPub: string): string[] => [requesterPub, targetPub];
export const rotateFields = (requesterPub: string, oldKitHash: string, newKitHash: string, e2eeBackup: boolean): string[] =>
  [requesterPub, oldKitHash, newKitHash, e2eeBackup ? "1" : "0"];
export const cancelFields = (requesterPub: string, changeId: string): string[] => [requesterPub, changeId];
