import test from "node:test";
import assert from "node:assert/strict";
import { formatPhoneNoBreak } from "./phoneDisplay";

test("a +91 number is grouped 5-5 with non-breaking spaces only", () => {
  const out = formatPhoneNoBreak("+919876543210");
  assert.equal(out, "+91\u00A098765\u00A043210");
  assert.ok(!out.includes(" "), "no ordinary space to break on");
});

test("other input is left alone", () => {
  assert.equal(formatPhoneNoBreak("+91987"), "+91987");
  assert.equal(formatPhoneNoBreak("+14155550123"), "+14155550123");
  assert.equal(formatPhoneNoBreak(""), "");
});
