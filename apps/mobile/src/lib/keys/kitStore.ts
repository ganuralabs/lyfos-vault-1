// Stores the sealed Recovery Kit (ciphertext only, never the phrase) per user on Supabase so a new
// phone can fetch it on restore. An offline create is queued in AsyncStorage and retried on next open.
// Create is INSERT-only and rotation is a proven UPDATE (migration 0033): nothing here can overwrite a kit blindly.
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";

export const KEY_PREFIX = "lyfos-keys-v2-";
const PENDING = `${KEY_PREFIX}pendingKitUpload`;

export interface KitUpload { kitBlob: string; identityPublicKey: string; devicePublicKey?: string | null; e2eeBackup: boolean; }

/** Minimal slice of the supabase client we use, so tests can inject a fake. */
export interface KitError { code?: string; message?: string }
export interface KitClient {
  auth: { getUser(): Promise<{ data: { user: { id: string } | null }; error?: unknown }> };
  from(table: "vault_kits"): {
    insert(row: Record<string, unknown>): PromiseLike<{ error: KitError | null }>;
    update(row: Record<string, unknown>): { eq(col: string, v: string): PromiseLike<{ error: KitError | null }> };
    select(cols: string): { eq(col: string, v: string): { maybeSingle(): PromiseLike<{ data: { kit_blob?: string; kit_version?: number; user_id?: string } | null; error: unknown }> } };
  };
}
export interface KitStorage {
  getItem(k: string): Promise<string | null>;
  setItem(k: string, v: string): Promise<void>;
  removeItem(k: string): Promise<void>;
}
export interface KitStoreDeps { client: KitClient | null; storage: KitStorage; }

let injected: KitStoreDeps | null = null;
export function configureKitStore(d: KitStoreDeps | null): void { injected = d; }

async function deps(): Promise<KitStoreDeps> {
  if (injected) return injected;
  const [sb, as] = await Promise.all([import("../supabase"), import("@react-native-async-storage/async-storage")]);
  return { client: sb.getSupabase() as unknown as KitClient | null, storage: (as as any).default as KitStorage };
}

async function currentUserId(c: KitClient): Promise<string | null> {
  const { data } = await c.auth.getUser();
  return data.user?.id ?? null;
}

/** Hex sha256 of the UTF-8 bytes of a kit blob. The server trigger (migration 0033) computes the same value. */
export function kitBlobHash(blob: string): string { return bytesToHex(sha256(utf8ToBytes(blob))); }

const isDuplicate = (e: KitError | null | undefined) => e?.code === "23505";
const isGuardRejection = (e: KitError | null | undefined) => e?.code === "23514";

/** One INSERT. Never an upsert: a second create for the same user must fail, not replace. */
async function insertKit(c: KitClient, u: KitUpload): Promise<"created" | "exists"> {
  const id = await currentUserId(c);
  if (!id) throw new Error("not signed in");
  const { error } = await c.from("vault_kits").insert({
    user_id: id, kit_blob: u.kitBlob, identity_public_key: u.identityPublicKey,
    device_public_key: u.devicePublicKey ?? null, e2ee_backup: u.e2eeBackup, kit_version: 1,
  });
  if (isDuplicate(error)) return "exists";
  if (error) throw new Error("kit create failed");
  return "created";
}

interface Queued { kind: "create"; kit: KitUpload }
const EXISTS_FLAG = `${KEY_PREFIX}vaultExists`;

/**
 * Creates the signed-in user's first kit. Returns "exists" (and changes nothing) when the account
 * already has one, so the caller must stop and send the person to Restore. On a network failure the
 * create is queued and resolves "queued"; the queue re-checks "exists" when it flushes.
 */
export async function createKit(u: KitUpload): Promise<"created" | "queued" | "exists"> {
  const d = await deps();
  try {
    if (!d.client) throw new Error("no client");
    const r = await insertKit(d.client, u);
    if (r === "created") await d.storage.removeItem(PENDING);
    return r;
  } catch {
    await d.storage.setItem(PENDING, JSON.stringify({ kind: "create", kit: u } satisfies Queued));
    return "queued";
  }
}

