// Pick one of the eight areas: a two-column grid of 48 pt selectable rows.
// Selected = accentSoft fill, 1.5 accent border and a check; unselected rows
// have a real outline (see lib/areaGrid.ts) so they read in dark as well.

import React from "react";
import { Text, View, StyleSheet, useWindowDimensions } from "react-native";
import { Icon } from "../../icons";
import { AREA_ICONS, AreaId } from "../../iconPaths";
import { DOC_AREA_CHOICES } from "../../lib/areas";
import { areaRowLook } from "../../lib/areaGrid";
import { Press } from "../../ui";
import { useTheme } from "../../ThemeContext";
import { fontCaps, radii, type } from "../../theme";

export function AreaGrid({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { c } = useTheme();
  const { fontScale } = useWindowDimensions();
  return (
    <View key={fontScale} style={st.grid} accessibilityRole="radiogroup">
      {DOC_AREA_CHOICES.map((a) => {
        const on = value === a.id;
        const look = areaRowLook(c, on);
        return (
          <Press
            key={a.id} onPress={() => onChange(a.id)}
            accessibilityRole="radio" accessibilityLabel={a.label} accessibilityState={{ selected: on }}
            pressedStyle={!on && { backgroundColor: c.raised }}
            style={[st.row, { backgroundColor: look.fill, borderColor: look.border, borderWidth: look.borderWidth }]}
          >
            <Icon name={AREA_ICONS[a.id as AreaId] ?? "folder"} size={20} color={look.icon} />
            <Text maxFontSizeMultiplier={fontCaps.body} style={[type.bodyMedium, st.label, { color: look.text }]}>{a.label}</Text>
            {on ? <Icon name="check" size={16} color={c.accent} style={st.check} /> : null}
          </Press>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  row: { flexBasis: "45%", flexGrow: 1, minHeight: 48, borderRadius: radii.control, flexDirection: "row", alignItems: "center", paddingVertical: 8, paddingLeft: 12, paddingRight: 8 },
  label: { flex: 1, marginLeft: 8 },
  check: { marginLeft: 4 }
});
