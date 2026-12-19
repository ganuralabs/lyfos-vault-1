// Soft scrim under the status bar so scrolled content never collides with the
// clock and battery. Absolute, non-interactive. Place it as the last child of a
// screen so it sits above the scroll view.

import React from "react";
import { Platform, StyleSheet, View } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../ThemeContext";

export function TopScrim() {
  const insets = useSafeAreaInsets();
  const { c, isDark, reduceTransparency } = useTheme();
  const height = insets.top + 12;
  return (
    <View pointerEvents="none" style={[st.wrap, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Platform.OS === "ios" && !reduceTransparency ? (
        <BlurView intensity={40} tint={isDark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
      ) : null}
      <LinearGradient
        colors={reduceTransparency ? [c.bg, c.scrimClear] : [c.scrimTop, c.scrimClear]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 }
});
