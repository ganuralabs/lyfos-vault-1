import { test } from "node:test";
import assert from "node:assert/strict";
import { checkinBytes } from "./checkinBytes.ts";
import { derToRaw, verifyP256, b64decode } from "./p256.ts";
import { handleCheckin, mapRecordError, MAX_BODY_BYTES, type CheckinDeps, type RecordResult, type LoggedReason } from "./checkinHandler.ts";
import { b64, derOf, newDeviceKey, signDer } from "../../tests/support/p256Sign.ts";

const OWNER = "11111111-2222-4333-8444-555555555555";
const OTHER = "99999999-2222-4333-8444-555555555555";
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
// Same literal as apps/mobile/src/lib/release/checkin.test.ts: client and server must agree byte for byte.
const CHECKIN_VECTOR = "000000106c79666f732f76322f636865636b696e0000002431313131313131312d323232322d343333332d383434342d3535353535353535353535350000000d31373637323235363030303030000000106e6f6e63652d66697865642d30303031";

test("server check-in bytes equal the client fixed vector", () => {
  assert.equal(hex(checkinBytes(OWNER, 1767225600000, "nonce-fixed-0001")), CHECKIN_VECTOR);
});

// ---------------------------------------------------------------- harness
const NOW = 1_800_000_000_000;
function world(spkiB64: string | null) {
  const w = {
    refusals: [] as { owner: string; reason: LoggedReason }[],
    nonces: new Set<string>(),
    recorded: [] as string[],
    owner: OWNER as string | null,
    refusalFails: false,
    logged: [] as string[],
  };
  const deps: CheckinDeps = {
    authenticate: async (h) => (h?.startsWith("Bearer ") ? w.owner : null),
    getDevicePublicKeys: async () => (spkiB64 ? [spkiB64] : []),
    verify: verifyP256,
    record: async ({ ownerId, devicePub, tsMs, nonce }): Promise<RecordResult> => {
      if (devicePub !== spkiB64) return { ok: false, kind: "key_mismatch" };
      if (Math.abs(NOW - tsMs) > 300_000) return { ok: false, kind: "stale_ts" };
      const k = ownerId + nonce;
      if (w.nonces.has(k)) return { ok: false, kind: "replayed" };
      w.nonces.add(k); w.recorded.push(nonce); return { ok: true };
    },
    recordRefusal: async (owner, reason) => { if (w.refusalFails) throw new Error("db down"); w.refusals.push({ owner, reason }); },
  };
  return { w, deps };
}
const req = (body: unknown, headers: Record<string, string> = { authorization: "Bearer t" }, method = "POST") =>
  new Request("http://x/v2-checkin", { method, headers, body: typeof body === "string" ? body : JSON.stringify(body) });
async function signed(key: Awaited<ReturnType<typeof newDeviceKey>>, owner = OWNER, ts = NOW, nonce = "nonce-0001-abc", want = {}) {
  const sig = b64(await signDer(key.priv, checkinBytes(owner, ts, nonce), want));
  return { ts, nonce, sig };
}
const code = async (r: Response) => (await r.json()).code as string;

// ---------------------------------------------------------------- tests
test("valid check-in is accepted, for low-S and high-S", async () => {
  const key = await newDeviceKey();
  for (const high of [false, true]) {
    const { w, deps } = world(key.spkiB64);
    const res = await handleCheckin(req(await signed(key, OWNER, NOW, "nonce-" + high + "-0001", { high })), deps);
    assert.equal(res.status, 200);
    assert.equal(w.recorded.length, 1);
    assert.equal(w.refusals.length, 0);
  }
});

