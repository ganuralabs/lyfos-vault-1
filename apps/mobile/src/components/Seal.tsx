// The Seal — Lyfos' signature mark.
//
// Six arcs, one per life area, around a quiet centre. On Home each arc
// takes its area's state colour; on the lock screen the arcs light up
// one by one while the key is derived, so the wait feels like the vault
// opening rather than the phone thinking.

import React, { useEffect } from "react";
import { View, Text, ViewStyle } from "react-native";
import Svg, { Circle, G } from "react-native-svg";
import Animated, {
  Easing, useAnimatedProps, useSharedValue, withDelay, withRepeat, withSequence, withTiming, withSpring
} from "react-native-reanimated";
import { colors, fonts, stateTone, AreaState } from "../theme";

const ACircle = Animated.createAnimatedComponent(Circle);

const SEGMENTS = 6;
const GAP_DEG = 9;

function Arc({ index, r, cx, stroke, width, color, progress, delay }: {
  index: number; r: number; cx: number; stroke?: string; width: number; color: string; progress: number; delay: number;
}) {
  const circ = 2 * Math.PI * r;
  const segLen = (circ / SEGMENTS) - (circ * GAP_DEG / 360);
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(delay, withTiming(progress, { duration: 900, easing: Easing.bezier(0.22, 1, 0.36, 1) }));
  }, [progress]);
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
  return (
    <View style={[{ width: size, height: size, alignItems: "center", justifyContent: "center" }, style]}>
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        {/* faint inner ring = the engraved rim */}
        <Circle cx={cx} cy={cx} r={r - width * 2.2} stroke={colors.hairline} strokeWidth={1} fill="none" />
        {states.map((st, i) => (
          <Arc key={i} index={i} r={r} cx={cx} width={width}
            stroke={colors.bgDeep}
            color={stateTone[st].fg}
            progress={st === "exposed" ? 0 : 1}
            delay={160 + i * 90} />
        ))}
      </Svg>
      <View style={{ alignItems: "center" }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
          <Text style={{ fontFamily: fonts.serifLight, fontSize: size * 0.27, lineHeight: size * 0.31, letterSpacing: -2, color: colors.text }}>{shown}</Text>
          <Text style={{ fontFamily: fonts.serifLight, fontSize: size * 0.1, lineHeight: size * 0.13, color: colors.text3, marginTop: size * 0.035, marginLeft: 2 }}>%</Text>
        </View>
        <Text style={{ fontSize: 12, fontWeight: "600", letterSpacing: 1.1, color: colors.text3, marginTop: 2 }}>PROTECTED</Text>
      </View>
    </View>
  );
}

/** Lock-screen seal. `phase`: idle (breathing), working (arcs fill in turn), open (all lit), error (shake handled by parent). */
export function LockSeal({ phase, size = 168 }: { phase: "idle" | "working" | "open" | "error"; size?: number }) {
  const width = Math.max(4, size * 0.032);
  const cx = size / 2;
  const r = cx - width;
  const breath = useSharedValue(0);
  // t runs on the UI thread, so the arcs keep moving while the JS thread is
  // busy deriving the key (Argon2id blocks JS for seconds).
  const t = useSharedValue(0);

  useEffect(() => {
    breath.value = withRepeat(withSequence(
      withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
      withTiming(0, { duration: 2200, easing: Easing.inOut(Easing.sin) })
    ), -1);
  }, []);

  useEffect(() => {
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
  }, [phase]);

  const haloProps = useAnimatedProps(() => ({ opacity: 0.03 + breath.value * 0.05, r: r * (0.62 + breath.value * 0.03) }));

  const tint = phase === "error" ? colors.red : phase === "open" ? colors.greenBright : colors.nightText;

  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <ACircle cx={cx} cy={cx} fill={colors.nightText} animatedProps={haloProps} />
        {Array.from({ length: SEGMENTS }).map((_, i) => (
          <LockArc key={i} index={i} r={r} cx={cx} width={width} color={tint} t={t} />
        ))}
      </Svg>
      <LyfosGlyph size={size * 0.26} color={phase === "open" ? colors.greenBright : colors.nightText} open={phase === "open"} />
    </View>
  );
}

function LockArc({ index, r, cx, width, color, t }: { index: number; r: number; cx: number; width: number; color: string; t: { value: number } }) {
  const circ = 2 * Math.PI * r;
  const segLen = (circ / SEGMENTS) - (circ * GAP_DEG / 360);
  const props = useAnimatedProps(() => {
    const raw = Math.min(1, Math.max(0, t.value - index));
    const k = 1 - Math.pow(1 - raw, 3); // ease-out per arc
    return { strokeDasharray: [segLen * k, circ], strokeOpacity: k > 0.02 ? 1 : 0 };
  });
  const rotation = -90 + (index * 360) / SEGMENTS + GAP_DEG / 2;
  return (
    <G rotation={rotation} origin={`${cx}, ${cx}`}>
      <Circle cx={cx} cy={cx} r={r} stroke={colors.nightLine} strokeWidth={width} fill="none" strokeDasharray={[segLen, circ]} strokeLinecap="round" />
      <ACircle cx={cx} cy={cx} r={r} stroke={color} strokeWidth={width} fill="none" strokeLinecap="round" animatedProps={props} />
    </G>
  );
}

/** Small keyhole glyph — the brand's lock, simplified. */
export function LyfosGlyph({ size = 40, color = colors.text, open }: { size?: number; color?: string; open?: boolean }) {
  const y = useSharedValue(0);
  useEffect(() => { y.value = withSpring(open ? -size * 0.12 : 0, { damping: 12 }); }, [open]);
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
  const [v, setV] = React.useState(0);
  useEffect(() => {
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
  }, [target]);
  return v;
}
