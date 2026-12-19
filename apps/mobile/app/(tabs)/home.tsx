// Home — "Is my family covered?" answered in one look, then one thing to do.
// The ring is the navigation: touch an arc and the centre names the area.
// Below it: the Next-step slip, what needs you, and the rest folded away.

import React, { useMemo } from "react";
import { ScrollView, View, StyleSheet, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";

import { useApp } from "../../src/AppContext";
import { deriveHealth, primaryAction, greeting } from "../../src/lib/areas";
import { buildMonthlySeries } from "../../src/lib/balanceSheet";
import { formatCurrency } from "../../src/lib/currency";
import { Icon } from "../../src/icons";
import { Screen, IconButton, Reveal, Txt, PrimaryButton } from "../../src/ui";
import { gutterFor } from "../../src/theme";
import { useTheme } from "../../src/ThemeContext";
import { TopScrim } from "../../src/components/TopScrim";
import { router } from "expo-router";
import { TouchSeal } from "../../src/components/home/TouchSeal";
import { NextStepSlip } from "../../src/components/home/NextStepSlip";
import { NeedsYouRow } from "../../src/components/home/NeedsYouRow";
import { ProtectedFold } from "../../src/components/home/ProtectedFold";
import { NetWorthLine } from "../../src/components/home/NetWorthLine";
import { buildNeeds, ringSentence } from "../../src/components/home/needs";

export default function HomeScreen() {
  const { vault, lock } = useApp();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c, statusBar } = useTheme();
  const gutter = gutterFor(width);
  const ring = Math.min(260, width - gutter * 2);

  const health = useMemo(() => deriveHealth(vault ?? {}), [vault]);
  const action = useMemo(() => primaryAction(vault, health), [vault, health]);
  const needs = useMemo(() => buildNeeds(vault, health, action.id === "area" ? action.areaId : undefined), [vault, health, action]);
  const net = useMemo(() => {
    const bs = vault?.balanceSheet;
    if (!bs?.accounts?.length) return null;
    const series = buildMonthlySeries(bs, 2).filter((p: any) => !p.empty);
    return series.length ? series[series.length - 1].net : null;
  }, [vault]);

  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  const unreadable = Boolean(vault) && vault.items != null && !Array.isArray(vault.items);
  const empty = health.itemCount === 0;
  const headline =
    empty ? "Let's begin your vault."
    : health.completion >= 85 ? "Your family is covered."
    : health.completion >= 50 ? "Your vault is taking shape."
    : "A few gaps to close.";

  const protectedAreas = health.areas
    .map((a, index) => ({ id: a.id, label: a.label, count: a.count, index, state: a.state }))
    .filter((a) => a.state === "protected");

  const topBar = (
    <View style={[st.topbar, { paddingHorizontal: gutter }]}>
      <Txt variant="label" style={{ color: c.text3 }}>{today}</Txt>
      <View style={{ flexDirection: "row", gap: 4 }}>
        <IconButton name="lock" label="Lock vault" onPress={() => lock("manual")} size={44} />
        <IconButton name="settings" label="Settings" onPress={() => router.push("/settings")} size={44} />
      </View>
    </View>
  );

  // Loading: the shape of the screen, nothing to read yet.
  if (!vault) {
    const bar = (w: number | string, h: number) => <View style={{ width: w as any, height: h, borderRadius: 8, backgroundColor: c.bgDeep }} />;
    return (
      <Screen>
        <StatusBar style={statusBar} />
        <View style={{ paddingTop: insets.top + 8 }} accessibilityLabel="Loading your vault" accessibilityLiveRegion="polite">
          {topBar}
          <View style={{ paddingHorizontal: gutter, marginTop: 14, gap: 10 }}>{bar(120, 18)}{bar("70%", 32)}</View>
          <View style={{ alignItems: "center", marginTop: 32 }}>
            <TouchSeal loading size={ring} areas={health.areas.map((a) => ({ id: a.id, label: a.label, state: a.state, count: a.count }))} percent={0} />
          </View>
        </View>
      </Screen>
    );
  }

  if (unreadable) {
    return (
      <Screen>
        <StatusBar style={statusBar} />
        <View style={{ paddingTop: insets.top + 8 }}>
          {topBar}
          <View style={{ paddingHorizontal: gutter, marginTop: 48 }} accessibilityLiveRegion="polite">
            <Txt variant="title2">We couldn't read your vault.</Txt>
            <Txt variant="body" style={{ color: c.text2, marginTop: 10 }}>Your records are still on this phone. Lock and unlock to try again.</Txt>
            <PrimaryButton label="Lock and retry" icon="lock" onPress={() => lock("manual")} style={{ marginTop: 28 }} />
          </View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <StatusBar style={statusBar} />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
        {topBar}

        <Reveal style={{ paddingHorizontal: gutter }}>
          <Txt variant="italic" style={{ color: c.text3, marginTop: 14 }}>{greeting()}.</Txt>
          <Txt variant="title1" style={{ marginTop: 4 }} accessibilityRole="header">{headline}</Txt>
        </Reveal>

        {/* The ring: six arcs, six 44 pt targets */}
        <Reveal delay={80} style={{ alignItems: "center", marginTop: 32 }}>
          <TouchSeal size={ring} empty={empty} percent={health.completion}
            areas={health.areas.map((a) => ({ id: a.id, label: a.label, state: a.state, count: a.count }))} />
          <Txt variant="italic" style={{ textAlign: "center", marginTop: 20, paddingHorizontal: gutter }}>{ringSentence(health)}</Txt>
        </Reveal>

        <Reveal delay={160} style={{ paddingHorizontal: gutter, marginTop: 32 }}>
          <NextStepSlip action={action} />
        </Reveal>

        {needs.length > 0 || protectedAreas.length > 0 ? (
          <Reveal delay={230} style={{ paddingHorizontal: gutter, marginTop: 40 }}>
            {needs.length > 0 ? (
              <>
                <View style={st.needsHead}>
                  <Txt variant="caption">Needs you</Txt>
                  <Txt variant="caption" accessibilityLabel={`${needs.length} areas`}>{needs.length}</Txt>
                </View>
                {needs.map((n) => <NeedsYouRow key={n.area.id} item={n} index={health.areas.findIndex((a) => a.id === n.area.id)} />)}
              </>
            ) : null}
            {!empty ? <ProtectedFold areas={protectedAreas} /> : null}
          </Reveal>
        ) : null}

        <Reveal delay={300} style={{ paddingHorizontal: gutter, marginTop: 24 }}>
          <NetWorthLine value={net == null ? null : formatCurrency(net)} />
        </Reveal>

        <View style={[st.footer, { paddingHorizontal: gutter }]}>
          <Icon name="lock" size={13} color={c.textFaint} style={{ marginTop: 2 }} />
          <Txt variant="footnote" style={{ color: c.text3, fontSize: 13, textAlign: "center", flexShrink: 1 }}>End-to-end encrypted. Only you hold the key.</Txt>
        </View>
      </ScrollView>
      <TopScrim />
    </Screen>
  );
}

const st = StyleSheet.create({
  topbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  needsHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 },
  footer: { flexDirection: "row", alignItems: "flex-start", justifyContent: "center", gap: 6, marginTop: 32 }
});
