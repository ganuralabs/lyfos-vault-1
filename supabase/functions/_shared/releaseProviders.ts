// Reminder and ops provider interfaces for the release tick. Only a dev log adapter exists. Real adapters
// (MSG91 SMS, push, email) are Signor items and do not exist yet.
//
// A provider resolves the recipient itself (phone, push token, email) from the owner id; this layer never carries
// a phone number, a message body or a document name, so nothing here can leak one into a log.

export type ReminderKind =
  | "owner_inactivity"        // 60/75/85/89 day style nudge
  | "owner_hold"              // daily reminder inside the hold window
  | "owner_released"
  | "nominees_pending"        // informational, sent to the owner's nominees when the hold begins
  | "nominees_released"
  | "device_change";          // a phone was added or is being removed, or the Recovery Kit is being replaced (see `change`)

/** What changed and when it takes (or took) effect. Kinds and times only: never a key, a label or a document name. */
export interface DeviceChangeInfo {
  kind: "device_added" | "device_removal" | "kit_replacement";
  phase: "requested" | "effective";
  effectiveAtMs?: number;
}

export interface ReminderMessage {
  ownerId: string;
  kind: ReminderKind;
  daysLeft?: number;
  change?: DeviceChangeInfo;
}

export interface ReminderProvider {
  readonly channel: "sms" | "push" | "email";
  /** delivered=true only when the provider CONFIRMED delivery (receipt), not merely accepted the request. */
  send(msg: ReminderMessage): Promise<{ delivered: boolean }>;
}

export type OpsAlertCode = "hold_extended_no_delivery" | "checkin_refusals_delay_release" | "owner_failed";

export interface OpsProvider {
  alert(code: OpsAlertCode, ownerId?: string): Promise<void>;
}

/** Dev adapters: log the channel and kind only, always report delivered=false, so nothing can reach `released`. */
export function createLogProviders(log: (line: string) => void = (l) => console.log(l)): { reminders: ReminderProvider[]; ops: OpsProvider } {
  const mk = (channel: ReminderProvider["channel"]): ReminderProvider => ({
    channel,
    async send(msg) { log(`[v2-release] dev ${channel} ${msg.kind}`); return { delivered: false }; },
  });
  return {
    reminders: [mk("sms"), mk("push"), mk("email")],
    ops: { async alert(code) { log(`[v2-release] ops alert ${code}`); } },
  };
}
