// Vault — the archive. A serif index of every record, filtered by the six
// life areas, with no boxes: type, space and hairlines on warm paper.

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import Animated, {
  FadeIn, FadeOut, LinearTransition, interpolate, interpolateColor, Extrapolation,
  useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";

import { useApp } from "../../src/AppContext";
import { useSession } from "../../src/SessionContext";
import { AREAS, TYPE_META } from "../../src/lib/areas";
import { Icon } from "../../src/icons";
import { Screen, IconButton, PrimaryButton, SecondaryButton, LinkText, Txt, tap } from "../../src/ui";
import { RecordRow } from "../../src/components/RecordRow";
import { TopScrim } from "../../src/components/TopScrim";
import { AreaStrip } from "../../src/components/vault/AreaStrip";
import { SectionHead } from "../../src/components/vault/SectionHead";
import { SixArc } from "../../src/components/vault/AreaMark";
import { Banner } from "../../src/components/vault/Banner";
import { FolioSkeleton } from "../../src/components/vault/Skeleton";
import { useVaultStatus } from "../../src/components/vault/useVaultStatus";
import { vaultSubtitle } from "../../src/components/vault/folio";
import { fonts, gutterFor, layout, motion } from "../../src/theme";
import { useTheme, useStyles, useMotion, Theme } from "../../src/ThemeContext";

const STARTERS = [
  { label: "Main bank account", type: "bank_account" },
  { label: "Passport", type: "identity_document" },
  { label: "Home insurance", type: "insurance_policy" }
];

export default function VaultTab() {
  const { vault } = useApp();
  const { entitlements } = useSession();
  const { c, statusBar } = useTheme();
  const s = useStyles(styles);
  const { reduce } = useMotion();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const gutter = gutterFor(width);
  const status = useVaultStatus();

  const [q, setQ] = useState("");
  const [area, setArea] = useState<string | null>(null);
  const [focus, setFocus] = useState(false);

  const items: any[] = vault?.items ?? [];
  const limit = Number.isFinite(entitlements.vaultItemLimit) ? (entitlements.vaultItemLimit as number) : null;
  const atLimit = limit !== null && items.length >= limit;

  // Scroll-driven title: the large one lifts and fades, the compact one arrives.
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => { y.value = e.contentOffset.y; });
  const largeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [0, 56], [1, 0], Extrapolation.CLAMP),
    transform: [{ translateY: reduce ? 0 : interpolate(y.value, [0, 56], [0, -12], Extrapolation.CLAMP) }]
  }));
  const barStyle = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [40, 72], [0, 1], Extrapolation.CLAMP) }));

  // Find line: the hairline becomes a 2 px ink rule on focus, in 120 ms.
  const f = useSharedValue(0);
  useEffect(() => { f.value = withTiming(focus ? 1 : 0, { duration: 120 }); }, [focus]);
  const ruleStyle = useAnimatedStyle(() => ({
    height: interpolate(f.value, [0, 1], [StyleSheet.hairlineWidth, 2]),
    backgroundColor: interpolateColor(f.value, [0, 1], [c.hairline, c.text])
  }));

  const needle = q.trim().toLowerCase();
  const matches = useMemo(() => {
    const hit = (i: any) => !needle || [i.title, i.username, i.notes, TYPE_META[i.type]?.label].some((v) => String(v ?? "").toLowerCase().includes(needle));
    return items.filter(hit);
  }, [items, needle]);

  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    AREAS.forEach((a) => { out[a.id] = matches.filter((i) => a.types.includes(i.type)).length; });
    return out;
  }, [matches]);

  const groups = useMemo(() => AREAS
    .filter((a) => !area || a.id === area)
    .map((a) => ({
      area: a,
      records: matches.filter((i) => a.types.includes(i.type)).sort((p, r) => String(r.updatedAt).localeCompare(String(p.updatedAt)))
    }))
    .filter((g) => g.records.length > 0), [matches, area]);

  // A record was just added: pulse its area's mark once.
  const prevIds = useRef<Set<string> | null>(null);
  const [pulse, setPulse] = useState<{ id: string; n: number } | null>(null);
  useEffect(() => {
    const ids = new Set<string>(items.map((i) => i.id));
    if (prevIds.current) {
      const added = items.find((i) => !prevIds.current!.has(i.id));
      const a = added ? AREAS.find((x) => x.types.includes(added.type)) : null;
      if (a) setPulse((p) => ({ id: a.id, n: (p?.n ?? 0) + 1 }));
    }
    prevIds.current = ids;
  }, [items]);

  function addRecord(type?: string) {
    tap();
    if (atLimit) {
      Alert.alert("Your free vault is full", `You've used all ${limit} free records. Unlock Lyfos Vault to keep adding.`, [
        { text: "Not now", style: "cancel" }, { text: "See plans", onPress: () => router.push("/settings") }
      ]);
      return;
    }
    router.push(type ? `/record/edit?type=${type}` : "/record/edit");
  }

  const loading = !vault;
  const empty = !loading && items.length === 0;
  const areaObj = area ? AREAS.find((a) => a.id === area) : null;
  const noMatch = !loading && !empty && groups.length === 0;
  const enter = (i: number) => (reduce ? FadeIn.duration(motion.duration.fast) : FadeIn.duration(motion.duration.base).delay(Math.min(i, 5) * 40));
  const layoutAnim = reduce ? undefined : LinearTransition.springify().damping(motion.spring.layout.damping).stiffness(motion.spring.layout.stiffness);

  return (
    <Screen>
      <StatusBar style={statusBar} />
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 140 }}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
        <Animated.View style={[{ paddingHorizontal: gutter, minHeight: 43 }, largeStyle]}>
          <Txt variant="largeTitle" accessibilityRole="header">Vault</Txt>
        </Animated.View>
        <Txt variant="italic" accessibilityLiveRegion="polite" style={{ color: c.text3, paddingLeft: gutter, paddingRight: gutter + 52, marginTop: 2 }}>
          {loading ? "Opening your records." : vaultSubtitle(items.length, limit)}
        </Txt>

        {loading ? <FolioSkeleton gutter={gutter} /> : empty ? (
          <EmptyState gutter={gutter} top={Math.max(24, height * 0.22 - (insets.top + 90))} onAdd={() => addRecord()} onStarter={(t) => addRecord(t)} />
        ) : (
          <>
            <View style={{ marginTop: 20, paddingHorizontal: gutter }}>
              <View style={s.find}>
                <Icon name="search" size={18} color={c.text3} />
                <TextInput value={q} onChangeText={setQ} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
                  placeholder="Find a record" placeholderTextColor={c.placeholder} selectionColor={c.green}
                  keyboardAppearance={statusBar === "light" ? "dark" : "light"} maxFontSizeMultiplier={1.35}
                  accessibilityLabel="Find a record" style={s.findInput} autoCorrect={false} returnKeyType="search" />
                {q.length > 0 ? (
                  <Pressable onPress={() => { tap(); setQ(""); }} accessibilityRole="button" accessibilityLabel="Clear search" style={s.clear}>
                    <Icon name="close" size={16} color={c.text3} />
                  </Pressable>
                ) : null}
              </View>
              <Animated.View style={ruleStyle} />
            </View>

            {status.offline || status.syncError ? (
              <View style={{ marginTop: 12, paddingHorizontal: gutter }}>
                <Banner kind={status.syncError ? "error" : "offline"} onRetry={status.retry} />
              </View>
            ) : null}

            <View style={{ marginTop: 12, paddingHorizontal: gutter }}>
              <AreaStrip counts={counts} selected={area} onSelect={setArea} pulse={pulse} />
            </View>

            {groups.map((g, gi) => (
              <Animated.View key={g.area.id} entering={enter(gi)} exiting={FadeOut.duration(motion.duration.fast)} layout={layoutAnim}
                style={{ marginTop: gi === 0 ? 20 : layout.sectionGap }}>
                <View style={{ paddingHorizontal: gutter }}>
                  <SectionHead areaId={g.area.id} label={g.area.label} count={g.records.length} />
                </View>
                <View style={{ marginTop: 4 }}>
                  {g.records.map((r, i) => (
                    <Animated.View key={r.id} entering={FadeIn.duration(reduce ? motion.duration.fast : motion.duration.base)} layout={layoutAnim}>
                      <RecordRow record={r} last={i === g.records.length - 1} />
                    </Animated.View>
                  ))}
                </View>
              </Animated.View>
            ))}

            {noMatch ? (
              <Animated.View entering={FadeIn.duration(motion.duration.base)} style={s.centre}>
                {needle ? (
                  <>
                    <Txt variant="title3" style={{ textAlign: "center" }}>Nothing matches “{q.trim()}”.</Txt>
                    <View style={s.linkPad}><LinkText onPress={() => setQ("")}>Clear search</LinkText></View>
                  </>
                ) : (
                  <>
                    <Txt variant="title3" style={{ textAlign: "center" }}>No {areaObj?.label.toLowerCase()} records yet.</Txt>
                    <View style={{ alignSelf: "stretch", marginTop: 20 }}>
                      <SecondaryButton label={`Add a ${areaObj?.label.toLowerCase()} record`} onPress={() => addRecord(areaObj?.types[0])} />
                    </View>
                  </>
                )}
              </Animated.View>
            ) : null}
          </>
        )}
      </Animated.ScrollView>

      {/* The compact title takes over once the large one has gone. */}
      <Animated.View pointerEvents="none" style={[s.bar, { height: insets.top + 52, paddingTop: insets.top }, barStyle]}>
        <Txt variant="title3" style={s.barTitle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">Vault</Txt>
      </Animated.View>
      <TopScrim />
      {!empty && !loading ? (
        <View style={[s.plus, { top: insets.top + 8, right: gutter - 4 }]}>
          <IconButton name="plus" tone="ink" size={44} label={atLimit ? "Add record. The free plan is full." : "Add record"} onPress={() => addRecord()} />
        </View>
      ) : null}
    </Screen>
  );
}

