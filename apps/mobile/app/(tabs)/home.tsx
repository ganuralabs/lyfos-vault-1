// My documents. One list, one big action, one line about the nominee.
// Everything else (areas, wealth, orbit) is out of v1.

import React, { useMemo } from "react";
import { ScrollView, View, Pressable, Image, Text, StyleSheet, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";

import { useApp } from "../../src/AppContext";
import { Icon } from "../../src/icons";
import { Screen, Txt, Reveal, tap, thud } from "../../src/ui";
import { gutterFor, fonts } from "../../src/theme";
import { useTheme } from "../../src/ThemeContext";
import { TopScrim } from "../../src/components/TopScrim";
import { TYPE_META, TYPE_ICON } from "../../src/lib/areas";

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
  const gap = 14;
  const cardW = (width - gutter * 2 - gap) / 2;

  const items: any[] = useMemo(() => (Array.isArray(vault?.items) ? [...vault.items].sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)) : []), [vault]);
  const nominee: string | undefined = vault?.releaseSettings?.mainNominee;
  const first = nominee ? nominee.split(" ")[0] : null;

  return (
    <Screen>
      <StatusBar style={statusBar} />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 170, paddingHorizontal: gutter }} showsVerticalScrollIndicator={false}>
        <View style={st.top}>
          <Txt variant="label" style={{ color: c.text3 }}>Lyfos</Txt>
          <View style={{ flexDirection: "row", gap: 4 }}>
            <Pressable accessibilityLabel="Lock" hitSlop={8} onPress={() => { tap(); lock("manual"); }} style={st.iconBtn}><Icon name="lock" size={20} color={c.text} /></Pressable>
            <Pressable accessibilityLabel="Settings" hitSlop={8} onPress={() => { tap(); router.push("/settings"); }} style={st.iconBtn}><Icon name="settings" size={20} color={c.text} /></Pressable>
          </View>
        </View>

        <Reveal style={{ marginTop: 18 }}>
          <Txt variant="title1" accessibilityRole="header">Your documents</Txt>
          <Txt variant="italic" style={{ marginTop: 8, color: c.text2 }}>
            {items.length === 0 ? "Keep what matters safe. We'll pass it on." : `${items.length} safe. Only you can open them.`}
          </Txt>
        </Reveal>

        {/* The one sentence that explains the whole product, and the way into the nominee. */}
        <Reveal delay={60} style={{ marginTop: 22 }}>
          <Pressable onPress={() => { tap(); router.push("/nominee"); }} accessibilityRole="button" accessibilityLabel={first ? `Nominee ${nominee}. Open.` : "Choose a nominee."}
            style={({ pressed }) => [st.nominee, { backgroundColor: c.surface, borderColor: c.hairline }, pressed && { opacity: 0.85 }]}>
            <View style={[st.avatar, { backgroundColor: first ? c.slip : c.bgDeep }]}>
              {first ? <Text style={[st.avatarT, { color: c.onSlip }]}>{first[0]}</Text> : <Icon name="person" size={18} color={c.text2} />}
            </View>
            <View style={{ flex: 1 }}>
              <Txt variant="body" style={{ color: c.text, fontWeight: "600" }}>{first ? `Goes to ${first}` : "Choose who receives these"}</Txt>
              <Txt variant="footnote" style={{ color: c.text2, marginTop: 2 }}>{first ? "If something happens to you." : "If something happens to you."}</Txt>
            </View>
            <Icon name="chevronRight" size={18} color={c.textFaint} />
          </Pressable>
        </Reveal>

        {items.length === 0 ? (
          <Reveal delay={120} style={{ alignItems: "center", marginTop: 56 }}>
            <View style={[st.emptyPaper, { backgroundColor: c.surface, borderColor: c.hairline }]}>
              <Icon name="documents" size={34} color={c.text3} />
            </View>
            <Txt variant="title2" style={{ marginTop: 24, textAlign: "center" }}>Nothing here yet.</Txt>
            <Txt variant="body" style={{ color: c.text2, marginTop: 8, textAlign: "center", maxWidth: 280 }}>Passport, insurance, property papers. Add the first one in a minute.</Txt>
          </Reveal>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap, marginTop: 28 }}>
            {items.map((it, i) => {
              const photo = it.attachments?.[0]?.uri as string | undefined;
              const meta = TYPE_META[it.type] ?? TYPE_META.important_document;
              return (
                <Reveal key={it.id} delay={100 + Math.min(i, 8) * 40}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${it.title}. ${meta.label}. Updated ${ago(it.updatedAt)}.`}
                    onPress={() => { tap(); router.push(`/record/${it.id}`); }}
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
                    <Text style={[st.cardSub, { color: c.text3 }]}>{meta.label} · {ago(it.updatedAt)}</Text>
                  </Pressable>
                </Reveal>
              );
            })}
          </View>
        )}
      </ScrollView>

      <TopScrim />

      {/* Fade so cards slide under the action, not through it */}
      <LinearGradient pointerEvents="none" colors={[c.scrimClear, c.scrimTop]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 150 }} />
      {/* The one big action */}
      <View pointerEvents="box-none" style={[st.fabWrap, { paddingBottom: Math.max(insets.bottom, 16) + 6 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Add document"
          onPress={() => { thud(); router.push("/add-document"); }}
          style={({ pressed }) => [st.fab, { backgroundColor: c.inkBtn }, pressed && { transform: [{ scale: 0.97 }], opacity: 0.92 }]}>
          <Icon name="plus" size={22} color={c.onInk} strokeWidth={2} />
          <Text style={[st.fabT, { color: c.onInk }]}>Add document</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  nominee: { flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 14, paddingHorizontal: 16, minHeight: 68 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  avatarT: { fontFamily: fonts.serifMedium, fontSize: 19 },
  paper: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: 16, overflow: "hidden", justifyContent: "flex-start" },
  line: { height: 5, borderRadius: 3 },
  sealDot: { position: "absolute", right: 10, bottom: 10, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontFamily: fonts.serifMedium, fontSize: 18, lineHeight: 22, letterSpacing: -0.2, marginTop: 10 },
  cardSub: { fontSize: 13, marginTop: 3 },
  emptyPaper: { width: 112, height: 132, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "center", transform: [{ rotate: "-3deg" }] },
  fabWrap: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center" },
  fab: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 60, paddingHorizontal: 30, borderRadius: 30, shadowColor: "#000", shadowOpacity: 0.22, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  fabT: { fontSize: 18, fontWeight: "600", letterSpacing: -0.2 }
});
