// Recovery Kit (KEY-DESIGN-v2 section 2): 24-word phrase from 256 bits of
// entropy, used to seal {vaultKey, identitySeed}. The phrase carries a full
// 256 bits so HKDF is sufficient; no slow password KDF is needed.
import { entropyToMnemonic, mnemonicToEntropy, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { hkdf } from "@noble/hashes/hkdf";
import { sha256 } from "@noble/hashes/sha256";
import { xchacha20poly1305 } from "@noble/ciphers/chacha";
import { frame, fromBase64, randomBytes, randomInt, toBase64, concat, wipe } from "./bytes";

export const PHRASE_WORDS = 24;
export interface KitSecrets { vaultKey: Uint8Array; identitySeed: Uint8Array; }
export interface KitBlob { v: 1; alg: "xchacha20poly1305"; kdf: "hkdf-sha256"; salt: string; nonce: string; ct: string; }

export class RecoveryError extends Error {
  constructor(public reason: "phrase" | "format" | "decrypt") { super(`recovery kit rejected: ${reason}`); }
}

export function normalizePhrase(p: string): string {
  return p.normalize("NFKD").trim().toLowerCase().split(/\s+/).join(" ");
}

export function generateRecoveryPhrase(): string {
  const e = randomBytes(32);
  const p = entropyToMnemonic(e, wordlist);
  wipe(e);
  return p;
}

function kitKey(phrase: string, salt: Uint8Array): Uint8Array {
  const p = normalizePhrase(phrase);
  if (p.split(" ").length !== PHRASE_WORDS || !validateMnemonic(p, wordlist)) throw new RecoveryError("phrase");
  const entropy = mnemonicToEntropy(p, wordlist);
  const key = hkdf(sha256, entropy, salt, frame("lyfos/v2/recovery-kit"), 32);
  wipe(entropy);
  return key;
}
const AAD = frame("lyfos/v2/recovery-kit-aad", "1");

export function sealRecoveryKit(phrase: string, secrets: KitSecrets): string {
  if (secrets.vaultKey.length !== 32 || secrets.identitySeed.length !== 32) throw new Error("secrets must be 32 bytes each");
  const salt = randomBytes(16), nonce = randomBytes(24);
  const key = kitKey(phrase, salt);
  const pt = concat(secrets.vaultKey, secrets.identitySeed);
  const ct = xchacha20poly1305(key, nonce, AAD).encrypt(pt);
  wipe(key, pt);
  const blob: KitBlob = { v: 1, alg: "xchacha20poly1305", kdf: "hkdf-sha256", salt: toBase64(salt), nonce: toBase64(nonce), ct: toBase64(ct) };
  return JSON.stringify(blob);
}

export function openRecoveryKit(phrase: string, blobJson: string): KitSecrets {
  let salt: Uint8Array, nonce: Uint8Array, ct: Uint8Array;
  try {
    const b = JSON.parse(blobJson);
    if (b?.v !== 1 || b.alg !== "xchacha20poly1305" || b.kdf !== "hkdf-sha256") throw 0;
    salt = fromBase64(b.salt); nonce = fromBase64(b.nonce); ct = fromBase64(b.ct);
    if (salt.length !== 16 || nonce.length !== 24 || ct.length !== 64 + 16) throw 0;
  } catch { throw new RecoveryError("format"); }
  const key = kitKey(phrase, salt);
  try {
    const pt = xchacha20poly1305(key, nonce, AAD).decrypt(ct);
    const out = { vaultKey: pt.slice(0, 32), identitySeed: pt.slice(32, 64) };
    wipe(pt);
    return out;
  } catch { throw new RecoveryError("decrypt"); }
  finally { wipe(key); }
}

/** n distinct random word positions (0-based), sorted ascending. */
export function pickChallengeIndexes(n = 3, total = PHRASE_WORDS): number[] {
  if (n > total) throw new Error("n > total");
  const s = new Set<number>();
  while (s.size < n) s.add(randomInt(total));
  return [...s].sort((a, b) => a - b);
}

export function checkChallenge(phrase: string, answers: { index: number; word: string }[]): boolean {
  const words = normalizePhrase(phrase).split(" ");
  if (answers.length === 0) return false;
  let ok = true;
  for (const a of answers) {
    const w = words[a.index];
    if (w === undefined || w !== a.word.normalize("NFKD").trim().toLowerCase()) ok = false;
  }
  return ok;
}
