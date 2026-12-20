// Encrypted per-document storage (KEY-DESIGN-v2 sections 1, 6, 7). The server sees only ciphertext,
// wrapped document keys, ids, sizes and timestamps. Versions are immutable: a save never overwrites.
// Pure TS with an injectable backend so it runs under node:test.
import { concat, fromBase64, randomBytes, toBase64, u32, utf8, wipe } from "./bytes";
import { decryptDocument, encryptDocument, openDocMeta, sealDocMeta, unwrapDocKey, wrapDocKey, type DocContext } from "./docCrypto";
import { generateDocKey } from "./vaultKeys";
import { unlockVaultKey } from "./keyService";
import { normalizeArea, type DocAreaId } from "./docAreas";

export const KEY_PREFIX = "lyfos-keys-v2-";
const PENDING = `${KEY_PREFIX}pendingDocRows`;
const MAX_HEADER = 64 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export class VaultLockedError extends Error { constructor() { super("vault is locked"); this.name = "VaultLockedError"; } }
export class DocVersionError extends Error { constructor(m: string) { super(m); this.name = "DocVersionError"; } }
export class DocUploadError extends Error { constructor() { super("document upload failed"); this.name = "DocUploadError"; } }

/** The row exactly as stored on the server (snake_case, text columns are base64). */
export interface DocRow {
  user_id: string; doc_id: string; version: number;
  wrapped_key: string; meta_blob: string; object_path: string; size_bytes: number; created_at?: string;
}
export interface DocBackend {
  userId(): Promise<string | null>;
  uploadObject(path: string, bytes: Uint8Array): Promise<void>;
  downloadObject(path: string): Promise<Uint8Array>;
  /** Throws on failure. A duplicate primary key must throw an error with code "23505". */
  insertRow(row: DocRow): Promise<void>;
  /** All of the signed-in user's rows, optionally for one doc. */
  fetchRows(docId?: string): Promise<DocRow[]>;
}
export interface DocStorage {
  getItem(k: string): Promise<string | null>;
  setItem(k: string, v: string): Promise<void>;
  removeItem(k: string): Promise<void>;
}
export interface DocStoreDeps {
  backend: DocBackend;
  storage: DocStorage;
  /** Returns a fresh copy of the vault key, or null when locked. The store wipes it after use. */
  getVaultKey?: () => Promise<Uint8Array | null>;
  clock?: () => number;
}
let injected: DocStoreDeps | null = null;
export function configureDocStore(d: DocStoreDeps | null): void { injected = d; }

// ---- envelope: u32 headerLen | header JSON | raw file bytes ----
export interface DocHeader { title: string; fileName: string; mime: string; kind: string; createdAt: string; /** optional: documents saved before areas existed have none (reads as "other") */ area?: string; }
export function packEnvelope(h: DocHeader, bytes: Uint8Array): Uint8Array {
  const head = utf8(JSON.stringify({ title: h.title, fileName: h.fileName, mime: h.mime, kind: h.kind, createdAt: h.createdAt, ...(h.area !== undefined ? { area: h.area } : {}) }));
  if (head.length > MAX_HEADER) throw new Error("document header too large");
  return concat(u32(head.length), head, bytes);
}
export function unpackEnvelope(env: Uint8Array): { header: DocHeader; bytes: Uint8Array } {
  if (env.length < 4) throw new Error("bad document envelope");
  const len = new DataView(env.buffer, env.byteOffset, 4).getUint32(0, false);
  if (len > MAX_HEADER || 4 + len > env.length) throw new Error("bad document envelope");
  const h = JSON.parse(new TextDecoder().decode(env.subarray(4, 4 + len)));
  for (const k of ["title", "fileName", "mime", "kind", "createdAt"]) if (typeof h?.[k] !== "string") throw new Error("bad document envelope");
  return { header: h as DocHeader, bytes: env.subarray(4 + len) };
}

