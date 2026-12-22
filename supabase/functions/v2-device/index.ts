// Lyfos v2-device: register a phone, request removal of a phone, request a Recovery Kit replacement, cancel a
// pending change (card 2026-12-20-lyfos-multi-device). Thin wiring only; logic and tests live in
// _shared/deviceHandler.ts. No remote imports: Deno.serve plus the fetch-based helper in _shared/supaRest.ts.
// Needs a user JWT AND vault signatures: a sign-in alone changes nothing. The owner is the verified token's user.
// Env (names only): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Not deployed anywhere yet.
//
import { handleDevice, mapDeviceError, type DeviceOutcome } from "../_shared/deviceHandler.ts";
import { rpcFor } from "../_shared/deviceRpc.ts";
import { verifyP256 } from "../_shared/p256.ts";
import { verifyEd25519 } from "../_shared/ed25519.ts";
import { changeInfo, sendDeviceAlert } from "../_shared/deviceTick.ts";
import { createLogProviders } from "../_shared/releaseProviders.ts";
import { createRest } from "../_shared/supaRest.ts";

// @ts-ignore Deno runtime
const rest = createRest(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
// Only the dev log adapters exist (they never confirm delivery, so the tick keeps retrying the alert).
const { reminders } = createLogProviders();

// @ts-ignore Deno runtime
Deno.serve((req: Request) => handleDevice(req, {
  async authenticate(header) {
    if (!header || !header.startsWith("Bearer ")) return null;
    return await rest.getUserId(header.slice(7));
  },
  async identityKey(ownerId) {
    const { data, error } = await rest.rpc("v2_owner_identity_key", { p_owner: ownerId });
    if (error) throw new Error("kit read failed");
    return typeof data === "string" && data ? data : null;
  },
  verifyIdentity: verifyEd25519,
  verifyDevice: verifyP256,
  async run(ownerId, call): Promise<DeviceOutcome> {
    const { fn, args } = rpcFor(ownerId, call);
    const { data, error } = await rest.rpc(fn, args);
    if (!error) return { ok: true, data: (data && typeof data === "object" ? data : {}) as Record<string, unknown> };
    const kind = mapDeviceError(error.code, error.message);
    if (kind) return { ok: false, kind };
    throw new Error("rpc failed");   // generic; the detail is never forwarded or logged
  },
  async recordRefusal(ownerId, action, reason) {
    const { error } = await rest.rpc("v2_device_refusal", { p_owner: ownerId, p_action: action, p_reason: reason });
    if (error) console.error(`[v2-device] refusal not recorded: ${reason}`);   // reason code only
  },
  async alertRequested(ownerId, kind, changeId, effectiveAtMs) {
    if (await sendDeviceAlert(reminders, ownerId, changeInfo(kind, "requested", effectiveAtMs))) {
      await rest.rpc("v2_device_alert_mark", { p_change: changeId, p_phase: "requested" });
    }
  },
}));
