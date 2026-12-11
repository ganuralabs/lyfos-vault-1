// Ganura Account: "Continue with Google", one sign-in for Ganura Labs apps.
// The browser goes to accounts.ganuralabs.com, comes back with ?ga_code=,
// and /api/ganura-login turns that into a normal Supabase session.

import { getSupabase } from "./supabaseClient.js";

const ACCOUNTS = "https://accounts.ganuralabs.com";
const PRODUCT = "lyfos";
const ERROR_KEY = "lyfos-ganura-error";

let enabledPromise = null;

export function isGanuraAccountEnabled() {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (!enabledPromise) {
    enabledPromise = fetch("/api/ganura-login", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((d) => d.enabled === true)
      .catch(() => false);
  }
  return enabledPromise;
}

export function startGanuraSignIn({ switchAccount = false } = {}) {
  const back = `${window.location.origin}${window.location.pathname}`;
  const url = `${ACCOUNTS}/login?product=${PRODUCT}&return=${encodeURIComponent(back)}${switchAccount ? "&switch=1" : ""}`;
  window.location.assign(url);
}

export function takeGanuraError() {
  try {
    const message = window.sessionStorage.getItem(ERROR_KEY);
    if (message) window.sessionStorage.removeItem(ERROR_KEY);
    return message || "";
  } catch {
    return "";
  }
}

// Call once on page load. Finishes a Google sign-in if we just came back with ?ga_code=.
export async function completeGanuraReturn() {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const code = params.get("ga_code");
  if (!code) return null;

  params.delete("ga_code");
  const rest = params.toString();
  window.history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);

  try {
    const sb = getSupabase();
    if (!sb) throw new Error("Sign-in is not configured on this deployment.");
    const response = await fetch("/api/ganura-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.tokenHash) throw new Error(data.error || "Google sign-in failed. Please try again.");

    let result = await sb.auth.verifyOtp({ token_hash: data.tokenHash, type: "email" });
    if (result.error) result = await sb.auth.verifyOtp({ token_hash: data.tokenHash, type: "magiclink" });
    if (result.error) throw result.error;
    return result.data?.session ?? null;
  } catch (error) {
    try { window.sessionStorage.setItem(ERROR_KEY, error?.message || "Google sign-in failed. Please try again."); } catch {}
    return null;
  }
}
