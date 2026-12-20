// Nominee sealed box: X25519 ephemeral-static ECDH + HKDF + XChaCha20-Poly1305,
// signed by the owner's Ed25519 identity key (KEY-DESIGN-v2 section 4.4).
import { ed25519, x25519 } from "@noble/curves/ed25519";
import { hkdf } from "@noble/hashes/hkdf";
import { sha256 } from "@noble/hashes/sha256";
import { xchacha20poly1305 } from "@noble/ciphers/chacha";
import { concat, equal, frame, fromBase64, randomBytes, toBase64, u32, wipe } from "./bytes";
import type { IdentityKeyPair } from "./vaultKeys";

export interface NomineeKeyPair { privateKey: Uint8Array; publicKey: Uint8Array; }
export function generateNomineeKeyPair(): NomineeKeyPair {
  const privateKey = randomBytes(32);
  return { privateKey, publicKey: x25519.getPublicKey(privateKey) };
}

/** Wire form. Binary fields are base64. */
export interface NomineeBox {
  v: 1;
  docId: string;
  version: number;
  nomineePub: string;
  ephPub: string;
  nonce: string;
  ct: string;
  sig: string;
}

export class BoxError extends Error {
  constructor(public reason: "format" | "signature" | "mismatch" | "rollback" | "recipient" | "decrypt") {
    super(`nominee box rejected: ${reason}`);
  }
}

function boxHash(ephPub: Uint8Array, nonce: Uint8Array, ct: Uint8Array): Uint8Array {
  return sha256(frame("lyfos/v2/box-hash", ephPub, nonce, ct));
}
function sigMessage(docId: string, version: number, nomineePub: Uint8Array, hash: Uint8Array): Uint8Array {
  return frame("lyfos/v2/box-sig", docId, u32(version), nomineePub, hash);
}
function aeadKey(shared: Uint8Array, ephPub: Uint8Array, nomineePub: Uint8Array): Uint8Array {
  return hkdf(sha256, shared, concat(ephPub, nomineePub), frame("lyfos/v2/nominee-box"), 32);
}
function aeadAad(docId: string, version: number, nomineePub: Uint8Array, ephPub: Uint8Array): Uint8Array {
  return frame("lyfos/v2/nominee-aad", docId, u32(version), nomineePub, ephPub);
}

export function sealNomineeBox(
  docKey: Uint8Array,
  nomineePub: Uint8Array,
  owner: IdentityKeyPair,
  ctx: { docId: string; version: number },
): NomineeBox {
  if (docKey.length !== 32) throw new Error("doc key must be 32 bytes");
  if (nomineePub.length !== 32) throw new Error("nominee public key must be 32 bytes");
  const ephPriv = randomBytes(32);
  const ephPub = x25519.getPublicKey(ephPriv);
  const shared = x25519.getSharedSecret(ephPriv, nomineePub); // throws on low-order points
  const key = aeadKey(shared, ephPub, nomineePub);
  const nonce = randomBytes(24);
  const ct = xchacha20poly1305(key, nonce, aeadAad(ctx.docId, ctx.version, nomineePub, ephPub)).encrypt(docKey);
  const sig = ed25519.sign(sigMessage(ctx.docId, ctx.version, nomineePub, boxHash(ephPub, nonce, ct)), owner.seed);
  wipe(ephPriv, shared, key);
  return {
    v: 1, docId: ctx.docId, version: ctx.version,
    nomineePub: toBase64(nomineePub), ephPub: toBase64(ephPub),
    nonce: toBase64(nonce), ct: toBase64(ct), sig: toBase64(sig),
  };
}

export interface OpenOptions {
  /** Highest version of this doc the nominee has already accepted. Lower is a rollback. */
  lastSeenVersion?: number;
  /** What the nominee's app asked for. A valid box for another doc/version is rejected. */
  expected?: { docId?: string; version?: number };
}

/** Verifies the owner's signature first, then opens. Throws BoxError on any failure. */
export function verifyAndOpenBox(
  nomineePriv: Uint8Array,
  ownerIdentityPub: Uint8Array,
  box: NomineeBox,
  opts: OpenOptions = {},
): Uint8Array {
  let nomineePub: Uint8Array, ephPub: Uint8Array, nonce: Uint8Array, ct: Uint8Array, sig: Uint8Array;
  try {
    if (box.v !== 1 || typeof box.docId !== "string" || !box.docId) throw 0;
    u32(box.version);
    nomineePub = fromBase64(box.nomineePub); ephPub = fromBase64(box.ephPub);
    nonce = fromBase64(box.nonce); ct = fromBase64(box.ct); sig = fromBase64(box.sig);
    if (nomineePub.length !== 32 || ephPub.length !== 32 || nonce.length !== 24 || sig.length !== 64 || ct.length !== 48) throw 0;
  } catch { throw new BoxError("format"); }

  let ok = false;
  try { ok = ed25519.verify(sig, sigMessage(box.docId, box.version, nomineePub, boxHash(ephPub, nonce, ct)), ownerIdentityPub); }
  catch { ok = false; }
  if (!ok) throw new BoxError("signature");

  if (opts.expected?.docId !== undefined && opts.expected.docId !== box.docId) throw new BoxError("mismatch");
  if (opts.expected?.version !== undefined && opts.expected.version !== box.version) throw new BoxError("mismatch");
  if (opts.lastSeenVersion !== undefined && box.version < opts.lastSeenVersion) throw new BoxError("rollback");

  if (!equal(x25519.getPublicKey(nomineePriv), nomineePub)) throw new BoxError("recipient");

  let shared: Uint8Array | undefined, key: Uint8Array | undefined;
  try {
    shared = x25519.getSharedSecret(nomineePriv, ephPub);
    key = aeadKey(shared, ephPub, nomineePub);
    return xchacha20poly1305(key, nonce, aeadAad(box.docId, box.version, nomineePub, ephPub)).decrypt(ct);
  } catch { throw new BoxError("decrypt"); }
  finally { wipe(shared, key); }
}
