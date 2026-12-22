// v2-checkin handler logic. Pure: every dependency is injected so it runs under the node test runner.
// index.ts only wires the real Supabase client and WebCrypto verifier into this.

import { checkinBytes } from "./checkinBytes.ts";
import { b64decode } from "./p256.ts";

/** Stable reason codes the app sees (also the only codes ever written to the refusal log). */
export type RefusalReason = "malformed" | "no_key" | "key_mismatch" | "bad_signature" | "stale_ts";
/** Logged like a refusal when a check-in could not be saved through no fault of the owner. */
export type LoggedReason = RefusalReason | "server_error";

export type RecordResult =
  | { ok: true }
  | { ok: false; kind: "replayed" | RefusalReason };

export interface CheckinDeps {
  /** Verified owner id from the user JWT, or null. */
  authenticate(authorizationHeader: string | null): Promise<string | null>;
  /** The owner's registered, unrevoked device keys (v2_active_device_keys), base64 SPKI. Empty when none. */
  getDevicePublicKeys(ownerId: string): Promise<string[]>;
  verify(spkiB64: string, data: Uint8Array, sigB64: string): Promise<boolean>;
  /** Calls v2_record_checkin with the service role. Throws on unexpected database errors. */
  record(args: { ownerId: string; devicePub: string; tsMs: number; nonce: string; sig: string }): Promise<RecordResult>;
  /** Calls v2_record_checkin_refusal. Failure must not change the response. */
  recordRefusal(ownerId: string, reason: LoggedReason): Promise<void>;
}

export const MAX_BODY_BYTES = 2048;
const NONCE_RE = /^[A-Za-z0-9_\-+/=.:]{8,128}$/;
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const STATUS: Record<RefusalReason, number> = { malformed: 400, no_key: 400, key_mismatch: 400, bad_signature: 400, stale_ts: 422 };

/** Maps a v2_record_checkin database error (SQLSTATE + message) to a result. Unknown errors return null (server error). */
export function mapRecordError(code: string | undefined, message: string | undefined): RecordResult | null {
  const m = message ?? "";
  if (code === "23505") return { ok: false, kind: "replayed" };
  if (code === "P0002") return { ok: false, kind: "no_key" };
  if (code === "23514" && m.includes("not the registered key")) return { ok: false, kind: "key_mismatch" };
  if (code === "23514" && m.includes("ts outside")) return { ok: false, kind: "stale_ts" };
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

export async function handleCheckin(req: Request, d: CheckinDeps): Promise<Response> {
  if (req.method !== "POST") return json(405, { ok: false, code: "method_not_allowed" });
  let owner: string | null = null;
  try { owner = await d.authenticate(req.headers.get("authorization")); } catch { return json(500, { ok: false, code: "server_error" }); }
  if (!owner) return json(401, { ok: false, code: "unauthorized" });

  const refuse = async (reason: RefusalReason): Promise<Response> => {
    try { await d.recordRefusal(owner!, reason); } catch { /* the response must not depend on the log */ }
    return json(STATUS[reason], { ok: false, code: reason });
  };

  const text = await readLimited(req, MAX_BODY_BYTES);
  if (text === null) return refuse("malformed");
  let body: any;
  try { body = JSON.parse(text); } catch { return refuse("malformed"); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return refuse("malformed");
  const { ts, nonce, sig } = body;
  if (!Number.isSafeInteger(ts) || ts <= 0 || typeof nonce !== "string" || !NONCE_RE.test(nonce)
      || typeof sig !== "string" || sig.length < 80 || sig.length > 100 || !b64decode(sig)) return refuse("malformed");

  try {
    const keys = (await d.getDevicePublicKeys(owner)).slice(0, 16);   // the database caps an owner at 8 live phones
    if (keys.length === 0) return refuse("no_key");
    // The bytes do not name the phone, so try each registered key; the one that verifies is the signer. The RPC
    // re-checks that this key is registered, unrevoked and not due to be removed.
    const bytes = checkinBytes(owner, ts, nonce);
    let devicePub: string | null = null;
    for (const k of keys) { if (await d.verify(k, bytes, sig)) { devicePub = k; break; } }
    if (!devicePub) return refuse("bad_signature");
    const res = await d.record({ ownerId: owner, devicePub, tsMs: ts, nonce, sig });
    if (res.ok) return json(200, { ok: true });
    // A replay of an already accepted nonce is not a failure: they are already checked in. Not logged.
    if (res.kind === "replayed") return json(409, { ok: true, code: "replayed" });
    return refuse(res.kind);
  } catch {
    // Our fault, not the owner's (for example a database rule that rejects a good check-in). It must count as a
    // failed check-in so release is delayed and Ganura alerted: otherwise a living owner drifts towards release.
    try { await d.recordRefusal(owner, "server_error"); } catch { /* the response must not depend on the log */ }
    return json(500, { ok: false, code: "server_error" });
  }
}
