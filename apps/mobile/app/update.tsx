// Monthly update: bulk mode by default on mobile (one-step-per-account
// is too tap-heavy on a small screen).

import React, { useMemo, useState } from "react";
import { ScrollView, View, Pressable, TextInput } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";

import { Screen, Txt, PrimaryButton } from "../src/ui";
import { Icon } from "../src/icons";
import { useApp } from "../src/AppContext";
import { useTheme } from "../src/ThemeContext";
import { BackButton, Caption, FlatGroup, useGutter, useLargeText } from "../src/components/settings/kit";
import { BALANCE_SHEET_CATEGORIES, monthKey, monthLabel, snapshotForMonth, netWorthFromValues } from "../src/lib/balanceSheet";
import { formatCurrency, formatCompact } from "../src/lib/currency";
import { fontCaps } from "../src/theme";

export default function UpdateScreen() {
  const { vault } = useApp();
  if (!vault) return null;
  return <UpdateInner />;
}

function Delta({ d, compact }: { d: number; compact?: boolean }) {
  const { c } = useTheme();
  const up = d > 0;
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }} accessible accessibilityLabel={`${up ? "Up" : "Down"} ${formatCompact(Math.abs(d))}`}>
      <Icon name={up ? "arrowUp" : "arrowDown"} size={12} color={up ? c.greenInk : c.redInk} strokeWidth={2} />
      <Txt variant="footnote" style={{ color: up ? c.greenInk : c.redInk, marginLeft: 2, fontWeight: "600" }}>{formatCompact(Math.abs(d))}</Txt>
    </View>
  );
}

