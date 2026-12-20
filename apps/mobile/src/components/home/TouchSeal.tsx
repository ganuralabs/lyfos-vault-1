// The Home ring. Six arcs, one per life area, each a 44 pt touch target.
// Touch an arc and it swells while the centre answers with the area's name and
// state; release inside to open the area. Reads from the theme (light + dark).

import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Circle, G } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";
import { router } from "expo-router";
import { fonts, AreaState } from "../../theme";
import { useMotion, useTheme } from "../../ThemeContext";
import { tap, thud } from "../../ui";
import { recordsLabel } from "./needs";

const ACircle = Animated.createAnimatedComponent(Circle);
const SEGMENTS = 6;
const GAP_DEG = 9;
const TARGET = 44;

export type RingArea = { id: string; label: string; state: AreaState; count: number };

function Arc({ index, r, cx, base, color, track, lit, active, delay, reduce }: {
  index: number; r: number; cx: number; base: number; color: string; track: string; lit: number; active: boolean; delay: number; reduce: boolean;
}) {
  const { easings, spring } = useMotion();
  const circ = 2 * Math.PI * r;
  const segLen = circ / SEGMENTS - (circ * GAP_DEG) / 360;
  const p = useSharedValue(reduce ? lit : 0);
  const w = useSharedValue(base);
  useEffect(() => {
    if (reduce) { p.value = lit; return; }
    p.value = withDelay(delay, withTiming(lit, { duration: 900, easing: easings.easeOut }));
  }, [lit, reduce]);
  useEffect(() => {
    const to = active ? base + 2 : base;
    w.value = reduce ? to : withSpring(to, spring.pop);
  }, [active, reduce, base]);
  // Round caps draw a dot even at zero length, so unlit arcs are hidden.
  const litProps = useAnimatedProps(() => ({
    strokeDasharray: [segLen * p.value, circ],
    strokeOpacity: p.value > 0.02 ? 1 : 0,
    strokeWidth: w.value
  }));
  const trackProps = useAnimatedProps(() => ({ strokeWidth: w.value }));
  const rotation = -90 + (index * 360) / SEGMENTS + GAP_DEG / 2;
  return (
    <G rotation={rotation} origin={`${cx}, ${cx}`}>
      <ACircle cx={cx} cy={cx} r={r} stroke={track} fill="none" strokeDasharray={[segLen, circ]} strokeLinecap="round" animatedProps={trackProps} />
      <ACircle cx={cx} cy={cx} r={r} stroke={color} fill="none" strokeLinecap="round" animatedProps={litProps} />
    </G>
  );
}

function useCountUp(target: number, reduce: boolean, ms = 1100) {
  const [v, setV] = useState(reduce ? target : 0);
  useEffect(() => {
    if (reduce) { setV(target); return; }
    const start = Date.now();
    let raf: any;
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / ms);
      setV(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, reduce]);
  return v;
}

