import { test } from "node:test";
import assert from "node:assert/strict";
import { pillScrollPad, pillZone, PILL_CLEARANCE } from "./pillPad";

test("pill pad is pill height + gap + inset + 24", () => {
  assert.equal(pillScrollPad(pillZone(0, 52, 16, 34)), 52 + 16 + 34 + 24);
});
test("a taller (wrapped) pill grows the pad", () => {
  assert.equal(pillScrollPad(pillZone(140.4, 52, 16, 34)), 141 + PILL_CLEARANCE);
});
test("no inset (home button phones)", () => {
  assert.equal(pillScrollPad(pillZone(0, 52, 16, -1)), 52 + 16 + 24);
});
