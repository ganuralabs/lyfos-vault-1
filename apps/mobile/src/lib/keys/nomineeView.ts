// Trusted people: the view model. Pure (no React, no network) so node:test can cover it and the screens stay thin.
// Status -> label/pill, phone checks, the invite message, and the calm copy for every error.
import type { BoxRow, CheckStatus, NomineeRow, NomineeStatus } from "./nomineeStore";

// ---------------------------------------------------------------- status pill
export type PillTone = "neutral" | "amber" | "green";
export interface Pill { label: string; tone: PillTone; }

/** Removed people are not shown, so they have no pill. */
export function statusPill(status: NomineeStatus): Pill | null {
  switch (status) {
    case "invited": return { label: "Invite sent", tone: "neutral" };
    case "accepted": return { label: "Not verified", tone: "amber" };
    case "verified": return { label: "Verified", tone: "green" };
    case "key_changed": return { label: "Needs a new check", tone: "amber" };
    default: return null;
  }
}

/** Newest first, removed people hidden. */
export function visibleNominees(rows: NomineeRow[]): NomineeRow[] {
  return rows.filter((n) => n.status !== "removed").sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
}

/** What the detail screen shows in "Check it's really them". */
export type CheckStage = "waiting" | "check" | "recheck" | "verified" | "gone";
export function checkStage(status: NomineeStatus): CheckStage {
  switch (status) {
    case "invited": return "waiting";
    case "accepted": return "check";
    case "key_changed": return "recheck";
    case "verified": return "verified";
    default: return "gone";
  }
}

// ---------------------------------------------------------------- people form
export const RELATIONS = ["Spouse", "Parent", "Child", "Sibling", "Friend", "Other"] as const;
export const DEFAULT_COUNTRY_CODE = "+91";
const E164 = /^\+[1-9][0-9]{6,14}$/;

/**
 * Builds an E.164 number from what was typed next to a fixed country-code prefix. A typed "+" or "00" means a full
 * international number. Returns null when it cannot be a real number (India: ten digits starting 6 to 9).
 */
export function toE164(input: string, countryCode: string = DEFAULT_COUNTRY_CODE): string | null {
  const raw = (input ?? "").replace(/[\s().-]/g, "");
  if (!raw) return null;
  let full: string;
  if (raw.startsWith("+")) full = raw;
  else if (raw.startsWith("00")) full = "+" + raw.slice(2);
  else {
    let national = raw.replace(/^0+/, "");
    const cc = countryCode.replace(/\D/g, "");
    if (cc === "91" && national.length === 12 && national.startsWith("91")) national = national.slice(2);
    full = countryCode + national;
  }
  if (!/^\+[0-9]+$/.test(full) || !E164.test(full)) return null;
  if (full.startsWith("+91") && !/^\+91[6-9][0-9]{9}$/.test(full)) return null;
  return full;
}

export interface PersonForm { name: string; phone: string; relation: string; }
export interface PersonCheck { ok: boolean; phone: string | null; name: string; }
export function checkPersonForm(f: PersonForm): PersonCheck {
  const name = (f.name ?? "").trim().replace(/\s+/g, " ");
  const phone = toE164(f.phone);
  const ok = name.length >= 2 && phone !== null && (RELATIONS as readonly string[]).includes(f.relation);
  return { ok, phone, name };
}
/** The hint under the phone field once the person has typed enough to judge. Empty while it is still being typed. */
export function phoneHint(input: string): string {
  const digits = (input ?? "").replace(/\D/g, "");
  if (digits.length < 10) return "";
  return toE164(input) ? "" : "That doesn't look like a phone number.";
}

export function firstName(name?: string | null): string {
  const n = (name ?? "").trim();
  return n ? n.split(/\s+/)[0] : "";
}
/** "Priya" or, when we have no name, a neutral phrase that still reads well after "Read these four words to". */
export function personOrFallback(name?: string | null): string {
  return firstName(name) || "the person who invited you";
}

