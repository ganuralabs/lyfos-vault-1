// Add / edit record — a modal sheet. Pick what it is, then a few fields whose
// labels adapt to the type. Nothing more.

import React, { useMemo, useState } from "react";
import { View, ScrollView, StyleSheet, Pressable, KeyboardAvoidingView, Platform, Alert, Switch, LayoutAnimation, useWindowDimensions } from "react-native";
import { StatusBar } from "expo-status-bar";
import { router, useLocalSearchParams } from "expo-router";

import { useApp } from "../../src/AppContext";
import { useSession } from "../../src/SessionContext";
import { AREAS, areaForType, TYPE_META } from "../../src/lib/areas";
import { Icon } from "../../src/icons";
import { Field, Input, Txt, tap, success, thud, warn } from "../../src/ui";
import { AreaMark } from "../../src/components/vault/AreaMark";
import { fonts, gutterFor } from "../../src/theme";
import { useTheme, useStyles, useMotion, Theme } from "../../src/ThemeContext";

export default function EditRecord() {
  const params = useLocalSearchParams<{ id?: string; type?: string; title?: string }>();
  const { vault, save } = useApp();
  const { entitlements } = useSession();
  const { c, statusBar } = useTheme();
  const s = useStyles(styles);
  const { reduce } = useMotion();
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);

  const existing = useMemo(() => (vault?.items ?? []).find((i: any) => i.id === params.id), [vault, params.id]);
  const initial = useMemo(() => existing ?? {
    title: params.title ? decodeURIComponent(params.title) : "",
    type: params.type && TYPE_META[params.type] ? params.type : "bank_account",
    username: "", secret: "", notes: "", emergencyEligible: true, attachments: []
  }, []);
  const [draft, setDraft] = useState<any>(initial);
  const [reveal, setReveal] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(() => !existing && !params.type);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const meta = TYPE_META[draft.type] ?? TYPE_META.important_document;
  const area = areaForType(draft.type);
  const set = (k: string) => (v: any) => { setError(""); setDraft((d: any) => ({ ...d, [k]: v })); };
  const canSave = String(draft.title ?? "").trim().length > 0 && !busy;
  const dirty = ["title", "type", "username", "secret", "notes", "emergencyEligible"].some((k) => (draft[k] ?? "") !== (initial[k] ?? ""));

  const limit = Number.isFinite(entitlements.vaultItemLimit) ? (entitlements.vaultItemLimit as number) : null;
  const full = !existing && limit !== null && (vault?.items ?? []).length >= limit;

  const ease = () => { if (!reduce) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); };

  function cancel() {
    tap();
    if (!dirty) { router.back(); return; }
    warn();
    Alert.alert("Discard your changes?", "What you've typed on this record won't be saved.", [
      { text: "Keep editing", style: "cancel" }, { text: "Discard", style: "destructive", onPress: () => router.back() }
    ]);
  }

  async function commit() {
    if (!canSave) return;
    if (full) {
      Alert.alert("Your free vault is full", `You've used all ${limit} free records. Unlock Lyfos Vault to keep adding.`, [
        { text: "Not now", style: "cancel" }, { text: "See plans", onPress: () => { router.back(); router.push("/settings"); } }
      ]);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const now = new Date().toISOString();
      const next = {
        ...draft,
        title: draft.title.trim(),
        id: draft.id || ((globalThis as any).crypto?.randomUUID?.() ?? `rec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`),
        createdAt: draft.createdAt || now,
        updatedAt: now
      };
      await save((v) => ({
        ...v,
        items: existing ? (v.items ?? []).map((i: any) => (i.id === next.id ? next : i)) : [next, ...(v.items ?? [])]
      }), existing ? "Record updated" : "Record created");
      success();
      router.back();
    } catch (e: any) {
      setError(e?.message ? `Couldn't save: ${e.message}` : "Couldn't save this record. Your other records are safe. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={s.root}>
      <StatusBar style={statusBar} />
      <View style={s.grabber} />
      <View style={[s.bar, { paddingHorizontal: gutter - 8 }]}>
        <Pressable onPress={cancel} accessibilityRole="button" accessibilityLabel="Cancel" style={({ pressed }) => [s.barBtn, { alignItems: "flex-start" }, pressed && { opacity: 0.45 }]}>
          <Txt variant="callout" style={{ color: c.text2 }}>Cancel</Txt>
        </Pressable>
        <Txt variant="callout" accessibilityRole="header" numberOfLines={1} style={{ fontWeight: "600", flexShrink: 1 }}>{existing ? "Edit record" : "New record"}</Txt>
        <Pressable onPress={commit} disabled={!canSave} accessibilityRole="button" accessibilityLabel="Save" accessibilityState={{ disabled: !canSave, busy }}
          style={({ pressed }) => [s.barBtn, { alignItems: "flex-end" }, pressed && { opacity: 0.45 }]}>
          <Txt variant="callout" style={{ fontWeight: "700", color: canSave ? c.text : c.text3 }}>{busy ? "Saving…" : "Save"}</Txt>
        </Pressable>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 12, paddingBottom: 72 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {full ? (
            <View style={s.notice} accessibilityLiveRegion="polite">
              <Txt variant="callout" style={{ color: c.amberInk, fontSize: 14, lineHeight: 19 }}>
                You've used all {limit} free records. Unlock Lyfos Vault to keep adding.
              </Txt>
              <Pressable onPress={() => { tap(); router.back(); router.push("/settings"); }} accessibilityRole="button" style={s.noticeBtn}>
                <Txt variant="callout" style={{ color: c.amberInk, fontWeight: "600", fontSize: 14 }}>See plans</Txt>
              </Pressable>
            </View>
          ) : null}

          {pickerOpen ? (
            <View>
              <Txt variant="title2" style={{ marginBottom: 8 }}>What is it?</Txt>
              {AREAS.flatMap((a) => a.types.map((t) => ({ t, a }))).map(({ t, a }, idx, all) => {
                const on = draft.type === t;
                return (
                  <Pressable key={t} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`${TYPE_META[t].label}, ${a.label}`}
                    onPress={() => { tap(); set("type")(t); if (existing || draft.title) { ease(); setPickerOpen(false); } }}
                    style={({ pressed }) => [s.typeOption, idx < all.length - 1 && s.typeRule, pressed && { backgroundColor: c.bgDeep }]}>
                    <AreaMark areaId={a.id} size={28} />
                    <View style={{ flex: 1, marginLeft: 14 }}>
                      <Txt variant="folio">{TYPE_META[t].label}</Txt>
                      <Txt variant="label" style={{ color: c.text3 }}>{a.label}</Txt>
                    </View>
                    {on ? <Icon name="check" size={18} color={c.text} /> : null}
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <Pressable onPress={() => { tap(); ease(); setPickerOpen(true); }} accessibilityRole="button" accessibilityLabel={`${meta.label}, ${area.label}. Change type.`}
              style={({ pressed }) => [s.typeRow, pressed && { opacity: 0.6 }]}>
              <AreaMark areaId={area.id} size={32} />
              <View style={{ flex: 1, marginLeft: 14 }}>
                <Txt variant="caption">{area.label}</Txt>
                <Txt variant="folio">{meta.label}</Txt>
              </View>
              <Txt variant="callout" style={{ fontWeight: "600" }}>Change</Txt>
            </Pressable>
          )}

          <View style={{ height: 28 }} />
          <Field label="Name">
            <Input value={draft.title} placeholder={meta.titlePlaceholder} returnKeyType="next" accessibilityLabel="Name" style={{ fontFamily: fonts.serif, fontSize: 20, letterSpacing: -0.3 }}
              onChangeText={(v: string) => { set("title")(v); if (pickerOpen && v.length > 0) { ease(); setPickerOpen(false); } }} />
          </Field>
          <Field label={meta.idLabel}>
            <Input value={draft.username} onChangeText={set("username")} placeholder={meta.idPlaceholder} autoCapitalize="none" autoCorrect={false} accessibilityLabel={meta.idLabel} />
          </Field>
          <Field label={meta.secretLabel} hint="Encrypted on this phone before it's saved.">
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Input value={draft.secret} onChangeText={set("secret")} secureTextEntry={!reveal} autoCapitalize="none" autoCorrect={false}
                textContentType="oneTimeCode" accessibilityLabel={meta.secretLabel} style={{ flex: 1, paddingRight: 52 }} />
              <Pressable onPress={() => { tap(); setReveal((r) => !r); }} accessibilityRole="button" accessibilityLabel={reveal ? "Hide secret" : "Show secret"} style={s.eye}>
                <Icon name={reveal ? "eyeOff" : "eye"} size={19} color={c.text3} />
              </Pressable>
            </View>
          </Field>
          <Field label="Notes for your family">
            <Input value={draft.notes} onChangeText={set("notes")} multiline placeholder="Where it is, who to call, what to do first."
              accessibilityLabel="Notes for your family" style={{ minHeight: 120, textAlignVertical: "top", paddingTop: 14 }} />
          </Field>

          <View style={s.release}>
            <View style={{ flex: 1, paddingRight: 16 }}>
              <Txt variant="callout" style={{ fontWeight: "600" }}>Include in emergency release</Txt>
              <Txt variant="footnote" style={{ marginTop: 3, color: c.text2 }}>Your nominee receives this record if your circle releases the vault.</Txt>
            </View>
            <Switch value={!!draft.emergencyEligible} onValueChange={(v) => { thud(); set("emergencyEligible")(v); }}
              accessibilityLabel="Include in emergency release" trackColor={{ true: c.green, false: c.track }} ios_backgroundColor={c.track} />
          </View>

          {error ? (
            <Txt variant="callout" accessibilityLiveRegion="polite" accessibilityRole="alert" style={{ color: c.redInk, fontSize: 14, lineHeight: 20, marginTop: 20 }}>{error}</Txt>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = ({ c }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  grabber: { alignSelf: "center", width: 36, height: 5, borderRadius: 3, backgroundColor: c.textFaint, opacity: 0.5, marginTop: 8 },
  bar: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  barBtn: { minHeight: 44, minWidth: 72, justifyContent: "center", paddingHorizontal: 8 },
  notice: { backgroundColor: c.amberSoft, borderRadius: 14, paddingLeft: 14, paddingRight: 4, paddingVertical: 4, marginBottom: 20, flexDirection: "row", alignItems: "center" },
  noticeBtn: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  typeOption: { flexDirection: "row", alignItems: "center", minHeight: 64, paddingVertical: 10 },
  typeRule: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.hairline },
  typeRow: { flexDirection: "row", alignItems: "center", minHeight: 64, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.hairline },
  eye: { position: "absolute", right: 4, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  release: { flexDirection: "row", alignItems: "center", minHeight: 72, paddingVertical: 14, marginTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.hairline }
});
