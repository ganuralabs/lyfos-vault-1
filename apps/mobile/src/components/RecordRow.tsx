// A folio row: the record's name in serif, a masked identifier, its age.
// No card, no icon, no per-row badge. Only exceptions speak: a lock for a
// record kept private, an amber dot and "Review" for one gone stale.

import React from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { router } from "expo-router";
import { areaForType, relativeTime, TYPE_META } from "../lib/areas";
import { Icon } from "../icons";
import { Txt, tap } from "../ui";
import { gutterFor, fontCaps } from "../theme";
import { useColors } from "../ThemeContext";
import { ageLabel, isStale, lastFour } from "./vault/folio";

export function RecordRow({ record, subtitle, last }: { record: any; subtitle?: string; last?: boolean }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);
  const press = useSharedValue(0);
  const bg = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(press.value, [0, 1], ["rgba(0,0,0,0)", c.bgDeep]) }));

  const meta = TYPE_META[record.type] ?? TYPE_META.important_document;
  const area = areaForType(record.type);
  const stale = isStale(record.updatedAt);
  const priv = !record.emergencyEligible;
  const four = lastFour(record.type, record.username);
  const line2 = subtitle ?? (four ? `${meta.label} · ••• ${four}` : meta.label);
  const age = ageLabel(record.updatedAt);
  const title = record.title || "Untitled";

  const label = [title, meta.label, record.updatedAt ? `Updated ${relativeTime(record.updatedAt).toLowerCase()}` : null, stale ? "Due for review" : null, priv ? "Private" : null]
    .filter(Boolean).join(". ") + ".";

  return (
    <Pressable onPress={() => { tap(); router.push(`/record/${record.id}`); }}
      onPressIn={() => { press.value = withTiming(1, { duration: 80 }); }} onPressOut={() => { press.value = withTiming(0, { duration: 160 }); }}
      accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Opens record">
      <Animated.View style={[{ paddingHorizontal: gutter }, bg]}>
        <View style={st.row}>
          <View style={{ flex: 1 }}>
            <View style={st.titleRow}>
              <Txt variant="folio" numberOfLines={1} style={{ flexShrink: 1 }}>{title}</Txt>
              {priv ? <View accessible accessibilityLabel="Private. Not shared on release." style={st.lock}><Icon name="lock" size={13} color={c.text3} /></View> : null}
            </View>
            <Txt variant="label" numberOfLines={1} style={[st.sub, { color: c.text3, fontVariant: ["tabular-nums"] }]}>{line2}</Txt>
          </View>
          <View style={st.right}>
            {stale ? (
              <View style={st.review}>
                <View style={[st.dot, { backgroundColor: c.amber }]} />
                <Text maxFontSizeMultiplier={fontCaps.caption} style={{ fontSize: 12, fontWeight: "600", color: c.amberInk }}>Review</Text>
              </View>
            ) : age ? <Txt variant="label" style={{ color: c.text3, fontVariant: ["tabular-nums"] }}>{age}</Txt> : null}
          </View>
        </View>
      </Animated.View>
      {!last ? <View style={[st.rule, { marginHorizontal: gutter, backgroundColor: c.hairline }]} /> : null}
    </Pressable>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", minHeight: 64, paddingVertical: 12 },
  titleRow: { flexDirection: "row", alignItems: "center" },
  lock: { marginLeft: 8, minWidth: 16, alignItems: "center" },
  sub: { marginTop: 2 },
  right: { marginLeft: 12, alignItems: "flex-end", justifyContent: "flex-end" },
  review: { flexDirection: "row", alignItems: "center" },
  dot: { width: 6, height: 6, borderRadius: 3, marginRight: 6 },
  rule: { height: StyleSheet.hairlineWidth }
});
