import { test } from "node:test";
import assert from "node:assert/strict";
import { DEVICE_DOMAIN, deviceBytes, registerFields, revokeFields } from "./deviceBytes";
import { checkinBytes } from "./checkin";
import { canonicalBytes } from "../keys/deviceSign";
import { toHex } from "../keys/bytes";

const OWNER = "11111111-2222-4333-8444-555555555555";
// Same literal as supabase/functions/_shared/device.test.ts: client and server must agree byte for byte.
const DEVICE_VECTOR = "0000000f6c79666f732f76322f646576696365000000086964656e746974790000000872656769737465720000002431313131313131312d323232322d343333332d383434342d353535353535353535353535000000035055420000000570686f6e650000000d31373637323235363030303030000000106e6f6e63652d66697865642d30303031";

test("client device bytes equal the fixed vector shared with the server", () => {
  assert.equal(toHex(deviceBytes("identity", "register", OWNER, registerFields("PUB", "phone"), 1767225600000, "nonce-fixed-0001")), DEVICE_VECTOR);
  assert.equal(DEVICE_DOMAIN, "lyfos/v2/device");
});

test("domain, role and action separation: no check-in or destructive-action bytes equal a device request", () => {
  const req = toHex(deviceBytes("requester", "revoke", OWNER, revokeFields("A", "B"), 1767225600000, "nonce-fixed-0001"));
  assert.notEqual(req, toHex(deviceBytes("identity", "revoke", OWNER, revokeFields("A", "B"), 1767225600000, "nonce-fixed-0001")));
  assert.notEqual(req, toHex(checkinBytes(OWNER, 1767225600000, "nonce-fixed-0001")));
  assert.notEqual(req, toHex(canonicalBytes({ action: "cancel-release", targetId: OWNER, ts: 1767225600000, nonce: "nonce-fixed-0001" })));
});