test("requires a user JWT; owner id comes only from the token, never the body", async () => {
  const key = await newDeviceKey();
  const { w, deps } = world(key.spkiB64);
  const body = await signed(key);
  assert.equal((await handleCheckin(req(body, {}), deps)).status, 401);
  assert.equal(w.recorded.length, 0);
  assert.equal(w.refusals.length, 0, "unauthenticated attempts are not attributed to anyone");
  // a body owner field is ignored: signed for OWNER, token says OTHER -> bad signature
  w.owner = OTHER;
  const res = await handleCheckin(req({ ...body, ownerId: OWNER, owner_id: OWNER }), deps);
  assert.equal(res.status, 400); assert.equal(await code(res), "bad_signature");
  assert.deepEqual(w.refusals, [{ owner: OTHER, reason: "bad_signature" }]);
});

test("wrong key, tampered ts, nonce and owner are refused as bad_signature or key_mismatch, state untouched", async () => {
  const key = await newDeviceKey(), other = await newDeviceKey();
  const { w, deps } = world(key.spkiB64);
  const good = await signed(key);
  const wrongKey = await signed(other);
  assert.equal(await code(await handleCheckin(req(wrongKey), deps)), "bad_signature");
  assert.equal(await code(await handleCheckin(req({ ...good, ts: good.ts + 1 }), deps)), "bad_signature");
  assert.equal(await code(await handleCheckin(req({ ...good, nonce: "nonce-0001-abd" }), deps)), "bad_signature");
  w.owner = OTHER;
  assert.equal(await code(await handleCheckin(req(good), deps)), "bad_signature");
  assert.equal(w.recorded.length, 0);
  assert.equal(w.refusals.length, 4);
});

test("cross-domain: a destructive-action signature is not a check-in, and a check-in is not a destructive signature", async () => {
  const key = await newDeviceKey();
  const { frame } = await import("./checkinBytes.ts");
  const destructive = frame("lyfos/v2/destructive", "delete-document", OWNER, String(NOW), "nonce-0001-abc");
  const sig = b64(await signDer(key.priv, destructive));
  const { w, deps } = world(key.spkiB64);
  const res = await handleCheckin(req({ ts: NOW, nonce: "nonce-0001-abc", sig }), deps);
  assert.equal(await code(res), "bad_signature");
  assert.equal(w.recorded.length, 0);
  // reverse: bytes a check-in signs do not equal what a destructive verifier would build
  const ci = checkinBytes(OWNER, NOW, "nonce-0001-abc");
  assert.notEqual(hex(ci), hex(destructive));
  assert.equal(await verifyP256(key.spkiB64, frame("lyfos/v2/destructive", OWNER, String(NOW), "nonce-0001-abc"), b64(await signDer(key.priv, ci))), false);
});

test("replay of an accepted nonce is 409, treated as already checked in and not logged as a refusal", async () => {
  const key = await newDeviceKey();
  const { w, deps } = world(key.spkiB64);
  const body = await signed(key);
  assert.equal((await handleCheckin(req(body), deps)).status, 200);
  const again = await handleCheckin(req(body), deps);
  assert.equal(again.status, 409);
  assert.equal((await again.json()).ok, true);
  assert.equal(w.refusals.length, 0);
});

test("stale ts is 422 and logged as stale_ts", async () => {
  const key = await newDeviceKey();
  const { w, deps } = world(key.spkiB64);
  const res = await handleCheckin(req(await signed(key, OWNER, NOW - 400_000)), deps);
  assert.equal(res.status, 422); assert.equal(await code(res), "stale_ts");
  assert.deepEqual(w.refusals.map((r) => r.reason), ["stale_ts"]);
});

test("no registered key and a different registered key are refused with their own codes", async () => {
  const key = await newDeviceKey(), other = await newDeviceKey();
  const none = world(null);
  assert.equal(await code(await handleCheckin(req(await signed(key)), none.deps)), "no_key");
  const mism = world(key.spkiB64);
  mism.deps.record = async () => ({ ok: false, kind: "key_mismatch" });   // the database-side comparison (key changed after the read)
  assert.equal(await code(await handleCheckin(req(await signed(key)), mism.deps)), "key_mismatch");
  assert.deepEqual([none.w.refusals[0]!.reason, mism.w.refusals[0]!.reason], ["no_key", "key_mismatch"]);
});

