// Document encryption and key wrapping. XChaCha20-Poly1305, 24-byte random
// nonces (safe to draw at random), AAD binds docId and version.
import { xchacha20poly1305 } from "@noble/ciphers/chacha";
import { concat, frame, randomBytes, u32 } from "./bytes";

const NONCE = 24;
export interface DocContext { docId: string; version: number; }

function aad(label: string, ctx: DocContext): Uint8Array {
  if (!ctx.docId) throw new Error("docId required");
  return frame(label, ctx.docId, u32(ctx.version));
}

function seal(key: Uint8Array, plaintext: Uint8Array, a: Uint8Array): Uint8Array {
  if (key.length !== 32) throw new Error("key must be 32 bytes");
  const nonce = randomBytes(NONCE);
  const ct = xchacha20poly1305(key, nonce, a).encrypt(plaintext);
  return concat(nonce, ct);
}

function open(key: Uint8Array, blob: Uint8Array, a: Uint8Array): Uint8Array {
  if (key.length !== 32) throw new Error("key must be 32 bytes");
  if (blob.length < NONCE + 16) throw new Error("ciphertext too short");
  return xchacha20poly1305(key, blob.subarray(0, NONCE), a).decrypt(blob.subarray(NONCE));
}

/** Returns nonce(24) || ciphertext || tag(16). */
export function encryptDocument(docKey: Uint8Array, plaintext: Uint8Array, ctx: DocContext): Uint8Array {
  return seal(docKey, plaintext, aad("lyfos/v2/doc", ctx));
}
export function decryptDocument(docKey: Uint8Array, blob: Uint8Array, ctx: DocContext): Uint8Array {
  return open(docKey, blob, aad("lyfos/v2/doc", ctx));
}

/** Wrap a document key under the vault key. Separate AAD domain from document bodies. */
export function wrapDocKey(vaultKey: Uint8Array, docKey: Uint8Array, ctx: DocContext): Uint8Array {
  if (docKey.length !== 32) throw new Error("doc key must be 32 bytes");
  return seal(vaultKey, docKey, aad("lyfos/v2/wrap", ctx));
}
export function unwrapDocKey(vaultKey: Uint8Array, wrapped: Uint8Array, ctx: DocContext): Uint8Array {
  return open(vaultKey, wrapped, aad("lyfos/v2/wrap", ctx));
}


/** Small metadata seal (title, mime, kind, size) under the doc key. Own AAD domain, so a meta blob
 * can never be opened as a document body or the other way round. */
export function sealDocMeta(docKey: Uint8Array, plaintext: Uint8Array, ctx: DocContext): Uint8Array {
  return seal(docKey, plaintext, aad("lyfos/v2/doc-meta", ctx));
}
export function openDocMeta(docKey: Uint8Array, blob: Uint8Array, ctx: DocContext): Uint8Array {
  return open(docKey, blob, aad("lyfos/v2/doc-meta", ctx));
}
