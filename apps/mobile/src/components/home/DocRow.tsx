// A document in a list: the area icon, name, and "Area · when". Used in Home
// "Recent" (56 pt, bare icon) and on the area screen (64 pt, icon on a small
// raised tile where a thumbnail will go). Long press opens the actions.

import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Icon, IconName } from "../../icons";
import { Press } from "../../ui";
import { useTheme, useStyles, Theme } from "../../ThemeContext";
import { fontCaps, layout, type } from "../../theme";

export function DocRow({ title, subtitle, icon, folio, onPress, onLongPress }: {
  title: string; subtitle: string; icon: IconName; folio?: boolean; onPress: () => void; onLongPress?: () => void;
}) {
  const { c } = useTheme();
  const s = useStyles(styles);
  return (
    <Press onPress={onPress} onLongPress={onLongPress} scaleTo={1} focusInset accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}.`} pressedStyle={{ backgroundColor: c.raised }}>
      <View style={[s.row, folio && s.rowFolio]}>
        {folio ? (
          <View style={s.thumb}><Icon name={icon} size={20} color={c.text2} /></View>
        ) : (
          <View style={s.icon}><Icon name={icon} size={24} color={c.text2} /></View>
        )}
        <View style={{ flex: 1 }}>
          <Text maxFontSizeMultiplier={fontCaps.body} numberOfLines={folio ? 2 : 1} style={s.title}>{title || "Untitled"}</Text>
          <Text maxFontSizeMultiplier={fontCaps.body} numberOfLines={1} style={s.sub}>{subtitle}</Text>
        </View>
        <Icon name="chevronRight" size={20} color={c.faint} style={{ marginLeft: 8 }} />
      </View>
    </Press>
  );
}

const styles = ({ c }: Theme) => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, minHeight: layout.rowList, paddingVertical: 8 },
  rowFolio: { minHeight: layout.rowFolio, paddingVertical: 6 },
  icon: { width: 24, height: 24, alignItems: "center", justifyContent: "center", marginRight: 12 },
  thumb: { width: 40, height: 52, borderRadius: 8, backgroundColor: c.raised, alignItems: "center", justifyContent: "center", marginRight: 12 },
  title: { ...type.bodyMedium, color: c.text },
  sub: { ...type.caption, color: c.text3, marginTop: 2 }
});
