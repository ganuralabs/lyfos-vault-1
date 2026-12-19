// The orbit is the page. Five key holders around the Lyfos mark; an outer
// three-of-five arc that lights, one segment at a time, as each person joins.
// Each node is its own button (52 pt). Animations are finite and honour
// Reduce Motion.

import React, { useEffect, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle, G, Line } from "react-native-svg";
import Animated, {
  Easing, cancelAnimation, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming
} from "react-native-reanimated";
import { Icon } from "../../icons";
import { LyfosGlyph } from "../Seal";
import { Txt, success, tap } from "../../ui";
import { useTheme, useMotion } from "../../ThemeContext";
import { motion } from "../../theme";

const ACircle = Animated.createAnimatedComponent(Circle);

export const ORBIT_TOTAL = 5;
const SIZE = 320;
const CX = SIZE / 2;
const R = 118;            // node orbit
const R_ARC = 148;        // threshold arc
const NODE = 52;
const CORE = 80;
const ARC_DEG = 62;

const angleOf = (i: number) => -90 + (i * 360) / ORBIT_TOTAL;
const pointOf = (i: number, r: number) => {
  const a = (angleOf(i) * Math.PI) / 180;
  return { x: CX + r * Math.cos(a), y: CX + r * Math.sin(a) };
};

export type OrbitHolder = { name: string; email?: string };

