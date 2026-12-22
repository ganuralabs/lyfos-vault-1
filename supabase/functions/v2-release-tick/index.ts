// Lyfos v2-release-tick: the scheduled release engine (RELEASE-ENGINE-DESIGN sections 3-6). Thin wiring only;
// logic and tests live in _shared/releaseTick.ts and _shared/tickHandler.ts. See README.md in this folder.
// Env (names only): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, V2_TICK_SECRET. Not deployed anywhere yet.
//
// @ts-ignore Deno runtime
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
// @ts-ignore
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.106.2";
import { handleTick } from "../_shared/tickHandler.ts";
import { DEFAULT_TICK_OPTIONS, runTick, type TickDb, type TickRow } from "../_shared/releaseTick.ts";
import { createLogProviders } from "../_shared/releaseProviders.ts";

// @ts-ignore
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
// @ts-ignore
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// @ts-ignore
const TICK_SECRET = Deno.env.get("V2_TICK_SECRET");
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const check = (error: { message?: string } | null) => { if (error) throw new Error("rpc failed"); };

const db: TickDb = {
  async listBatch(after, limit) {
    const { data, error } = await admin.rpc("v2_release_tick_batch", { p_after: after, p_limit: limit });
    check(error);
    return (data as any[]).map((r): TickRow => ({
      ownerId: r.owner_id, state: r.state, stateSinceMs: Number(r.state_since_ms), lastCheckinMs: Number(r.last_checkin_ms),
      remindersSent: r.reminders_sent, holdReminderDelivered: r.hold_reminder_delivered,
      lastRefusalMs: r.last_refusal_ms == null ? null : Number(r.last_refusal_ms),
      inactivityDays: r.inactivity_days, pausedUntilMs: r.paused_until_ms == null ? null : Number(r.paused_until_ms),
      holdDays: r.hold_days, nowMs: Number(r.now_ms),
    }));
  },
  async claim(ownerId, leaseSeconds) {
    const { data, error } = await admin.rpc("v2_release_tick_claim", { p_owner: ownerId, p_lease_seconds: leaseSeconds });
    check(error); return data === true;
  },
  async done(ownerId) { check((await admin.rpc("v2_release_tick_done", { p_owner: ownerId })).error); },
  async apply(row, to, reminders, holdDelivered) {
    const { data, error } = await admin.rpc("v2_release_tick_apply", {
      p_owner: row.ownerId, p_from: row.state, p_expected_checkin_ms: row.lastCheckinMs, p_to: to,
      p_reminders: reminders, p_hold_delivered: holdDelivered,
    });
    check(error); return data === true;
  },
  async releaseOwner(ownerId) {
    const { data, error } = await admin.rpc("v2_release_owner", { p_owner: ownerId });
    check(error); return Number(data);
  },
};

// Only the dev log adapters exist: they report delivered=false, so nothing can reach `released` yet.
const { reminders, ops } = createLogProviders();

serve((req: Request) => handleTick(req, TICK_SECRET, async () => {
  const s = await runTick({ db, reminders, ops, log: (l) => console.log(l) }, DEFAULT_TICK_OPTIONS);
  return { ...s };
}));