test("malformed bodies are refused (and logged) without reaching the database", async () => {
  const key = await newDeviceKey();
  const { w, deps } = world(key.spkiB64);
  const good = await signed(key);
  for (const b of ["not json", "[]", "null", { ...good, ts: "1" }, { ...good, ts: 1.5 }, { ...good, nonce: "short" },
                   { ...good, nonce: "bad nonce with spaces" }, { ...good, sig: "!!!" }, { ...good, sig: "QUJD" }, { nonce: good.nonce, sig: good.sig }]) {
    const res = await handleCheckin(req(b as any), deps);
    assert.equal(res.status, 400); assert.equal(await code(res), "malformed");
  }
  assert.equal(w.recorded.length, 0);
});

test("oversized body is refused", async () => {
  const key = await newDeviceKey();
  const { w, deps } = world(key.spkiB64);
  const res = await handleCheckin(req(JSON.stringify({ pad: "x".repeat(MAX_BODY_BYTES + 10) })), deps);
  assert.equal(res.status, 400);
  assert.equal(w.recorded.length, 0);
});

test("only POST; a refusal log failure does not change the answer; server errors are generic", async () => {
  const key = await newDeviceKey();
  const { w, deps } = world(key.spkiB64);
  assert.equal((await handleCheckin(new Request("http://x/v2-checkin", { method: "GET", headers: { authorization: "Bearer t" } }), deps)).status, 405);
  w.refusalFails = true;
  const res = await handleCheckin(req({ ...(await signed(key)), nonce: "nonce-0002-abc" , ts: NOW + 1 }), deps);
  assert.equal(res.status, 400);
  deps.getDevicePublicKeys = async () => { throw new Error("secret detail postgres://user:pw@host"); };
  const boom = await handleCheckin(req(await signed(key)), deps);
  assert.equal(boom.status, 500);
  assert.equal(JSON.stringify(await boom.json()), JSON.stringify({ ok: false, code: "server_error" }));
});

test("a valid check-in our own server fails to save still counts as failed, so release is delayed", async () => {
  const key = await newDeviceKey();
  const { w, deps } = world(key.spkiB64);
  // Exactly the 0036 bug: a column rule rejects a genuine check-in with an unmapped check violation.
  assert.equal(mapRecordError("23514", 'violates check constraint "v2_checkins_sig_check"'), null);
  deps.record = async () => { throw new Error("rpc failed"); };
  const res = await handleCheckin(req(await signed(key)), deps);
  assert.equal(res.status, 500);
  assert.deepEqual(w.refusals, [{ owner: OWNER, reason: "server_error" }]);
});

test("database error mapping", () => {
  assert.deepEqual(mapRecordError("23505", "x"), { ok: false, kind: "replayed" });
  assert.deepEqual(mapRecordError("P0002", "x"), { ok: false, kind: "no_key" });
  assert.deepEqual(mapRecordError("23514", "v2_record_checkin: device key is not the registered key"), { ok: false, kind: "key_mismatch" });
  assert.deepEqual(mapRecordError("23514", "v2_record_checkin: ts outside +-5 minutes of server time"), { ok: false, kind: "stale_ts" });
  assert.equal(mapRecordError("XX000", "boom"), null);
});

// ---------------------------------------------------------------- DER parsing
test("derToRaw accepts well-formed signatures of every length, high and low S", async () => {
  const key = await newDeviceKey();
  const data = checkinBytes(OWNER, NOW, "nonce-der-0001");
  const lens = new Set<number>();
  // low-S can be as short as 69 and as long as 71; high-S can be as short as 70/71 and as long as 72 (its s always needs the 00 pad)
  for (const want of [{ high: false, maxLen: 69 }, { high: false, minLen: 71 }, { high: true, maxLen: 71 }, { high: true, minLen: 72 }, {}]) {
    const der = await signDer(key.priv, data, want);
    lens.add(der.length);
    assert.ok(derToRaw(der), "parses");
    assert.equal(await verifyP256(key.spkiB64, data, b64(der)), true);
  }
  assert.ok([...lens].some((l) => l <= 69) && lens.has(72), "covers shortest and longest: " + [...lens]);
  assert.ok(derToRaw(derOf(1n, 1n)) !== null, "minimal 8-byte DER");
});

