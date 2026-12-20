// Thin, testable glue between the screens and docStore (keys v2). Screens call these; the store and the
// file system are injected so node:test can run it. Titles and bytes are never logged here.
import { applyRenameOverlay } from "./renameOverlay";
import { VaultLockedError, DocUploadError, type DocSummary, type LoadedDocument, type RenameInput, type SaveInput, type SaveResult } from "./docStore";

export const LOCKED_MESSAGE = "Unlock Lyfos to save this.";
export const UPLOAD_MESSAGE = "Couldn't upload. Check your connection and try again.";
export const SAVE_FAILED_MESSAGE = "Couldn't save that. Try again.";
export const OPEN_FAILED_MESSAGE = "Couldn't open that document. Try again.";

export interface GlueStore {
  saveDocument(i: SaveInput): Promise<SaveResult>;
  listDocuments(): Promise<DocSummary[]>;
  loadDocument(docId: string, version?: number): Promise<LoadedDocument>;
  renameDocument(i: RenameInput): Promise<SaveResult>;
}
export interface CacheFiles {
  write(name: string, bytes: Uint8Array): string; // returns a file uri
  remove(uri: string): void;
}

export interface SaveOutcome { ok: boolean; locked: boolean; queued: boolean; docId: string; message: string; }

/** Reads the picked file, saves it encrypted. queued counts as saved (it syncs later). */
export async function saveFromUri(
  store: GlueStore,
  readBytes: (uri: string) => Promise<Uint8Array>,
  p: { uri: string; title: string; fileName: string; mime: string; kind: string; area?: string }
): Promise<SaveOutcome> {
  try {
    const bytes = await readBytes(p.uri);
    const r = await store.saveDocument({ title: p.title, fileName: p.fileName, mime: p.mime, kind: p.kind, area: p.area, bytes });
    return { ok: true, locked: false, queued: r.queued, docId: r.docId, message: "" };
  } catch (e) {
    return failure(e);
  }
}
/** Same, for bytes already in memory (e.g. pasted text). */
export async function saveBytes(store: GlueStore, p: { title: string; fileName: string; mime: string; kind: string; area?: string; bytes: Uint8Array }): Promise<SaveOutcome> {
  try {
    const r = await store.saveDocument(p);
    return { ok: true, locked: false, queued: r.queued, docId: r.docId, message: "" };
  } catch (e) {
    return failure(e);
  }
}
/** Rename and/or move a document (a new version). Same outcome shape and messages as a save. */
export async function renameFromUi(store: GlueStore, p: { docId: string; title?: string; area?: string }): Promise<SaveOutcome> {
  if (p.title !== undefined && !p.title.trim()) return { ok: false, locked: false, queued: false, docId: p.docId, message: "Give it a name first." };
  try {
    const r = await store.renameDocument(p);
    return { ok: true, locked: false, queued: r.queued, docId: r.docId, message: "" };
  } catch (e) {
    return failure(e);
  }
}
function failure(e: unknown): SaveOutcome {
  if (e instanceof VaultLockedError || (e as any)?.name === "VaultLockedError") return { ok: false, locked: true, queued: false, docId: "", message: LOCKED_MESSAGE };
  if (e instanceof DocUploadError || (e as any)?.name === "DocUploadError") return { ok: false, locked: false, queued: false, docId: "", message: UPLOAD_MESSAGE };
  return { ok: false, locked: false, queued: false, docId: "", message: SAVE_FAILED_MESSAGE };
}

/** Home-list shape: the same fields the old vault cards read, so the card markup is unchanged. */
export interface V2ListItem { id: string; type: string; area: string; title: string; updatedAt: string; mime: string; attachments: any[]; }
export async function listV2Items(store: GlueStore): Promise<V2ListItem[]> {
  const docs = await store.listDocuments();
  return applyRenameOverlay(docs.map((d) => ({ id: d.docId, type: d.kind, area: d.area, title: d.title, updatedAt: d.createdAt || new Date(0).toISOString(), mime: d.mime, attachments: [] })));
}

export interface OpenedDoc { uri: string; mime: string; title: string; isImage: boolean; close(): void; }
const safeExt = (fileName: string) => { const m = /\.([A-Za-z0-9]{1,8})$/.exec(fileName); return m ? `.${m[1].toLowerCase()}` : ""; };
/** Decrypts to a cache file for the viewer. Call close() to delete it. The cache name never includes the title. */
export async function openV2Document(store: GlueStore, files: CacheFiles, docId: string): Promise<OpenedDoc> {
  const doc = await store.loadDocument(docId);
  const uri = files.write(`lyfos-view-${docId}${safeExt(doc.fileName)}`, doc.bytes);
  let closed = false;
  return {
    uri, mime: doc.mime, title: doc.title, isImage: doc.mime.startsWith("image/"),
    close() { if (closed) return; closed = true; try { files.remove(uri); } catch { /* best effort */ } },
  };
}

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", heic: "image/heic", webp: "image/webp", gif: "image/gif",
  pdf: "application/pdf", txt: "text/plain",
};
/** Picker mime when known, else from the extension, else a generic type. */
export function guessMime(name: string, pickerMime?: string | null, isImage?: boolean): string {
  if (pickerMime) return pickerMime;
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(name);
  return (m && MIME_BY_EXT[m[1].toLowerCase()]) || (isImage ? "image/jpeg" : "application/octet-stream");
}
