// The fixed list of life areas a document can be filed under. The area lives only inside the encrypted
// envelope header and sealed meta, never in a server column. Ids match AREAS in ../areas.ts.
export const DOC_AREA_IDS = ["identity", "money", "access", "insurance", "property", "instructions", "other"] as const;
export type DocAreaId = (typeof DOC_AREA_IDS)[number];
export const DEFAULT_DOC_AREA: DocAreaId = "other";

/** Anything missing or unknown (old documents, tampered meta) reads as "other". */
export function normalizeArea(a: unknown): DocAreaId {
  return typeof a === "string" && (DOC_AREA_IDS as readonly string[]).includes(a) ? (a as DocAreaId) : DEFAULT_DOC_AREA;
}

/** Case-insensitive title search over decrypted list items. Empty query returns everything. */
export function searchByTitle<T extends { title: string }>(items: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  return q ? items.filter((i) => i.title.toLowerCase().includes(q)) : items;
}

/** Groups items by area; every area key is present, in DOC_AREA_IDS order. */
export function groupByArea<T extends { area: string }>(items: T[]): Record<DocAreaId, T[]> {
  const out = Object.fromEntries(DOC_AREA_IDS.map((id) => [id, [] as T[]])) as Record<DocAreaId, T[]>;
  for (const i of items) out[normalizeArea(i.area)].push(i);
  return out;
}
