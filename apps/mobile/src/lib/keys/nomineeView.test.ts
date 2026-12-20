import { test } from "node:test";
import assert from "node:assert/strict";
import {
  statusPill, visibleNominees, checkStage, toE164, checkPersonForm, phoneHint, firstName, personOrFallback, groupInviteInput,
  inviteInputReady, codeGroups, inviteShareMessage, shareDecision, sharedDocIds, yearlyCheckLine, canSendCheck, monthYear,
  peopleErrorCopy, shareErrorCopy, shareConfirm, inviterTitle, acceptErrorCopy, isLockedError, RELATIONS, INVITE_REJECTED_COPY,
} from "./nomineeView";
import type { BoxRow, NomineeRow } from "./nomineeStore";
import { PREVIEW_PEOPLE, previewDetail } from "./nomineePreview";

const row = (o: Partial<NomineeRow>): NomineeRow => ({
  id: "n", owner_id: "o", name: "Priya Shah", phone_e164: "+919876543210", relation: "Spouse", status: "invited", owner_identity_pub: null,
  nominee_user_id: null, nominee_box_pub: null, nominee_sign_pub: null, key_version: 1, released_at: null, created_at: "2026-01-01T00:00:00Z", ...o,
});
const err = (name: string, extra: object = {}) => Object.assign(new Error(name), { name, ...extra });

test("status pills use the agreed words and tones; removed has none", () => {
  assert.deepEqual(statusPill("invited"), { label: "Invite sent", tone: "neutral" });
  assert.deepEqual(statusPill("accepted"), { label: "Not verified", tone: "amber" });
  assert.deepEqual(statusPill("verified"), { label: "Verified", tone: "green" });
  assert.deepEqual(statusPill("key_changed"), { label: "Needs a new check", tone: "amber" });
  assert.equal(statusPill("removed"), null);
});

test("list hides removed people and puts the newest first", () => {
  const out = visibleNominees([row({ id: "a", created_at: "2026-01-01T00:00:00Z" }), row({ id: "b", status: "removed" }), row({ id: "c", created_at: "2026-03-01T00:00:00Z" })]);
  assert.deepEqual(out.map((n) => n.id), ["c", "a"]);
});

test("check stage follows the status", () => {
  assert.deepEqual((["invited", "accepted", "key_changed", "verified", "removed"] as const).map(checkStage), ["waiting", "check", "recheck", "verified", "gone"]);
});

test("toE164: +91 field accepts ten digits, with spaces or a leading zero", () => {
  assert.equal(toE164("98765 43210"), "+919876543210");
  assert.equal(toE164("098765-43210"), "+919876543210");
  assert.equal(toE164("(98765) 43210"), "+919876543210");
  assert.equal(toE164("919876543210"), "+919876543210");
});
test("toE164: a typed + or 00 is an international number", () => {
  assert.equal(toE164("+44 7700 900123"), "+447700900123");
  assert.equal(toE164("0044 7700 900123"), "+447700900123");
  assert.equal(toE164("+91 98765 43210"), "+919876543210");
});
test("toE164 rejects what cannot be a number", () => {
  for (const bad of ["", "   ", "12345", "5876543210", "98765 4321", "98765432101", "+0 123456", "+91 12345 67890", "abcdefghij", "+1", "+441234567890123456"]) assert.equal(toE164(bad), null, bad);
});
test("person form needs a name, a good phone and a listed relation", () => {
  assert.deepEqual(checkPersonForm({ name: "  Priya   Shah ", phone: "98765 43210", relation: "Spouse" }), { ok: true, phone: "+919876543210", name: "Priya Shah" });
  assert.equal(checkPersonForm({ name: "P", phone: "9876543210", relation: "Spouse" }).ok, false);
  assert.equal(checkPersonForm({ name: "Priya", phone: "123", relation: "Spouse" }).ok, false);
  assert.equal(checkPersonForm({ name: "Priya", phone: "9876543210", relation: "Neighbour" }).ok, false);
  assert.deepEqual([...RELATIONS], ["Spouse", "Parent", "Child", "Sibling", "Friend", "Other"]);
});
test("phone hint stays quiet until the number is long enough to judge", () => {
  assert.equal(phoneHint("98765"), "");
  assert.equal(phoneHint("9876543210"), "");
  assert.equal(phoneHint("1234567890"), "That doesn't look like a phone number.");
});

