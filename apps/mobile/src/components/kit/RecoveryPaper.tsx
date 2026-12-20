// The Recovery Page as a sheet of paper: 24 words on one sheet, number column
// plus word, two columns of 12, a hairline between them. Light: paper on the
// warm ground. Dark: a dark sheet on black. Used by Write these down, the
// preview on the save step, and the legacy create flow.

import React from "react";
import { Text, View, StyleSheet, useWindowDimensions } from "react-native";
import { Icon } from "../../icons";
import { Seal } from "../Seal";
import { QRCode } from "../QRCode";
import { useTheme } from "../../ThemeContext";
import { radii, tabular, type, fontCaps } from "../../theme";
import { AREAS } from "../../lib/areas";
import { COMPACT_WIDTH, kitWordType, splitWordColumns } from "../../lib/keys/kitLayout";
import { recovery } from "../../lib/screenCopy";

const ALL_AREAS = AREAS.map((a) => a.id);

export function RecoveryPaper({ words, qr, compact, owner, date }: { words: string[]; qr?: string; compact?: boolean; owner?: string; date?: string }) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const narrow = width <= COMPACT_WIDTH;
  const t = kitWordType(width, compact);
  const pad = compact ? 16 : narrow ? 20 : 24;
  const gap = narrow ? 8 : 12;
  const [left, right] = splitWordColumns(words);

  const column = (list: typeof left, key: string) => (
    <View key={key} style={{ flex: 1 }}>
      {list.map((w) => (
        <View key={w.n} accessible accessibilityLabel={`${w.n}, ${w.word}`} style={{ height: t.rowHeight, flexDirection: "row", alignItems: "center" }}>
          <Text maxFontSizeMultiplier={fontCaps.caption} style={[type.caption, tabular, { width: 24, textAlign: "right", color: c.text3 }]}>{w.n}</Text>
          <Text
            maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}
            style={{ flex: 1, marginLeft: gap, fontSize: t.fontSize, lineHeight: t.lineHeight, fontWeight: "500", color: c.text }}
          >{w.word}</Text>
        </View>
      ))}
    </View>
  );

  return (
    <View style={[st.sheet, { backgroundColor: c.surface, borderColor: c.hairline, padding: pad, borderRadius: compact ? radii.card : radii.sheet }]}>
      <View style={st.head}>
        <View style={{ flex: 1, marginRight: 12 }}>
          <Text maxFontSizeMultiplier={fontCaps.caption} style={[type.caption, { color: c.text3 }]}>{recovery.sheetTitle}</Text>
          {owner ? <Text maxFontSizeMultiplier={fontCaps.caption} style={[type.body, { color: c.text, marginTop: 4 }]}>{owner}</Text> : null}
          {date ? <Text maxFontSizeMultiplier={fontCaps.caption} style={[type.caption, tabular, { color: c.text3, marginTop: owner ? 0 : 2 }]}>{date}</Text> : null}
        </View>
        {qr ? (
          <View style={st.qr}><QRCode value={qr} size={72} color="#000000" bg="#FFFFFF" /></View>
        ) : (
          <Seal state="idle" size={16} litAreas={ALL_AREAS} />
        )}
      </View>
      <View style={[st.rule, { backgroundColor: c.hairline }]} />
      <View style={{ flexDirection: "row" }}>
        {column(left, "l")}
        <View style={[st.vline, { backgroundColor: c.hairline, marginHorizontal: narrow ? 12 : 16 }]} />
        {column(right, "r")}
      </View>
      {compact ? null : (
        <>
          <View style={[st.rule, { backgroundColor: c.hairline }]} />
          <View style={st.foot}>
            <Icon name="eyeOff" size={16} color={c.text3} />
            <Text maxFontSizeMultiplier={fontCaps.caption} style={[type.caption, { color: c.text3, marginLeft: 8, flex: 1 }]}>{recovery.screenshotNote}</Text>
          </View>
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  sheet: { borderWidth: StyleSheet.hairlineWidth },
  head: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  qr: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 6 },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: 16 },
  vline: { width: StyleSheet.hairlineWidth },
  foot: { flexDirection: "row", alignItems: "center" }
});
