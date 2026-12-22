import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLOCK_SKEW_TOLERANCE_MS, DAY_MS, emptyReminders, evaluateRelease, reminderOffsets,
  type ReleaseInput, type ReleaseResult, type ReleaseState,
} from "./releaseMachine";

const T0 = Date.UTC(2027, 0, 1);
/** The decided hold length (migration 0037 config). Tests pass it in; the machine has no default. */
const HOLD_DAYS = 14;
const day = (n: number) => T0 + n * DAY_MS;

function base(over: Partial<ReleaseInput> & { nowDay?: number } = {}): ReleaseInput {
  const { nowDay, ...rest } = over;
  return {
    lastCheckinAt: T0,
    now: day(nowDay ?? 0),
    config: { inactivityDays: 90, holdDays: HOLD_DAYS },
    state: "active",
    stateSince: T0,
    remindersSent: emptyReminders(T0),
    holdReminderDelivered: true,
    ...rest,
  };
}
/** Feed a result back as the next input (what the edge function persists). */
function next(prev: ReleaseInput, r: ReleaseResult, nowDay: number, over: Partial<ReleaseInput> = {}): ReleaseInput {
  return { ...prev, now: day(nowDay), state: r.state, stateSince: r.stateSince, remindersSent: r.remindersSent, ...over };
}
const types = (r: ReleaseResult) => r.actions.map((a) => a.type);

test("holdDays has no default: it is a required input", () => {
  assert.throws(() => evaluateRelease(base({ config: { inactivityDays: 90 } as any })), RangeError);
});
test("total: release comes no earlier than 104 days after the last check-in at the default 90", () => {
  let inp = base({ nowDay: 0 });
  let r = evaluateRelease(inp);
  let releasedAt: number | null = null;
  for (let d = 1; d <= 120 && releasedAt == null; d++) {
    inp = next(inp, r, d);
    r = evaluateRelease(inp);
    if (r.state === "released") releasedAt = d;
  }
  assert.equal(releasedAt, 90 + HOLD_DAYS);
  assert.equal(releasedAt, 104);
});

test("reminder offsets: default 60/75/85/89", () => assert.deepEqual(reminderOffsets(90), [60, 75, 85, 89]));
test("reminder offsets scale with inactivityDays and stay inside 1..N-1", () => {
  assert.deepEqual(reminderOffsets(30), [20, 25, 28, 29]);
  assert.deepEqual(reminderOffsets(180), [120, 150, 170, 178]);
  for (const n of [30, 31, 45, 90, 91, 200, 365]) {
    const o = reminderOffsets(n);
    assert.ok(o.length >= 1);
    assert.deepEqual([...o].sort((a, b) => a - b), o);
    assert.ok(o.every((d) => d >= 1 && d <= n - 1));
  }
});
test("inactivityDays outside 30..365 or non-integer is rejected", () => {
  for (const d of [29, 366, 0, -1, 45.5, NaN]) {
    assert.throws(() => evaluateRelease(base({ config: { holdDays: HOLD_DAYS, inactivityDays: d } })), RangeError);
  }
  for (const d of [30, 365]) assert.doesNotThrow(() => evaluateRelease(base({ config: { holdDays: HOLD_DAYS, inactivityDays: d } })));
});

test("day 0 and day 59.99: active, nothing due", () => {
  assert.deepEqual(types(evaluateRelease(base())), []);
  const r = evaluateRelease(base({ now: day(60) - 1 }));
  assert.equal(r.state, "active");
  assert.deepEqual(r.actions, []);
});

test("boundary: exactly 60 days -> reminding + first reminder", () => {
  const r = evaluateRelease(base({ nowDay: 60 }));
  assert.equal(r.state, "reminding");
  assert.equal(r.stateSince, day(60));
  assert.deepEqual(r.actions, [{ type: "remind_owner", dayOffset: 60, daysLeft: 30 }]);
});

