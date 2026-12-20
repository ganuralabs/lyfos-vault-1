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
import { radii, type, typography, fontCaps, motion, AreaState } from "./theme";
import { useTheme, useStyles, Theme } from "./ThemeContext";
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
  const s = useStyles(uiStyles);
  return <View style={[s.screen, style]}>{children}</View>;
}

// ── Type ───────────────────────────────────────────────────────────

export function Eyebrow({ children, style, ...rest }: TextComponentProps) {
  const s = useStyles(uiStyles);
  const text = React.Children.toArray(children).join("").toUpperCase();
  return <Text maxFontSizeMultiplier={fontCaps.caption} style={[s.eyebrow, style]} {...rest}>{text}</Text>;
}
export function Display({ children, style, ...rest }: TextComponentProps) {
  const s = useStyles(uiStyles);
  return <Text maxFontSizeMultiplier={fontCaps.display} style={[s.display, style]} {...rest}>{children}</Text>;
}
export function H1({ children, style, ...rest }: TextComponentProps) {
  const s = useStyles(uiStyles);
  return <Text maxFontSizeMultiplier={fontCaps.display} style={[s.h1, style]} {...rest}>{children}</Text>;
}
export function H2({ children, style, ...rest }: TextComponentProps) {
  const s = useStyles(uiStyles);
  return <Text maxFontSizeMultiplier={fontCaps.heading} style={[s.h2, style]} {...rest}>{children}</Text>;
}
export function H3({ children, style, ...rest }: TextComponentProps) {
  const s = useStyles(uiStyles);
  return <Text maxFontSizeMultiplier={fontCaps.heading} style={[s.h3, style]} {...rest}>{children}</Text>;
}
export function Body({ children, style, ...rest }: TextComponentProps) {
  const s = useStyles(uiStyles);
  return <Text maxFontSizeMultiplier={fontCaps.body} style={[s.body, style]} {...rest}>{children}</Text>;
}
export function Footnote({ children, style, ...rest }: TextComponentProps) {
  const s = useStyles(uiStyles);
  return <Text maxFontSizeMultiplier={fontCaps.body} style={[s.foot, style]} {...rest}>{children}</Text>;
}

/** Text with a role: type style, theme colour and a Dynamic Type cap in one place. */
type TxtVariant = "numeral" | "numeralM" | "largeTitle" | "title1" | "title2" | "title3" | "folio" | "areaTitle" | "italic" | "body" | "callout" | "label" | "footnote" | "caption" | "tabLabel";
const TXT: Record<TxtVariant, { style: TextStyle; cap: number; color: "text" | "text2" | "text3" }> = {
  numeral:    { style: type.numeral as TextStyle,    cap: fontCaps.display, color: "text" },
  numeralM:   { style: type.numeralM as TextStyle,   cap: fontCaps.display, color: "text" },
  largeTitle: { style: type.largeTitle as TextStyle, cap: fontCaps.display, color: "text" },
  title1:     { style: type.title1 as TextStyle,     cap: fontCaps.display, color: "text" },
  title2:     { style: type.title2 as TextStyle,     cap: fontCaps.heading, color: "text" },
  title3:     { style: type.title3 as TextStyle,     cap: fontCaps.heading, color: "text" },
  folio:      { style: type.folio as TextStyle,      cap: fontCaps.heading, color: "text" },
  areaTitle:  { style: type.areaTitle as TextStyle,  cap: fontCaps.heading, color: "text" },
  italic:     { style: type.italic as TextStyle,     cap: fontCaps.heading, color: "text2" },
  body:       { style: typography.body as TextStyle,    cap: fontCaps.body, color: "text" },
  callout:    { style: typography.callout as TextStyle, cap: fontCaps.body, color: "text" },
  label:      { style: type.label as TextStyle,      cap: fontCaps.body,    color: "text2" },
  footnote:   { style: { ...typography.footnote, color: undefined } as TextStyle, cap: fontCaps.body, color: "text2" },
  caption:    { style: { ...typography.caption, color: undefined } as TextStyle,  cap: fontCaps.caption, color: "text3" },
  tabLabel:   { style: type.tabLabel as TextStyle,   cap: fontCaps.caption, color: "text3" }
};
export function Txt({ variant = "body", style, ...rest }: TextComponentProps & { variant?: TxtVariant }) {
  const { c } = useTheme();
  const v = TXT[variant];
  return <Text maxFontSizeMultiplier={v.cap} {...rest} style={[v.style, { color: c[v.color] }, style]} />;
}

