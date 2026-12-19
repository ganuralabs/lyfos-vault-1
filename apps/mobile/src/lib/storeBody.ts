// Pure helpers (no React Native imports) so they run under plain Node tests.

export const VAULT_PRODUCT_ID = "in.ganura.lyfos.vault";

export type VerifyBody =
  | { platform: "apple"; transactionId: string }
  | { platform: "google"; productId: string; purchaseToken: string };

type AnyPurchase = {
  productId?: string | null;
  transactionId?: string | null;
  purchaseToken?: string | null;
  originalTransactionIdentifierIOS?: string | null;
  purchaseStateAndroid?: number | null;
};

/** Pure: turn a store purchase into the body our server function expects, or null if it is not ours. */
export function toVerifyBody(p: AnyPurchase, os: string): VerifyBody | null {
  if (p.productId !== VAULT_PRODUCT_ID) return null;
  if (os === "ios") {
    const id = p.originalTransactionIdentifierIOS || p.transactionId;
    return id ? { platform: "apple", transactionId: id } : null;
  }
  if (os === "android") {
    return p.purchaseToken ? { platform: "google", productId: p.productId, purchaseToken: p.purchaseToken } : null;
  }
  return null;
}

