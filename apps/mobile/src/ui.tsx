// Shared UI primitives — Heirloom design system.
// Every screen composes these, so restyling here restyles the app.

import React, { useCallback, useState } from "react";
import {
  Pressable, PressableProps, Text, TextInput, TextProps, View, ViewStyle, TextStyle,
  StyleSheet, ActivityIndicator, Switch, Platform
} from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { router, useFocusEffect } from "expo-router";
import { colors, radii, typography, shadow, stateTone, AreaState } from "./theme";
import { Icon, IconName } from "./icons";

// Dynamic Type: let text grow with the user's setting, but cap it so fixed
// chrome (tab bar, chips, buttons) doesn't break. Callers can override.
export const FONT_CAP = 1.3;
export const TITLE_CAP = 1.15;

/** hitSlop that grows a w x h control to at least 44 x 44 pt. */
export function hitSlop44(w: number, h: number) {
  const x = Math.max(0, Math.ceil((44 - w) / 2));
  const y = Math.max(0, Math.ceil((44 - h) / 2));
  return { top: y, bottom: y, left: x, right: x };
}

export { useReducedMotion };

/** True while this screen is the focused one (stops loops on background screens). */
export function useScreenFocused() {
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  return focused;
}

type TextComponentProps = TextProps & { style?: TextStyle | TextStyle[] | any };

export const tap = () => Haptics.selectionAsync().catch(() => {});
export const thud = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
export const success = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
export const warn = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});

// ── Layout ─────────────────────────────────────────────────────────

export function Screen({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[s.screen, style]}>{children}</View>;
}

// ── Type ───────────────────────────────────────────────────────────

export function Eyebrow({ children, style, ...rest }: TextComponentProps) {
  const text = React.Children.toArray(children).join("").toUpperCase();
  return <Text maxFontSizeMultiplier={FONT_CAP} style={[s.eyebrow, style]} {...rest}>{text}</Text>;
}
export function Display({ children, style, ...rest }: TextComponentProps) {
  return <Text maxFontSizeMultiplier={TITLE_CAP} style={[s.display, style]} {...rest}>{children}</Text>;
}
export function H1({ children, style, ...rest }: TextComponentProps) {
  return <Text maxFontSizeMultiplier={TITLE_CAP} style={[s.h1, style]} {...rest}>{children}</Text>;
}
export function H2({ children, style, ...rest }: TextComponentProps) {
  return <Text maxFontSizeMultiplier={TITLE_CAP} style={[s.h2, style]} {...rest}>{children}</Text>;
}
export function H3({ children, style, ...rest }: TextComponentProps) {
  return <Text maxFontSizeMultiplier={FONT_CAP} style={[s.h3, style]} {...rest}>{children}</Text>;
}
export function Body({ children, style, ...rest }: TextComponentProps) {
  return <Text maxFontSizeMultiplier={FONT_CAP} style={[s.body, style]} {...rest}>{children}</Text>;
}
export function Footnote({ children, style, ...rest }: TextComponentProps) {
  return <Text maxFontSizeMultiplier={FONT_CAP} style={[s.foot, style]} {...rest}>{children}</Text>;
}

// ── Press feedback ────────────────────────────────────────────────

const APressable = Animated.createAnimatedComponent(Pressable);

/** Pressable that settles down slightly on touch, like a physical key. */
export function Press({ children, style, scaleTo = 0.975, haptic = true, onPress, ...rest }: PressableProps & { style?: any; scaleTo?: number; haptic?: boolean; children: React.ReactNode }) {
  const sc = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: sc.value }] }));
  return (
    <APressable
      {...rest}
      onPressIn={(e) => { sc.value = withSpring(scaleTo, { damping: 20, stiffness: 420 }); rest.onPressIn?.(e); }}
      onPressOut={(e) => { sc.value = withSpring(1, { damping: 16, stiffness: 300 }); rest.onPressOut?.(e); }}
      onPress={(e) => { if (haptic) tap(); onPress?.(e); }}
      style={[style, a]}
    >
      {children}
    </APressable>
  );
}

// ── Buttons ───────────────────────────────────────────────────────

