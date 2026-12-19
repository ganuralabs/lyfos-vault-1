// Record — read view. Secrets stay masked until you ask; copying
// clears the clipboard after 60 seconds.

import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, StyleSheet, Pressable, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import { router, useLocalSearchParams } from "expo-router";

import { useApp } from "../../src/AppContext";
import { areaForType, relativeTime, TYPE_META, TYPE_ICON } from "../../src/lib/areas";
import { Icon } from "../../src/icons";
import { Screen, NavBar, Reveal, PrimaryButton, success, tap, warn, FONT_CAP, hitSlop44 } from "../../src/ui";
import { colors, fonts, type, radii, shadow } from "../../src/theme";

let clearTimer: any;
async function secureCopy(value: string) {
  await Clipboard.setStringAsync(value);
  success();
  clearTimeout(clearTimer);
  clearTimer = setTimeout(async () => {
    const cur = await Clipboard.getStringAsync().catch(() => "");
    if (cur === value) Clipboard.setStringAsync("").catch(() => {});
  }, 60_000);
}

export default function RecordScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { vault, save, session } = useApp();
  const record = (vault?.items ?? []).find((i: any) => i.id === id);
  if (!vault) return null;
  if (!record) {
    return (
      <Screen>
        <StatusBar style="dark" />
        <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
          <NavBar />
          <View style={s.missing}>
            <View style={s.missingIcon}><Icon name="search" size={26} color={colors.text2} /></View>
            <Text maxFontSizeMultiplier={FONT_CAP} style={s.missingTitle}>We can't find that record.</Text>
            <Text maxFontSizeMultiplier={FONT_CAP} style={s.missingBody}>It may have been deleted, or moved to another vault. Nothing is wrong with your other records.</Text>
            <PrimaryButton label="Back to your vault" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/vault"))} style={{ marginTop: 28, alignSelf: "stretch" }} />
          </View>
        </SafeAreaView>
      </Screen>
    );
  }
  const area = areaForType(record.type);
  const meta = TYPE_META[record.type] ?? TYPE_META.important_document;

  function remove() {
    warn();
    Alert.alert(`Delete “${record.title}”?`, session
      ? "It will be removed from this vault on every device where you're signed in. This can't be undone."
      : "It will be removed from this vault on this phone. This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        await save((v) => ({ ...v, items: (v.items ?? []).filter((i: any) => i.id !== record.id) }), "Record deleted");
        router.back();
      } }
    ]);
  }

  return (
    <Screen>
      <StatusBar style="dark" />
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <NavBar backLabel={area.label}
          trailing={<Pressable hitSlop={hitSlop44(32, 24)} accessibilityRole="button" onPress={() => { tap(); router.push(`/record/edit?id=${record.id}`); }}><Text maxFontSizeMultiplier={FONT_CAP} style={s.edit}>Edit</Text></Pressable>} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
          <Reveal>
            <View style={s.iconTile}><Icon name={TYPE_ICON[record.type] ?? area.icon} size={24} color={colors.text} /></View>
            <Text maxFontSizeMultiplier={FONT_CAP} style={s.kicker}>{meta.label}</Text>
            <Text maxFontSizeMultiplier={FONT_CAP} style={s.title}>{record.title || "Untitled"}</Text>
            <Text maxFontSizeMultiplier={FONT_CAP} style={s.updated}>Updated {relativeTime(record.updatedAt).toLowerCase()}</Text>
          </Reveal>

          <Reveal delay={70} style={[s.card, { marginTop: 26 }]}>
            {record.username ? <FieldRow label={meta.idLabel} value={record.username} /> : null}
            {record.secret ? <SecretRow label={meta.secretLabel} value={record.secret} divider={!!record.username} /> : null}
            {!record.username && !record.secret ? <Text maxFontSizeMultiplier={FONT_CAP} style={s.emptyField}>No details yet. Tap Edit to add them.</Text> : null}
          </Reveal>

          {record.notes ? (
            <Reveal delay={120} style={[s.card, { marginTop: 14 }]}>
              <Text maxFontSizeMultiplier={FONT_CAP} style={s.label}>Notes</Text>
              <Text maxFontSizeMultiplier={FONT_CAP} style={s.notes} selectable>{record.notes}</Text>
            </Reveal>
          ) : null}

          <Reveal delay={160} style={[s.release, record.emergencyEligible ? s.releaseOn : null]}>
            <Icon name={record.emergencyEligible ? "shield" : "lock"} size={20} color={record.emergencyEligible ? colors.green : colors.text3} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text maxFontSizeMultiplier={FONT_CAP} style={s.releaseTitle}>{record.emergencyEligible ? "Included in emergency release" : "Kept private to you"}</Text>
              <Text maxFontSizeMultiplier={FONT_CAP} style={s.releaseBody}>
                {record.emergencyEligible
                  ? "If your circle ever releases the vault, your nominee will see this record."
                  : "This record stays sealed even if the vault is released."}
              </Text>
            </View>
          </Reveal>

          <Pressable onPress={remove} style={({ pressed }) => [s.delete, pressed && { opacity: 0.55 }]}>
            <Icon name="trash" size={17} color={colors.red} />
            <Text maxFontSizeMultiplier={FONT_CAP} style={s.deleteText}>Delete record</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

function FieldRow({ label, value }: { label: string; value: string }) {
  return (
    <Pressable onLongPress={() => secureCopy(value)} style={s.fieldRow}>
      <View style={{ flex: 1 }}>
        <Text maxFontSizeMultiplier={FONT_CAP} style={s.label}>{label}</Text>
        <Text maxFontSizeMultiplier={FONT_CAP} style={s.value} selectable>{value}</Text>
      </View>
      <CopyButton value={value} />
    </Pressable>
  );
}

function SecretRow({ label, value, divider }: { label: string; value: string; divider: boolean }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(false), 20_000);
    return () => clearTimeout(t);
  }, [shown]);
  return (
    <View style={[s.fieldRow, divider && s.fieldDivider]}>
      <View style={{ flex: 1 }}>
        <Text maxFontSizeMultiplier={FONT_CAP} style={s.label}>{label}</Text>
        <Text maxFontSizeMultiplier={FONT_CAP} style={[s.value, !shown && s.mask]} selectable={shown}>
          {shown ? value : "•".repeat(Math.min(14, Math.max(8, value.length)))}
        </Text>
      </View>
      <Pressable hitSlop={hitSlop44(36, 36)} accessibilityRole="button" onPress={() => { tap(); setShown((x) => !x); }} style={s.miniBtn} accessibilityLabel={shown ? "Hide" : "Reveal"}>
        <Icon name={shown ? "eyeOff" : "eye"} size={18} color={colors.text2} />
      </Pressable>
      <CopyButton value={value} />
    </View>
  );
}

