// Server-side calls to Apple's App Store Server API and Google's Play Developer API.
// Credentials come from edge-function secrets (names below); values never live in the repo.
//   APPLE_IAP_KEY_ID, APPLE_IAP_ISSUER_ID, APPLE_IAP_PRIVATE_KEY (PKCS8 .p8 contents), APPLE_BUNDLE_ID
//   GOOGLE_PLAY_SERVICE_ACCOUNT_JSON, GOOGLE_PLAY_PACKAGE_NAME

import { decodeJwsPayload, type AppleTx, type GoogleProductPurchase } from "./store.ts";

// @ts-ignore Deno
const env = (k: string) => Deno.env.get(k) ?? "";

const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === "string" ? new TextEncoder().encode(b) : b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = ""; for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const pemToDer = (pem: string) => {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
};

async function appleJwt(): Promise<string> {
  const header = { alg: "ES256", kid: env("APPLE_IAP_KEY_ID"), typ: "JWT" };
  const now = Math.floor(Date.now() / 1000);
  const payload = { iss: env("APPLE_IAP_ISSUER_ID"), iat: now, exp: now + 300, aud: "appstoreconnect-v1", bid: env("APPLE_BUNDLE_ID") };
  const data = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  // @ts-ignore Deno / WebCrypto
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(env("APPLE_IAP_PRIVATE_KEY")), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  // @ts-ignore
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(data));
  return `${data}.${b64url(sig)}`;
}

/** Fetch a transaction straight from Apple. Tries production, then sandbox (Apple's documented fallback). */
export async function fetchAppleTransaction(transactionId: string): Promise<AppleTx> {
  const jwt = await appleJwt();
  for (const host of ["api.storekit.itunes.apple.com", "api.storekit-sandbox.itunes.apple.com"]) {
    const res = await fetch(`https://${host}/inApps/v1/transactions/${encodeURIComponent(transactionId)}`, {
      headers: { authorization: `Bearer ${jwt}` },
    });
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`apple ${res.status}`);
    const body = await res.json();
    return decodeJwsPayload<AppleTx>(body.signedTransactionInfo);
  }
  throw new Error("apple: transaction not found");
}

async function googleAccessToken(): Promise<string> {
  const sa = JSON.parse(env("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON"));
  const now = Math.floor(Date.now() / 1000);
  const data = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify({
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/androidpublisher",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 300,
  }))}`;
  // @ts-ignore
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(sa.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  // @ts-ignore
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(data));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${data}.${b64url(sig)}` }),
  });
  if (!res.ok) throw new Error(`google token ${res.status}`);
  return (await res.json()).access_token as string;
}

export async function fetchGooglePurchase(productId: string, token: string): Promise<GoogleProductPurchase> {
  const pkg = env("GOOGLE_PLAY_PACKAGE_NAME");
  const at = await googleAccessToken();
  const res = await fetch(
    `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${pkg}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}`,
    { headers: { authorization: `Bearer ${at}` } },
  );
  if (!res.ok) throw new Error(`google ${res.status}`);
  return await res.json();
}

/** Play requires acknowledging within 3 days or the purchase is refunded automatically. */
export async function acknowledgeGooglePurchase(productId: string, token: string): Promise<void> {
  const pkg = env("GOOGLE_PLAY_PACKAGE_NAME");
  const at = await googleAccessToken();
  const res = await fetch(
    `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${pkg}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}:acknowledge`,
    { method: "POST", headers: { authorization: `Bearer ${at}`, "content-type": "application/json" }, body: "{}" },
  );
  if (!res.ok) throw new Error(`google ack ${res.status}`);
}
