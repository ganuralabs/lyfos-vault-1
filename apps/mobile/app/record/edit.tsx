// Add / edit record — a modal sheet. Pick what it is, then three
// fields whose labels adapt to the type. Nothing more.

import React, { useMemo, useState } from "react";
import { View, Text, ScrollView, StyleSheet, Pressable, KeyboardAvoidingView, Platform, Alert, Switch, LayoutAnimation } from "react-native";
import { StatusBar } from "expo-status-bar";
import { router, useLocalSearchParams } from "expo-router";

import { useApp } from "../../src/AppContext";
import { AREAS, areaForType, TYPE_META, TYPE_ICON } from "../../src/lib/areas";
import { Icon } from "../../src/icons";
import { Field, Input, tap, success, thud } from "../../src/ui";
import { colors, fonts, type, radii } from "../../src/theme";

export default function EditRecord() {
  const params = useLocalSearchParams<{ id?: string; type?: string; title?: string }>();
  const { vault, save, entitlements } = useApp();
  const existing = useMemo(() => (vault?.items ?? []).find((i: any) => i.id === params.id), [vault, params.id]);
  const [draft, setDraft] = useState<any>(() => existing ?? {
    title: params.title ? decodeURIComponent(params.title) : "",
    type: params.type ?? "bank_account",
    username: "", secret: "", notes: "", emergencyEligible: true, attachments: []
  });
  const [reveal, setReveal] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(() => !existing && !params.type);
  const [busy, setBusy] = useState(false);
  const meta = TYPE_META[draft.type] ?? TYPE_META.important_document;
  const set = (k: string) => (v: any) => setDraft((d: any) => ({ ...d, [k]: v }));
  const canSave = String(draft.title ?? "").trim().length > 0 && !busy;

  async function commit() {
    if (!canSave) return;
    const items = vault?.items ?? [];
    if (!existing && Number.isFinite(entitlements.vaultItemLimit) && items.length >= entitlements.vaultItemLimit) {
      Alert.alert("Your free vault is full", `The Free plan keeps ${entitlements.vaultItemLimit} records. Upgrade to Vault for unlimited records and the release service.`, [
        { text: "Not now", style: "cancel" }, { text: "See plans", onPress: () => { router.back(); router.push("/settings"); } }
      ]);
      return;
    }
    setBusy(true);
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
      Alert.alert("Couldn't save", e?.message ?? "Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style="light" />
      <View style={s.grabber} />
      <View style={s.bar}>
        <Pressable hitSlop={12} onPress={() => { tap(); router.back(); }}><Text style={s.cancel}>Cancel</Text></Pressable>
        <Text style={s.barTitle}>{existing ? "Edit record" : "New record"}</Text>
        <Pressable hitSlop={12} disabled={!canSave} onPress={commit}>
          <Text style={[s.save, !canSave && { opacity: 0.3 }]}>{busy ? "Saving…" : "Save"}</Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {pickerOpen ? (
            <>
              <Text style={s.q}>What is it?</Text>
              <View style={s.grid}>
                {AREAS.flatMap((a) => a.types.map((t) => ({ t, a }))).map(({ t, a }) => {
                  const on = draft.type === t;
                  return (
                    <Pressable key={t} onPress={() => { tap(); set("type")(t); if (existing || draft.title) setPickerOpen(false); }}
                      style={({ pressed }) => [s.tile, on && s.tileOn, pressed && !on && { backgroundColor: colors.bgDeep }]}>
                      <Icon name={TYPE_ICON[t] ?? a.icon} size={20} color={on ? "#fff" : colors.text} />
                      <Text style={[s.tileText, on && { color: "#fff" }]} numberOfLines={1}>{TYPE_META[t].label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : (
            <Pressable onPress={() => { tap(); LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setPickerOpen(true); }} style={({ pressed }) => [s.typeRow, pressed && { opacity: 0.7 }]}>
              <View style={s.typeIcon}><Icon name={TYPE_ICON[draft.type] ?? areaForType(draft.type).icon} size={18} color={colors.text} /></View>
              <View style={{ flex: 1 }}>
                <Text style={s.typeRowKicker}>{areaForType(draft.type).label}</Text>
                <Text style={s.typeRowLabel}>{meta.label}</Text>
              </View>
              <Text style={s.change}>Change</Text>
            </Pressable>
          )}

          <View style={{ height: 22 }} />
          <Field label="Name">
            <Input value={draft.title} onChangeText={(v: string) => { set("title")(v); if (pickerOpen && v.length > 0) { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setPickerOpen(false); } }} placeholder={meta.titlePlaceholder} returnKeyType="next" />
          </Field>
          <Field label={meta.idLabel}>
            <Input value={draft.username} onChangeText={set("username")} placeholder={meta.idPlaceholder} autoCapitalize="none" autoCorrect={false} />
          </Field>
          <Field label={meta.secretLabel} hint="Encrypted on this phone before it's saved.">
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Input value={draft.secret} onChangeText={set("secret")} secureTextEntry={!reveal} autoCapitalize="none" autoCorrect={false}
                textContentType="oneTimeCode" style={{ flex: 1, paddingRight: 48 }} />
              <Pressable hitSlop={8} onPress={() => { tap(); setReveal((r) => !r); }} style={s.eye}>
                <Icon name={reveal ? "eyeOff" : "eye"} size={19} color={colors.text3} />
              </Pressable>
            </View>
          </Field>
          <Field label="Notes for your family">
            <Input value={draft.notes} onChangeText={set("notes")} multiline placeholder="Where it is, who to call, what to do first…"
              style={{ minHeight: 120, textAlignVertical: "top", paddingTop: 14 }} />
          </Field>

          <View style={s.release}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={s.releaseTitle}>Include in emergency release</Text>
              <Text style={s.releaseBody}>Your nominee receives this record if your circle releases the vault.</Text>
            </View>
            <Switch value={!!draft.emergencyEligible} onValueChange={(v) => { thud(); set("emergencyEligible")(v); }}
              trackColor={{ true: colors.green, false: colors.bgDeep }} ios_backgroundColor={colors.bgDeep} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  grabber: { alignSelf: "center", width: 36, height: 5, borderRadius: 3, backgroundColor: "rgba(23,21,15,0.16)", marginTop: 8 },
  bar: { height: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20 },
  cancel: { fontSize: 16, color: colors.text2, letterSpacing: -0.3 },
  barTitle: { fontSize: 16, fontWeight: "600", color: colors.text, letterSpacing: -0.3 },
  save: { fontSize: 16, fontWeight: "700", color: colors.green, letterSpacing: -0.3 },
  q: { ...type.title2, color: colors.text, marginBottom: 14 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { width: "31.8%", height: 78, borderRadius: 16, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 6 },
  tileOn: { backgroundColor: colors.inkBtn, borderColor: colors.inkBtn },
  tileText: { fontSize: 13, fontWeight: "500", color: colors.text, letterSpacing: -0.1 },
  typeRow: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radii.lg, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline },
  typeIcon: { width: 38, height: 38, borderRadius: 11, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", marginRight: 12 },
  typeRowKicker: { fontSize: 12, fontWeight: "600", color: colors.text3, letterSpacing: 0.2 },
  typeRowLabel: { fontSize: 16, fontWeight: "500", color: colors.text, letterSpacing: -0.3, marginTop: 1 },
  change: { fontSize: 15, fontWeight: "600", color: colors.green, letterSpacing: -0.2 },
  typeGroup: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  type: { flexDirection: "row", alignItems: "center", gap: 7, height: 38, paddingHorizontal: 13, borderRadius: 19, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline },
  typeOn: { backgroundColor: colors.inkBtn, borderColor: colors.inkBtn },
  typeText: { fontSize: 14, fontWeight: "500", color: colors.text, letterSpacing: -0.15 },
  eye: { position: "absolute", right: 6, width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  release: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radii.lg, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, marginTop: 4 },
  releaseTitle: { fontSize: 15, fontWeight: "600", color: colors.text, letterSpacing: -0.25 },
  releaseBody: { fontSize: 13, lineHeight: 18, color: colors.text2, marginTop: 3 }
});
