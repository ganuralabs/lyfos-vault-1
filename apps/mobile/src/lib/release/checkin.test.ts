import { test } from "node:test";
import assert from "node:assert/strict";
import { BRIEF_OFFLINE_MS, CHECKIN_DOMAIN, checkinBytes, checkinStatus, outcomeFromResponse, type CheckinOutcome, type RefusalReason } from "./checkin";
import { canonicalBytes } from "../keys/deviceSign";
import { toHex } from "../keys/bytes";

const OWNER = "11111111-2222-4333-8444-555555555555";
// Same literal as supabase/functions/_shared/checkin.test.ts: client and server must agree byte for byte.
const CHECKIN_VECTOR = "000000106c79666f732f76322f636865636b696e0000002431313131313131312d323232322d343333332d383434342d3535353535353535353535350000000d31373637323235363030303030000000106e6f6e63652d66697865642d30303031";

test("client check-in bytes equal the fixed vector shared with the server", () => {
  assert.equal(toHex(checkinBytes(OWNER, 1767225600000, "nonce-fixed-0001")), CHECKIN_VECTOR);
  assert.equal(CHECKIN_DOMAIN, "lyfos/v2/checkin");
});

test("domain separation: a check-in's bytes never equal any destructive action's bytes", () => {
  const ci = toHex(checkinBytes(OWNER, 1767225600000, "nonce-fixed-0001"));
  for (const action of ["delete-document", "remove-nominee", "change-sign-in-number", "cancel-release", "confirm-release"] as const) {
    assert.notEqual(toHex(canonicalBytes({ action, targetId: OWNER, ts: 1767225600000, nonce: "nonce-fixed-0001" })), ci);
  }
  // field boundaries cannot be shifted
  assert.notEqual(toHex(checkinBytes("ab", 1, "cdefghij")), toHex(checkinBytes("a", 1, "bcdefghij")));
});

test("outcomeFromResponse", () => {
  assert.deepEqual(outcomeFromResponse(200, { ok: true }), { kind: "ok" });
  assert.deepEqual(outcomeFromResponse(409, { ok: true, code: "replayed" }), { kind: "ok" });
  assert.deepEqual(outcomeFromResponse(422, { ok: false, code: "stale_ts" }), { kind: "refused", reason: "stale_ts" });
  assert.deepEqual(outcomeFromResponse(400, { ok: false, code: "bad_signature" }), { kind: "refused", reason: "bad_signature" });
  assert.deepEqual(outcomeFromResponse(400, { ok: false, code: "no_key" }), { kind: "refused", reason: "no_key" });
  assert.deepEqual(outcomeFromResponse(401, {}), { kind: "refused", reason: "unauthorized" });
  assert.deepEqual(outcomeFromResponse(400, null), { kind: "refused", reason: "malformed" });
  assert.deepEqual(outcomeFromResponse(500, {}), { kind: "server_error" });
  assert.deepEqual(outcomeFromResponse(503, undefined), { kind: "server_error" });
});

test("status: ok and a brief offline period show nothing; everything else must be shown in plain words", () => {
  assert.equal(checkinStatus({ kind: "ok" }).show, false);
  assert.equal(checkinStatus({ kind: "offline" }, 0).show, false);
  assert.equal(checkinStatus({ kind: "offline" }, BRIEF_OFFLINE_MS - 1).show, false);
  assert.equal(checkinStatus({ kind: "offline" }, BRIEF_OFFLINE_MS).show, true);
  const reasons: RefusalReason[] = ["malformed", "no_key", "key_mismatch", "bad_signature", "stale_ts", "unauthorized"];
  const all: CheckinOutcome[] = [...reasons.map((reason) => ({ kind: "refused", reason }) as CheckinOutcome), { kind: "server_error" }, { kind: "offline" }];
  const jargon = /ecdsa|p-256|signature|nonce|jwt|token|spki|der\b|http|\b4\d\d\b|\b5\d\d\b/i;
  for (const o of all) {
    const s = checkinStatus(o, BRIEF_OFFLINE_MS);
    assert.equal(s.show, true, JSON.stringify(o));
    assert.ok(s.title.length > 0 && s.body.length > 0 && s.action.length > 0);
    assert.ok(s.tone === "notice" || s.tone === "important");
    assert.ok(!jargon.test(`${s.title} ${s.body} ${s.action}`), "no jargon: " + JSON.stringify(o));
  }
  // every refusal reason maps to a distinct, honest explanation of the clock
  assert.match(checkinStatus({ kind: "refused", reason: "stale_ts" }).title, /date or time/i);
});
