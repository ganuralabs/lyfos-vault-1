// POST /functions/v1/verify-store-purchase
// Called by the mobile app after a StoreKit / Play Billing purchase (or Restore Purchases).
// Body: { platform: "apple", transactionId } or { platform: "google", productId, purchaseToken }
// The app never grants itself access: we re-fetch the purchase from Apple/Google with
// server credentials, check bundle / product / account, then update the shared entitlement.

// @ts-ignore Deno
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
// @ts-ignore
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.106.2";
import { corsPreflight, CORS_HEADERS } from "../_shared/cors.ts";
import { appleToIncoming, googleToIncoming, VAULT_PRODUCT_ID } from "../_shared/store.ts";
import { acknowledgeGooglePurchase, fetchAppleTransaction, fetchGooglePurchase } from "../_shared/storeApi.ts";
import { applyIncoming } from "../_shared/storeApply.ts";

// @ts-ignore
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
// @ts-ignore
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// @ts-ignore
const APPLE_BUNDLE_ID = Deno.env.get("APPLE_BUNDLE_ID") ?? "in.ganura.lyfos";

serve(async (req) => {
  const pre = corsPreflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ ok: false, error: "method not allowed" }, 405);

  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return json({ ok: false, error: "missing bearer" }, 401);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: who, error: whoErr } = await admin.auth.getUser(auth.slice(7));
  if (whoErr || !who?.user) return json({ ok: false, error: "invalid session" }, 401);
  const userId = who.user.id;

  let body: any;
  try { body = await req.json(); } catch { return json({ ok: false, error: "bad json" }, 400); }

  try {
    if (body.platform === "apple" && typeof body.transactionId === "string") {
      const tx = await fetchAppleTransaction(body.transactionId);
      const incoming = appleToIncoming(tx, { bundleId: APPLE_BUNDLE_ID, userId });
      return json({ ok: true, ...(await applyIncoming(admin, userId, incoming)) });
    }
    if (body.platform === "google" && typeof body.purchaseToken === "string") {
      const productId = typeof body.productId === "string" ? body.productId : VAULT_PRODUCT_ID;
      const p = await fetchGooglePurchase(productId, body.purchaseToken);
      const incoming = googleToIncoming(p, body.purchaseToken, productId, { userId });
      const result = await applyIncoming(admin, userId, incoming);
      if (incoming.purchased && p.acknowledgementState === 0) await acknowledgeGooglePurchase(productId, body.purchaseToken);
      return json({ ok: true, ...result });
    }
    return json({ ok: false, error: "bad request" }, 400);
  } catch (e) {
    // Never echo store payloads; the message is one of our own short strings.
    return json({ ok: false, error: String((e as Error).message ?? e).slice(0, 120) }, 422);
  }
});

function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), { status, headers: { ...CORS_HEADERS, "content-type": "application/json" } });
}
