// Shared pieces of the "Trusted people" screens: the page frame, a load-on-focus hook, the status pill,
// the four safety words, a quiet text action. Everything reads the theme; nothing here knows about the network.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { BlurView } from "expo-blur";
import { router, useFocusEffect } from "expo-router";

import { Icon, type IconName } from "../../icons";
import { StatusPill, Txt, tap } from "../../ui";
import { gutterFor } from "../../theme";
import { useTheme } from "../../ThemeContext";
import { useSecureScreen } from "../../lib/useSecureScreen";
import { WORD_FONT_SIZE, WORD_MIN_SCALE, WORD_CARD_PAD_X, WORD_NUM_WIDTH, type Pill } from "../../lib/keys/nomineeView";

/** The page: back chevron, scrolling body, and an optional footer pinned above the home indicator. */
export function PeopleScreen({ children, footer, back = true, onBack, secure = false, backLabel = "Back" }: {
  children: React.ReactNode; footer?: React.ReactNode; back?: boolean; onBack?: () => void; secure?: boolean; backLabel?: string;
}) {
  const { c, statusBar } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);
  const { covered } = useSecureScreen(secure);
  const goBack = () => { tap(); if (onBack) onBack(); else if (router.canGoBack()) router.back(); else router.replace("/(tabs)/home" as any); };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={statusBar} />
      {/* Opaque status-bar region: the scroll view starts below it, so nothing ever scrolls under the clock. */}
      <View pointerEvents="none" style={{ height: insets.top, backgroundColor: c.bg }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: 16, paddingHorizontal: gutter, paddingBottom: (footer ? 16 : insets.bottom + 24) }}>
          {back ? (
            <Pressable onPress={goBack} hitSlop={8} accessibilityRole="button" accessibilityLabel={backLabel} style={st.back}>
              <Icon name="chevronLeft" size={22} color={c.text2} /><Text maxFontSizeMultiplier={1.3} style={[st.backText, { color: c.text2 }]}>{backLabel}</Text>
            </Pressable>
          ) : <View style={st.back} />}
          {children}
        </ScrollView>
        {footer ? <View style={{ paddingHorizontal: gutter, paddingTop: 8, paddingBottom: insets.bottom + 16 }}>{footer}</View> : null}
      </KeyboardAvoidingView>
      {secure && covered ? (
        <BlurView intensity={90} tint={statusBar === "light" ? "dark" : "light"} style={StyleSheet.absoluteFill} pointerEvents="none">
          <View style={st.cover}><Icon name="lock" size={28} color={c.text3} /></View>
        </BlurView>
      ) : null}
    </View>
  );
}

/** Runs `load` each time the screen gets focus. `data` keeps the last good result while a reload runs. */
export function useFocusLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const loadRef = useRef(load); loadRef.current = load;
  const run = useCallback(() => {
    const mine = ++seq.current;
    setLoading(true);
    loadRef.current().then((d) => { if (mine === seq.current) { setData(d); setError(null); setLoading(false); } },
      (e) => { if (mine === seq.current) { setError(e ?? new Error("failed")); setLoading(false); } });
  }, []);
  useFocusEffect(useCallback(() => { run(); return () => { seq.current++; }; }, [run]));
  return { data, setData, error, loading, reload: run };
}

export function Loading({ label }: { label: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 48 }} accessible accessibilityLabel={label} accessibilityLiveRegion="polite">
      <ActivityIndicator color={c.green} size="large" />
    </View>
  );
}

export function StatePill({ pill }: { pill: Pill }) { return <StatusPill label={pill.label} tone={pill.tone} />; }

/** A quiet, full-width text action (never a filled button). tone "danger" is red. */
export function TextAction({ label, onPress, tone = "default", disabled, busy, align = "center" }: { label: string; onPress: () => void; tone?: "default" | "danger" | "accent"; disabled?: boolean; busy?: boolean; align?: "center" | "start" }) {
  const { c } = useTheme();
  const color = tone === "danger" ? c.redInk : tone === "accent" ? c.green : c.text2;
  return (
    <Pressable onPress={() => { tap(); onPress(); }} disabled={disabled || busy} hitSlop={8} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      style={({ pressed }) => [st.action, { alignSelf: align === "center" ? "center" : "flex-start", marginLeft: align === "center" ? 0 : -12, opacity: pressed ? 0.5 : disabled ? 0.4 : 1 }]}>
      {busy ? <ActivityIndicator color={color} /> : <Text maxFontSizeMultiplier={1.3} style={[st.actionText, { color }]}>{label}</Text>}
    </Pressable>
  );
}