test("derToRaw rejects malformed DER", async () => {
  const key = await newDeviceKey();
  const der = await signDer(key.priv, checkinBytes(OWNER, NOW, "nonce-der-0002"));
  const bad: [string, Uint8Array][] = [
    ["trailing byte", Uint8Array.from([...der, 0])],
    ["truncated", der.subarray(0, der.length - 1)],
    ["wrong sequence tag", Uint8Array.from([0x31, ...der.subarray(1)])],
    ["bad outer length", Uint8Array.from([der[0]!, der[1]! - 1, ...der.subarray(2)])],
    ["long-form length", Uint8Array.from([0x30, 0x81, der.length - 2, ...der.subarray(2)])],
    ["empty", new Uint8Array(0)],
    ["negative r", Uint8Array.from([0x30, 0x06, 0x02, 0x01, 0x80, 0x02, 0x01, 0x01])],
    ["zero-length int", Uint8Array.from([0x30, 0x05, 0x02, 0x00, 0x02, 0x01, 0x01])],
    ["non-minimal leading zero", Uint8Array.from([0x30, 0x07, 0x02, 0x02, 0x00, 0x01, 0x02, 0x01, 0x01])],
    ["r is zero", Uint8Array.from([0x30, 0x06, 0x02, 0x01, 0x00, 0x02, 0x01, 0x01])],
    ["r equals n", derOf(BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551"), 1n)],
    ["s above n", derOf(1n, BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632552"))],
    ["oversized int (33 significant bytes)", Uint8Array.from([0x30, 0x27, 0x02, 0x21, 0x01, ...new Array(32).fill(0xff), 0x02, 0x01, 0x01])],
    ["int tag wrong", Uint8Array.from([0x30, 0x06, 0x03, 0x01, 0x01, 0x02, 0x01, 0x01])],
  ];
  for (const [name, b] of bad) assert.equal(derToRaw(b), null, name);
  for (const [name, b] of bad) assert.equal(await verifyP256(key.spkiB64, new Uint8Array(1), b64(b)), false, "verify " + name);
});

test("verifyP256 rejects bad keys and garbage without throwing", async () => {
  const key = await newDeviceKey();
  const data = new Uint8Array([1, 2, 3]);
  const der = b64(await signDer(key.priv, data));
  assert.equal(await verifyP256(key.spkiB64, data, der), true);
  assert.equal(await verifyP256(key.spkiB64.slice(0, -4), data, der), false);          // short key
  assert.equal(await verifyP256("A".repeat(124), data, der), false);                    // not a key
  assert.equal(await verifyP256(key.spkiB64, data, "not base64!"), false);
  assert.equal(b64decode("AAA"), null);
});

test("two registered phones: a check-in signed by either is accepted, by a third key is refused", async () => {
  const a = await newDeviceKey(), b = await newDeviceKey(), c = await newDeviceKey();
  const { w, deps } = world(b.spkiB64);
  deps.getDevicePublicKeys = async () => [a.spkiB64, b.spkiB64];
  const rec = deps.record;
  deps.record = async (x) => (x.devicePub === a.spkiB64 ? { ok: true } : rec({ ...x }));
  assert.equal((await handleCheckin(req(await signed(a, OWNER, NOW, "nonce-two-0001")), deps)).status, 200);
  assert.equal((await handleCheckin(req(await signed(b, OWNER, NOW, "nonce-two-0002")), deps)).status, 200);
  const res = await handleCheckin(req(await signed(c, OWNER, NOW, "nonce-two-0003")), deps);
  assert.equal(res.status, 400); assert.equal(await code(res), "bad_signature");
  assert.equal(w.recorded.length, 1);
});
