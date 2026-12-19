// Vault — every record, searchable, filterable by life area.

import React, { useMemo, useState } from "react";
import { View, Text, TextInput, ScrollView, StyleSheet, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";

import { useApp } from "../../src/AppContext";
import { AREAS, areaForType, relativeTime, TYPE_META } from "../../src/lib/areas";
import { Icon } from "../../src/icons";
import { Screen, IconButton, tap, Reveal } from "../../src/ui";
import { RecordRow } from "../../src/components/RecordRow";
import { colors, fonts, type, radii } from "../../src/theme";

export default function VaultTab() {
  const { vault, entitlements } = useApp();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<string>("all");
  const items: any[] = vault?.items ?? [];

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const match = (i: any) => !needle || [i.title, i.username, i.notes, TYPE_META[i.type]?.label].some((f) => String(f ?? "").toLowerCase().includes(needle));
    return AREAS
      .filter((a) => filter === "all" || a.id === filter)
      .map((a) => ({ area: a, records: items.filter((i) => a.types.includes(i.type) && match(i)).sort((x, y) => String(y.updatedAt).localeCompare(String(x.updatedAt))) }))
      .filter((g) => g.records.length > 0);
  }, [items, q, filter]);

  const limit = Number.isFinite(entitlements.vaultItemLimit) ? entitlements.vaultItemLimit : null;

  return (
    <Screen>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 140 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} stickyHeaderIndices={[1]}>
        <View style={s.head}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Vault</Text>
            <Text style={s.meta}>
              {items.length} {items.length === 1 ? "record" : "records"}{limit ? ` · ${Math.max(0, limit - items.length)} left on Free` : ""}
            </Text>
          </View>
          <IconButton name="plus" tone="ink" label="Add record" onPress={() => router.push("/record/edit")} size={44} />
        </View>

        <View style={{ backgroundColor: colors.bg, paddingBottom: 10 }}>
          <View style={s.search}>
            <Icon name="search" size={18} color={colors.text3} />
            <TextInput maxFontSizeMultiplier={1.3} value={q} onChangeText={setQ} placeholder="Search records" placeholderTextColor={colors.text3}
              selectionColor={colors.green} style={s.searchInput} autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 20, paddingTop: 12 }}>
            {[{ id: "all", label: "All" }, ...AREAS].map((a) => {
              const on = filter === a.id;
              return (
                <Pressable key={a.id} hitSlop={{ top: 5, bottom: 5, left: 2, right: 2 }} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { tap(); setFilter(a.id); }} style={[s.chip, on && s.chipOn]}>
                  <Text style={[s.chipText, on && { color: "#fff" }]}>{a.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {items.length === 0 ? (
          <Reveal style={s.empty}>
            <View style={s.emptyIcon}><Icon name="vault" size={30} color={colors.text2} /></View>
            <Text style={s.emptyTitle}>Your vault is empty.</Text>
            <Text style={s.emptyBody}>Start with what your family would look for first — the main bank account, or where the important papers are.</Text>
            <Pressable onPress={() => { tap(); router.push("/record/edit"); }} style={s.emptyBtn}>
              <Icon name="plus" size={18} color="#fff" />
              <Text style={s.emptyBtnText}>Add first record</Text>
            </Pressable>
          </Reveal>
        ) : groups.length === 0 ? (
          <Text style={[s.meta, { textAlign: "center", marginTop: 48 }]}>Nothing matches “{q}”.</Text>
        ) : groups.map((g, gi) => (
          <Reveal key={g.area.id} delay={gi * 40} style={{ paddingHorizontal: 20, marginTop: 18 }}>
            <Pressable onPress={() => { tap(); router.push(`/area/${g.area.id}`); }} style={s.groupHead} hitSlop={6}>
              <Text style={s.groupTitle}>{g.area.label}</Text>
              <Text style={s.groupCount}>{g.records.length}</Text>
              <View style={{ flex: 1 }} />
              <Icon name="chevronRight" size={15} color={colors.text4} />
            </Pressable>
            <View style={s.list}>
              {g.records.map((r, i) => (
                <RecordRow key={r.id} record={r} last={i === g.records.length - 1}
                  subtitle={`${TYPE_META[r.type]?.label ?? "Record"} · ${relativeTime(r.updatedAt)}`} />
              ))}
            </View>
          </Reveal>
        ))}
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingTop: 12, paddingBottom: 18 },
  title: { ...type.largeTitle, color: colors.text },
  meta: { fontSize: 14, color: colors.text3, marginTop: 2, letterSpacing: -0.1 },
  search: { flexDirection: "row", alignItems: "center", marginHorizontal: 20, minHeight: 46, borderRadius: radii.md, backgroundColor: colors.bgDeep, paddingHorizontal: 14, gap: 8 },
  searchInput: { flex: 1, fontSize: 16, color: colors.text, letterSpacing: -0.2 },
  chip: { minHeight: 34, paddingVertical: 6, paddingHorizontal: 14, borderRadius: 17, justifyContent: "center", backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline },
  chipOn: { backgroundColor: colors.inkBtn, borderColor: colors.inkBtn },
  chipText: { fontSize: 14, fontWeight: "500", color: colors.text, letterSpacing: -0.15 },
  groupHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10, paddingHorizontal: 4 },
  groupTitle: { fontSize: 15, fontWeight: "600", color: colors.text, letterSpacing: -0.25 },
  groupCount: { fontSize: 13, color: colors.text3 },
  list: { backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, overflow: "hidden" },
  empty: { alignItems: "center", paddingHorizontal: 36, marginTop: 60 },
  emptyIcon: { width: 72, height: 72, borderRadius: 24, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline },
  emptyTitle: { ...type.title2, color: colors.text, marginTop: 24 },
  emptyBody: { fontSize: 15, lineHeight: 22, color: colors.text2, textAlign: "center", marginTop: 10 },
  emptyBtn: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.inkBtn, height: 50, paddingHorizontal: 22, borderRadius: 25, marginTop: 28 },
  emptyBtnText: { color: "#fff", fontSize: 16, fontWeight: "600", letterSpacing: -0.3 }
});
