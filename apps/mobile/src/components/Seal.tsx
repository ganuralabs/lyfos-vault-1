// The Seal — Lyfos' signature mark.
//
// Six arcs, one per life area, around a quiet centre. On Home each arc
// takes its area's state colour; on the lock screen the arcs light up
// one by one while the key is derived, so the wait feels like the vault
// opening rather than the phone thinking.

import React, { useEffect } from "react";
import { View, Text, ViewStyle } from "react-native";
import Svg, { Circle, G, Defs, RadialGradient, Stop } from "react-native-svg";
import Animated, {
  Easing, cancelAnimation, useAnimatedProps, useSharedValue, withDelay, withRepeat, withSequence, withTiming, withSpring
} from "react-native-reanimated";
import { fonts, AreaState } from "../theme";
import { useTheme } from "../ThemeContext";
import { useReducedMotion, useScreenFocused } from "../ui";

const ACircle = Animated.createAnimatedComponent(Circle);

const SEGMENTS = 6;
const GAP_DEG = 9;

function Arc({ index, r, cx, stroke, width, color, progress, delay }: {
  index: number; r: number; cx: number; stroke?: string; width: number; color: string; progress: number; delay: number;
}) {
  const circ = 2 * Math.PI * r;
  const segLen = (circ / SEGMENTS) - (circ * GAP_DEG / 360);
  const reduced = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    if (reduced) { p.value = progress; return; }
    p.value = withDelay(delay, withTiming(progress, { duration: 900, easing: Easing.bezier(0.22, 1, 0.36, 1) }));
  }, [progress, reduced]);
  // Round caps draw a dot even for a zero-length dash, so hide unlit arcs.
  const props = useAnimatedProps(() => ({
    strokeDasharray: [segLen * p.value, circ],
    strokeOpacity: p.value > 0.02 ? 1 : 0,
  }));
  const rotation = -90 + (index * 360) / SEGMENTS + GAP_DEG / 2;
  return (
    <G rotation={rotation} origin={`${cx}, ${cx}`}>
      {stroke ? (
        <Circle cx={cx} cy={cx} r={r} stroke={stroke} strokeWidth={width} fill="none"
          strokeDasharray={[segLen, circ]} strokeLinecap="round" />
      ) : null}
      <ACircle cx={cx} cy={cx} r={r} stroke={color} strokeWidth={width} fill="none"
        strokeLinecap="round" animatedProps={props} />
    </G>
  );
}

export function HealthSeal({ states, percent, size = 220, style }: { states: AreaState[]; percent: number; size?: number; style?: ViewStyle }) {
  const width = Math.max(6, size * 0.045);
  const cx = size / 2;
  const r = cx - width;
  const shown = useCountUp(percent);
  const { c, tone } = useTheme();
  return (
    <View style={[{ width: size, height: size, alignItems: "center", justifyContent: "center" }, style]}>
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        {/* faint inner ring = the engraved rim */}
        <Circle cx={cx} cy={cx} r={r - width * 2.2} stroke={c.hairline} strokeWidth={1} fill="none" />
        {states.map((st, i) => (
          <Arc key={i} index={i} r={r} cx={cx} width={width}
            stroke={c.track}
            color={tone[st].fg}
            progress={st === "exposed" ? 0 : 1}
            delay={160 + i * 90} />
        ))}
      </Svg>
      <View style={{ alignItems: "center" }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
          <Text maxFontSizeMultiplier={1.15} style={{ fontFamily: fonts.serifLight, fontSize: size * 0.27, lineHeight: size * 0.31, letterSpacing: -2, color: c.text }}>{shown}</Text>
          <Text maxFontSizeMultiplier={1.15} style={{ fontFamily: fonts.serifLight, fontSize: size * 0.1, lineHeight: size * 0.13, color: c.text3, marginTop: size * 0.035, marginLeft: 2 }}>%</Text>
        </View>
        <Text maxFontSizeMultiplier={1.15} style={{ fontSize: 12, fontWeight: "600", letterSpacing: 1.1, color: c.text3, marginTop: 2 }}>PROTECTED</Text>
      </View>
    </View>
  );
}

/** Lock-screen seal. `phase`: idle (breathing), working (arcs fill in turn), open (all lit), error (shake handled by parent). */
export function LockSeal({ phase, size = 168 }: { phase: "idle" | "working" | "open" | "error"; size?: number }) {
  const { c } = useTheme();
  const width = Math.max(4, size * 0.032);
  const cx = size / 2;
  const r = cx - width;
  const breath = useSharedValue(0);
  // t runs on the UI thread, so the arcs keep moving while the JS thread is
  // busy deriving the key (Argon2id blocks JS for seconds).
  const t = useSharedValue(0);
  // Idle sweep: one bright arc travels the ring slowly, so the door feels alive.
  const sweep = useSharedValue(-10);
  const reduced = useReducedMotion();
  const focused = useScreenFocused();
  // Infinite loops only run while the screen is focused and motion is allowed,
  // so the app can go idle in the background.
  const loops = focused && !reduced;

  useEffect(() => {
    if (!loops) { cancelAnimation(breath); breath.value = 0.5; return; }
    breath.value = withRepeat(withSequence(
      withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
      withTiming(0, { duration: 2200, easing: Easing.inOut(Easing.sin) })
    ), -1);
    return () => cancelAnimation(breath);
  }, [loops]);

  useEffect(() => {
    if (phase !== "idle" || !focused) { cancelAnimation(sweep); sweep.value = reduced && phase === "idle" ? 0.5 : -10; return; }
    if (reduced) { sweep.value = 0.5; return; }
    sweep.value = 0;
    sweep.value = withRepeat(withTiming(6, { duration: 9000, easing: Easing.linear }), -1);
    return () => cancelAnimation(sweep);
  }, [phase, reduced, focused]);

  useEffect(() => {
    if (reduced || !focused) {
      cancelAnimation(t);
      t.value = phase === "open" ? 6 : phase === "working" ? 3 : 0;
      return;
    }
    if (phase === "working") {
      t.value = 0;
      // Fill arcs 1→6 in turn, hold, then let them fade and go again.
      t.value = withRepeat(withSequence(
        withTiming(6, { duration: 6 * 380, easing: Easing.linear }),
        withTiming(6.6, { duration: 420 }),
        withTiming(0, { duration: 0 })
      ), -1);
    } else if (phase === "open") {
      t.value = withTiming(6, { duration: 520, easing: Easing.bezier(0.22, 1, 0.36, 1) });
    } else {
      t.value = withTiming(0, { duration: 300 });
    }
    return () => cancelAnimation(t);
  }, [phase, reduced, focused]);

  const haloProps = useAnimatedProps(() => ({ opacity: 0.02 + breath.value * 0.04, r: r * (0.5 + breath.value * 0.04) }));

  const tint = phase === "error" ? c.nightRed : phase === "open" ? c.greenBright : c.nightText;

  const glow = size * 2.2;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={glow} height={glow} style={{ position: "absolute" }} pointerEvents="none">
        <Defs>
          <RadialGradient id="lockGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={phase === "open" ? c.greenBright : "#F3E6C8"} stopOpacity={phase === "open" ? 0.22 : 0.13} />
            <Stop offset="0.55" stopColor={phase === "open" ? c.greenBright : "#F3E6C8"} stopOpacity={0.04} />
            <Stop offset="1" stopColor="#F3E6C8" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={glow / 2} cy={glow / 2} r={glow / 2} fill="url(#lockGlow)" />
      </Svg>
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Circle cx={cx} cy={cx} r={r - width * 3.2} stroke={c.nightLine} strokeWidth={1} fill="none" />
        <ACircle cx={cx} cy={cx} fill={c.nightText} animatedProps={haloProps} />
        {Array.from({ length: SEGMENTS }).map((_, i) => (
          <LockArc key={i} index={i} r={r} cx={cx} width={width} color={tint} t={t} sweep={sweep} />
        ))}
      </Svg>
      <LyfosGlyph size={size * 0.32} color={phase === "open" ? c.greenBright : c.nightText} open={phase === "open"} />
    </View>
  );
}