export function PrimaryButton({ onPress, disabled, busy, label, style, icon, tone = "ink" }: { onPress: () => void; disabled?: boolean; busy?: boolean; label: string; style?: ViewStyle; icon?: IconName; tone?: "ink" | "light" }) {
  const light = tone === "light";
  // Disabled = a quiet field-coloured button, never a faded one. Busy keeps its full fill.
  const off = !!disabled && !busy;
  const offText = light ? colors.nightText3 : colors.text3;
  return (
    <Press onPress={onPress} disabled={disabled || busy} style={[s.btnPrimary, light && { backgroundColor: colors.nightText }, off && (light ? s.btnOffNight : s.btnOffPaper), style]}>
      {busy ? <ActivityIndicator color={light ? colors.night : "#fff"} /> : (
        <View style={s.row}>
          {icon ? <Icon name={icon} size={18} color={off ? offText : light ? colors.night : "#fff"} style={{ marginRight: 8 }} /> : null}
          <Text maxFontSizeMultiplier={FONT_CAP} style={[s.btnPrimaryText, light && { color: colors.night }, off && { color: offText }]}>{label}</Text>
        </View>
      )}
    </Press>
  );
}

export function SecondaryButton({ onPress, disabled, label, style, icon }: { onPress: () => void; disabled?: boolean; label: string; style?: ViewStyle; icon?: IconName }) {
  return (
    <Press onPress={onPress} disabled={disabled} style={[s.btnSecondary, disabled && s.btnDisabled, style]}>
      <View style={s.row}>
        {icon ? <Icon name={icon} size={17} color={colors.text} style={{ marginRight: 8 }} /> : null}
        <Text maxFontSizeMultiplier={FONT_CAP} style={s.btnSecondaryText}>{label}</Text>
      </View>
    </Press>
  );
}

export function DangerButton({ onPress, busy, label }: { onPress: () => void; busy?: boolean; label: string }) {
  return (
    <Press onPress={onPress} disabled={busy} style={[s.btnDanger, busy && s.btnDisabled]}>
      {busy ? <ActivityIndicator color={colors.red} /> : <Text maxFontSizeMultiplier={FONT_CAP} style={[s.btnPrimaryText, { color: colors.red }]}>{label}</Text>}
    </Press>
  );
}

export function LinkText({ onPress, children, style }: { onPress: () => void; children: React.ReactNode; style?: TextStyle }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }} accessibilityRole="link">
      {({ pressed }) => <Text maxFontSizeMultiplier={FONT_CAP} style={[s.link, pressed && { opacity: 0.5 }, style]}>{children}</Text>}
    </Pressable>
  );
}

/** Round glass-ish icon button used in headers. */
export function IconButton({ name, onPress, size = 40, tone = "paper", label }: { name: IconName; onPress: () => void; size?: number; tone?: "paper" | "ink" | "night"; label?: string }) {
  const bg = tone === "ink" ? colors.inkBtn : tone === "night" ? colors.nightField : colors.surface;
  const fg = tone === "ink" ? "#fff" : tone === "night" ? colors.nightText : colors.text;
  return (
    <Press onPress={onPress} accessibilityLabel={label} scaleTo={0.92}
      style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center" },
        tone === "paper" && { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, ...shadow.card }]}>
      <Icon name={name} size={Math.round(size * 0.45)} color={fg} />
    </Press>
  );
}

// ── Navigation chrome ─────────────────────────────────────────────

/** Stack header: back chevron, centred small title, optional trailing slot. */
export function NavBar({ title, back = true, onBack, trailing, backLabel }: { title?: string; back?: boolean; onBack?: () => void; trailing?: React.ReactNode; backLabel?: string }) {
  return (
    <View style={s.navbar}>
      <View style={{ width: 88, alignItems: "flex-start" }}>
        {back ? (
          <Pressable hitSlop={{ top: 12, bottom: 12, left: 12, right: 16 }} accessibilityRole="button" accessibilityLabel={backLabel ? `Back, ${backLabel}` : "Back"} onPress={() => { tap(); onBack ? onBack() : router.back(); }} style={({ pressed }) => [s.row, { minHeight: 44, minWidth: 44 }, pressed && { opacity: 0.45 }]}>
            <Icon name="chevronLeft" size={22} color={colors.text} />
            {backLabel ? <Text maxFontSizeMultiplier={FONT_CAP} style={{ fontSize: 16, color: colors.text, marginLeft: 2, letterSpacing: -0.3 }}>{backLabel}</Text> : null}
          </Pressable>
        ) : null}
      </View>
      <Text maxFontSizeMultiplier={FONT_CAP} style={s.navTitle} numberOfLines={1}>{title}</Text>
      <View style={{ width: 88, alignItems: "flex-end" }}>{trailing}</View>
    </View>
  );
}

