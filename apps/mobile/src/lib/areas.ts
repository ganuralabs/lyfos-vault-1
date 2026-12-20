// Life areas + vault health — mirror of apps/web (AREAS in main.jsx and
// lib/homeHealth.js). Keep the rules identical so the score a family
// sees on the phone matches the web to the percent.

import { AREA_ICONS, type IconName } from "../iconPaths";
import type { AreaState } from "../theme";
import { normalizeArea, type DocAreaId } from "./keys/docAreas";

export interface Area {
  id: string;
  label: string;
  icon: IconName;
  types: string[];
  promise: string;
  description: string;
  suggested: string[];
}

export const AREAS: Area[] = [
  { id: "identity", label: "Identity", icon: AREA_ICONS.identity, types: ["identity_document"],
    promise: "Aadhaar, PAN, passport",
    description: "The proof of who you are: Aadhaar, PAN, passport and other official identity documents.",
    suggested: ["Aadhaar", "PAN card", "Passport"] },
  { id: "property", label: "Property", icon: AREA_ICONS.property, types: ["important_document"],
    promise: "Deeds, papers, ownership",
    description: "The papers behind the places and assets you own: deeds, agreements, lockers.",
    suggested: ["Home papers", "Locker inventory", "Investment folio documents"] },
  { id: "money", label: "Money & Bank", icon: AREA_ICONS.money, types: ["bank_account", "card"],
    promise: "Accounts, cards, balances, obligations",
    description: "The accounts, cards, balances, and obligations your nominee must understand first.",
    suggested: ["Primary bank account", "Credit cards", "Loan or EMI account"] },
  { id: "insurance", label: "Insurance", icon: AREA_ICONS.insurance, types: ["insurance_policy"],
    promise: "Policies, claims, nominee evidence",
    description: "The claimable protection your family should be able to activate cleanly.",
    suggested: ["Term insurance", "Health policy", "Vehicle or property cover"] },
  { id: "medical", label: "Medical", icon: AREA_ICONS.medical, types: [],
    promise: "Records, prescriptions, reports",
    description: "Health records, prescriptions and reports your family may need in a hurry.",
    suggested: ["Medical history", "Prescriptions", "Vaccination records"] },
  { id: "vehicle", label: "Vehicle", icon: AREA_ICONS.vehicle, types: [],
    promise: "RC, licence, insurance papers",
    description: "Registration, licence and papers for the vehicles you own.",
    suggested: ["Registration certificate", "Driving licence", "Vehicle insurance"] },
  { id: "emergency", label: "Emergency", icon: AREA_ICONS.emergency, types: ["emergency_instruction"],
    promise: "What your family must do first",
    description: "The human sequence: who to call, what not to touch, and the first decisions to avoid.",
    suggested: ["First 72 hours", "People to call", "Do-not-sell instructions"] },
  { id: "other", label: "Other", icon: AREA_ICONS.other, types: ["password", "pin", "email_account"],
    promise: "Everything else that matters",
    description: "Anything that doesn't fit elsewhere.",
    suggested: ["Primary email", "Apple / Google account", "Phone and device PINs"] }
];

