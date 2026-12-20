// The Vault filter: six area marks, evenly spread. Tap one to filter, tap it
// again to clear. The chosen mark swells, the rest recede, and one serif line
// names what is showing ("Money · 5").

import React, { useEffect } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { AREAS } from "../../lib/areas";
import { Txt, tap } from "../../ui";
import { motion } from "../../theme";
import { useMotion } from "../../ThemeContext";
import { AreaMark } from "./AreaMark";

type Counts = Record<string, number>;

function Cell({ area, count, selected, dimmed, pulse, labelBelow, onPress }: {
  area: (typeof AREAS)[number]; count: number; selected: boolean; dimmed: boolean; pulse: number; labelBelow: boolean; onPress: () => void;
}) {
  const { reduce, easings } = useMotion();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value = withTiming(dimmed ? 0.4 : 1, { duration: reduce ? motion.duration.fast : motion.duration.base, easing: easings.easeOut });
    if (reduce) { scale.value = 1; return; }
    scale.value = withSpring(selected ? 1.12 : 1, motion.spring.pop);
  }, [selected, dimmed, reduce]);
  // A record was just added to this area: swell once and settle.
  useEffect(() => {
    if (!pulse || reduce) return;
    scale.value = withSequence(withSpring(1.3, motion.spring.pop), withSpring(selected ? 1.12 : 1, motion.spring.pop));
  }, [pulse]);
  const a = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));
  return (
    <Pressable onPress={onPress} accessibilityRole="tab" accessibilityLabel={`${area.label}, ${count} ${count === 1 ? "record" : "records"}`}
      accessibilityState={{ selected }} style={[st.cell, labelBelow && st.cellLabel]}>
      <Animated.View style={[{ alignItems: "center" }, a]}>
        <AreaMark areaId={area.id} size={32} />
        {labelBelow ? <Txt variant="label" numberOfLines={1} style={{ marginTop: 6, textAlign: "center" }}>{area.label}</Txt> : null}
      </Animated.View>
    </Pressable>
  );
}

export function AreaStrip({ counts, selected, onSelect, pulse }: {
  counts: Counts; selected: string | null; onSelect: (id: string | null) => void; pulse?: { id: string; n: number } | null;
}) {
  const { fontScale } = useWindowDimensions();
  const large = fontScale > 1.4;
  const { reduce } = useMotion();
  const sel = selected ? AREAS.find((a) => a.id === selected) : null;
  const cells = AREAS.map((a) => (
    <Cell key={a.id} area={a} count={counts[a.id] ?? 0} selected={selected === a.id} dimmed={!!selected && selected !== a.id}
      pulse={pulse?.id === a.id ? pulse.n : 0} labelBelow={large}
      onPress={() => { tap(); onSelect(selected === a.id ? null : a.id); }} />
  ));
  return (
    <View>
      <View accessibilityRole="tablist" style={large ? st.grid : st.row}>{cells}</View>
      <View style={st.caption} accessibilityLiveRegion="polite">
        {sel ? (
          <Animated.View key={sel.id} entering={FadeIn.duration(reduce ? motion.duration.fast : motion.duration.base)} exiting={FadeOut.duration(motion.duration.fast)}>
            <Txt variant="title3" style={{ textAlign: "center" }}>{sel.label} · {counts[sel.id] ?? 0}</Txt>
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between" },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 },
  cell: { flex: 1, maxWidth: 44, minHeight: 52, alignItems: "center", justifyContent: "center" },
  cellLabel: { width: "33%", minHeight: 72, paddingVertical: 6 },
  caption: { minHeight: 32, alignItems: "center", justifyContent: "center", marginTop: 4 }
});
