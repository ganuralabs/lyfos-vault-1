// GENERATED COPY of apps/mobile/src/lib/release/releaseMachine.ts. Do not edit. Regenerate: node apps/mobile/src/lib/release/syncMachine.mjs
// Release engine state machine (RELEASE-ENGINE-DESIGN sections 3, 4, 6). Pure: no I/O, no clock, no
// randomness. The caller passes `now` (the DATABASE clock, never the phone) and the stored facts; this
// returns the next state and the actions that are due. The edge function performs the actions and
// persists the result. Running the same input again after persisting the output yields no actions.
//
// states:  active -> reminding -> pending_release -> released
//   active          elapsed < first reminder offset
//   reminding       first reminder offset <= elapsed < inactivityDays
//   pending_release elapsed >= inactivityDays; hold window of holdDays starts when the state is ENTERED
//   released        final. Nothing here ever leaves it.
// "elapsed" = now - lastCheckinAt, where lastCheckinAt is the server receive time of the last device-signed
// check-in. A newer lastCheckinAt (or a longer inactivityDays, or an active pause) moves the state back.

// The hold window length is NOT defined here. It lives in exactly one place, the single-row database table
// public.v2_release_config (migration 0037), and arrives as the required input config.holdDays.
export const DEFAULT_INACTIVITY_DAYS = 90;
export const MIN_INACTIVITY_DAYS = 30;
export const MAX_INACTIVITY_DAYS = 365;
/** Owner reminder offsets in days at the default 90; scaled proportionally for other inactivityDays. */
export const BASE_REMINDER_DAYS: readonly number[] = [60, 75, 85, 89];
/** A last check-in this far ahead of `now` is reported as clock skew (it is still treated as "now"). */
export const CLOCK_SKEW_TOLERANCE_MS = 5 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

export type ReleaseState = "active" | "reminding" | "pending_release" | "released";

export interface ReleaseConfig {
  inactivityDays: number; // integer 30..365
  holdDays: number; // REQUIRED, from v2_release_config; there is no default in code
  pausedUntil?: number | null; // epoch ms; a pause is only ever set after a device signature
}

/** Reminders already sent, tied to the check-in they belong to. A different cycleCheckinAt means a new cycle. */
export interface RemindersSent {
  cycleCheckinAt: number | null;
  inactivity: number[]; // scaled day offsets already sent (or skipped on catch-up)
  hold: number[]; // hold day numbers already sent (0 = the day the hold began)
  /** Latest refusal time for which the ops alert was already raised (so a repeat tick does not alert again). */
  refusalAlertedAt?: number | null;
}

export interface ReleaseInput {
  lastCheckinAt: number; // epoch ms, server receive time
  now: number; // epoch ms, database clock
  config: ReleaseConfig;
  state: ReleaseState;
  stateSince: number; // epoch ms the current state was entered
  remindersSent: RemindersSent;
  /** True once at least one owner reminder in the hold window was confirmed delivered (design section 6). */
  holdReminderDelivered: boolean;
  /**
   * Epoch ms of the latest REFUSED check-in (bad signature, stale clock, wrong key...), or null. A refusal never
   * resets the clock and never advances the state. While it is newer than lastCheckinAt, `released` cannot be
   * entered until a full hold window has passed since it.
   */
  lastRefusalAt?: number | null;
}

export type ReleaseAction =
  | { type: "remind_owner"; dayOffset: number; daysLeft: number }
  | { type: "remind_owner_hold"; holdDay: number; daysLeft: number }
  | { type: "notify_nominees_pending" }
  | { type: "release" } // service role: set released_at on every non-removed nominee
  | { type: "notify_nominees_released" }
  | { type: "notify_owner_released" }
  | { type: "extend_hold_alert_ops" } // hold elapsed but no reminder was delivered: do not release
  | { type: "alert_ops_refusal" }; // hold elapsed but a newer refused check-in delays release by a full hold window

export interface ReleaseResult {
  state: ReleaseState;
  stateSince: number;
  remindersSent: RemindersSent;
  actions: ReleaseAction[];
  clockSkew: boolean;
}

export function emptyReminders(cycleCheckinAt: number | null = null): RemindersSent {
  return { cycleCheckinAt, inactivity: [], hold: [] };
}

export function validateInactivityDays(days: number): void {
  if (!Number.isInteger(days) || days < MIN_INACTIVITY_DAYS || days > MAX_INACTIVITY_DAYS) {
    throw new RangeError(`inactivityDays must be an integer from ${MIN_INACTIVITY_DAYS} to ${MAX_INACTIVITY_DAYS}`);
  }
}

/** Reminder day offsets for an inactivity setting: the 60/75/85/89 schedule scaled, unique, ascending, each in 1..N-1. */
export function reminderOffsets(inactivityDays: number): number[] {
  validateInactivityDays(inactivityDays);
  const out = new Set<number>();
  for (const d of BASE_REMINDER_DAYS) {
    const scaled = Math.round((d * inactivityDays) / DEFAULT_INACTIVITY_DAYS);
    out.add(Math.min(inactivityDays - 1, Math.max(1, scaled)));
  }
  return [...out].sort((a, b) => a - b);
}

