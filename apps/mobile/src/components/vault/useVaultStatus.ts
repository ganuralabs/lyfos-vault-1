// Is the signed-in vault able to sync right now?
//
// No sync state is exposed yet, so this hook uses a light reachability probe of
// the Supabase host while signed in.
// Local-only vaults (no session) are never offline: there is nothing to sync.

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import Constants from "expo-constants";
import { useSession } from "../../SessionContext";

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
  const { session } = useSession();
  const signedIn = Boolean(session);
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

  // AppContext never exposed a sync state, so only the reachability probe drives this.
  return {
    offline: signedIn && offline,
    syncError: false,
    retry: async () => { await probe(); }
  };
}
