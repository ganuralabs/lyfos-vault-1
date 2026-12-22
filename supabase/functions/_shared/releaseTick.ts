// v2-release-tick logic. Pure: db, providers and logging are injected. The clock is the DATABASE clock: every row
// carries nowMs from v2_release_tick_batch, and nothing here calls Date.now().
//
// Safety properties (see README in functions/v2-release-tick):
//  * Never arms an owner: only owners that already have a release_state row (first valid check-in) are listed.
//  * Overlap: v2_release_tick_claim gives one tick a per-owner lease; v2_release_tick_apply is a compare-and-set on
//    (state, last_checkin) so a check-in that lands mid-tick is never overwritten by a stale decision.
//  * Order of effects per owner: (1) owner reminders are SENT, (2) the decision is PERSISTED (CAS), (3) nominee
//    notifications go out. A crash between 1 and 2 re-sends a reminder next tick (duplicate, acceptable) and cannot
//    start or shorten a hold window, because state_since and the delivered flag are only ever written by 2.
//    Release itself is only v2_release_owner, which re-checks hold window, delivered flag and refusals in the database.
//  * A hold reminder that was not confirmed delivered is not marked as sent, so the next tick retries it.
//  * One owner's failure is caught and counted; the others continue.

import { evaluateRelease, type ReleaseAction, type ReleaseInput, type ReleaseState, type RemindersSent } from "./releaseMachine.ts";
import type { OpsProvider, ReminderKind, ReminderProvider } from "./releaseProviders.ts";

export interface TickRow {
  ownerId: string;
  state: ReleaseState;
  stateSinceMs: number;
  lastCheckinMs: number;
  remindersSent: RemindersSent;
  holdReminderDelivered: boolean;
  lastRefusalMs: number | null;
  inactivityDays: number;
  pausedUntilMs: number | null;
  holdDays: number;
  nowMs: number;
}

export interface TickDb {
  listBatch(afterOwner: string | null, limit: number): Promise<TickRow[]>;
  claim(ownerId: string, leaseSeconds: number): Promise<boolean>;
  done(ownerId: string): Promise<void>;
  /** compare-and-set persist; false if the row changed since it was read */
  apply(row: TickRow, to: ReleaseState, reminders: RemindersSent, holdDelivered: boolean): Promise<boolean>;
  releaseOwner(ownerId: string): Promise<number>;
}

export interface TickDeps {
  db: TickDb;
  reminders: ReminderProvider[];
  ops: OpsProvider;
  log: (line: string) => void;
}

export interface TickOptions { batchSize: number; maxBatches: number; leaseSeconds: number }
export const DEFAULT_TICK_OPTIONS: TickOptions = { batchSize: 100, maxBatches: 20, leaseSeconds: 120 };

export interface TickSummary {
  seen: number; processed: number; skippedLeased: number; stale: number; errors: number;
  reminded: number; released: number; truncated: boolean;
}

const sameArr = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i]);
/** Key-order independent (jsonb does not keep key order). */
function sameReminders(a: RemindersSent, b: RemindersSent): boolean {
  return a.cycleCheckinAt === b.cycleCheckinAt && sameArr(a.inactivity, b.inactivity) && sameArr(a.hold, b.hold)
    && (a.refusalAlertedAt ?? null) === (b.refusalAlertedAt ?? null);
}

async function sendAll(d: TickDeps, ownerId: string, kind: ReminderKind, daysLeft?: number): Promise<boolean> {
  const results = await Promise.allSettled(d.reminders.map((p) => p.send({ ownerId, kind, daysLeft })));
  return results.some((r) => r.status === "fulfilled" && r.value.delivered === true);
}

