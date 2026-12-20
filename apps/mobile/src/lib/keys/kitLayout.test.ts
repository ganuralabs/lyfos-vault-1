import { test } from "node:test";
import assert from "node:assert/strict";
import { splitWordColumns, kitWordType, optionState, COMPACT_WIDTH } from "./kitLayout";

const words = Array.from({ length: 24 }, (_, i) => `w${i + 1}`);

test("24 words split 12 and 12, numbered 1 to 12 then 13 to 24", () => {
  const [a, b] = splitWordColumns(words);
  assert.equal(a.length, 12);
  assert.equal(b.length, 12);
  assert.deepEqual(a.map((x) => x.n), Array.from({ length: 12 }, (_, i) => i + 1));
  assert.deepEqual(b.map((x) => x.n), Array.from({ length: 12 }, (_, i) => i + 13));
  assert.equal(a[0].word, "w1");
  assert.equal(b[11].word, "w24");
});

test("an odd count keeps the extra word on the left and loses nothing", () => {
  const [a, b] = splitWordColumns(words.slice(0, 23));
  assert.equal(a.length, 12);
  assert.equal(b.length, 11);
  assert.equal(a.length + b.length, 23);
});

test("word type is 22/28 on phones and 17/24 at 320", () => {
  assert.deepEqual(kitWordType(390), { fontSize: 22, lineHeight: 28, rowHeight: 36 });
  assert.deepEqual(kitWordType(320), { fontSize: 17, lineHeight: 24, rowHeight: 36 });
  assert.equal(kitWordType(COMPACT_WIDTH).fontSize, 17);
  assert.equal(kitWordType(COMPACT_WIDTH + 1).fontSize, 22);
  assert.ok(kitWordType(390, true).fontSize < 17);
});

test("option states: idle, selected, wrong only after a failed check", () => {
  assert.equal(optionState(null, "apple", "pear", false), "idle");
  assert.equal(optionState("plum", "apple", "pear", true), "idle");
  assert.equal(optionState("apple", "apple", "pear", false), "selected");
  assert.equal(optionState("apple", "apple", "pear", true), "wrong");
  assert.equal(optionState("pear", "pear", "pear", true), "selected");
});
