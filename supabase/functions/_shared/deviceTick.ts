// Device and kit changes, the tick side. Pure: the database and the providers are injected.
// The tick is the ONLY thing that applies pending changes (v2_apply_due_changes) and it also (re)sends the alerts
// for changes that were requested or have taken effect. Both steps are idempotent: a change leaves 'pending'
// exactly once in the database, and an alert is marked done only when a provider confirmed delivery, so an
// undelivered alert is retried by the next tick (dev log providers never confirm, so they are retried for 7 days).

import type { DeviceChangeInfo, ReminderProvider } from "./releaseProviders.ts";

export interface AppliedChange { changeId: string; ownerId: string; kind: "revoke" | "rotate_kit"; outcome: "applied" | "void" }
export interface DueAlert { changeId: string; ownerId: string; kind: "register" | "revoke" | "rotate_kit"; phase: "requested" | "effective"; effectiveAtMs: number | null }

export interface DeviceTickDb {
  applyDue(limit: number): Promise<AppliedChange[]>;
  alertsDue(limit: number): Promise<DueAlert[]>;
  markAlert(changeId: string, phase: "requested" | "effective"): Promise<void>;
}

export interface DeviceTickDeps { db: DeviceTickDb; reminders: ReminderProvider[]; log: (line: string) => void }
export interface DeviceTickSummary { applied: number; voided: number; alerted: number; alertErrors: number; errors: number }

export function changeInfo(kind: DueAlert["kind"], phase: DueAlert["phase"], effectiveAtMs: number | null): DeviceChangeInfo {
  return {
    kind: kind === "register" ? "device_added" : kind === "revoke" ? "device_removal" : "kit_replacement",
    phase, ...(effectiveAtMs !== null ? { effectiveAtMs } : {}),
  };
}

/** Sends one alert on every channel. True when at least one provider CONFIRMED delivery. */
export async function sendDeviceAlert(reminders: ReminderProvider[], ownerId: string, change: DeviceChangeInfo): Promise<boolean> {
  const results = await Promise.allSettled(reminders.map((p) => p.send({ ownerId, kind: "device_change", change })));
  return results.some((r) => r.status === "fulfilled" && r.value.delivered === true);
}

export async function runDeviceTick(d: DeviceTickDeps, limit = 100): Promise<DeviceTickSummary> {
  const s: DeviceTickSummary = { applied: 0, voided: 0, alerted: 0, alertErrors: 0, errors: 0 };
  try {
    for (const c of await d.db.applyDue(limit)) { if (c.outcome === "applied") s.applied++; else s.voided++; }
  } catch { s.errors++; d.log("[v2-release-tick] device changes could not be applied"); }
  let due: DueAlert[] = [];
  try { due = await d.db.alertsDue(limit); } catch { s.errors++; d.log("[v2-release-tick] device alerts could not be listed"); }
  for (const a of due) {
    try {
      if (await sendDeviceAlert(d.reminders, a.ownerId, changeInfo(a.kind, a.phase, a.effectiveAtMs))) { await d.db.markAlert(a.changeId, a.phase); s.alerted++; }
    } catch { s.alertErrors++; }
  }
  return s;
}
