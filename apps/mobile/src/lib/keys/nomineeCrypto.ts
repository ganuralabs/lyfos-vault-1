// Nominee flow, slice 1: pure crypto (NOMINEE-FLOW-DESIGN sections 1, 3, 7; KEY-DESIGN-v2 section 4).
// No network, no storage, no UI. Randomness is injectable so tests are deterministic.
//
// Wire formats (all binary, lengths fixed):
//   box        = ephemeralPublic(32) | nonce(24) | ciphertext(32 + 16 tag = 48)   -> 104 bytes for a 32-byte key
//   signature  = Ed25519 (64 bytes)
//   safety QR  = "lyfos-safe:1:" + base64url(sha256 hash, 32 bytes, no padding)
import { ed25519, x25519 } from "@noble/curves/ed25519";
import { hkdf } from "@noble/hashes/hkdf";
import { sha256 } from "@noble/hashes/sha256";
import { xchacha20poly1305 } from "@noble/ciphers/chacha";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { concat, equal, frame, fromBase64, randomBytes, toBase64Url, u32, wipe } from "./bytes";

export type Rng = (n: number) => Uint8Array;

export const LABEL_BOX = "lyfos/v2/nominee-box";
export const LABEL_BOX_AAD = "lyfos/v2/nominee-box-aad";
export const LABEL_BOX_SIG = "lyfos/v2/nominee-box-sig";
export const LABEL_SAFETY = "lyfos/safety/v1";
export const LABEL_CHECK_AAD = "lyfos/v2/nominee-check-aad";
export const LABEL_CHECK_HASH = "lyfos/v2/nominee-check-hash";
export const LABEL_CHECK_SIG = "lyfos/v2/nominee-check-sig";
export const SAFETY_QR_PREFIX = "lyfos-safe:1:";

const NONCE = 24;
const TAG = 16;
const KEY = 32;
export const BOX_LEN = KEY + NONCE + KEY + TAG; // 104

// ---------- 1. key pairs ----------
export interface NomineeKeys {
  boxSecret: Uint8Array;   // X25519 private
  boxPublic: Uint8Array;   // X25519 public
  signSeed: Uint8Array;    // Ed25519 seed (also the private key in noble)
  signSecret: Uint8Array;  // alias of signSeed
  signPublic: Uint8Array;  // Ed25519 public
}

/** Draws 32 bytes for the box key, then 32 bytes for the signing seed. */
export function makeNomineeKeys(rng: Rng = randomBytes): NomineeKeys {
  const boxSecret = rng(32);
  const signSeed = rng(32);
  if (boxSecret.length !== 32 || signSeed.length !== 32) throw new Error("rng must return the requested length");
  return {
    boxSecret, boxPublic: x25519.getPublicKey(boxSecret),
    signSeed, signSecret: signSeed, signPublic: ed25519.getPublicKey(signSeed),
  };
}

// ---------- 2. box ----------
export interface BoxContext {
  ownerIdentityPublic: Uint8Array;
  nomineeId: string;
  docId: string;
  version: number;
  keyVersion: number;
}

export function boxAad(ctx: BoxContext): Uint8Array {
  if (!ctx.nomineeId || !ctx.docId) throw new Error("nomineeId and docId required");
  if (ctx.ownerIdentityPublic.length !== 32) throw new Error("owner identity public key must be 32 bytes");
  return frame(LABEL_BOX_AAD, ctx.ownerIdentityPublic, ctx.nomineeId, ctx.docId, u32(ctx.version), u32(ctx.keyVersion));
}

/** HKDF-SHA256: ikm = ECDH shared secret, salt = ephPub|nomineePub, info = frame(label). */
export function boxKey(shared: Uint8Array, ephPublic: Uint8Array, nomineeBoxPublic: Uint8Array): Uint8Array {
  return hkdf(sha256, shared, concat(ephPublic, nomineeBoxPublic), frame(LABEL_BOX), 32);
}

