// Ganura Account sign-in ("Continue with Google", shared across Ganura Labs apps).
//
// GET  /api/ganura-login          -> { enabled } so the button only shows once configured.
// POST /api/ganura-login {code}   -> exchanges the one-time ga_code with Ganura Account,
//                                    then returns a Supabase magic-link token hash that the
//                                    browser verifies to get a normal Lyfos session.
//
// Env (Vercel): GANURA_ACCOUNT_SECRET, SUPABASE_SERVICE_ROLE_KEY,
//               SUPABASE_URL (or VITE_SUPABASE_URL).
// The vault passphrase is untouched: this only replaces the account password step.

const ACCOUNTS = "https://accounts.ganuralabs.com";
const PRODUCT = "lyfos";

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 10_000) throw new Error("Body too large");
    chunks.push(chunk);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
}

function config() {
  const secret = process.env.GANURA_ACCOUNT_SECRET;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
  return { secret, serviceKey, supabaseUrl, ready: Boolean(secret && serviceKey && supabaseUrl) };
}

async function supabaseAdmin(cfg, path, body) {
  const response = await fetch(`${cfg.supabaseUrl}/auth/v1/admin/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: cfg.serviceKey,
      Authorization: `Bearer ${cfg.serviceKey}`
    },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

async function magicLinkHash(cfg, email) {
  let link = await supabaseAdmin(cfg, "generate_link", { type: "magiclink", email });
  if (!link.ok) {
    // New to Lyfos: create the account (email already verified by Google), then retry.
    const created = await supabaseAdmin(cfg, "users", { email, email_confirm: true });
    if (!created.ok && created.status !== 422) throw new Error("Could not create the Lyfos account");
    link = await supabaseAdmin(cfg, "generate_link", { type: "magiclink", email });
  }
  const hash = link.data?.hashed_token || link.data?.properties?.hashed_token;
  if (!link.ok || !hash) throw new Error("Could not start the Lyfos session");
  return hash;
}

export default async function handler(req, res) {
  const cfg = config();
  if (req.method === "GET") return sendJson(res, 200, { enabled: cfg.ready });
  if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
  if (!cfg.ready) return sendJson(res, 503, { error: "Google sign-in is not switched on yet." });

  try {
    const { code } = await readJson(req);
    if (typeof code !== "string" || !code || code.length > 512) {
      return sendJson(res, 400, { error: "Missing sign-in code." });
    }

    const exchange = await fetch(`${ACCOUNTS}/api/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, product: PRODUCT, secret: cfg.secret })
    });
    const account = await exchange.json().catch(() => ({}));
    if (!exchange.ok || !account.user?.email) {
      const expired = exchange.status === 400;
      return sendJson(res, expired ? 400 : 502, {
        error: expired ? "That sign-in link expired. Please try again." : "Ganura Account could not confirm the sign-in."
      });
    }
    if (account.user.emailVerified !== true) {
      return sendJson(res, 403, { error: "Your Google email is not verified." });
    }

    const email = String(account.user.email).trim().toLowerCase();
    const tokenHash = await magicLinkHash(cfg, email);
    return sendJson(res, 200, { tokenHash, email, isNew: Boolean(account.isNew) });
  } catch (error) {
    return sendJson(res, 500, { error: "Sign-in failed. Please try again." });
  }
}
