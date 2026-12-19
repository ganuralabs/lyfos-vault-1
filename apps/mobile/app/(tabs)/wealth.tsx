// Wealth — one number, the line behind it, and what it's made of.
// Drag across the chart to read any month; the number follows your finger.
// Paper, not cards: the breakdown sits on the ground between hairlines.

import React, { useMemo, useState } from "react";
import { View, ScrollView, StyleSheet, LayoutChangeEvent, Pressable, useWindowDimensions, AccessibilityActionEvent } from "react-native";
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
import { Screen, PrimaryButton, SecondaryButton, Reveal, Txt, tap } from "../../src/ui";
import { gutterFor } from "../../src/theme";
import { useTheme, useStyles, Theme } from "../../src/ThemeContext";
import { TopScrim } from "../../src/components/TopScrim";

// The breakdown bar is the app's one green in steps. Each step is an opacity of
// `green`, so it follows the theme; the percentages beside it carry the meaning.
const STEPS = [1, 0.78, 0.58, 0.42, 0.3, 0.22, 0.15];
function withAlpha(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export default function WealthScreen() {
  const { vault } = useApp();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c, statusBar } = useTheme();
  const s = useStyles(styles);
  const gutter = gutterFor(width);
  const bs = vault?.balanceSheet ?? { accounts: [], snapshots: [] };
  const accounts: any[] = bs.accounts ?? [];
  const current = monthKey();
  const series = useMemo(() => buildMonthlySeries(bs, 12).filter((p: any) => !p.empty), [bs]);
  const [scrub, setScrub] = useState<number | null>(null);

  if (!vault) return null;

  // Empty: nothing set up yet.
  if (accounts.length === 0) {
    return (
      <Screen>
        <StatusBar style={statusBar} />
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: gutter, paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
          <Txt variant="largeTitle" style={{ marginTop: 12 }} accessibilityRole="header">Wealth</Txt>
          <Reveal style={{ marginTop: 40 }}>
            <Svg width="100%" height={72} viewBox="0 0 300 72" preserveAspectRatio="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Path d="M0 60 C 40 58, 60 50, 100 46 S 160 40, 190 30 S 250 14, 300 8" stroke={c.textFaint} strokeWidth={1.6} strokeDasharray="2 6" strokeLinecap="round" fill="none" />
            </Svg>
            <Txt variant="title2" style={{ marginTop: 24 }}>Everything you own and owe, in one number.</Txt>
            <Txt variant="body" style={{ color: c.text2, marginTop: 12 }}>Add your accounts once. Spend five minutes a month updating them, and watch the line move. It stays encrypted with the rest of your vault.</Txt>
            <PrimaryButton label="Set up your balance sheet" icon="plus" onPress={() => router.push("/setup")} style={{ marginTop: 28, alignSelf: "stretch" }} />
          </Reveal>
        </ScrollView>
        <TopScrim />
      </Screen>
    );
  }

  // Accounts exist but no month has values yet.
  if (series.length === 0) {
    return (
      <Screen>
        <StatusBar style={statusBar} />
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: gutter, paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
          <Txt variant="largeTitle" style={{ marginTop: 12 }} accessibilityRole="header">Wealth</Txt>
          <Reveal style={{ marginTop: 40 }}>
            <Txt variant="title2">Your accounts are ready.</Txt>
            <Txt variant="body" style={{ color: c.text2, marginTop: 12 }}>Enter what each one holds for {monthLabel(current)} and your net worth appears here.</Txt>
            <PrimaryButton label={`Add ${shortMonthLabel(current)} values`} icon="edit" onPress={() => router.push("/update")} style={{ marginTop: 28, alignSelf: "stretch" }} />
            <ManageLink />
          </Reveal>
        </ScrollView>
        <TopScrim />
      </Screen>
    );
  }

  const latest = series[series.length - 1];
  const focus = scrub != null ? series[scrub] : latest;
  const prev = series.length > 1 ? series[series.length - 2] : null;
  const delta = prev ? latest.net - prev.net : 0;
  const hasThisMonth = Boolean(snapshotForMonth(bs.snapshots ?? [], current));

  const values = (snapshotForMonth(bs.snapshots ?? [], current) ?? [...(bs.snapshots ?? [])].sort((a: any, b: any) => b.month.localeCompare(a.month))[0])?.values ?? {};
  const groups = BALANCE_SHEET_CATEGORIES.map((cat) => ({
    ...cat,
    total: accounts.filter((a) => a.category === cat.id).reduce((sum, a) => sum + (Number(values[a.id]) || 0), 0),
    count: accounts.filter((a) => a.category === cat.id).length
  })).filter((g) => g.count > 0);
  const assets = groups.filter((g) => g.kind === "asset");
  const debts = groups.filter((g) => g.kind === "liability");
  const assetTotal = assets.reduce((x, g) => x + g.total, 0) || 1;

  return (
    <Screen>
      <StatusBar style={statusBar} />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 140 }} showsVerticalScrollIndicator={false} scrollEnabled={scrub == null}>
        <View style={[s.head, { paddingHorizontal: gutter }]}>
          <Txt variant="largeTitle" accessibilityRole="header">Wealth</Txt>
          <Txt variant="footnote" style={{ color: c.text3, fontSize: 14 }}>{monthLabel(current)}</Txt>
        </View>

        <Reveal style={{ paddingHorizontal: gutter, marginTop: 18 }}>
          <Txt variant="label" style={{ color: c.text3 }}>{scrub != null ? `Net worth · ${monthLabel(focus.month)}` : "Net worth"}</Txt>
          <Txt variant="numeral" style={{ marginTop: 4, fontVariant: ["lining-nums", "tabular-nums"] }} adjustsFontSizeToFit numberOfLines={1}>{formatCurrency(focus.net)}</Txt>
          <View style={s.deltaRow}>
            {scrub == null && prev ? (
              <>
                <Icon name={delta >= 0 ? "arrowUp" : "arrowDown"} size={14} color={delta >= 0 ? c.greenInk : c.redInk} strokeWidth={2} />
                <Txt variant="callout" style={{ fontSize: 15, fontWeight: "600", color: delta >= 0 ? c.greenInk : c.redInk }}>{formatCompact(Math.abs(delta))}</Txt>
                <Txt variant="footnote" style={{ color: c.text3, fontSize: 14 }}>since {shortMonthLabel(prev.month)}</Txt>
              </>
            ) : scrub != null ? (
              <Txt variant="footnote" style={{ color: c.text3, fontSize: 14 }}>Assets {formatCompact(focus.assets)} · Owed {formatCompact(focus.liabilities)}</Txt>
            ) : <Txt variant="footnote" style={{ color: c.text3, fontSize: 14 }}>Your line appears after a second monthly update.</Txt>}
          </View>
        </Reveal>

        <Reveal delay={80} style={{ marginTop: 22 }}>
          <Chart series={series} active={scrub} onScrub={setScrub} />
        </Reveal>

        <View style={{ paddingHorizontal: gutter, marginTop: 22 }}>
          {hasThisMonth
            ? <SecondaryButton label={`Revise ${shortMonthLabel(current)} values`} icon="edit" onPress={() => router.push("/update?mode=revise")} />
            : <PrimaryButton label={`Update ${shortMonthLabel(current)} values`} icon="edit" onPress={() => router.push("/update")} />}
        </View>

        {assets.length > 0 ? (
          <Reveal delay={140} style={{ paddingHorizontal: gutter }}>
            <Txt variant="caption" style={s.section} accessibilityRole="header">What you own</Txt>
            <View style={s.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {assets.map((g, i) => (
                <View key={g.id} style={{ flex: Math.max(0.02, g.total / assetTotal), backgroundColor: withAlpha(c.green, STEPS[i % STEPS.length]), marginRight: i < assets.length - 1 ? 2 : 0 }} />
              ))}
            </View>
            {assets.map((g, i) => (
              <View key={g.id} style={s.line} accessible accessibilityLabel={`${g.label}, ${Math.round((g.total / assetTotal) * 100)} percent, ${formatCompact(g.total)}`}>
                <View style={[s.swatch, { backgroundColor: withAlpha(c.green, STEPS[i % STEPS.length]) }]} />
                <Txt variant="callout" style={s.lineLabel}>{g.label}</Txt>
                <Txt variant="footnote" style={s.linePct}>{Math.round((g.total / assetTotal) * 100)}%</Txt>
                <Txt variant="callout" style={s.lineValue}>{formatCompact(g.total)}</Txt>
              </View>
            ))}
          </Reveal>
        ) : null}

        {debts.length > 0 ? (
          <Reveal delay={180} style={{ paddingHorizontal: gutter }}>
            <Txt variant="caption" style={s.section} accessibilityRole="header">What you owe</Txt>
            {debts.map((g) => (
              <View key={g.id} style={s.line} accessible accessibilityLabel={`${g.label}, owed ${formatCompact(g.total)}`}>
                <View style={[s.swatch, { backgroundColor: c.red }]} />
                <Txt variant="callout" style={s.lineLabel}>{g.label}</Txt>
                <Txt variant="callout" style={[s.lineValue, { color: c.redInk }]}>{formatCompact(g.total)}</Txt>
              </View>
            ))}
          </Reveal>
        ) : null}

        <ManageLink />
      </ScrollView>
      <TopScrim />
    </Screen>
  );
}

