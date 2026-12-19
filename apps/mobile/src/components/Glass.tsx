// System materials. On iOS 26 this is real Liquid Glass; on older iOS and on
// Android it falls back to the system blur (iOS) or a plain tinted surface.

import React from "react";
import { Platform, StyleSheet, View, ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { useTheme } from "../ThemeContext";

let glass = false;
try { glass = Platform.OS === "ios" && isLiquidGlassAvailable(); } catch { glass = false; }

/** A glass (or blur) surface. `tint` colours it (e.g. the accent for the main action). */
export function Glass({ children, style, tint, interactive = true }: { children?: React.ReactNode; style?: ViewStyle | ViewStyle[]; tint?: string; interactive?: boolean }) {
  const { c, isDark } = useTheme();
  if (glass) {
    return <GlassView glassEffectStyle="regular" tintColor={tint} isInteractive={interactive} style={style as any}>{children}</GlassView>;
  }
  const flat = StyleSheet.flatten(style) ?? {};
  return (
    <View style={[flat, { overflow: "hidden", backgroundColor: tint ?? (Platform.OS === "ios" ? "transparent" : c.surface) }]}>
      {Platform.OS === "ios" && !tint ? <BlurView intensity={70} tint={isDark ? "systemThinMaterialDark" : "systemThinMaterialLight"} style={StyleSheet.absoluteFill} /> : null}
      {children}
    </View>
  );
}
