import { test } from "node:test";
import assert from "node:assert/strict";
import { cancelFields, deviceBytes, registerFields, revokeFields, rotateFields } from "./deviceBytes.ts";
import { checkinBytes } from "./checkinBytes.ts";
import { parseDeviceBody, mapDeviceError } from "./deviceHandler.ts";
import { verifyEd25519 } from "./ed25519.ts";
import { createRest } from "./supaRest.ts";

const OWNER = "11111111-2222-4333-8444-555555555555";
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
// Same literal as apps/mobile/src/lib/release/deviceBytes.test.ts: client and server must agree byte for byte.
const DEVICE_VECTOR = "0000000f6c79666f732f76322f646576696365000000086964656e746974790000000872656769737465720000002431313131313131312d323232322d343333332d383434342d353535353535353535353535000000035055420000000570686f6e650000000d31373637323235363030303030000000106e6f6e63652d66697865642d30303031";

test("server device bytes equal the fixed vector shared with the client", () => {
  assert.equal(hex(deviceBytes("identity", "register", OWNER, registerFields("PUB", "phone"), 1767225600000, "nonce-fixed-0001")), DEVICE_VECTOR);
});

test("role, action and field boundaries are inside the bytes; a check-in never equals a device request", () => {
  const f = revokeFields("A", "B");
  const base = hex(deviceBytes("requester", "revoke", OWNER, f, 1, "nonce-0001"));
  assert.notEqual(base, hex(deviceBytes("identity", "revoke", OWNER, f, 1, "nonce-0001")));
  assert.notEqual(base, hex(deviceBytes("requester", "cancel", OWNER, f, 1, "nonce-0001")));
  assert.notEqual(hex(deviceBytes("requester", "revoke", OWNER, revokeFields("AB", ""), 1, "nonce-0001")), hex(deviceBytes("requester", "revoke", OWNER, revokeFields("A", "B"), 1, "nonce-0001")));
  assert.notEqual(hex(checkinBytes(OWNER, 1, "nonce-0001")), base);
  assert.notEqual(hex(deviceBytes("requester", "rotate_kit", OWNER, rotateFields("A", "o", "n", true), 1, "nonce-0001")), hex(deviceBytes("requester", "rotate_kit", OWNER, rotateFields("A", "o", "n", false), 1, "nonce-0001")));
  assert.notEqual(hex(deviceBytes("requester", "cancel", OWNER, cancelFields("A", "c"), 1, "nonce-0001")), base);
});

test("error mapping is closed: only known database messages become reasons", () => {
  assert.equal(mapDeviceError("23514", "v2_device: stale_ts"), "stale_ts");
  assert.equal(mapDeviceError("23514", "v2_device: invalid"), "malformed");
  assert.equal(mapDeviceError("23505", "duplicate key"), "replayed");
  assert.equal(mapDeviceError("23514", "v2_device: something_new"), null);
  assert.equal(mapDeviceError("XX000", "boom"), null);
  assert.equal(parseDeviceBody({ action: "cancel" }), null);
});

test("Ed25519 verifier rejects wrong lengths and never throws", async () => {
  assert.equal(await verifyEd25519("short", new Uint8Array(1), "short"), false);
  assert.equal(await verifyEd25519("A".repeat(44), new Uint8Array(1), "B".repeat(88)), false);
});

test("the fetch helper uses only fetch, maps errors to codes and never throws on empty bodies", async () => {
  const calls: { url: string; init: any }[] = [];
  const rest = createRest("http://k:8000/", "svc", (async (url: any, init: any) => {
    calls.push({ url: String(url), init });
    if (String(url).includes("/auth/v1/user")) return new Response(JSON.stringify({ id: OWNER }), { status: 200 });
    if (String(url).endsWith("/rpc/ok_void")) return new Response("", { status: 200 });
    return new Response(JSON.stringify({ code: "23514", message: "v2_device: conflict" }), { status: 400 });
  }) as typeof fetch);
  assert.equal(await rest.getUserId("tok"), OWNER);
  assert.deepEqual(await rest.rpc("ok_void", {}), { data: null, error: null });
  assert.deepEqual((await rest.rpc("bad", {})).error, { code: "23514", message: "v2_device: conflict" });
  await assert.rejects(() => rest.rpc("bad;drop", {}));
  assert.equal(calls[0]!.url, "http://k:8000/auth/v1/user");
  assert.equal(await createRest("http://k", "s", (async () => new Response("{}", { status: 401 })) as typeof fetch).getUserId("t"), null);
});
