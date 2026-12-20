import { test } from "node:test";
import assert from "node:assert/strict";
import { createDevices } from "./devicesCore";

type Call = { table: string; op: string; args: any[] };

// Minimal chainable fake of the Supabase query builder: records calls, resolves to `result`.
function fakeClient(result: any, userId: string | null = "u1") {
  const calls: Call[] = [];
  const builder = (table: string): any => {
    const b: any = new Proxy(() => {}, {
      get(_t, prop: string) {
        if (prop === "then") return (res: any, rej: any) => Promise.resolve(result).then(res, rej);
        return (...args: any[]) => { calls.push({ table, op: prop, args }); return b; };
      }
    });
    return b;
  };
  const client = {
    from: (t: string) => builder(t),
    auth: { getUser: async () => ({ data: { user: userId ? { id: userId } : null } }) }
  };
  return { client, calls };
}

const fixed = () => new Date("2026-01-02T03:04:05.000Z");

test("everything is a no-op when supabase is not configured", async () => {
  const d = createDevices({ isConfigured: () => false, getClient: () => { throw new Error("no"); } });
  assert.deepEqual(await d.listDevices(), []);
  assert.equal(await d.registerOrTouchDevice({ deviceToken: "t" }), null);
  await d.renameDevice("1", "x");
  await d.revokeDevice("1");
});

test("listDevices hides revoked and orders by last seen", async () => {
  const { client, calls } = fakeClient({ data: [{ id: "1" }], error: null });
  const d = createDevices({ isConfigured: () => true, getClient: () => client });
  assert.deepEqual(await d.listDevices(), [{ id: "1" }]);
  assert.ok(calls.some((c) => c.op === "is" && c.args[0] === "revoked_at" && c.args[1] === null));
  assert.ok(calls.some((c) => c.op === "order" && c.args[0] === "last_seen_at"));
});

test("listDevices throws on error and returns [] on null data", async () => {
  const bad = fakeClient({ data: null, error: new Error("boom") });
  await assert.rejects(createDevices({ isConfigured: () => true, getClient: () => bad.client }).listDevices());
  const empty = fakeClient({ data: null, error: null });
  assert.deepEqual(await createDevices({ isConfigured: () => true, getClient: () => empty.client }).listDevices(), []);
});

test("registerOrTouchDevice upserts with user, token, label and user agent", async () => {
  const { client, calls } = fakeClient({ data: { id: "d" }, error: null });
  const d = createDevices({ isConfigured: () => true, getClient: () => client, platform: "ios", now: fixed });
  assert.deepEqual(await d.registerOrTouchDevice({ deviceToken: "tok" }), { id: "d" });
  const up = calls.find((c) => c.op === "upsert")!;
  assert.deepEqual(up.args[0], {
    user_id: "u1", device_token: "tok", label: "Lyfos Mobile",
    user_agent: "Lyfos Mobile / ios", last_seen_at: "2026-01-02T03:04:05.000Z"
  });
  assert.deepEqual(up.args[1], { onConflict: "user_id,device_token" });
});

test("registerOrTouchDevice returns null without token, user, or on error", async () => {
  const ok = fakeClient({ data: {}, error: null });
  const d = createDevices({ isConfigured: () => true, getClient: () => ok.client });
  assert.equal(await d.registerOrTouchDevice({ deviceToken: "" }), null);
  const anon = fakeClient({ data: {}, error: null }, null);
  assert.equal(await createDevices({ isConfigured: () => true, getClient: () => anon.client }).registerOrTouchDevice({ deviceToken: "t" }), null);
  const err = fakeClient({ data: null, error: new Error("x") });
  assert.equal(await createDevices({ isConfigured: () => true, getClient: () => err.client }).registerOrTouchDevice({ deviceToken: "t" }), null);
});

test("rename and revoke write the right columns and throw on error", async () => {
  const { client, calls } = fakeClient({ error: null });
  const d = createDevices({ isConfigured: () => true, getClient: () => client, now: fixed });
  await d.renameDevice("9", "Pixel");
  await d.revokeDevice("9");
  const updates = calls.filter((c) => c.op === "update");
  assert.deepEqual(updates[0].args[0], { label: "Pixel" });
  assert.deepEqual(updates[1].args[0], { revoked_at: "2026-01-02T03:04:05.000Z" });
  assert.ok(calls.filter((c) => c.op === "eq").every((c) => c.args[0] === "id" && c.args[1] === "9"));
  const bad = fakeClient({ error: new Error("x") });
  const db = createDevices({ isConfigured: () => true, getClient: () => bad.client });
  await assert.rejects(db.renameDevice("1", "a"));
  await assert.rejects(db.revokeDevice("1"));
});
