// Edit details of a v2 document: rename and/or move to another area. Saved as a new version
// (the file itself is unchanged; old versions stay). Same look as the Name It step of Add Document.

import React, { useEffect, useState } from "react";
import { Alert, View, Text, Pressable, ScrollView, TextInput, StyleSheet, KeyboardAvoidingView, Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router, useLocalSearchParams } from "expo-router";

import { listV2Items, renameFromUi } from "../src/lib/keys/docGlue";
import { v2Store } from "../src/lib/keys/docNative";
import { Icon } from "../src/icons";
import { Txt, PrimaryButton, success } from "../src/ui";
import { gutterFor } from "../src/theme";
import { useTheme } from "../src/ThemeContext";
import { AreaChips } from "../src/components/vault/AreaChips";
import { startBackgroundRename } from "../src/lib/keys/renameOverlay";
import { normalizeArea } from "../src/lib/keys/docAreas";

export default function EditDocument() {
  const { docId } = useLocalSearchParams<{ docId: string }>();
  const { c, statusBar } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);
  const [ready, setReady] = useState(false);
  const [missing, setMissing] = useState(false);
  const [title, setTitle] = useState("");
  const [area, setArea] = useState("other");
  const [orig, setOrig] = useState({ title: "", area: "other" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    listV2Items(v2Store).then((l) => {
      if (!live) return;
      const d = l.find((x) => x.id === docId);
      if (!d) { setMissing(true); return; }
      const a = normalizeArea(d.area);
      setTitle(d.title); setArea(a); setOrig({ title: d.title, area: a }); setReady(true);
    }).catch((e) => {
      if (!live) return;
      if ((e as any)?.name === "VaultLockedError") router.replace("/unlock-v2" as any); else setMissing(true);
    });
    return () => { live = false; };
  }, [docId]);

  const changed = title.trim() !== orig.title || area !== orig.area;
  async function save() {
    if (busy || !changed || !title.trim()) return;
    setBusy(true); setError("");
    // Re-sealing the file takes a few seconds, so it runs in the background: the lists show the new name at
    // once (renameOverlay) and we close now. A failure comes back as an alert and the list reverts.
    const docIdStr = String(docId), newTitle = title.trim();
    success();
    router.back();
    void startBackgroundRename(
      async (i) => {
        const r = await renameFromUi(v2Store, { docId: i.docId, title: i.title, area: i.area });
        if (!r.ok) throw Object.assign(new Error(r.message), { locked: r.locked });
      },
      { docId: docIdStr, title: newTitle, area },
      (e) => {
        const locked = !!(e as any)?.locked;
        Alert.alert("Couldn't save the new name", (e as Error)?.message || "Try again.", locked ? [{ text: "Unlock", onPress: () => router.push("/unlock-v2" as any) }, { text: "Not now", style: "cancel" }] : [{ text: "OK" }]);
      }
    );
  }

  return (
    <View style={[st.fill, { backgroundColor: c.bg }]}>
      <StatusBar style={statusBar} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={st.fill}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: gutter, paddingBottom: insets.bottom + 24 }}>
          <View style={st.bar}>
            <Pressable hitSlop={12} onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close" style={st.barBtn}>
              <Icon name="close" size={22} color={c.text} />
            </Pressable>
          </View>
          <Txt variant="title1" style={{ marginTop: 6 }} accessibilityRole="header">Edit Details</Txt>
          {missing ? (
            <Txt variant="body" style={{ color: c.text2, marginTop: 16 }} accessibilityLiveRegion="polite">We couldn't find that document.</Txt>
          ) : ready ? (
            <>
              <TextInput value={title} onChangeText={setTitle} placeholder="Document name" placeholderTextColor={c.placeholder}
                style={[st.name, { color: c.text, borderColor: c.hairline }]} returnKeyType="done" accessibilityLabel="Document name" />
              <View style={st.kinds}><AreaChips value={area} onChange={setArea} /></View>
              <Txt variant="footnote" style={{ color: c.text3, marginTop: 20 }}>The file stays the same. Earlier versions are kept.</Txt>
              {error ? <Text style={[st.err, { color: c.redInk }]} accessibilityLiveRegion="polite">{error}</Text> : null}
              <PrimaryButton label={busy ? "Saving…" : "Save"} onPress={save} disabled={busy || !changed || !title.trim()} style={{ marginTop: 28 }} />
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  bar: { height: 48, justifyContent: "center" },
  barBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginLeft: -10 },
  name: { fontSize: 22, fontWeight: "600", letterSpacing: 0.35, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 14, marginTop: 20 },
  kinds: { flexDirection: "row", gap: 8, marginTop: 20, flexWrap: "wrap" },
  err: { fontSize: 14, marginTop: 16 },
});
