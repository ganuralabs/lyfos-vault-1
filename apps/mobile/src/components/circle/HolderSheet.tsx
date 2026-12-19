// Details for one key holder: who they are, and the two things you can do.

import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon } from "../../icons";
import { Txt, tap } from "../../ui";
import { useStyles, useTheme, Theme } from "../../ThemeContext";
import { BottomSheet } from "./BottomSheet";

export type HolderInfo = { index: number; name: string; email?: string };

export function HolderSheet({ holder, onClose, onReplace, onRemove }: {
  holder: HolderInfo | null; onClose: () => void; onReplace: (h: HolderInfo) => void; onRemove: (h: HolderInfo) => void;
}) {
  const s = useStyles(styles);
  const { c } = useTheme();
  return (
    <BottomSheet visible={!!holder} onClose={onClose}>
      {holder ? (
        <View>
          <Txt variant="caption" accessibilityRole="header">{`Key holder ${holder.index + 1} of 5`}</Txt>
          <Txt variant="title2" style={{ marginTop: 6 }}>{holder.name}</Txt>
          <Txt variant="body" style={{ color: c.text2, marginTop: 4 }}>{holder.email || "No email on file"}</Txt>
          <View style={s.rules}>
            <Pressable accessibilityRole="button" onPress={() => { tap(); onReplace(holder); }} style={({ pressed }) => [s.row, pressed && s.pressed]}>
              <Icon name="person" size={20} color={c.text} />
              <Txt variant="callout" style={s.rowText}>Replace key holder</Txt>
              <Icon name="chevronRight" size={16} color={c.textFaint} />
            </Pressable>
            <View style={s.rule} />
            <Pressable accessibilityRole="button" onPress={() => { tap(); onRemove(holder); }} style={({ pressed }) => [s.row, pressed && s.pressed]}>
              <Icon name="trash" size={20} color={c.redInk} />
              <Txt variant="callout" style={[s.rowText, { color: c.redInk }]}>Remove from circle</Txt>
              <Icon name="chevronRight" size={16} color={c.textFaint} />
            </Pressable>
          </View>
        </View>
      ) : null}
    </BottomSheet>
  );
}

const styles = ({ c }: Theme) => StyleSheet.create({
  rules: { marginTop: 20, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hairline },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: c.hairline },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 14 },
  rowText: { flex: 1 },
  pressed: { backgroundColor: c.bgDeep }
});
