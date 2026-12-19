// POST /functions/v1/apple-webhook — App Store Server Notifications V2 receiver.
// Set this URL (production + sandbox) in App Store Connect > App Information.
//
// Required secrets (names only):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   (provided by the platform)
//   APPLE_BUNDLE_ID                           (optional, default in.ganura.lyfos)
//
// Security: the signedPayload JWS is verified against its x5c chain, which must end at the
// pinned Apple Root CA G3 (see _shared/storeNotify.ts). Bad signature -> 401.
// Only REFUND / REVOKE change entitlement; all other types are acknowledged and ignored.

// @ts-ignore Deno
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
// @ts-ignore
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.106.2";
import { VAULT_PRODUCT_ID, type AppleTx } from "../_shared/store.ts";
import { appleNotificationAction, verifyAppleJws, type AppleNotification } from "../_shared/storeNotify.ts";
import { applyIncoming } from "../_shared/storeApply.ts";

// @ts-ignore
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
// @ts-ignore
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// @ts-ignore
const APPLE_BUNDLE_ID = Deno.env.get("APPLE_BUNDLE_ID") ?? "in.ganura.lyfos";

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const res = (s: number, t: string) => new Response(t, { status: s });

serve(async (req) => {
  if (req.method !== "POST") return res(405, "method not allowed");
  let signedPayload: unknown;
  try { signedPayload = (await req.json())?.signedPayload; } catch { return res(400, "bad json"); }
  if (typeof signedPayload !== "string") return res(400, "bad request");

  let note: AppleNotification;
  try { note = await verifyAppleJws<AppleNotification>(signedPayload); } catch { return res(401, "signature invalid"); }

  if (appleNotificationAction(note.notificationType) === "ignore") return res(200, "ignored");
  const signedTx = note.data?.signedTransactionInfo;
  if (note.data?.bundleId !== APPLE_BUNDLE_ID || typeof signedTx !== "string") return res(200, "ignored");

  try {
    const tx = await verifyAppleJws<AppleTx>(signedTx);
    if (tx.bundleId !== APPLE_BUNDLE_ID || tx.productId !== VAULT_PRODUCT_ID) return res(200, "ignored");

    const { data: row } = await admin.from("store_transactions").select("user_id")
      .eq("store", "apple").eq("store_transaction_id", tx.originalTransactionId).maybeSingle();
    if (!row) return res(200, "unknown transaction"); // never verified by the app; nothing to revoke

    await applyIncoming(admin, row.user_id, {
      store: "apple", transactionId: tx.originalTransactionId, productId: tx.productId,
      environment: tx.environment === "Sandbox" ? "sandbox" : "production",
      purchased: false, refunded: true,
    });
    return res(200, "ok");
  } catch {
    return res(500, "retry"); // Apple retries non-2xx; details are deliberately not logged or echoed
  }
});