// ---------------------------------------------------------------- invite code
const CODE_CHARS = /[^0-9A-Za-z]/g;
/** Shows what is typed as groups of four, upper case, at most 26 characters (the code length). */
export function groupInviteInput(text: string): string {
  const clean = (text ?? "").replace(CODE_CHARS, "").toUpperCase().slice(0, 26);
  return (clean.match(/.{1,4}/g) ?? []).join("-");
}
export const INVITE_CODE_LENGTH = 26;
export function inviteInputReady(text: string): boolean {
  return (text ?? "").replace(CODE_CHARS, "").length === INVITE_CODE_LENGTH;
}
/** Groups of an already formatted code for display: "ABCD-EFGH-..." -> ["ABCD","EFGH",...]. */
export function codeGroups(code: string): string[] { return (code ?? "").split("-").filter(Boolean); }

/** The text sent through the share sheet. The code is the only secret in it and it works once. */
export function inviteShareMessage(code: string, ownerFirst?: string | null): string {
  const who = firstName(ownerFirst) || "Someone you know";
  return `${who} invited you to Lyfos. Install the app, tap "I was invited", and enter this code: ${code}. It works once.`;
}

// ---------------------------------------------------------------- sharing
export type ShareDecision = "share" | "confirm" | "wait";
/** accepted: ask first (not verified). verified: go. Anything else cannot receive a box. */
export function shareDecision(status: NomineeStatus): ShareDecision {
  if (status === "verified") return "share";
  if (status === "accepted") return "confirm";
  return "wait";
}

export interface ShareConfirm { title: string; message: string; confirmLabel: string; }
/**
 * The Alert shown before a share. Unverified people always ask. The first share to a verified person asks once
 * ("you can't take it back"); later shares to the same person go straight through. Null = no Alert.
 */
export function shareConfirm(status: NomineeStatus, who: string, alreadyShared: number): ShareConfirm | null {
  if (status === "accepted") {
    return { title: "Not verified yet", message: `You haven't checked the four words with ${who}. Once you share a document, you can't take it back.`, confirmLabel: "Share anyway" };
  }
  if (status === "verified" && alreadyShared === 0) {
    return { title: `Share with ${who}?`, message: "Once you share a document, you can't take it back.", confirmLabel: "Share" };
  }
  return null;
}

/** Document ids that already have a box for this person's CURRENT keys. Boxes can't be taken back. */
export function sharedDocIds(boxes: BoxRow[], nomineeId: string, keyVersion: number): Set<string> {
  const out = new Set<string>();
  for (const b of boxes) if (b.nominee_id === nomineeId && b.key_version === keyVersion) out.add(b.doc_id);
  return out;
}

// ---------------------------------------------------------------- yearly check
export type CheckTone = "neutral" | "amber" | "green";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function monthYear(iso: string | null | undefined): string {
  const t = iso ? new Date(iso) : null;
  if (!t || Number.isNaN(t.getTime())) return "";
  return `${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}`;
}
/** answered: a valid reply this year. A lapsed or never-checked person, or new keys, may not be able to open things. */
export function yearlyCheckLine(cs: CheckStatus | null, status: NomineeStatus): { text: string; tone: CheckTone } {
  if (status === "key_changed") return { text: "May not be able to open these", tone: "amber" };
  if (!cs) return { text: "Not answered yet", tone: "neutral" };
  if (cs.answered) return { text: `Answered ${monthYear(cs.lastAnsweredAt)}`.trim(), tone: "green" };
  if (cs.lastAnsweredAt) return { text: "May not be able to open these", tone: "amber" };
  return { text: "Not answered yet", tone: "neutral" };
}
/** A new check can go out when none is waiting and the person can receive one. */
export function canSendCheck(cs: CheckStatus | null, status: NomineeStatus): boolean {
  return (status === "accepted" || status === "verified") && !!cs && cs.pending === 0;
}

