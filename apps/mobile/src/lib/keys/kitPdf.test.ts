import { test } from "node:test";
import assert from "node:assert/strict";
import { generateRecoveryPhrase } from "./recoveryKit";
import { buildKitHtml, formatKitDate, kitPayload } from "./kitPdf";
import { qrMatrix, qrSvgString } from "./qrSvg";

const phrase = generateRecoveryPhrase();
const base = { phrase, ownerName: "Asha Rao", dateISO: "2026-12-20", appName: "Lyfos" };

test("kit html has all 24 words in order", () => {
  const html = buildKitHtml(base);
  const got = [...html.matchAll(/<span class="n">(\d+)<\/span><span class="w">([a-z]+)<\/span>/g)];
  assert.equal(got.length, 24);
  assert.deepEqual(got.map((m) => m[2]), phrase.split(" "));
  assert.deepEqual(got.map((m) => Number(m[1])), Array.from({ length: 24 }, (_, i) => i + 1));
  assert.equal((html.match(/class="group"/g) ?? []).length, 6);
});
test("kit html escapes owner name", () => {
  const html = buildKitHtml({ ...base, ownerName: "<script>alert(1)</script> & \"Q\"" });
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("&amp;"));
});
test("kit html is offline, has date, instructions and qr svg", () => {
  const html = buildKitHtml(base);
  assert.ok(!/https?:\/\//.test(html.replace('xmlns="http://www.w3.org/2000/svg"', "")));
  assert.ok(html.includes("20 December 2026"));
  assert.ok(html.includes("Keep this page with your will and property papers."));
  assert.ok(html.includes("Anyone who holds this page can open your vault."));
  assert.ok(html.includes("<svg") && html.includes("<path"));
});
test("date formatting", () => assert.equal(formatKitDate("2026-01-05T10:00:00Z"), "5 January 2026"));
test("qr matrix: square, finder patterns, version for kit payload", () => {
  const m = qrMatrix(kitPayload(phrase));
  const n = m.length;
  assert.ok(m.every((r) => r.length === n));
  assert.equal((n - 17) % 4, 0);
  const ver = (n - 17) / 4;
  assert.ok(ver >= 8 && ver <= 14, `version ${ver}`);
  for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    for (let i = 0; i < 7; i++) {
      assert.ok(m[r][c + i] && m[r + 6][c + i] && m[r + i][c] && m[r + i][c + 6]);
    }
    assert.ok(!m[r + 1][c + 1] && m[r + 2][c + 2] && m[r + 3][c + 3]);
  }
});
test("qr matrix known string 'HELLO' is version 1 (21 modules) and deterministic", () => {
  const a = qrMatrix("HELLO"), b = qrMatrix("HELLO");
  assert.equal(a.length, 21);
  assert.deepEqual(a, b);
});
test("qr svg string size and quiet zone", () => {
  const s = qrSvgString("HELLO", 120);
  assert.ok(s.includes('width="120"') && s.includes('viewBox="0 0 29 29"'));
});