export function OrbitV2({ holders, loading, ready, onFilled, onEmpty }: {
  holders: OrbitHolder[]; loading?: boolean; ready?: boolean;
  onFilled: (index: number) => void; onEmpty: (index: number) => void;
}) {
  const { c, isDark, shadow } = useTheme();
  const { reduce } = useMotion();
  const filled = Math.min(holders.length, ORBIT_TOTAL);
  const nextEmpty = filled < ORBIT_TOTAL ? filled : -1;

  // Core halo: one pulse when the circle becomes complete (not on first paint).
  const halo = useSharedValue(1);
  const wasReady = useRef(!!ready);
  useEffect(() => {
    if (ready && !wasReady.current) {
      success();
      if (!reduce) halo.value = withSequence(withTiming(1.12, { duration: 240 }), withSpring(1, motion.spring.pop));
    }
    wasReady.current = !!ready;
  }, [ready, reduce]);
  const haloStyle = useAnimatedStyle(() => ({ transform: [{ scale: halo.value }] }));

  const arcLen = (2 * Math.PI * R_ARC * ARC_DEG) / 360;
  const circ = 2 * Math.PI * R_ARC;

  return (
    <View style={{ width: SIZE, height: SIZE }}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg width={SIZE} height={SIZE}>
          <Circle cx={CX} cy={CX} r={R} stroke={c.hairline} strokeWidth={1} strokeDasharray="2 5" fill="none" />
          {Array.from({ length: ORBIT_TOTAL }).map((_, i) => {
            const a = pointOf(i, CORE / 2 + 6), b = pointOf(i, R - NODE / 2 - 2);
            const on = i < filled;
            return <Line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={on ? c.green : c.hairline} strokeOpacity={on ? 0.45 : 1} strokeWidth={1} />;
          })}
          {Array.from({ length: ORBIT_TOTAL }).map((_, i) => (
            <ThresholdArc key={i} index={i} lit={i < filled && !loading} circ={circ} arcLen={arcLen} />
          ))}
        </Svg>
      </View>

      <Animated.View
        pointerEvents="none"
        style={[st.core, {
          left: CX - CORE / 2, top: CX - CORE / 2,
          backgroundColor: isDark ? c.surfaceHi : c.slip,
          borderWidth: isDark ? StyleSheet.hairlineWidth : 0, borderColor: c.hairline,
          ...(isDark ? {} : shadow.float)
        }, haloStyle]}
        accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      >
        <LyfosGlyph size={32} color={isDark ? c.text : c.onSlip} />
      </Animated.View>

      {Array.from({ length: ORBIT_TOTAL }).map((_, i) => {
        const p = pointOf(i, R);
        const h = holders[i];
        const on = !!h && !loading;
        const label = on ? h.name : loading ? "" : "Invite";
        return (
          <Pressable
            key={i}
            disabled={loading}
            onPress={() => { tap(); on ? onFilled(i) : onEmpty(i); }}
            accessibilityRole="button"
            accessibilityLabel={on ? `Key holder ${i + 1} of 5: ${h.name}. Confirmed. Opens details.` : `Key holder ${i + 1} of 5. Empty. Invite someone.`}
            style={({ pressed }) => [st.node, { left: p.x - NODE / 2, top: p.y - NODE / 2, opacity: pressed ? 0.7 : 1 }]}
          >
            {i === nextEmpty && filled === 0 && !loading && !reduce ? <Breath color={c.textFaint} /> : null}
            <View style={[
              st.disc,
              on
                ? { backgroundColor: c.surface, borderWidth: 2, borderColor: c.green, ...shadow.card }
                : { backgroundColor: loading ? c.track : c.bg, borderWidth: loading ? 0 : 1, borderStyle: "dashed", borderColor: c.textFaint }
            ]}>
              {on ? <Txt variant="title3">{(h.name[0] ?? "•").toUpperCase()}</Txt>
                : loading ? null : <Icon name="plus" size={18} color={c.text3} />}
            </View>
            {label ? (
              <View style={st.labelWrap} pointerEvents="none">
                <Txt variant="footnote" numberOfLines={1} style={[st.label, { backgroundColor: c.bg, color: on ? c.text2 : i === nextEmpty ? c.text : c.text3 }]}>{label}</Txt>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** One 62-degree segment of the outer arc, drawn 0 to full in 600 ms when it lights. */
function ThresholdArc({ index, lit, circ, arcLen }: { index: number; lit: boolean; circ: number; arcLen: number }) {
  const { c } = useTheme();
  const { reduce } = useMotion();
  const p = useSharedValue(lit ? 1 : 0);
  useEffect(() => {
    const to = lit ? 1 : 0;
    if (reduce) { p.value = to; return; }
    p.value = withDelay(lit ? 120 : 0, withTiming(to, { duration: 600, easing: easingOut }));
  }, [lit, reduce]);
  const props = useAnimatedProps(() => ({
    strokeDasharray: [arcLen * p.value, circ],
    strokeOpacity: p.value > 0.02 ? 1 : 0
  }));
  const rotation = angleOf(index) - ARC_DEG / 2;
  return (
    <G rotation={rotation} origin={`${CX}, ${CX}`}>
      <Circle cx={CX} cy={CX} r={R_ARC} stroke={c.hairline} strokeWidth={3} fill="none" strokeDasharray={[arcLen, circ]} strokeLinecap="round" />
      <ACircle cx={CX} cy={CX} r={R_ARC} stroke={c.green} strokeWidth={3} fill="none" strokeLinecap="round" animatedProps={props} />
    </G>
  );
}

const easingOut = Easing.bezier(...motion.bezier.easeOut);

/** A single slow ring pulse around the first empty node: 2.4 s, three times, then rest. */
function Breath({ color }: { color: string }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = 0;
    t.value = withRepeat(withTiming(1, { duration: 2400, easing: easingOut }), 3, false);
    return () => cancelAnimation(t);
  }, []);
  const a = useAnimatedStyle(() => ({ opacity: 0.55 * (1 - t.value), transform: [{ scale: 1 + 0.45 * t.value }] }));
  return <Animated.View pointerEvents="none" style={[st.breath, { borderColor: color }, a]} />;
}

const st = StyleSheet.create({
  core: { position: "absolute", width: CORE, height: CORE, borderRadius: CORE / 2, alignItems: "center", justifyContent: "center" },
  node: { position: "absolute", width: NODE, height: NODE, alignItems: "center", justifyContent: "center" },
  disc: { width: NODE, height: NODE, borderRadius: NODE / 2, alignItems: "center", justifyContent: "center" },
  breath: { position: "absolute", width: NODE, height: NODE, borderRadius: NODE / 2, borderWidth: 1.5 },
  labelWrap: { position: "absolute", top: NODE + 2, width: 76, left: (NODE - 76) / 2, alignItems: "center" },
  // The label sits on the page colour so it cuts a small gap in the outer arc instead of printing over it.
  label: { maxWidth: 76, textAlign: "center", fontSize: 13, lineHeight: 17, paddingHorizontal: 3, borderRadius: 6, overflow: "hidden" }
});
