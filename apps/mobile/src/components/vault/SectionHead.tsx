// Serif section heading: area mark, name, count, and a chevron (it opens the area).

import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Icon } from "../../icons";
import { Txt, tap } from "../../ui";
import { useColors } from "../../ThemeContext";
import { AreaMark } from "./AreaMark";

export function SectionHead({ areaId, label, count }: { areaId: string; label: string; count: number }) {
  const c = useColors();
  return (
    <Pressable onPress={() => { tap(); router.push(`/area/${areaId}`); }} accessibilityRole="button" accessibilityHint="Opens this area"
      accessibilityLabel={`${label}, ${count} ${count === 1 ? "record" : "records"}`}
      style={({ pressed }) => [st.row, pressed && { opacity: 0.6 }]}>
      <AreaMark areaId={areaId} size={28} />
      <Txt variant="areaTitle" numberOfLines={1} style={{ marginLeft: 12, flexShrink: 1 }}>{label}</Txt>
      <Txt variant="italic" style={{ marginLeft: 10, color: c.text3 }}>{count}</Txt>
      <View style={{ flex: 1 }} />
      <Icon name="chevronRight" size={15} color={c.textFaint} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  row: { minHeight: 44, flexDirection: "row", alignItems: "center" }
});
