import { test } from "node:test";
import assert from "node:assert/strict";
import { balanceHeadline, NBSP, shortStrings, welcome, emailAuth, emailTitle, vaultChoice, recovery, restore, add } from "./screenCopy";

test("short strings are sentence case with no trailing period or exclamation", () => {
  for (const s of shortStrings) {
    assert.ok(!/[.!]$/.test(s), `trailing punctuation: ${s}`);
    // No Title Case: after the first word, a capitalised word is only allowed for proper names and "I".
    const rest = s.split(/\s+/).slice(1).filter((w) => /^[A-Z][a-z]/.test(w) && !["Lyfos", "Face", "ID", "Files", "I"].includes(w));
    assert.deepEqual(rest, [], `title case: ${s}`);
  }
});

test("spec strings from table 3.4", () => {
  assert.equal(welcome.headline, "Keep what matters, then pass it on");
  assert.equal(welcome.phoneLabel, "Your mobile number");
  assert.equal(add.title, "Add document");
  assert.equal(add.nameTitle, "Name this document");
  assert.equal(add.seal, "Seal it");
  assert.equal(add.camera, "Scan with camera");
  assert.equal(add.edit, "Edit details");
  assert.equal(add.opening, "Opening your document");
  assert.equal(add.shareTitle, "Share with your trusted people");
  assert.equal(add.shareSub, "Off until you turn it on. Opens only after 90 days of no sign of you");
  assert.equal(recovery.savedBody, "Your vault can come back on any phone, as long as this page is safe");
  assert.equal(recovery.introCaption, "Keep it with your will and property papers");
  assert.equal(restore.doneBody, "Your vault is open on this phone");
  assert.equal(vaultChoice.bullets[2], "Released only to people you choose");
});

test("welcome back appears once per screen: restore has one title and one body", () => {
  assert.equal(restore.doneTitle, "Welcome back");
  assert.ok(!/welcome back/i.test(restore.doneBody));
});

test("balanceHeadline binds clauses so the line wraps only between them", () => {
  assert.equal(balanceHeadline(welcome.headline), `Keep${NBSP}what${NBSP}matters, then${NBSP}pass${NBSP}it${NBSP}on`);
  const out = balanceHeadline(vaultChoice.headline);
  assert.equal(out.replace(new RegExp(NBSP, "g"), " "), vaultChoice.headline);
  assert.equal(out.split(" ").length, 2, "exactly two clauses");
});

test("balanceHeadline leaves short text alone", () => {
  assert.equal(balanceHeadline("Your page"), "Your page");
  assert.equal(balanceHeadline("Page saved here"), "Page saved here");
});

test("email sign-in: sign-up never says welcome back", () => {
  assert.equal(emailTitle("sign-in"), "Welcome back");
  assert.ok(!/welcome back/i.test(emailTitle("sign-up")));
  assert.ok(!/welcome back/i.test(emailTitle("magic")));
  assert.ok(!/welcome back/i.test(emailAuth.signUpSub));
});

test("email sign-in keeps the Terms caption, kept out of shortStrings because it is a full sentence", () => {
  assert.equal(emailAuth.agree, "By continuing you agree to the Terms, Privacy and Product disclaimer.");
  assert.ok(!shortStrings.includes(emailAuth.agree));
});
