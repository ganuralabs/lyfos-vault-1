// Tiny fetch-based client for the two things the v2 edge functions need: PostgREST RPC calls with the service role
// and GoTrue getUser for a user token. No dependency at all, so nothing has to be downloaded to run a function.
// Errors are reduced to { code, message } as PostgREST reports them; callers map the code and never forward the message.

export interface RpcError { code?: string; message?: string }
export type RpcResult = { data: unknown; error: RpcError | null };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIMEOUT_MS = 10_000;

export interface Rest {
  rpc(fn: string, args: Record<string, unknown>): Promise<RpcResult>;
  /** The id of the user a Bearer token belongs to, or null (invalid, expired, or unreachable). */
  getUserId(token: string): Promise<string | null>;
}

export function createRest(baseUrl: string, serviceKey: string, fetchImpl: typeof fetch = fetch): Rest {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    async rpc(fn, args) {
      if (!/^[a-z0-9_]+$/.test(fn)) throw new Error("bad function name");
      const res = await fetchImpl(`${base}/rest/v1/rpc/${fn}`, {
        method: "POST",
        headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, "content-type": "application/json" },
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const text = await res.text();
      let body: any = null;
      try { body = text ? JSON.parse(text) : null; } catch { body = null; }
      if (!res.ok) return { data: null, error: { code: typeof body?.code === "string" ? body.code : String(res.status), message: typeof body?.message === "string" ? body.message : "" } };
      return { data: body, error: null };
    },
    async getUserId(token) {
      if (!token || token.length > 4096) return null;
      const res = await fetchImpl(`${base}/auth/v1/user`, {
        method: "GET",
        headers: { apikey: serviceKey, authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) { try { await res.body?.cancel(); } catch { /* ignore */ } return null; }
      let body: any = null;
      try { body = await res.json(); } catch { return null; }
      return typeof body?.id === "string" && UUID_RE.test(body.id) ? body.id : null;
    },
  };
}