export function evaluateRelease(input: ReleaseInput): ReleaseResult {
  const { now, config, state } = input;
  validateInactivityDays(config.inactivityDays);
  const holdDays = config.holdDays;
  if (!Number.isInteger(holdDays) || holdDays < 1) throw new RangeError("holdDays is required and must be an integer >= 1");

  const clockSkew = input.lastCheckinAt - now > CLOCK_SKEW_TOLERANCE_MS;
  const cycle = input.lastCheckinAt;
  const sentIn = input.remindersSent.cycleCheckinAt === cycle ? input.remindersSent : emptyReminders(cycle);
  const keep = (s: RemindersSent): ReleaseResult["remindersSent"] => ({
    cycleCheckinAt: cycle, inactivity: [...s.inactivity], hold: [...s.hold],
    ...(s.refusalAlertedAt != null ? { refusalAlertedAt: s.refusalAlertedAt } : {}),
  });

  // released is final.
  if (state === "released") {
    return { state, stateSince: input.stateSince, remindersSent: keep(input.remindersSent), actions: [], clockSkew };
  }

  // an active pause counts as proof of life: back to active, nothing sent, clock not advancing
  if (config.pausedUntil != null && config.pausedUntil > now) {
    return {
      state: "active",
      stateSince: state === "active" ? input.stateSince : now,
      remindersSent: state === "active" ? keep(sentIn) : emptyReminders(cycle),
      actions: [],
      clockSkew,
    };
  }

  const elapsed = Math.max(0, now - input.lastCheckinAt); // a check-in "in the future" counts as now
  const offsets = reminderOffsets(config.inactivityDays);
  const target: ReleaseState =
    elapsed >= config.inactivityDays * DAY_MS ? "pending_release"
    : elapsed >= offsets[0]! * DAY_MS ? "reminding"
    : "active";

  const actions: ReleaseAction[] = [];

  if (target === "pending_release") {
    if (state === "pending_release") {
      const holdMs = holdDays * DAY_MS;
      if (now - input.stateSince >= holdMs) {
        const refusal = input.lastRefusalAt ?? null;
        if (refusal != null && refusal > input.lastCheckinAt && now - refusal < holdMs) {
          // A refused check-in is newer than the last valid one: wait a full hold window after it. Alert ops once.
          const kept = keep(sentIn);
          const alerted = sentIn.refusalAlertedAt === refusal;
          return {
            state, stateSince: input.stateSince,
            remindersSent: { ...kept, refusalAlertedAt: refusal },
            actions: alerted ? [] : [{ type: "alert_ops_refusal" }], clockSkew,
          };
        }
        if (!input.holdReminderDelivered) {
          return { state, stateSince: input.stateSince, remindersSent: keep(sentIn), actions: [{ type: "extend_hold_alert_ops" }], clockSkew };
        }
        actions.push({ type: "release" }, { type: "notify_nominees_released" }, { type: "notify_owner_released" });
        return { state: "released", stateSince: now, remindersSent: keep(sentIn), actions, clockSkew };
      }
      // inside the hold: at most one daily reminder per run (the latest unsent day)
      const holdDay = Math.floor((now - input.stateSince) / DAY_MS);
      const sent = new Set(sentIn.hold);
      const due: number[] = [];
      for (let d = 0; d <= Math.min(holdDay, holdDays - 1); d++) if (!sent.has(d)) due.push(d);
      if (due.length) {
        const latest = due[due.length - 1]!;
        actions.push({ type: "remind_owner_hold", holdDay: latest, daysLeft: holdDays - latest });
      }
      return {
        state, stateSince: input.stateSince,
        remindersSent: {
          cycleCheckinAt: cycle, inactivity: [...sentIn.inactivity], hold: [...sent, ...due].sort((a, b) => a - b),
          ...(sentIn.refusalAlertedAt != null ? { refusalAlertedAt: sentIn.refusalAlertedAt } : {}),
        },
        actions, clockSkew,
      };
    }
    // Entering the hold. Never straight to released, even after a long outage: the hold starts now.
    actions.push({ type: "notify_nominees_pending" }, { type: "remind_owner_hold", holdDay: 0, daysLeft: holdDays });
    return {
      state: "pending_release", stateSince: now,
      remindersSent: { cycleCheckinAt: cycle, inactivity: [...offsets], hold: [0] }, // earlier offsets are skipped, not replayed
      actions, clockSkew,
    };
  }

  // active or reminding. Leaving a later state (or a new cycle) starts with a clean slate.
  const carried = state === "pending_release" ? emptyReminders(cycle) : sentIn;
  const sent = new Set(carried.inactivity);
  const dueOffsets = offsets.filter((o) => elapsed >= o * DAY_MS && !sent.has(o));
  if (dueOffsets.length) {
    const latest = dueOffsets[dueOffsets.length - 1]!; // catch-up sends at most one
    actions.push({ type: "remind_owner", dayOffset: latest, daysLeft: config.inactivityDays - latest });
  }
  return {
    state: target,
    stateSince: target === state ? input.stateSince : now,
    remindersSent: { cycleCheckinAt: cycle, inactivity: [...sent, ...dueOffsets].sort((a, b) => a - b), hold: [] },
    actions, clockSkew,
  };
}
