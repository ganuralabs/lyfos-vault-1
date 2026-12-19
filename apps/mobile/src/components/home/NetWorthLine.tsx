// Net worth as one serif line on the ground, opening Wealth.

import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Icon } from "../../icons";
import { useTheme } from "../../ThemeContext";
import { Txt, tap } from "../../ui";

export function NetWorthLine({ value }: { value: string | null }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={value ? `Net worth ${value}. Opens Wealth.` : "Add your accounts to see net worth. Opens Wealth."}
      onPress={() => { tap(); router.push("/(tabs)/wealth"); }}
      style={({ pressed }) => [st.row, { borderTopColor: c.hairline }, pressed && { backgroundColor: c.bgDeep }]}>
      <View style={{ flex: 1 }}>
        <Txt variant="caption">Net worth</Txt>
        {value ? (
          <Txt variant="numeralM" numberOfLines={1} adjustsFontSizeToFit style={{ marginTop: 4 }}>{value}</Txt>
        ) : (
          <Txt variant="italic" style={{ marginTop: 6 }}>Add your accounts to see net worth.</Txt>
        )}
      </View>
      <Icon name="chevronRight" size={18} color={c.textFaint} style={{ marginLeft: 12 }} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", minHeight: 72, paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth }
});
