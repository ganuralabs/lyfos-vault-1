import { test } from "node:test";
import assert from "node:assert/strict";
import { KIT_ORDER, LEGACY_ORDER, choiceProgress, kitProgress } from "./stepCount";

test("first run: one shared total, vault choice is step 1, recovery continues from 2", () => {
  const total = choiceProgress(true).total;
  assert.deepEqual(choiceProgress(true), { step: 0, total: 1 + KIT_ORDER.length });
  assert.deepEqual(kitProgress("intro", true), { step: 1, total });
  assert.deepEqual(kitProgress("save", true), { step: 2, total });
  assert.deepEqual(kitProgress("check", true), { step: 3, total });
  assert.deepEqual(kitProgress("done", true), { step: total - 1, total });
});

test("opened alone: only its own steps, from step 1", () => {
  assert.deepEqual(kitProgress("intro", false), { step: 0, total: KIT_ORDER.length });
  assert.deepEqual(kitProgress("done", false), { step: KIT_ORDER.length - 1, total: KIT_ORDER.length });
});

test("writing by hand counts as the save step", () => {
  assert.deepEqual(kitProgress("words", true), kitProgress("save", true));
  assert.deepEqual(kitProgress("words", false), kitProgress("save", false));
});

test("the old flow keeps its own four steps", () => {
  assert.deepEqual(choiceProgress(false), { step: 0, total: LEGACY_ORDER.length });
  assert.equal(LEGACY_ORDER.length, 4);
});

test("every step lands inside the total", () => {
  for (const first of [true, false]) for (const s of ["intro", "save", "words", "check", "done"] as const) {
    const p = kitProgress(s, first);
    assert.ok(p.step >= 0 && p.step < p.total);
  }
});