function sealTo(plain: Uint8Array, nomineeBoxPublic: Uint8Array, aad: Uint8Array, rng: Rng): Uint8Array {
  if (plain.length !== KEY) throw new Error("payload must be 32 bytes");
  if (nomineeBoxPublic.length !== 32) throw new Error("nominee box public key must be 32 bytes");
  const ephSecret = rng(32);
  const nonce = rng(NONCE);
  let shared: Uint8Array | undefined, key: Uint8Array | undefined;
  try {
    const ephPublic = x25519.getPublicKey(ephSecret);
    shared = x25519.getSharedSecret(ephSecret, nomineeBoxPublic); // throws on low-order points
    key = boxKey(shared, ephPublic, nomineeBoxPublic);
    const ct = xchacha20poly1305(key, nonce, aad).encrypt(plain);
    return concat(ephPublic, nonce, ct);
  } finally { wipe(ephSecret, shared, key); }
}

function openFrom(box: Uint8Array, nomineeBoxSecret: Uint8Array, aad: Uint8Array): Uint8Array {
  if (box.length !== BOX_LEN) throw new Error("bad box length");
  if (nomineeBoxSecret.length !== 32) throw new Error("nominee box secret must be 32 bytes");
  const ephPublic = box.subarray(0, 32);
  const nonce = box.subarray(32, 32 + NONCE);
  const ct = box.subarray(32 + NONCE);
  const nomineeBoxPublic = x25519.getPublicKey(nomineeBoxSecret);
  let shared: Uint8Array | undefined, key: Uint8Array | undefined;
  try {
    shared = x25519.getSharedSecret(nomineeBoxSecret, ephPublic);
    key = boxKey(shared, ephPublic, nomineeBoxPublic);
    return xchacha20poly1305(key, nonce, aad).decrypt(ct); // fresh Uint8Array
  } finally { wipe(shared, key); }
}

export function sealBox(docKey: Uint8Array, nomineeBoxPublic: Uint8Array, ctx: BoxContext, rng: Rng = randomBytes): Uint8Array {
  return sealTo(docKey, nomineeBoxPublic, boxAad(ctx), rng);
}
export function openBox(box: Uint8Array, nomineeBoxSecret: Uint8Array, ctx: BoxContext): Uint8Array {
  return openFrom(box, nomineeBoxSecret, boxAad(ctx));
}

// ---------- 3. owner signature over the box tuple ----------
export interface BoxTuple { nomineeId: string; docId: string; version: number; keyVersion: number; box: Uint8Array; }

export function boxSigMessage(t: BoxTuple): Uint8Array {
  if (!t.nomineeId || !t.docId) throw new Error("nomineeId and docId required");
  return frame(LABEL_BOX_SIG, t.nomineeId, t.docId, u32(t.version), u32(t.keyVersion), sha256(t.box));
}
export function signBox(ownerSignSeed: Uint8Array, t: BoxTuple): Uint8Array {
  return ed25519.sign(boxSigMessage(t), ownerSignSeed);
}
export function verifyBox(ownerIdentityPublic: Uint8Array, t: BoxTuple, signature: Uint8Array): boolean {
  try { return ed25519.verify(signature, boxSigMessage(t), ownerIdentityPublic); } catch { return false; }
}

// ---------- 4. safety code ----------
export interface SafetyCode { hash: Uint8Array; words: string[]; qr: string; }

export function safetyCode(ownerIdentityPublic: Uint8Array, nomineeBoxPublic: Uint8Array, nomineeSignPublic: Uint8Array): SafetyCode {
  if (ownerIdentityPublic.length !== 32 || nomineeBoxPublic.length !== 32 || nomineeSignPublic.length !== 32) {
    throw new Error("all keys must be 32 bytes");
  }
  const hash = sha256(frame(LABEL_SAFETY, ownerIdentityPublic, nomineeBoxPublic, nomineeSignPublic));
  return { hash, words: wordsFromHash(hash), qr: SAFETY_QR_PREFIX + toBase64Url(hash) };
}

