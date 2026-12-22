// Your vault. The eight areas are the page: a ring that lights one arc per area
// that holds something, a grid of area tiles, the last few documents, and one
// slim row for trusted people. One floating action adds a document.

import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, View, Text, StyleSheet, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router, useFocusEffect } from "expo-router";

import { useApp } from "../../src/AppContext";
import { keysV2Enabled } from "../../src/lib/featureFlags";
import { isTestBuild } from "../../modules/lyfos-keystore";
import { bumpKitNag } from "../../src/lib/keys/keyService";
import { flushPendingKitUpload, takeVaultExistsFlag } from "../../src/lib/keys/kitStore";
import { restoreNoticeParam } from "../../src/lib/keys/restoreNotice";
import { listV2Items } from "../../src/lib/keys/docGlue";
import { searchByTitle } from "../../src/lib/keys/docAreas";
import { v2Store, flushPendingDocRows } from "../../src/lib/keys/docNative";
import { onRenameSettled } from "../../src/lib/keys/renameOverlay";
import { useV2Opener } from "../../src/components/vault/useV2Opener";
import { AreaTile } from "../../src/components/home/AreaTile";
import { DocRow } from "../../src/components/home/DocRow";
import { AddPill, usePillScrollPad } from "../../src/components/home/AddPill";
import { Seal } from "../../src/components/Seal";
import { Icon, IconName } from "../../src/icons";
import { Screen, Txt, Reveal, Press, Group, Row, SectionLabel, Input, useReducedMotion, thud } from "../../src/ui";
import { gutterFor, layout, motion, type } from "../../src/theme";
import { useTheme } from "../../src/ThemeContext";
import { AREAS, areaById, areaCounts, itemAreaId, litAreaIds, recentItems, relativeTime, vaultSubtitle } from "../../src/lib/areas";

const TILE_GAP = layout.groupGap;

function HeaderButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Press onPress={onPress} accessibilityRole="button" accessibilityLabel={label} scaleTo={0.94} style={st.hit}>
      <Icon name={icon} size={24} color={c.text} />
    </Press>
  );
}

