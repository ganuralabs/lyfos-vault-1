// Lyfos v2-release-tick: the scheduled release engine (RELEASE-ENGINE-DESIGN sections 3-6) and, since 0038, the
// only thing that applies pending device and kit changes and sends their alerts. Thin wiring only; logic and tests
// live in _shared/releaseTick.ts, _shared/deviceTick.ts and _shared/tickHandler.ts. See README.md in this folder.
// No remote imports: Deno.serve plus the fetch-based helper in _shared/supaRest.ts.
// Env (names only): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, V2_TICK_SECRET. Not deployed anywhere yet.
//
import { handleTick } from "../_shared/tickHandler.ts";
import { DEFAULT_TICK_OPTIONS, runTick, type TickDb, type TickRow } from "../_shared/releaseTick.ts";
import { runDeviceTick, type DeviceTickDb } from "../_shared/deviceTick.ts";
import { createLogProviders } from "../_shared/releaseProviders.ts";
import { createRest } from "../_shared/supaRest.ts";

// @ts-ignore Deno runtime
const TICK_SECRET = Deno.env.get("V2_TICK_SECRET");
// @ts-ignore Deno runtime
const rest = createRest(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const rpc = async (fn: string, args: Record<string, unknown>): Promise<unknown> => {
  const { data, error } = await rest.rpc(fn, args);
  if (error) throw new Error("rpc failed");
  return data;
};

const db: TickDb = {
  async listBatch(after, limit) {
    const data = (await rpc("v2_release_tick_batch", { p_after: after, p_limit: limit })) as any[];
    return data.map((r): TickRow => ({
      ownerId: r.owner_id, state: r.state, stateSinceMs: Number(r.state_since_ms), lastCheckinMs: Number(r.last_checkin_ms),
      remindersSent: r.reminders_sent, holdReminderDelivered: r.hold_reminder_delivered,
      lastRefusalMs: r.last_refusal_ms == null ? null : Number(r.last_refusal_ms),
      inactivityDays: r.inactivity_days, pausedUntilMs: r.paused_until_ms == null ? null : Number(r.paused_until_ms),
      holdDays: r.hold_days, nowMs: Number(r.now_ms),
    }));
  },
  async claim(ownerId, leaseSeconds) { return (await rpc("v2_release_tick_claim", { p_owner: ownerId, p_lease_seconds: leaseSeconds })) === true; },
  async done(ownerId) { await rpc("v2_release_tick_done", { p_owner: ownerId }); },
  async apply(row, to, reminders, holdDelivered) {
    return (await rpc("v2_release_tick_apply", {
      p_owner: row.ownerId, p_from: row.state, p_expected_checkin_ms: row.lastCheckinMs, p_to: to,
      p_reminders: reminders, p_hold_delivered: holdDelivered,
    })) === true;
  },
  async releaseOwner(ownerId) { return Number(await rpc("v2_release_owner", { p_owner: ownerId })); },
};

const deviceDb: DeviceTickDb = {
  async applyDue(limit) {
    return ((await rpc("v2_apply_due_changes", { p_limit: limit })) as any[]).map((r) => ({
      changeId: r.change_id, ownerId: r.owner_id, kind: r.kind, outcome: r.outcome }));
  },
  async alertsDue(limit) {
    return ((await rpc("v2_device_alerts_due", { p_limit: limit })) as any[]).map((r) => ({
      changeId: r.change_id, ownerId: r.owner_id, kind: r.kind, phase: r.phase,
      effectiveAtMs: r.effective_at ? Date.parse(r.effective_at) : null }));
  },
  async markAlert(changeId, phase) { await rpc("v2_device_alert_mark", { p_change: changeId, p_phase: phase }); },
};

// Only the dev log adapters exist: they report delivered=false, so nothing can reach `released` yet.
const { reminders, ops } = createLogProviders();

// @ts-ignore Deno runtime
Deno.serve((req: Request) => handleTick(req, TICK_SECRET, async () => {
  const log = (l: string) => console.log(l);
  const s = await runTick({ db, reminders, ops, log }, DEFAULT_TICK_OPTIONS);
  const devices = await runDeviceTick({ db: deviceDb, reminders, log });
  return { ...s, devices };
}));