// ── Press feedback ────────────────────────────────────────────────

const APressable = Animated.createAnimatedComponent(Pressable);

/** Pressable that settles down slightly on touch, like a physical key. */
export function Press({ children, style, scaleTo = 0.975, haptic = true, onPress, ...rest }: PressableProps & { style?: any; scaleTo?: number; haptic?: boolean; children: React.ReactNode }) {
  const sc = useSharedValue(1);
  const reduced = useReducedMotion();
  const a = useAnimatedStyle(() => ({ transform: [{ scale: sc.value }] }));
  return (
    <APressable
      {...rest}
      onPressIn={(e) => { sc.value = reduced ? 1 : withSpring(scaleTo, motion.spring.pressDown); rest.onPressIn?.(e); }}
      onPressOut={(e) => { sc.value = withSpring(1, motion.spring.pressUp); rest.onPressOut?.(e); }}
      onPress={(e) => { if (haptic) tap(); onPress?.(e); }}
      style={[style, a]}
    >
      {children}
    </APressable>
  );
}

// ── Buttons ───────────────────────────────────────────────────────

export function PrimaryButton({ onPress, disabled, busy, busyLabel, label, style, icon, tone = "ink" }: { onPress: () => void; disabled?: boolean; busy?: boolean; busyLabel?: string; label: string; style?: ViewStyle; icon?: IconName; tone?: "ink" | "light" }) {
  const s = useStyles(uiStyles);
  const { c } = useTheme();
  const light = tone === "light";
  // Disabled = a quiet field-coloured button, never a faded one. Busy keeps its full fill.
  const off = !!disabled && !busy;
  const offText = light ? c.nightText3 : c.text3;
  return (
    <Press onPress={onPress} disabled={disabled || busy} style={[s.btnPrimary, light && { backgroundColor: c.nightText }, off && (light ? s.btnOffNight : s.btnOffPaper), style]}>
      {busy ? (
        <View style={s.row}>
          <ActivityIndicator color={light ? c.night : c.onInk} />
          {busyLabel ? <Text maxFontSizeMultiplier={fontCaps.body} style={[s.btnPrimaryText, light && { color: c.night }, { marginLeft: 8 }]}>{busyLabel}</Text> : null}
        </View>
      ) : (
        <View style={s.row}>
          {icon ? <Icon name={icon} size={18} color={off ? offText : light ? c.night : c.onInk} style={{ marginRight: 8 }} /> : null}
          <Text maxFontSizeMultiplier={fontCaps.body} style={[s.btnPrimaryText, light && { color: c.night }, off && { color: offText }]}>{label}</Text>
        </View>
      )}
    </Press>
  );
}

export function SecondaryButton({ onPress, disabled, label, style, icon }: { onPress: () => void; disabled?: boolean; label: string; style?: ViewStyle; icon?: IconName }) {
  const s = useStyles(uiStyles);
  const { c } = useTheme();
  return (
    <Press onPress={onPress} disabled={disabled} style={[s.btnSecondary, disabled && s.btnDisabled, style]}>
      <View style={s.row}>
        {icon ? <Icon name={icon} size={17} color={c.text} style={{ marginRight: 8 }} /> : null}
        <Text maxFontSizeMultiplier={fontCaps.body} style={s.btnSecondaryText}>{label}</Text>
      </View>
    </Press>
  );
}

export function DangerButton({ onPress, busy, label }: { onPress: () => void; busy?: boolean; label: string }) {
  const s = useStyles(uiStyles);
  const { c } = useTheme();
  return (
    <Press onPress={onPress} disabled={busy} style={[s.btnDanger, busy && s.btnDisabled]}>
      {busy ? <ActivityIndicator color={c.red} /> : <Text maxFontSizeMultiplier={fontCaps.body} style={[s.btnPrimaryText, { color: c.redInk }]}>{label}</Text>}
    </Press>
  );
}

