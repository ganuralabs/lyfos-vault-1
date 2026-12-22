// Settings building blocks on the shared primitives: section label, grouped list,
// 56 pt row, inline SegmentedControl and a switch row. Everything reads from
// useTheme(). Every tap target is at least 44 pt.

import React, { useState } from "react";
import { Pressable, Switch, View, useWindowDimensions } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { router } from "expo-router";
import { Group, Press, SectionLabel, Txt, tap, thud } from "../../ui";
import { Icon, type IconName } from "../../icons";
import { useMotion, useTheme } from "../../ThemeContext";
import { gutterFor, layout, motion, radii } from "../../theme";

/** Large text mode (Dynamic Type above 1.4): screens switch to stacked variants. */
export function useLargeText() {
  const { fontScale } = useWindowDimensions();
  return fontScale > 1.4;
}

export function useGutter() {
  const { width } = useWindowDimensions();
  return gutterFor(width);
}

/** Section label: sentence case 13/18 text3, 32 above and 8 below its list (the shared `SectionLabel`). */
export function Caption({ children }: { children: string }) {
  return <SectionLabel>{children}</SectionLabel>;
}

/** Grouped list: radius 20 on `surface`, hairline, separators inset 16. */
export function ListGroup({ children }: { children: React.ReactNode }) {
  return <Group>{children}</Group>;
}

/** Settings row, 56 pt minimum. Bare 24 pt icon, 12 gap. Large text stacks title over value. */
export function ListRow({ title, subtitle, value, icon, onPress, chevron, expanded, trailing, tone = "default", disabled, accessibilityHint, children }: {
  title: string; subtitle?: string; value?: string; icon?: IconName; onPress?: () => void; chevron?: boolean; expanded?: boolean;
  trailing?: React.ReactNode; tone?: "default" | "danger"; disabled?: boolean; accessibilityHint?: string; children?: React.ReactNode;
}) {
  const { c } = useTheme();
  const large = useLargeText();
  const showChevron = chevron ?? !!onPress;
  const titleColor = tone === "danger" ? c.danger : c.text;
  const body = (
    <View style={{ minHeight: layout.rowSettings, paddingHorizontal: 16, paddingVertical: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 1, flexGrow: 1 }}>
        {icon ? <View style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center", marginRight: 12 }}><Icon name={icon} size={24} color={tone === "danger" ? c.danger : c.text2} /></View> : null}
        <View style={{ flexShrink: 1, paddingRight: large ? 0 : 12 }}>
          <Txt variant="bodyMedium" style={{ color: titleColor }}>{title}</Txt>
          {subtitle ? <Txt variant="caption" style={{ marginTop: 2 }}>{subtitle}</Txt> : null}
          {/* Large text: the value sits under the title, so the chevron stays at the right edge of the row. */}
          {large && value ? <Txt variant="caption" style={{ marginTop: 4 }} numberOfLines={3}>{value}</Txt> : null}
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", flexShrink: large ? 0 : 1 }}>
        {!large && value ? <Txt variant="caption" style={{ flexShrink: 1, textAlign: "right" }} numberOfLines={1}>{value}</Txt> : null}
        {trailing}
        {showChevron ? <Icon name={expanded ? "chevronDown" : "chevronRight"} size={20} color={c.faint} style={{ marginLeft: 8 }} /> : null}
      </View>
    </View>
  );
  if (!onPress) return <View>{body}{children}</View>;
  return (
    <View>
      <Press
        onPress={onPress}
        disabled={disabled}
        scaleTo={1}
        focusInset
        accessibilityRole="button"
        accessibilityLabel={value ? `${title}, ${value}` : title}
        accessibilityHint={accessibilityHint}
        accessibilityState={expanded === undefined ? { disabled: !!disabled } : { expanded, disabled: !!disabled }}
        pressedStyle={{ backgroundColor: c.raised }}
      >
        {body}
      </Press>
      {children}
    </View>
  );
}

/** Row with a switch. A disabled switch says why in the subtitle. */
export function SwitchRow({ icon, title, subtitle, value, onValueChange, disabled }: { icon?: IconName; title: string; subtitle?: string; value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <ListRow
      icon={icon}
      title={title}
      subtitle={subtitle}
      chevron={false}
      trailing={
        <Switch
          value={value}
          disabled={disabled}
          onValueChange={(v) => { thud(); onValueChange(v); }}
          trackColor={{ true: c.accent, false: c.track }}
          thumbColor="#FFFFFF"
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
              <Txt variant="body">{o.label}</Txt>
              {on ? <Icon name="check" size={20} color={c.accent} /> : null}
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
      style={{ height: 44, borderRadius: radii.control, backgroundColor: c.raised, padding: inset, marginTop: 4 }}
    >
      {idx >= 0 && segW > 0 ? (
        <Animated.View pointerEvents="none" style={[{ position: "absolute", top: inset, left: inset, width: segW, height: 44 - inset * 2, borderRadius: radii.control - inset, backgroundColor: c.ink }, thumb]} />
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
              <Txt variant="captionMedium" numberOfLines={1} style={{ color: on ? c.onInk : c.text2 }}>{o.label}</Txt>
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
      <Icon name="chevronLeft" size={24} color={c.text} />
    </Pressable>
  );
}
