// "4 areas protected": the finished areas, folded to one line. Tap to open
// them inline as compact rows.

import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { router } from "expo-router";
import { Icon } from "../../icons";
import { useMotion, useTheme } from "../../ThemeContext";
import { Txt, tap } from "../../ui";
import { AreaGlyph } from "./AreaGlyph";
import { protectedAreasLabel, recordsLabel } from "./needs";

export type FoldArea = { id: string; label: string; count: number; index: number };

export function ProtectedFold({ areas }: { areas: FoldArea[] }) {
  const { c, tone } = useTheme();
  const { reduce, spring } = useMotion();
  const [open, setOpen] = useState(false);
  const rot = useSharedValue(0);
  useEffect(() => { rot.value = reduce ? (open ? 1 : 0) : withTiming(open ? 1 : 0, { duration: 220 }); }, [open, reduce]);
  const chev = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value * 180}deg` }] }));
  if (areas.length === 0) return null;
  const label = protectedAreasLabel(areas.length);

  return (
    <Animated.View layout={reduce ? undefined : LinearTransition.springify().damping(spring.layout.damping).stiffness(spring.layout.stiffness)}
      style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hairline }}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }}
        accessibilityHint={open ? "Hides the list" : "Shows the list"}
        onPress={() => { tap(); setOpen((v) => !v); }}
        style={({ pressed }) => [st.head, pressed && { backgroundColor: c.bgDeep }]}>
        <Txt variant="callout" style={{ fontSize: 15, color: c.text2, flex: 1 }}>{label}</Txt>
        <Animated.View style={chev}><Icon name="chevronDown" size={18} color={c.textFaint} /></Animated.View>
      </Pressable>
      {open ? areas.map((a) => (
        <Animated.View key={a.id} entering={reduce ? FadeIn.duration(150) : FadeIn.duration(180)} exiting={FadeOut.duration(120)}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${a.label}. Protected. ${recordsLabel(a.count)}. Opens area.`}
            onPress={() => { tap(); router.push(`/area/${a.id}`); }}
            style={({ pressed }) => [st.sub, pressed && { backgroundColor: c.bgDeep }]}>
            <AreaGlyph index={a.index} size={28} color={tone.protected.fg} />
            <Txt variant="folio" style={{ flex: 1, marginLeft: 16 }}>{a.label}</Txt>
            <Txt variant="footnote" style={{ color: c.text3 }}>{recordsLabel(a.count)}</Txt>
          </Pressable>
        </Animated.View>
      )) : null}
    </Animated.View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", minHeight: 52 },
  sub: { flexDirection: "row", alignItems: "center", minHeight: 52, paddingVertical: 8 }
});
