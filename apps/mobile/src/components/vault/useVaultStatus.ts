// Is the signed-in vault able to sync right now?
//
// AppContext does not expose a sync state yet. Until it does, this hook (a)
// honours `syncState` / `syncError` if AppContext ever adds them and (b) falls
// back to a light reachability probe of the Supabase host while signed in.
// Local-only vaults (no session) are never offline: there is nothing to sync.

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import Constants from "expo-constants";
import { useApp } from "../../AppContext";

const extra = (Constants?.expoConfig?.extra ?? (Constants as any)?.manifestExtra ?? {}) as any;
const HOST: string = extra.SUPABASE_URL ?? "";

async function reachable(): Promise<boolean> {
  if (!HOST) return true;
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = setTimeout(() => ctl?.abort(), 5000);
  try {
    await fetch(`${HOST}/auth/v1/health`, { method: "GET", signal: ctl?.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function useVaultStatus() {
  const app = useApp() as any;
  const signedIn = Boolean(app.session);
  const [offline, setOffline] = useState(false);
  const alive = useRef(true);

  const probe = useCallback(async () => {
    if (!signedIn) { setOffline(false); return; }
    const ok = await reachable();
    if (alive.current) setOffline(!ok);
  }, [signedIn]);

  useEffect(() => {
    alive.current = true;
    probe();
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") probe(); });
    return () => { alive.current = false; sub.remove(); };
  }, [probe]);

  const ctxState: string | undefined = app.syncState;
  const syncError = signedIn && (ctxState === "error" || app.syncError === true);
  return {
    offline: signedIn && (ctxState === "offline" || offline),
    syncError,
    retry: async () => { await app.retrySync?.(); await probe(); }
  };
}