function EmptyState({ gutter, top, onAdd, onStarter }: { gutter: number; top: number; onAdd: () => void; onStarter: (type: string) => void }) {
  const { c } = useTheme();
  const s = useStyles(styles);
  return (
    <Animated.View entering={FadeIn.duration(motion.duration.slow)} style={{ alignItems: "center", paddingHorizontal: gutter, marginTop: top }}>
      <SixArc size={128} lit={-1} unlitColor={c.track} strokeWidth={9} />
      <Txt variant="title2" style={{ marginTop: 28, textAlign: "center" }}>Nothing here yet.</Txt>
      <Txt variant="italic" style={{ marginTop: 10, textAlign: "center", maxWidth: 300 }}>
        Start with what your family would look for first: the main bank account, or where the important papers are.
      </Txt>
      <View style={{ alignSelf: "stretch", marginTop: 28 }}>
        <PrimaryButton label="Add the first record" onPress={onAdd} />
      </View>
      <View style={s.orRule}>
        <Txt variant="caption" style={{ marginTop: 20, marginBottom: 4 }}>OR START WITH</Txt>
      </View>
      {STARTERS.map((st) => (
        <Pressable key={st.type} onPress={() => { tap(); onStarter(st.type); }} accessibilityRole="button" accessibilityLabel={`Start with ${st.label.toLowerCase()}`}
          style={({ pressed }) => [s.starter, pressed && { opacity: 0.5 }]}>
          <Txt variant="callout" style={{ color: c.text2, fontSize: 15 }}>{st.label}</Txt>
        </Pressable>
      ))}
    </Animated.View>
  );
}

const styles = ({ c }: Theme) => StyleSheet.create({
  find: { flexDirection: "row", alignItems: "center", minHeight: 52 },
  findInput: { flex: 1, minHeight: 44, marginLeft: 10, fontFamily: fonts.serifItalic, fontSize: 19, letterSpacing: -0.2, color: c.text, paddingVertical: 8 },
  clear: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: -12 },
  centre: { alignItems: "center", paddingHorizontal: 36, marginTop: 56 },
  linkPad: { marginTop: 12, minHeight: 44, justifyContent: "center" },
  bar: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: c.scrimTop, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.hairline, alignItems: "center", justifyContent: "center", zIndex: 11 },
  barTitle: { textAlign: "center" },
  plus: { position: "absolute", zIndex: 12 },
  orRule: { alignSelf: "stretch", marginTop: 36, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hairline, alignItems: "center" },
  starter: { minHeight: 44, alignSelf: "stretch", alignItems: "center", justifyContent: "center", marginTop: 4 }
});
