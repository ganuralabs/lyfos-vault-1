import { test } from "node:test";
import assert from "node:assert/strict";
import { runTick, type TickDb, type TickRow } from "./releaseTick.ts";
import { handleTick, secretsEqual } from "./tickHandler.ts";
import { createLogProviders, type OpsAlertCode, type OpsProvider, type ReminderMessage, type ReminderProvider } from "./releaseProviders.ts";
import { DAY_MS, emptyReminders, type ReleaseState, type RemindersSent } from "./releaseMachine.ts";

const T0 = Date.UTC(2027, 0, 1);
const HOLD = 14;

interface Row {
  id: string; state: ReleaseState; stateSince: number; lastCheckin: number; reminders: RemindersSent;
  delivered: boolean; lastRefusal: number | null; inactivityDays: number; leaseUntil: number | null; releasedAt: number | null;
}
function fakeDb(opts: { hold?: number } = {}) {
  const w = {
    now: T0, hold: opts.hold ?? HOLD, rows: new Map<string, Row>(), applyCalls: 0, releaseCalls: 0,
    failOwners: new Set<string>(), leasedElsewhere: new Set<string>(),
  };
  const add = (id: string, over: Partial<Row> = {}) => w.rows.set(id, {
    id, state: "active", stateSince: T0, lastCheckin: T0, reminders: emptyReminders(T0), delivered: false,
    lastRefusal: null, inactivityDays: 90, leaseUntil: null, releasedAt: null, ...over,
  });
  const checkin = (id: string) => {            // what v2_record_checkin does
    const r = w.rows.get(id)!; if (r.state === "released") return;
    Object.assign(r, { state: "active", stateSince: r.state === "active" ? r.stateSince : w.now, lastCheckin: w.now, delivered: false, reminders: emptyReminders(null) });
  };
  const db: TickDb = {
    async listBatch(after, limit) {
      return [...w.rows.values()].filter((r) => r.state !== "released" && (after == null || r.id > after))
        .sort((a, b) => (a.id < b.id ? -1 : 1)).slice(0, limit).map((r): TickRow => ({
          ownerId: r.id, state: r.state, stateSinceMs: r.stateSince, lastCheckinMs: r.lastCheckin,
          remindersSent: structuredClone(r.reminders), holdReminderDelivered: r.delivered, lastRefusalMs: r.lastRefusal,
          inactivityDays: r.inactivityDays, pausedUntilMs: null, holdDays: w.hold, nowMs: w.now,
        }));
    },
    async claim(id) { if (w.leasedElsewhere.has(id)) return false; const r = w.rows.get(id)!; if (r.leaseUntil && r.leaseUntil > w.now) return false; r.leaseUntil = w.now + 120_000; return true; },
    async done(id) { w.rows.get(id)!.leaseUntil = null; },
    async apply(row, to, rem, delivered) {
      w.applyCalls++;
      if (w.failOwners.has(row.ownerId)) throw new Error("boom with secret detail");
      const r = w.rows.get(row.ownerId)!;
      if (r.state !== row.state || r.lastCheckin !== row.lastCheckinMs) return false;
      if (r.state !== to) r.stateSince = w.now;
      Object.assign(r, { state: to, reminders: structuredClone(rem), delivered });
      return true;
    },
    async releaseOwner(id) {
      w.releaseCalls++;
      const r = w.rows.get(id)!;
      if (r.state !== "pending_release") throw new Error("not pending");
      if (w.now < r.stateSince + w.hold * DAY_MS) throw new Error("hold");
      if (r.lastRefusal != null && r.lastRefusal > r.lastCheckin && w.now < r.lastRefusal + w.hold * DAY_MS) throw new Error("refusal");
      if (!r.delivered) throw new Error("undelivered");
      r.state = "released"; r.releasedAt = w.now; return 1;
    },
  };
  return { w, db, add, checkin };
}

function providers(delivered: boolean) {
  const sent: ReminderMessage[] = [];
  const alerts: OpsAlertCode[] = [];
  const mk = (channel: ReminderProvider["channel"]): ReminderProvider => ({ channel, async send(m) { sent.push(m); return { delivered }; } });
  const ops: OpsProvider = { async alert(c) { alerts.push(c); } };
  return { sent, alerts, reminders: [mk("sms"), mk("push"), mk("email")], ops };
}
const OPTS = { batchSize: 50, maxBatches: 10, leaseSeconds: 120 };
const logs: string[] = [];
const deps = (db: TickDb, p: ReturnType<typeof providers>) => ({ db, reminders: p.reminders, ops: p.ops, log: (l: string) => logs.push(l) });

/** Tick at day d (two ticks, the second must be silent). */
async function tickDay(f: ReturnType<typeof fakeDb>, p: ReturnType<typeof providers>, day: number, hours = 0) {
  f.w.now = T0 + day * DAY_MS + hours * 3_600_000;
  return runTick(deps(f.db, p), OPTS);
}

