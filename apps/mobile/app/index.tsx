// Landing route for "/". The redirect decision lives in _layout.tsx's
// Routing effect (auth → sign-in, stored vault → unlock, fresh → create,
// unlocked → home). Until that fires we render a calm splash so the entry
// URL always matches a screen instead of showing "Unmatched Route".
// A signed-out person is heading for the welcome screen, which is always night: this page is night
// too, so launch to welcome is one dark surface with no light frame in between.

import React from "react";
import { View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Spinner } from "../src/components/Seal";
import { Txt } from "../src/ui";
import { useColors } from "../src/ThemeContext";
import { useSession } from "../src/SessionContext";
import { palettes } from "../src/theme";

export default function Index() {
  const colors = useColors();
  const { session } = useSession();
  const night = !session;
  const c = night ? palettes.dark : colors;
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: c.bg, gap: 16 }}>
      {night ? <StatusBar style="light" /> : null}
      <Txt variant="bodyMedium" style={{ color: c.text3 }}>Lyfos</Txt>
      <Spinner color={night ? c.text2 : undefined} />
    </View>
  );
}