test("reminders fire once each at 60, 75, 85, 89 and are idempotent", () => {
  let inp = base({ nowDay: 60 });
  let r = evaluateRelease(inp);
  const sentDays: number[] = [];
  for (const d of [60, 61, 74, 75, 76, 84, 85, 88, 89]) {
    inp = next(inp, r, d);
    r = evaluateRelease(inp);
    for (const a of r.actions) if (a.type === "remind_owner") sentDays.push(a.dayOffset);
    // run twice at the same instant: second run is silent
    const again = evaluateRelease(next(inp, r, d));
    assert.deepEqual(again.actions, [], `idempotent at day ${d}`);
    assert.equal(r.state, "reminding");
  }
  assert.deepEqual(sentDays, [75, 85, 89]); // 60 was sent by the first evaluate above
});

test("boundary: day 89.99 reminding, exactly 90 -> pending_release with hold", () => {
  const r1 = evaluateRelease(base({ now: day(90) - 1, state: "reminding", stateSince: day(60) }));
  assert.equal(r1.state, "reminding");
  const r2 = evaluateRelease(base({ nowDay: 90, state: "reminding", stateSince: day(60) }));
  assert.equal(r2.state, "pending_release");
  assert.equal(r2.stateSince, day(90));
  assert.deepEqual(types(r2), ["notify_nominees_pending", "remind_owner_hold"]);
});

test("hold window: one reminder per day, never released before HOLD_DAYS", () => {
  let inp = base({ nowDay: 90, state: "reminding", stateSince: day(60) });
  let r = evaluateRelease(inp);
  assert.equal(r.state, "pending_release");
  for (let d = 90; d < 90 + HOLD_DAYS; d++) {
    inp = next(inp, r, d);
    r = evaluateRelease(inp);
    assert.equal(r.state, "pending_release", `day ${d}`);
    assert.ok(!types(r).includes("release"));
    if (d > 90) assert.deepEqual(r.actions, [{ type: "remind_owner_hold", holdDay: d - 90, daysLeft: HOLD_DAYS - (d - 90) }]);
    // idempotent within the day
    assert.deepEqual(evaluateRelease(next(inp, r, d)).actions, []);
  }
  // just under the end: still pending
  const almost = evaluateRelease(next(inp, r, 90 + HOLD_DAYS, { now: day(90 + HOLD_DAYS) - 1 }));
  assert.equal(almost.state, "pending_release");
  // exactly at the end: released
  const done = evaluateRelease(next(inp, r, 90 + HOLD_DAYS));
  assert.equal(done.state, "released");
  assert.deepEqual(types(done), ["release", "notify_nominees_released", "notify_owner_released"]);
});

test("released is final: later input never leaves it, never repeats the release", () => {
  const r = evaluateRelease(base({ nowDay: 400, state: "released", stateSince: day(97) }));
  assert.equal(r.state, "released");
  assert.deepEqual(r.actions, []);
  // even a fresh check-in does not undo it
  const r2 = evaluateRelease(base({ nowDay: 400, lastCheckinAt: day(399), state: "released", stateSince: day(97) }));
  assert.equal(r2.state, "released");
  assert.deepEqual(r2.actions, []);
});

test("check-in resets to active from every state and clears reminders", () => {
  for (const state of ["reminding", "pending_release"] as ReleaseState[]) {
    const r = evaluateRelease(base({
      nowDay: 95, lastCheckinAt: day(94), state, stateSince: day(90),
      remindersSent: { cycleCheckinAt: T0, inactivity: [60, 75, 85, 89], hold: [0, 1] },
    }));
    assert.equal(r.state, "active", state);
    assert.deepEqual(r.actions, []);
    assert.deepEqual(r.remindersSent, { cycleCheckinAt: day(94), inactivity: [], hold: [] });
    assert.equal(r.stateSince, day(95));
  }
});

test("after a check-in the next cycle sends reminders again", () => {
  const checkin = day(100);
  const r = evaluateRelease(base({
    lastCheckinAt: checkin, now: checkin + 60 * DAY_MS, state: "active", stateSince: checkin,
    remindersSent: { cycleCheckinAt: T0, inactivity: [60, 75, 85, 89], hold: [] }, // stale cycle
  }));
  assert.equal(r.state, "reminding");
  assert.deepEqual(r.actions, [{ type: "remind_owner", dayOffset: 60, daysLeft: 30 }]);
});

test("config change: shortening inactivityDays pulls the state forward (hold starts now)", () => {
  const r = evaluateRelease(base({ nowDay: 50, state: "active", config: { holdDays: HOLD_DAYS, inactivityDays: 30 } }));
  assert.equal(r.state, "pending_release");
  assert.equal(r.stateSince, day(50));
  assert.ok(!types(r).includes("release"));
});