export function LinkText({ onPress, children, style }: { onPress: () => void; children: React.ReactNode; style?: TextStyle }) {
  const s = useStyles(uiStyles);
  return (
    <Pressable onPress={() => { tap(); onPress(); }} hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }} accessibilityRole="link">
      {({ pressed }) => <Text maxFontSizeMultiplier={fontCaps.body} style={[s.link, pressed && { opacity: 0.5 }, style]}>{children}</Text>}
    </Pressable>
  );
}

/** Round glass-ish icon button used in headers. */
export function IconButton({ name, onPress, size = 40, tone = "paper", label }: { name: IconName; onPress: () => void; size?: number; tone?: "paper" | "ink" | "night"; label?: string }) {
  const { c, shadow } = useTheme();
  const bg = tone === "ink" ? c.inkBtn : tone === "night" ? c.nightField : c.surface;
  const fg = tone === "ink" ? c.onInk : tone === "night" ? c.nightText : c.text;
  return (
    <Press onPress={onPress} accessibilityLabel={label} scaleTo={0.92}
      style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center" },
        tone === "paper" && { borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline, ...shadow.card }]}>
      <Icon name={name} size={Math.round(size * 0.45)} color={fg} />
    </Press>
  );
}

// ── Navigation chrome ─────────────────────────────────────────────

/** Stack header: back chevron, centred small title, optional trailing slot. */
export function NavBar({ title, back = true, onBack, trailing, backLabel }: { title?: string; back?: boolean; onBack?: () => void; trailing?: React.ReactNode; backLabel?: string }) {
  const s = useStyles(uiStyles);
  const { c } = useTheme();
  return (
    <View style={s.navbar}>
      <View style={{ width: 88, alignItems: "flex-start" }}>
        {back ? (
          <Pressable hitSlop={{ top: 12, bottom: 12, left: 12, right: 16 }} accessibilityRole="button" accessibilityLabel={backLabel ? `Back, ${backLabel}` : "Back"} onPress={() => { tap(); onBack ? onBack() : router.back(); }} style={({ pressed }) => [s.row, { minHeight: 44, minWidth: 44 }, pressed && { opacity: 0.45 }]}>
            <Icon name="chevronLeft" size={22} color={c.text} />
            {backLabel ? <Text maxFontSizeMultiplier={fontCaps.body} style={{ fontSize: 16, color: c.text, marginLeft: 2, letterSpacing: -0.3 }}>{backLabel}</Text> : null}
          </Pressable>
        ) : null}
      </View>
      <Text maxFontSizeMultiplier={fontCaps.heading} style={s.navTitle} numberOfLines={1}>{title}</Text>
      <View style={{ width: 88, alignItems: "flex-end" }}>{trailing}</View>
    </View>
  );
}

