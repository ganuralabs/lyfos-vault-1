// One area that needs you, on the ground (no card). The row opens the area;
// the action word on the right does the one useful thing.

import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useTheme } from "../../ThemeContext";
import { Txt, tap } from "../../ui";
import { AreaGlyph } from "./AreaGlyph";
import type { NeedsItem } from "./needs";

export function NeedsYouRow({ item, index }: { item: NeedsItem; index: number }) {
  const { c, tone } = useTheme();
  const { area, kind, sentence, actionLabel } = item;
  const lit = kind === "review" ? tone.review.fg : kind === "add" ? tone.exposed.fg : c.text3;
  const sentenceColor = kind === "review" ? c.amberInk : kind === "add" ? c.text2 : c.text3;
  const stateWord = kind === "review" ? "Review" : kind === "add" ? "Missing" : "Not started";

  function act() {
    tap();
    if (actionLabel === "Add") router.push(`/record/edit?type=${area.types[0]}`);
    else router.push(`/area/${area.id}`);
  }

  return (
    <View style={[st.row, { borderTopColor: c.hairline }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${area.label}. ${stateWord}. ${sentence} Opens area.`}
        onPress={() => { tap(); router.push(`/area/${area.id}`); }}
        style={({ pressed }) => [st.main, pressed && { backgroundColor: c.bgDeep }]}>
        <AreaGlyph index={index} size={36} color={lit} />
        <View style={{ flex: 1, marginLeft: 16 }}>
          <Txt variant="folio">{area.label}</Txt>
          <Txt variant="footnote" style={{ fontSize: 14, lineHeight: 19, marginTop: 2, color: sentenceColor }}>{sentence}</Txt>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`${actionLabel === "Add" ? "Add a record" : "Review records"}. ${area.label} area`}
        onPress={act} style={({ pressed }) => [st.action, pressed && { opacity: 0.5 }]}>
        <Txt variant="callout" style={{ fontSize: 15, fontWeight: "600" }}>{actionLabel}</Txt>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", minHeight: 72, borderTopWidth: StyleSheet.hairlineWidth },
  main: { flex: 1, flexDirection: "row", alignItems: "center", minHeight: 72, paddingVertical: 12 },
  action: { minHeight: 44, minWidth: 56, alignItems: "flex-end", justifyContent: "center", paddingLeft: 12 }
});