test("config change: lengthening inactivityDays moves pending_release back", () => {
  const r = evaluateRelease(base({
    nowDay: 92, state: "pending_release", stateSince: day(90), config: { holdDays: HOLD_DAYS, inactivityDays: 180 },
    remindersSent: { cycleCheckinAt: T0, inactivity: [60, 75, 85, 89], hold: [0, 1] },
  }));
  assert.equal(r.state, "active"); // 92 < scaled first offset 120
});

test("config change: longer window sends scaled reminders, not the old ones twice", () => {
  const r = evaluateRelease(base({ nowDay: 61, state: "reminding", stateSince: day(60), config: { holdDays: HOLD_DAYS, inactivityDays: 180 } }));
  // scaled first offset is 120, so day 61 is simply active again
  assert.equal(r.state, "active");
  assert.deepEqual(r.actions, []);
});

test("pause: active, no actions, from any non-released state; expires normally", () => {
  const paused = evaluateRelease(base({ nowDay: 95, state: "pending_release", stateSince: day(90), config: { holdDays: HOLD_DAYS, inactivityDays: 90, pausedUntil: day(120) } }));
  assert.equal(paused.state, "active");
  assert.deepEqual(paused.actions, []);
  // pause over, still no check-in: goes to pending_release again with a fresh full hold
  const after = evaluateRelease(base({ nowDay: 121, state: "active", stateSince: day(95), config: { holdDays: HOLD_DAYS, inactivityDays: 90, pausedUntil: day(120) } }));
  assert.equal(after.state, "pending_release");
  assert.equal(after.stateSince, day(121));
});
test("pause cannot undo released", () => {
  const r = evaluateRelease(base({ nowDay: 200, state: "released", stateSince: day(97), config: { holdDays: HOLD_DAYS, inactivityDays: 90, pausedUntil: day(300) } }));
  assert.equal(r.state, "released");
});

test("outage catch-up: active at day 0, tick at day 200 -> pending_release only, one hold start, never released", () => {
  const r = evaluateRelease(base({ nowDay: 200 }));
  assert.equal(r.state, "pending_release");
  assert.equal(r.stateSince, day(200));
  assert.deepEqual(types(r), ["notify_nominees_pending", "remind_owner_hold"]);
  assert.ok(!types(r).includes("release"));
  // the full hold still applies from the tick that noticed
  const r2 = evaluateRelease(next(base({ nowDay: 200 }), r, 200 + HOLD_DAYS - 1));
  assert.equal(r2.state, "pending_release");
});

test("outage catch-up inside reminders: several offsets due -> exactly one reminder, all marked sent", () => {
  const r = evaluateRelease(base({ nowDay: 86 }));
  assert.equal(r.state, "reminding");
  assert.deepEqual(r.actions, [{ type: "remind_owner", dayOffset: 85, daysLeft: 5 }]);
  assert.deepEqual(r.remindersSent.inactivity, [60, 75, 85]);
  assert.deepEqual(evaluateRelease(next(base({ nowDay: 86 }), r, 86)).actions, []);
});

test("outage during hold: several days missed -> one reminder, then silent", () => {
  const inp = base({
    nowDay: 94, state: "pending_release", stateSince: day(90),
    remindersSent: { cycleCheckinAt: T0, inactivity: [60, 75, 85, 89], hold: [0] },
  });
  const r = evaluateRelease(inp);
  assert.deepEqual(r.actions, [{ type: "remind_owner_hold", holdDay: 4, daysLeft: HOLD_DAYS - 4 }]);
  assert.deepEqual(r.remindersSent.hold, [0, 1, 2, 3, 4]);
  assert.deepEqual(evaluateRelease(next(inp, r, 94)).actions, []);
});

test("hold ended but no reminder delivered: do not release, alert ops, keep pending", () => {
  const r = evaluateRelease(base({
    nowDay: 90 + HOLD_DAYS + 3, state: "pending_release", stateSince: day(90), holdReminderDelivered: false,
  }));
  assert.equal(r.state, "pending_release");
  assert.equal(r.stateSince, day(90));
  assert.deepEqual(r.actions, [{ type: "extend_hold_alert_ops" }]);
});

