// Home — "Is my family covered?" answered in one look.
// The Seal shows the six life areas; one next step; then the areas.

import React, { useMemo } from "react";
import { ScrollView, View, Text, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";

import { useApp } from "../../src/AppContext";
import { deriveHealth, primaryAction, greeting } from "../../src/lib/areas";
import { buildMonthlySeries } from "../../src/lib/balanceSheet";
import { formatCurrency } from "../../src/lib/currency";
import { HealthSeal } from "../../src/components/Seal";
import { Icon } from "../../src/icons";
import { Screen, Press, IconButton, Reveal, StateDot } from "../../src/ui";
import { colors, fonts, type, radii, shadow, stateTone } from "../../src/theme";

export default function HomeScreen() {
  const { vault, lock } = useApp();
  const insets = useSafeAreaInsets();
  const health = useMemo(() => deriveHealth(vault ?? {}), [vault]);
  const action = useMemo(() => primaryAction(vault, health), [vault, health]);
  const net = useMemo(() => {
    const bs = vault?.balanceSheet;
    if (!bs?.accounts?.length) return null;
    const series = buildMonthlySeries(bs, 2);
    return series[series.length - 1]?.net ?? null;
  }, [vault]);
  if (!vault) return null;

  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  const headline =
    health.itemCount === 0 ? "Let's begin your vault."
    : health.completion >= 85 ? "Your family is covered."
    : health.completion >= 50 ? "Your vault is taking shape."
    : "A few gaps to close.";

  function runAction() {
    if (action.id === "capture") router.push("/record/edit");
    else if (action.id === "area" && action.areaId) router.push(`/area/${action.areaId}`);
    else if (action.id === "nominee" || action.id === "release") router.push("/(tabs)/circle");
    else router.push("/(tabs)/vault");
  }

  return (
    <Screen>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
        {/* Top bar */}
        <View style={s.topbar}>
          <Text style={s.date}>{today}</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <IconButton name="lock" label="Lock vault" onPress={() => lock("manual")} size={38} />
            <IconButton name="person" label="Account and settings" onPress={() => router.push("/settings")} size={38} />
          </View>
        </View>

        <Reveal style={s.pad}>
          <Text style={s.greet}>{greeting()}.</Text>
          <Text style={s.headline}>{headline}</Text>
        </Reveal>

        {/* Seal */}
        <Reveal delay={80} style={{ alignItems: "center", marginTop: 28 }}>
          <Press onPress={() => router.push("/(tabs)/vault")} haptic scaleTo={0.985}>
            <HealthSeal states={health.areas.map((a) => a.state)} percent={health.completion} size={236} />
          </Press>
          {health.itemCount === 0 ? (
            <Text style={s.fresh}>Six areas to fill · start with any one</Text>
          ) : (
            <View style={s.legend}>
              <Legend state="protected" n={health.protectedCount} />
              <Legend state="review" n={health.reviewCount} />
              <Legend state="exposed" n={health.exposedCount} />
            </View>
          )}
        </Reveal>

        {/* Next step */}
        <Reveal delay={160} style={[s.pad, { marginTop: 32 }]}>
          <Press onPress={runAction} style={s.next}>
            <View style={{ flex: 1 }}>
              <Text style={s.nextKicker}>{action.id === "healthy" ? "ALL CLEAR" : "NEXT STEP"}</Text>
              <Text style={s.nextTitle}>{action.label}</Text>
              <Text style={s.nextDetail}>{action.detail}</Text>
            </View>
            <View style={s.nextGo}>
              <Icon name={action.id === "capture" ? "plus" : "chevronRight"} size={20} color={colors.night} />
            </View>
          </Press>
        </Reveal>

        {/* Areas */}
        <Reveal delay={230} style={[s.pad, { marginTop: 34 }]}>
          <View style={s.sectionHead}>
            <Text style={s.section}>Life areas</Text>
            <Text style={s.sectionMeta}>{health.itemCount} {health.itemCount === 1 ? "record" : "records"}</Text>
          </View>
          <View style={s.grid}>
            {health.areas.map((a) => (
              <Press key={a.id} onPress={() => router.push(`/area/${a.id}`)} style={s.tile}>
                <View style={s.tileTop}>
                  <View style={s.tileIcon}><Icon name={a.icon} size={19} color={colors.text} /></View>
                  {health.itemCount > 0 ? <StateDot state={a.state} /> : null}
                </View>
                <Text style={s.tileLabel}>{a.label}</Text>
                {a.count === 0 && health.itemCount > 0 ? (
                  // Never colour alone: an icon and the words carry the "empty" meaning.
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                    <Icon name="plus" size={13} color={stateTone[a.state].ink} />
                    <Text maxFontSizeMultiplier={1.3} style={[s.tileState, { color: stateTone[a.state].ink }]}>Nothing yet · add one</Text>
                  </View>
                ) : (
                  <Text maxFontSizeMultiplier={1.3} style={[s.tileState, { color: health.itemCount === 0 ? colors.text3 : stateTone[a.state].ink }]}>
                    {a.count === 0 ? "Not started" : `${a.count} · ${stateTone[a.state].label}`}
                  </Text>
                )}
              </Press>
            ))}
          </View>
        </Reveal>

        {/* Wealth glance */}
        <Reveal delay={300} style={[s.pad, { marginTop: 14 }]}>
          <Press onPress={() => router.push("/(tabs)/wealth")} style={s.glance}>
            <View style={[s.tileIcon, { backgroundColor: colors.bg }]}><Icon name="wealth" size={19} color={colors.text} /></View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={s.glanceLabel}>Net worth</Text>
              <Text style={s.glanceValue}>{net == null ? "Set up your balance sheet" : formatCurrency(net)}</Text>
            </View>
            <Icon name="chevronRight" size={18} color={colors.text4} />
          </Press>
        </Reveal>

        <View style={[s.pad, { marginTop: 28, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }]}>
          <Icon name="lock" size={13} color={colors.text4} />
          <Text style={{ fontSize: 12, color: colors.text3, letterSpacing: -0.05 }}>End-to-end encrypted · Only you hold the key</Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

function Legend({ state, n }: { state: "protected" | "review" | "exposed"; n: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <StateDot state={state} size={7} />
      <Text style={{ fontSize: 13, color: colors.text2, letterSpacing: -0.1 }}>
        <Text style={{ fontWeight: "600", color: colors.text }}>{n}</Text> {stateTone[state].label.toLowerCase()}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  fresh: { fontSize: 14, color: colors.text3, marginTop: 20, letterSpacing: -0.1 },
  pad: { paddingHorizontal: 20 },
  topbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, height: 48 },
  date: { fontSize: 13, fontWeight: "600", color: colors.text3, letterSpacing: -0.05 },
  greet: { ...type.italic, color: colors.text3, marginTop: 14 },
  headline: { ...type.title1, color: colors.text, marginTop: 2 },
  legend: { flexDirection: "row", gap: 18, marginTop: 20 },
  next: { flexDirection: "row", alignItems: "center", backgroundColor: colors.night, borderRadius: radii.xl, padding: 22, ...shadow.float, shadowOpacity: 0.18 },
  nextKicker: { fontSize: 11, fontWeight: "700", letterSpacing: 1.3, color: colors.nightText3 },
  nextTitle: { ...type.title2, color: colors.nightText, marginTop: 8 },
  nextDetail: { fontSize: 14, lineHeight: 20, color: colors.nightText2, marginTop: 6, letterSpacing: -0.1, paddingRight: 12 },
  nextGo: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.nightText, alignItems: "center", justifyContent: "center" },
  sectionHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginBottom: 14 },
  section: { ...type.title3, color: colors.text },
  sectionMeta: { fontSize: 13, color: colors.text3 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tile: { width: "48%", flexGrow: 1, backgroundColor: colors.surface, borderRadius: radii.lg, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, ...shadow.card },
  tileTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  tileIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  tileLabel: { fontSize: 16, fontWeight: "600", color: colors.text, marginTop: 18, letterSpacing: -0.3 },
  tileState: { fontSize: 13, marginTop: 3, letterSpacing: -0.05 },
  glance: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radii.lg, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, ...shadow.card },
  glanceLabel: { fontSize: 13, color: colors.text3 },
  glanceValue: { fontSize: 17, fontWeight: "600", color: colors.text, marginTop: 2, letterSpacing: -0.3, fontVariant: ["tabular-nums"] }
});
