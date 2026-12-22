// Shared UI primitives. Every screen composes these, so restyling here
// restyles the app. Buttons: ink primary (default), seal (accent fill, used
// only for "Seal it"), raised secondary, text. Surfaces: Group (radius 20).
// Press = scale 0.98 over 120 ms (not with Reduce Motion), plus a visible
// focus ring for hardware keyboards and Switch Control.

import React, { useCallback, useState } from "react";
import {
  Pressable, PressableProps, Text, TextInput, TextProps, View, ViewStyle, TextStyle,
  StyleSheet, Switch, useWindowDimensions
} from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { router, useFocusEffect } from "expo-router";
import { radii, type, fontCaps, motion, layout, AreaState } from "./theme";
import { useTheme, useStyles, easings, Theme } from "./ThemeContext";
import { Icon, IconName } from "./icons";
import { Spinner } from "./components/Seal";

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
  return <Text maxFontSizeMultiplier={fontCaps.caption} style={[s.eyebrow, style]} {...rest}>{children}</Text>;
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

/** Text with a role: type style, theme colour and a Dynamic Type cap in one place. Roles: title, heading, body, bodyMedium, caption, captionMedium; the rest are legacy aliases. */
type TxtVariant = "title" | "heading" | "bodyMedium" | "captionMedium"
  | "numeral" | "numeralM" | "largeTitle" | "title1" | "title2" | "title3" | "folio" | "areaTitle" | "italic" | "body" | "callout" | "label" | "footnote" | "caption" | "tabLabel";
const TXT: Record<TxtVariant, { style: TextStyle; cap: number; color: "text" | "text2" | "text3" }> = {
  title:         { style: type.title as TextStyle,         cap: fontCaps.display, color: "text" },
  heading:       { style: type.heading as TextStyle,       cap: fontCaps.heading, color: "text" },
  bodyMedium:    { style: type.bodyMedium as TextStyle,    cap: fontCaps.body,    color: "text" },
  captionMedium: { style: type.captionMedium as TextStyle, cap: fontCaps.caption, color: "text3" },
  numeral:    { style: type.numeral as TextStyle,    cap: fontCaps.display, color: "text" },
  numeralM:   { style: type.numeralM as TextStyle,   cap: fontCaps.display, color: "text" },
  largeTitle: { style: type.largeTitle as TextStyle, cap: fontCaps.display, color: "text" },
  title1:     { style: type.title1 as TextStyle,     cap: fontCaps.display, color: "text" },
  title2:     { style: type.title2 as TextStyle,     cap: fontCaps.heading, color: "text" },
  title3:     { style: type.title3 as TextStyle,     cap: fontCaps.heading, color: "text" },
  folio:      { style: type.folio as TextStyle,      cap: fontCaps.heading, color: "text" },
  areaTitle:  { style: type.areaTitle as TextStyle,  cap: fontCaps.heading, color: "text" },
  italic:     { style: type.italic as TextStyle,     cap: fontCaps.heading, color: "text2" },
  body:       { style: type.body as TextStyle,       cap: fontCaps.body,    color: "text" },
  callout:    { style: type.body as TextStyle,       cap: fontCaps.body,    color: "text" },
  label:      { style: type.label as TextStyle,      cap: fontCaps.body,    color: "text2" },
  footnote:   { style: type.caption as TextStyle,    cap: fontCaps.body,    color: "text2" },
  caption:    { style: type.caption as TextStyle,    cap: fontCaps.caption, color: "text3" },
  tabLabel:   { style: type.tabLabel as TextStyle,   cap: fontCaps.caption, color: "text3" }
};
export function Txt({ variant = "body", style, ...rest }: TextComponentProps & { variant?: TxtVariant }) {
  const { c } = useTheme();
  const v = TXT[variant];
  return <Text maxFontSizeMultiplier={v.cap} {...rest} style={[v.style, { color: c[v.color] }, style]} />;
}

// ── Press feedback ────────────────────────────────────────────────

const APressable = Animated.createAnimatedComponent(Pressable);

/**
 * Pressable that settles to scale 0.98 over 120 ms (no scale with Reduce Motion),
 * optionally steps its fill with `pressedStyle`, and shows a 2 pt accent focus ring
 * when focused from a hardware keyboard or Switch Control.
 */