test("names", () => {
  assert.equal(firstName("  Priya Shah "), "Priya");
  assert.equal(firstName(""), "");
  assert.equal(firstName(null), "");
  assert.equal(personOrFallback(undefined), "the person who invited you");
  assert.equal(personOrFallback("Ravi K"), "Ravi");
});

test("invite input is grouped by four, upper case, capped at 26", () => {
  assert.equal(groupInviteInput("abcd efgh-ijkl"), "ABCD-EFGH-IJKL");
  assert.equal(groupInviteInput("abcdefghjkmnpqrstvwxyz0123456789"), "ABCD-EFGH-JKMN-PQRS-TVWX-YZ01-23");
  assert.equal(inviteInputReady("ABCD-EFGH-JKMN-PQRS-TVWX-YZ01-23"), true);
  assert.equal(inviteInputReady("ABCD-EFGH"), false);
  assert.deepEqual(codeGroups("ABCD-EFGH-JK"), ["ABCD", "EFGH", "JK"]);
});

test("share message carries the code and says it works once", () => {
  const m = inviteShareMessage("ABCD-EFGH-JKMN-PQRS-TVWX-YZ01-23", "Asha Rao");
  assert.equal(m, 'Asha invited you to Lyfos. Install the app, tap "I was invited", and enter this code: ABCD-EFGH-JKMN-PQRS-TVWX-YZ01-23. It works once.');
  assert.match(inviteShareMessage("X"), /^Someone you know invited you to Lyfos\./);
});

test("share decision: verified goes, accepted asks first, the rest wait", () => {
  assert.equal(shareDecision("verified"), "share");
  assert.equal(shareDecision("accepted"), "confirm");
  for (const s of ["invited", "key_changed", "removed"] as const) assert.equal(shareDecision(s), "wait");
});

test("shared docs are the boxes for this person at the current key version", () => {
  const box = (o: Partial<BoxRow>): BoxRow => ({ owner_id: "o", nominee_id: "n", doc_id: "d1", doc_version: 1, key_version: 1, box: "", owner_sig: "", unverified_at_share: false, ...o });
  const s = sharedDocIds([box({}), box({ doc_id: "d2", doc_version: 3 }), box({ doc_id: "d3", key_version: 0 }), box({ doc_id: "d4", nominee_id: "other" })], "n", 1);
  assert.deepEqual([...s].sort(), ["d1", "d2"]);
});

test("yearly check line", () => {
  assert.equal(monthYear("2027-03-15T10:00:00Z"), "Mar 2027");
  assert.equal(monthYear("nope"), "");
  assert.deepEqual(yearlyCheckLine({ answered: true, lastAnsweredAt: "2027-03-15T10:00:00Z", pending: 0 }, "verified"), { text: "Answered Mar 2027", tone: "green" });
  assert.deepEqual(yearlyCheckLine({ answered: false, lastAnsweredAt: null, pending: 1 }, "accepted"), { text: "Not answered yet", tone: "neutral" });
  assert.deepEqual(yearlyCheckLine(null, "accepted"), { text: "Not answered yet", tone: "neutral" });
  assert.deepEqual(yearlyCheckLine({ answered: false, lastAnsweredAt: "2025-01-01T00:00:00Z", pending: 0 }, "verified"), { text: "May not be able to open these", tone: "amber" });
  assert.deepEqual(yearlyCheckLine({ answered: true, lastAnsweredAt: "2027-03-15T10:00:00Z", pending: 0 }, "key_changed"), { text: "May not be able to open these", tone: "amber" });
});
test("a check can be sent only when none is waiting and the person can receive it", () => {
  assert.equal(canSendCheck({ answered: false, lastAnsweredAt: null, pending: 0 }, "verified"), true);
  assert.equal(canSendCheck({ answered: false, lastAnsweredAt: null, pending: 1 }, "verified"), false);
  assert.equal(canSendCheck({ answered: false, lastAnsweredAt: null, pending: 0 }, "key_changed"), false);
  assert.equal(canSendCheck(null, "verified"), false);
});