export const TYPE_META: Record<string, { label: string; idLabel: string; secretLabel: string; idPlaceholder: string; titlePlaceholder: string }> = {
  bank_account:          { label: "Bank account",   idLabel: "Account number & IFSC", secretLabel: "Net-banking login or PIN", idPlaceholder: "A/C 5010… · IFSC HDFC0001234", titlePlaceholder: "HDFC salary account" },
  card:                  { label: "Card",           idLabel: "Card name & last 4",      secretLabel: "PIN or card notes",          idPlaceholder: "Visa •••• 4821",                titlePlaceholder: "ICICI credit card" },
  password:              { label: "Password",       idLabel: "Username or email",       secretLabel: "Password",                   idPlaceholder: "you@example.com",               titlePlaceholder: "Apple ID" },
  pin:                   { label: "PIN or code",    idLabel: "What it opens",            secretLabel: "PIN or code",                idPlaceholder: "iPhone, locker, alarm…",        titlePlaceholder: "Phone passcode" },
  email_account:         { label: "Email account",  idLabel: "Email address",            secretLabel: "Password",                   idPlaceholder: "you@gmail.com",                 titlePlaceholder: "Primary Gmail" },
  identity_document:     { label: "ID document",    idLabel: "Document number",          secretLabel: "Sensitive detail (optional)", idPlaceholder: "M1234567",                     titlePlaceholder: "Passport" },
  insurance_policy:      { label: "Insurance",      idLabel: "Policy number",            secretLabel: "Login or claim code",        idPlaceholder: "Policy 0042-118…",              titlePlaceholder: "Term insurance · LIC" },
  important_document:    { label: "Document",       idLabel: "Reference or location",    secretLabel: "Access detail (optional)",   idPlaceholder: "Blue folder, top shelf",        titlePlaceholder: "Home sale deed" },
  emergency_instruction: { label: "Instruction",    idLabel: "Who this is for",          secretLabel: "Private detail (optional)",  idPlaceholder: "For Priya, first",              titlePlaceholder: "First 72 hours" }
};

export const TYPE_ICON: Record<string, IconName> = {
  bank_account: "bank", card: "card", password: "password", pin: "pin", email_account: "mail",
  identity_document: "identity", insurance_policy: "insurance", important_document: "documents", emergency_instruction: "emergency"
};

export function areaById(id?: string | null): Area | null {
  if (!id) return null;
  // Accept the older mobile ids too.
  const alias: Record<string, string> = { documents: "property", access: "other", instructions: "emergency" };
  return AREAS.find((a) => a.id === (alias[id] ?? id)) ?? null;
}

export function areaForType(type: string): Area {
  return AREAS.find((a) => a.types.includes(type)) ?? AREAS.find((a) => a.id === "property")!;
}

const DAY = 86_400_000;

function areaState(area: Area, items: any[], now = Date.now()): AreaState {
  const records = items.filter((i) => area.types.includes(i.type));
  if (records.length === 0) return "exposed";
  const stale = records.some((i) => !i.updatedAt || (now - new Date(i.updatedAt).getTime()) / DAY > 90);
  if (stale || records.some((i) => !i.emergencyEligible)) return "review";
  return "protected";
}

function hasNomineeEmail(settings: any = {}) {
  if (String(settings.nomineeEmail || "").trim()) return true;
  return /[^\s@]+@[^\s@]+\.[^\s@]+/.test(String(settings.mainNominee || ""));
}

export function deriveHealth(vault: any = {}) {
  const items: any[] = Array.isArray(vault.items) ? vault.items : [];
  const settings = vault.releaseSettings || {};
  const areas = AREAS.map((a) => ({
    ...a,
    state: areaState(a, items),
    count: items.filter((i) => a.types.includes(i.type)).length
  }));
  const protectedCount = areas.filter((a) => a.state === "protected").length;
  const reviewCount = areas.filter((a) => a.state === "review").length;
  const exposedCount = areas.filter((a) => a.state === "exposed").length;
  const holderCount = Array.isArray(settings.keyHolders) ? settings.keyHolders.filter((h: any) => String(h).trim()).length : 0;
  const nomineeReady = hasNomineeEmail(settings);
  const releaseReady = nomineeReady && holderCount >= 5;
  const weighted = protectedCount + reviewCount * 0.45 + (releaseReady ? 1 : 0);
  const completion = Math.round((weighted / (areas.length + 1)) * 100);
  return { areas, protectedCount, reviewCount, exposedCount, totalAreas: areas.length, holderCount, nomineeReady, releaseReady, completion, itemCount: items.length };
}

export type Health = ReturnType<typeof deriveHealth>;