/** A soft disc with one icon: the quiet illustration for empty and success states. */
export function SoftDisc({ icon, size = 112, tone = "green" }: { icon: IconName; size?: number; tone?: "green" | "amber" }) {
  const { c } = useTheme();
  const bg = tone === "amber" ? c.amberSoft : c.greenSoft;
  const fg = tone === "amber" ? c.amber : c.green;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
      <Icon name={icon} size={Math.round(size * 0.42)} color={fg} strokeWidth={1.5} />
    </View>
  );
}

/** The four safety words, large, one per line, numbered. Read aloud as a sentence for screen readers. */
export function SafetyWords({ words }: { words: string[] }) {
  const { c } = useTheme();
  return (
    <View accessible accessibilityLabel={`The four words are ${words.join(", ")}`} style={[st.words, { backgroundColor: c.surface, borderColor: c.hairline }]}>
      {words.map((w, i) => (
        <View key={i} style={[st.wordRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hairline }]}>
          <Text maxFontSizeMultiplier={1.2} style={[st.wordNum, { color: c.text3 }]}>{i + 1}</Text>
          <Text maxFontSizeMultiplier={1.2} style={[st.word, { color: c.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={WORD_MIN_SCALE}>{w}</Text>
        </View>
      ))}
    </View>
  );
}

/** Lead line under a title. 18 pt, the same as Restore. */
export function Lead({ children, style }: { children: React.ReactNode; style?: any }) {
  const { c } = useTheme();
  return <Text maxFontSizeMultiplier={1.4} style={[st.lead, { color: c.text }, style]}>{children}</Text>;
}
export function Quiet({ children, style, live }: { children: React.ReactNode; style?: any; live?: boolean }) {
  const { c } = useTheme();
  return <Text maxFontSizeMultiplier={1.4} accessibilityLiveRegion={live ? "polite" : undefined} style={[st.body, { color: c.text3 }, style]}>{children}</Text>;
}
export function ErrorLine({ text }: { text: string }) {
  const { c } = useTheme();
  return <View accessibilityLiveRegion="polite" style={{ minHeight: text ? 28 : 0, marginTop: text ? 12 : 0 }}>{text ? <Text maxFontSizeMultiplier={1.4} style={[st.err, { color: c.redInk }]}>{text}</Text> : null}</View>;
}
export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <Txt variant="title2" accessibilityRole="header" style={{ marginTop: 40 }}>{children}</Txt>;
}

/** Drops state set after unmount. */
export function useMounted() {
  const m = useRef(true);
  useEffect(() => () => { m.current = false; }, []);
  return m;
}

const st = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", minHeight: 48, marginBottom: 8, alignSelf: "flex-start" },
  backText: { fontSize: 17, fontWeight: "500" },
  cover: { flex: 1, alignItems: "center", justifyContent: "center" },
  action: { minHeight: 52, justifyContent: "center", paddingHorizontal: 12 },
  actionText: { fontSize: 17, fontWeight: "500" },
  words: { borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: WORD_CARD_PAD_X, paddingVertical: 6, marginTop: 20 },
  wordRow: { flexDirection: "row", alignItems: "center", minHeight: 62 },
  wordNum: { width: WORD_NUM_WIDTH, fontSize: 15, fontWeight: "500", fontVariant: ["tabular-nums"] },
  word: { flex: 1, fontSize: WORD_FONT_SIZE, lineHeight: 34, fontWeight: "600", letterSpacing: 0.2 },
  lead: { fontSize: 18, lineHeight: 26, fontWeight: "500", marginTop: 12 },
  body: { fontSize: 17, lineHeight: 24, marginTop: 12 },
  err: { fontSize: 17, lineHeight: 24, fontWeight: "500" },
});