export function TouchSeal({ areas, percent, size = 260, empty = false, loading = false }: {
  areas: RingArea[]; percent: number; size?: number; empty?: boolean; loading?: boolean;
}) {
  const { c, tone } = useTheme();
  const { reduce } = useMotion();
  const width = Math.max(6, size * 0.045);
  const cx = size / 2;
  const r = cx - width;
  const shown = useCountUp(loading ? 0 : percent, reduce);
  const [active, setActive] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } };
  useEffect(() => clear, []);

  // Centre crossfade: 0 = the percentage, 1 = the touched area.
  const sel = useSharedValue(0);
  const [shownArea, setShownArea] = useState<RingArea | null>(null);
  useEffect(() => {
    if (active != null) setShownArea(areas[active] ?? null);
    sel.value = withTiming(active != null ? 1 : 0, { duration: 150 });
  }, [active]);
  const aPct = useAnimatedStyle(() => ({ opacity: 1 - sel.value }));
  const aArea = useAnimatedStyle(() => ({ opacity: sel.value }));

  const summary = loading ? "Loading your vault" : empty ? "Your vault is empty. Eight areas to fill." : `${percent} percent protected`;

  const stateLine = (a: RingArea) => {
    if (a.count === 0) return { text: "Nothing saved yet", color: c.text2 };
    const t = tone[a.state];
    return { text: `${t.label}, ${recordsLabel(a.count)}`, color: t.ink };
  };

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        {/* the engraved rim */}
        <Circle cx={cx} cy={cx} r={r - width * 2.2} stroke={c.hairline} strokeWidth={1} fill="none" />
        {areas.map((a, i) => (
          <Arc key={a.id} index={i} r={r} cx={cx} base={width} track={c.track} color={tone[a.state].fg}
            lit={loading || a.state === "exposed" ? 0 : 1} active={active === i} delay={160 + i * 90} reduce={reduce} />
        ))}
      </Svg>

      {/* Centre. Read first by VoiceOver, then the six arcs clockwise. */}
      {!loading ? (
        <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: size, height: size, alignItems: "center", justifyContent: "center" }}
          accessible accessibilityLabel={summary}>
          <Animated.View style={[{ alignItems: "center" }, aPct]}>
            {empty ? (
              <Text maxFontSizeMultiplier={1.15} style={{ fontFamily: fonts.serifLight, fontSize: size * 0.17, lineHeight: size * 0.2, letterSpacing: -1, color: c.text }}>Begin</Text>
            ) : (
              <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
                <Text maxFontSizeMultiplier={1.15} style={{ fontFamily: fonts.serifLight, fontSize: size * 0.27, lineHeight: size * 0.31, letterSpacing: -2, color: c.text }}>{shown}</Text>
                <Text maxFontSizeMultiplier={1.15} style={{ fontFamily: fonts.serifLight, fontSize: size * 0.1, lineHeight: size * 0.13, color: c.text3, marginTop: size * 0.035, marginLeft: 2 }}>%</Text>
              </View>
            )}
            <Text maxFontSizeMultiplier={1.15} style={{ fontSize: 12, fontWeight: "600", letterSpacing: 1.1, color: c.text3, marginTop: 2 }}>{empty ? "EIGHT AREAS" : "PROTECTED"}</Text>
          </Animated.View>
          <Animated.View style={[{ position: "absolute", alignItems: "center", width: size * 0.56 }, aArea]}>
            {shownArea ? (
              <>
                <Text maxFontSizeMultiplier={1.15} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.serifLight, fontSize: size * 0.115, lineHeight: size * 0.14, letterSpacing: -0.8, color: c.text }}>{shownArea.label}</Text>
                <Text maxFontSizeMultiplier={1.15} numberOfLines={2} style={{ fontSize: 13, lineHeight: 17, fontWeight: "600", textAlign: "center", marginTop: 4, color: empty ? c.text3 : stateLine(shownArea).color }}>
                  {empty ? "Not started" : stateLine(shownArea).text}
                </Text>
              </>
            ) : null}
          </Animated.View>
        </View>
      ) : null}

      {/* Six 44 pt targets centred on the arc midpoints: -60, 0, 60, 120, 180, 240 degrees. */}
      {!loading ? areas.map((a, i) => {
        const ang = ((-90 + i * 60 + 30) * Math.PI) / 180;
        const left = cx + r * Math.cos(ang) - TARGET / 2;
        const top = cx + r * Math.sin(ang) - TARGET / 2;
        const stateWord = a.count === 0 ? "Nothing saved" : tone[a.state].label;
        return (
          <Pressable key={a.id} accessibilityRole="button"
            accessibilityLabel={`${a.label}. ${stateWord}. ${recordsLabel(a.count)}. Opens area.`}
            onPressIn={() => { clear(); setActive(i); tap(); }}
            onPressOut={() => { clear(); timer.current = setTimeout(() => setActive(null), 1200); }}
            onPress={() => { thud(); router.push(`/area/${a.id}`); }}
            style={{ position: "absolute", left, top, width: TARGET, height: TARGET, borderRadius: TARGET / 2 }} />
        );
      }) : null}
    </View>
  );
}
