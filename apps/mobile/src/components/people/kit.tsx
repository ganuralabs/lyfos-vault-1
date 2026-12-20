// Shared pieces of the "Trusted people" screens: the page frame, a load-on-focus hook, the status pill,
// the four safety words, a quiet text action. Everything reads the theme; nothing here knows about the network.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Seal, Spinner } from "../Seal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { BlurView } from "expo-blur";
import { router, useFocusEffect } from "expo-router";

import { Icon } from "../../icons";
import { Press, StatusPill, Txt, tap } from "../../ui";
import { gutterFor, layout, radii, type } from "../../theme";
import { useTheme } from "../../ThemeContext";
import { useSecureScreen } from "../../lib/useSecureScreen";
import { WORD_FONT_SIZE, WORD_MIN_SCALE, WORD_CARD_PAD_X, WORD_NUM_WIDTH, type Pill } from "../../lib/keys/nomineeView";

/** The page: a 44 pt header row with a bare chevron, scrolling body, and an optional footer pinned above the home indicator.
 *  Every people screen is a full-screen push (never a sheet), so the whole flow reads as one presentation. */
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
      {/* Opaque status-bar region and header row on the page background: nothing scrolls under the clock. */}
      <View pointerEvents="none" style={{ height: insets.top, backgroundColor: c.bg }} />
      <View style={{ height: layout.header, justifyContent: "center", paddingLeft: Math.max(0, gutter - 10), backgroundColor: c.bg }}>
        {back ? (
          <Pressable onPress={goBack} hitSlop={{ top: 4, bottom: 4, left: 4, right: 12 }} accessibilityRole="button" accessibilityLabel={backLabel}
            style={({ pressed }) => [st.back, pressed && { opacity: 0.45 }]}>
            <Icon name="chevronLeft" size={24} color={c.text} />
          </Pressable>
        ) : null}
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: 8, paddingHorizontal: gutter, paddingBottom: footer ? 16 : insets.bottom + 48 }}>
          {children}
        </ScrollView>
        {footer ? <View style={{ paddingHorizontal: gutter, paddingTop: 8, paddingBottom: insets.bottom + layout.bottomInset }}>{footer}</View> : null}
      </KeyboardAvoidingView>
      {secure && covered ? (
        <BlurView intensity={90} tint={statusBar === "light" ? "dark" : "light"} style={StyleSheet.absoluteFill} pointerEvents="none">
          <View style={st.cover}><Icon name="lock" size={24} color={c.text3} /></View>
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

/** Dev only: when the `?preview=` param changes on a screen that is already open, load again. */
export function usePreviewReload(preview: unknown, reload: () => void) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (__DEV__) reload();
  }, [preview, reload]);
}

export function Loading({ label }: { label: string }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 48 }} accessible accessibilityLabel={label} accessibilityLiveRegion="polite">
      <Seal state="loading" size={72} />
    </View>
  );
}

export function StatePill({ pill }: { pill: Pill }) { return <StatusPill label={pill.label} tone={pill.tone} />; }

/** A person row: name, then relation in a fixed-width column and status (dot plus word) at a fixed x. */
export function PersonRow({ name, relation, pill, onPress, accessibilityLabel }: { name: string; relation: string; pill: Pill | null; onPress: () => void; accessibilityLabel: string }) {
  const { c } = useTheme();
  return (
    <Press onPress={onPress} scaleTo={1} focusInset accessibilityRole="button" accessibilityLabel={accessibilityLabel} pressedStyle={{ backgroundColor: c.raised }}>
      <View style={st.person}>
        <View style={{ flex: 1 }}>
          <Txt variant="bodyMedium" numberOfLines={2}>{name}</Txt>
          <View style={st.personMeta}>
            <Txt variant="caption" style={st.relCol} numberOfLines={1}>{relation}</Txt>
            {pill ? <StatePill pill={pill} /> : null}
          </View>
        </View>
        <Icon name="chevronRight" size={20} color={c.faint} style={{ marginLeft: 8 }} />
      </View>
    </Press>
  );
}

