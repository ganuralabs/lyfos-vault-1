// v2-device handler logic: register, revoke, rotate_kit, cancel. Pure: every dependency is injected so it runs under
// the node test runner and against the real database in supabase/tests/device_e2e.test.ts.
// index.ts only wires the real fetch-based client and WebCrypto verifiers into this.
//
// Trust: the owner is ONLY the verified token's user. A sign-in alone never changes anything: every action needs an
// Ed25519 signature by the vault identity key (except cancel) and ECDSA P-256 signatures by devices. The database
// RPCs then re-check ts (database clock), the one-time nonce, which device asked and for how long it has been registered.

import { b64decode } from "./p256.ts";
import { cancelFields, deviceBytes, registerFields, revokeFields, rotateFields, type DeviceAction } from "./deviceBytes.ts";

export type DeviceReason =
  | "malformed" | "bad_signature" | "stale_ts" | "no_device" | "not_established" | "not_found" | "conflict"
  | "limit" | "no_vault" | "would_lock_out" | "replayed";
export type LoggedDeviceReason = DeviceReason | "server_error";

export type DeviceCall =
  | { action: "register"; devicePub: string; label: string | null; tsMs: number; nonce: string }
  | { action: "revoke"; requesterPub: string; targetPub: string; tsMs: number; nonce: string }
  | { action: "rotate_kit"; requesterPub: string; oldHash: string; newBlob: string; newHash: string; e2ee: boolean; tsMs: number; nonce: string }
  | { action: "cancel"; requesterPub: string; changeId: string; tsMs: number; nonce: string };

export type DeviceOutcome =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; kind: DeviceReason };

export interface DeviceDeps {
  /** Verified owner id from the user JWT, or null. */
  authenticate(authorizationHeader: string | null): Promise<string | null>;
  /** vault_kits.identity_public_key (Ed25519, base64) or null. */
  identityKey(ownerId: string): Promise<string | null>;
  verifyIdentity(pubB64: string, data: Uint8Array, sigB64: string): Promise<boolean>;
  verifyDevice(spkiB64: string, data: Uint8Array, sigB64: string): Promise<boolean>;
  /** Calls the service-role RPC for the action. Throws on unexpected database errors. */
  run(ownerId: string, call: DeviceCall): Promise<DeviceOutcome>;
  /** v2_device_refusal. Failure must not change the response. */
  recordRefusal(ownerId: string, action: DeviceAction | "unknown", reason: LoggedDeviceReason): Promise<void>;
  /** Alert the owner on every channel that a change was requested. Best effort: failure must not change the response. */
  alertRequested(ownerId: string, kind: "register" | "revoke" | "rotate_kit", changeId: string, effectiveAtMs: number | null): Promise<void>;
}

export const MAX_BODY_BYTES = 2048;
export const MAX_ROTATE_BODY_BYTES = 70_000;
export const MAX_KIT_BLOB_CHARS = 65_536;
const NONCE_RE = /^[A-Za-z0-9_\-+/=.:]{8,128}$/;
const HEX64_RE = /^[0-9a-f]{64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LABEL_RE = /^[^\u0000-\u001f\u007f]{1,40}$/;
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const STATUS: Record<LoggedDeviceReason, number> = {
  malformed: 400, bad_signature: 403, stale_ts: 422, no_device: 403, not_established: 403, not_found: 404, conflict: 409,
  limit: 409, no_vault: 404, would_lock_out: 409, replayed: 409, server_error: 500,
};

/** Maps a database error (SQLSTATE + message) from the v2_device_* RPCs to a reason. Unknown errors return null (server error). */
export function mapDeviceError(code: string | undefined, message: string | undefined): DeviceReason | null {
  const m = message ?? "";
  if (code === "23505") return "replayed";                                   // the one-time nonce was already used
  if (code === "23514" && m.startsWith("v2_device: ")) {
    const r = m.slice("v2_device: ".length).trim();
    if (r === "invalid") return "malformed";
    const known: DeviceReason[] = ["stale_ts", "no_device", "not_established", "not_found", "conflict", "limit", "no_vault", "would_lock_out"];
    return known.find((k) => k === r) ?? null;
  }
  return null;
}

async function readLimited(req: Request, max: number): Promise<string | null> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > max) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) { try { await reader.cancel(); } catch { /* ignore */ } return null; }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { all.set(c, o); o += c.length; }
  return new TextDecoder().decode(all);
}

