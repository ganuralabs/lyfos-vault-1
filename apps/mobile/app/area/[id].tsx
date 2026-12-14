// Area — one life area as a dossier: what it covers, what's saved,
// and suggested records to close the gap in one tap.

import React from "react";
import { View, Text, ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router, useLocalSearchParams } from "expo-router";

import { useApp } from "../../src/AppContext";
import { areaById, deriveHealth, relativeTime, TYPE_META } from "../../src/lib/areas";
import { Icon } from "../../src/icons";
import { Screen, NavBar, IconButton, Press, Reveal, StatusPill } from "../../src/ui";
import { RecordRow } from "../../src/components/RecordRow";
import { colors, fonts, radii, shadow, stateTone } from "../../src/theme";

export default function AreaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { vault } = useApp();
  const area = areaById(id);
  if (!vault || !area) return null;

  const health = deriveHealth(vault);
  const state = health.areas.find((a) => a.id === area.id)?.state ?? "exposed";
  const records = (vault.items ?? []).filter((i: any) => area.types.includes(i.type));
  const titles = records.map((r: any) => String(r.title).toLowerCase());
  const suggestions = area.suggested.filter((sg) => !titles.some((t: string) => t.includes(sg.split(" ")[0].toLowerCase())));
  const tone = stateTone[state];

  return (
    <Screen>
      <StatusBar style="dark" />
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <NavBar trailing={<IconButton name="plus" tone="ink" size={36} label="Add" onPress={() => router.push(`/record/edit?type=${area.types[0]}`)} />} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
          <Reveal>
            <View style={s.badge}><Icon name={area.icon} size={26} color={colors.text} /></View>
            <Text style={s.title}>{area.label}</Text>
            <Text style={s.desc}>{area.description}</Text>
            <View style={{ marginTop: 16 }}>
              <StatusPill label={records.length === 0 ? "Nothing saved yet" : `${tone.label} · ${records.length} ${records.length === 1 ? "record" : "records"}`}
                tone={state === "protected" ? "green" : state === "review" ? "amber" : "red"} />
            </View>
          </Reveal>

          {records.length > 0 ? (
            <Reveal delay={80} style={{ marginTop: 30 }}>
              <Text style={s.section}>Saved</Text>
              <View style={s.list}>
                {records.map((r: any, i: number) => (
                  <RecordRow key={r.id} record={r} last={i === records.length - 1}
                    subtitle={`${TYPE_META[r.type]?.label ?? "Record"} · updated ${relativeTime(r.updatedAt).toLowerCase()}`} />
                ))}
              </View>
              {state === "review" ? (
                <Text style={s.hint}>
                  Records older than 90 days, or kept out of emergency release, need a quick look.
                </Text>
              ) : null}
            </Reveal>
          ) : null}

          {suggestions.length > 0 ? (
            <Reveal delay={140} style={{ marginTop: 30 }}>
              <Text style={s.section}>{records.length ? "Worth adding" : "Start with"}</Text>
              <View style={{ gap: 10 }}>
                {suggestions.map((sg) => (
                  <Press key={sg} onPress={() => router.push(`/record/edit?type=${area.types[0]}&title=${encodeURIComponent(sg)}`)} style={s.suggest}>
                    <View style={s.plus}><Icon name="plus" size={16} color={colors.text2} /></View>
                    <Text style={s.suggestText}>{sg}</Text>
                  </Press>
                ))}
              </View>
            </Reveal>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

const s = StyleSheet.create({
  badge: { width: 56, height: 56, borderRadius: 18, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, ...shadow.card, marginTop: 8 },
  title: { fontFamily: fonts.serif, fontSize: 46, lineHeight: 50, color: colors.text, marginTop: 20, letterSpacing: -0.7 },
  desc: { fontSize: 16, lineHeight: 23, color: colors.text2, marginTop: 8, letterSpacing: -0.2 },
  section: { fontSize: 13, fontWeight: "600", color: colors.text3, letterSpacing: 0.5, textTransform: "uppercase", marginBottom: 10, marginLeft: 4 },
  list: { backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, overflow: "hidden" },
  hint: { fontSize: 13, lineHeight: 18, color: colors.amberInk, marginTop: 10, marginLeft: 4 },
  suggest: { flexDirection: "row", alignItems: "center", height: 56, borderRadius: radii.lg, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(23,21,15,0.16)", paddingHorizontal: 14 },
  plus: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.bgDeep, alignItems: "center", justifyContent: "center", marginRight: 12 },
  suggestText: { fontSize: 16, color: colors.text, letterSpacing: -0.25 }
});
