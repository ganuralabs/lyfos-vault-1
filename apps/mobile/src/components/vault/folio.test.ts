import test from "node:test";
import assert from "node:assert/strict";
import { ageLabel, isStale, lastFour, vaultSubtitle } from "./folio";

const now = Date.parse("2026-12-19T12:00:00Z");
const ago = (days: number) => new Date(now - days * 86_400_000).toISOString();

test("ageLabel", () => {
  assert.equal(ageLabel(ago(0), now), "Today");
  assert.equal(ageLabel(ago(1), now), "Yesterday");
  assert.equal(ageLabel(ago(5), now), "5 d");
  assert.equal(ageLabel(ago(95), now), "3 mo");
  assert.equal(ageLabel(ago(800), now), "2 y");
  assert.equal(ageLabel(undefined, now), "");
});

test("isStale", () => {
  assert.equal(isStale(ago(90), now), false);
  assert.equal(isStale(ago(91), now), true);
  assert.equal(isStale(undefined, now), true);
});

test("lastFour never exposes more than four digits", () => {
  assert.equal(lastFour("card", "Visa •••• 4821"), "4821");
  assert.equal(lastFour("bank_account", "A/C 50100123456789"), "6789");
  assert.equal(lastFour("password", "you@example.com"), null);
  assert.equal(lastFour("pin", "1234"), null);
  assert.equal(lastFour("identity_document", "M1234567"), "4567");
  assert.equal(lastFour("insurance_policy", "ab"), null);
});

test("vaultSubtitle", () => {
  assert.equal(vaultSubtitle(23, null), "23 records, kept for your family.");
  assert.equal(vaultSubtitle(1, null), "1 record, kept for your family.");
  assert.equal(vaultSubtitle(0, null), "Nothing kept yet.");
  assert.equal(vaultSubtitle(9, 11), "9 of 11 records on Free.");
  assert.equal(vaultSubtitle(11, 11), "11 of 11 records on Free.");
  assert.equal(vaultSubtitle(3, 11), "3 records, kept for your family.");
});
