// The one step bar and the one back chevron for the entry flows (vault choice, recovery kit, restore).
// Full width inside the screen gutter, 4 pt tall, 6 pt gaps. Callers place it 16 pt below the safe area.

import React from "react";
import { View, Pressable, StyleSheet } from "react-native";
import { Icon } from "../icons";
import { useTheme } from "../ThemeContext";

export function StepBar({ step, total = 4, style }: { /** zero-based current step */ step: number; total?: number; style?: any }) {
  const { c } = useTheme();
  return (
    <View style={[st.bars, style]} accessible accessibilityRole="progressbar" accessibilityLabel={`Step ${step + 1} of ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[st.bar, { backgroundColor: i <= step ? c.text : c.track }]} />
      ))}
    </View>
  );
}

/** Chevron only (the caller plays the tap haptic), 44 x 44. The glyph sits flush with the gutter (the box reaches 10 pt past it). */
export function BackButton({ onPress, style }: { onPress: () => void; style?: any }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button" accessibilityLabel="Back"
      style={({ pressed }) => [st.back, pressed && { opacity: 0.45 }, style]}
    >
      <Icon name="chevronLeft" size={24} color={c.text} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  bars: { flexDirection: "row", gap: 6 },
  bar: { height: 4, flex: 1, borderRadius: 2 },
  back: { width: 44, height: 44, marginLeft: -10, alignItems: "center", justifyContent: "center" }
});
