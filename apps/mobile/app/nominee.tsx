// Nominee. Who receives your documents, and how, in plain words.

import React, { useState } from "react";
import { View, Text, Pressable, ScrollView, TextInput, StyleSheet, KeyboardAvoidingView, Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";

import { useApp } from "../src/AppContext";
import { Icon } from "../src/icons";
import { Txt, PrimaryButton, tap, success } from "../src/ui";
import { fonts, gutterFor } from "../src/theme";
import { useTheme } from "../src/ThemeContext";

type Nominee = { id: string; name: string; phone: string; relation: string; status: "invited" | "joined" };
const RELATIONS = ["Spouse", "Child", "Parent", "Sibling", "Friend"];

export default function NomineeScreen() {
  const { vault, save } = useApp();
  const { c, statusBar } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);
  const list: Nominee[] = (vault?.nominees as Nominee[] | undefined)
    ?? (vault?.releaseSettings?.mainNominee ? [{ id: "legacy", name: vault.releaseSettings.mainNominee, phone: "", relation: "", status: "invited" as const }] : []);
  const [adding, setAdding] = useState(list.length === 0);
  const [name, setName] = useState(""); const [phone, setPhone] = useState(""); const [relation, setRelation] = useState("Spouse");
  const ok = name.trim().length > 1 && phone.replace(/\D/g, "").length >= 10;
  const docs = Array.isArray(vault?.items) ? vault.items.filter((i: any) => i.emergencyEligible !== false).length : 0;
  const first = list[0]?.name.split(" ")[0];

  async function add() {
    if (!ok) return;
    const n: Nominee = { id: Math.random().toString(36).slice(2), name: name.trim(), phone: phone.trim(), relation, status: "invited" };
    await save((v) => {
      const next = [...(v.nominees ?? list), n];
      return { ...v, nominees: next, releaseSettings: { ...(v.releaseSettings ?? {}), mainNominee: next[0].name } };
    }, `Added nominee: ${n.name}`);
    success(); setName(""); setPhone(""); setAdding(false);
  }
  async function remove(id: string) {
    tap();
    await save((v) => {
      const next = (v.nominees ?? list).filter((x: Nominee) => x.id !== id);
      return { ...v, nominees: next, releaseSettings: { ...(v.releaseSettings ?? {}), mainNominee: next[0]?.name ?? "" } };
    }, "Removed nominee");
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={statusBar} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 12, paddingHorizontal: gutter, paddingBottom: insets.bottom + 32 }}>
          <View style={st.bar}>
            <Pressable hitSlop={12} onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close" style={st.barBtn}><Icon name="close" size={22} color={c.text} /></Pressable>
          </View>

          <Txt variant="title1" style={{ marginTop: 6 }} accessibilityRole="header">{list.length ? "Nominee" : "Choose a Nominee"}</Txt>
          <Text style={[st.promise, { color: c.text }]}>
            If something happens to you, {first ? first : "your nominee"} receives {docs === 1 ? "this document" : `these ${docs} documents`}.
          </Text>

          {list.map((n) => (
            <View key={n.id} style={[st.person, { backgroundColor: c.surface, borderColor: c.hairline }]}>
              <View style={[st.avatar, { backgroundColor: c.slip }]}><Text style={[st.avatarT, { color: c.onSlip }]}>{n.name[0]}</Text></View>
              <View style={{ flex: 1, justifyContent: "center" }}>
                <Text style={{ fontSize: 17, lineHeight: 22, fontWeight: "600", letterSpacing: -0.4, color: c.text }}>{n.name}</Text>
                {(n.relation || n.phone) ? <Txt variant="footnote" style={{ color: c.text2, marginTop: 2 }}>{[n.relation, n.phone].filter(Boolean).join(" · ")}</Txt> : null}
              </View>
              <View style={[st.chip, { backgroundColor: n.status === "joined" ? c.greenSoft : c.amberSoft }]}>
                <Text style={[st.chipT, { color: n.status === "joined" ? c.greenInk : c.amberInk }]}>{n.status === "joined" ? "Joined" : "Invited"}</Text>
              </View>
              <Pressable hitSlop={10} onPress={() => remove(n.id)} accessibilityRole="button" accessibilityLabel={`Remove ${n.name}`} style={{ padding: 6 }}><Icon name="close" size={16} color={c.textFaint} /></Pressable>
            </View>
          ))}

          {adding ? (
            <View style={{ marginTop: 28, gap: 14 }}>
              <TextInput value={name} onChangeText={setName} placeholder="Full name" placeholderTextColor={c.placeholder} autoCapitalize="words" textContentType="name" accessibilityLabel="Nominee name" style={[st.input, { color: c.text, backgroundColor: c.surface, borderColor: c.hairline }]} />
              <TextInput value={phone} onChangeText={setPhone} placeholder="Mobile number" placeholderTextColor={c.placeholder} keyboardType="phone-pad" textContentType="telephoneNumber" accessibilityLabel="Nominee mobile number" style={[st.input, { color: c.text, backgroundColor: c.surface, borderColor: c.hairline }]} />
              <View style={st.rels}>
                {RELATIONS.map((r) => (
                  <Pressable key={r} onPress={() => { tap(); setRelation(r); }} accessibilityRole="button" accessibilityState={{ selected: relation === r }}
                    style={[st.rel, { borderColor: c.hairline }, relation === r && { backgroundColor: c.inkBtn, borderColor: c.inkBtn }]}>
                    <Text style={[st.relT, { color: relation === r ? c.onInk : c.text2 }]}>{r}</Text>
                  </Pressable>
                ))}
              </View>
              <PrimaryButton label="Add Nominee" onPress={add} disabled={!ok} />
              <Txt variant="footnote" style={{ color: c.text3 }}>We'll text them an invite to install Lyfos. Nothing is shared until you choose documents.</Txt>
            </View>
          ) : (
            <Pressable onPress={() => { tap(); setAdding(true); }} accessibilityRole="button" style={[st.addRow, { borderColor: c.hairline }]}>
              <Icon name="plus" size={18} color={c.text} /><Text style={[st.addT, { color: c.text }]}>Add Another Nominee</Text>
            </Pressable>
          )}

          <Txt variant="caption" style={{ marginTop: 40, marginBottom: 6 }}>How It Works</Txt>
          {[
            ["We check in with you.", "A gentle reminder now and then, so we know you're well."],
            ["If you stop answering.", "After a long silence and many reminders, we begin. You can stop it by opening the app."],
            [`${first ?? "Your nominee"} confirms.`, "They verify with a code sent to their phone, and only then receive the documents."]
          ].map(([t, s], i) => (
            <View key={i} style={st.step}>
              <View style={[st.num, { borderColor: c.hairline }]}><Text style={[st.numT, { color: c.text2 }]}>{i + 1}</Text></View>
              <View style={{ flex: 1 }}>
                <Txt variant="body" style={{ fontWeight: "600", color: c.text }}>{t}</Txt>
                <Txt variant="footnote" style={{ color: c.text2, marginTop: 2 }}>{s}</Txt>
              </View>
            </View>
          ))}
          <View style={[st.note, { backgroundColor: c.greenSoft }]}>
            <Icon name="lock" size={16} color={c.greenInk} />
            <Txt variant="footnote" style={{ color: c.greenInk, flex: 1 }}>We can't read your documents, and neither can anyone at Lyfos. Only {first ?? "your nominee"} can open them.</Txt>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const st = StyleSheet.create({
  bar: { height: 48, justifyContent: "center" },
  barBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginLeft: -10 },
  promise: { fontSize: 20, lineHeight: 26, fontWeight: "500", marginTop: 10, letterSpacing: -0.45 },
  person: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 22, borderWidth: 0, padding: 14, marginTop: 24, minHeight: 72 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  avatarT: { fontSize: 20, fontWeight: "600" },
  chip: { paddingHorizontal: 10, minHeight: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  chipT: { fontSize: 12, fontWeight: "600" },
  input: { minHeight: 56, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 18, fontSize: 17 },
  rels: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  rel: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  relT: { fontSize: 15, fontWeight: "500" },
  addRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 52, borderRadius: 26, borderWidth: 1, marginTop: 16, borderStyle: "dashed" },
  addT: { fontSize: 16, fontWeight: "500" },
  step: { flexDirection: "row", gap: 14, marginTop: 16 },
  num: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, alignItems: "center", justifyContent: "center", marginTop: 2 },
  numT: { fontSize: 13, fontWeight: "600" },
  note: { flexDirection: "row", gap: 10, alignItems: "flex-start", borderRadius: 16, padding: 16, marginTop: 28 }
});