function ManageLink() {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Manage accounts" onPress={() => { tap(); router.push("/setup"); }}
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, marginTop: 22, minHeight: 44 }, pressed && { opacity: 0.5 }]}>
      <Txt variant="callout" style={{ fontSize: 15, fontWeight: "500", color: c.text2 }}>Manage accounts</Txt>
      <Icon name="chevronRight" size={14} color={c.text3} />
    </Pressable>
  );
}

function Chart({ series, active, onScrub }: { series: any[]; active: number | null; onScrub: (i: number | null) => void }) {
  const { c } = useTheme();
  const s = useStyles(styles);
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

  // Smooth curve (Catmull-Rom to cubic Bezier).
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
    const k = Math.max(0, Math.min(n - 1, i));
    if (k !== active) { tap(); onScrub(k); }
  };
  const gesture = Gesture.Pan()
    .activateAfterLongPress(0)
    .minDistance(0)
    .onBegin((e) => runOnJS(pick)(e.x))
    .onUpdate((e) => runOnJS(pick)(e.x))
    .onFinalize(() => runOnJS(onScrub)(null));

  // VoiceOver: the chart is an adjustable value that steps month by month.
  const speak = (p: any) => `${monthLabel(p.month)}, net worth ${formatCurrency(p.net)}`;
  const step = (e: AccessibilityActionEvent) => {
    const dir = e.nativeEvent.actionName === "increment" ? 1 : -1;
    const k = Math.max(0, Math.min(n - 1, (active ?? n - 1) + dir));
    onScrub(k);
  };

  return (
    <GestureDetector gesture={gesture}>
      <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={{ height: H }}
        accessible accessibilityRole="adjustable" accessibilityLabel="Net worth by month" accessibilityValue={{ text: speak(series[idx]) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]} onAccessibilityAction={step}>
        {w > 0 && n > 0 ? (
          <Svg width={w} height={H}>
            <Defs>
              <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={c.text} stopOpacity="0.10" />
                <Stop offset="100%" stopColor={c.text} stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Line x1={PX} y1={H - PB} x2={w - PX} y2={H - PB} stroke={c.hairline} strokeWidth={1} />
            {n > 1 ? <Path d={area} fill="url(#fill)" /> : null}
            {n > 1 ? <Path d={d} stroke={c.text} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
            {active != null && focus ? <Line x1={focus.x} y1={PT} x2={focus.x} y2={H - PB} stroke={c.hairline} strokeWidth={1} /> : null}
            {focus ? <Circle cx={focus.x} cy={focus.y} r={9} fill={c.green} opacity={0.18} /> : null}
            {focus ? <Circle cx={focus.x} cy={focus.y} r={4.5} fill={c.bg} stroke={c.green} strokeWidth={2.4} /> : null}
          </Svg>
        ) : null}
        {w > 0 && n > 1 ? (
          <View style={[StyleSheet.absoluteFill, { top: H - 20 }]} pointerEvents="none">
            {series.map((p, i) => (i === 0 || i === n - 1 || i === idx) ? (
              <Txt key={p.month} variant="caption" maxFontSizeMultiplier={1.2} style={[s.axis, { left: x(i) - 24, color: i === idx ? c.text : c.text3 }]}>{shortMonthLabel(p.month)}</Txt>
            ) : null)}
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );
}

const styles = ({ c }: Theme) => StyleSheet.create({
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingTop: 12 },
  deltaRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 5, marginTop: 6, minHeight: 20 },
  axis: { position: "absolute", width: 48, textAlign: "center", fontSize: 11, lineHeight: 14, letterSpacing: 0.2, textTransform: "none", fontWeight: "500" },
  section: { marginTop: 40, marginBottom: 14 },
  bar: { flexDirection: "row", height: 10, borderRadius: 5, overflow: "hidden", marginBottom: 6 },
  line: { flexDirection: "row", alignItems: "center", minHeight: 52, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.hairline },
  swatch: { width: 8, height: 8, borderRadius: 4, marginRight: 12 },
  lineLabel: { flex: 1 },
  linePct: { minWidth: 44, textAlign: "right", color: c.text3, fontSize: 14, fontVariant: ["tabular-nums"] },
  lineValue: { minWidth: 84, textAlign: "right", fontWeight: "500", fontVariant: ["tabular-nums"] }
});
