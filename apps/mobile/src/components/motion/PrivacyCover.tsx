// App-switcher privacy cover. While the vault is unlocked and the app is
// inactive or in the background, a night layer with the Lyfos glyph covers the
// records so the OS snapshot never shows them. No animation: it must be instant.

import React, { useEffect, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { LyfosGlyph } from "../Seal";
import { palettes } from "../../theme";

const NIGHT = palettes.dark;

export function PrivacyCover({ active }: { active: boolean }) {
  const [covered, setCovered] = useState(AppState.currentState !== "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setCovered(s !== "active"));
    return () => sub.remove();
  }, []);
  if (!active || !covered) return null;
  return (
    <View pointerEvents="none" style={st.cover} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <LyfosGlyph size={40} color={NIGHT.nightText} />
    </View>
  );
}

const st = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFillObject, zIndex: 9999, elevation: 9999, backgroundColor: NIGHT.night, alignItems: "center", justifyContent: "center" }
});
