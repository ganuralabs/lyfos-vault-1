// Keeps the in-app entitlement fresh when a purchase/refund lands on another channel
// (web, other device, store webhook). Refreshes when the app returns to the foreground and
// when Supabase realtime reports a change to this user's row in `subscriptions`.

import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { getSupabase } from "./supabase";

export function useEntitlementRefresh(userId: string | null | undefined, refresh: () => Promise<void> | void) {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    if (!userId) return;
    const run = () => { Promise.resolve(refreshRef.current()).catch(() => {}); };

    const sub = AppState.addEventListener("change", (s) => { if (s === "active") run(); });

    const sb = getSupabase();
    const channel = sb
      ?.channel(`entitlement:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "subscriptions", filter: `user_id=eq.${userId}` }, run)
      .subscribe();

    return () => {
      sub.remove();
      if (sb && channel) sb.removeChannel(channel);
    };
  }, [userId]);
}
