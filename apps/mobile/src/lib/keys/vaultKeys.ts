// Key generation for the v2 hierarchy (KEY-DESIGN-v2 section 1).
import { ed25519 } from "@noble/curves/ed25519";
import { hkdf } from "@noble/hashes/hkdf";
import { sha256 } from "@noble/hashes/sha256";
import { frame, randomBytes, u32 } from "./bytes";

export interface IdentityKeyPair {
  /** 32-byte Ed25519 seed. This is the private key. Never log, never send. */
  seed: Uint8Array;
  /** 32-byte Ed25519 public key. */
  publicKey: Uint8Array;
}

export function generateVaultKey(): Uint8Array { return randomBytes(32); }

export function identityFromSeed(seed: Uint8Array): IdentityKeyPair {
  if (seed.length !== 32) throw new Error("identity seed must be 32 bytes");
  return { seed: seed.slice(), publicKey: ed25519.getPublicKey(seed) };
}

export function generateIdentityKeyPair(): IdentityKeyPair {
  return identityFromSeed(randomBytes(32));
}

/** Fresh random document key (the normal path: one per document version). */
export function generateDocKey(): Uint8Array { return randomBytes(32); }

/**
 * Deterministic document key from the vault key, bound to docId and version.
 * Useful when a doc key must be re-derivable; the random path is preferred
 * because a random key can be wrapped to nominees independently of the vault key.
 */
export function deriveDocKey(vaultKey: Uint8Array, docId: string, version: number): Uint8Array {
  if (vaultKey.length !== 32) throw new Error("vault key must be 32 bytes");
  return hkdf(sha256, vaultKey, undefined, frame("lyfos/v2/derive-doc-key", docId, u32(version)), 32);
}

