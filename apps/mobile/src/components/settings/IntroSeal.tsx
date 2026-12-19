// Handoff seal: six arcs draw once (80 ms apart, 380 ms each) and rest half
// lit. No loop, no breath. `opened` lights arcs 4 to 6 green as the browser
// opens. Reduce Motion: arcs appear in their final state.

import React, { useEffect } from "react";
import { View } from "react-native";
import Svg, { Circle, G } from "react-native-svg";
import Animated, { Easing, useAnimatedProps, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { useMotion, useTheme } from "../../ThemeContext";
import { LyfosGlyph } from "../Seal";

const ACircle = Animated.createAnimatedComponent(Circle);
const SEGMENTS = 6;
const GAP_DEG = 9;

function Arc({ index, r, cx, width, color, target, delay, duration }: {
  index: number; r: number; cx: number; width: number; color: string; target: number; delay: number; duration: number;
}) {
  const { reduce } = useMotion();
  const circ = 2 * Math.PI * r;
  const segLen = circ / SEGMENTS - (circ * GAP_DEG) / 360;
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = reduce ? target : withDelay(delay, withTiming(target, { duration, easing: Easing.bezier(0.22, 1, 0.36, 1) }));
  }, [target, reduce]);
  const props = useAnimatedProps(() => ({ strokeDasharray: [segLen * p.value, circ], strokeOpacity: p.value > 0.02 ? 1 : 0 }));
  const rotation = -90 + (index * 360) / SEGMENTS + GAP_DEG / 2;
  return (
    <G rotation={rotation} origin={`${cx}, ${cx}`}>
      <ACircle cx={cx} cy={cx} r={r} stroke={color} strokeWidth={width} fill="none" strokeLinecap="round" animatedProps={props} />
    </G>
  );
}

export function IntroSeal({ size = 132, opened = false }: { size?: number; opened?: boolean }) {
  const { c } = useTheme();
  const width = Math.max(4, size * 0.032);
  const cx = size / 2;
  const r = cx - width;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        {Array.from({ length: SEGMENTS }).map((_, i) => (
          <Arc key={i} index={i} r={r} cx={cx} width={width} color={i < 3 ? c.nightText : c.nightLine} target={1} delay={i * 80} duration={380} />
        ))}
        {[3, 4, 5].map((i) => (
          <Arc key={`o${i}`} index={i} r={r} cx={cx} width={width} color={c.greenBright} target={opened ? 1 : 0} delay={(i - 3) * 120} duration={380} />
        ))}
      </Svg>
      <LyfosGlyph size={size * 0.26} color={opened ? c.greenBright : c.nightText} open={opened} />
    </View>
  );
}
