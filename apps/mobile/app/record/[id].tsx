// Record — read view. A page, not a card: the name in serif, the details on
// hairline rules. Secrets stay masked until you ask; copying clears the
// clipboard after 60 seconds.

import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, StyleSheet, Pressable, Alert, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import { router, useLocalSearchParams } from "expo-router";

import { useApp } from "../../src/AppContext";
import { areaForType, relativeTime, TYPE_META } from "../../src/lib/areas";
import { Icon } from "../../src/icons";
import { Screen, NavBar, Reveal, PrimaryButton, Txt, success, tap, warn } from "../../src/ui";
import { AreaMark } from "../../src/components/vault/AreaMark";
import { FolioSkeleton } from "../../src/components/vault/Skeleton";
import { isStale } from "../../src/components/vault/folio";
import { fonts, fontCaps, gutterFor } from "../../src/theme";
import { useTheme, useStyles, Theme } from "../../src/ThemeContext";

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
  const { c, statusBar } = useTheme();
  const s = useStyles(styles);
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);
  const record = (vault?.items ?? []).find((i: any) => i.id === id);

  if (!vault) {
    return (
      <Screen>
        <StatusBar style={statusBar} />
        <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
          <NavBar />
          <FolioSkeleton gutter={gutter} />
        </SafeAreaView>
      </Screen>
    );
  }

  if (!record) {
    return (
      <Screen>
        <StatusBar style={statusBar} />
        <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
          <NavBar />
          <View style={[s.missing, { paddingHorizontal: gutter }]}>
            <Txt variant="title1" style={{ textAlign: "center" }}>That record is gone.</Txt>
            <Txt variant="italic" style={{ textAlign: "center", marginTop: 12, maxWidth: 300 }}>
              It may have been deleted, or it lives in another vault. Your other records are untouched.
            </Txt>
            <PrimaryButton label="Back to vault" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/vault"))} style={{ marginTop: 32, alignSelf: "stretch" }} />
          </View>
        </SafeAreaView>
      </Screen>
    );
  }

  const area = areaForType(record.type);
  const meta = TYPE_META[record.type] ?? TYPE_META.important_document;
  const stale = isStale(record.updatedAt);
  const shared = !!record.emergencyEligible;

  function remove() {
    warn();
    Alert.alert(`Delete “${record.title || "this record"}”?`, session
      ? "It will be removed from this vault on every device where you're signed in. This can't be undone."
      : "It will be removed from this vault on this phone. This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        try {
          await save((v) => ({ ...v, items: (v.items ?? []).filter((i: any) => i.id !== record.id) }), "Record deleted");
          router.back();
        } catch (e: any) {
          Alert.alert("Couldn't delete", e?.message ?? "Try again in a moment.");
        }
      } }
    ]);
  }

  return (
    <Screen>
      <StatusBar style={statusBar} />
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <NavBar backLabel={area.label}
          trailing={
            <Pressable accessibilityRole="button" accessibilityLabel="Edit record" onPress={() => { tap(); router.push(`/record/edit?id=${record.id}`); }}
              style={({ pressed }) => [s.edit, pressed && { opacity: 0.45 }]}>
              <Txt variant="callout" style={{ fontWeight: "600" }}>Edit</Txt>
            </Pressable>} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 72 }} showsVerticalScrollIndicator={false}>
          <Reveal style={{ marginTop: 12 }}>
            <View style={s.kickerRow}>
              <AreaMark areaId={area.id} size={28} />
              <Txt variant="caption" style={{ marginLeft: 10, flexShrink: 1 }}>{area.label} · {meta.label}</Txt>
            </View>
            <Txt variant="title1" accessibilityRole="header" style={{ marginTop: 16 }}>{record.title || "Untitled"}</Txt>
            <View style={s.updatedRow}>
              <Txt variant="italic" style={{ color: c.text3 }}>Updated {relativeTime(record.updatedAt).toLowerCase() || "just now"}.</Txt>
              {stale ? (
                <View style={s.review} accessible accessibilityLabel="Due for review">
                  <View style={s.dot} />
                  <Text maxFontSizeMultiplier={fontCaps.caption} style={s.reviewText}>Review</Text>
                </View>
              ) : null}
            </View>
          </Reveal>

          <Reveal delay={70} style={{ marginTop: 32 }}>
            <View style={s.rule} />
            {record.username ? <FieldRow label={meta.idLabel} value={record.username} /> : null}
            {record.secret ? <SecretRow label={meta.secretLabel} value={record.secret} /> : null}
            {!record.username && !record.secret ? (
              <Txt variant="italic" style={{ paddingVertical: 20, color: c.text3 }}>No details yet. Tap Edit to add them.</Txt>
            ) : null}
          </Reveal>

          {record.notes ? (
            <Reveal delay={120} style={{ marginTop: 32 }}>
              <Txt variant="caption">Notes for your family</Txt>
              <Text maxFontSizeMultiplier={fontCaps.heading} selectable style={s.notes}>{record.notes}</Text>
            </Reveal>
          ) : null}

          <Reveal delay={160} style={{ marginTop: 40 }}>
            <View style={s.rule} />
            <View style={s.release}>
              <Icon name={shared ? "shield" : "lock"} size={20} color={shared ? c.green : c.text3} />
              <View style={{ flex: 1, marginLeft: 14 }}>
                <Txt variant="callout" style={{ fontWeight: "600" }}>{shared ? "Included in emergency release" : "Kept private to you"}</Txt>
                <Txt variant="footnote" style={{ marginTop: 3, color: c.text2 }}>
                  {shared ? "If your circle ever releases the vault, your nominee will see this record." : "This record stays sealed even if the vault is released."}
                </Txt>
              </View>
            </View>
            <View style={s.rule} />
          </Reveal>

          <Pressable onPress={remove} accessibilityRole="button" accessibilityLabel="Delete record" style={({ pressed }) => [s.delete, pressed && { opacity: 0.55 }]}>
            <Icon name="trash" size={17} color={c.redInk} />
            <Txt variant="callout" style={{ marginLeft: 8, color: c.redInk, fontWeight: "500" }}>Delete record</Txt>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