test("clock skew: check-in in the future counts as now (stays active) and is flagged beyond tolerance", () => {
  const small = evaluateRelease(base({ lastCheckinAt: T0 + CLOCK_SKEW_TOLERANCE_MS - 1 }));
  assert.equal(small.clockSkew, false);
  assert.equal(small.state, "active");
  const big = evaluateRelease(base({ lastCheckinAt: day(30) }));
  assert.equal(big.clockSkew, true);
  assert.equal(big.state, "active");
  assert.deepEqual(big.actions, []);
});

test("clock skew cannot push the release earlier (now earlier than state entry)", () => {
  const r = evaluateRelease(base({ nowDay: 91, state: "pending_release", stateSince: day(92) }));
  assert.equal(r.state, "pending_release");
  assert.ok(!types(r).includes("release"));
});

test("holdDays override is honored and validated", () => {
  const r = evaluateRelease(base({ nowDay: 93, state: "pending_release", stateSince: day(90), config: { inactivityDays: 90, holdDays: 3 } }));
  assert.equal(r.state, "released");
  assert.throws(() => evaluateRelease(base({ config: { inactivityDays: 90, holdDays: 0 } })), RangeError);
});

test("full lifecycle: active -> reminding -> pending_release -> released, tick by tick, no duplicate actions", () => {
  let inp = base();
  const log: string[] = [];
  for (let d = 0; d <= 110; d++) {
    // two ticks per day: the second must be silent
    for (let tick = 0; tick < 2; tick++) {
      const r = evaluateRelease({ ...inp, now: day(d) });
      inp = { ...inp, now: day(d), state: r.state, stateSince: r.stateSince, remindersSent: r.remindersSent };
      for (const a of r.actions) log.push(`${d}:${a.type}`);
    }
  }
  assert.equal(inp.state, "released");
  assert.equal(log.filter((l) => l.endsWith(":release")).length, 1);
  assert.equal(log.filter((l) => l.endsWith(":notify_nominees_pending")).length, 1);
  assert.deepEqual(log.filter((l) => l.endsWith(":remind_owner")).map((l) => l.split(":")[0]), ["60", "75", "85", "89"]);
  assert.ok(log.includes("104:release"));
});

test("one setting: changing holdDays changes when release happens (3, 14, 30)", () => {
  for (const h of [3, 14, 30]) {
    const mk = (nowDay: number) => evaluateRelease(base({
      nowDay, state: "pending_release", stateSince: day(90), config: { inactivityDays: 90, holdDays: h },
    }));
    assert.equal(mk(90 + h - 1).state, "pending_release");
    assert.equal(mk(90 + h).state, "released");
  }
});

test("refusal newer than the last check-in delays release by a full hold window and alerts once", () => {
  const stateSince = day(90);
  const refusalAt = day(90 + HOLD_DAYS) - 1000; // just before the hold would end
  const at = (nowDay: number, over: Partial<ReleaseInput> = {}) =>
    base({ nowDay, state: "pending_release", stateSince, lastRefusalAt: refusalAt, ...over });
  const r1 = evaluateRelease(at(90 + HOLD_DAYS));
  assert.equal(r1.state, "pending_release");
  assert.deepEqual(types(r1), ["alert_ops_refusal"]);
  // repeat tick: no second alert
  const r2 = evaluateRelease(at(90 + HOLD_DAYS, { remindersSent: r1.remindersSent }));
  assert.deepEqual(r2.actions, []);
  // a full hold after the refusal: now it may release
  const late = evaluateRelease(at(90 + 2 * HOLD_DAYS, { remindersSent: r1.remindersSent }));
  assert.equal(late.state, "released");
  // a refusal OLDER than the last check-in is ignored
  const old = evaluateRelease(base({ nowDay: 90 + HOLD_DAYS, state: "pending_release", stateSince, lastCheckinAt: T0, lastRefusalAt: T0 - 5 }));
  assert.equal(old.state, "released");
});

test("a refusal never advances the state or sends anything by itself", () => {
  const r = evaluateRelease(base({ nowDay: 10, lastRefusalAt: day(10) - 5 }));
  assert.equal(r.state, "active");
  assert.deepEqual(r.actions, []);
});
