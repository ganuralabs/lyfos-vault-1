// Landing route for "/". The redirect decision lives in _layout.tsx's
// Routing effect (auth → sign-in, stored vault → unlock, fresh → create,
// unlocked → home). Until that fires we render a calm splash so the entry
// URL always matches a screen instead of showing "Unmatched Route".

import React from "react";
import { View } from "react-native";
import { Spinner } from "../src/components/Seal";
import { Txt } from "../src/ui";
import { useColors } from "../src/ThemeContext";

export default function Index() {
  const colors = useColors();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg, gap: 16 }}>
      <Txt variant="bodyMedium" style={{ color: colors.text3 }}>Lyfos</Txt>
      <Spinner />
    </View>
  );
}
