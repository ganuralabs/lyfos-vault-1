// Device-key signatures for destructive actions (KEY-DESIGN-v2 section 7).
// The keystore is injected so tests (and the software fallback) can swap it.
import { p256 } from "@noble/curves/p256";
import { sha256 } from "@noble/hashes/sha256";
import { equal, frame, toBase64 } from "./bytes";

export type DestructiveAction =
  | "delete-document" | "remove-nominee" | "change-sign-in-number"
  | "cancel-release" | "confirm-release";

export interface DestructivePayload {
  action: DestructiveAction;
  targetId: string;
  ts: number;     // unix ms
  nonce: string;  // server-issued or random, single use
}

export interface DeviceKeystore {
  createDeviceKey(alias: string): Promise<{ publicKey: string; hardwareBacked: boolean }>;
  sign(alias: string, b64Data: string): Promise<string>;
  deviceKeyInfo(alias: string): Promise<{ hardwareBacked: boolean; level?: string }>;
}

/** Fixed field order, length-framed. Both signer and verifier build the same bytes. */
export function canonicalBytes(p: DestructivePayload): Uint8Array {
  return frame("lyfos/v2/destructive", p.action, p.targetId, String(p.ts), p.nonce);
}

async function defaultKeystore(): Promise<DeviceKeystore> {
  const m = await import("../../../modules/lyfos-keystore");
  return m as unknown as DeviceKeystore;
}

export async function signDestructive(
  alias: string, payload: DestructivePayload, ks?: DeviceKeystore,
): Promise<{ payload: DestructivePayload; signature: string }> {
  const k = ks ?? (await defaultKeystore());
  const signature = await k.sign(alias, toBase64(canonicalBytes(payload)));
  return { payload, signature };
}

/** Report whether the device key is hardware backed; callers must surface "software" to the user/server. */
export async function deviceKeyInfo(alias: string, ks?: DeviceKeystore): Promise<{ hardwareBacked: boolean; level: string }> {
  const k = ks ?? (await defaultKeystore());
  const i = await k.deviceKeyInfo(alias);
  return { hardwareBacked: i.hardwareBacked, level: i.level ?? (i.hardwareBacked ? "hardware" : "software") };
}

// SubjectPublicKeyInfo prefix for an uncompressed P-256 point (65 bytes follow).
const SPKI_P256 = Uint8Array.from([
  0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
  0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00,
]);

export function p256PointFromSpki(spki: Uint8Array): Uint8Array {
  if (spki.length !== SPKI_P256.length + 65 || !equal(spki.subarray(0, SPKI_P256.length), SPKI_P256) || spki[SPKI_P256.length] !== 0x04)
    throw new Error("not a P-256 SPKI public key");
  return spki.slice(SPKI_P256.length);
}

/** Verify DER ECDSA(SHA-256) over the canonical payload. Never throws on a bad signature. */
export function verifyDestructive(spkiDer: Uint8Array, payload: DestructivePayload, derSignature: Uint8Array): boolean {
  try {
    const point = p256PointFromSpki(spkiDer);
    // Keystores do not normalise to low-S, so accept both.
    return p256.verify(derSignature, sha256(canonicalBytes(payload)), point, { lowS: false, format: "der" } as any);
  } catch { return false; }
}