function LockArc({ index, r, cx, width, color, t, sweep }: { index: number; r: number; cx: number; width: number; color: string; t: { value: number }; sweep: { value: number } }) {
  const { c } = useTheme();
  const circ = 2 * Math.PI * r;
  const segLen = (circ / SEGMENTS) - (circ * GAP_DEG / 360);
  const props = useAnimatedProps(() => {
    const raw = Math.min(1, Math.max(0, t.value - index));
    const k = 1 - Math.pow(1 - raw, 3); // ease-out per arc
    return { strokeDasharray: [segLen * k, circ], strokeOpacity: k > 0.02 ? 1 : 0 };
  });
  const idleProps = useAnimatedProps(() => {
    const x = (((sweep.value - index) % SEGMENTS) + SEGMENTS) % SEGMENTS;
    const d = Math.min(x, SEGMENTS - x); // circular distance
    const k = Math.max(0, 1 - d / 1.7);
    return { strokeOpacity: sweep.value < -5 ? 0 : k * k * 0.9 };
  });
  const rotation = -90 + (index * 360) / SEGMENTS + GAP_DEG / 2;
  return (
    <G rotation={rotation} origin={`${cx}, ${cx}`}>
      <Circle cx={cx} cy={cx} r={r} stroke={c.nightText} strokeOpacity={0.2} strokeWidth={width} fill="none" strokeDasharray={[segLen, circ]} strokeLinecap="round" />
      <ACircle cx={cx} cy={cx} r={r} stroke={c.nightText} strokeWidth={width} fill="none" strokeDasharray={[segLen, circ]} strokeLinecap="round" animatedProps={idleProps} />
      <ACircle cx={cx} cy={cx} r={r} stroke={color} strokeWidth={width} fill="none" strokeLinecap="round" animatedProps={props} />
    </G>
  );
}

/** Small keyhole glyph — the brand's lock, simplified. */
export function LyfosGlyph({ size = 40, color: colorProp, open }: { size?: number; color?: string; open?: boolean }) {
  const { c } = useTheme();
  const color = colorProp ?? c.text;
  const y = useSharedValue(0);
  const reduced = useReducedMotion();
  useEffect(() => { const to = open ? -size * 0.12 : 0; y.value = reduced ? to : withSpring(to, { damping: 12 }); }, [open, reduced]);
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 40 40">
        <Circle cx="20" cy="16" r="6.5" stroke={color} strokeWidth={2.4} fill="none" />
        <G>
          <Circle cx="20" cy="16" r="1.6" fill={color} />
        </G>
        <Circle cx="20" cy="20" r="17.5" stroke={color} strokeOpacity={0.0} strokeWidth={1} fill="none" />
      </Svg>
      <View style={{ position: "absolute", left: size * 0.46, top: size * 0.55, width: size * 0.08, height: size * 0.26, borderRadius: size, backgroundColor: color }} />
    </View>
  );
}

function useCountUp(target: number, ms = 1100) {
  const reduced = useReducedMotion();
  const [v, setV] = React.useState(reduced ? target : 0);
  useEffect(() => {
    if (reduced) { setV(target); return; }
    const start = Date.now();
    const from = 0;
    let raf: any;
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / ms);
      const e = 1 - Math.pow(1 - t, 3);
      setV(Math.round(from + (target - from) * e));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced]);
  return v;
}
