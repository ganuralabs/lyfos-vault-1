// Lyfos v2-checkin: records a device-signed proof of life (RELEASE-ENGINE-DESIGN section 2).
// Thin wiring only; all logic and tests live in _shared/checkinHandler.ts. No remote imports: Deno.serve plus the
// fetch-based helper in _shared/supaRest.ts, so nothing has to be downloaded to run it.
// Needs a user JWT. The owner is the verified token's user, never anything in the body.
// Any registered, unrevoked phone of the owner may check in (migration 0038).
// Env (names only): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Not deployed anywhere yet.
//
import { handleCheckin, mapRecordError, type RecordResult } from "../_shared/checkinHandler.ts";
import { verifyP256 } from "../_shared/p256.ts";
import { createRest } from "../_shared/supaRest.ts";

// @ts-ignore Deno runtime
const rest = createRest(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

// @ts-ignore Deno runtime
Deno.serve((req: Request) => handleCheckin(req, {
  async authenticate(header) {
    if (!header || !header.startsWith("Bearer ")) return null;
    return await rest.getUserId(header.slice(7));
  },
  async getDevicePublicKeys(ownerId) {
    const { data, error } = await rest.rpc("v2_active_device_keys", { p_owner: ownerId });
    if (error) throw new Error("device read failed");
    return Array.isArray(data) ? data.filter((k): k is string => typeof k === "string") : [];
  },
  verify: verifyP256,
  async record({ ownerId, devicePub, tsMs, nonce, sig }): Promise<RecordResult> {
    const { error } = await rest.rpc("v2_record_checkin", {
      p_owner: ownerId, p_device_pub: devicePub, p_ts: new Date(tsMs).toISOString(), p_nonce: nonce, p_sig: sig,
    });
    if (!error) return { ok: true };
    const mapped = mapRecordError(error.code, error.message);
    if (mapped) return mapped;
    throw new Error("rpc failed");   // generic; the detail is never forwarded or logged
  },
  async recordRefusal(ownerId, reason) {
    const { error } = await rest.rpc("v2_record_checkin_refusal", { p_owner: ownerId, p_reason: reason });
    if (error) console.error(`[v2-checkin] refusal not recorded: ${reason}`);   // reason code only, never the owner or key
  },
}));