const isDevicePub = (s: unknown): s is string => typeof s === "string" && s.length === 124 && b64decode(s)?.length === 91;
const isEdSig = (s: unknown): s is string => typeof s === "string" && s.length === 88 && b64decode(s)?.length === 64;
const isP256Sig = (s: unknown): s is string => typeof s === "string" && s.length >= 80 && s.length <= 100 && b64decode(s) !== null;

const ALLOWED: Record<DeviceAction, string[]> = {
  register: ["action", "ts", "nonce", "device", "label", "identity_sig", "device_sig"],
  revoke: ["action", "ts", "nonce", "requester", "target", "identity_sig", "requester_sig"],
  rotate_kit: ["action", "ts", "nonce", "requester", "old_hash", "new_blob", "new_hash", "e2ee_backup", "identity_sig", "requester_sig"],
  cancel: ["action", "ts", "nonce", "requester", "change", "requester_sig"],
};

interface Parsed { call: DeviceCall; identitySig: string | null; deviceSig: string }

/** Strict parse: exact key set per action, exact shapes. Null for anything else. */
export function parseDeviceBody(body: any): Parsed | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const action = body.action;
  if (action !== "register" && action !== "revoke" && action !== "rotate_kit" && action !== "cancel") return null;
  const keys = Object.keys(body);
  const allowed = ALLOWED[action as DeviceAction];
  const optional = new Set(["label"]);
  if (keys.some((k) => !allowed.includes(k))) return null;
  if (allowed.some((k) => !optional.has(k) && !keys.includes(k))) return null;
  const { ts, nonce } = body;
  if (!Number.isSafeInteger(ts) || ts <= 0 || typeof nonce !== "string" || !NONCE_RE.test(nonce)) return null;
  switch (action as DeviceAction) {
    case "register": {
      if (!isDevicePub(body.device) || !isEdSig(body.identity_sig) || !isP256Sig(body.device_sig)) return null;
      if (body.label !== undefined && body.label !== null && (typeof body.label !== "string" || !LABEL_RE.test(body.label))) return null;
      return { call: { action: "register", devicePub: body.device, label: body.label ?? null, tsMs: ts, nonce }, identitySig: body.identity_sig, deviceSig: body.device_sig };
    }
    case "revoke": {
      if (!isDevicePub(body.requester) || !isDevicePub(body.target) || !isEdSig(body.identity_sig) || !isP256Sig(body.requester_sig)) return null;
      return { call: { action: "revoke", requesterPub: body.requester, targetPub: body.target, tsMs: ts, nonce }, identitySig: body.identity_sig, deviceSig: body.requester_sig };
    }
    case "rotate_kit": {
      if (!isDevicePub(body.requester) || !isEdSig(body.identity_sig) || !isP256Sig(body.requester_sig)) return null;
      if (typeof body.old_hash !== "string" || !HEX64_RE.test(body.old_hash) || typeof body.new_hash !== "string" || !HEX64_RE.test(body.new_hash)) return null;
      if (typeof body.new_blob !== "string" || body.new_blob.length < 1 || body.new_blob.length > MAX_KIT_BLOB_CHARS || typeof body.e2ee_backup !== "boolean") return null;
      return { call: { action: "rotate_kit", requesterPub: body.requester, oldHash: body.old_hash, newBlob: body.new_blob, newHash: body.new_hash, e2ee: body.e2ee_backup, tsMs: ts, nonce }, identitySig: body.identity_sig, deviceSig: body.requester_sig };
    }
    case "cancel": {
      if (!isDevicePub(body.requester) || typeof body.change !== "string" || !UUID_RE.test(body.change) || !isP256Sig(body.requester_sig)) return null;
      return { call: { action: "cancel", requesterPub: body.requester, changeId: body.change, tsMs: ts, nonce }, identitySig: null, deviceSig: body.requester_sig };
    }
  }
}