export async function processOwner(d: TickDeps, row: TickRow): Promise<"done" | "stale" | { released: number }> {
  const input: ReleaseInput = {
    lastCheckinAt: row.lastCheckinMs,
    now: row.nowMs,
    config: { inactivityDays: row.inactivityDays, holdDays: row.holdDays, pausedUntil: row.pausedUntilMs },
    state: row.state,
    stateSince: row.stateSinceMs,
    remindersSent: row.remindersSent,
    holdReminderDelivered: row.holdReminderDelivered,
    lastRefusalAt: row.lastRefusalMs,
  };
  const result = evaluateRelease(input);
  const acts: ReleaseAction[] = result.actions;
  const has = (t: ReleaseAction["type"]) => acts.some((a) => a.type === t);

  // ---- released: the database is the final judge
  if (has("release")) {
    const n = await d.db.releaseOwner(row.ownerId);   // throws if the DB refuses; nothing is notified then
    await sendAll(d, row.ownerId, "nominees_released");
    await sendAll(d, row.ownerId, "owner_released");
    return { released: n };
  }

  // ---- (1) owner reminders
  let reminders: RemindersSent = { ...result.remindersSent, inactivity: [...result.remindersSent.inactivity], hold: [...result.remindersSent.hold] };
  let heldDelivered = row.state === "pending_release" && row.holdReminderDelivered;
  for (const a of acts) {
    if (a.type === "remind_owner") {
      await sendAll(d, row.ownerId, "owner_inactivity", a.daysLeft);
    } else if (a.type === "remind_owner_hold") {
      const delivered = await sendAll(d, row.ownerId, "owner_hold", a.daysLeft);
      if (delivered) heldDelivered = true;
      else reminders = { ...reminders, hold: reminders.hold.filter((x) => x !== a.holdDay) }; // retry next tick
    } else if (a.type === "extend_hold_alert_ops") {
      await d.ops.alert("hold_extended_no_delivery", row.ownerId);
    } else if (a.type === "alert_ops_refusal") {
      await d.ops.alert("checkin_refusals_delay_release", row.ownerId);
    }
  }
  if (result.state !== "pending_release") heldDelivered = false;

  // ---- (2) persist, only if something changed
  const changed = result.state !== row.state
    || !sameReminders(reminders, row.remindersSent)
    || heldDelivered !== row.holdReminderDelivered;
  if (changed) {
    const ok = await d.db.apply(row, result.state, reminders, heldDelivered);
    if (!ok) return "stale";   // a check-in (or another tick) got there first: do nothing further
  }

  // ---- (3) nominee notification, after the decision is saved
  if (has("notify_nominees_pending")) await sendAll(d, row.ownerId, "nominees_pending");
  return "done";
}

export async function runTick(d: TickDeps, o: TickOptions = DEFAULT_TICK_OPTIONS): Promise<TickSummary> {
  const s: TickSummary = { seen: 0, processed: 0, skippedLeased: 0, stale: 0, errors: 0, reminded: 0, released: 0, truncated: false };
  let after: string | null = null;
  for (let page = 0; page < o.maxBatches; page++) {
    let rows: TickRow[];
    try { rows = await d.db.listBatch(after, o.batchSize); }
    catch { s.errors++; d.log("[v2-release-tick] batch read failed"); return s; }
    if (rows.length === 0) return s;
    for (const row of rows) {
      s.seen++;
      let claimed = false;
      try {
        claimed = await d.db.claim(row.ownerId, o.leaseSeconds);
        if (!claimed) { s.skippedLeased++; continue; }
        const r = await processOwner(d, row);
        if (r === "stale") s.stale++;
        else { s.processed++; if (typeof r === "object") s.released += r.released > 0 ? 1 : 0; }
      } catch (e) {
        s.errors++;
        d.log(`[v2-release-tick] owner failed: ${(e as Error)?.name ?? "error"}`);   // never the message: it could carry data
        try { await d.ops.alert("owner_failed", row.ownerId); } catch { /* ignore */ }
      } finally {
        if (claimed) { try { await d.db.done(row.ownerId); } catch { /* lease expires by itself */ } }
      }
    }
    after = rows[rows.length - 1]!.ownerId;
    if (rows.length < o.batchSize) return s;
  }
  s.truncated = true;   // more owners may remain; the next tick continues (order is stable, leases expire)
  return s;
}
