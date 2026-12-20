// Run: node --import tsx --test src/lib/keys/kitQr.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateRecoveryPhrase } from "./recoveryKit";
import { kitPayload } from "./kitPdf";
import { parseKitQr, normalizePhrase, validatePhrase } from "./kitQr";

const phrase = generateRecoveryPhrase();

test("good payload round-trips with kitPayload", () => {
  assert.deepEqual(parseKitQr(kitPayload(phrase)), { ok: true, phrase });
});
test("wrong prefix", () => {
  assert.deepEqual(parseKitQr("https://example.com"), { ok: false, reason: "not-lyfos" });
  assert.deepEqual(parseKitQr(phrase), { ok: false, reason: "not-lyfos" });
});
test("wrong version", () => {
  assert.deepEqual(parseKitQr(`lyfos-kit:2:${phrase}`), { ok: false, reason: "version" });
  assert.deepEqual(parseKitQr(`lyfos-kit:${phrase}`), { ok: false, reason: "version" });
});
test("23 words", () => {
  const p = phrase.split(" ").slice(0, 23).join(" ");
  assert.deepEqual(parseKitQr(`lyfos-kit:1:${p}`), { ok: false, reason: "word-count" });
});
test("bad checksum", () => {
  const w = phrase.split(" ");
  for (const cand of ["abandon", "ability", "able", "about"]) {
    w[23] = cand;
    if (w.join(" ") !== phrase && !validatePhrase(w.join(" ")).ok) break;
  }
  assert.deepEqual(parseKitQr(`lyfos-kit:1:${w.join(" ")}`), { ok: false, reason: "checksum" });
});
test("unknown word is located by 1-based index", () => {
  const w = phrase.split(" ");
  w[6] = "lyfosxyz";
  const v = validatePhrase(w.join(" "));
  assert.equal(v.ok, false);
  if (!v.ok) { assert.equal(v.reason, "unknown-word"); assert.equal(v.unknownIndex, 7); }
  assert.deepEqual(parseKitQr(`lyfos-kit:1:${w.join(" ")}`), { ok: false, reason: "unknown-word" });
});
test("messy typed input normalises", () => {
  const w = phrase.split(" ");
  const messy = "  " + w.map((x, i) => `${i + 1}. ${x.toUpperCase()}`).join("\n") + " \n";
  assert.equal(normalizePhrase(messy), phrase);
  assert.equal(validatePhrase(messy).ok, true);
  assert.equal(validatePhrase(messy).phrase, phrase);
  assert.equal(normalizePhrase(w.map((x, i) => `${i + 1} ${x}`).join(", ")), phrase);
});
test("too few typed words reports the count", () => {
  const v = validatePhrase(phrase.split(" ").slice(0, 10).join(" "));
  assert.equal(v.ok, false);
  if (!v.ok) { assert.equal(v.reason, "word-count"); assert.equal(v.count, 10); }
});
