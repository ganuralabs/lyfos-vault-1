// My documents. One list, one big action, one line about the nominee.
// Everything else (areas, wealth, orbit) is out of v1.

import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, View, Pressable, Image, Text, TextInput, StyleSheet, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { BlurView } from "expo-blur";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Glass } from "../../src/components/Glass";

import { useApp } from "../../src/AppContext";
import { keysV2Enabled } from "../../src/lib/featureFlags";
import { isTestBuild } from "../../modules/lyfos-keystore";
import { bumpKitNag } from "../../src/lib/keys/keyService";
import { flushPendingKitUpload, takeVaultExistsFlag } from "../../src/lib/keys/kitStore";
import { restoreNoticeParam } from "../../src/lib/keys/restoreNotice";
import { listV2Items } from "../../src/lib/keys/docGlue";
import { searchByTitle, normalizeArea } from "../../src/lib/keys/docAreas";
import { v2Store, flushPendingDocRows } from "../../src/lib/keys/docNative";
import { onRenameSettled } from "../../src/lib/keys/renameOverlay";
import { useV2Opener } from "../../src/components/vault/useV2Opener";
import { AreaChips } from "../../src/components/vault/AreaChips";
import { useFocusEffect } from "expo-router";
import { Icon } from "../../src/icons";
import { Screen, Txt, Reveal, tap, thud } from "../../src/ui";
import { gutterFor, fonts } from "../../src/theme";
import { useTheme } from "../../src/ThemeContext";
import { TopScrim } from "../../src/components/TopScrim";
import { TYPE_META, TYPE_ICON, docAreaLabel } from "../../src/lib/areas";

function ago(iso: string) {
  const d = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
  if (d === 0) return "Today";
  if (d === 1) return "Yesterday";
  if (d < 30) return `${d} days ago`;
  const m = Math.floor(d / 30);
  return m < 12 ? `${m} month${m > 1 ? "s" : ""} ago` : `${Math.floor(m / 12)} yr ago`;
}