/** Retries a queued create. Returns true when nothing is left pending. If a vault appeared meanwhile the queue is dropped and the vaultExists flag is set. */
export async function flushPendingKitUpload(): Promise<boolean> {
  const d = await deps();
  const raw = await d.storage.getItem(PENDING);
  if (!raw) return true;
  let q: Queued;
  try {
    const v = JSON.parse(raw);
    q = v?.kind === "create" && v.kit ? v : v?.kitBlob ? { kind: "create", kit: v } : (null as never);
    if (!q) throw new Error("bad queue");
  } catch { await d.storage.removeItem(PENDING); return true; }
  try {
    if (!d.client) return false;
    const r = await insertKit(d.client, q.kit);
    await d.storage.removeItem(PENDING);
    if (r === "exists") await d.storage.setItem(EXISTS_FLAG, "1");
    return true;
  } catch { return false; }
}

/** True once (then cleared) when a queued create was dropped because the account already had a vault. */
export async function takeVaultExistsFlag(): Promise<boolean> {
  const d = await deps();
  const v = await d.storage.getItem(EXISTS_FLAG);
  if (v) await d.storage.removeItem(EXISTS_FLAG);
  return Boolean(v);
}

/**
 * Replaces the stored kit with a rotated one. Reads the server blob first and proves it holds that
 * blob (rotated_from = its sha256, version + 1). "conflict" means the blob changed under us (or the
 * server refused the proof): nothing was written and nothing is retried.
 */
export async function rotateKitUpload(u: KitUpload): Promise<"rotated" | "conflict" | "failed"> {
  const d = await deps();
  if (!d.client) return "failed";
  try {
    const id = await currentUserId(d.client);
    if (!id) return "failed";
    const { data, error } = await d.client.from("vault_kits").select("kit_blob, kit_version").eq("user_id", id).maybeSingle();
    if (error || !data || typeof data.kit_blob !== "string") return "failed";
    const { error: upErr } = await d.client.from("vault_kits").update({
      kit_blob: u.kitBlob, identity_public_key: u.identityPublicKey,
      device_public_key: u.devicePublicKey ?? null, e2ee_backup: u.e2eeBackup,
      kit_version: (data.kit_version ?? 1) + 1, rotated_from: kitBlobHash(data.kit_blob),
    }).eq("user_id", id);
    if (isGuardRejection(upErr)) return "conflict";
    return upErr ? "failed" : "rotated";
  } catch { return "failed"; }
}

/** Cheap existence read. true/false when the server answered, null when unknown (offline, signed out). */
export async function hasServerKit(): Promise<boolean | null> {
  const d = await deps();
  if (!d.client) return null;
  try {
    const id = await currentUserId(d.client);
    if (!id) return null;
    const { data, error } = await d.client.from("vault_kits").select("user_id").eq("user_id", id).maybeSingle();
    if (error) return null;
    return Boolean(data);
  } catch { return null; }
}

/** Drops local queued/flag state (sign-out wipe). */
export async function clearKitQueue(): Promise<void> {
  const d = await deps();
  await d.storage.removeItem(PENDING);
  await d.storage.removeItem(EXISTS_FLAG);
}

/** The signed-in user's sealed kit, or null (no session, none stored, or offline). */
export async function fetchKitBlob(): Promise<string | null> {
  const d = await deps();
  if (!d.client) return null;
  try {
    const id = await currentUserId(d.client);
    if (!id) return null;
    const { data, error } = await d.client.from("vault_kits").select("kit_blob").eq("user_id", id).maybeSingle();
    if (error) return null;
    return data?.kit_blob ?? null;
  } catch { return null; }
}

/** True when a signed-in user exists (restore needs one to find its vault). */
export async function hasKitSession(): Promise<boolean> {
  const d = await deps();
  if (!d.client) return false;
  try { return Boolean(await currentUserId(d.client)); } catch { return false; }
}