// ---- default backend (Supabase) ----
async function supabaseBackend(): Promise<DocBackend> {
  const sb = (await import("../supabase")).getSupabase() as any;
  if (!sb) throw new Error("backend unavailable");
  return {
    async userId() { const { data } = await sb.auth.getUser(); return data?.user?.id ?? null; },
    async uploadObject(path, bytes) {
      const { error } = await sb.storage.from("vault-docs").upload(path, bytes, { contentType: "application/octet-stream", upsert: false });
      if (error) throw error;
    },
    async downloadObject(path) {
      const { data, error } = await sb.storage.from("vault-docs").createSignedUrl(path, 60);
      if (error || !data?.signedUrl) throw error ?? new Error("no url");
      const res = await fetch(data.signedUrl);
      if (!res.ok) throw new Error("download failed");
      return new Uint8Array(await res.arrayBuffer());
    },
    async insertRow(row) { const { error } = await sb.from("vault_docs").insert(row); if (error) throw error; },
    async fetchRows(docId) {
      let q = sb.from("vault_docs").select("*");
      if (docId) q = q.eq("doc_id", docId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as DocRow[];
    },
  };
}
async function deps(): Promise<Required<DocStoreDeps>> {
  const d = injected ?? { backend: await supabaseBackend(), storage: ((await import("@react-native-async-storage/async-storage")) as any).default as DocStorage };
  return { getVaultKey: unlockVaultKey, clock: () => Date.now(), ...d } as Required<DocStoreDeps>;
}

async function withVaultKey<T>(d: Required<DocStoreDeps>, fn: (k: Uint8Array) => Promise<T>): Promise<T> {
  const k = await d.getVaultKey();
  if (!k) throw new VaultLockedError();
  try { return await fn(k); } finally { wipe(k); }
}

function newUuid(): string {
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

async function readPending(d: Required<DocStoreDeps>): Promise<DocRow[]> {
  const raw = await d.storage.getItem(PENDING);
  if (!raw) return [];
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch { return []; }
}
async function writePending(d: Required<DocStoreDeps>, rows: DocRow[]): Promise<void> {
  if (rows.length === 0) await d.storage.removeItem(PENDING); else await d.storage.setItem(PENDING, JSON.stringify(rows));
}
const isDuplicate = (e: any) => e?.code === "23505";

export interface SaveInput { docId?: string; version?: number; title: string; fileName: string; mime: string; kind: string; /** life area; missing or unknown is stored as "other" */ area?: string; bytes: Uint8Array; /** ISO time to keep as the document's createdAt (rename); default is now */ createdAt?: string; }
export interface SaveResult { docId: string; version: number; /** true when the row insert is queued for retry */ queued: boolean; }

export async function saveDocument(input: SaveInput): Promise<SaveResult> {
  const d = await deps();
  return withVaultKey(d, (vaultKey) => saveWithKey(d, vaultKey, input));
}

/** Save with an already unlocked vault key (the caller owns and wipes it), so a rename unlocks only once. */
async function saveWithKey(d: Required<DocStoreDeps>, vaultKey: Uint8Array, input: SaveInput): Promise<SaveResult> {
  const userId = await d.backend.userId();
  if (!userId) throw new Error("not signed in");
  const docId = input.docId ?? newUuid();
  if (!UUID.test(docId)) throw new Error("bad docId");

  let version = 1;
  if (input.docId) {
    const rows = [...(await d.backend.fetchRows(docId)), ...(await readPending(d)).filter((r) => r.doc_id === docId)];
    const have = new Set(rows.map((r) => r.version));
    const latest = have.size ? Math.max(...have) : 0;
    if (latest === 0) throw new DocVersionError("unknown document");
    for (let v = 1; v <= latest; v++) if (!have.has(v)) throw new DocVersionError("version history has a gap");
    version = latest + 1;
  }
  if (input.version !== undefined && input.version !== version) throw new DocVersionError(`next version is ${version}`);

  {
    const ctx: DocContext = { docId, version };
    const area = normalizeArea(input.area);
    const docKey = generateDocKey();
    try {
      const env = packEnvelope({ title: input.title, fileName: input.fileName, mime: input.mime, kind: input.kind, area, createdAt: input.createdAt ?? new Date(d.clock()).toISOString() }, input.bytes);
      const object = encryptDocument(docKey, env, ctx);
      wipe(env);
      const meta = sealDocMeta(docKey, utf8(JSON.stringify({ title: input.title, mime: input.mime, kind: input.kind, area, size: input.bytes.length })), ctx);
      const row: DocRow = {
        user_id: userId, doc_id: docId, version,
        wrapped_key: toBase64(wrapDocKey(vaultKey, docKey, ctx)), meta_blob: toBase64(meta),
        object_path: `${userId}/${docId}/${version}`, size_bytes: object.length,
      };
      try { await d.backend.uploadObject(row.object_path, object); } catch { throw new DocUploadError(); }
      // The object is up; from here the save counts as done. No delete rights, so nothing is rolled back.
      try { await d.backend.insertRow(row); return { docId, version, queued: false }; }
      catch (e1) {
        if (isDuplicate(e1)) throw new DocVersionError("version already exists");
        try { await d.backend.insertRow(row); return { docId, version, queued: false }; }
        catch (e2) {
          if (isDuplicate(e2)) throw new DocVersionError("version already exists");
          await writePending(d, [...(await readPending(d)), row]);
          return { docId, version, queued: true };
        }
      }
    } finally { wipe(docKey); }
  }
}

/** Drops queued (not yet uploaded) rows. Used when this phone's keys are wiped on sign-out. */
export async function clearPendingDocRows(): Promise<void> {
  const d = await deps();
  await d.storage.removeItem(PENDING);
}

/** Retries queued rows. Returns true when none are left. */
export async function flushPendingDocRows(): Promise<boolean> {
  const d = await deps();
  const left: DocRow[] = [];
  for (const row of await readPending(d)) {
    try { await d.backend.insertRow(row); } catch (e) { if (!isDuplicate(e)) left.push(row); }
  }
  await writePending(d, left);
  return left.length === 0;
}

export interface DocSummary { docId: string; latestVersion: number; title: string; mime: string; kind: string; area: DocAreaId; size: number; createdAt: string; }

export async function listDocuments(): Promise<DocSummary[]> {
  const d = await deps();
  const rows = await d.backend.fetchRows();
  const latest = new Map<string, DocRow>();
  for (const r of rows) { const c = latest.get(r.doc_id); if (!c || r.version > c.version) latest.set(r.doc_id, r); }
  return withVaultKey(d, async (vaultKey) => {
    const out: DocSummary[] = [];
    for (const r of latest.values()) {
      const ctx: DocContext = { docId: r.doc_id, version: r.version };
      const docKey = unwrapDocKey(vaultKey, fromBase64(r.wrapped_key), ctx);
      try {
        const m = JSON.parse(new TextDecoder().decode(openDocMeta(docKey, fromBase64(r.meta_blob), ctx)));
        out.push({ docId: r.doc_id, latestVersion: r.version, title: m.title, mime: m.mime, kind: m.kind, area: normalizeArea(m.area), size: m.size, createdAt: r.created_at ?? "" });
      } finally { wipe(docKey); }
    }
    return out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  });
}

export interface LoadedDocument { title: string; fileName: string; mime: string; kind: string; area: DocAreaId; createdAt: string; bytes: Uint8Array; version: number; }

export async function loadDocument(docId: string, version?: number): Promise<LoadedDocument> {
  const d = await deps();
  return withVaultKey(d, (vaultKey) => loadWithKey(d, vaultKey, docId, version));
}

async function loadWithKey(d: Required<DocStoreDeps>, vaultKey: Uint8Array, docId: string, version?: number): Promise<LoadedDocument> {
  if (!UUID.test(docId)) throw new Error("bad docId");
  const rows = await d.backend.fetchRows(docId);
  if (rows.length === 0) throw new Error("document not found");
  const row = version === undefined ? rows.reduce((a, b) => (b.version > a.version ? b : a)) : rows.find((r) => r.version === version);
  if (!row) throw new Error("version not found");
  const ctx: DocContext = { docId, version: row.version };
  {
    const docKey = unwrapDocKey(vaultKey, fromBase64(row.wrapped_key), ctx);
    try {
      const env = decryptDocument(docKey, await d.backend.downloadObject(row.object_path), ctx);
      const { header, bytes } = unpackEnvelope(env);
      return { ...header, area: normalizeArea(header.area), bytes: bytes.slice(), version: row.version };
    } finally { wipe(docKey); }
  }
}

export interface RenameInput { docId: string; /** omitted keeps the current title */ title?: string; /** omitted keeps the current area */ area?: string; }

/**
 * Rename and/or move to another area = a NEW VERSION of the same document with a new sealed meta.
 * The file bytes, fileName, mime, kind and createdAt are carried over; the doc key, nonce, wrapped key
 * and object path are all fresh (saveDocument does that). Old versions stay and still open with their
 * old titles. Failure behaviour is saveDocument's: upload failure throws, row insert retries then queues.
 * Cost: this downloads, decrypts, re-encrypts and re-uploads the whole file even for a title change.
 * That cannot be avoided without weakening the design: the title/area live in the sealed envelope header
 * inside the object, and the object's AAD binds docId + version, so a new version needs a new object.
 * What we do keep cheap: the vault key is unlocked ONCE for the whole rename (load and save share it),
 * and the screen runs it in the background (renameOverlay.ts) so the person never waits on it.
 */
export async function renameDocument(input: RenameInput): Promise<SaveResult> {
  const d = await deps();
  return withVaultKey(d, async (vaultKey) => {
    const cur = await loadWithKey(d, vaultKey, input.docId); // latest version; throws "document not found" if unknown
    const title = input.title === undefined ? cur.title : input.title.trim();
    if (!title) throw new Error("title is empty");
    return saveWithKey(d, vaultKey, {
      docId: input.docId, version: cur.version + 1, title, area: input.area ?? cur.area,
      fileName: cur.fileName, mime: cur.mime, kind: cur.kind, createdAt: cur.createdAt, bytes: cur.bytes,
    });
  });
}