function CopyButton({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <Pressable hitSlop={hitSlop44(36, 36)} accessibilityRole="button" accessibilityLabel="Copy" onPress={async () => { await secureCopy(value); setDone(true); setTimeout(() => setDone(false), 1400); }} style={[s.miniBtn, done && { backgroundColor: colors.greenSoft }]}>
      <Icon name={done ? "check" : "copy"} size={17} color={done ? colors.green : colors.text2} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  edit: { fontSize: 16, fontWeight: "600", color: colors.text, letterSpacing: -0.3 },
  iconTile: { width: 52, height: 52, borderRadius: 16, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, ...shadow.card, marginTop: 8 },
  kicker: { fontSize: 13, fontWeight: "600", color: colors.text3, marginTop: 22, letterSpacing: -0.05 },
  title: { ...type.title1, color: colors.text, marginTop: 4 },
  updated: { fontSize: 13, color: colors.text3, marginTop: 6 },
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, paddingHorizontal: 16, paddingVertical: 4, ...shadow.card },
  fieldRow: { flexDirection: "row", alignItems: "center", paddingVertical: 14, gap: 8 },
  fieldDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
  label: { fontSize: 12, fontWeight: "600", color: colors.text3, letterSpacing: 0.2, marginBottom: 4, marginTop: 4 },
  value: { fontSize: 17, color: colors.text, letterSpacing: -0.25, fontVariant: ["tabular-nums"] },
  mask: { letterSpacing: 2, color: colors.text2 },
  miniBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  notes: { fontSize: 16, lineHeight: 24, color: colors.text, letterSpacing: -0.2, paddingBottom: 12 },
  emptyField: { fontSize: 15, color: colors.text3, paddingVertical: 16 },
  release: { flexDirection: "row", alignItems: "flex-start", marginTop: 14, padding: 16, borderRadius: radii.lg, backgroundColor: colors.bgDeep },
  releaseOn: { backgroundColor: "#EAF2EC" },
  releaseTitle: { fontSize: 15, fontWeight: "600", color: colors.text, letterSpacing: -0.25 },
  releaseBody: { fontSize: 13, lineHeight: 18, color: colors.text2, marginTop: 3 },
  missing: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 36, paddingBottom: 80 },
  missingIcon: { width: 64, height: 64, borderRadius: 22, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline },
  missingTitle: { ...type.title2, color: colors.text, marginTop: 22, textAlign: "center" },
  missingBody: { fontSize: 15, lineHeight: 22, color: colors.text2, textAlign: "center", marginTop: 10 },
  delete: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 36, minHeight: 48 },
  deleteText: { fontSize: 15, fontWeight: "500", color: colors.red, letterSpacing: -0.2 }
});