function IconAction({ name, label, onPress, tint }: { name: "copy" | "check" | "eye" | "eyeOff"; label: string; onPress: () => void; tint?: string }) {
  const { c } = useTheme();
  const s = useStyles(styles);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.action, pressed && { opacity: 0.45 }]}>
      <Icon name={name} size={19} color={tint ?? c.text2} />
    </Pressable>
  );
}

function useCopied() {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 2600);
    return () => clearTimeout(t);
  }, [done]);
  return [done, setDone] as const;
}

function CopyNote({ show }: { show: boolean }) {
  const { c } = useTheme();
  return (
    <View accessibilityLiveRegion="polite">
      {show ? <Txt variant="footnote" style={{ color: c.greenInk, paddingBottom: 12 }}>Copied. It clears from the clipboard in 60 seconds.</Txt> : null}
    </View>
  );
}

function FieldRow({ label, value }: { label: string; value: string }) {
  const s = useStyles(styles);
  const { c } = useTheme();
  const [done, setDone] = useCopied();
  const copy = async () => { await secureCopy(value); setDone(true); };
  return (
    <View>
      <Pressable onLongPress={copy} accessibilityHint="Long press to copy" style={s.fieldRow}>
        <View style={{ flex: 1 }}>
          <Txt variant="label" style={{ color: c.text3 }}>{label}</Txt>
          <Txt variant="callout" selectable style={s.value}>{value}</Txt>
        </View>
        <IconAction name={done ? "check" : "copy"} label={`Copy ${label.toLowerCase()}`} tint={done ? c.greenInk : undefined} onPress={copy} />
      </Pressable>
      <CopyNote show={done} />
      <View style={s.rule} />
    </View>
  );
}

function SecretRow({ label, value }: { label: string; value: string }) {
  const s = useStyles(styles);
  const { c } = useTheme();
  const [shown, setShown] = useState(false);
  const [done, setDone] = useCopied();
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(false), 20_000);
    return () => clearTimeout(t);
  }, [shown]);
  return (
    <View>
      <View style={s.fieldRow}>
        <View style={{ flex: 1 }}>
          <Txt variant="label" style={{ color: c.text3 }}>{label}</Txt>
          <Txt variant="callout" selectable={shown} style={[s.value, !shown && { letterSpacing: 2, color: c.text2 }]}
            accessibilityLabel={shown ? value : "Hidden"}>
            {shown ? value : "•".repeat(Math.min(14, Math.max(8, value.length)))}
          </Txt>
          {shown ? <Txt variant="footnote" style={{ color: c.text3, marginTop: 2 }}>Hides again in 20 seconds.</Txt> : null}
        </View>
        <IconAction name={shown ? "eyeOff" : "eye"} label={shown ? "Hide" : "Reveal"} onPress={() => { tap(); setShown((x) => !x); }} />
        <IconAction name={done ? "check" : "copy"} label={`Copy ${label.toLowerCase()}`} tint={done ? c.greenInk : undefined}
          onPress={async () => { await secureCopy(value); setDone(true); }} />
      </View>
      <CopyNote show={done} />
      <View style={s.rule} />
    </View>
  );
}

const styles = ({ c }: Theme) => StyleSheet.create({
  edit: { minHeight: 44, minWidth: 44, alignItems: "flex-end", justifyContent: "center", paddingLeft: 8 },
  kickerRow: { flexDirection: "row", alignItems: "center", minHeight: 28 },
  updatedRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", marginTop: 8, columnGap: 14 },
  review: { flexDirection: "row", alignItems: "center", minHeight: 24 },
  dot: { width: 6, height: 6, borderRadius: 3, marginRight: 6, backgroundColor: c.amber },
  reviewText: { fontSize: 12, fontWeight: "600", color: c.amberInk },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: c.hairline },
  fieldRow: { flexDirection: "row", alignItems: "center", minHeight: 72, paddingVertical: 12 },
  value: { fontSize: 18, lineHeight: 24, letterSpacing: -0.25, color: c.text, marginTop: 3, fontVariant: ["tabular-nums"] },
  action: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginLeft: 2 },
  notes: { fontFamily: fonts.serif, fontSize: 19, lineHeight: 29, letterSpacing: -0.2, color: c.text, marginTop: 10 },
  release: { flexDirection: "row", alignItems: "flex-start", paddingVertical: 20 },
  delete: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 40, minHeight: 48 },
  missing: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 80 }
});
