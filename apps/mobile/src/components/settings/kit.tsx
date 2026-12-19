// Flat, hairline building blocks for Settings and the balance-sheet screens:
// section caption, FlatGroup / FlatRow, inline SegmentedControl, and a
// switch row. Everything reads from useTheme(); nothing imports the static
// colours. Rows are at least 52 pt, every tap target at least 44 pt.

import React, { useState } from "react";
import { Pressable, StyleSheet, Switch, View, ViewStyle, useWindowDimensions } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { router } from "expo-router";
import { Txt, tap, thud } from "../../ui";
import { Icon } from "../../icons";
import { useMotion, useTheme } from "../../ThemeContext";
import { gutterFor, layout, motion } from "../../theme";

/** Large text mode (Dynamic Type above 1.4): screens switch to stacked variants. */
export function useLargeText() {
  const { fontScale } = useWindowDimensions();
  return fontScale > 1.4;
}

export function useGutter() {
  const { width } = useWindowDimensions();
  return gutterFor(width);
}

/** Section caption: 11 pt uppercase, text3. */
export function Caption({ children, style }: { children: string; style?: ViewStyle }) {
  return (
    <View style={[{ marginBottom: 8 }, style]}>
      <Txt variant="caption" accessibilityRole="header">{children}</Txt>
    </View>
  );
}

/** No fill, no border: only hairline rules above, between and below rows. */
export function FlatGroup({ children }: { children: React.ReactNode }) {
  const { c } = useTheme();
  const items = React.Children.toArray(children).filter(Boolean);
  const rule = { height: StyleSheet.hairlineWidth, backgroundColor: c.hairline };
  return (
    <View>
      <View style={rule} />
      {items.map((child, i) => (
        <View key={i}>
          {child}
          <View style={rule} />
        </View>
      ))}
    </View>
  );
}

export function FlatRow({ title, subtitle, value, onPress, chevron, expanded, trailing, tone = "default", disabled, accessibilityHint, children }: {
  title: string; subtitle?: string; value?: string; onPress?: () => void; chevron?: boolean; expanded?: boolean;
  trailing?: React.ReactNode; tone?: "default" | "danger"; disabled?: boolean; accessibilityHint?: string; children?: React.ReactNode;
}) {
  const { c } = useTheme();
  const large = useLargeText();
  const g = useGutter();
  const showChevron = chevron ?? !!onPress;
  const titleColor = tone === "danger" ? c.redInk : c.text;
  const body = (
    <View style={{ minHeight: layout.rowSettings, paddingVertical: 10, flexDirection: large ? "column" : "row", alignItems: large ? "flex-start" : "center", justifyContent: "space-between" }}>
      <View style={{ flexShrink: 1, flexGrow: large ? 0 : 1, paddingRight: large ? 0 : 12 }}>
        <Txt variant="callout" style={{ fontSize: 17, lineHeight: 22, letterSpacing: -0.35, color: titleColor }}>{title}</Txt>
        {subtitle ? <Txt variant="footnote" style={{ marginTop: 2, color: c.text3 }}>{subtitle}</Txt> : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 1, marginTop: large && (value || trailing) ? 4 : 0 }}>
        {value ? <Txt variant="callout" style={{ fontSize: 15, lineHeight: 20, color: c.text3, flexShrink: 1, textAlign: large ? "left" : "right" }} numberOfLines={large ? 3 : 1}>{value}</Txt> : null}
        {trailing}
        {showChevron ? <Icon name={expanded ? "chevronDown" : "chevronRight"} size={16} color={c.textFaint} style={{ marginLeft: 8 }} /> : null}
      </View>
    </View>
  );
  if (!onPress) return <View>{body}{children}</View>;
  return (
    <View>
      <Pressable
        onPress={() => { tap(); onPress(); }}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={value ? `${title}, ${value}` : title}
        accessibilityHint={accessibilityHint}
        accessibilityState={expanded === undefined ? { disabled: !!disabled } : { expanded, disabled: !!disabled }}
        style={({ pressed }) => [{ marginHorizontal: -g, paddingHorizontal: g }, pressed && { backgroundColor: c.bgDeep }]}
      >
        {body}
      </Pressable>
      {children}
    </View>
  );
}

/** Row with a switch. A disabled switch says why in the subtitle. */
export function SwitchRow({ title, subtitle, value, onValueChange, disabled }: { title: string; subtitle?: string; value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <FlatRow
      title={title}
      subtitle={subtitle}
      chevron={false}
      trailing={
        <Switch
          value={value}
          disabled={disabled}
          onValueChange={(v) => { thud(); onValueChange(v); }}
          trackColor={{ true: c.green, false: c.track }}
          ios_backgroundColor={c.track}
          accessibilityLabel={title}
        />
      }
    />
  );
}

/** Inline segmented control. Thumb slides on the layout spring; in large text mode it becomes a stacked radio list. */
export function SegmentedControl<T extends string | number>({ options, value, onChange, label }: {
  options: { label: string; value: T }[]; value: T; onChange: (v: T) => void; label: string;
}) {
  const { c } = useTheme();
  const { reduce } = useMotion();
  const large = useLargeText();
  const [w, setW] = useState(0);
  const idx = options.findIndex((o) => o.value === value);
  const inset = 3;
  const segW = w > 0 ? (w - inset * 2) / options.length : 0;
  const x = useSharedValue(0);
  React.useEffect(() => {
    const to = Math.max(0, idx) * segW;
    x.value = reduce || w === 0 ? to : withSpring(to, motion.spring.layout);
  }, [idx, segW, reduce, w]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  if (large) {
    return (
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ paddingTop: 4 }}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable key={String(o.value)} onPress={() => { tap(); onChange(o.value); }} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={o.label}
              style={{ minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Txt variant="callout" style={{ fontSize: 17, color: c.text }}>{o.label}</Txt>
              {on ? <Icon name="check" size={18} color={c.text} /> : null}
            </Pressable>
          );
        })}
      </View>
    );
  }

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ height: 44, borderRadius: 22, backgroundColor: c.bgDeep, padding: inset, marginTop: 4 }}
    >
      {idx >= 0 && segW > 0 ? (
        <Animated.View pointerEvents="none" style={[{ position: "absolute", top: inset, left: inset, width: segW, height: 44 - inset * 2, borderRadius: 22, backgroundColor: c.inkBtn }, thumb]} />
      ) : null}
      <View style={{ flexDirection: "row", flex: 1 }}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={String(o.value)}
              onPress={() => { if (!on) { tap(); onChange(o.value); } }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={o.label}
              style={{ flex: 1, minHeight: 44, marginVertical: -inset, alignItems: "center", justifyContent: "center" }}
            >
              <Txt variant="label" numberOfLines={1} style={{ color: on ? c.onInk : c.text2, fontWeight: on ? "700" : "600" }}>{o.label}</Txt>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** 44 x 44 back chevron for screens that draw their own header. */
export function BackButton({ onPress, label = "Back" }: { onPress?: () => void; label?: string }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={() => { tap(); if (onPress) onPress(); else router.canGoBack() ? router.back() : router.replace("/"); }}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: 4, bottom: 4, left: 4, right: 12 }}
      style={({ pressed }) => [{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }, pressed && { opacity: 0.45 }]}
    >
      <Icon name="chevronLeft" size={22} color={c.text} />
    </Pressable>
  );
}
