// Wealth — one number, the line behind it, and what it's made of.
// Drag across the chart to read any month; the number follows your finger.

import React, { useMemo, useState } from "react";
import { View, Text, ScrollView, StyleSheet, LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Svg, { Path, Circle, Defs, LinearGradient, Stop, Line } from "react-native-svg";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { router } from "expo-router";

import { useApp } from "../../src/AppContext";
import { buildMonthlySeries, monthKey, monthLabel, shortMonthLabel, snapshotForMonth, BALANCE_SHEET_CATEGORIES } from "../../src/lib/balanceSheet";
import { formatCurrency, formatCompact } from "../../src/lib/currency";
import { Icon } from "../../src/icons";
import { Screen, Press, PrimaryButton, SecondaryButton, Reveal, tap } from "../../src/ui";
import { colors, radii, shadow, type } from "../../src/theme";

const ASSET_TINTS = ["#1E7A4E", "#4E9A72", "#8DBFA2", "#C5DDCD", "#A9B8AE", "#7F8F85", "#DCE7DF"];

export default function WealthScreen() {
  const { vault } = useApp();
  const insets = useSafeAreaInsets();
  const bs = vault?.balanceSheet ?? { accounts: [], snapshots: [] };
  const accounts: any[] = bs.accounts ?? [];
  const current = monthKey();
  const series = useMemo(() => buildMonthlySeries(bs, 12).filter((p: any) => !p.empty), [bs]);
  const [scrub, setScrub] = useState<number | null>(null);

  if (!vault) return null;

  if (accounts.length === 0) {
    return (
      <Screen>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 20, paddingHorizontal: 20, paddingBottom: 140 }}>
          <Text style={s.title}>Wealth</Text>
          <Reveal style={s.emptyCard}>
            <View style={s.emptyIcon}><Icon name="wealth" size={26} color={colors.green} /></View>
            <Text style={s.emptyTitle}>Everything you own and owe, in one number.</Text>
            <Text style={s.emptyBody}>Add your accounts once. Spend five minutes a month updating them, and watch the line move. It stays encrypted with the rest of your vault.</Text>
            <PrimaryButton label="Set up balance sheet" icon="plus" onPress={() => router.push("/setup")} style={{ marginTop: 24, alignSelf: "stretch" }} />
          </Reveal>
        </ScrollView>
      </Screen>
    );
  }

  const latest = series[series.length - 1];
  const focus = scrub != null ? series[scrub] : latest;
  const prev = series.length > 1 ? series[series.length - 2] : null;
  const delta = prev ? latest.net - prev.net : 0;
  const hasThisMonth = Boolean(snapshotForMonth(bs.snapshots ?? [], current));

  const values = (snapshotForMonth(bs.snapshots ?? [], current) ?? [...(bs.snapshots ?? [])].sort((a: any, b: any) => b.month.localeCompare(a.month))[0])?.values ?? {};
  const groups = BALANCE_SHEET_CATEGORIES.map((c) => ({
    ...c,
    total: accounts.filter((a) => a.category === c.id).reduce((sum, a) => sum + (Number(values[a.id]) || 0), 0),
    count: accounts.filter((a) => a.category === c.id).length
  })).filter((g) => g.count > 0);
  const assets = groups.filter((g) => g.kind === "asset");
  const debts = groups.filter((g) => g.kind === "liability");
  const assetTotal = assets.reduce((x, g) => x + g.total, 0) || 1;

  return (
    <Screen>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 140 }} showsVerticalScrollIndicator={false} scrollEnabled={scrub == null}>
        <View style={s.head}>
          <Text style={s.title}>Wealth</Text>
          <Text style={s.month}>{monthLabel(current)}</Text>
        </View>

        <Reveal style={{ paddingHorizontal: 20, marginTop: 18 }}>
          <Text style={s.kicker}>{scrub != null ? `Net worth · ${monthLabel(focus.month)}` : "Net worth"}</Text>
          <Text style={s.numeral} adjustsFontSizeToFit numberOfLines={1}>{formatCurrency(focus.net)}</Text>
          <View style={s.deltaRow}>
            {scrub == null && prev ? (
              <>
                <Icon name={delta >= 0 ? "arrowUp" : "arrowDown"} size={14} color={delta >= 0 ? colors.green : colors.red} strokeWidth={2} />
                <Text style={[s.delta, { color: delta >= 0 ? colors.green : colors.red }]}>{formatCompact(Math.abs(delta))}</Text>
                <Text style={s.deltaMeta}>since {shortMonthLabel(prev.month)}</Text>
              </>
            ) : scrub != null ? (
              <Text style={s.deltaMeta}>Assets {formatCompact(focus.assets)} · Owed {formatCompact(focus.liabilities)}</Text>
            ) : <Text style={s.deltaMeta}>Your line appears after a second monthly update.</Text>}
          </View>
        </Reveal>

        <Reveal delay={80} style={{ marginTop: 22 }}>
          <Chart series={series} active={scrub} onScrub={setScrub} />
        </Reveal>

        <View style={{ paddingHorizontal: 20, marginTop: 22 }}>
          {hasThisMonth
            ? <SecondaryButton label={`Revise ${shortMonthLabel(current)} values`} icon="edit" onPress={() => router.push("/update?mode=revise")} />
            : <PrimaryButton label={`Update ${shortMonthLabel(current)} values`} icon="edit" onPress={() => router.push("/update")} />}
        </View>

        {assets.length > 0 ? (
          <Reveal delay={140} style={{ paddingHorizontal: 20 }}>
            <Text style={s.section}>What you own</Text>
            <View style={s.card}>
              <View style={s.bar}>
                {assets.map((g, i) => (
                  <View key={g.id} style={{ flex: Math.max(0.02, g.total / assetTotal), backgroundColor: ASSET_TINTS[i % ASSET_TINTS.length], marginRight: i < assets.length - 1 ? 2 : 0 }} />
                ))}
              </View>
              {assets.map((g, i) => (
                <View key={g.id} style={s.line}>
                  <View style={[s.swatch, { backgroundColor: ASSET_TINTS[i % ASSET_TINTS.length] }]} />
                  <Text style={s.lineLabel}>{g.label}</Text>
                  <Text style={s.linePct}>{Math.round((g.total / assetTotal) * 100)}%</Text>
                  <Text style={s.lineValue}>{formatCompact(g.total)}</Text>
                </View>
              ))}
            </View>
          </Reveal>
        ) : null}

        {debts.length > 0 ? (
          <Reveal delay={180} style={{ paddingHorizontal: 20 }}>
            <Text style={s.section}>What you owe</Text>
            <View style={s.card}>
              {debts.map((g) => (
                <View key={g.id} style={s.line}>
                  <View style={[s.swatch, { backgroundColor: colors.red, opacity: 0.7 }]} />
                  <Text style={s.lineLabel}>{g.label}</Text>
                  <Text style={[s.lineValue, { color: colors.redInk }]}>{formatCompact(g.total)}</Text>
                </View>
              ))}
            </View>
          </Reveal>
        ) : null}

        <Press onPress={() => router.push("/setup")} style={s.manage}>
          <Text style={s.manageText}>Manage accounts</Text>
          <Icon name="chevronRight" size={14} color={colors.text3} />
        </Press>
      </ScrollView>
    </Screen>
  );
}