// ── Inputs ────────────────────────────────────────────────────────

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 16 }}>
      <Text maxFontSizeMultiplier={FONT_CAP} style={s.fieldLabel}>{label}</Text>
      {children}
      {hint ? <Text maxFontSizeMultiplier={FONT_CAP} style={s.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

export function Input(props: React.ComponentProps<typeof TextInput>) {
  const [focus, setFocus] = useState(false);
  return (
    <TextInput
      maxFontSizeMultiplier={FONT_CAP}
      placeholderTextColor={colors.text3}
      selectionColor={colors.green}
      {...props}
      onFocus={(e) => { setFocus(true); props.onFocus?.(e); }}
      onBlur={(e) => { setFocus(false); props.onBlur?.(e); }}
      style={[s.input, focus && s.inputFocus, props.style]}
    />
  );
}

// ── Surfaces ──────────────────────────────────────────────────────

export function Card({ children, tone, style, padded = true }: { children: React.ReactNode; tone?: "default" | "amber" | "danger" | "success"; style?: ViewStyle | ViewStyle[] | any; padded?: boolean }) {
  const toneStyle = {
    default: null,
    amber:   s.cardAmber,
    danger:  s.cardDanger,
    success: s.cardSuccess
  }[tone ?? "default"];
  return <View style={[s.card, !padded && { padding: 0 }, toneStyle, style]}>{children}</View>;
}

/** Grouped list container (iOS inset-grouped style, warmer). */
export function Group({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={[s.group, style]}>
      {items.map((child, i) => (
        <View key={i}>
          {child}
          {i < items.length - 1 ? <View style={s.groupDivider} /> : null}
        </View>
      ))}
    </View>
  );
}

export function GroupLabel({ children, style }: { children: React.ReactNode; style?: TextStyle }) {
  return <Text maxFontSizeMultiplier={FONT_CAP} style={[s.groupLabel, style]}>{String(children).toUpperCase()}</Text>;
}

export function Row({ icon, iconTint, title, subtitle, value, onPress, chevron = true, trailing, destructive }: {
  icon?: IconName; iconTint?: string; title: string; subtitle?: string; value?: string; onPress?: () => void; chevron?: boolean; trailing?: React.ReactNode; destructive?: boolean;
}) {
  const content = (
    <View style={s.rowItem}>
      {icon ? (
        <View style={[s.rowIcon, { backgroundColor: (iconTint ?? colors.text) + "14" }]}>
          <Icon name={icon} size={17} color={iconTint ?? colors.text} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text maxFontSizeMultiplier={FONT_CAP} style={[s.rowTitle, destructive && { color: colors.red }]} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text maxFontSizeMultiplier={FONT_CAP} style={s.rowSub} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {value ? <Text maxFontSizeMultiplier={FONT_CAP} style={s.rowValue} numberOfLines={1}>{value}</Text> : null}
      {trailing}
      {onPress && chevron ? <Icon name="chevronRight" size={16} color={colors.text4} style={{ marginLeft: 6 }} /> : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => pressed && { backgroundColor: colors.bgDeep }}>
      {content}
    </Pressable>
  );
}

export function ToggleRow({ title, subtitle, value, onValueChange, icon, iconTint }: { title: string; subtitle?: string; value: boolean; onValueChange: (v: boolean) => void; icon?: IconName; iconTint?: string }) {
  return (
    <Row icon={icon} iconTint={iconTint} title={title} subtitle={subtitle} chevron={false}
      trailing={<Switch value={value} onValueChange={(v) => { thud(); onValueChange(v); }} trackColor={{ true: colors.green, false: colors.bgDeep }} ios_backgroundColor={colors.bgDeep} />} />
  );
}

export function Divider({ space = 16 }: { space?: number }) {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.hairline, marginVertical: space }} />;
}

export function StatusPill({ label, tone }: { label: string; tone: "amber" | "green" | "red" | "neutral" }) {
  const palette = {
    amber:   { bg: colors.amberSoft,     fg: colors.amberInk },
    green:   { bg: colors.greenSoft,     fg: colors.greenInk },
    red:     { bg: colors.redSoft,       fg: colors.redInk   },
    neutral: { bg: "rgba(23,21,15,0.06)", fg: colors.text2    }
  }[tone];
  return (
    <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", paddingHorizontal: 9, paddingVertical: 3, borderRadius: radii.pill, backgroundColor: palette.bg }}>
      <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: palette.fg, marginRight: 6 }} />
      <Text maxFontSizeMultiplier={FONT_CAP} style={{ fontSize: 12, fontWeight: "600", letterSpacing: -0.1, color: palette.fg }}>{label}</Text>
    </View>
  );
}

