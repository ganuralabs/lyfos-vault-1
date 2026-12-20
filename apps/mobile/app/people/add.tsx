// Add a trusted person (keys v2). Step one: name, phone, relation. Step two, on the same route: the invite code,
// shown once, shared through the system share sheet. The code lives only in this screen's state.
import React, { useState } from "react";
import { Alert, Platform, Share, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { Button, Chip, Field, Input, Reveal, Txt, success, tap, warn } from "../../src/ui";
import { useTheme } from "../../src/ThemeContext";
import { radii, type } from "../../src/theme";
import { useSession } from "../../src/SessionContext";
import { ErrorLine, Lead, PeopleScreen, Quiet } from "../../src/components/people/kit";
import { inviteNominee } from "../../src/lib/keys/nomineeStore";
import { RELATIONS, checkPersonForm, balancedRows, codeGroups, firstName, inviteShareMessage, peopleErrorCopy, phoneHint, DEFAULT_COUNTRY_CODE } from "../../src/lib/keys/nomineeView";
import { PREVIEW_CODE, previewOf } from "../../src/lib/keys/nomineePreview";

export default function AddPerson() {
  const { c } = useTheme();
  const params = useLocalSearchParams<{ preview?: string }>();
  const preview = previewOf(params.preview);
  const { session } = useSession();
  const meta = (session?.user?.user_metadata ?? {}) as Record<string, unknown>;
  const ownerName = firstName(String(meta.full_name ?? meta.name ?? ""));

  const [name, setName] = useState(preview === "code" ? "Priya Shah" : "");
  const [phone, setPhone] = useState("");
  const [relation, setRelation] = useState<string>("Spouse");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState<string | null>(preview === "code" ? PREVIEW_CODE : null);
  const [shared, setShared] = useState(false);

  const f = checkPersonForm({ name, phone, relation });
  const hint = phoneHint(phone);
  const who = firstName(name) || "them";

  async function create() {
    if (busy || !f.ok || !f.phone) return;
    setBusy(true); setError("");
    try {
      if (preview) { setCode(PREVIEW_CODE); success(); return; }
      const r = await inviteNominee({ name: f.name, phone: f.phone, relation });
      setCode(r.inviteCode); success();
    } catch (e) { warn(); setError(peopleErrorCopy(e)); }
    finally { setBusy(false); }
  }

  async function shareIt() {
    if (!code) return;
    try {
      const r = await Share.share({ message: inviteShareMessage(code, ownerName) });
      if (r.action === Share.sharedAction) setShared(true);
    } catch { warn(); setError("Couldn't open the share sheet. Try again."); }
  }
  function done() { tap(); if (router.canGoBack()) router.back(); else router.replace("/people" as any); }
  function leave() {
    if (!code || shared) { done(); return; }
    Alert.alert("Leave without sharing?", "The code is shown only once. To invite them again, remove this person and start over.", [
      { text: "Stay", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: done },
    ]);
  }

  if (code) {
    const groups = codeGroups(code);
    return (
      <PeopleScreen secure={!preview} onBack={leave}
        footer={<View style={{ gap: 12 }}>
          <Button label="Share invite" icon="arrowUp" onPress={() => { void shareIt(); }} />
          <Button variant="raised" label="Done" onPress={done} />
        </View>}>
        <Reveal style={{ flex: 1 }}>
          <Txt variant="title" accessibilityRole="header" adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={2}>{`Share this code with ${who}`}</Txt>
          <Lead>Send it any way you like. They enter it in Lyfos to join.</Lead>
          <View accessible accessibilityLabel={`Invite code: ${groups.map((g) => g.split("").join(" ")).join(", ")}`}
            style={[st.codeBox, { backgroundColor: c.surface, borderColor: c.hairline }]}>
            {balancedRows(groups, 3).map((row, r) => (
              <View key={r} style={st.codeRow}>
                {row.map((g, i) => <Text key={i} selectable maxFontSizeMultiplier={1.3} style={[st.code, { color: c.text }]}>{g}</Text>)}
              </View>
            ))}
          </View>
          <Quiet small style={{ marginTop: 16 }}>Keep this code private. It works once.</Quiet>
          <ErrorLine text={error} />
        </Reveal>
      </PeopleScreen>
    );
  }

  return (
    <PeopleScreen
      footer={<Button label="Create invite" busy={busy} busyLabel="Creating…" disabled={!f.ok} onPress={() => { void create(); }} />}>
      <Txt variant="title" accessibilityRole="header">Add a person</Txt>
      <Lead>Someone you trust to receive what you choose to share.</Lead>
      <View style={{ marginTop: 24 }}>
        <Field label="Name">
          <Input value={name} onChangeText={setName} placeholder="Full name" autoCapitalize="words" autoComplete="name" textContentType="name" accessibilityLabel="Name" />
        </Field>
        <Field label="Phone number" hint={hint || "They'll be sent a code to join."}>
          <View style={st.phoneRow}>
            <View style={[st.cc, { backgroundColor: c.raised, borderColor: c.hairline }]} accessible accessibilityLabel="Country code plus 91">
              <Text maxFontSizeMultiplier={1.3} style={[type.body, { color: c.text2 }]}>{DEFAULT_COUNTRY_CODE}</Text>
            </View>
            <Input value={phone} onChangeText={setPhone} placeholder="98765 43210" keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber"
              accessibilityLabel="Phone number" style={{ flex: 1 }} />
          </View>
        </Field>
        <View style={{ marginTop: 4 }}>
          <Text maxFontSizeMultiplier={1.3} style={[type.captionMedium, { color: c.text2, marginBottom: 8 }]}>Who are they to you?</Text>
          <View style={st.chips} accessibilityRole="radiogroup">
            {RELATIONS.map((r) => <Chip key={r} label={r} selected={relation === r} onPress={() => { tap(); setRelation(r); }} />)}
          </View>
        </View>
        <ErrorLine text={error} />
      </View>
    </PeopleScreen>
  );
}

const MONO = Platform.select({ ios: "Menlo", default: "monospace" });
const st = StyleSheet.create({
  phoneRow: { flexDirection: "row", gap: 8, alignItems: "stretch" },
  cc: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radii.control, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", minHeight: 56 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  codeBox: { marginTop: 24, borderRadius: radii.card, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 24, paddingVertical: 24, alignItems: "center", rowGap: 12 },
  codeRow: { flexDirection: "row", justifyContent: "center", columnGap: 16 },
  code: { fontFamily: MONO, fontSize: 22, lineHeight: 28, fontWeight: "600", letterSpacing: 0, fontVariant: ["tabular-nums"] },
});