function Chart({ series, active, onScrub }: { series: any[]; active: number | null; onScrub: (i: number | null) => void }) {
  const [w, setW] = useState(0);
  const H = 150, PX = 20, PT = 12, PB = 26;
  const n = series.length;
  const vals = series.map((p) => p.net);
  const min = Math.min(...vals), max = Math.max(...vals);
  const pad = (max - min) * 0.15 || Math.abs(max) * 0.05 || 1;
  const lo = min - pad, hi = max + pad;
  const x = (i: number) => (n <= 1 ? w / 2 : PX + (i * (w - PX * 2)) / (n - 1));
  const y = (v: number) => PT + (H - PT - PB) * (1 - (v - lo) / (hi - lo));
  const pts = series.map((p, i) => ({ x: x(i), y: y(p.net) }));

  // Smooth curve (Catmull-Rom → cubic Bézier).
  let d = "";
  pts.forEach((p, i) => {
    if (i === 0) { d = `M ${p.x} ${p.y}`; return; }
    const p0 = pts[i - 2] ?? pts[i - 1], p1 = pts[i - 1], p2 = p, p3 = pts[i + 1] ?? p;
    const c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  });
  const area = pts.length ? `${d} L ${pts[pts.length - 1].x} ${H - PB} L ${pts[0].x} ${H - PB} Z` : "";
  const idx = active ?? n - 1;
  const focus = pts[idx];

  const pick = (px: number) => {
    if (n < 2 || !w) return;
    const i = Math.round(((px - PX) / (w - PX * 2)) * (n - 1));
    const c = Math.max(0, Math.min(n - 1, i));
    if (c !== active) { tap(); onScrub(c); }
  };
  const gesture = Gesture.Pan()
    .activateAfterLongPress(0)
    .minDistance(0)
    .onBegin((e) => runOnJS(pick)(e.x))
    .onUpdate((e) => runOnJS(pick)(e.x))
    .onFinalize(() => runOnJS(onScrub)(null));

  return (
    <GestureDetector gesture={gesture}>
      <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={{ height: H }}>
        {w > 0 && n > 0 ? (
          <Svg width={w} height={H}>
            <Defs>
              <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={colors.green} stopOpacity="0.16" />
                <Stop offset="100%" stopColor={colors.green} stopOpacity="0" />
              </LinearGradient>
            </Defs>
            {n > 1 ? <Path d={area} fill="url(#fill)" /> : null}
            {n > 1 ? <Path d={d} stroke={colors.green} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
            {active != null && focus ? <Line x1={focus.x} y1={PT} x2={focus.x} y2={H - PB} stroke={colors.hairline} strokeWidth={1} /> : null}
            {focus ? <Circle cx={focus.x} cy={focus.y} r={9} fill={colors.green} opacity={0.14} /> : null}
            {focus ? <Circle cx={focus.x} cy={focus.y} r={4.5} fill={colors.surface} stroke={colors.green} strokeWidth={2.2} /> : null}
          </Svg>
        ) : null}
        {w > 0 && n > 1 ? (
          <View style={[StyleSheet.absoluteFill, { top: H - 18 }]} pointerEvents="none">
            {series.map((p, i) => (i === 0 || i === n - 1 || i === idx) ? (
              <Text key={p.month} style={[s.axis, { left: x(i) - 20, color: i === idx ? colors.text : colors.text4 }]}>{shortMonthLabel(p.month)}</Text>
            ) : null)}
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 12 },
  title: { ...type.largeTitle, color: colors.text },
  month: { fontSize: 14, color: colors.text3, letterSpacing: -0.1 },
  kicker: { fontSize: 13, fontWeight: "600", color: colors.text3, letterSpacing: -0.05 },
  numeral: { ...type.numeral, color: colors.text, marginTop: 4, fontVariant: ["lining-nums", "tabular-nums"] },
  deltaRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 6, minHeight: 20 },
  delta: { fontSize: 15, fontWeight: "600", letterSpacing: -0.2 },
  deltaMeta: { fontSize: 14, color: colors.text3, letterSpacing: -0.1 },
  axis: { position: "absolute", width: 40, textAlign: "center", fontSize: 11, fontWeight: "500" },
  section: { fontSize: 13, fontWeight: "600", color: colors.text3, letterSpacing: 0.5, textTransform: "uppercase", marginBottom: 10, marginLeft: 4, marginTop: 30 },
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, padding: 16, paddingBottom: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, ...shadow.card },
  bar: { flexDirection: "row", height: 10, borderRadius: 5, overflow: "hidden", marginBottom: 8 },
  line: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  swatch: { width: 8, height: 8, borderRadius: 4, marginRight: 12 },
  lineLabel: { flex: 1, fontSize: 16, color: colors.text, letterSpacing: -0.3 },
  linePct: { width: 48, textAlign: "right", fontSize: 14, color: colors.text3, fontVariant: ["tabular-nums"] },
  lineValue: { width: 92, textAlign: "right", fontSize: 16, fontWeight: "500", color: colors.text, letterSpacing: -0.3, fontVariant: ["tabular-nums"] },
  manage: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, marginTop: 22, height: 44 },
  manageText: { fontSize: 15, fontWeight: "500", color: colors.text2, letterSpacing: -0.2 },
  emptyCard: { marginTop: 28, backgroundColor: colors.surface, borderRadius: radii.xl, padding: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, ...shadow.card },
  emptyIcon: { width: 52, height: 52, borderRadius: 16, backgroundColor: colors.greenSoft, alignItems: "center", justifyContent: "center" },
  emptyTitle: { ...type.title2, color: colors.text, marginTop: 20 },
  emptyBody: { fontSize: 15, lineHeight: 22, color: colors.text2, marginTop: 10, letterSpacing: -0.15 }
});
