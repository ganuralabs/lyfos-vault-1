// The one place that maps a verified v2-device call to its service-role RPC and (named) arguments.
// Used by v2-device/index.ts (PostgREST) and by the real-database test (psql named notation).
import type { DeviceCall } from "./deviceHandler.ts";

export function rpcFor(ownerId: string, c: DeviceCall): { fn: string; args: Record<string, unknown> } {
  const base = { p_owner: ownerId, p_ts: new Date(c.tsMs).toISOString(), p_nonce: c.nonce };
  switch (c.action) {
    case "register": return { fn: "v2_device_register", args: { ...base, p_device_pub: c.devicePub, p_label: c.label } };
    case "revoke": return { fn: "v2_device_revoke_request", args: { ...base, p_requester_pub: c.requesterPub, p_target_pub: c.targetPub } };
    case "rotate_kit": return { fn: "v2_kit_rotate_request", args: { ...base, p_requester_pub: c.requesterPub, p_old_hash: c.oldHash, p_new_blob: c.newBlob, p_new_hash: c.newHash, p_e2ee: c.e2ee } };
    case "cancel": return { fn: "v2_device_cancel", args: { ...base, p_requester_pub: c.requesterPub, p_change: c.changeId } };
  }
}