export function StateDot({ state, size = 8 }: { state: AreaState; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: stateTone[state].fg }} />;
}

/** Fades content in once — used for staged screen reveals. */
export function Reveal({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: any }) {
  const reduced = useReducedMotion();
  const o = useSharedValue(reduced ? 1 : 0);
  const y = useSharedValue(reduced ? 0 : 10);
  React.useEffect(() => {
    if (reduced) { o.value = 1; y.value = 0; return; }
    const t = setTimeout(() => {
      o.value = withTiming(1, { duration: 420 });
      y.value = withSpring(0, { damping: 18, stiffness: 140 });
    }, delay);
    return () => clearTimeout(t);
  }, [reduced]);
  const a = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }] }));
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  row: { flexDirection: "row", alignItems: "center" },
  eyebrow: { ...typography.caption, color: colors.text3, marginBottom: 2 },
  display: { ...typography.display, color: colors.text },
  h1: { ...typography.title1, color: colors.text },
  h2: { ...typography.title2, color: colors.text },
  h3: { ...typography.title3, color: colors.text },
  body: { ...typography.body, color: colors.text },
  foot: { ...typography.footnote, color: colors.text2 },

  btnPrimary: {
    backgroundColor: colors.inkBtn, paddingHorizontal: 24, paddingVertical: 14, minHeight: 54,
    borderRadius: radii.pill, alignItems: "center", justifyContent: "center"
  },
  btnPrimaryText: { color: "#fff", fontSize: 16, fontWeight: "600", letterSpacing: -0.3 },
  btnSecondary: {
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, paddingHorizontal: 20, paddingVertical: 12, minHeight: 48,
    borderRadius: radii.pill, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface
  },
  btnSecondaryText: { color: colors.text, fontSize: 15, fontWeight: "600", letterSpacing: -0.25 },
  btnDanger: {
    backgroundColor: colors.redSoft, paddingHorizontal: 24, paddingVertical: 14, minHeight: 52,
    borderRadius: radii.pill, alignItems: "center", justifyContent: "center"
  },
  btnDisabled: { opacity: 0.35 },
  btnOffNight: { backgroundColor: colors.nightField, borderWidth: 1, borderColor: colors.nightLine },
  btnOffPaper: { backgroundColor: colors.bgDeep },

  link: { color: colors.text2, fontSize: 14, fontWeight: "500", letterSpacing: -0.15 },

  navbar: { minHeight: 48, flexDirection: "row", alignItems: "center", paddingHorizontal: 16 },
  navTitle: { flex: 1, textAlign: "center", fontSize: 16, fontWeight: "600", letterSpacing: -0.3, color: colors.text },

  fieldLabel: { fontSize: 13, fontWeight: "500", color: colors.text2, marginBottom: 8, letterSpacing: -0.1 },
  fieldHint:  { ...typography.footnote, color: colors.text3, marginTop: 6 },
  input: {
    borderWidth: 1, borderColor: colors.divider, paddingHorizontal: 16, paddingVertical: Platform.OS === "ios" ? 15 : 11,
    borderRadius: radii.md, fontSize: 16, letterSpacing: -0.2, color: colors.text, backgroundColor: colors.surface
  },
  inputFocus: { borderColor: colors.text, },

  card: {
    backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline, padding: 18, ...shadow.card
  },
  cardAmber:   { borderColor: "rgba(180,122,30,0.25)", backgroundColor: "#FBF5EA", shadowOpacity: 0 },
  cardDanger:  { borderColor: "rgba(178,67,58,0.22)",  backgroundColor: "#FAEFED", shadowOpacity: 0 },
  cardSuccess: { borderColor: "rgba(30,122,78,0.22)",  backgroundColor: "#EEF5F0", shadowOpacity: 0 },

  group: { backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, overflow: "hidden" },
  groupDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.hairline, marginLeft: 16 },
  groupLabel: { fontSize: 12, fontWeight: "600", letterSpacing: 0.6, color: colors.text3, marginBottom: 8, marginLeft: 4, marginTop: 24 },
  rowItem: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, minHeight: 54, paddingVertical: 12 },
  rowIcon: { width: 32, height: 32, borderRadius: 9, alignItems: "center", justifyContent: "center", marginRight: 12 },
  rowTitle: { fontSize: 16, letterSpacing: -0.3, color: colors.text },
  rowSub: { fontSize: 13, color: colors.text3, marginTop: 2, letterSpacing: -0.05 },
  rowValue: { fontSize: 15, color: colors.text3, marginLeft: 8, maxWidth: 160, letterSpacing: -0.2 }
});