test("lifecycle with a fake delivering provider: active -> reminding -> pending_release -> released, nothing earlier than day 104", async () => {
  const f = fakeDb(); f.add("o1");
  const p = providers(true);
  let releasedDay = -1;
  const states: Record<string, number> = {};
  for (let d = 0; d <= 120 && releasedDay < 0; d++) {
    for (let h = 0; h < 24; h += 12) {            // two ticks a day; the second must change nothing
      await tickDay(f, p, d, h);
    }
    const st = f.w.rows.get("o1")!.state;
    states[st] = (states[st] ?? 0) + 1;
    if (st === "released") releasedDay = d;
  }
  assert.equal(releasedDay, 104);
  assert.ok(states["reminding"] > 0 && states["pending_release"] > 0);
  assert.equal(p.sent.filter((m) => m.kind === "nominees_pending").length, 3, "one per channel, once");
  assert.equal(p.sent.filter((m) => m.kind === "nominees_released").length, 3);
  assert.ok(p.sent.some((m) => m.kind === "owner_inactivity") && p.sent.some((m) => m.kind === "owner_hold"));
});

test("repeat tick with nothing due is a no-op: no writes, no messages", async () => {
  const f = fakeDb(); f.add("o1");
  const p = providers(true);
  await tickDay(f, p, 10);
  const applies = f.w.applyCalls, sent = p.sent.length;
  await tickDay(f, p, 10); await tickDay(f, p, 10, 1);
  assert.equal(f.w.applyCalls, applies); assert.equal(p.sent.length, sent);
  // and mid-hold
  await tickDay(f, p, 95); const a2 = f.w.applyCalls, s2 = p.sent.length;
  await tickDay(f, p, 95, 1);
  assert.equal(f.w.applyCalls, a2); assert.equal(p.sent.length, s2);
});