function UpdateInner() {
  const { vault, save } = useApp();
  const { c, statusBar, isDark } = useTheme();
  const gutter = useGutter();
  const insets = useSafeAreaInsets();
  const large = useLargeText();

  const bs = vault.balanceSheet ?? { accounts: [], snapshots: [] };
  const accounts = bs.accounts ?? [];
  const key = monthKey();
  const existing = snapshotForMonth(bs.snapshots ?? [], key);
  const sortedSnaps = [...(bs.snapshots ?? [])].sort((a: any, b: any) => b.month.localeCompare(a.month));
  const previousSnap = existing ? sortedSnaps.find((s: any) => s.month < key) : sortedSnaps[0];

  const [values, setValues] = useState<Record<string, string>>(() => {
    const seed: Record<string, string> = {};
    for (const acc of accounts) {
      const prev = existing?.values?.[acc.id] ?? previousSnap?.values?.[acc.id] ?? 0;
      seed[acc.id] = String(prev || "");
    }
    return seed;
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const numericValues = useMemo(() => {
    const out: Record<string, number> = {};
    for (const a of accounts) out[a.id] = Number(values[a.id]) || 0;
    return out;
  }, [values, accounts]);

  const preview = netWorthFromValues(accounts, numericValues);
  const prevNet = previousSnap ? netWorthFromValues(accounts, previousSnap.values).net : 0;
  const delta = previousSnap ? preview.net - prevNet : 0;

  function setCurrent(id: string, raw: string) {
    setValues((prev) => ({ ...prev, [id]: raw.replace(/[^0-9]/g, "") }));
  }

  async function commit() {
    setBusy(true);
    try {
      const finalValues: Record<string, number> = {};
      for (const a of accounts) finalValues[a.id] = Number(values[a.id]) || 0;
      const others = (bs.snapshots ?? []).filter((s: any) => s.month !== key);
      const snapshot = {
        id: existing?.id ?? ((globalThis as any).crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)),
        month: key, takenAt: new Date().toISOString(), values: finalValues
      };
      await save((v) => ({ ...v, balanceSheet: { ...bs, snapshots: [...others, snapshot] } }), `Updated ${monthLabel(key)} numbers`);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setDone(true);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Screen>
        <StatusBar style={statusBar} />
        <SafeAreaView style={{ flex: 1 }}>
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: gutter }}>
            <Txt variant="caption">{`${monthLabel(key)} · saved`}</Txt>
            <Txt variant="numeral" accessibilityRole="header" style={{ marginTop: 16, textAlign: "center", fontVariant: ["tabular-nums"] }}>
              {delta >= 0 ? "+" : "−"}{formatCurrency(Math.abs(delta))}
            </Txt>
            <Txt variant="italic" style={{ marginTop: 8, textAlign: "center" }}>{delta >= 0 ? "Net worth up this month." : "Net worth down this month."}</Txt>
            <Txt variant="body" style={{ marginTop: 24, textAlign: "center", color: c.text2 }}>
              New net worth · <Txt variant="body" style={{ fontWeight: "600", fontVariant: ["tabular-nums"] }}>{formatCurrency(preview.net)}</Txt>
            </Txt>
          </View>
          <View style={{ paddingHorizontal: gutter, paddingBottom: 16 }}>
            <PrimaryButton onPress={() => router.replace("/(tabs)/home")} label="Done" />
          </View>
        </SafeAreaView>
      </Screen>
    );
  }

  if (accounts.length === 0) {
    return (
      <Screen>
        <StatusBar style={statusBar} />
        <SafeAreaView style={{ flex: 1 }}>
          <View style={{ flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: gutter }}>
            <Txt variant="title2" style={{ textAlign: "center" }}>Set up your accounts first.</Txt>
            <Txt variant="body" style={{ marginTop: 8, textAlign: "center", color: c.text2 }}>Monthly numbers need accounts to attach to.</Txt>
            <PrimaryButton onPress={() => router.replace("/setup")} label="Set up balance sheet" style={{ marginTop: 24, alignSelf: "stretch" }} />
          </View>
        </SafeAreaView>
      </Screen>
    );
  }

  return (
    <Screen>
      <StatusBar style={statusBar} />
      <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
        <View style={{ height: 48, justifyContent: "center", paddingHorizontal: 8 }}><BackButton label="Back to Home" /></View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 8, paddingBottom: 200 }}>
          <Txt variant="caption">{monthLabel(key)}</Txt>
          <Txt variant="title1" accessibilityRole="header" style={{ marginTop: 8 }}>{existing ? "Revise" : "Update"} all numbers.</Txt>

          <View style={{ marginTop: 32, gap: 32 }}>
            {BALANCE_SHEET_CATEGORIES.map((cat) => {
              const list = accounts.filter((a: any) => a.category === cat.id);
              if (list.length === 0) return null;
              return (
                <View key={cat.id}>
                  <Caption>{cat.label}</Caption>
                  <FlatGroup>
                    {list.map((acc: any) => {
                      const prev = previousSnap?.values?.[acc.id] ?? 0;
                      const current = Number(values[acc.id]) || 0;
                      const d = current - prev;
                      return (
                        <View key={acc.id} style={{ minHeight: 64, paddingVertical: 10, flexDirection: large ? "column" : "row", alignItems: large ? "stretch" : "center", justifyContent: "space-between" }}>
                          <View style={{ flex: large ? 0 : 1, paddingRight: large ? 0 : 12 }}>
                            <Txt variant="folio" numberOfLines={large ? 2 : 1}>{acc.name}</Txt>
                            <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 12, marginTop: 2 }}>
                              <Txt variant="footnote" style={{ color: c.text3 }}>{prev > 0 ? `Last · ${formatCurrency(prev)}` : "First entry"}</Txt>
                              {prev > 0 ? (
                                <Pressable
                                  onPress={() => setCurrent(acc.id, String(prev))}
                                  hitSlop={{ top: 14, bottom: 14, left: 8, right: 8 }}
                                  accessibilityRole="button"
                                  accessibilityLabel={`Use last value for ${acc.name}`}
                                >
                                  <Txt variant="footnote" style={{ color: c.text2, textDecorationLine: "underline" }}>Same</Txt>
                                </Pressable>
                              ) : null}
                              {prev > 0 && current > 0 && d !== 0 ? <Delta d={d} /> : null}
                            </View>
                          </View>
                          <View style={{ flexDirection: "row", alignItems: "center", marginTop: large ? 8 : 0, minHeight: 44, justifyContent: large ? "flex-start" : "flex-end" }}>
                            <Txt variant="body" style={{ color: c.text3, marginRight: 4 }}>₹</Txt>
                            <TextInput
                              value={values[acc.id] ?? ""}
                              onChangeText={(t) => setCurrent(acc.id, t)}
                              keyboardType="number-pad"
                              placeholder="0"
                              placeholderTextColor={c.placeholder}
                              selectionColor={c.green}
                              keyboardAppearance={isDark ? "dark" : "light"}
                              maxFontSizeMultiplier={fontCaps.body}
                              accessibilityLabel={`${acc.name} value in rupees`}
                              style={{
                                minWidth: 104, minHeight: 44, textAlign: large ? "left" : "right",
                                color: acc.kind === "liability" ? c.redInk : c.text,
                                fontVariant: ["tabular-nums"], fontSize: 17, fontWeight: "500", paddingVertical: 8
                              }}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </FlatGroup>
                </View>
              );
            })}
          </View>
        </ScrollView>

        {/* Sticky save bar */}
        <View
          style={{
            position: "absolute", left: 0, right: 0, bottom: 0,
            paddingHorizontal: gutter, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 12) + 4,
            borderTopWidth: 1, borderTopColor: c.hairline, backgroundColor: c.bg
          }}
        >
          <View style={{ flexDirection: large ? "column" : "row", justifyContent: "space-between", alignItems: large ? "stretch" : "center", gap: large ? 12 : 0 }}>
            <View>
              <Txt variant="caption">Net worth</Txt>
              <View style={{ flexDirection: "row", alignItems: "center", columnGap: 8, flexWrap: "wrap" }}>
                <Txt variant="title3" style={{ fontVariant: ["tabular-nums"] }}>{formatCurrency(preview.net)}</Txt>
                {previousSnap && delta !== 0 ? <Delta d={delta} /> : null}
              </View>
            </View>
            <PrimaryButton onPress={commit} busy={busy} label={existing ? "Save changes" : "Save month"} style={{ minWidth: 140 }} />
          </View>
        </View>
      </SafeAreaView>
    </Screen>
  );
}
