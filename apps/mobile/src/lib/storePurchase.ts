// In-app purchase of Lyfos Vault (Apple StoreKit 2 / Google Play Billing) via expo-iap.
//
// The app never grants itself access. After the store confirms a purchase we send it to
// the `verify-store-purchase` Supabase function, which re-checks it with Apple/Google and
// updates the shared entitlement (the same `subscriptions` row Razorpay writes). Only after
// the server says OK do we finish/acknowledge the transaction, so a failed verification is
// retried on the next launch or "Restore purchases".

import { Platform } from "react-native";
import { getSupabase } from "./supabase";
import { toVerifyBody as toBody, VAULT_PRODUCT_ID, type VerifyBody } from "./storeBody";

export { VAULT_PRODUCT_ID };
export const toVerifyBody = (p: Parameters<typeof toBody>[0], os: string = Platform.OS) => toBody(p, os);

export type VerifyResult = { ok: boolean; state?: string; error?: string };

export async function verifyOnServer(body: VerifyBody): Promise<VerifyResult> {
  const sb = getSupabase();
  if (!sb) return { ok: false, error: "Not signed in" };
  const { data, error } = await sb.functions.invoke("verify-store-purchase", { body });
  if (error) return { ok: false, error: error.message };
  return { ok: !!data?.ok, state: data?.state, error: data?.error };
}

export const storePurchasesAvailable = Platform.OS === "ios" || Platform.OS === "android";

// expo-iap is a native module: load lazily so Expo Go, web and tests don't crash.
async function iap() {
  return await import("expo-iap");
}

export async function loadVaultPrice(): Promise<string | null> {
  if (!storePurchasesAvailable) return null;
  const m = await iap();
  await m.initConnection();
  const products = await m.fetchProducts({ skus: [VAULT_PRODUCT_ID], type: "in-app" });
  const p = (products as any[] | null)?.find((x) => x.id === VAULT_PRODUCT_ID);
  return p?.displayPrice ?? null;
}

/**
 * Start the store purchase sheet. Resolves when the sheet closes; the result arrives through
 * the listener installed by `listenForPurchases`. The user id is attached to the purchase
 * (iOS appAccountToken / Android obfuscatedAccountId) so the server can tie it to this account.
 */
export async function buyVault(userId: string): Promise<void> {
  const m = await iap();
  await m.initConnection();
  await m.requestPurchase({
    type: "in-app",
    request: {
      apple: { sku: VAULT_PRODUCT_ID, appAccountToken: userId },
      google: { skus: [VAULT_PRODUCT_ID], obfuscatedAccountId: userId },
    },
  });
}

/** Verify one store purchase on the server, and finish it only if the server accepted it. */
export async function handlePurchase(purchase: any): Promise<VerifyResult> {
  const body = toVerifyBody(purchase);
  if (!body) return { ok: false, error: "Not a Lyfos Vault purchase" };
  const result = await verifyOnServer(body);
  if (result.ok) {
    const m = await iap();
    await m.finishTransaction({ purchase, isConsumable: false });
  }
  return result;
}

/** Subscribe to purchase updates; returns an unsubscribe function. */
export async function listenForPurchases(
  onResult: (r: VerifyResult) => void,
  onError: (message: string, cancelled: boolean) => void,
): Promise<() => void> {
  const m = await iap();
  await m.initConnection();
  const a = m.purchaseUpdatedListener(async (purchase: any) => { onResult(await handlePurchase(purchase)); });
  const b = m.purchaseErrorListener((e: any) => {
    onError(e?.message ?? "Purchase failed", e?.code === "user-cancelled" || e?.code === "E_USER_CANCELLED");
  });
  return () => { a.remove(); b.remove(); };
}

/** "Restore purchases": re-verify every Lyfos purchase this store account owns. */
export async function restorePurchases(): Promise<{ restored: number; failed: number }> {
  const m = await iap();
  await m.initConnection();
  const owned = ((await m.getAvailablePurchases()) as any[] | null) ?? [];
  let restored = 0, failed = 0;
  for (const p of owned) {
    if (p.productId !== VAULT_PRODUCT_ID) continue;
    const r = await handlePurchase(p);
    r.ok ? restored++ : failed++;
  }
  return { restored, failed };
}