export function Press({ children, style, pressedStyle, scaleTo = motion.pressScale, haptic = true, focusInset = false, onPress, ...rest }: PressableProps & { style?: any; pressedStyle?: any; scaleTo?: number; haptic?: boolean; focusInset?: boolean; children: React.ReactNode }) {
  const { c } = useTheme();
  const sc = useSharedValue(1);
  const reduced = useReducedMotion();
  const [pressed, setPressed] = useState(false);
  const [focused, setFocused] = useState(false);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: sc.value }] }));
  const timing = { duration: motion.duration.press, easing: easings.ease };
  return (
    <APressable
      {...rest}
      onPressIn={(e) => { if (!reduced) sc.value = withTiming(scaleTo, timing); setPressed(true); rest.onPressIn?.(e); }}
      onPressOut={(e) => { sc.value = withTiming(1, timing); setPressed(false); rest.onPressOut?.(e); }}
      onFocus={(e) => { setFocused(true); rest.onFocus?.(e); }}
      onBlur={(e) => { setFocused(false); rest.onBlur?.(e); }}
      onPress={(e) => { if (haptic) tap(); onPress?.(e); }}
      style={[style, pressed && pressedStyle, focused && focusRing(c.accent, focusInset), a]}
    >
      {children}
    </APressable>
  );
}

/** 2 pt accent outline, offset 2 (inset for rows inside a clipped group). */
export const focusRing = (color: string, inset = false): ViewStyle => ({ outlineWidth: 2, outlineColor: color, outlineOffset: inset ? -2 : 2, outlineStyle: "solid" });

/** One loading indicator for every busy state: the ring, comet running. */
export { Spinner };

// ── Buttons ───────────────────────────────────────────────────────

export type ButtonVariant = "ink" | "seal" | "raised" | "text";

/**
 * ink (default primary), seal (accent fill, only for "Seal it"), raised (secondary), text.
 * 52 pt tall (text 44), radius 12. Disabled = raised fill with a text3 label, never faded.
 * Busy keeps the label and the width and shows the spinner in the label colour.
 */
export function Button({ onPress, label, variant = "ink", disabled, busy, busyLabel, icon, danger, light, style }: {
  onPress: () => void; label: string; variant?: ButtonVariant; disabled?: boolean; busy?: boolean; busyLabel?: string; icon?: IconName;
  /** Label in the danger colour (raised and text variants). */
  danger?: boolean;
  /** Light button on a dark ground (legacy `tone="light"`). */
  light?: boolean;
  style?: ViewStyle;
}) {
  const s = useStyles(uiStyles);
  const { c, isDark } = useTheme();
  const off = !!disabled && !busy;
  // Disabled on dark: the raised fill is the same as a field's, so the button read as a second field. There it is
  // transparent with a 1 pt hairline instead. Light keeps the raised fill (a field there has a border and this does not).
  const hollow = off && isDark && variant !== "text";
  const fill = off ? (variant === "text" || hollow ? "transparent" : c.raised)
    : variant === "ink" ? (light ? c.nightText : c.ink)
    : variant === "seal" ? c.accent
    : variant === "raised" ? c.raised
    : "transparent";
  const fg = off ? c.text3
    : variant === "ink" ? (light ? c.night : c.onInk)
    : variant === "seal" ? c.onAccent
    : danger ? c.danger
    : variant === "text" ? c.accent
    : c.text;
  const isText = variant === "text";
  const { fontScale } = useWindowDimensions();   // live text scale: re-measure the label without a relaunch
  return (
    <Press onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      style={[s.btn, isText && s.btnText, { backgroundColor: fill }, hollow && { borderWidth: 1, borderColor: c.hairline }, style]}>
      <View style={s.row}>
        {busy ? <Spinner color={fg} /> : icon ? <Icon name={icon} size={20} color={fg} /> : null}
        <Text key={fontScale} maxFontSizeMultiplier={fontCaps.body} style={[s.btnLabel, { color: fg, flexShrink: 1, textAlign: "center" }, (busy || icon) && { marginLeft: 8 }]}>{busy && busyLabel ? busyLabel : label}</Text>
      </View>
    </Press>
  );
}

/** Alias of `Button` variant ink. Prefer `Button`. */
export function PrimaryButton({ tone = "ink", ...rest }: { onPress: () => void; disabled?: boolean; busy?: boolean; busyLabel?: string; label: string; style?: ViewStyle; icon?: IconName; tone?: "ink" | "light" }) {
  return <Button variant="ink" light={tone === "light"} {...rest} />;
}

