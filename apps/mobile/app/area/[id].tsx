// Area — one life area as a dossier: what it covers, what's saved,
// and suggested records to close the gap in one tap. On the ground, not in cards.

import React from "react";
import { View, ScrollView, StyleSheet, Pressable, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router, useLocalSearchParams } from "expo-router";

import { useApp } from "../../src/AppContext";
import { AREAS, areaById, deriveHealth, relativeTime, TYPE_META } from "../../src/lib/areas";
import { Icon } from "../../src/icons";
import { Screen, NavBar, IconButton, Reveal, StatusPill, PrimaryButton, Txt, tap } from "../../src/ui";
import { gutterFor } from "../../src/theme";
import { useTheme } from "../../src/ThemeContext";
import { AreaGlyph } from "../../src/components/home/AreaGlyph";
import { AreaRecordRow } from "../../src/components/home/AreaRecordRow";
import { recordsLabel } from "../../src/components/home/needs";

export default function AreaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { vault } = useApp();
  const { c, tone, statusBar } = useTheme();
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);
  const area = areaById(id);

  if (!vault) return null;

  if (!area) {
    return (
      <Screen>
        <StatusBar style={statusBar} />
        <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
          <NavBar />
          <View style={{ paddingHorizontal: gutter, marginTop: 48 }} accessibilityLiveRegion="polite">
            <Txt variant="title2">We couldn't find that area.</Txt>
            <Txt variant="body" style={{ color: c.text2, marginTop: 10 }}>It may have moved. Your six areas are on Home.</Txt>
            <PrimaryButton label="Back to Home" onPress={() => router.replace("/(tabs)/home")} style={{ marginTop: 28 }} />
          </View>
        </SafeAreaView>
      </Screen>
    );
  }

  const health = deriveHealth(vault);
  const state = health.areas.find((a) => a.id === area.id)?.state ?? "exposed";
  const records = (vault.items ?? []).filter((i: any) => area.types.includes(i.type));
  const titles = records.map((r: any) => String(r.title).toLowerCase());
  const suggestions = area.suggested.filter((sg) => !titles.some((t: string) => t.includes(sg.split(" ")[0].toLowerCase())));
  const t = tone[state];
  const index = AREAS.findIndex((a) => a.id === area.id);
  const empty = records.length === 0;
  const addHref = `/record/edit?type=${area.types[0]}`;

  return (
    <Screen>
      <StatusBar style={statusBar} />
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <NavBar trailing={empty ? undefined : <IconButton name="plus" tone="ink" size={44} label={`Add a record to ${area.label}`} onPress={() => router.push(addHref as any)} />} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 80 }} showsVerticalScrollIndicator={false}>
          <Reveal>
            <View style={{ marginTop: 8 }}><AreaGlyph index={index} size={56} color={empty ? c.text3 : t.fg} /></View>
            <Txt variant="largeTitle" style={{ marginTop: 20 }} accessibilityRole="header">{area.label}</Txt>
            <Txt variant="callout" style={{ color: c.text2, marginTop: 8, lineHeight: 23 }}>{area.description}</Txt>
            <View style={{ marginTop: 16 }}>
              <StatusPill label={empty ? "Nothing saved yet" : `${t.label} · ${recordsLabel(records.length)}`}
                tone={empty ? "neutral" : state === "protected" ? "green" : state === "review" ? "amber" : "red"} />
            </View>
            {empty ? <PrimaryButton label={`Add your first ${area.label.toLowerCase()} record`} icon="plus" onPress={() => router.push(addHref as any)} style={{ marginTop: 28 }} /> : null}
          </Reveal>

          {!empty ? (
            <Reveal delay={80} style={{ marginTop: 40 }}>
              <Txt variant="caption" style={st.section} accessibilityRole="header">Saved</Txt>
              <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hairline }}>
                {records.map((r: any, i: number) => (
                  <AreaRecordRow key={r.id} record={r} first={i === 0}
                    subtitle={`${TYPE_META[r.type]?.label ?? "Record"} · updated ${relativeTime(r.updatedAt).toLowerCase()}`} />
                ))}
              </View>
              {state === "review" ? (
                <Txt variant="footnote" style={{ color: c.amberInk, marginTop: 12 }}>
                  Records older than 90 days, or kept out of emergency release, need a quick look.
                </Txt>
              ) : null}
            </Reveal>
          ) : null}

          {suggestions.length > 0 ? (
            <Reveal delay={140} style={{ marginTop: 40 }}>
              <Txt variant="caption" style={st.section} accessibilityRole="header">{records.length ? "Worth adding" : "Or start with"}</Txt>
              <View style={{ gap: 10 }}>
                {suggestions.map((sg) => (
                  <Pressable key={sg} accessibilityRole="button" accessibilityLabel={`Add ${sg}`}
                    onPress={() => { tap(); router.push(`/record/edit?type=${area.types[0]}&title=${encodeURIComponent(sg)}` as any); }}
                    style={({ pressed }) => [st.suggest, { borderColor: c.textFaint }, pressed && { backgroundColor: c.bgDeep }]}>
                    <View style={[st.plus, { backgroundColor: c.bgDeep }]}><Icon name="plus" size={16} color={c.text2} /></View>
                    <Txt variant="callout" style={{ flex: 1 }}>{sg}</Txt>
                  </Pressable>
                ))}
              </View>
            </Reveal>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

const st = StyleSheet.create({
  section: { marginBottom: 12 },
  suggest: { flexDirection: "row", alignItems: "center", minHeight: 56, borderRadius: 20, borderWidth: 1, borderStyle: "dashed", paddingHorizontal: 14, paddingVertical: 8 },
  plus: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", marginRight: 12 }
});