export default function VaultHome() {
  const { vault, lock } = useApp();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c, statusBar } = useTheme();
  const reduced = useReducedMotion();
  const gutter = gutterFor(width);
  const { pad: pillPad, onZone: onPillZone } = usePillScrollPad();
  const v2 = keysV2Enabled();

  // keys-v2 (flag): count one more reminder per home open; flush anything queued while offline.
  useEffect(() => { if (v2) { bumpKitNag().catch(() => undefined); flushPendingKitUpload().then(takeVaultExistsFlag).then((x) => { const n = restoreNoticeParam(x); if (n) router.push({ pathname: "/restore", params: { notice: n } } as any); }).catch(() => undefined); flushPendingDocRows().catch(() => undefined); } }, []);

  // keys-v2: documents come from docStore (encrypted), not the old vault list.
  const [v2Items, setV2Items] = useState<any[]>([]);
  const [loaded, setLoaded] = useState(false);
  const { open: openV2, showActions, viewer } = useV2Opener();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  useFocusEffect(React.useCallback(() => {
    if (!v2) return;
    let live = true;
    const load = () => listV2Items(v2Store).then((l) => { if (live) { setV2Items(l); setLoaded(true); } }).catch(() => { if (live) setLoaded(true); });
    load();
    const off = onRenameSettled(load);
    return () => { live = false; off(); };
  }, [v2]));

  const ready = !v2 || loaded;
  const allItems: any[] = useMemo(() => v2 ? v2Items : (Array.isArray(vault?.items) ? vault.items : []), [vault, v2, v2Items]);
  const counts = useMemo(() => areaCounts(allItems), [allItems]);
  const lit = useMemo(() => litAreaIds(counts), [counts]);
  const recent = useMemo(() => recentItems(allItems, 3), [allItems]);
  const results = useMemo(() => searchByTitle(allItems, query), [allItems, query]);
  const searchActive = searching && query.trim().length > 0;
  const nominee: string | undefined = vault?.releaseSettings?.mainNominee;
  const first = nominee ? nominee.split(" ")[0] : null;

  const tileW = (width - gutter * 2 - TILE_GAP) / 2;
  const rows: string[][] = [];
  for (let i = 0; i < AREAS.length; i += 2) rows.push([AREAS[i].id, AREAS[i + 1].id]);

  const meta = (it: any) => ({ area: itemAreaId(it), createdAt: it.updatedAt, title: it.title });
  const openItem = (it: any) => { if (v2) openV2(it.id, meta(it)); else router.push(`/record/${it.id}`); };
  const docRow = (it: any) => {
    const a = areaById(itemAreaId(it));
    return (
      <DocRow key={it.id} title={it.title} icon={a?.icon ?? "folder"} subtitle={`${a?.label ?? "Other"} · ${relativeTime(it.updatedAt).toLowerCase()}`}
        onPress={() => openItem(it)} onLongPress={v2 ? () => { thud(); showActions(it.id, meta(it)); } : undefined} />
    );
  };
  const addIn = (areaId: string) => router.push({ pathname: "/add-document", params: { area: areaId } } as any);

  return (
    <Screen>
      <StatusBar style={statusBar} />
      {/* Header: a normal row under the status bar. Glyphs are bare, hit areas are 44 x 44. */}
      <View style={[st.bar, { paddingTop: insets.top, paddingHorizontal: gutter - 10 }]}>
        <HeaderButton icon="lock" label="Lock" onPress={() => lock("manual")} />
        <View style={st.barRight}>
          {ready && allItems.length > 0 ? <HeaderButton icon={searching ? "close" : "search"} label={searching ? "Close search" : "Search documents"} onPress={() => { setSearching((s) => !s); setQuery(""); }} /> : null}
          <HeaderButton icon="settings" label="Settings" onPress={() => router.push("/settings")} />
        </View>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 8, paddingBottom: pillPad, paddingHorizontal: gutter }} showsVerticalScrollIndicator={false}>
        <Reveal style={st.titleRow}>
          <View style={{ flex: 1 }}>
            <Txt variant="title" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>Your vault</Txt>
            <Txt variant="body" style={{ color: c.text2, marginTop: 4 }}>{ready ? vaultSubtitle(allItems.length, lit.length) : " "}</Txt>
            {/* TEMPORARY: Android test builds keep keys without Face ID / fingerprint. Never shown in a release build. */}
            {v2 && isTestBuild() ? <Text accessibilityLabel="Test build. Keys are not protected by fingerprint." style={[type.captionMedium, { marginTop: 4, color: c.amberInk }]}>Test build</Text> : null}
          </View>
          <Seal size={72} state={ready && allItems.length > 0 ? "idle" : "empty"} litAreas={lit} />
        </Reveal>

        {searching ? (
          <Reveal style={{ marginTop: 24 }}>
            <Input value={query} onChangeText={setQuery} placeholder="Search documents" accessibilityLabel="Search documents" autoFocus
              autoCorrect={false} autoCapitalize="none" returnKeyType="search" clearButtonMode="while-editing" />
          </Reveal>
        ) : null}

        {searchActive ? (
          <View style={{ marginTop: 24 }}>
            {results.length > 0 ? <Group>{results.map(docRow)}</Group>
              : <Txt variant="body" style={{ color: c.text2 }} accessibilityLiveRegion="polite">No matches. Try another word.</Txt>}
          </View>
        ) : ready ? (
          <>
            {/* Recent first: the Add pill floats over the foot of the page, so the documents must not rest under it. */}
            {recent.length > 0 ? (
              <Reveal>
                <SectionLabel style={{ marginTop: layout.sectionGap }}>Recent</SectionLabel>
                <Group>{recent.map(docRow)}</Group>
              </Reveal>
            ) : null}

            <View style={{ marginTop: layout.sectionGap, gap: TILE_GAP }}>
              {rows.map((pair, r) => (
                <View key={r} style={{ flexDirection: "row", gap: TILE_GAP }}>
                  {pair.map((id, k) => (
                    <Reveal key={id} delay={reduced ? 0 : (r * 2 + k) * motion.duration.stagger} style={{ width: tileW }}>
                      <AreaTile areaId={id} count={counts[id] ?? 0} compact={allItems.length === 0} onPress={() => ((counts[id] ?? 0) > 0 ? router.push(`/area/${id}` as any) : addIn(id))} />
                    </Reveal>
                  ))}
                </View>
              ))}
            </View>

            {/* Empty vault: nothing to hand over yet, and the row would sit under the Add pill at rest. Trusted people stays in Settings. */}
            {allItems.length > 0 ? (
            <Reveal delay={reduced ? 0 : 400} style={{ marginTop: layout.sectionGap }}>
              <Group>
                <Row icon="users" title={v2 ? "Trusted people" : first ? `Goes to ${first}` : "Choose a nominee"}
                  subtitle={v2 ? "Choose who can open what you share" : "Opens only after 90 days of no sign of you"}
                  onPress={() => router.push(v2 ? "/people" as any : "/nominee")} />
              </Group>
            </Reveal>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      {viewer}

      <AddPill onPress={() => router.push("/add-document")} onZone={onPillZone} />
    </Screen>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: layout.header },
  barRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  hit: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 16 }
});
