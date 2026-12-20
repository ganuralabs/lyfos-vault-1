import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { configureDocStore, saveDocument, listDocuments, loadDocument, flushPendingDocRows, packEnvelope, unpackEnvelope, VaultLockedError, DocUploadError, DocVersionError, KEY_PREFIX, type DocBackend, type DocRow } from "./docStore";
import { generateVaultKey } from "./vaultKeys";
import { normalizeArea, groupByArea, searchByTitle } from "./docAreas";
import { AREAS } from "../areas";
import { randomBytes, toBase64, fromBase64, utf8 } from "./bytes";

function fake(opts: { failUpload?: boolean; failInsert?: number } = {}) {
  const rows: DocRow[] = [];
  const objects = new Map<string, Uint8Array>();
  const seen: string[] = []; // everything the "server" ever received, as text
  let failInsert = opts.failInsert ?? 0;
  let failUpload = !!opts.failUpload;
  let n = 0;
  const backend: DocBackend = {
    userId: async () => "user-1",
    uploadObject: async (p, b) => { if (failUpload) throw new Error("net"); objects.set(p, b.slice()); seen.push(p, Buffer.from(b).toString("latin1")); },
    downloadObject: async (p) => { const o = objects.get(p); if (!o) throw new Error("404"); return o.slice(); },
    insertRow: async (r) => {
      if (failInsert > 0) { failInsert--; throw new Error("net"); }
      if (rows.some((x) => x.doc_id === r.doc_id && x.version === r.version)) throw Object.assign(new Error("dup"), { code: "23505" });
      rows.push({ ...r, created_at: new Date(1_700_000_000_000 + n++ * 1000).toISOString() }); seen.push(JSON.stringify(r));
    },
    fetchRows: async (id) => rows.filter((r) => !id || r.doc_id === id).map((r) => ({ ...r })),
  };
  return { backend, rows, objects, seen, setUploadOk: () => { failUpload = false; } };
}
function mem() {
  const m = new Map<string, string>();
  return { m, storage: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
}
let vk = generateVaultKey();
function setup(f = fake(), key: Uint8Array | null | (() => Uint8Array | null) = () => vk.slice()) {
  const s = mem();
  configureDocStore({ backend: f.backend, storage: s.storage, getVaultKey: async () => (typeof key === "function" ? key() : key) });
  return { f, s };
}
const doc = (bytes: Uint8Array, extra = {}) => ({ title: "Passport SECRETTITLE", fileName: "scan-SECRETFILE.pdf", mime: "application/pdf", kind: "id", bytes, ...extra });
beforeEach(() => { configureDocStore(null); vk = generateVaultKey(); });

test("envelope framing round trips and rejects bad headers", () => {
  const h = { title: "t", fileName: "f", mime: "m", kind: "k", createdAt: "c" };
  const body = randomBytes(100);
  const out = unpackEnvelope(packEnvelope(h, body));
  assert.deepEqual(out.header, h); assert.deepEqual(out.bytes, body);
  assert.throws(() => unpackEnvelope(new Uint8Array([0, 0, 0, 200, 1, 2])));
  assert.throws(() => unpackEnvelope(new Uint8Array([1, 2])));
  assert.throws(() => unpackEnvelope(new Uint8Array([0, 0, 0, 2, 123, 125])));
});

test("round trip returns identical bytes and metadata", async () => {
  setup();
  const bytes = randomBytes(1000);
  const r = await saveDocument(doc(bytes));
  assert.equal(r.version, 1); assert.equal(r.queued, false);
  const got = await loadDocument(r.docId);
  assert.deepEqual(got.bytes, bytes);
  assert.equal(got.title, "Passport SECRETTITLE"); assert.equal(got.fileName, "scan-SECRETFILE.pdf");
  assert.equal(got.mime, "application/pdf"); assert.equal(got.kind, "id");
});

test("server never sees title, file name, mime or kind; listing works from meta only", async () => {
  const { f } = setup();
  const r = await saveDocument(doc(utf8("hello PLAINBODY world")));
  const hay = f.seen.join("\n");
  for (const s of ["SECRETTITLE", "SECRETFILE", "PLAINBODY", "application/pdf"]) assert.ok(!hay.includes(s), s);
  assert.equal(f.rows[0].object_path, `user-1/${r.docId}/1`);
  let downloads = 0; const orig = f.backend.downloadObject; f.backend.downloadObject = async (p) => { downloads++; return orig(p); };
  const list = await listDocuments();
  assert.equal(downloads, 0);
  assert.equal(list.length, 1);
  assert.deepEqual({ ...list[0], createdAt: "" }, { docId: r.docId, latestVersion: 1, title: "Passport SECRETTITLE", mime: "application/pdf", kind: "id", area: "other", size: 21, createdAt: "" });
});

test("new version increments; list shows latest; old version still loads", async () => {
  setup();
  const a = await saveDocument(doc(utf8("v1")));
  const b = await saveDocument(doc(utf8("v2"), { title: "Renewed" }, ), );
  assert.notEqual(a.docId, b.docId);
  const v2 = await saveDocument({ ...doc(utf8("second")), docId: a.docId, title: "Passport 2" });
  assert.equal(v2.version, 2);
  const list = await listDocuments();
  assert.equal(list.find((x) => x.docId === a.docId)!.latestVersion, 2);
  assert.equal(list.find((x) => x.docId === a.docId)!.title, "Passport 2");
  assert.deepEqual((await loadDocument(a.docId, 1)).bytes, utf8("v1"));
  assert.deepEqual((await loadDocument(a.docId)).bytes, utf8("second"));
});

test("rollback, gaps and unknown docs are refused", async () => {
  const { f } = setup();
  const a = await saveDocument(doc(utf8("v1")));
  await saveDocument({ ...doc(utf8("v2")), docId: a.docId });
  await assert.rejects(saveDocument({ ...doc(utf8("again")), docId: a.docId, version: 1 }), DocVersionError);
  await assert.rejects(saveDocument({ ...doc(utf8("skip")), docId: a.docId, version: 4 }), DocVersionError);
  await assert.rejects(saveDocument({ ...doc(utf8("x")), docId: "11111111-1111-4111-8111-111111111111" }), DocVersionError);
  f.rows.splice(0, 1); // server loses version 1: gap
  await assert.rejects(saveDocument({ ...doc(utf8("gap")), docId: a.docId }), /gap/);
});

test("tampering with ciphertext, wrapped key or meta throws", async () => {
  const { f } = setup();
  const r = await saveDocument(doc(utf8("secret")));
  const flip = (b64: string) => { const b = fromBase64(b64); b[b.length - 1] ^= 1; return toBase64(b); };
  const path = f.rows[0].object_path;
  const ct = f.objects.get(path)!; const good = ct.slice(); ct[ct.length - 1] ^= 1;
  await assert.rejects(loadDocument(r.docId));
  f.objects.set(path, good); await loadDocument(r.docId);
  const orig = { ...f.rows[0] };
  f.rows[0].wrapped_key = flip(orig.wrapped_key);
  await assert.rejects(loadDocument(r.docId)); await assert.rejects(listDocuments());
  f.rows[0].wrapped_key = orig.wrapped_key; f.rows[0].meta_blob = flip(orig.meta_blob);
  await assert.rejects(listDocuments());
  f.rows[0].meta_blob = orig.meta_blob; await listDocuments();
});

test("swapped docId or version in AAD fails", async () => {
  const { f } = setup();
  const a = await saveDocument(doc(utf8("A")));
  const b = await saveDocument(doc(utf8("B")));
  // server swaps whole documents between ids
  const ra = f.rows.find((r) => r.doc_id === a.docId)!, rb = f.rows.find((r) => r.doc_id === b.docId)!;
  [ra.wrapped_key, rb.wrapped_key] = [rb.wrapped_key, ra.wrapped_key];
  await assert.rejects(loadDocument(a.docId));
  [ra.wrapped_key, rb.wrapped_key] = [rb.wrapped_key, ra.wrapped_key];
  // object for v1 served as v2
  await saveDocument({ ...doc(utf8("A2")), docId: a.docId });
  const r2 = f.rows.find((r) => r.doc_id === a.docId && r.version === 2)!;
  f.objects.set(r2.object_path, f.objects.get(ra.object_path)!.slice());
  await assert.rejects(loadDocument(a.docId, 2));
  // meta from another doc
  rb.meta_blob = ra.meta_blob;
  await assert.rejects(listDocuments());
});

test("wrong vault key cannot open; locked vault throws a typed error", async () => {
  const { f } = setup();
  const r = await saveDocument(doc(utf8("x")));
  setup(f, generateVaultKey());
  await assert.rejects(loadDocument(r.docId)); await assert.rejects(listDocuments());
  setup(f, null);
  await assert.rejects(loadDocument(r.docId), VaultLockedError);
  await assert.rejects(saveDocument(doc(utf8("y"))), VaultLockedError);
  await assert.rejects(listDocuments(), VaultLockedError);
});

test("5 MB file round trip", async () => {
  setup();
  const big = new Uint8Array(5 * 1024 * 1024);
  for (let i = 0; i < big.length; i += 65536) big.set(randomBytes(Math.min(65536, big.length - i)), i);
  const r = await saveDocument(doc(big));
  const got = await loadDocument(r.docId);
  assert.equal(got.bytes.length, big.length);
  assert.ok(Buffer.from(got.bytes).equals(Buffer.from(big)));
});

test("upload failure fails the save and writes no row", async () => {
  const { f, s } = setup(fake({ failUpload: true }));
  await assert.rejects(saveDocument(doc(utf8("x"))), DocUploadError);
  assert.equal(f.rows.length, 0); assert.equal(s.m.size, 0);
});

test("insert retried once; if both fail the row is queued and flushed later", async () => {
  const f1 = fake({ failInsert: 1 }); setup(f1);
  assert.equal((await saveDocument(doc(utf8("a")))).queued, false); // retry succeeded
  const { f, s } = setup(fake({ failInsert: 2 }));
  const r = await saveDocument(doc(utf8("b")));
  assert.equal(r.queued, true); assert.equal(f.rows.length, 0);
  const pending = s.m.get(`${KEY_PREFIX}pendingDocRows`)!;
  assert.ok(pending && !pending.includes("SECRETTITLE"));
  // the queued version is respected by the next save of the same doc
  await assert.rejects(saveDocument({ ...doc(utf8("c")), docId: r.docId, version: 1 }), DocVersionError);
  assert.equal(await flushPendingDocRows(), true);
  assert.equal(f.rows.length, 1); assert.equal(s.m.has(`${KEY_PREFIX}pendingDocRows`), false);
  assert.deepEqual((await loadDocument(r.docId)).bytes, utf8("b"));
  assert.equal(await flushPendingDocRows(), true); // idempotent
});

test("flush keeps rows that still fail", async () => {
  const { f, s } = setup(fake({ failInsert: 3 }));
  await saveDocument(doc(utf8("b")));
  assert.equal(await flushPendingDocRows(), false);
  assert.ok(s.m.has(`${KEY_PREFIX}pendingDocRows`));
  assert.equal(await flushPendingDocRows(), true);
  assert.equal(f.rows.length, 1);
});

test("area round trips through save, list and load", async () => {
  setup();
  const r = await saveDocument(doc(utf8("a"), { area: "insurance" }));
  assert.equal((await listDocuments())[0].area, "insurance");
  assert.equal((await loadDocument(r.docId)).area, "insurance");
});

test("document saved without an area, or with an unknown one, reads as other", async () => {
  setup();
  await saveDocument(doc(utf8("a")));
  await saveDocument(doc(utf8("b"), { area: "NOT-AN-AREA" }));
  assert.deepEqual((await listDocuments()).map((d) => d.area), ["other", "other"]);
});

test("old document (meta and header without area) reads as other", async () => {
  const { f } = setup();
  const { sealDocMeta, encryptDocument, wrapDocKey } = await import("./docCrypto");
  const { generateDocKey } = await import("./vaultKeys");
  const docId = "22222222-2222-4222-8222-222222222222", ctx = { docId, version: 1 };
  const dk = generateDocKey();
  const env = packEnvelope({ title: "Old", fileName: "o.pdf", mime: "application/pdf", kind: "id", createdAt: "c" }, utf8("old"));
  f.objects.set("user-1/o", encryptDocument(dk, env, ctx));
  f.rows.push({ user_id: "user-1", doc_id: docId, version: 1, wrapped_key: toBase64(wrapDocKey(vk, dk, ctx)),
    meta_blob: toBase64(sealDocMeta(dk, utf8(JSON.stringify({ title: "Old", mime: "application/pdf", kind: "id", size: 3 })), ctx)),
    object_path: "user-1/o", size_bytes: 1, created_at: "2020-01-01T00:00:00.000Z" });
  assert.equal((await listDocuments())[0].area, "other");
  const got = await loadDocument(docId);
  assert.equal(got.area, "other"); assert.equal(got.title, "Old");
});

test("listing groups by area and title search filters", async () => {
  setup();
  await saveDocument(doc(utf8("1"), { title: "Passport", area: "identity" }));
  await saveDocument(doc(utf8("2"), { title: "Term policy", area: "insurance" }));
  await saveDocument(doc(utf8("3"), { title: "Visa copy", area: "identity" }));
  await saveDocument(doc(utf8("4"), { title: "Misc" }));
  const list = await listDocuments();
  const g = groupByArea(list);
  assert.equal(g.identity.length, 2); assert.equal(g.insurance.length, 1); assert.equal(g.other.length, 1); assert.equal(g.money.length, 0);
  assert.deepEqual(searchByTitle(list, "  PASS ").map((d) => d.title), ["Passport"]);
  assert.equal(searchByTitle(list, "").length, 4);
});

test("server never sees the area string (rows, objects, paths)", async () => {
  const { f } = setup();
  await saveDocument(doc(utf8("x"), { area: "insurance" }));
  const hay = f.seen.join("\n");
  assert.ok(!hay.includes("insurance"));
  assert.ok(!hay.includes('"area"'));
  assert.ok(!JSON.stringify(f.rows).includes("insurance"));
});

test("area ids stay in sync with AREAS", () => {
  for (const a of AREAS) assert.equal(normalizeArea(a.id), a.id);
  assert.equal(normalizeArea(undefined), "other"); assert.equal(normalizeArea(5), "other");
});
