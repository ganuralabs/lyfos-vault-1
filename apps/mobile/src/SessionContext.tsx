// Session + entitlements, independent of the vault.
//
// Holds the Supabase session, the subscription and the entitlements derived
// from it. Mounted above AppProvider so the vault half of the app can read the
// session from here via useSession().

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Session } from "@supabase/supabase-js";

import { ensureDeviceToken } from "./lib/deviceStore";
import { registerOrTouchDevice } from "./lib/devices";
import { getSession, onAuthStateChange, signOut as authSignOut, appendServerAuditEvent, isSupabaseConfigured } from "./lib/auth";
import { fetchMySubscription } from "./lib/billing";
import { entitlementsFor } from "./lib/plans";
import { useEntitlementRefresh } from "./lib/entitlementRefresh";

export interface SessionContextValue {
  session: Session | null;
  sessionLoaded: boolean;
  signOut: () => Promise<void>;
  subscription: any | null;
  entitlements: ReturnType<typeof entitlementsFor>;
  refreshSubscription: () => Promise<void>;
}

const Ctx = createContext<SessionContextValue | null>(null);

export function useSession() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useSession must be used inside <SessionProvider>");
  return ctx;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(!isSupabaseConfigured());
  const [subscription, setSubscription] = useState<any | null>(null);

  // Boot: hydrate Supabase session + subscribe
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let mounted = true;
    getSession()
      .then((s) => { if (mounted) { setSession(s); setSessionLoaded(true); } })
      .catch(() => { if (mounted) setSessionLoaded(true); });
    const unsub = onAuthStateChange((next) => {
      if (!mounted) return;
      setSession(next);
      setSessionLoaded(true);
    });
    return () => { mounted = false; unsub(); };
  }, []);

  // When session arrives: register device, fetch subscription
  useEffect(() => {
    if (!session) { setSubscription(null); return; }
    let cancelled = false;
    (async () => {
      try {
        const token = await ensureDeviceToken();
        await registerOrTouchDevice({ deviceToken: token });
      } catch {}
      try {
        const sub = await fetchMySubscription();
        if (!cancelled) setSubscription(sub);
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [session?.user?.id]);

  const refreshSubscription = useCallback(async () => {
    const fresh = await fetchMySubscription().catch(() => null);
    setSubscription(fresh);
  }, []);

  // A purchase or refund on another channel (web, other device, store webhook) shows up here.
  useEntitlementRefresh(session?.user?.id, refreshSubscription);

  const signOut = useCallback(async () => {
    await appendServerAuditEvent("sign_out", {}).catch(() => {});
    await authSignOut();
    setSession(null);
    setSubscription(null);
  }, []);

  const entitlements = useMemo(() => entitlementsFor(subscription), [subscription]);

  const value = useMemo<SessionContextValue>(() => ({
    session, sessionLoaded, signOut, subscription, entitlements, refreshSubscription
  }), [session, sessionLoaded, signOut, subscription, entitlements, refreshSubscription]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