export function primaryAction(vault: any, health: Health): { id: string; label: string; detail: string; areaId?: string } {
  const items = Array.isArray(vault?.items) ? vault.items : [];
  if (items.length === 0) return { id: "capture", label: "Add your first record", detail: "Start with the account your family would need first." };
  if (!health.nomineeReady) return { id: "nominee", label: "Name your nominee", detail: "The one person who receives the vault if it is ever released." };
  if (health.holderCount < 5) return { id: "release", label: "Complete your circle", detail: `${health.holderCount} of 5 key holders. Three together can open the vault.` };
  const gap = health.areas.find((a) => a.state === "exposed") ?? health.areas.find((a) => a.state === "review");
  if (gap) return { id: "area", areaId: gap.id, label: `Review ${gap.label.toLowerCase()}`, detail: gap.state === "exposed" ? `Nothing saved for ${gap.label.toLowerCase()} yet.` : "Some records are older than 90 days." };
  return { id: "healthy", label: "Everything is in order", detail: "Your family has what it needs. Check back next month." };
}

export function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function relativeTime(iso?: string) {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const d = Math.floor(diff / DAY);
  if (d <= 0) return "Today";
  if (d === 1) return "Yesterday";
  if (d < 30) return `${d} days ago`;
  const m = Math.floor(d / 30);
  if (m < 12) return `${m} month${m > 1 ? "s" : ""} ago`;
  return `${Math.floor(m / 12)} yr ago`;
}

/** Areas a v2 document can be filed under: exactly AREAS. `kind` is the legacy type stored with it. */
const AREA_KIND: Record<string, string> = {
  identity: "identity_document", property: "important_document", money: "bank_account", insurance: "insurance_policy",
  medical: "important_document", vehicle: "important_document", emergency: "emergency_instruction", other: "important_document"
};
export const DOC_AREA_CHOICES: { id: string; label: string; kind: string }[] =
  AREAS.map((a) => ({ id: a.id, label: a.label, kind: AREA_KIND[a.id] ?? "important_document" }));
export function docAreaLabel(id: string): string { return DOC_AREA_CHOICES.find((a) => a.id === id)?.label ?? "Other"; }

// ── Home and area helpers (pure) ──────────────────────────────────────

/** The area a list item belongs to. v2 documents carry `area`; older vault records are placed by their type. */
export function itemAreaId(item: { area?: unknown; type?: string }): DocAreaId {
  if (typeof item.area === "string") return normalizeArea(item.area);
  return normalizeArea(areaForType(String(item.type ?? "")).id);
}

/** Document count per area id, every area present, in AREAS order. */
export function areaCounts(items: readonly { area?: unknown; type?: string }[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(AREAS.map((a) => [a.id, 0]));
  for (const i of items) out[itemAreaId(i)] += 1;
  return out;
}

/** Ids of the areas that hold at least one document, in AREAS order (the lit arcs of the ring). */
export function litAreaIds(counts: Record<string, number>): string[] {
  return AREAS.filter((a) => (counts[a.id] ?? 0) > 0).map((a) => a.id);
}

/** Newest first by `updatedAt`, at most `n`. Items without a date sort last. Does not mutate. */
export function recentItems<T extends { updatedAt?: string }>(items: readonly T[], n = 3): T[] {
  const t = (i: T) => { const v = i.updatedAt ? new Date(i.updatedAt).getTime() : NaN; return Number.isFinite(v) ? v : -Infinity; };
  return [...items].sort((a, b) => t(b) - t(a)).slice(0, n);
}

/** Tile caption: "Add the first" when empty, else "1 document" / "3 documents". */
export function tileCaption(n: number): string {
  return n <= 0 ? "Add the first" : n === 1 ? "1 document" : `${n} documents`;
}

/** Home subtitle under "Your vault". */
export function vaultSubtitle(docCount: number, litCount: number): string {
  if (docCount <= 0) return "Nothing sealed yet";
  return `${docCount} ${docCount === 1 ? "document" : "documents"} sealed in ${litCount} of ${AREAS.length} areas`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "14 Dec 2026". Empty string for a missing or invalid date. */
export function shortDate(iso?: string): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