async function sha256Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function handleDevice(req: Request, d: DeviceDeps): Promise<Response> {
  if (req.method !== "POST") return json(405, { ok: false, code: "method_not_allowed" });
  let owner: string | null = null;
  try { owner = await d.authenticate(req.headers.get("authorization")); } catch { return json(500, { ok: false, code: "server_error" }); }
  if (!owner) return json(401, { ok: false, code: "unauthorized" });

  let action: DeviceAction | "unknown" = "unknown";   // only used to label a refusal
  const refuse = async (reason: LoggedDeviceReason): Promise<Response> => {
    try { await d.recordRefusal(owner!, action, reason); } catch { /* the response must not depend on the log */ }
    return json(STATUS[reason], { ok: false, code: reason });
  };

  const text = await readLimited(req, MAX_ROTATE_BODY_BYTES);
  if (text === null) return refuse("malformed");
  let raw: any;
  try { raw = JSON.parse(text); } catch { return refuse("malformed"); }
  if (raw && typeof raw === "object" && ["register", "revoke", "rotate_kit", "cancel"].includes(raw.action)) action = raw.action;
  if (action !== "rotate_kit" && text.length > MAX_BODY_BYTES) return refuse("malformed");
  const parsed = parseDeviceBody(raw);
  if (!parsed) return refuse("malformed");
  const { call, identitySig, deviceSig } = parsed;

  try {
    // ---- signatures. Identity first (the vault), then the device. Both are over role-separated bytes.
    let fields: string[]; let deviceKey: string; let deviceRole: "new_device" | "requester";
    switch (call.action) {
      case "register": fields = registerFields(call.devicePub, call.label); deviceKey = call.devicePub; deviceRole = "new_device"; break;
      case "revoke": fields = revokeFields(call.requesterPub, call.targetPub); deviceKey = call.requesterPub; deviceRole = "requester"; break;
      case "rotate_kit": {
        if ((await sha256Hex(call.newBlob)) !== call.newHash) return refuse("malformed");
        fields = rotateFields(call.requesterPub, call.oldHash, call.newHash, call.e2ee); deviceKey = call.requesterPub; deviceRole = "requester"; break;
      }
      case "cancel": fields = cancelFields(call.requesterPub, call.changeId); deviceKey = call.requesterPub; deviceRole = "requester"; break;
    }
    if (identitySig !== null) {
      const idKey = await d.identityKey(owner);
      if (!idKey) return refuse("no_vault");
      if (!(await d.verifyIdentity(idKey, deviceBytes("identity", call.action, owner, fields, call.tsMs, call.nonce), identitySig))) return refuse("bad_signature");
    }
    if (!(await d.verifyDevice(deviceKey, deviceBytes(deviceRole, call.action, owner, fields, call.tsMs, call.nonce), deviceSig))) return refuse("bad_signature");

    // ---- the database decides the rest (time, nonce, who may ask, state of the target)
    const res = await d.run(owner, call);
    if (!res.ok) return refuse(res.kind);
    const kind = call.action === "register" ? "register" : call.action === "revoke" ? "revoke" : call.action === "rotate_kit" ? "rotate_kit" : null;
    if (kind) {
      const changeId = typeof res.data.change_id === "string" ? res.data.change_id : "";
      const eff = typeof res.data.effective_at === "string" ? Date.parse(res.data.effective_at) : NaN;
      try { await d.alertRequested(owner, kind, changeId, Number.isFinite(eff) ? eff : null); } catch { /* delivery is retried by the tick */ }
    }
    return json(200, { ok: true, ...res.data });
  } catch {
    try { await d.recordRefusal(owner, action, "server_error"); } catch { /* ignore */ }
    return json(500, { ok: false, code: "server_error" });
  }
}
