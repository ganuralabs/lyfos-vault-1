import { test } from "node:test";
import assert from "node:assert/strict";
import { decideEntry } from "./entryRoute";

test("signed out goes to sign-in whatever else is true", () => {
  for (const hasLocalVault of [true, false]) for (const hasServerKit of [true, false, null])
    assert.equal(decideEntry({ signedIn: false, hasLocalVault, hasServerKit }), "sign-in");
});
test("local vault goes home, even if a server kit exists", () => {
  assert.equal(decideEntry({ signedIn: true, hasLocalVault: true, hasServerKit: true }), "home");
  assert.equal(decideEntry({ signedIn: true, hasLocalVault: true, hasServerKit: false }), "home");
});
test("no local vault but a server kit goes to restore (new phone)", () => {
  assert.equal(decideEntry({ signedIn: true, hasLocalVault: false, hasServerKit: true }), "restore");
});
test("no local vault and no server kit goes to create", () => {
  assert.equal(decideEntry({ signedIn: true, hasLocalVault: false, hasServerKit: false }), "create");
});
test("unknown server answer falls through to create (create re-checks)", () => {
  assert.equal(decideEntry({ signedIn: true, hasLocalVault: false, hasServerKit: null }), "create");
});

import { decideChoice } from "./entryRoute";
test("choice screen: legacy (v2 off) always leads with create", () => {
  for (const serverKit of [true, false, null, undefined] as const) assert.equal(decideChoice({ v2: false, serverKit }), "create-first");
});
test("choice screen: waits while the server has not answered", () => {
  assert.equal(decideChoice({ v2: true, serverKit: undefined }), "checking");
});
test("choice screen: a server kit means restore-first, create is not offered", () => {
  assert.equal(decideChoice({ v2: true, serverKit: true }), "restore-first");
});
test("choice screen: no kit or unknown leads with create", () => {
  assert.equal(decideChoice({ v2: true, serverKit: false }), "create-first");
  assert.equal(decideChoice({ v2: true, serverKit: null }), "create-first");
});