// ── Inputs ────────────────────────────────────────────────────────

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  const s = useStyles(uiStyles);
  return (
    <View style={{ marginBottom: 16 }}>
      <Text maxFontSizeMultiplier={fontCaps.body} style={s.fieldLabel}>{label}</Text>
      {children}
      {hint ? <Text maxFontSizeMultiplier={fontCaps.body} style={s.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

export function Input(props: React.ComponentProps<typeof TextInput>) {
  const [focus, setFocus] = useState(false);
  const s = useStyles(uiStyles);
  const { c, isDark } = useTheme();
  return (
    <TextInput
      maxFontSizeMultiplier={fontCaps.body}
      placeholderTextColor={c.placeholder}
      selectionColor={c.green}
      keyboardAppearance={isDark ? "dark" : "light"}
      {...props}
      onFocus={(e) => { setFocus(true); props.onFocus?.(e); }}
      onBlur={(e) => { setFocus(false); props.onBlur?.(e); }}
      style={[s.input, focus && s.inputFocus, props.style]}
    />
  );
}

// ── Surfaces ──────────────────────────────────────────────────────

export function Card({ children, tone, style, padded = true }: { children: React.ReactNode; tone?: "default" | "amber" | "danger" | "success"; style?: ViewStyle | ViewStyle[] | any; padded?: boolean }) {
  const s = useStyles(uiStyles);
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
  const s = useStyles(uiStyles);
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
  const s = useStyles(uiStyles);
  return <Text maxFontSizeMultiplier={fontCaps.caption} style={[s.groupLabel, style]}>{String(children).toUpperCase()}</Text>;
}

export function Row({ icon, iconTint, title, subtitle, value, onPress, chevron = true, trailing, destructive }: {
  icon?: IconName; iconTint?: string; title: string; subtitle?: string; value?: string; onPress?: () => void; chevron?: boolean; trailing?: React.ReactNode; destructive?: boolean;
}) {
  const s = useStyles(uiStyles);
  const { c } = useTheme();
  const content = (
    <View style={s.rowItem}>
      {icon ? (
        <View style={[s.rowIcon, { backgroundColor: (iconTint ?? c.text) + "14" }]}>
          <Icon name={icon} size={17} color={iconTint ?? c.text} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text maxFontSizeMultiplier={fontCaps.body} style={[s.rowTitle, destructive && { color: c.redInk }]} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text maxFontSizeMultiplier={fontCaps.body} style={s.rowSub} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {value ? <Text maxFontSizeMultiplier={fontCaps.body} style={s.rowValue} numberOfLines={1}>{value}</Text> : null}
      {trailing}
      {onPress && chevron ? <Icon name="chevronRight" size={16} color={c.textFaint} style={{ marginLeft: 6 }} /> : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => pressed && { backgroundColor: c.bgDeep }}>
      {content}
    </Pressable>
  );
}

export function ToggleRow({ title, subtitle, value, onValueChange, icon, iconTint }: { title: string; subtitle?: string; value: boolean; onValueChange: (v: boolean) => void; icon?: IconName; iconTint?: string }) {
  const { c } = useTheme();
  return (
    <Row icon={icon} iconTint={iconTint} title={title} subtitle={subtitle} chevron={false}
      trailing={<Switch value={value} onValueChange={(v) => { thud(); onValueChange(v); }} trackColor={{ true: c.green, false: c.track }} ios_backgroundColor={c.track} />} />
  );
}

export function Divider({ space = 16 }: { space?: number }) {
  const { c } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.hairline, marginVertical: space }} />;
}

export function StatusPill({ label, tone }: { label: string; tone: "amber" | "green" | "red" | "neutral" }) {
  const { c } = useTheme();
  const palette = {
    amber:   { bg: c.amberSoft,   fg: c.amberInk },
    green:   { bg: c.greenSoft,   fg: c.greenInk },
    red:     { bg: c.redSoft,     fg: c.redInk },
    neutral: { bg: c.neutralSoft, fg: c.text2 }
  }[tone];
  return (
    <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", paddingHorizontal: 9, paddingVertical: 3, borderRadius: radii.pill, backgroundColor: palette.bg }}>
      <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: palette.fg, marginRight: 6 }} />
      <Text maxFontSizeMultiplier={fontCaps.caption} style={{ fontSize: 12, fontWeight: "600", letterSpacing: -0.1, color: palette.fg }}>{label}</Text>
    </View>
  );
}

export function StateDot({ state, size = 8 }: { state: AreaState; size?: number }) {
  const { tone } = useTheme();
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: tone[state].fg }} />;
}

/** Fades content in once — used for staged screen reveals. */
export function Reveal({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: any }) {
  const reduced = useReducedMotion();
  const o = useSharedValue(0);
  const y = useSharedValue(reduced ? 0 : 10);
  React.useEffect(() => {
    // Reduce Motion: no travel, a 150 ms opacity fade only.
    const t = setTimeout(() => {
      if (reduced) { y.value = 0; o.value = withTiming(1, { duration: motion.duration.fast }); return; }
      o.value = withTiming(1, { duration: motion.duration.slow });
      y.value = withSpring(0, motion.spring.settle);
    }, delay);
    return () => clearTimeout(t);
  }, [reduced]);
  const a = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }] }));
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}

