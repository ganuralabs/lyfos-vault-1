// Theme runtime: follows the system appearance, with a stored override
// ("system" | "light" | "dark"). Screens call `useTheme()` for everything
// (colours, shadows, status bar, motion flags) or `useColors()` for just the
// palette, and build styles with `useStyles(t => ({...}))`.

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, Appearance, ImageStyle, StyleSheet, TextStyle, ViewStyle, useColorScheme } from "react-native";
import { Easing, useReducedMotion } from "react-native-reanimated";
import { palettes, shadows, stateToneFor, motion, Palette, Scheme, Shadows } from "./theme";
import { AppearancePref, loadAppearance, saveAppearance } from "./lib/deviceStore";

export type { AppearancePref } from "./lib/deviceStore";

export type Theme = {
  scheme: Scheme;
  isDark: boolean;
  c: Palette;
  shadow: Shadows;
  tone: ReturnType<typeof stateToneFor>;
  /** Value for expo-status-bar `style`: "dark" glyphs on a light scheme, "light" on dark. */
  statusBar: "dark" | "light";
  /** The stored preference (what the picker shows). */
  appearance: AppearancePref;
  setAppearance: (v: AppearancePref) => void;
  /** iOS Reduce Transparency: use solid fills instead of blur. */
  reduceTransparency: boolean;
};

const ThemeCtx = createContext<Theme | null>(null);

/** Reanimated easing curves built from the `motion.bezier` tokens. `ease` is the one curve used everywhere. */
export const easings = {
  ease:      Easing.bezier(...motion.bezier.easeOut),
  easeOut:   Easing.bezier(...motion.bezier.easeOut),
  easeIn:    Easing.bezier(...motion.bezier.easeIn),
  easeInOut: Easing.bezier(...motion.bezier.easeInOut)
};

function applyNative(pref: AppearancePref) {
  try { Appearance.setColorScheme(pref === "system" ? null : pref); } catch {}
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [pref, setPref] = useState<AppearancePref>("system");
  const [ready, setReady] = useState(false);
  const [reduceTransparency, setReduceTransparency] = useState(false);

  useEffect(() => {
    let alive = true;
    loadAppearance().then((v) => { if (!alive) return; applyNative(v); setPref(v); setReady(true); }, () => alive && setReady(true));
    AccessibilityInfo.isReduceTransparencyEnabled?.().then((v) => alive && setReduceTransparency(v)).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.("reduceTransparencyChanged", setReduceTransparency);
    return () => { alive = false; sub?.remove?.(); };
  }, []);

  const setAppearance = useCallback((v: AppearancePref) => {
    applyNative(v);
    setPref(v);
    saveAppearance(v);
  }, []);

  const scheme: Scheme = pref === "system" ? (system === "dark" ? "dark" : "light") : pref;

  const value = useMemo<Theme>(() => {
    const c = palettes[scheme];
    return {
      scheme, isDark: scheme === "dark", c, shadow: shadows[scheme], tone: stateToneFor(c),
      statusBar: scheme === "dark" ? "light" : "dark",
      appearance: pref, setAppearance, reduceTransparency
    };
  }, [scheme, pref, setAppearance, reduceTransparency]);

  // Hold the first frame until the stored preference is known (the splash is still up), so there is no flash of the wrong theme.
  if (!ready) return null;
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

/** Force a scheme for one subtree (e.g. the welcome screen stays on the dark palette whatever the system says). Must sit inside <ThemeProvider>. */
export function ThemeScope({ scheme, children }: { scheme: Scheme; children: React.ReactNode }) {
  const parent = useTheme();
  const value = useMemo<Theme>(() => {
    if (parent.scheme === scheme) return parent;
    const c = palettes[scheme];
    return { ...parent, scheme, isDark: scheme === "dark", c, shadow: shadows[scheme], tone: stateToneFor(c), statusBar: scheme === "dark" ? "light" : "dark" };
  }, [parent, scheme]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export function useTheme(): Theme {
  const t = useContext(ThemeCtx);
  if (!t) throw new Error("useTheme must be used inside <ThemeProvider>");
  return t;
}

export const useColors = (): Palette => useTheme().c;

type Named = { [k: string]: ViewStyle | TextStyle | ImageStyle };

/** Memoised StyleSheet per theme: `const s = useStyles((t) => ({ box: { backgroundColor: t.c.surface } }))`. */
export function useStyles<T extends Named>(factory: (t: Theme) => T): T {
  const t = useTheme();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => StyleSheet.create(factory(t)) as T, [t]);
}

/** Reduce Motion: no translate, no scale, no loops; 150 ms opacity crossfades; haptics stay. */
export function useMotion() {
  const reanimated = useReducedMotion();
  const [os, setOs] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setOs(v)).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setOs);
    return () => { alive = false; sub.remove(); };
  }, []);
  return { reduce: reanimated || os, ...motion, easings };
}
