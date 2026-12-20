// One life area on Home: icon, name, count, and the tile's own segment of the
// ring. Filled tiles sit on `surface`; an empty tile has no fill and a
// hairline border and invites the first document. Min height 112, radius 20.

import React from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { Icon } from "../../icons";
import { Press } from "../../ui";
import { useTheme, useStyles, Theme } from "../../ThemeContext";
import { fontCaps, radii, type } from "../../theme";
import { CENTER, CIRC, RADIUS, arcDash, slotStartDeg } from "../../lib/sealGeometry";
import { AREAS, tileCaption } from "../../lib/areas";

/** The tile's ring segment: arc `index` of the eight, drawn alone on a faint ring. 16 pt. */
export function SegmentGlyph({ index, filled, size = 16 }: { index: number; filled: boolean; size?: number }) {
  const { c } = useTheme();
  const { length, offset } = arcDash(10);
  const color = filled ? c.accent : c.track;
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Circle cx={CENTER} cy={CENTER} r={RADIUS} stroke={c.hairline} strokeWidth={8} fill="none" />
      <Circle cx={CENTER} cy={CENTER} r={RADIUS} stroke={color} strokeWidth={14} strokeLinecap="round" fill="none"
        strokeDasharray={[length, CIRC]} strokeDashoffset={offset}
        transform={`rotate(${slotStartDeg(index)} ${CENTER} ${CENTER})`} />
    </Svg>
  );
}

export function AreaTile({ areaId, count, onPress, compact }: { areaId: string; count: number; onPress: () => void; compact?: boolean }) {
  const { c } = useTheme();
  // Read the live text scale so a Dynamic Type change re-lays out the tile without a relaunch.
  const { fontScale } = useWindowDimensions();
  const s = useStyles(styles);
  const index = Math.max(0, AREAS.findIndex((a) => a.id === areaId));
  const area = AREAS[index];
  const empty = count <= 0;
  const caption = tileCaption(count);
  return (
    <Press onPress={onPress} accessibilityRole="button"
      accessibilityLabel={empty ? `${area.label}. Empty. Add the first document.` : `${area.label}. ${caption}.`}
      pressedStyle={{ backgroundColor: c.raised }}
      style={[s.tile, empty ? s.tileEmpty : s.tileFilled, { minHeight: Math.round((compact ? 96 : 112) * Math.min(Math.max(fontScale, 1), 1.5)) }]}>
      <View style={s.top}>
        <Icon name={area.icon} size={24} color={empty ? c.text3 : c.text2} />
        <SegmentGlyph index={index} filled={!empty} />
      </View>
      <View key={fontScale}>
        <Text maxFontSizeMultiplier={fontCaps.body} style={[s.name, { color: empty ? c.text2 : c.text }]}>{area.label}</Text>
        <Text maxFontSizeMultiplier={fontCaps.caption} style={s.caption}>{caption}</Text>
      </View>
    </Press>
  );
}

const styles = ({ c }: Theme) => StyleSheet.create({
  tile: { flex: 1, minHeight: 112, borderRadius: radii.card, padding: 16, justifyContent: "space-between" },
  tileFilled: { backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline },
  tileEmpty: { backgroundColor: "transparent", borderWidth: 1, borderColor: c.hairline },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  name: { ...type.bodyMedium },
  caption: { ...type.caption, color: c.text3, marginTop: 2, fontVariant: ["tabular-nums"] }
});