/** Alias of `Button` variant raised. Prefer `Button`. */
export function SecondaryButton({ onPress, disabled, label, style, icon }: { onPress: () => void; disabled?: boolean; label: string; style?: ViewStyle; icon?: IconName }) {
  return <Button variant="raised" onPress={onPress} disabled={disabled} label={label} style={style} icon={icon} />;
}

/** Alias: raised button with a danger label. Prefer `Button` with `danger`. */
export function DangerButton({ onPress, busy, label }: { onPress: () => void; busy?: boolean; label: string }) {
  return <Button variant="raised" danger onPress={onPress} busy={busy} label={label} />;
}

export function LinkText({ onPress, children, style }: { onPress: () => void; children: React.ReactNode; style?: TextStyle }) {
  const s = useStyles(uiStyles);
  return (
    <Pressable onPress={() => { tap(); onPress(); }} hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }} accessibilityRole="link">
      {({ pressed }) => <Text maxFontSizeMultiplier={fontCaps.body} style={[s.link, pressed && { opacity: 0.5 }, style]}>{children}</Text>}
    </Pressable>
  );
}

/** Icon button used in headers. 44 pt hit area at minimum; `paper` and `night` keep a fill until headers are rebuilt as bare glyphs. */
export function IconButton({ name, onPress, size = 44, tone = "paper", label }: { name: IconName; onPress: () => void; size?: number; tone?: "paper" | "ink" | "night"; label?: string }) {
  const { c } = useTheme();
  const bg = tone === "ink" ? c.ink : tone === "night" ? c.nightField : c.surface;
  const fg = tone === "ink" ? c.onInk : tone === "night" ? c.nightText : c.text;
  return (
    <Press onPress={onPress} accessibilityRole="button" accessibilityLabel={label} scaleTo={0.94} hitSlop={hitSlop44(size, size)}
      style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center" },
        tone === "paper" && { borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline }]}>
      <Icon name={name} size={size >= 44 ? 24 : 20} color={fg} />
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
          <Pressable hitSlop={{ top: 12, bottom: 12, left: 12, right: 16 }} accessibilityRole="button" accessibilityLabel={backLabel ? `Back, ${backLabel}` : "Back"} onPress={() => { tap(); onBack ? onBack() : router.back(); }} style={({ pressed }) => [s.row, { minHeight: layout.minTap, minWidth: layout.minTap }, pressed && { opacity: 0.45 }]}>
            <Icon name="chevronLeft" size={24} color={c.text} />
            {backLabel ? <Text maxFontSizeMultiplier={fontCaps.body} style={[type.body, { color: c.text, marginLeft: 2 }]}>{backLabel}</Text> : null}
          </Pressable>
        ) : null}
      </View>
      <Text maxFontSizeMultiplier={fontCaps.heading} style={s.navTitle} numberOfLines={1}>{title}</Text>
      <View style={{ width: 88, alignItems: "flex-end" }}>{trailing}</View>
    </View>
  );
}

// ── Inputs ────────────────────────────────────────────────────────

