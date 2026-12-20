// One life area: its name, what it covers, and the documents filed under it,
// on the same type, space and rows as Home. "Add document" starts the add flow
// with this area preselected.

import React, { useMemo, useState } from "react";
import { View, ScrollView, Text, StyleSheet, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";

import { useApp } from "../../src/AppContext";
import { keysV2Enabled } from "../../src/lib/featureFlags";
import { listV2Items } from "../../src/lib/keys/docGlue";
import { searchByTitle } from "../../src/lib/keys/docAreas";
import { v2Store } from "../../src/lib/keys/docNative";
import { onRenameSettled } from "../../src/lib/keys/renameOverlay";
import { useV2Opener } from "../../src/components/vault/useV2Opener";
import { areaById, itemAreaId, recentItems, relativeTime, tileCaption } from "../../src/lib/areas";
import { DocRow } from "../../src/components/home/DocRow";
import { AddPill, usePillScrollPad } from "../../src/components/home/AddPill";
import { Seal } from "../../src/components/Seal";
import { Icon } from "../../src/icons";
import { Screen, Press, Group, Input, Reveal, Txt, Button, thud } from "../../src/ui";
import { gutterFor, layout, type } from "../../src/theme";
import { useTheme } from "../../src/ThemeContext";

/** Search earns its place once a list is long enough to need it. */
const SEARCH_FROM = 6;

export default function AreaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { vault } = useApp();
  const { c, statusBar } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);
  const { pad: pillPad, onZone: onPillZone } = usePillScrollPad();
  const v2 = keysV2Enabled();
  const area = areaById(id);

  const [docs, setDocs] = useState<any[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [q, setQ] = useState("");
  const { open, showActions, viewer } = useV2Opener();
  useFocusEffect(React.useCallback(() => {
    if (!v2) return;
    let live = true;
    const load = () => listV2Items(v2Store).then((l) => { if (live) { setDocs(l); setLoaded(true); } }).catch(() => { if (live) setLoaded(true); });
    load();
    const off = onRenameSettled(load);
    return () => { live = false; off(); };
  }, [v2]));

  const source: any[] = v2 ? docs : (Array.isArray(vault?.items) ? vault!.items : []);
  const ready = !v2 || loaded;
  const mine = useMemo(() => recentItems(source.filter((d) => area && itemAreaId(d) === area.id), 10_000), [source, area]);
  const shown = useMemo(() => searchByTitle(mine, q), [mine, q]);

  const back = (
    <View style={[st.bar, { paddingTop: insets.top, paddingHorizontal: gutter - 10 }]}>
      <Press onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" scaleTo={0.94} style={st.hit}>
        <Icon name="chevronLeft" size={24} color={c.text} />
      </Press>
    </View>
  );

  if (!area) {
    return (
      <Screen>
        <StatusBar style={statusBar} />
        {back}
        <View style={{ paddingHorizontal: gutter, marginTop: 24 }} accessibilityLiveRegion="polite">
          <Txt variant="heading">We couldn't find that area</Txt>
          <Txt variant="body" style={{ color: c.text2, marginTop: 8 }}>It may have moved. Your areas are on your vault page.</Txt>
          <Button label="Back to your vault" onPress={() => router.replace("/(tabs)/home")} style={{ marginTop: 24 }} />
        </View>
      </Screen>
    );
  }

  const meta = (d: any) => ({ area: area.id, createdAt: d.updatedAt, title: d.title });
  const add = () => router.push({ pathname: "/add-document", params: { area: area.id } } as any);

  return (
    <Screen>
      <StatusBar style={statusBar} />
      {back}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 8, paddingBottom: pillPad, paddingHorizontal: gutter }} showsVerticalScrollIndicator={false}>
        <Reveal>
          <Txt variant="title" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>{area.label}</Txt>
          <Txt variant="body" style={{ color: c.text2, marginTop: 4 }}>{area.description}</Txt>
          {ready && mine.length > 0 ? <Text style={[type.caption, { color: c.text3, marginTop: 8, fontVariant: ["tabular-nums"] }]}>{tileCaption(mine.length)}</Text> : null}
        </Reveal>

        {ready && mine.length >= SEARCH_FROM ? (
          <Reveal style={{ marginTop: 24 }}>
            <Input value={q} onChangeText={setQ} placeholder="Search documents" accessibilityLabel="Search documents"
              autoCorrect={false} autoCapitalize="none" returnKeyType="search" clearButtonMode="while-editing" />
          </Reveal>
        ) : null}

        {ready ? (
          <Reveal delay={80} style={{ marginTop: layout.sectionGap }}>
            {mine.length === 0 ? (
              <View style={st.empty}>
                <Seal size={96} state="empty" />
                <Txt variant="bodyMedium" style={{ marginTop: 24, textAlign: "center" }}>Nothing in {area.label} yet</Txt>
                <Txt variant="body" style={{ color: c.text2, marginTop: 4, textAlign: "center", maxWidth: 280 }}>{area.promise}</Txt>
              </View>
            ) : shown.length === 0 ? (
              <Txt variant="body" style={{ color: c.text2 }} accessibilityLiveRegion="polite">No matches. Try another word.</Txt>
            ) : (
              <Group>
                {shown.map((d) => (
                  <DocRow key={d.id} folio title={d.title} icon={area.icon} subtitle={`Added ${relativeTime(d.updatedAt).toLowerCase() || "just now"}`}
                    onPress={() => { if (v2) open(d.id, meta(d)); else router.push(`/record/${d.id}`); }}
                    onLongPress={v2 ? () => { thud(); showActions(d.id, meta(d)); } : undefined} />
                ))}
              </Group>
            )}
          </Reveal>
        ) : null}
      </ScrollView>

      {viewer}
      <AddPill onPress={add} onZone={onPillZone} />
    </Screen>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", minHeight: layout.header },
  hit: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", paddingTop: 24 }
});
