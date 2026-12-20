// Stores the sealed Recovery Kit (ciphertext only, never the phrase) per user on Supabase so a new
// phone can fetch it on restore. An offline create is queued in AsyncStorage and retried on next open.
export const KEY_PREFIX = "lyfos-keys-v2-";
const PENDING = `${KEY_PREFIX}pendingKitUpload`;

export interface KitUpload { kitBlob: string; identityPublicKey: string; devicePublicKey?: string | null; e2eeBackup: boolean; }

/** Minimal slice of the supabase client we use, so tests can inject a fake. */
export interface KitClient {
  auth: { getUser(): Promise<{ data: { user: { id: string } | null }; error?: unknown }> };
  from(table: "vault_kits"): {
    upsert(row: Record<string, unknown>, opts: { onConflict: string }): PromiseLike<{ error: unknown }>;
    select(cols: string): { eq(col: string, v: string): { maybeSingle(): PromiseLike<{ data: { kit_blob: string } | null; error: unknown }> } };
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

async function send(c: KitClient, u: KitUpload): Promise<void> {
  const id = await currentUserId(c);
  if (!id) throw new Error("not signed in");
  const { error } = await c.from("vault_kits").upsert({
    user_id: id, kit_blob: u.kitBlob, identity_public_key: u.identityPublicKey,
    device_public_key: u.devicePublicKey ?? null, e2ee_backup: u.e2eeBackup, kit_version: 1,
  }, { onConflict: "user_id" });
  if (error) throw new Error("kit upload failed");
}

/** Upserts the signed-in user's kit. On any failure the kit is queued and the call resolves "queued". */
export async function uploadKit(u: KitUpload): Promise<"uploaded" | "queued"> {
  const d = await deps();
  try {
    if (!d.client) throw new Error("no client");
    await send(d.client, u);
    await d.storage.removeItem(PENDING);
    return "uploaded";
  } catch {
    await d.storage.setItem(PENDING, JSON.stringify(u));
    return "queued";
  }
}

/** Retries a queued upload. Returns true when nothing is left pending. */
export async function flushPendingKitUpload(): Promise<boolean> {
  const d = await deps();
  const raw = await d.storage.getItem(PENDING);
  if (!raw) return true;
  let u: KitUpload;
  try { u = JSON.parse(raw); } catch { await d.storage.removeItem(PENDING); return true; }
  try {
    if (!d.client) return false;
    await send(d.client, u);
    await d.storage.removeItem(PENDING);
    return true;
  } catch { return false; }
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