const uiStyles = ({ c, shadow }: Theme) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  row: { flexDirection: "row", alignItems: "center" },
  eyebrow: { ...typography.caption, color: c.text3, marginBottom: 2 },
  display: { ...typography.display, color: c.text },
  h1: { ...typography.title1, color: c.text },
  h2: { ...typography.title2, color: c.text },
  h3: { ...typography.title3, color: c.text },
  body: { ...typography.body, color: c.text },
  foot: { ...typography.footnote, color: c.text2 },

  btnPrimary: {
    backgroundColor: c.inkBtn, paddingHorizontal: 24, paddingVertical: 14, minHeight: 54,
    borderRadius: radii.pill, alignItems: "center", justifyContent: "center"
  },
  btnPrimaryText: { color: c.onInk, fontSize: 16, fontWeight: "600", letterSpacing: -0.3 },
  btnSecondary: {
    borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline, paddingHorizontal: 20, paddingVertical: 12, minHeight: 48,
    borderRadius: radii.pill, alignItems: "center", justifyContent: "center", backgroundColor: c.surface
  },
  btnSecondaryText: { color: c.text, fontSize: 15, fontWeight: "600", letterSpacing: -0.25 },
  btnDanger: {
    backgroundColor: c.redSoft, paddingHorizontal: 24, paddingVertical: 14, minHeight: 52,
    borderRadius: radii.pill, alignItems: "center", justifyContent: "center"
  },
  btnDisabled: { opacity: 0.35 },
  btnOffNight: { backgroundColor: c.nightField, borderWidth: 1, borderColor: c.nightLine },
  btnOffPaper: { backgroundColor: c.inkOff },

  link: { color: c.text2, fontSize: 14, fontWeight: "500", letterSpacing: -0.15 },

  navbar: { minHeight: 48, flexDirection: "row", alignItems: "center", paddingHorizontal: 16 },
  navTitle: { flex: 1, textAlign: "center", fontSize: 16, fontWeight: "600", letterSpacing: -0.3, color: c.text },

  fieldLabel: { fontSize: 13, fontWeight: "500", color: c.text2, marginBottom: 8, letterSpacing: -0.1 },
  fieldHint:  { ...typography.footnote, color: c.text3, marginTop: 6 },
  input: {
    borderWidth: 1, borderColor: c.divider, paddingHorizontal: 16, paddingVertical: Platform.OS === "ios" ? 15 : 11,
    borderRadius: radii.md, fontSize: 16, letterSpacing: -0.2, color: c.text, backgroundColor: c.surface
  },
  inputFocus: { borderColor: c.text, },

  card: {
    backgroundColor: c.surface, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline, padding: 18, ...shadow.card
  },
  cardAmber:   { borderColor: c.borderAmber, backgroundColor: c.washAmber, shadowOpacity: 0 },
  cardDanger:  { borderColor: c.borderRed,   backgroundColor: c.washRed,   shadowOpacity: 0 },
  cardSuccess: { borderColor: c.borderGreen, backgroundColor: c.washGreen, shadowOpacity: 0 },

  group: { backgroundColor: c.surface, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline, overflow: "hidden" },
  groupDivider: { height: StyleSheet.hairlineWidth, backgroundColor: c.hairline, marginLeft: 16 },
  groupLabel: { fontSize: 12, fontWeight: "600", letterSpacing: 0.6, color: c.text3, marginBottom: 8, marginLeft: 4, marginTop: 24 },
  rowItem: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, minHeight: 54, paddingVertical: 12 },
  rowIcon: { width: 32, height: 32, borderRadius: 9, alignItems: "center", justifyContent: "center", marginRight: 12 },
  rowTitle: { fontSize: 16, letterSpacing: -0.3, color: c.text },
  rowSub: { fontSize: 13, color: c.text3, marginTop: 2, letterSpacing: -0.05 },
  rowValue: { fontSize: 15, color: c.text3, marginLeft: 8, maxWidth: 160, letterSpacing: -0.2 }
});