/** First 44 bits of the hash, as four 11-bit indexes into the BIP39 English list. */
function wordsFromHash(hash: Uint8Array): string[] {
  let n = 0n;
  for (let i = 0; i < 6; i++) n = (n << 8n) | BigInt(hash[i]);
  n >>= 4n; // 48 bits -> top 44
  const out: string[] = [];
  for (let i = 3; i >= 0; i--) out.push(wordlist[Number((n >> BigInt(i * 11)) & 0x7ffn)]);
  return out;
}

/** Constant-time compare of two codes (or raw 32-byte hashes). */
export function safetyCodeMatches(a: SafetyCode | Uint8Array, b: SafetyCode | Uint8Array): boolean {
  const x = a instanceof Uint8Array ? a : a.hash;
  const y = b instanceof Uint8Array ? b : b.hash;
  return x.length === 32 && y.length === 32 && equal(x, y);
}

/** Returns the 32-byte hash, or null when the payload is malformed. */
export function parseSafetyQr(payload: string): Uint8Array | null {
  if (typeof payload !== "string" || !payload.startsWith(SAFETY_QR_PREFIX)) return null;
  const body = payload.slice(SAFETY_QR_PREFIX.length);
  if (body.length !== 43 || /[^A-Za-z0-9_-]/.test(body)) return null;
  try {
    const hash = fromBase64(body.replace(/-/g, "+").replace(/_/g, "/"));
    if (hash.length !== 32 || toBase64Url(hash) !== body) return null; // reject non-canonical tail bits
    return hash;
  } catch { return null; }
}

// ---------- 5. yearly check ----------
export interface CheckContext { ownerIdentityPublic: Uint8Array; nomineeId: string; keyVersion: number; }
export interface CheckChallenge {
  challengeId: string;          // base64url of 16 random bytes; stored next to the box
  box: Uint8Array;              // sealed random 32 bytes, same layout as a doc-key box
  expectedHash: Uint8Array;     // owner keeps this; sha256(frame(label, challengeId, secret))
}

function checkAad(ctx: CheckContext, challengeId: string): Uint8Array {
  if (!ctx.nomineeId || !challengeId) throw new Error("nomineeId and challengeId required");
  if (ctx.ownerIdentityPublic.length !== 32) throw new Error("owner identity public key must be 32 bytes");
  return frame(LABEL_CHECK_AAD, ctx.ownerIdentityPublic, ctx.nomineeId, u32(ctx.keyVersion), challengeId);
}
function checkHash(challengeId: string, secret: Uint8Array): Uint8Array {
  return sha256(frame(LABEL_CHECK_HASH, challengeId, secret));
}
function checkSigMessage(hash: Uint8Array): Uint8Array { return frame(LABEL_CHECK_SIG, hash); }

export function makeCheckChallenge(nomineeBoxPublic: Uint8Array, ctx: CheckContext, rng: Rng = randomBytes): CheckChallenge {
  const challengeId = toBase64Url(rng(16));
  const secret = rng(32);
  try {
    const box = sealTo(secret, nomineeBoxPublic, checkAad(ctx, challengeId), rng);
    return { challengeId, box, expectedHash: checkHash(challengeId, secret) };
  } finally { wipe(secret); }
}

export function answerCheck(
  challenge: { challengeId: string; box: Uint8Array },
  nomineeBoxSecret: Uint8Array, nomineeSignSeed: Uint8Array, ctx: CheckContext,
): Uint8Array {
  const secret = openFrom(challenge.box, nomineeBoxSecret, checkAad(ctx, challenge.challengeId));
  try { return ed25519.sign(checkSigMessage(checkHash(challenge.challengeId, secret)), nomineeSignSeed); }
  finally { wipe(secret); }
}

export function verifyCheckAnswer(nomineeSignPublic: Uint8Array, expectedHash: Uint8Array, signature: Uint8Array): boolean {
  try { return ed25519.verify(signature, checkSigMessage(expectedHash), nomineeSignPublic); } catch { return false; }
}