/** A quiet, full-width text action (never a filled button). tone "danger" uses the danger token. */
export function TextAction({ label, onPress, tone = "default", disabled, busy, align = "center" }: { label: string; onPress: () => void; tone?: "default" | "danger" | "accent"; disabled?: boolean; busy?: boolean; align?: "center" | "start" }) {
  const { c } = useTheme();
  const color = disabled ? c.text3 : tone === "danger" ? c.danger : tone === "accent" ? c.accent : c.text2;
  return (
    <Press onPress={onPress} disabled={disabled || busy} hitSlop={8} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      style={[st.action, { alignSelf: align === "center" ? "center" : "flex-start", marginLeft: align === "center" ? 0 : -12 }]}>
      {busy ? <Spinner color={color} /> : <Text maxFontSizeMultiplier={1.3} style={[type.bodyMedium, { color }]}>{label}</Text>}
    </Press>
  );
}

/** The four safety words in their own card: fixed 28 pt, numbered, tabular. Read aloud as a sentence for screen readers. */
export function SafetyWords({ words }: { words: string[] }) {
  const { c } = useTheme();
  return (
    <View accessible accessibilityLabel={`The four words are ${words.join(", ")}`} style={[st.words, { backgroundColor: c.surface, borderColor: c.hairline }]}>
      {words.map((w, i) => (
        <View key={i} style={[st.wordRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hairline }]}>
          <Text maxFontSizeMultiplier={1.2} style={[type.bodyMedium, st.wordNum, { color: c.text3 }]}>{i + 1}</Text>
          <Text maxFontSizeMultiplier={1.2} style={[st.word, { color: c.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={WORD_MIN_SCALE}>{w}</Text>
        </View>
      ))}
    </View>
  );
}

/** The one paragraph under a title: body 17/24, text2. */
export function Lead({ children, style }: { children: React.ReactNode; style?: any }) {
  return <Txt variant="body" style={[{ marginTop: 12 }, style]}>{children}</Txt>;
}
/** Secondary text. `small` is a 13/18 caption note. */
export function Quiet({ children, style, live, small }: { children: React.ReactNode; style?: any; live?: boolean; small?: boolean }) {
  const { c } = useTheme();
  return <Txt variant={small ? "caption" : "body"} accessibilityLiveRegion={live ? "polite" : undefined} style={[{ marginTop: small ? 8 : 12, color: small ? c.text3 : c.text2 }, style]}>{children}</Txt>;
}
export function ErrorLine({ text }: { text: string }) {
  const { c } = useTheme();
  return <View accessibilityLiveRegion="polite" style={{ minHeight: text ? 28 : 0, marginTop: text ? 12 : 0 }}>{text ? <Txt variant="bodyMedium" style={{ color: c.danger }}>{text}</Txt> : null}</View>;
}
/** Section heading inside a screen: `heading`, 32 above. */
export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <Txt variant="heading" accessibilityRole="header" style={{ marginTop: layout.sectionGap }}>{children}</Txt>;
}

/** Drops state set after unmount. */
export function useMounted() {
  const m = useRef(true);
  useEffect(() => () => { m.current = false; }, []);
  return m;
}

const st = StyleSheet.create({
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  cover: { flex: 1, alignItems: "center", justifyContent: "center" },
  action: { minHeight: layout.textButton + 8, justifyContent: "center", paddingHorizontal: 12 },
  words: { borderRadius: radii.card, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: WORD_CARD_PAD_X, paddingVertical: 4, marginTop: 16 },
  wordRow: { flexDirection: "row", alignItems: "center", minHeight: 60 },
  wordNum: { width: WORD_NUM_WIDTH, fontVariant: ["tabular-nums"] },
  word: { flex: 1, fontSize: WORD_FONT_SIZE, lineHeight: 34, fontWeight: "600", letterSpacing: 0 },
  person: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, minHeight: layout.rowList + 8 },
  personMeta: { flexDirection: "row", alignItems: "center", marginTop: 2 },
  relCol: { minWidth: 64, marginRight: 8 },
});
