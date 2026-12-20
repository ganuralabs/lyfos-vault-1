// Safety code (KEY-DESIGN-v2 4.3): both phones derive the same short code
// from both identity public keys, independent of who is "owner".
import { sha256 } from "@noble/hashes/sha256";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { frame, toBase64Url, concat, utf8, equal } from "./bytes";

// Fixed 256-word list: every 8th word of the BIP39 English list (index 0, 8, ... 2040).
const WORDS: readonly string[] = Array.from({ length: 256 }, (_, i) => wordlist[i * 8]);
export const SAFETY_WORDLIST: readonly string[] = WORDS;

function cmp(a: Uint8Array, b: Uint8Array): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

export function safetyDigest(pubA: Uint8Array, pubB: Uint8Array): Uint8Array {
  const [lo, hi] = cmp(pubA, pubB) <= 0 ? [pubA, pubB] : [pubB, pubA];
  return sha256(frame("lyfos/v2/safety-code", lo, hi));
}

export interface SafetyCode {
  words: string[];   // 8 words (64 bits), compare out loud
  digits: string;    // 12 digits, grouped 4-4-4
  qr: string;        // payload for QR scan; carries the full 256-bit digest
}

export function deriveSafetyCode(pubA: Uint8Array, pubB: Uint8Array): SafetyCode {
  if (equal(pubA, pubB)) throw new Error("safety code needs two different keys");
  const d = safetyDigest(pubA, pubB);
  const words = Array.from(d.subarray(0, 8), (b) => WORDS[b]);
  let n = 0n;
  for (const b of d.subarray(8, 16)) n = (n << 8n) | BigInt(b);
  const digits = (n % 1_000_000_000_000n).toString().padStart(12, "0");
  return {
    words,
    digits: `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8, 12)}`,
    qr: `lyfos-safety:1:${toBase64Url(d)}`,
  };
}

/** Compare a scanned QR payload against the code computed locally from both keys. */
export function qrMatches(scanned: string, pubA: Uint8Array, pubB: Uint8Array): boolean {
  const mine = utf8(deriveSafetyCode(pubA, pubB).qr);
  const theirs = utf8(scanned);
  return equal(concat(mine), concat(theirs));
}
