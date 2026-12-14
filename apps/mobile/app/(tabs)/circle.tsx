// Circle of trust — who can open the vault, and how.
// Five key holders around the seal; three together, after a 14-day
// hold you can cancel, release it to your nominee.

import React, { useMemo } from "react";
import { View, Text, ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Svg, { Circle, Line } from "react-native-svg";
import { router } from "expo-router";

import { useApp } from "../../src/AppContext";
import { Icon } from "../../src/icons";
import { Screen, Press, Reveal, PrimaryButton, StatusPill } from "../../src/ui";
import { LyfosGlyph } from "../../src/components/Seal";
import { colors, fonts, radii, shadow } from "../../src/theme";

const TOTAL = 5;

export default function CircleTab() {
  const { vault, entitlements, session } = useApp();
  const insets = useSafeAreaInsets();
  const settings = vault?.releaseSettings ?? {};
  const holders: string[] = useMemo(() => (Array.isArray(settings.keyHolders) ? settings.keyHolders : []).map((h: any) => String(h?.name ?? h).trim()).filter(Boolean), [settings]);
  const nominee = String(settings.mainNominee || "").trim();
  const nomineeEmail = String(settings.nomineeEmail || "").trim();
  const ready = holders.length >= TOTAL && (nomineeEmail || /@/.test(nominee));

  return (
    <Screen>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
        <View style={s.head}>
          <Text style={s.title}>Circle</Text>
          <Text style={s.lede}>The people who can open your vault for your family — together, never alone.</Text>
        </View>

        <Reveal style={{ alignItems: "center", marginTop: 18 }}>
          <Orbit filled={holders.length} names={holders} />
          <View style={{ marginTop: 18 }}>
            <StatusPill label={ready ? "Circle complete" : `${Math.min(holders.length, TOTAL)} of ${TOTAL} key holders`} tone={ready ? "green" : "neutral"} />
          </View>
        </Reveal>

        {/* Nominee */}
        <Reveal delay={80} style={s.pad}>
          <Text style={s.section}>Nominee</Text>
          <Press onPress={() => router.push("/release-plan")} style={s.card}>
            <View style={s.avatar}><Icon name="person" size={20} color={colors.text} /></View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={s.cardTitle}>{nominee || "Not chosen yet"}</Text>
              <Text style={s.cardSub}>{nomineeEmail || "The one person who receives the vault"}</Text>
            </View>
            <Icon name="chevronRight" size={16} color={colors.text4} />
          </Press>
        </Reveal>

        {/* How it works */}
        <Reveal delay={140} style={s.pad}>
          <Text style={s.section}>How release works</Text>
          <View style={[s.card, { flexDirection: "column", alignItems: "stretch", paddingVertical: 6 }]}>
            {[
              ["circle", "Three of five key holders confirm", "No single person — not even Lyfos — can open it."],
              ["bell", "You get 14 days to stop it", "Alerts reach you on every channel. One tap cancels."],
              ["unlock", "Your nominee receives the vault", "Only records you marked for emergency release."]
            ].map(([ic, t, d], i) => (
              <View key={t} style={[s.step, i > 0 && s.stepDivider]}>
                <View style={s.stepNum}><Icon name={ic as any} size={17} color={colors.text} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.stepTitle}>{t}</Text>
                  <Text style={s.stepBody}>{d}</Text>
                </View>
              </View>
            ))}
          </View>
        </Reveal>

        <Reveal delay={200} style={[s.pad, { marginTop: 26 }]}>
          <PrimaryButton
            label={!session ? "Sign in to set up your circle" : !entitlements.releaseEnabled ? "Set up circle · Vault plan" : ready ? "Manage circle" : "Invite key holders"}
            icon="circle"
            onPress={() => router.push(session ? "/release-plan" : "/(auth)/sign-in")}
          />
          {!entitlements.releaseEnabled ? (
            <Text style={s.fine}>The release service is part of the Vault plan. Your vault and records stay free.</Text>
          ) : null}
        </Reveal>
      </ScrollView>
    </Screen>
  );
}

function Orbit({ filled, names }: { filled: number; names: string[] }) {
  const size = 260, c = size / 2, R = 96, node = 46;
  const pts = Array.from({ length: TOTAL }).map((_, i) => {
    const a = (-90 + (i * 360) / TOTAL) * (Math.PI / 180);
    return { x: c + R * Math.cos(a), y: c + R * Math.sin(a) };
  });
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={c} cy={c} r={R} stroke={colors.hairline} strokeWidth={1} strokeDasharray="2 5" fill="none" />
        {pts.map((p, i) => (
          <Line key={i} x1={c} y1={c} x2={p.x} y2={p.y} stroke={i < filled ? "rgba(30,122,78,0.35)" : colors.divider2} strokeWidth={1} />
        ))}
      </Svg>
      <View style={[s.core, { left: c - 38, top: c - 38 }]}>
        <LyfosGlyph size={30} color={colors.nightText} />
      </View>
      {pts.map((p, i) => {
        const on = i < filled;
        const initial = names[i]?.[0]?.toUpperCase();
        return (
          <View key={i} style={[s.node, { left: p.x - node / 2, top: p.y - node / 2, width: node, height: node, borderRadius: node / 2 }, on ? s.nodeOn : s.nodeOff]}>
            {on ? <Text style={s.nodeText}>{initial ?? "•"}</Text> : <Icon name="plus" size={16} color={colors.text4} />}
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  pad: { paddingHorizontal: 20 },
  head: { paddingHorizontal: 20, paddingTop: 12 },
  title: { fontFamily: fonts.serif, fontSize: 44, lineHeight: 48, color: colors.text, letterSpacing: -0.6 },
  lede: { fontSize: 16, lineHeight: 23, color: colors.text2, marginTop: 6, letterSpacing: -0.2, maxWidth: 330 },
  core: { position: "absolute", width: 76, height: 76, borderRadius: 38, backgroundColor: colors.night, alignItems: "center", justifyContent: "center", ...shadow.float },
  node: { position: "absolute", alignItems: "center", justifyContent: "center" },
  nodeOn: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.green, ...shadow.card },
  nodeOff: { backgroundColor: colors.bg, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(23,21,15,0.2)" },
  nodeText: { fontFamily: fonts.serif, fontSize: 22, color: colors.text },
  section: { fontSize: 13, fontWeight: "600", color: colors.text3, letterSpacing: 0.5, textTransform: "uppercase", marginBottom: 10, marginLeft: 4, marginTop: 30 },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radii.lg, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, ...shadow.card },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 16, fontWeight: "600", color: colors.text, letterSpacing: -0.3 },
  cardSub: { fontSize: 13, color: colors.text3, marginTop: 2 },
  step: { flexDirection: "row", alignItems: "flex-start", paddingVertical: 14, gap: 12 },
  stepDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
  stepNum: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  stepTitle: { fontSize: 15, fontWeight: "600", color: colors.text, letterSpacing: -0.25, marginTop: 1 },
  stepBody: { fontSize: 13, lineHeight: 18, color: colors.text2, marginTop: 3 },
  fine: { fontSize: 13, lineHeight: 18, color: colors.text3, textAlign: "center", marginTop: 12, paddingHorizontal: 20 }
});
