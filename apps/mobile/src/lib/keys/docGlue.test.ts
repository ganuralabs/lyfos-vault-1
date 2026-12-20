import { test } from "node:test";
import assert from "node:assert/strict";
import { saveFromUri, saveBytes, renameFromUi, listV2Items, openV2Document, LOCKED_MESSAGE, UPLOAD_MESSAGE, SAVE_FAILED_MESSAGE, type GlueStore } from "./docGlue";
import { VaultLockedError, DocUploadError } from "./docStore";

const bytes = new Uint8Array([1, 2, 3]);
const mk = (o: Partial<GlueStore> = {}): GlueStore => ({
  saveDocument: async () => ({ docId: "d1", version: 1, queued: false }),
  listDocuments: async () => [],
  renameDocument: async () => ({ docId: "d1", version: 2, queued: false }),
  loadDocument: async () => ({ title: "T", fileName: "a.PDF", mime: "application/pdf", kind: "k", area: "other", createdAt: "2026-01-01T00:00:00.000Z", bytes, version: 1 }),
  ...o,
});
const p = { uri: "file:///x", title: "T", fileName: "a.jpg", mime: "image/jpeg", kind: "k" };

test("save passes bytes and metadata; queued counts as saved", async () => {
  let got: any;
  const r = await saveFromUri(mk({ saveDocument: async (i) => { got = i; return { docId: "d1", version: 1, queued: true }; } }), async () => bytes, p);
  assert.deepEqual(r, { ok: true, locked: false, queued: true, docId: "d1", message: "" });
  assert.equal(got.title, "T"); assert.equal(got.mime, "image/jpeg"); assert.equal(got.bytes, bytes);
});
test("locked and upload errors map to the plain messages", async () => {
  const l = await saveFromUri(mk({ saveDocument: async () => { throw new VaultLockedError(); } }), async () => bytes, p);
  assert.deepEqual(l, { ok: false, locked: true, queued: false, docId: "", message: LOCKED_MESSAGE });
  const u = await saveBytes(mk({ saveDocument: async () => { throw new DocUploadError(); } }), { ...p, bytes });
  assert.deepEqual(u, { ok: false, locked: false, queued: false, docId: "", message: UPLOAD_MESSAGE });
  const o = await saveFromUri(mk(), async () => { throw new Error("read"); }, p);
  assert.deepEqual(o, { ok: false, locked: false, queued: false, docId: "", message: SAVE_FAILED_MESSAGE });
});
test("list maps summaries to home items", async () => {
  const items = await listV2Items(mk({ listDocuments: async () => [{ docId: "d1", latestVersion: 2, title: "Passport", mime: "image/png", kind: "identity_document", area: "identity", size: 3, createdAt: "2026-01-02T00:00:00.000Z" }] }));
  assert.deepEqual(items, [{ id: "d1", type: "identity_document", area: "identity", title: "Passport", updatedAt: "2026-01-02T00:00:00.000Z", mime: "image/png", attachments: [] }]);
});
test("open writes a cache file without the title in its name and close deletes it once", async () => {
  const written: string[] = []; const removed: string[] = [];
  const files = { write: (n: string, _b: Uint8Array) => { written.push(n); return `file:///cache/${n}`; }, remove: (u: string) => { removed.push(u); } };
  const o = await openV2Document(mk(), files, "d1");
  assert.equal(written[0], "lyfos-view-d1.pdf"); assert.equal(o.isImage, false);
  o.close(); o.close();
  assert.deepEqual(removed, ["file:///cache/lyfos-view-d1.pdf"]);
});
import { guessMime } from "./docGlue";
test("guessMime prefers picker mime, then extension, then fallback", () => {
  assert.equal(guessMime("a.png", "image/x"), "image/x");
  assert.equal(guessMime("Scan.PDF"), "application/pdf");
  assert.equal(guessMime("Photo", null, true), "image/jpeg");
  assert.equal(guessMime("blob"), "application/octet-stream");
});
test("rename maps results and errors to the plain messages", async () => {
  let got: any;
  const ok = await renameFromUi(mk({ renameDocument: async (i) => { got = i; return { docId: "d1", version: 2, queued: true }; } }), { docId: "d1", title: "New", area: "money" });
  assert.deepEqual(ok, { ok: true, locked: false, queued: true, docId: "d1", message: "" });
  assert.deepEqual(got, { docId: "d1", title: "New", area: "money" });
  const l = await renameFromUi(mk({ renameDocument: async () => { throw new VaultLockedError(); } }), { docId: "d1", title: "x" });
  assert.equal(l.locked, true); assert.equal(l.message, LOCKED_MESSAGE);
  const u = await renameFromUi(mk({ renameDocument: async () => { throw new DocUploadError(); } }), { docId: "d1", title: "x" });
  assert.equal(u.message, UPLOAD_MESSAGE);
  const o = await renameFromUi(mk({ renameDocument: async () => { throw new Error("x"); } }), { docId: "d1", title: "x" });
  assert.equal(o.message, SAVE_FAILED_MESSAGE);
  const e = await renameFromUi(mk(), { docId: "d1", title: "  " });
  assert.equal(e.ok, false);
});
