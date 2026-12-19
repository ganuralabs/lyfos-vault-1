// Applies a verified store purchase to the shared entitlement (subscriptions) and logs it
// (store_transactions + billing_events). Works with any supabase-js-shaped admin client.

import { decide, type Incoming, type Existing } from "./store.ts";

export async function applyIncoming(admin: any, userId: string, incoming: Incoming) {
  // Is there already a record of this exact store transaction, and for which user?
  const { data: prior } = await admin.from("store_transactions")
    .select("user_id,state").eq("store", incoming.store).eq("store_transaction_id", incoming.transactionId).maybeSingle();
  if (prior && prior.user_id !== userId) throw new Error("transaction already belongs to another account");

  const { data: existing } = await admin.from("subscriptions")
    .select("plan,status,provider,current_period_end,apple_original_transaction_id,google_purchase_token")
    .eq("user_id", userId).maybeSingle();

  const ownId = incoming.store === "apple" ? existing?.apple_original_transaction_id : existing?.google_purchase_token;
  const sameChannelRow = !!existing && ownId === incoming.transactionId;
  const d = decide(existing as Existing, incoming, sameChannelRow);

  let state = "ignored";
  if (d.action === "grant") {
    const row: Record<string, unknown> = {
      user_id: userId, plan: "vault", status: "active", provider: incoming.store,
      store_product_id: incoming.productId, cancel_at_period_end: false, current_period_end: null,
      updated_at: new Date().toISOString(),
      apple_original_transaction_id: incoming.store === "apple" ? incoming.transactionId : null,
      google_purchase_token: incoming.store === "google" ? incoming.transactionId : null,
    };
    const { error } = await admin.from("subscriptions").upsert(row, { onConflict: "user_id" });
    if (error) throw new Error(`subscriptions: ${error.message}`);
    state = "purchased";
  } else if (d.action === "revoke") {
    const { error } = await admin.from("subscriptions")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("user_id", userId);
    if (error) throw new Error(`subscriptions: ${error.message}`);
    state = "refunded";
  } else if (d.action === "duplicate") {
    state = "duplicate";
  }

  if (d.action !== "ignore") {
    await admin.from("store_transactions").upsert({
      user_id: userId, store: incoming.store, store_transaction_id: incoming.transactionId,
      product_id: incoming.productId, environment: incoming.environment, state, updated_at: new Date().toISOString(),
    }, { onConflict: "store,store_transaction_id" });
    await admin.from("billing_events").insert({
      user_id: userId, provider: incoming.store, event_type: `store.${state}`,
      provider_event_id: `${incoming.transactionId}:${state}`, provider_payment_id: incoming.transactionId,
    }).then(() => {}, () => {}); // duplicate event ids are expected on restore
  }
  return { action: d.action, state, plan: d.action === "grant" ? "vault" : existing?.plan ?? "free" };
}
