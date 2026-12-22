// HTTP guard for v2-release-tick: POST only, shared-secret header compared in constant time, fail closed.

const enc = new TextEncoder();

/** Constant-time string equality: hashes both sides to the same length, then compares every byte. */
export async function secretsEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const x = new Uint8Array(ha), y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export const TICK_SECRET_HEADER = "x-tick-secret";

export async function handleTick(req: Request, secret: string | undefined | null, run: () => Promise<Record<string, unknown>>): Promise<Response> {
  if (req.method !== "POST") return json(405, { ok: false });
  if (!secret) return json(503, { ok: false });                       // unset or empty: refuse everything
  const given = req.headers.get(TICK_SECRET_HEADER) ?? "";
  if (given.length === 0 || !(await secretsEqual(given, secret))) return json(401, { ok: false });
  try { return json(200, { ok: true, ...(await run()) }); }
  catch { return json(500, { ok: false }); }
}
