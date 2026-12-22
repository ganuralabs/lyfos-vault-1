// Test helper: the vault IDENTITY key signs exactly like the client (@noble/curves ed25519 over a 32-byte seed,
// see apps/mobile/src/lib/keys/vaultKeys.ts). Public key base64 = 44 chars, signature base64 = 88 chars. Test code only.
import { ed25519 } from "@noble/curves/ed25519";

const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");

export function newIdentity() {
  const seed = crypto.getRandomValues(new Uint8Array(32));
  return { seed, pubB64: b64(ed25519.getPublicKey(seed)) };
}
export function signEd(seed: Uint8Array, data: Uint8Array): string { return b64(ed25519.sign(data, seed)); }
