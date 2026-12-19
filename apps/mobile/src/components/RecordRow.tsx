import React from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { router } from "expo-router";
import { areaForType, TYPE_ICON } from "../lib/areas";
import { Icon } from "../icons";
import { tap } from "../ui";
import { useTheme, useStyles, Theme } from "../ThemeContext";

export function RecordRow({ record, subtitle, last }: { record: any; subtitle?: string; last?: boolean }) {
  const { c } = useTheme();
  const s = useStyles(rowStyles);
  const area = areaForType(record.type);
  return (
    <Pressable onPress={() => { tap(); router.push(`/record/${record.id}`); }} style={({ pressed }) => [pressed && { backgroundColor: c.bgDeep }]}>
      <View style={s.row}>
        <View style={s.icon}><Icon name={TYPE_ICON[record.type] ?? area.icon} size={18} color={c.text} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.title} numberOfLines={1}>{record.title || "Untitled"}</Text>
          {subtitle ? <Text style={s.sub} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        {record.emergencyEligible ? (
          <View style={s.badge}><Icon name="shield" size={12} color={c.green} strokeWidth={2} /></View>
        ) : null}
        <Icon name="chevronRight" size={15} color={c.textFaint} style={{ marginLeft: 6 }} />
      </View>
      {!last ? <View style={s.div} /> : null}
    </Pressable>
  );
}

const rowStyles = ({ c }: Theme) => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 12, minHeight: 62 },
  icon: { width: 38, height: 38, borderRadius: 11, backgroundColor: c.bg, alignItems: "center", justifyContent: "center", marginRight: 12 },
  title: { fontSize: 16, fontWeight: "500", color: c.text, letterSpacing: -0.3 },
  sub: { fontSize: 13, color: c.text3, marginTop: 2, letterSpacing: -0.05 },
  badge: { width: 22, height: 22, borderRadius: 11, backgroundColor: c.greenSoft, alignItems: "center", justifyContent: "center" },
  div: { height: StyleSheet.hairlineWidth, backgroundColor: c.hairline, marginLeft: 64 }
});
