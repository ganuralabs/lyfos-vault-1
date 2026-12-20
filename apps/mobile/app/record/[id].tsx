// Record — read view for a vault record (the flag-off path). Same bar, title block and
// well as the document viewer. Secrets stay masked until you ask; copying clears the
// clipboard after 60 seconds.

import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, StyleSheet, Pressable, Alert, Image, Switch, Platform, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import { router, useLocalSearchParams } from "expo-router";

import { useApp } from "../../src/AppContext";
import { useSession } from "../../src/SessionContext";
import { areaForType, relativeTime, shortDate, TYPE_META } from "../../src/lib/areas";
import { Icon } from "../../src/icons";
import { Screen, NavBar, Reveal, Press, Button, Txt, success, tap, warn } from "../../src/ui";
import { FolioSkeleton } from "../../src/components/vault/Skeleton";
import { fontCaps, gutterFor, layout, radii, type } from "../../src/theme";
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
            <Txt variant="heading" style={{ textAlign: "center" }}>That document is gone</Txt>
            <Txt variant="body" style={{ color: c.text2, textAlign: "center", marginTop: 8, maxWidth: 300 }}>
              It may have been deleted, or it lives in another vault. Your other documents are untouched.
            </Txt>
            <Button label="Back to your vault" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/home"))} style={{ marginTop: 32, alignSelf: "stretch" }} />
          </View>
        </SafeAreaView>
      </Screen>
    );
  }

  const area = areaForType(record.type);
  const meta = TYPE_META[record.type] ?? TYPE_META.important_document;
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

  function more() {
    tap();
    Alert.alert(record.title || "Document", undefined, [
      { text: "Rename", onPress: rename },
      { text: "Delete", style: "destructive", onPress: remove },
      { text: "Cancel", style: "cancel" }
    ]);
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
        <View style={[s.bar, { paddingHorizontal: gutter - 10 }]}>
          <Press accessibilityRole="button" accessibilityLabel="Back" scaleTo={0.94} style={s.hit} onPress={() => router.back()}>
            <Icon name="chevronLeft" size={24} color={c.text} />
          </Press>
          <Press accessibilityRole="button" accessibilityLabel="More" scaleTo={0.94} style={s.hit} onPress={more}>
            <Icon name="more" size={24} color={c.text} />
          </Press>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 72 }} showsVerticalScrollIndicator={false}>
          <Reveal style={{ marginTop: 16 }}>
            <Txt variant="heading" numberOfLines={2} accessibilityRole="header">{record.title || "Untitled"}</Txt>
            <Txt variant="caption" style={{ marginTop: 4 }}>
              {area.label}{shortDate(record.updatedAt) ? ` · Updated ${shortDate(record.updatedAt)}` : ""}
            </Txt>
          </Reveal>

          {photo ? (
            <Reveal delay={60} style={{ marginTop: 24 }}>
              <View style={s.well}>
                <Image source={{ uri: photo }} resizeMode="contain" accessibilityLabel="Document preview" style={[s.photo, { backgroundColor: c.raised }]} />
              </View>
            </Reveal>
          ) : null}

          <Reveal delay={100} style={{ marginTop: 20 }}>
            <View style={[s.group, { backgroundColor: c.surface }]}>
              <View style={s.groupRow}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <Txt variant="bodyMedium">{nomineeName ? `Share with ${nomineeName}` : "Share with your trusted people"}</Txt>
                  <Txt variant="caption" style={{ marginTop: 2 }}>
                    {shared ? "Opens only after 90 days of no sign of you" : "Off until you turn it on"}
                  </Txt>
                </View>
                <Switch value={shared} trackColor={{ true: c.accent, false: c.track }} thumbColor="#FFFFFF" ios_backgroundColor={c.track} onValueChange={async (v) => {
                  tap();
                  await save((vv) => ({ ...vv, items: (vv.items ?? []).map((i: any) => i.id === record.id ? { ...i, emergencyEligible: v, updatedAt: new Date().toISOString() } : i) }), "Updated").catch(() => {});
                }} />
              </View>
            </View>
            <View style={s.lockNote}>
              <Icon name="lock" size={16} color={c.text3} />
              <Txt variant="caption" style={{ marginLeft: 6 }}>Sealed on this phone. Only you can open it</Txt>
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
              <Txt variant="captionMedium">Notes</Txt>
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
      {show ? <Txt variant="caption" style={{ color: c.accent, paddingBottom: 12 }}>Copied. It clears from the clipboard in 60 seconds</Txt> : null}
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
          <Txt variant="caption">{label}</Txt>
          <Txt variant="body" selectable style={s.value}>{value}</Txt>
        </View>
        <IconAction name={done ? "check" : "copy"} label={`Copy ${label.toLowerCase()}`} tint={done ? c.accent : undefined} onPress={copy} />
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
          <Txt variant="caption">{label}</Txt>
          <Txt variant="body" selectable={shown} style={[s.value, !shown && { letterSpacing: 2, color: c.text2 }]}
            accessibilityLabel={shown ? value : "Hidden"}>
            {shown ? value : "•".repeat(Math.min(14, Math.max(8, value.length)))}
          </Txt>
          {shown ? <Txt variant="caption" style={{ marginTop: 2 }}>Hides again in 20 seconds</Txt> : null}
        </View>
        <IconAction name={shown ? "eyeOff" : "eye"} label={shown ? "Hide" : "Reveal"} onPress={() => { tap(); setShown((x) => !x); }} />
        <IconAction name={done ? "check" : "copy"} label={`Copy ${label.toLowerCase()}`} tint={done ? c.accent : undefined}
          onPress={async () => { await secureCopy(value); setDone(true); }} />
      </View>
      <CopyNote show={done} />
      <View style={s.rule} />
    </View>
  );
}

const styles = ({ c }: Theme) => StyleSheet.create({
  bar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: layout.header },
  hit: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  well: { borderRadius: radii.sheet, padding: 8, backgroundColor: c.raised },
  photo: { width: "100%", aspectRatio: 1.2, borderRadius: radii.card },
  group: { borderRadius: radii.card, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline },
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
  value: { ...type.body, color: c.text, marginTop: 3, fontVariant: ["tabular-nums"] },
  action: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginLeft: 2 },
  notes: { ...type.body, color: c.text, marginTop: 8 },
  release: { flexDirection: "row", alignItems: "flex-start", paddingVertical: 20 },
  delete: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 40, minHeight: 48 },
  missing: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 80 }
});
