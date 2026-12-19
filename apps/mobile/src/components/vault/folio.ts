// Pure helpers for the Vault "folio" rows. No React Native imports so they
// run under plain node (see folio.test.ts).

const DAY = 86_400_000;

/** "Today", "Yesterday", "5 d", "3 mo", "2 y". Empty string when there is no date. */
export function ageLabel(iso?: string, now = Date.now()): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const d = Math.floor((now - t) / DAY);
  if (d <= 0) return "Today";
  if (d === 1) return "Yesterday";
  if (d < 30) return `${d} d`;
  if (d < 365) return `${Math.floor(d / 30)} mo`;
  return `${Math.floor(d / 365)} y`;
}

/** Older than 90 days (or undated) means the record is due a review. */
export function isStale(iso?: string, now = Date.now()): boolean {
  if (!iso) return true;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return true;
  return (now - t) / DAY > 90;
}

const MASKED_TYPES = new Set(["bank_account", "card", "identity_document", "insurance_policy"]);

/** The last four digits of a numeric-like identifier, or null. Never returns more than four characters. */
export function lastFour(type: string, identifier?: string): string | null {
  if (!MASKED_TYPES.has(type)) return null;
  const v = String(identifier ?? "");
  if (!v || v.includes("@")) return null;
  const m = v.match(/(\d{4})\D*$/);
  return m ? m[1] : null;
}

export function recordCount(n: number): string {
  return `${n} ${n === 1 ? "record" : "records"}`;
}

/** The sentence under the Vault title. */
export function vaultSubtitle(count: number, limit: number | null): string {
  if (limit !== null && count >= limit - 3) return `${count} of ${limit} records on Free.`;
  if (count === 0) return "Nothing kept yet.";
  return `${recordCount(count)}, kept for your family.`;
}
