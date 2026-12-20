// Pure helpers for Home: which areas need you, in what order, and the one
// sentence under the ring. No React so they can be reasoned about on their own.

import type { Health } from "../../lib/areas";

const DAY = 86_400_000;
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight"];

export type NeedsItem = {
  area: Health["areas"][number];
  /** begin = vault is empty (nothing started anywhere); add = nothing saved here; review = records need a look */
  kind: "begin" | "add" | "review";
  sentence: string;
  actionLabel: "Add" | "Review";
};

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function recordsLabel(n: number) {
  return `${n} ${plural(n, "record", "records")}`;
}

/**
 * Areas that are not protected, exposed first (in area order), then review
 * by oldest record. `excludeAreaId` is the area the Next-step slip already
 * points at, so it is never said twice.
 */
export function buildNeeds(vault: any, health: Health, excludeAreaId?: string, now = Date.now()): NeedsItem[] {
  const items: any[] = Array.isArray(vault?.items) ? vault.items : [];
  const empty = health.itemCount === 0;
  const out: Array<NeedsItem & { oldest: number }> = [];
  for (const area of health.areas) {
    if (area.state === "protected") continue;
    if (!empty && area.id === excludeAreaId) continue;
    if (empty || area.state === "exposed") {
      out.push({ area, kind: empty ? "begin" : "add", sentence: empty ? "Not started." : "Nothing saved yet.", actionLabel: "Add", oldest: 0 });
      continue;
    }
    const records = items.filter((i) => area.types.includes(i.type));
    const stale = records.filter((i) => !i.updatedAt || (now - new Date(i.updatedAt).getTime()) / DAY > 90).length;
    const privateOnly = records.filter((i) => !i.emergencyEligible).length;
    const sentence = stale > 0
      ? `${recordsLabel(stale)} older than 90 days.`
      : `${privateOnly} ${plural(privateOnly, "record is", "records are")} kept out of emergency release.`;
    const oldest = Math.min(...records.map((i) => (i.updatedAt ? new Date(i.updatedAt).getTime() : 0)));
    out.push({ area, kind: "review", sentence, actionLabel: "Review", oldest });
  }
  const rank = (k: NeedsItem["kind"]) => (k === "review" ? 1 : 0);
  return out
    .map((o, idx) => ({ o, idx }))
    .sort((a, b) => rank(a.o.kind) - rank(b.o.kind) || (a.o.kind === "review" ? a.o.oldest - b.o.oldest : a.idx - b.idx))
    .map(({ o: { oldest, ...rest } }) => rest);
}

/** "Four areas protected, one to review, one missing." Zero counts are left out. */
export function ringSentence(health: Health): string {
  if (health.itemCount === 0) return "Eight areas to fill. Start with any one.";
  if (health.protectedCount === health.totalAreas) return "All eight areas are protected.";
  const parts: string[] = [];
  if (health.protectedCount) parts.push(`${WORDS[health.protectedCount]} ${plural(health.protectedCount, "area", "areas")} protected`);
  if (health.reviewCount) parts.push(`${WORDS[health.reviewCount]} to review`);
  if (health.exposedCount) parts.push(`${WORDS[health.exposedCount]} missing`);
  const s = parts.join(", ");
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;
}

export function protectedAreasLabel(n: number) {
  return `${n} ${plural(n, "area", "areas")} protected`;
}
