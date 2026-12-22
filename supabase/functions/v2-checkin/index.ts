// Lyfos v2-checkin: records a device-signed proof of life (RELEASE-ENGINE-DESIGN section 2).
// Thin wiring only; all logic and tests live in _shared/checkinHandler.ts.
// Needs a user JWT. The owner is the verified token's user, never anything in the body.
// Env (names only): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Not deployed anywhere yet.
//
// @ts-ignore Deno runtime
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
// @ts-ignore
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.106.2";
import { handleCheckin, mapRecordError, type RecordResult } from "../_shared/checkinHandler.ts";
import { verifyP256 } from "../_shared/p256.ts";

// @ts-ignore
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
// @ts-ignore
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

serve((req: Request) => handleCheckin(req, {
  async authenticate(header) {
    if (!header || !header.startsWith("Bearer ")) return null;
    const { data, error } = await admin.auth.getUser(header.slice(7));
    return error || !data?.user?.id ? null : data.user.id;
  },
  async getDevicePublicKey(ownerId) {
    const { data, error } = await admin.from("vault_kits").select("device_public_key").eq("user_id", ownerId).maybeSingle();
    if (error) throw new Error("kit read failed");
    return typeof data?.device_public_key === "string" && data.device_public_key ? data.device_public_key : null;
  },
  verify: verifyP256,
  async record({ ownerId, devicePub, tsMs, nonce, sig }): Promise<RecordResult> {
    const { error } = await admin.rpc("v2_record_checkin", {
      p_owner: ownerId, p_device_pub: devicePub, p_ts: new Date(tsMs).toISOString(), p_nonce: nonce, p_sig: sig,
    });
    if (!error) return { ok: true };
    const mapped = mapRecordError(error.code, error.message);
    if (mapped) return mapped;
    throw new Error("rpc failed");   // generic; the detail is never forwarded or logged
  },
  async recordRefusal(ownerId, reason) {
    const { error } = await admin.rpc("v2_record_checkin_refusal", { p_owner: ownerId, p_reason: reason });
    if (error) console.error(`[v2-checkin] refusal not recorded: ${reason}`);   // reason code only, never the owner or key
  },
}));
