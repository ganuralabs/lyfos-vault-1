// Mobile vault sync — mirror of apps/web/src/lib/vaultSync.js.
// Both push/fetch the full Stage 1 record + thin metadata.

import { getSupabase, isSupabaseConfigured } from "./supabase";

export async function pushEncryptedRecord(record: any) {
  if (!isSupabaseConfigured()) return { synced: false };
  const sb = getSupabase()!;
  const { data: userData } = await sb.auth.getUser();
  if (!userData?.user?.id) return { synced: false, reason: "not_signed_in" as const };

  const sizeBytes = new TextEncoder().encode(JSON.stringify(record)).length;
  const payload = {
    user_id: userData.user.id,
    encrypted_record: record,
    version: record?.version ?? 2,
    size_bytes: sizeBytes,
    client_updated_at: record?.updatedAt ?? new Date().toISOString()
  };
  const { data, error } = await sb
    .from("vault_blobs")
    .upsert(payload, { onConflict: "user_id" })
    .select("user_id, version, client_updated_at, updated_at, size_bytes")
    .single();
  if (error) throw error;
  return { synced: true, meta: data };
}

export async function fetchEncryptedRecord() {
  if (!isSupabaseConfigured()) return { record: null, meta: null };
  const sb = getSupabase()!;
  const { data, error } = await sb
    .from("vault_blobs")
    .select("encrypted_record, version, size_bytes, client_updated_at, updated_at")
    .maybeSingle();
  if (error) throw error;
  if (!data) return { record: null, meta: null };
  return {
    record: data.encrypted_record,
    meta: {
      version: data.version,
      size_bytes: data.size_bytes,
      client_updated_at: data.client_updated_at,
      server_updated_at: data.updated_at
    }
  };
}

export function reconcileLocalAndServer({ localRecord, serverRecord }: { localRecord: any; serverRecord: any }) {
  if (!serverRecord) return { winner: "local" as const, record: localRecord, needsPush: Boolean(localRecord), needsReplaceLocal: false };
  if (!localRecord)  return { winner: "server" as const, record: serverRecord, needsPush: false, needsReplaceLocal: true };
  const lT = new Date(localRecord.updatedAt ?? 0).getTime();
  const sT = new Date(serverRecord.updatedAt ?? 0).getTime();
  if (lT > sT) return { winner: "local"  as const, record: localRecord,  needsPush: true,  needsReplaceLocal: false };
  if (sT > lT) return { winner: "server" as const, record: serverRecord, needsPush: false, needsReplaceLocal: true };
  return { winner: "tie" as const, record: localRecord, needsPush: false, needsReplaceLocal: false };
}

// Device functions moved to ./devices (re-exported for old importers).
export { listDevices, registerOrTouchDevice, renameDevice, revokeDevice } from "./devices";
