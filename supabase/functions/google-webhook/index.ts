// POST /functions/v1/google-webhook — Google Play Real-time Developer Notifications (Pub/Sub push).
// Create a Pub/Sub push subscription pointing here, with OIDC authentication enabled whose
// audience equals GOOGLE_PUBSUB_AUDIENCE.
//
// Required secrets (names only):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   (provided by the platform)
//   GOOGLE_PUBSUB_AUDIENCE                    (required; requests are rejected with 401 if unset)
//   GOOGLE_PUBSUB_SERVICE_ACCOUNT_EMAIL       (optional; also require this token email)
//   GOOGLE_PLAY_SERVICE_ACCOUNT_JSON, GOOGLE_PLAY_PACKAGE_NAME   (used by fetchGooglePurchase)

// @ts-ignore Deno
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
// @ts-ignore
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.106.2";
import { googleToIncoming, VAULT_PRODUCT_ID } from "../_shared/store.ts";
import { acknowledgeGooglePurchase, fetchGooglePurchase } from "../_shared/storeApi.ts";
import { applyIncoming } from "../_shared/storeApply.ts";
import { decodeGoogleNotification, spkiFromCertPem, verifyGoogleOidc } from "../_shared/storeNotify.ts";

// @ts-ignore
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
// @ts-ignore
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// @ts-ignore
const AUDIENCE = Deno.env.get("GOOGLE_PUBSUB_AUDIENCE") ?? "";
// @ts-ignore
const SA_EMAIL = Deno.env.get("GOOGLE_PUBSUB_SERVICE_ACCOUNT_EMAIL") ?? "";
// @ts-ignore
const PACKAGE = Deno.env.get("GOOGLE_PLAY_PACKAGE_NAME") ?? "";

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const res = (s: number, t: string) => new Response(t, { status: s });

let certCache: { at: number; keys: Record<string, Uint8Array> } | null = null;
async function googleKeys(): Promise<Record<string, Uint8Array>> {
  if (certCache && Date.now() - certCache.at < 3600_000) return certCache.keys;
  const r = await fetch("https://www.googleapis.com/oauth2/v1/certs");
  if (!r.ok) throw new Error("certs");
  const pems = await r.json() as Record<string, string>;
  const keys: Record<string, Uint8Array> = {};
  for (const [kid, pem] of Object.entries(pems)) keys[kid] = spkiFromCertPem(pem);
  certCache = { at: Date.now(), keys };
  return keys;
}

serve(async (req) => {
  if (req.method !== "POST") return res(405, "method not allowed");
  if (!AUDIENCE) return res(401, "unauthorized");
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return res(401, "unauthorized");
  try {
    await verifyGoogleOidc(auth.slice(7), await googleKeys(), { audience: AUDIENCE, email: SA_EMAIL || undefined });
  } catch { return res(401, "unauthorized"); }

  let body: any;
  try { body = await req.json(); } catch { return res(400, "bad json"); }
  const ev = decodeGoogleNotification(body, PACKAGE || undefined);
  if (ev.kind === "ignore") return res(200, "ignored");

  try {
    const { data: row } = await admin.from("store_transactions").select("user_id,product_id,environment")
      .eq("store", "google").eq("store_transaction_id", ev.purchaseToken).maybeSingle();
    if (!row) return res(200, "unknown transaction"); // app has not verified it yet; verify-store-purchase will

    if (ev.kind === "revoke") {
      await applyIncoming(admin, row.user_id, {
        store: "google", transactionId: ev.purchaseToken, productId: row.product_id,
        environment: row.environment === "sandbox" ? "sandbox" : "production", purchased: false, refunded: true,
      });
      return res(200, "ok");
    }

    const productId = ev.sku || VAULT_PRODUCT_ID;
    const p = await fetchGooglePurchase(productId, ev.purchaseToken);
    const incoming = googleToIncoming(p, ev.purchaseToken, productId, { userId: row.user_id });
    await applyIncoming(admin, row.user_id, incoming);
    if (incoming.purchased && p.acknowledgementState === 0) await acknowledgeGooglePurchase(productId, ev.purchaseToken);
    return res(200, "ok");
  } catch {
    return res(500, "retry"); // Pub/Sub retries non-2xx; nothing sensitive is logged or echoed
  }
});
