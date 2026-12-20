// A row of area chips (same look as the old kind chips on Add Document). Optional "All" for filtering.
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { DOC_AREA_CHOICES } from "../../lib/areas";
import { useTheme } from "../../ThemeContext";
import { tap } from "../../ui";

export function AreaChips({ value, onChange, withAll, counts }: { value: string; onChange: (id: string) => void; withAll?: boolean; counts?: Record<string, number> }) {
  const { c } = useTheme();
  const opts = [...(withAll ? [{ id: "all", label: "All" }] : []), ...DOC_AREA_CHOICES.filter((a) => !counts || a.id === value || (counts[a.id] ?? 0) > 0)];
  return (
    <View style={st.row}>
      {opts.map((k) => (
        <Pressable key={k.id} onPress={() => { tap(); onChange(k.id); }} accessibilityRole="button" accessibilityLabel={k.label} accessibilityState={{ selected: value === k.id }}
          style={[st.chip, { borderColor: c.hairline }, value === k.id && { backgroundColor: c.inkBtn, borderColor: c.inkBtn }]}>
          <Text style={[st.t, { color: value === k.id ? c.onInk : c.text2 }]}>{k.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
const st = StyleSheet.create({
  row: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  chip: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  t: { fontSize: 15, fontWeight: "500" }
});
