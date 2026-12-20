// Unlock (keys v2): opens the vault key held behind Face ID or the passcode. The system prompt comes from
// the keystore read itself (keyService.unlockVaultKey); this screen only starts it and explains the result.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, StyleSheet, useWindowDimensions, Animated } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";

import { Seal } from "../src/components/Seal";
import { Button, Txt, tap, success, warn, useReducedMotion } from "../src/ui";
import { gutterFor } from "../src/theme";
import { useTheme } from "../src/ThemeContext";
import { unlockVaultKey } from "../src/lib/keys/keyService";
import { ensureUnlocked, nextRetry, initialRetry, showsFailureLine, type RetryState, type UnlockOutcome } from "../src/lib/keys/unlockGate";

export default function UnlockV2Screen() {
  const { c, statusBar } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const ring = height < 700 ? 112 : 168;
  const gutter = gutterFor(width);
  const reduced = useReducedMotion();

  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<UnlockOutcome | null>(null);
  const [retry, setRetry] = useState<RetryState>(initialRetry);
  const running = useRef(false);
  const auto = useRef(false);
  const fade = useRef(new Animated.Value(reduced ? 1 : 0)).current;

  useEffect(() => {
    if (reduced) { fade.setValue(1); return; }
    Animated.timing(fade, { toValue: 1, duration: 240, useNativeDriver: true }).start();
  }, [reduced, fade]);

  const attempt = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    const o = await ensureUnlocked({ unlock: unlockVaultKey });
    running.current = false;
    setBusy(false);
    setOutcome(o);
    if (o === "unlocked") {
      success();
      if (router.canGoBack()) router.back(); else router.replace("/(tabs)/home");
      return;
    }
    if (o !== "cancelled") warn();
    setRetry((s) => nextRetry(s, o));
  }, []);

  // Prompt once when the screen opens.
  useEffect(() => {
    if (auto.current) return;
    auto.current = true;
    void attempt();
  }, [attempt]);

  const failed = showsFailureLine(outcome);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={statusBar} />
      <Animated.View style={{ flex: 1, opacity: fade, paddingTop: insets.top + 56, paddingHorizontal: gutter, paddingBottom: insets.bottom + 16 }}>
        <Txt variant="title" accessibilityRole="header">Unlock Lyfos</Txt>
        <Txt variant="body" style={{ color: c.text2, marginTop: 4 }}>Use Face ID or your passcode to open your vault.</Txt>
        <View style={{ flex: 1, minHeight: 16 }} />
        <View style={{ alignItems: "center" }}><Seal state={busy ? "loading" : failed ? "error" : "idle"} size={ring} /></View>
        <View style={{ flex: 1, minHeight: 16 }} />
        <View accessibilityLiveRegion="polite" style={st.errBox}>
          {failed ? <Txt variant="body" style={{ color: c.danger, textAlign: "center" }}>That didn't work. Try again.</Txt> : null}
        </View>
        <Button label="Unlock" busy={busy} busyLabel="Unlocking" onPress={() => { void attempt(); }} />
        {retry.offerRecovery ? (
          <Button variant="text" label="Use your recovery page instead" onPress={() => router.push("/restore" as any)} style={{ alignSelf: "center", marginTop: 4 }} />
        ) : null}
      </Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  errBox: { minHeight: 28, marginBottom: 8 }
});