test("error copy is calm and never leaks a code or a class name", () => {
  assert.equal(isLockedError(err("VaultLockedError")), true);
  assert.equal(isLockedError(err("NomineeVaultLockedError")), true);
  assert.equal(isLockedError(new Error("x")), false);
  assert.equal(peopleErrorCopy(err("NomineeVaultLockedError")), "Unlock Lyfos to continue.");
  assert.equal(peopleErrorCopy(err("NomineeBackendError", { code: "08006" })), "Couldn't reach Lyfos. Check your connection and try again.");
  assert.equal(peopleErrorCopy(err("Whatever")), "Something went wrong. Try again.");
  assert.equal(peopleErrorCopy(undefined), "Something went wrong. Try again.");
  assert.match(shareErrorCopy(err("NomineeNotReadyError"), "Priya"), /^Priya needs a new check/);
  assert.equal(shareErrorCopy(err("Whatever"), "Priya"), "Couldn't share that. Try again.");
  assert.equal(acceptErrorCopy(err("InviteError")), INVITE_REJECTED_COPY);
  assert.equal(acceptErrorCopy(new Error("boom")), "That code didn't work. Check it and try again.");
});

// ---- layout budgets
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { WORD_FONT_SIZE, WORD_MIN_SCALE, balancedRows, wordWidthBudget, wordWidthNeeded } from "./nomineeView";
import { layout } from "../../theme";

test("the longest BIP39 word fits the word card at 320 px at the fixed size", () => {
  const longest = Math.max(...wordlist.map((w) => w.length));
  assert.equal(longest, 8);
  const budget = wordWidthBudget(320, layout.gutterSmall);
  assert.ok(wordWidthNeeded(longest) <= budget, `needs ${wordWidthNeeded(longest)} of ${budget}`);
  assert.equal(WORD_FONT_SIZE, 28);
  assert.ok(WORD_MIN_SCALE >= 0.8);
});

test("invite code groups split into balanced rows with no orphan", () => {
  assert.deepEqual(balancedRows([1, 2, 3, 4, 5, 6, 7], 3).map((r) => r.length), [3, 2, 2]);
  assert.deepEqual(balancedRows([1, 2, 3, 4, 5, 6], 3).map((r) => r.length), [3, 3]);
  assert.deepEqual(balancedRows([1, 2, 3, 4], 3).map((r) => r.length), [2, 2]);
  assert.deepEqual(balancedRows([], 3), []);
  assert.deepEqual(codeGroups("ABCD-EFGH-IJKL-MNPQ-RSTV-WXYZ-01"), ["ABCD", "EFGH", "IJKL", "MNPQ", "RSTV", "WXYZ", "01"]);
});

test("share confirmation: unverified always asks, first share to a verified person asks once, later ones go through", () => {
  assert.equal(shareConfirm("accepted", "Priya", 0)?.confirmLabel, "Share anyway");
  assert.equal(shareConfirm("accepted", "Priya", 3)?.title, "Not verified yet");
  assert.deepEqual(shareConfirm("verified", "Priya", 0), { title: "Share with Priya?", message: "Once you share a document, you can't take it back.", confirmLabel: "Share" });
  assert.equal(shareConfirm("verified", "Priya", 1), null);
  assert.equal(shareConfirm("invited", "Priya", 0), null);
});

test("inviter title is the first name or a neutral phrase", () => {
  assert.equal(inviterTitle("Priya Shah"), "Priya");
  assert.equal(inviterTitle(""), "The person who invited you");
  assert.equal(inviterTitle(null), "The person who invited you");
});

test("preview detail resolves the person the list row names", () => {
  for (const p of PREVIEW_PEOPLE) {
    const d = previewDetail("accepted", p.id);
    assert.equal(d.nominee.id, p.id);
    assert.equal(d.nominee.name, p.name);
    assert.equal(d.nominee.relation, p.relation);
  }
  assert.equal(previewDetail("verified", "p-ravi").nominee.name, "Ravi Shah");
  assert.equal(previewDetail("invited").nominee.name, "Priya Shah");
});
