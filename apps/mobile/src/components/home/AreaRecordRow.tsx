// A record on the area page: serif name, a quiet line under it, hairline rule.
// Only the exception is marked: a record kept out of emergency release shows a
// lock and the word "Private".

import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Icon } from "../../icons";
import { useTheme } from "../../ThemeContext";
import { Txt, tap } from "../../ui";

export function AreaRecordRow({ record, subtitle, first }: { record: any; subtitle: string; first?: boolean }) {
  const { c } = useTheme();
  const priv = !record.emergencyEligible;
  const title = record.title || "Untitled";
  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}.${priv ? " Private, not shared in emergency release." : ""}`}
      onPress={() => { tap(); router.push(`/record/${record.id}`); }}
      style={({ pressed }) => [st.row, { borderTopColor: c.hairline, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth }, pressed && { backgroundColor: c.bgDeep }]}>
      <View style={{ flex: 1 }}>
        <Txt variant="folio" numberOfLines={2}>{title}</Txt>
        <Txt variant="footnote" style={{ marginTop: 2, color: c.text3 }} numberOfLines={2}>{subtitle}</Txt>
      </View>
      {priv ? (
        <View style={st.priv}>
          <Icon name="lock" size={13} color={c.text3} strokeWidth={1.8} />
          <Txt variant="footnote" style={{ color: c.text3, marginLeft: 4, fontSize: 12 }}>Private</Txt>
        </View>
      ) : null}
      <Icon name="chevronRight" size={16} color={c.textFaint} style={{ marginLeft: 10 }} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", minHeight: 64, paddingVertical: 12 },
  priv: { flexDirection: "row", alignItems: "center", marginLeft: 12 }
});
