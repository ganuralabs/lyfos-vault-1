// The one floating action on Home and area screens: an ink pill, "Add document",
// 16 pt above the safe-area bottom, over a neutral fade so rows slide under it.

import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../../icons";
import { Press, thud } from "../../ui";
import { useTheme } from "../../ThemeContext";
import { fontCaps, layout, radii, type } from "../../theme";

export const PILL_HEIGHT = 52;

/** Bottom padding for a scroll view that sits under the pill. */
export function usePillScrollPad() {
  return layout.fabScrollPad + PILL_HEIGHT + Math.max(useSafeAreaInsets().bottom, 0);
}

export function AddPill({ onPress }: { onPress: () => void }) {
  const { c, shadow } = useTheme();
  const bottom = Math.max(useSafeAreaInsets().bottom, 0);
  return (
    <>
      <LinearGradient pointerEvents="none" colors={[c.scrimClear, c.scrimTop]} style={[st.fade, { height: bottom + PILL_HEIGHT + layout.bottomInset + 32 }]} />
      <View pointerEvents="box-none" style={[st.wrap, { paddingBottom: bottom + layout.bottomInset }]}>
        <Press onPress={() => { thud(); onPress(); }} accessibilityRole="button" accessibilityLabel="Add document" haptic={false}
          style={[st.pill, { backgroundColor: c.ink }, shadow.float]}>
          <Icon name="plus" size={20} color={c.onInk} />
          <Text maxFontSizeMultiplier={fontCaps.body} style={[type.bodyMedium, { color: c.onInk, flexShrink: 1, textAlign: "center" }]}>Add document</Text>
        </Press>
      </View>
    </>
  );
}

const st = StyleSheet.create({
  fade: { position: "absolute", left: 0, right: 0, bottom: 0 },
  wrap: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center" },
  pill: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: PILL_HEIGHT, minWidth: 200, maxWidth: "92%", paddingVertical: 12, paddingHorizontal: 24, borderRadius: radii.pill }
});
