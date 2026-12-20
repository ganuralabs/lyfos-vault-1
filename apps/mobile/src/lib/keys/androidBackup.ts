// Android backup of a small secret (KEY-DESIGN-v2 s3, s10). Writes BOTH Credential Manager
// Restore Credentials and Block Store; reads Restore Credentials first, then Block Store.
// Restore Credentials hold <= 64 bytes (WebAuthn user.id), so larger secrets go to Block Store only.
import { Buffer } from "buffer";
import * as K from "../../../modules/lyfos-keystore";

const BLOCK_KEY = "lyfos.backupKey.v1";
export const MAX_RESTORE_BYTES = 64;

export type BackupSource = "restoreCredentials" | "blockStore";
export type Outcome = { ok: boolean; skipped?: boolean; detail: string };
export type SaveResult = { saved: BackupSource[]; restoreCredentials: Outcome; blockStore: Outcome };
export type LoadResult = { source: BackupSource | null; bytes: Uint8Array | null; tried: Record<BackupSource, Outcome> };

const msg = (e: unknown) => String((e as { message?: string })?.message ?? e);
const log = (s: string) => console.log(`[lyfos:backup] ${s}`);

export async function saveBackupKey(bytes: Uint8Array): Promise<SaveResult> {
  const b64 = Buffer.from(bytes).toString("base64");
  let rc: Outcome;
  if (bytes.length > MAX_RESTORE_BYTES) {
    rc = { ok: false, skipped: true, detail: `${bytes.length} bytes > ${MAX_RESTORE_BYTES}` };
  } else {
    try {
      const r = await K.createRestoreCredential(b64);
      rc = r.status === "ok" ? { ok: true, detail: "saved" } : { ok: false, skipped: r.status === "unsupported", detail: `${r.status}: ${"reason" in r ? r.reason : ""}` };
    } catch (e) { rc = { ok: false, detail: msg(e) }; }
  }
  let bs: Outcome;
  try { await K.setBlockStore(BLOCK_KEY, b64); bs = { ok: true, detail: "saved" }; } catch (e) { bs = { ok: false, detail: msg(e) }; }
  const saved: BackupSource[] = [];
  if (rc.ok) saved.push("restoreCredentials");
  if (bs.ok) saved.push("blockStore");
  log(`save rc=${rc.ok ? "ok" : rc.detail} bs=${bs.ok ? "ok" : bs.detail}`);
  return { saved, restoreCredentials: rc, blockStore: bs };
}

export async function loadBackupKey(): Promise<LoadResult> {
  let rc: Outcome;
  try {
    const r = await K.getRestoreCredential();
    if (r.status === "ok" && r.payload) {
      log("load via restoreCredentials");
      return { source: "restoreCredentials", bytes: new Uint8Array(Buffer.from(r.payload, "base64")), tried: { restoreCredentials: { ok: true, detail: "found" }, blockStore: { ok: false, skipped: true, detail: "not needed" } } };
    }
    rc = { ok: false, skipped: r.status === "unsupported", detail: r.status === "ok" ? "empty payload" : `${r.status}: ${r.reason}` };
  } catch (e) { rc = { ok: false, detail: msg(e) }; }
  let bs: Outcome;
  try {
    const v = await K.getBlockStore(BLOCK_KEY);
    if (v) {
      log(`load via blockStore (restoreCredentials: ${rc.detail})`);
      return { source: "blockStore", bytes: new Uint8Array(Buffer.from(v, "base64")), tried: { restoreCredentials: rc, blockStore: { ok: true, detail: "found" } } };
    }
    bs = { ok: false, detail: "not found" };
  } catch (e) { bs = { ok: false, detail: msg(e) }; }
  log(`load none rc=${rc.detail} bs=${bs.detail}`);
  return { source: null, bytes: null, tried: { restoreCredentials: rc, blockStore: bs } };
}

export async function clearBackupKey(): Promise<void> {
  await K.clearRestoreCredential().catch(() => undefined);
  await K.setBlockStore(BLOCK_KEY, "").catch(() => undefined);
}
