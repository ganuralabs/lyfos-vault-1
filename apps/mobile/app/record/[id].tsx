// Record — read view. A page, not a card: the name in serif, the details on
// hairline rules. Secrets stay masked until you ask; copying clears the
// clipboard after 60 seconds.

import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, StyleSheet, Pressable, Alert, Image, Switch, Platform, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import { router, useLocalSearchParams } from "expo-router";

import { useApp } from "../../src/AppContext";
import { useSession } from "../../src/SessionContext";
import { areaForType, relativeTime, TYPE_META } from "../../src/lib/areas";
import { Icon } from "../../src/icons";
import { Screen, NavBar, Reveal, PrimaryButton, Txt, success, tap, warn } from "../../src/ui";
import { AreaMark } from "../../src/components/vault/AreaMark";
import { FolioSkeleton } from "../../src/components/vault/Skeleton";
import { isStale } from "../../src/components/vault/folio";
import { fonts, fontCaps, gutterFor } from "../../src/theme";
import { useTheme, useStyles, Theme } from "../../src/ThemeContext";
import { Glass } from "../../src/components/Glass";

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
  const { vault, save } = useApp();
  const { session } = useSession();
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
            <Txt variant="title1" style={{ textAlign: "center" }}>That document is gone.</Txt>
            <Txt variant="italic" style={{ textAlign: "center", marginTop: 12, maxWidth: 300 }}>
              It may have been deleted, or it lives in another vault. Your other records are untouched.
            </Txt>
            <PrimaryButton label="Back to documents" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/home"))} style={{ marginTop: 32, alignSelf: "stretch" }} />
          </View>
        </SafeAreaView>
      </Screen>
    );
  }

  const area = areaForType(record.type);
  const meta = TYPE_META[record.type] ?? TYPE_META.important_document;
  const stale = isStale(record.updatedAt);
  const shared = !!record.emergencyEligible;

  const photo: string | undefined = (record.attachments ?? []).find((x: any) => /\.(jpe?g|png|heic|webp)$/i.test(x?.uri ?? x?.name ?? ""))?.uri ?? (record.attachments ?? [])[0]?.uri;
  const mn: any = (vault as any).releaseSettings?.mainNominee;
  const nomineeName: string = (typeof mn === "string" ? mn : mn?.name ?? "").split(" ")[0];

  function rename() {
    tap();
    const apply = async (name: string) => {
      const t = name.trim();
      if (!t) return;
      await save((v) => ({ ...v, items: (v.items ?? []).map((i: any) => i.id === record.id ? { ...i, title: t, updatedAt: new Date().toISOString() } : i) }), "Renamed").catch(() => {});
    };
    if (Platform.OS === "ios") Alert.prompt("Rename", undefined, [{ text: "Cancel", style: "cancel" }, { text: "Save", onPress: (t?: string) => apply(t ?? "") }], "plain-text", record.title);
    else router.push(`/record/edit?id=${record.id}`);
  }

  function remove() {
    warn();
    Alert.alert(`Delete “${record.title || "this document"}”?`, session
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
        <View style={s.bar}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={6} onPress={() => { tap(); router.back(); }}>
            <Glass style={s.glassBtn}><Icon name="chevronLeft" size={20} color={c.text} strokeWidth={2} /></Glass>
          </Pressable>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Rename" hitSlop={6} onPress={rename}>
              <Glass style={s.glassBtn}><Icon name="edit" size={19} color={c.text} /></Glass>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Delete document" hitSlop={6} onPress={remove}>
              <Glass style={s.glassBtn}><Icon name="trash" size={19} color={c.red} /></Glass>
            </Pressable>
          </View>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 72 }} showsVerticalScrollIndicator={false}>
          <Reveal style={{ marginTop: 6 }}>
            <Txt variant="title1" accessibilityRole="header">{record.title || "Untitled"}</Txt>
            <Txt variant="body" style={{ color: c.text2, marginTop: 2, fontSize: 15 }}>
              {meta.label} · Updated {relativeTime(record.updatedAt).toLowerCase() || "just now"}
            </Txt>
          </Reveal>

          {photo ? (
            <Reveal delay={60} style={{ marginTop: 20 }}>
              <Image source={{ uri: photo }} resizeMode="cover" accessibilityLabel="Document preview" style={[s.photo, { backgroundColor: c.surface }]} />
            </Reveal>
          ) : null}

          <Reveal delay={100} style={{ marginTop: 20 }}>
            <View style={[s.group, { backgroundColor: c.surface }]}>
              <View style={s.groupRow}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <Txt variant="callout" style={{ fontWeight: "600" }}>{nomineeName ? `Goes to ${nomineeName}` : "Goes to your nominee"}</Txt>
                  <Txt variant="footnote" style={{ marginTop: 2, color: c.text2 }}>
                    {shared ? "If something happens to you." : "Kept private. Not passed on."}
                  </Txt>
                </View>
                <Switch value={shared} trackColor={{ true: c.green }} onValueChange={async (v) => {
                  tap();
                  await save((vv) => ({ ...vv, items: (vv.items ?? []).map((i: any) => i.id === record.id ? { ...i, emergencyEligible: v, updatedAt: new Date().toISOString() } : i) }), "Updated").catch(() => {});
                }} />
              </View>
            </View>
            <View style={s.lockNote}>
              <Icon name="lock" size={14} color={c.text3} />
              <Txt variant="footnote" style={{ marginLeft: 6, color: c.text3 }}>Locked on this phone. Only you can open it.</Txt>
            </View>
          </Reveal>

          {record.username || record.secret ? (
            <Reveal delay={140} style={{ marginTop: 20 }}>
              <View style={[s.group, { backgroundColor: c.surface, paddingHorizontal: 16 }]}>
                {record.username ? <FieldRow label={meta.idLabel} value={record.username} /> : null}
                {record.secret ? <SecretRow label={meta.secretLabel} value={record.secret} /> : null}
              </View>
            </Reveal>
          ) : null}

          {record.notes ? (
            <Reveal delay={180} style={{ marginTop: 20 }}>
              <Txt variant="caption">Notes</Txt>
              <Text maxFontSizeMultiplier={fontCaps.heading} selectable style={s.notes}>{record.notes}</Text>
            </Reveal>
          ) : null}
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
  bar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, paddingTop: 4, paddingBottom: 6 },
  glassBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  photo: { width: "100%", aspectRatio: 1.5, borderRadius: 22 },
  group: { borderRadius: 22, overflow: "hidden" },
  groupRow: { flexDirection: "row", alignItems: "center", padding: 16, minHeight: 68 },
  lockNote: { flexDirection: "row", alignItems: "center", marginTop: 12, paddingHorizontal: 6 },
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
  notes: { fontSize: 17, lineHeight: 24, letterSpacing: -0.4, color: c.text, marginTop: 10 },
  release: { flexDirection: "row", alignItems: "flex-start", paddingVertical: 20 },
  delete: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 40, minHeight: 48 },
  missing: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 80 }
});