// ---------------------------------------------------------------- errors, in calm words
const name = (e: unknown): string => (e && typeof e === "object" && "name" in e ? String((e as { name: unknown }).name) : "");
export function isLockedError(e: unknown): boolean {
  const n = name(e);
  return n === "VaultLockedError" || n === "NomineeVaultLockedError";
}
export const LOCKED_COPY = "Unlock Lyfos to continue.";
export const GENERIC_COPY = "Something went wrong. Try again.";
export const OFFLINE_COPY = "Couldn't reach Lyfos. Check your connection and try again.";

/** For invite, verify, remove and load failures. */
export function peopleErrorCopy(e: unknown): string {
  switch (name(e)) {
    case "VaultLockedError":
    case "NomineeVaultLockedError": return LOCKED_COPY;
    case "NomineeInputError": return "Check the name and phone number and try again.";
    case "NomineeBackendError": return (e as { code?: string }).code === "23505" ? "That invite already exists. Try again." : OFFLINE_COPY;
    default: return GENERIC_COPY;
  }
}
/** For sharing one document. */
export function shareErrorCopy(e: unknown, who: string): string {
  switch (name(e)) {
    case "NomineeNotReadyError": return `${who} needs a new check before you can share. Check the four words first.`;
    case "DocNotFoundError": return "Couldn't find that document. Pull to refresh and try again.";
    case "VaultLockedError":
    case "NomineeVaultLockedError": return LOCKED_COPY;
    case "NomineeBackendError": return OFFLINE_COPY;
    default: return "Couldn't share that. Try again.";
  }
}
export const INVITE_REJECTED_COPY = "That code didn't work. Check it and try again.";
export function acceptErrorCopy(e: unknown): string {
  switch (name(e)) {
    case "InviteError": return INVITE_REJECTED_COPY;
    case "OwnerKeyChangedError": return "Something doesn't look right with this invite. Ask them to send a new one.";
    default: return INVITE_REJECTED_COPY;
  }
}

// ---------------------------------------------------------------- layout budgets (pure, so a test can pin them)
/** The four safety words are always drawn at this size. adjustsFontSizeToFit is only a safety net (min scale 0.8). */
export const WORD_FONT_SIZE = 28;
export const WORD_MIN_SCALE = 0.8;
/** Horizontal space the word card takes besides the word itself: card padding both sides + number gutter. */
export const WORD_CARD_PAD_X = 22;
export const WORD_NUM_WIDTH = 28;
/** Widest a semibold system-font letter gets, as a share of the font size (a conservative "w"/"m"). */
export const WORD_MAX_EM_PER_CHAR = 0.85;
/** Width left for the word at a given screen width and gutter. */
export function wordWidthBudget(screenWidth: number, gutter: number): number {
  return screenWidth - 2 * gutter - 2 * WORD_CARD_PAD_X - WORD_NUM_WIDTH;
}
/** Widest the word can get in points, for a word of `chars` letters. */
export function wordWidthNeeded(chars: number): number { return chars * WORD_FONT_SIZE * WORD_MAX_EM_PER_CHAR; }

/** The inviter as shown on the trusted person's side: their first name, or a neutral phrase (sentence case for a title). */
export function inviterTitle(name?: string | null): string {
  const n = firstName(name);
  return n || "The person who invited you";
}

/** Splits invite-code groups into balanced rows of at most `maxPerRow` (7 groups, 3 -> 3,2,2). Never a lone orphan unless there is 1 group. */
export function balancedRows<T>(items: T[], maxPerRow = 3): T[][] {
  if (items.length === 0) return [];
  const rows = Math.ceil(items.length / maxPerRow);
  const base = Math.floor(items.length / rows), extra = items.length % rows;
  const out: T[][] = []; let at = 0;
  for (let r = 0; r < rows; r++) { const n = base + (r < extra ? 1 : 0); out.push(items.slice(at, at + n)); at += n; }
  return out;
}