/** Label above, field below, hint or error under it. */
export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  const s = useStyles(uiStyles);
  const { fontScale } = useWindowDimensions();   // live text scale: the label grows without a relaunch
  return (
    <View style={{ marginBottom: 16 }}>
      <Text key={fontScale} maxFontSizeMultiplier={fontCaps.body} style={s.fieldLabel}>{label}</Text>
      {children}
      {error ? <Text maxFontSizeMultiplier={fontCaps.body} style={s.fieldError}>{error}</Text>
        : hint ? <Text maxFontSizeMultiplier={fontCaps.body} style={s.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

/** 56 pt field, radius 12, `raised` fill. Focus = 2 pt accent outline; `invalid` = danger hairline. */
export function Input(props: React.ComponentProps<typeof TextInput> & { invalid?: boolean }) {
  const [focus, setFocus] = useState(false);
  const s = useStyles(uiStyles);
  const { c, isDark } = useTheme();
  const { invalid, ...rest } = props;
  return (
    <TextInput
      maxFontSizeMultiplier={fontCaps.body}
      placeholderTextColor={c.text3}
      selectionColor={c.accent}
      keyboardAppearance={isDark ? "dark" : "light"}
      {...rest}
      onFocus={(e) => { setFocus(true); props.onFocus?.(e); }}
      onBlur={(e) => { setFocus(false); props.onBlur?.(e); }}
      style={[s.input, props.multiline && s.inputMulti, invalid && { borderColor: c.danger }, focus && focusRing(c.accent), props.style]}
    />
  );
}

// ── Surfaces ──────────────────────────────────────────────────────

/** Surface block, radius 20, hairline. `tone` is accepted for old call sites and ignored (tinted washes are gone). */
export function Card({ children, style, padded = true }: { children: React.ReactNode; tone?: "default" | "amber" | "danger" | "success"; style?: ViewStyle | ViewStyle[] | any; padded?: boolean }) {
  const s = useStyles(uiStyles);
  return <View style={[s.group, padded && { padding: 16 }, style]}>{children}</View>;
}

/** Grouped list container: radius 20 on `surface`, hairline, separators inset 16. */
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

/** Section label: sentence case, 13/18 weight 500, text3. 32 above, 8 below its list. */
export function SectionLabel({ children, style }: { children: React.ReactNode; style?: TextStyle }) {
  const s = useStyles(uiStyles);
  return <Text maxFontSizeMultiplier={fontCaps.caption} accessibilityRole="header" style={[s.sectionLabel, style]}>{children}</Text>;
}
/** Alias of `SectionLabel` (no longer uppercased). */
export const GroupLabel = SectionLabel;

/** Filter or choice chip: pill, hairline; selected = accentSoft fill with an accent label. 44 pt hit area. */
export function Chip({ label, selected, onPress, icon, style }: { label: string; selected?: boolean; onPress?: () => void; icon?: IconName; style?: ViewStyle }) {
  const s = useStyles(uiStyles);
  const { c } = useTheme();
  const fg = selected ? c.accent : c.text2;
  return (
    <Press onPress={onPress} disabled={!onPress} hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!selected }}
      pressedStyle={!selected && { backgroundColor: c.raised }}
      style={[s.chip, selected ? { backgroundColor: c.accentSoft, borderColor: c.accent } : { borderColor: c.hairline }, style]}>
      {icon ? <Icon name={icon} size={16} color={fg} style={{ marginRight: 6 }} /> : null}
      <Text maxFontSizeMultiplier={fontCaps.caption} style={[type.captionMedium, { color: fg }]}>{label}</Text>
    </Press>
  );
}

/** List row, 56 pt minimum. Icon sits bare in a 24 pt box, 12 pt gap to the label. */
export function Row({ icon, iconTint, title, subtitle, value, onPress, chevron = true, trailing, destructive, wrap }: {
  icon?: IconName; iconTint?: string; title: string; subtitle?: string; value?: string; onPress?: () => void; chevron?: boolean; trailing?: React.ReactNode; destructive?: boolean;
  /** Let the title and subtitle wrap instead of truncating (long copy, large text sizes). */
  wrap?: boolean;
}) {
  const s = useStyles(uiStyles);
  const { c } = useTheme();
  const { fontScale } = useWindowDimensions();   // live text scale: wrapped rows re-lay out without a relaunch
  const content = (
    <View key={fontScale} style={s.rowItem}>
      {icon ? <View style={s.rowIcon}><Icon name={icon} size={24} color={destructive ? c.danger : iconTint ?? c.text2} /></View> : null}
      <View style={{ flex: 1 }}>
        <Text maxFontSizeMultiplier={fontCaps.body} style={[s.rowTitle, destructive && { color: c.danger }]} numberOfLines={wrap ? undefined : 1}>{title}</Text>
        {subtitle ? <Text maxFontSizeMultiplier={fontCaps.body} style={s.rowSub} numberOfLines={wrap ? undefined : 2}>{subtitle}</Text> : null}
      </View>
      {value ? <Text maxFontSizeMultiplier={fontCaps.body} style={s.rowValue} numberOfLines={1}>{value}</Text> : null}
      {trailing}
      {onPress && chevron ? <Icon name="chevronRight" size={20} color={c.faint} style={{ marginLeft: 8 }} /> : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <Press onPress={onPress} scaleTo={1} focusInset accessibilityRole="button" pressedStyle={{ backgroundColor: c.raised }}>
      {content}
    </Press>
  );
}

export function ToggleRow({ title, subtitle, value, onValueChange, icon, iconTint, wrap }: { wrap?: boolean; title: string; subtitle?: string; value: boolean; onValueChange: (v: boolean) => void; icon?: IconName; iconTint?: string }) {
  const { c } = useTheme();
  return (
    <Row icon={icon} iconTint={iconTint} title={title} subtitle={subtitle} chevron={false} wrap={wrap}
      trailing={<View style={{ marginLeft: 16 }}><Switch value={value} onValueChange={(v) => { thud(); onValueChange(v); }} trackColor={{ true: c.accent, false: c.track }} thumbColor="#FFFFFF" ios_backgroundColor={c.track} /></View>} />
  );
}

export function Divider({ space = 16 }: { space?: number }) {
  const { c } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.hairline, marginVertical: space }} />;
}

