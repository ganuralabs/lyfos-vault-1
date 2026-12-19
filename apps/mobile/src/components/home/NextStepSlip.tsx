// The Next-step slip: the one object on Home that asks for something.
// Light theme = a night slip on paper; dark theme = a cream slip on night.

import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Icon } from "../../icons";
import { radii, type } from "../../theme";
import { useTheme } from "../../ThemeContext";
import { Press } from "../../ui";

export type NextAction = { id: string; label: string; detail: string; areaId?: string };

export function NextStepSlip({ action }: { action: NextAction }) {
  const { c, isDark, shadow } = useTheme();
  const clear = action.id === "healthy";

  function run() {
    if (action.id === "capture") router.push("/record/edit");
    else if (action.id === "area" && action.areaId) router.push(`/area/${action.areaId}`);
    else if (action.id === "nominee" || action.id === "release") router.push("/(tabs)/circle");
    else router.push("/(tabs)/vault");
  }

  const body = (
    <>
      <View style={{ flex: 1 }}>
        <Text maxFontSizeMultiplier={1.3} style={[st.kicker, { color: c.onSlip2 }]}>{clear ? "ALL CLEAR" : "NEXT STEP"}</Text>
        <Text maxFontSizeMultiplier={1.35} style={[type.title2, { color: c.onSlip, marginTop: 8 }]}>{action.label}</Text>
        <Text maxFontSizeMultiplier={1.5} style={[st.detail, { color: c.onSlip2 }]}>{action.detail}</Text>
      </View>
      <View style={[st.go, { backgroundColor: c.onSlip }]}>
        <Icon name={clear ? "check" : action.id === "capture" ? "plus" : "chevronRight"} size={20} color={c.slip} />
      </View>
    </>
  );
  const box = [st.slip, { backgroundColor: c.slip }, isDark ? { borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline } : { ...shadow.float, shadowOpacity: 0.18 }];

  if (clear) {
    return <View style={box} accessible accessibilityLabel={`All clear. ${action.label}. ${action.detail}`}>{body}</View>;
  }
  return (
    <Press onPress={run} style={box} accessibilityRole="button" accessibilityLabel={`Next step. ${action.label}. ${action.detail}`}>
      {body}
    </Press>
  );
}

const st = StyleSheet.create({
  slip: { flexDirection: "row", alignItems: "center", borderRadius: radii.xl, padding: 24, minHeight: 96 },
  kicker: { fontSize: 11, lineHeight: 14, fontWeight: "700", letterSpacing: 1.3 },
  detail: { fontSize: 14, lineHeight: 20, marginTop: 6, letterSpacing: -0.1, paddingRight: 12 },
  go: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }
});
