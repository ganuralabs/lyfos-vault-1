import { test } from "node:test";
import assert from "node:assert/strict";
import { restoreNoticeParam, restoreNoticeText, VAULT_EXISTS_NOTICE } from "./restoreNotice";

test("a dropped create routes to restore with the exists notice", () => {
  assert.equal(restoreNoticeParam(true), "exists");
  assert.equal(restoreNoticeText(restoreNoticeParam(true)), "Your vault already exists, so let's restore it instead.");
  assert.equal(VAULT_EXISTS_NOTICE, restoreNoticeText("exists"));
});
test("no flag means no notice", () => {
  assert.equal(restoreNoticeParam(false), null);
  assert.equal(restoreNoticeText(undefined), null);
  assert.equal(restoreNoticeText("something-else"), null);
  assert.equal(restoreNoticeText(["exists"]), VAULT_EXISTS_NOTICE);
});
