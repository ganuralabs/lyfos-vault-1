// Client side of the signed v2-device requests (card 2026-12-20-lyfos-multi-device). Pure: bytes only. No networking,
// no UI. The same length-framed encoding as checkinBytes, with its own domain, plus the SIGNER ROLE and the ACTION
// inside the bytes, so a signature made as "identity" never verifies as "requester" or "new_device", one made for
// register never verifies for revoke, and a check-in or destructive-action signature (other domain) never verifies here.
// The server builds the identical bytes in supabase/functions/_shared/deviceBytes.ts; both are pinned by the same
// fixed test vectors (deviceBytes.test.ts and supabase/functions/_shared/device.test.ts).
import { frame } from "../keys/bytes";

export const DEVICE_DOMAIN = "lyfos/v2/device";
export type DeviceAction = "register" | "revoke" | "rotate_kit" | "cancel";
export type SignerRole = "identity" | "new_device" | "requester";

/** ownerId = the signed-in user's id (the server takes it from the verified token, never from the body). ts = unix ms. */
export function deviceBytes(role: SignerRole, action: DeviceAction, ownerId: string, fields: string[], ts: number, nonce: string): Uint8Array {
  return frame(DEVICE_DOMAIN, role, action, ownerId, ...fields, String(ts), nonce);
}

export const registerFields = (devicePub: string, label: string | null): string[] => [devicePub, label ?? ""];
export const revokeFields = (requesterPub: string, targetPub: string): string[] => [requesterPub, targetPub];
export const rotateFields = (requesterPub: string, oldKitHash: string, newKitHash: string, e2eeBackup: boolean): string[] =>
  [requesterPub, oldKitHash, newKitHash, e2eeBackup ? "1" : "0"];
export const cancelFields = (requesterPub: string, changeId: string): string[] => [requesterPub, changeId];
