// Fixtures for `?preview=<state>` on the people screens, so every state can be looked at without a server.
// Screens read these only when the route carries a preview param. Nothing here is real data, keys or codes.
import type { CheckStatus, NomineeRow, NomineeStatus } from "./nomineeStore";
import type { DocSummary } from "./docStore";

export type PreviewParam = string | string[] | undefined;
export function previewOf(p: PreviewParam): string | null {
  const v = Array.isArray(p) ? p[0] : p;
  return v ? String(v) : null;
}

const person = (id: string, name: string, relation: string, status: NomineeStatus, at: string): NomineeRow => ({
  id, owner_id: "preview-owner", name, phone_e164: "+919876543210", relation, status, owner_identity_pub: null,
  nominee_user_id: status === "invited" ? null : `preview-${id}`,
  nominee_box_pub: status === "invited" ? null : "preview", nominee_sign_pub: status === "invited" ? null : "preview",
  key_version: status === "key_changed" ? 2 : 1, released_at: null, created_at: at,
});

export const PREVIEW_PEOPLE: NomineeRow[] = [
  person("p-priya", "Priya Shah", "Spouse", "verified", "2026-11-02T10:00:00Z"),
  person("p-ravi", "Ravi Shah", "Sibling", "accepted", "2026-11-20T10:00:00Z"),
  person("p-meera", "Meera Iyer", "Friend", "invited", "2026-12-01T10:00:00Z"),
  person("p-arun", "Arun Menon", "Parent", "key_changed", "2026-10-10T10:00:00Z"),
];
export function previewList(state: string): NomineeRow[] { return state === "empty" ? [] : PREVIEW_PEOPLE; }

export const PREVIEW_DOCS: DocSummary[] = [
  { docId: "d-passport", latestVersion: 1, title: "Passport", mime: "application/pdf", kind: "pdf", area: "identity" as any, size: 1, createdAt: "2026-12-05T00:00:00Z" },
  { docId: "d-policy", latestVersion: 2, title: "Term life policy", mime: "application/pdf", kind: "pdf", area: "insurance" as any, size: 1, createdAt: "2026-12-04T00:00:00Z" },
  { docId: "d-deed", latestVersion: 1, title: "Flat sale deed", mime: "application/pdf", kind: "pdf", area: "property" as any, size: 1, createdAt: "2026-12-03T00:00:00Z" },
  { docId: "d-fd", latestVersion: 1, title: "Fixed deposit receipt", mime: "image/jpeg", kind: "image", area: "money" as any, size: 1, createdAt: "2026-12-02T00:00:00Z" },
];

export const PREVIEW_WORDS = ["orbit", "lantern", "meadow", "copper"];
export const PREVIEW_CODE = "7K2M-9QXV-4HTB-R8DN-Z3WE-5F6G-AC";

export interface PreviewDetail {
  nominee: NomineeRow;
  words: string[] | null;
  docs: DocSummary[];
  shared: string[];
  check: CheckStatus | null;
  stopped: boolean;
}
/** detail states: invited | accepted | verified | mismatch | keychanged. `id` picks the matching fixture person (default: Priya). */
export function previewDetail(state: string, id?: string): PreviewDetail {
  const base = PREVIEW_PEOPLE.find((p) => p.id === id) ?? PREVIEW_PEOPLE[0];
  const mk = (status: NomineeStatus) => person(base.id, base.name, base.relation, status, base.created_at);
  switch (state) {
    case "invited": return { nominee: mk("invited"), words: null, docs: PREVIEW_DOCS, shared: [], check: null, stopped: false };
    case "verified": return { nominee: mk("verified"), words: null, docs: PREVIEW_DOCS, shared: ["d-passport"], check: { answered: true, lastAnsweredAt: "2027-03-15T10:00:00Z", pending: 0 }, stopped: false };
    case "mismatch": return { nominee: mk("accepted"), words: PREVIEW_WORDS, docs: PREVIEW_DOCS, shared: [], check: null, stopped: true };
    case "keychanged": return { nominee: mk("key_changed"), words: ["harbor", "ember", "willow", "tidal"], docs: PREVIEW_DOCS, shared: [], check: { answered: false, lastAnsweredAt: "2025-01-01T00:00:00Z", pending: 0 }, stopped: false };
    default: return { nominee: mk("accepted"), words: PREVIEW_WORDS, docs: PREVIEW_DOCS, shared: [], check: { answered: false, lastAnsweredAt: null, pending: 1 }, stopped: false };
  }
}

/** accept states: form | done */
export const PREVIEW_OWNERS: NomineeRow[] = [
  { ...person("w-1", "", "", "verified", "2026-11-02T10:00:00Z"), owner_id: "owner-aaaa", nominee_user_id: "me" },
  { ...person("w-2", "", "", "accepted", "2026-12-01T10:00:00Z"), owner_id: "owner-bbbb", nominee_user_id: "me" },
];