/** Status as text: a 6 pt dot plus a 13/18 word. No fill, no pill. */
export function StatusPill({ label, tone }: { label: string; tone: "amber" | "green" | "red" | "neutral" }) {
  const { c } = useTheme();
  const t = {
    amber:   { dot: c.amber,  fg: c.amberInk },
    green:   { dot: c.accent, fg: c.accent },
    red:     { dot: c.danger, fg: c.danger },
    neutral: { dot: c.text3,  fg: c.text2 }
  }[tone];
  return (
    <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center" }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.dot, marginRight: 6 }} />
      <Text maxFontSizeMultiplier={fontCaps.caption} style={[type.caption, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

export function StateDot({ state, size = 8 }: { state: AreaState; size?: number }) {
  const { tone } = useTheme();
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: tone[state].fg }} />;
}

/** Fades content in once (300 ms, rising 8 pt). Reduce Motion: no travel, 150 ms fade. */
export function Reveal({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: any }) {
  const reduced = useReducedMotion();
  const o = useSharedValue(0);
  const y = useSharedValue(reduced ? 0 : motion.rise);
  React.useEffect(() => {
    const t = setTimeout(() => {
      if (reduced) { y.value = 0; o.value = withTiming(1, { duration: motion.duration.fast }); return; }
      const cfg = { duration: motion.duration.content, easing: easings.ease };
      o.value = withTiming(1, cfg);
      y.value = withTiming(0, cfg);
    }, delay);
    return () => clearTimeout(t);
  }, [reduced]);
  const a = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }] }));
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}

const uiStyles = ({ c }: Theme) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  row: { flexDirection: "row", alignItems: "center" },
  eyebrow: { ...type.caption, color: c.text3, marginBottom: 2 },
  display: { ...type.title, color: c.text },
  h1: { ...type.title, color: c.text },
  h2: { ...type.heading, color: c.text },
  h3: { ...type.bodyMedium, color: c.text },
  body: { ...type.body, color: c.text },
  foot: { ...type.caption, color: c.text2 },

  btn: {
    minHeight: layout.button, paddingHorizontal: 24, paddingVertical: 14,
    borderRadius: radii.control, alignItems: "center", justifyContent: "center"
  },
  btnText: { minHeight: layout.textButton, paddingHorizontal: 16, paddingVertical: 10 },
  btnLabel: { ...type.bodyMedium },

  link: { ...type.bodyMedium, color: c.accent },

  navbar: { minHeight: 48, flexDirection: "row", alignItems: "center", paddingHorizontal: 16 },
  navTitle: { ...type.bodyMedium, flex: 1, textAlign: "center", color: c.text },

  fieldLabel: { ...type.captionMedium, color: c.text2, marginBottom: 8 },
  fieldHint:  { ...type.caption, color: c.text3, marginTop: 8 },
  fieldError: { ...type.caption, color: c.danger, marginTop: 8 },
  input: {
    minHeight: layout.field, paddingHorizontal: 16, paddingVertical: 0,
    borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline, borderRadius: radii.control,
    ...type.body, color: c.text, backgroundColor: c.raised
  },
  inputMulti: { paddingVertical: 16, textAlignVertical: "top" },

  group: { backgroundColor: c.surface, borderRadius: radii.card, borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline, overflow: "hidden" },
  groupDivider: { height: StyleSheet.hairlineWidth, backgroundColor: c.hairline, marginLeft: 16 },
  sectionLabel: { ...type.captionMedium, color: c.text3, marginTop: layout.sectionGap, marginBottom: layout.labelGap, marginLeft: 16 },

  chip: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", height: 36, paddingHorizontal: 16, borderRadius: radii.pill, borderWidth: StyleSheet.hairlineWidth },

  rowItem: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, minHeight: layout.rowList, paddingVertical: 8 },
  rowIcon: { width: 24, height: 24, alignItems: "center", justifyContent: "center", marginRight: 12 },
  rowTitle: { ...type.bodyMedium, color: c.text },
  rowSub: { ...type.caption, color: c.text3, marginTop: 2 },
  rowValue: { ...type.caption, color: c.text3, marginLeft: 8, maxWidth: 160 }
});
