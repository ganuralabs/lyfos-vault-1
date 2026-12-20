// Reads what the printed Recovery Page carries: either the QR payload
// `lyfos-kit:1:<24 words>` (see kitPdf.ts) or words typed by hand.
import { validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";

export const KIT_WORDS = 24;
const PREFIX = "lyfos-kit:";

export type ParseFail = "not-lyfos" | "version" | "word-count" | "unknown-word" | "checksum";
// Shaped as {ok:true,phrase} | {ok:false,reason}. Written as one interface because this project
// compiles without strictNullChecks, where boolean-literal unions do not narrow.
export interface KitQr { ok: boolean; phrase?: string; reason?: ParseFail }

/** Trim, lowercase, treat commas/newlines/tabs as spaces, drop list numbering ("1." "2)" "3 word"). */
export function normalizePhrase(input: string): string {
  const tokens = input.normalize("NFKD").toLowerCase().replace(/[,;]+/g, " ").split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (const t of tokens) {
    if (/^\d+[.):]?$/.test(t)) continue;          // "1", "1.", "1)"
    const m = /^\d+[.):-]+([a-z]+)$/.exec(t);       // "1.word"
    out.push(m ? m[1] : t);
  }
  return out.join(" ");
}

export interface PhraseCheck { ok: boolean; phrase?: string; reason?: "word-count" | "unknown-word" | "checksum"; count: number; unknownIndex?: number }

/** `unknownIndex` is the 1-based position of the first word not in the English list. */
export function validatePhrase(input: string): PhraseCheck {
  const phrase = normalizePhrase(input);
  const words = phrase ? phrase.split(" ") : [];
  const bad = words.findIndex((w) => !wordlist.includes(w));
  if (bad >= 0) return { ok: false, reason: "unknown-word", count: words.length, unknownIndex: bad + 1 };
  if (words.length !== KIT_WORDS) return { ok: false, reason: "word-count", count: words.length };
  if (!validateMnemonic(phrase, wordlist)) return { ok: false, reason: "checksum", count: words.length };
  return { ok: true, phrase, count: words.length };
}

export function parseKitQr(text: string): KitQr {
  const t = text.trim();
  if (!t.startsWith(PREFIX)) return { ok: false, reason: "not-lyfos" };
  const rest = t.slice(PREFIX.length);
  const i = rest.indexOf(":");
  if (i < 0 || rest.slice(0, i) !== "1") return { ok: false, reason: "version" };
  const words = rest.slice(i + 1).split(" ");
  if (words.length !== KIT_WORDS || words.some((w) => !w)) return { ok: false, reason: "word-count" };
  const v = validatePhrase(words.join(" "));
  if (!v.ok) return { ok: false, reason: v.reason };
  return { ok: true, phrase: v.phrase };
}
