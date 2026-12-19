// Quiet placeholder lines. The shimmer is a slow opacity breath that stops
// after six cycles; with Reduce Motion it is a static tone.

import React, { useEffect } from "react";
import { DimensionValue, View } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { useColors, useMotion } from "../../ThemeContext";

export function Skeleton({ width = "100%", height = 14, radius = 7, style }: { width?: DimensionValue; height?: number; radius?: number; style?: any }) {
  const c = useColors();
  const { reduce } = useMotion();
  const o = useSharedValue(reduce ? 0.7 : 1);
  useEffect(() => {
    if (reduce) { o.value = 0.7; return; }
    o.value = withRepeat(withTiming(0.55, { duration: 700, easing: Easing.inOut(Easing.quad) }), 6, true);
    return () => cancelAnimation(o);
  }, [reduce]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: c.track }, a, style]} />;
}

/** Three folio-shaped lines under a heading. */
export function FolioSkeleton({ gutter }: { gutter: number }) {
  return (
    <View accessible accessibilityLabel="Loading records" accessibilityRole="progressbar" style={{ paddingHorizontal: gutter }}>
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 32 }}>
        <Skeleton width={28} height={28} radius={14} />
        <Skeleton width={140} height={22} style={{ marginLeft: 12 }} />
      </View>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ minHeight: 64, paddingVertical: 12, justifyContent: "center" }}>
          <Skeleton width={i === 1 ? "46%" : "62%"} height={18} />
          <Skeleton width={i === 1 ? "30%" : "38%"} height={11} style={{ marginTop: 8 }} />
        </View>
      ))}
    </View>
  );
}