test("no release when undelivered (dev log providers): reaches pending_release and stays there, ops alerted", async () => {
  const f = fakeDb(); f.add("o1");
  const log: string[] = [];
  const lp = createLogProviders((l) => log.push(l));
  const alerts: OpsAlertCode[] = [];
  const ops: OpsProvider = { async alert(c) { alerts.push(c); await lp.ops.alert(c); } };
  for (let d = 0; d <= 400; d += 1) { f.w.now = T0 + d * DAY_MS; await runTick({ db: f.db, reminders: lp.reminders, ops, log: (l) => log.push(l) }, OPTS); }
  assert.equal(f.w.rows.get("o1")!.state, "pending_release");
  assert.equal(f.w.releaseCalls, 0, "release was never even attempted");
  assert.ok(alerts.includes("hold_extended_no_delivery"));
  assert.ok(log.length > 0 && log.every((l) => /^\[v2-release/.test(l)));
});

test("a check-in during the hold cancels the release", async () => {
  const f = fakeDb(); f.add("o1");
  const p = providers(true);
  for (let d = 0; d <= 95; d++) await tickDay(f, p, d);
  assert.equal(f.w.rows.get("o1")!.state, "pending_release");
  f.w.now = T0 + 96 * DAY_MS; f.checkin("o1");
  for (let d = 96; d <= 199; d++) await tickDay(f, p, d);   // a fresh 104-day cycle from day 96 would release on day 200
  const r = f.w.rows.get("o1")!;
  assert.notEqual(r.state, "released");
  assert.equal(r.releasedAt, null);
});

test("check-in landing between read and write is not overwritten (compare-and-set)", async () => {
  const f = fakeDb(); f.add("o1");
  const p = providers(true);
  f.w.now = T0 + 61 * DAY_MS;
  const realApply = f.db.apply.bind(f.db);
  f.db.apply = async (row, to, rem, d) => { f.checkin("o1"); return realApply(row, to, rem, d); };   // check-in lands mid-tick
  const s = await runTick(deps(f.db, p), OPTS);
  assert.equal(s.stale, 1);
  assert.equal(f.w.rows.get("o1")!.state, "active");
  assert.equal(f.w.rows.get("o1")!.lastCheckin, f.w.now);
});

test("catch-up after an outage never jumps to released, and sends one reminder not a burst", async () => {
  const f = fakeDb(); f.add("o1");
  const p = providers(true);
  await tickDay(f, p, 300);                         // server was down for 300 days
  assert.equal(f.w.rows.get("o1")!.state, "pending_release");
  assert.equal(f.w.releaseCalls, 0);
  assert.equal(p.sent.filter((m) => m.kind === "owner_inactivity").length, 0);
  await tickDay(f, p, 300 + HOLD - 1);
  assert.equal(f.w.rows.get("o1")!.state, "pending_release");
  await tickDay(f, p, 300 + HOLD);
  assert.equal(f.w.rows.get("o1")!.state, "released");
  // reminding catch-up: at day 88 a single (latest) inactivity reminder
  const g = fakeDb(); g.add("o2"); const q = providers(true);
  await tickDay(g, q, 88);
  assert.equal(q.sent.filter((m) => m.kind === "owner_inactivity").length / 3, 1);
});

test("one failing owner does not block the others", async () => {
  const f = fakeDb(); f.add("a"); f.add("b"); f.add("c");
  f.w.failOwners.add("b");
  const p = providers(true);
  const s = await tickDay(f, p, 70);
  assert.equal(s.errors, 1); assert.equal(s.processed, 2);
  assert.equal(f.w.rows.get("a")!.state, "reminding"); assert.equal(f.w.rows.get("c")!.state, "reminding");
  assert.ok(logs.every((l) => !l.includes("secret detail")), "error messages are never logged");
  assert.ok(p.alerts.includes("owner_failed"));
});

test("an owner leased by an overlapping tick is skipped", async () => {
  const f = fakeDb(); f.add("a"); f.add("b"); f.w.leasedElsewhere.add("a");
  const p = providers(true);
  const s = await tickDay(f, p, 70);
  assert.equal(s.skippedLeased, 1);
  assert.equal(f.w.rows.get("a")!.state, "active"); assert.equal(f.w.rows.get("b")!.state, "reminding");
});

test("the tick never creates release state for an owner who has none", async () => {
  const f = fakeDb();                                // no rows: nobody has made a valid check-in
  const p = providers(true);
  const s = await tickDay(f, p, 500);
  assert.equal(s.seen, 0); assert.equal(f.w.rows.size, 0); assert.equal(p.sent.length, 0);
});

test("a refusal newer than the last check-in delays release by a full hold and alerts ops once", async () => {
  const f = fakeDb(); f.add("o1");
  const p = providers(true);
  for (let d = 0; d <= 100; d++) await tickDay(f, p, d);
  f.w.rows.get("o1")!.lastRefusal = T0 + 103 * DAY_MS;      // refused check-in just before release would fire
  for (let d = 101; d <= 103 + HOLD - 1; d++) await tickDay(f, p, d);
  assert.equal(f.w.rows.get("o1")!.state, "pending_release");
  assert.equal(p.alerts.filter((a) => a === "checkin_refusals_delay_release").length, 1);
  await tickDay(f, p, 103 + HOLD);
  assert.equal(f.w.rows.get("o1")!.state, "released");
});

test("one hold setting: changing it changes behaviour in the tick (machine input AND database gate)", async () => {
  for (const hold of [3, 14, 30]) {
    const f = fakeDb({ hold }); f.add("o1");
    const p = providers(true);
    let releasedDay = -1;
    for (let d = 0; d <= 200 && releasedDay < 0; d++) { await tickDay(f, p, d); if (f.w.rows.get("o1")!.state === "released") releasedDay = d; }
    assert.equal(releasedDay, 90 + hold);
  }
});

test("batching: more owners than one page are all processed", async () => {
  const f = fakeDb(); for (let i = 0; i < 120; i++) f.add("o" + String(i).padStart(3, "0"));
  const p = providers(true);
  f.w.now = T0 + 70 * DAY_MS;
  const s = await runTick(deps(f.db, p), { batchSize: 50, maxBatches: 10, leaseSeconds: 120 });
  assert.equal(s.processed, 120); assert.equal(s.truncated, false);
  const t = await runTick(deps(f.db, p), { batchSize: 50, maxBatches: 1, leaseSeconds: 120 });
  assert.equal(t.truncated, true);
});

// ---------------------------------------------------------------- HTTP guard
test("tick secret: missing, empty, wrong and unset all refuse; right one runs; GET refused", async () => {
  let ran = 0;
  const run = async () => { ran++; return { seen: 0 }; };
  const post = (h: Record<string, string>) => new Request("http://x/tick", { method: "POST", headers: h });
  assert.equal((await handleTick(post({}), "s3cret", run)).status, 401);
  assert.equal((await handleTick(post({ "x-tick-secret": "" }), "s3cret", run)).status, 401);
  assert.equal((await handleTick(post({ "x-tick-secret": "wrong" }), "s3cret", run)).status, 401);
  assert.equal((await handleTick(post({ "x-tick-secret": "s3cret" }), undefined, run)).status, 503);
  assert.equal((await handleTick(post({ "x-tick-secret": "" }), "", run)).status, 503);
  assert.equal((await handleTick(post({ "x-tick-secret": "s3cret" }), "", run)).status, 503);
  assert.equal((await handleTick(new Request("http://x/tick", { method: "GET", headers: { "x-tick-secret": "s3cret" } }), "s3cret", run)).status, 405);
  assert.equal(ran, 0);
  assert.equal((await handleTick(post({ "x-tick-secret": "s3cret" }), "s3cret", run)).status, 200);
  assert.equal(ran, 1);
  assert.equal(await secretsEqual("a", "a"), true); assert.equal(await secretsEqual("a", "b"), false);
});
