// Unlock (keys v2): opens the vault key held behind Face ID or the passcode. The system prompt comes from
// the keystore read itself (keyService.unlockVaultKey); this screen only starts it and explains the result.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, useWindowDimensions, Animated } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";

import { KitIllustration } from "../src/components/KitIllustration";
import { PrimaryButton, Txt, tap, success, warn, useReducedMotion } from "../src/ui";
import { gutterFor } from "../src/theme";
import { useTheme } from "../src/ThemeContext";
import { unlockVaultKey } from "../src/lib/keys/keyService";
import { ensureUnlocked, nextRetry, initialRetry, showsFailureLine, type RetryState, type UnlockOutcome } from "../src/lib/keys/unlockGate";

export default function UnlockV2Screen() {
  const { c, statusBar, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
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
      <Animated.View style={{ flex: 1, opacity: fade, paddingTop: insets.top + 56, paddingHorizontal: gutter, paddingBottom: insets.bottom + 24 }}>
        <Txt variant="title1" accessibilityRole="header">Unlock Lyfos</Txt>
        <Text style={[st.lead, { color: c.text }]}>Use Face ID or your passcode to open your vault.</Text>
        <View style={{ flex: 1, minHeight: 16 }} />
        <View style={{ alignItems: "center" }}><KitIllustration c={c} w={260} glow={isDark} /></View>
        <View style={{ flex: 1, minHeight: 16 }} />
        <View accessibilityLiveRegion="polite" style={st.errBox}>
          {failed ? <Text style={[st.err, { color: c.red }]}>That didn't work. Try again.</Text> : null}
        </View>
        <PrimaryButton label="Unlock" busy={busy} busyLabel="Unlocking…" onPress={() => { tap(); void attempt(); }} />
        {retry.offerRecovery ? (
          <Pressable onPress={() => { tap(); router.push("/restore" as any); }} style={st.link} hitSlop={8} accessibilityRole="link">
            <Text style={[st.linkText, { color: c.green }]}>Use your Recovery Page instead</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  lead: { fontSize: 18, lineHeight: 26, fontWeight: "500", marginTop: 12 },
  errBox: { minHeight: 28, marginBottom: 8 },
  err: { fontSize: 17, lineHeight: 24, fontWeight: "500", textAlign: "center" },
  link: { alignSelf: "center", minHeight: 52, justifyContent: "center", paddingHorizontal: 12, marginTop: 8 },
  linkText: { fontSize: 17, fontWeight: "500" },
});