export default function DocumentsHome() {
  const { vault, lock } = useApp();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c, statusBar, isDark } = useTheme();
  const gutter = gutterFor(width);
  const [y, setY] = useState(0);
  // keys-v2 (flag): count one more reminder per home open; the nag UI reads this count.
  useEffect(() => { if (keysV2Enabled()) { bumpKitNag().catch(() => undefined); flushPendingKitUpload().then(takeVaultExistsFlag).then((x) => { const n = restoreNoticeParam(x); if (n) router.push({ pathname: "/restore", params: { notice: n } } as any); }).catch(() => undefined); flushPendingDocRows().catch(() => undefined); } }, []);
  // keys-v2: documents come from docStore (encrypted), not the old vault list.
  const [v2Items, setV2Items] = useState<any[]>([]);
  const { open: openV2, showActions, viewer } = useV2Opener();
  const [areaFilter, setAreaFilter] = useState("all");
  const [query, setQuery] = useState("");
  useFocusEffect(React.useCallback(() => {
    if (!keysV2Enabled()) return;
    let live = true;
    const load = () => listV2Items(v2Store).then((l) => { if (live) setV2Items(l); }).catch(() => undefined);
    load();
    const off = onRenameSettled(load);
    return () => { live = false; off(); };
  }, []));
  const collapse = Math.min(1, Math.max(0, (y - 36) / 40));
  const gap = 14;
  const cardW = (width - gutter * 2 - gap) / 2;

  const v2 = keysV2Enabled();
  const allItems: any[] = useMemo(() => v2 ? v2Items : (Array.isArray(vault?.items) ? [...vault.items].sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)) : []), [vault, v2, v2Items]);
  const areaCounts = useMemo(() => { const m: Record<string, number> = {}; for (const i of allItems) { const k = normalizeArea(i.area); m[k] = (m[k] ?? 0) + 1; } return m; }, [allItems]);
  // keys-v2: filter by area and search titles (client-side, over the decrypted list).
  const items: any[] = useMemo(() => v2 ? searchByTitle(allItems.filter((i) => areaFilter === "all" || normalizeArea(i.area) === areaFilter), query) : allItems, [v2, allItems, areaFilter, query]);
  const nominee: string | undefined = vault?.releaseSettings?.mainNominee;
  const first = nominee ? nominee.split(" ")[0] : null;

  return (
    <Screen>
      <StatusBar style={statusBar} />
      <ScrollView onScroll={(e) => setY(e.nativeEvent.contentOffset.y)} scrollEventThrottle={16} contentContainerStyle={{ paddingTop: insets.top + 64, paddingBottom: 170, paddingHorizontal: gutter }} showsVerticalScrollIndicator={false}>
        <Reveal style={{ marginTop: 4 }}>
          <Txt variant="title1" accessibilityRole="header">Documents</Txt>
          <Txt variant="body" style={{ marginTop: 2, color: c.text2, fontSize: 15 }}>
            {allItems.length === 0 ? "Keep what matters safe. We'll pass it on." : `${allItems.length} protected. Only you can open them.`}
          </Txt>
          {/* TEMPORARY: Android test builds keep keys without Face ID / fingerprint. Never shown in a release build. */}
          {v2 && isTestBuild() ? <Text accessibilityLabel="Test build. Keys are not protected by fingerprint." style={{ marginTop: 6, fontSize: 11, fontWeight: "700", letterSpacing: 0.8, color: c.amber }}>TEST BUILD</Text> : null}
        </Reveal>

        {/* The one sentence that explains the whole product, and the way into the nominee. */}
        <Reveal delay={60} style={{ marginTop: 22 }}>
          <Pressable onPress={() => { tap(); router.push(v2 ? "/people" as any : "/nominee"); }} accessibilityRole="button" accessibilityLabel={v2 ? "Trusted people. Open." : first ? `Nominee ${nominee}. Open.` : "Choose a nominee."}
            style={({ pressed }) => [st.nominee, { backgroundColor: c.surface, borderColor: c.hairline }, pressed && { opacity: 0.85 }]}>
            <View style={[st.avatar, { backgroundColor: first ? c.slip : c.bgDeep }]}>
              {first ? <Text style={[st.avatarT, { color: c.onSlip }]}>{first[0]}</Text> : <Icon name="person" size={18} color={c.text2} />}
            </View>
            <View style={{ flex: 1 }}>
              <Txt variant="body" style={{ color: c.text, fontWeight: "600" }}>{v2 ? "Trusted people" : first ? `Goes to ${first}` : "Choose a Nominee"}</Txt>
              <Txt variant="footnote" style={{ color: c.text2, marginTop: 2 }}>{v2 ? "Who receives what you choose, if something happens to you." : "If something happens to you."}</Txt>
            </View>
            <Icon name="chevronRight" size={18} color={c.textFaint} />
          </Pressable>
        </Reveal>

        {v2 && allItems.length > 0 ? (
          <Reveal delay={90} style={{ marginTop: 22, gap: 14 }}>
            <TextInput value={query} onChangeText={setQuery} placeholder="Search documents" placeholderTextColor={c.placeholder} accessibilityLabel="Search documents"
              autoCorrect={false} autoCapitalize="none" returnKeyType="search" clearButtonMode="while-editing"
              style={[st.search, { color: c.text, backgroundColor: c.surface, borderColor: c.hairline }]} />
            <AreaChips value={areaFilter} onChange={setAreaFilter} withAll counts={areaCounts} />
            {areaFilter !== "all" && (areaCounts[areaFilter] ?? 0) > 0 ? (
              <Pressable onPress={() => { tap(); router.push(`/area/${areaFilter}` as any); }} hitSlop={8} accessibilityRole="link" style={{ alignSelf: "flex-start" }}>
                <Text style={{ fontSize: 15, fontWeight: "500", color: c.green }}>Open {docAreaLabel(areaFilter)}</Text>
              </Pressable>
            ) : null}
          </Reveal>
        ) : null}

        {items.length === 0 ? (
          <Reveal delay={120} style={{ alignItems: "center", marginTop: 56 }}>
            <View style={[st.emptyPaper, { backgroundColor: c.surface, borderColor: c.hairline }]}>
              <Icon name="documents" size={34} color={c.text3} />
            </View>
            <Txt variant="title2" style={{ marginTop: 24, textAlign: "center" }}>{allItems.length === 0 ? "Nothing here yet." : "No matches."}</Txt>
            <Txt variant="body" style={{ color: c.text2, marginTop: 8, textAlign: "center", maxWidth: 280 }}>{allItems.length === 0 ? "Passport, insurance, property papers. Add the first one in a minute." : "Try another word or area."}</Txt>
          </Reveal>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap, marginTop: 28 }}>
            {items.map((it, i) => {
              const photo = it.attachments?.[0]?.uri as string | undefined;
              const meta = TYPE_META[it.type] ?? TYPE_META.important_document;
              return (
                <Reveal key={it.id} delay={100 + Math.min(i, 8) * 40}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${it.title}. ${meta.label}. Updated ${ago(it.updatedAt)}.`}
                    onPress={() => { tap(); if (v2) openV2(it.id); else router.push(`/record/${it.id}`); }}
                    onLongPress={v2 ? () => { thud(); showActions(it.id); } : undefined}
                    style={({ pressed }) => [{ width: cardW }, pressed && { transform: [{ scale: 0.975 }] }]}>
                    <View style={[st.paper, { height: cardW * 0.98, backgroundColor: c.surface, borderColor: c.hairline }]}>
                      {photo ? <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : (
                        <>
                          <Icon name={TYPE_ICON[it.type] ?? "documents"} size={26} color={c.text3} />
                          <View style={{ gap: 6, marginTop: 18 }}>
                            <View style={[st.line, { width: "86%", backgroundColor: c.divider }]} />
                            <View style={[st.line, { width: "62%", backgroundColor: c.divider }]} />
                            <View style={[st.line, { width: "74%", backgroundColor: c.divider }]} />
                          </View>
                        </>
                      )}
                      <View style={[st.sealDot, { backgroundColor: c.greenSoft }]}><Icon name="lock" size={11} color={c.greenInk} /></View>
                    </View>
                    <Text numberOfLines={2} style={[st.cardTitle, { color: c.text }]}>{it.title}</Text>
                    <Text style={[st.cardSub, { color: c.text3 }]}>{v2 ? docAreaLabel(normalizeArea(it.area)) : meta.label} · {ago(it.updatedAt)}</Text>
                  </Pressable>
                </Reveal>
              );
            })}
          </View>
        )}
      </ScrollView>
      {/* Collapsing large title: a blur bar fades in with the small title once the big one scrolls away. */}
      <View pointerEvents="box-none" style={[st.bar, { paddingTop: insets.top }]}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: collapse }]}>
          <BlurView intensity={60} tint={isDark ? "systemChromeMaterialDark" : "systemChromeMaterialLight"} style={StyleSheet.absoluteFill} />
          <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: c.hairline }} />
        </View>
        <View style={[st.barRow, { paddingHorizontal: gutter }]} pointerEvents="box-none">
          <Pressable accessibilityRole="button" accessibilityLabel="Lock" style={st.hit44} hitSlop={6} onPress={() => { tap(); lock("manual"); }}><Glass style={st.glassBtn}><Icon name="lock" size={19} color={c.text} /></Glass></Pressable>
          <Text pointerEvents="none" style={[st.barTitle, { color: c.text, opacity: collapse }]}>Documents</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Settings" style={st.hit44} hitSlop={6} onPress={() => { tap(); router.push("/settings"); }}><Glass style={st.glassBtn}><Icon name="settings" size={19} color={c.text} /></Glass></Pressable>
        </View>
      </View>

      <TopScrim />

      {viewer}

      {/* Fade so cards slide under the action, not through it */}
      <LinearGradient pointerEvents="none" colors={[c.scrimClear, c.scrimTop]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 150 }} />
      {/* The one big action */}
      <View pointerEvents="box-none" style={[st.fabWrap, { paddingBottom: Math.max(insets.bottom, 16) + 6 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Add document" onPress={() => { thud(); router.push("/add-document"); }}
          style={({ pressed }) => pressed && { transform: [{ scale: 0.97 }] }}>
          <Glass tint={c.inkBtn} style={st.fab}>
            <Icon name="plus" size={20} color={c.onInk} strokeWidth={2} />
            <Text style={[st.fabT, { color: c.onInk }]}>Add Document</Text>
          </Glass>
        </Pressable>
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  bar: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 20, elevation: 20 },
  barRow: { height: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  barTitle: { position: "absolute", left: 0, right: 0, textAlign: "center", fontSize: 17, fontWeight: "600", letterSpacing: -0.4 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  hit44: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  search: { minHeight: 44, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, fontSize: 16 },
  nominee: { flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 14, paddingHorizontal: 16, minHeight: 68 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  avatarT: { fontSize: 18, fontWeight: "600" },
  paper: { borderRadius: 22, borderWidth: 0, padding: 16, overflow: "hidden", justifyContent: "flex-start" },
  line: { height: 5, borderRadius: 3 },
  sealDot: { position: "absolute", right: 10, bottom: 10, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 15, fontWeight: "600", lineHeight: 20, letterSpacing: -0.24, marginTop: 9 },
  cardSub: { fontSize: 13, marginTop: 2 },
  emptyPaper: { width: 112, height: 132, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "center", transform: [{ rotate: "-3deg" }] },
  fabWrap: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center" },
  fab: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 56, paddingHorizontal: 28, borderRadius: 28 }
  ,glassBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  fabT: { fontSize: 17, fontWeight: "600", letterSpacing: -0.4 }
});
