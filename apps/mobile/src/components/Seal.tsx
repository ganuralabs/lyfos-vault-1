// The Seal: Lyfos' one mark and its one loading indicator.
//
// Eight arcs, one per life area, around a keyhole. States: idle, loading
// (a three-arc comet), sealed (arcs light in turn, gaps close, the keyhole
// becomes a dot), restored (the key turns), empty, error. No glow, no
// breathing, no springs. Everything animates on the UI thread from one
// timeline value, so Argon2id blocking the JS thread does not stall it.

import React, { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import Svg, { Circle, G, Path } from "react-native-svg";
import Animated, {
  Easing, cancelAnimation, runOnJS, useAnimatedProps, useAnimatedStyle, useReducedMotion,
  useSharedValue, withDelay, withRepeat, withSequence, withTiming
} from "react-native-reanimated";
import { useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import { Palette, Scheme, palettes } from "../theme";
import { useTheme } from "../ThemeContext";
import {
  ARC_COUNT, CENTER, CIRC, INNER_RADIUS, INTRO_MS, KEYHOLE_PATH, LOADING_MS, RADIUS,
  SEALED_MS, SEAL_HAPTIC_MS, RESTORED_MS, SealState, VIEWBOX, arcDash, arcFrame, coreFrame, endOf,
  idleMask, litMask, showInnerRing, showKeyhole, slotStartDeg, spinMatrix, strokeFor
} from "../lib/sealGeometry";

export type { SealState } from "../lib/sealGeometry";

const ACircle = Animated.createAnimatedComponent(Circle);
const AG = Animated.createAnimatedComponent(G);

/** Stops the loading loop on screens that are not in front. */
function useFocused() {
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  return focused;
}

export interface SealProps {
  /** Size in pt. Common sizes: 168, 112, 96, 72, 56, 24, 16. */
  size?: number;
  state?: SealState;
  /** Ids of the areas that hold a document, in AREAS order. Lights those arcs when idle or error. */
  litAreas?: readonly string[];
  /** Fires once when sealed or restored has finished. */
  onDone?: () => void;
  /** Force a palette (the entry screens sit on the night surface). */
  scheme?: Scheme;
  /** Colour for lit arcs and core; the unlit track becomes this colour at low opacity. Used for spinners in buttons. */
  color?: string;
  /** Screen reader label. Without one the ring is treated as decoration. */
  label?: string;
  /** Override the system Reduce Motion setting (the dev lab uses this). */
  reducedMotion?: boolean;
  /** Idle only: once on first mount, a light sweeps clockwise through the 8 arcs (600 ms), then settles. Never replays. */
  intro?: boolean;
  /** With `intro`: ms to wait on the resting ring before the sweep starts (default 0). The welcome screen uses it so the sweep plays on a still screen. */
  introDelay?: number;
  /** Colour for lit arcs when idle, in place of the accent (the stop screen uses the amber token). */
  accent?: string;
}

export function Seal({ size = 112, state = "idle", litAreas, onDone, scheme, color, label, reducedMotion, intro, introDelay = 0, accent }: SealProps) {
  const theme = useTheme();
  const c: Palette = scheme ? palettes[scheme] : theme.c;
  const systemReduced = useReducedMotion();
  const reduced = reducedMotion ?? systemReduced;
  const focused = useFocused();

  const t = useSharedValue(0);
  const fade = useSharedValue(1);
  const shake = useSharedValue(0);
  const [errorOn, setErrorOn] = useState(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const firstRun = useRef(true);
  const finish = useCallback(() => { doneRef.current?.(); }, []);

  const key = state === "loading" ? `loading-${focused}` : state;
  useEffect(() => {
    cancelAnimation(t); cancelAnimation(shake);
    const timers: ReturnType<typeof setTimeout>[] = [];
    let alive = true;
    const later = (fn: () => void, ms: number) => { timers.push(setTimeout(() => { if (alive) fn(); }, ms)); };
    const buzz = (kind: Haptics.NotificationFeedbackType) => { Haptics.notificationAsync(kind).catch(() => {}); };
    setErrorOn(false);
    shake.value = 0;
    const isFirst = firstRun.current;
    firstRun.current = false;
    if (state === "idle" && intro && !reduced) {
      fade.value = 1;
      if (isFirst) {
        t.value = 0;
        t.value = withDelay(Math.max(0, introDelay), withTiming(INTRO_MS, { duration: INTRO_MS, easing: Easing.linear }));
      } else t.value = INTRO_MS;
    } else if (reduced && state !== "loading") {
      // Instant state switch with a 150 ms cross-fade. Haptics still fire.
      t.value = state === "idle" && intro ? INTRO_MS : endOf(state);
      fade.value = 0.4;
      fade.value = withTiming(1, { duration: 150 });
      if (state === "sealed") buzz(Haptics.NotificationFeedbackType.Success);
      if (state === "error") { setErrorOn(true); buzz(Haptics.NotificationFeedbackType.Error); later(() => setErrorOn(false), 400); }
      if (state === "sealed" || state === "restored") later(finish, 150);
    } else {
      fade.value = 1;
      t.value = 0;
      if (state === "loading") {
        if (focused && !reduced) t.value = withRepeat(withTiming(ARC_COUNT, { duration: LOADING_MS, easing: Easing.linear }), -1, false);
      } else if (state === "sealed" || state === "restored") {
        const ms = state === "sealed" ? SEALED_MS : RESTORED_MS;
        t.value = withTiming(ms, { duration: ms, easing: Easing.linear }, (done) => { if (done) runOnJS(finish)(); });
        if (state === "sealed") later(() => buzz(Haptics.NotificationFeedbackType.Success), SEAL_HAPTIC_MS);
      } else if (state === "error") {
        setErrorOn(true);
        buzz(Haptics.NotificationFeedbackType.Error);
        later(() => setErrorOn(false), 400);
        const lin = { duration: 60, easing: Easing.linear };
        shake.value = withSequence(withTiming(6, lin), withTiming(-6, lin), withTiming(6, lin), withTiming(0, lin));
      }
    }
    return () => { alive = false; timers.forEach(clearTimeout); };
  }, [key, reduced]);

  const introOn = !!intro && state === "idle";
  const mask = state === "idle" || state === "error" ? idleMask(litAreas) : litMask(litAreas);
  const unit = VIEWBOX / size;                 // points to viewBox units
  const sw = strokeFor(size) * unit;
  const lit = errorOn ? c.danger : color ?? accent ?? c.accent;
  const trackColor = color ?? c.track;
  const trackOpacity = color ? 0.25 : 1;
  const ink = color ?? (state === "empty" ? c.text3 : c.text);

  const wrapStyle = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [{ translateX: shake.value }, { scale: coreFrame(state, t.value).scale }] as any
  }));

  return (
    <Animated.View
      style={[{ width: size, height: size }, wrapStyle]}
      accessible={!!label} accessibilityLabel={label} accessibilityRole={label ? "image" : undefined}
      accessibilityElementsHidden={!label} importantForAccessibility={label ? "yes" : "no-hide-descendants"}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`}>
        {showInnerRing(size) ? (
          <Circle cx={CENTER} cy={CENTER} r={INNER_RADIUS} stroke={c.hairline} strokeWidth={unit} fill="none" />
        ) : null}
        {Array.from({ length: ARC_COUNT }, (_, i) => (
          <Arc key={i} i={i} state={state} t={t} mask={mask} intro={introOn} sw={sw} lit={lit} track={trackColor} trackOpacity={trackOpacity} />
        ))}
        {showKeyhole(size)
          ? <Core state={state} t={t} ink={ink} accent={lit} />
          : state === "sealed" || state === "restored" ? null : <Circle cx={CENTER} cy={CENTER} r={1.5 * unit} fill={ink} />}
      </Svg>
    </Animated.View>
  );
}

function Arc({ i, state, t, mask, intro, sw, lit, track, trackOpacity }: {
  i: number; state: SealState; t: { value: number }; mask: boolean[]; intro: boolean; sw: number; lit: string; track: string; trackOpacity: number;
}) {
  const trackProps = useAnimatedProps(() => {
    const d = arcDash(arcFrame(state, t.value, i, mask, intro).gap);
    return { strokeDasharray: [d.length, CIRC], strokeDashoffset: d.offset };
  });
  const litProps = useAnimatedProps(() => {
    const f = arcFrame(state, t.value, i, mask, intro);
    const d = arcDash(f.gap);
    return { strokeDasharray: [d.length, CIRC], strokeDashoffset: d.offset, strokeOpacity: f.opacity };
  });
  return (
    <G rotation={slotStartDeg(i)} origin={`${CENTER}, ${CENTER}`}>
      <ACircle cx={CENTER} cy={CENTER} r={RADIUS} stroke={track} strokeOpacity={trackOpacity} strokeWidth={sw} fill="none" strokeLinecap="round" animatedProps={trackProps} />
      <ACircle cx={CENTER} cy={CENTER} r={RADIUS} stroke={lit} strokeWidth={sw} fill="none" strokeLinecap="round" animatedProps={litProps} />
    </G>
  );
}

function Core({ state, t, ink, accent }: { state: SealState; t: { value: number }; ink: string; accent: string }) {
  // One filled path under one group, so opacity applies once to the whole keyhole.
  const keyProps = useAnimatedProps(() => {
    const f = coreFrame(state, t.value);
    // The native group only knows `matrix`: rotation and scale are turned into one in JS, which animated props skip.
    return { matrix: spinMatrix(f.turn, Math.max(0.001, f.keyScale)), opacity: f.keyOpacity } as any;
  });
  const dotProps = useAnimatedProps(() => ({ r: Math.max(0.001, coreFrame(state, t.value).dot) }));
  return (
    <G>
      <AG animatedProps={keyProps}>
        <Path d={KEYHOLE_PATH} fill={ink} />
      </AG>
      <ACircle cx={CENTER} cy={CENTER} fill={accent} animatedProps={dotProps} />
    </G>
  );
}

/** One loading indicator for every busy state: the ring, comet running. */
export function Spinner({ color, size = 24, label }: { color?: string; size?: number; label?: string }) {
  return <Seal state="loading" size={size} color={color} label={label} />;
}

/** Small keyhole glyph kept for the handoff and orbit screens. Static; no spring. */
export function LyfosGlyph({ size = 40, color: colorProp, open }: { size?: number; color?: string; open?: boolean }) {
  const { c } = useTheme();
  const color = colorProp ?? c.text;
  const y = useSharedValue(0);
  useEffect(() => { y.value = withTiming(open ? -size * 0.12 : 0, { duration: 180 }); }, [open, size]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View style={[{ width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox="0 0 40 40">
        <Circle cx="20" cy="16" r="6.5" stroke={color} strokeWidth={2.4} fill="none" />
        <Circle cx="20" cy="16" r="1.6" fill={color} />
      </Svg>
      <View style={{ position: "absolute", left: size * 0.46, top: size * 0.55, width: size * 0.08, height: size * 0.26, borderRadius: size, backgroundColor: color }} />
    </Animated.View>
  );
}
