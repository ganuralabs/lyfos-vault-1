// Add a document. Three ways in, a name, then the signature moment: the seal
// closes around it. Calm, final, a little ceremonial.

import React, { useEffect, useState } from "react";
import { View, Text, Pressable, Image, ScrollView, TextInput, StyleSheet, KeyboardAvoidingView, Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";

import { useApp } from "../src/AppContext";
import { keysV2Enabled } from "../src/lib/featureFlags";
import { canSaveFirstDocument } from "../src/lib/keys/firstSaveGate";
import { guessMime, saveFromUri } from "../src/lib/keys/docGlue";
import { v2Store, readFileBytes } from "../src/lib/keys/docNative";
import { Icon, IconName } from "../src/icons";
import { Txt, PrimaryButton, tap, thud, success } from "../src/ui";
import { fonts, gutterFor } from "../src/theme";
import { useTheme } from "../src/ThemeContext";
import { Seal, Spinner } from "../src/components/Seal";
import { Glass } from "../src/components/Glass";
import { AreaChips } from "../src/components/vault/AreaChips";
import { DOC_AREA_CHOICES } from "../src/lib/areas";

type Picked = { uri: string; name: string; isImage: boolean; mime?: string };

export default function AddDocument() {
  const { save, vault } = useApp();
  const { c, statusBar } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);
  const [step, setStep] = useState<"choose" | "name" | "seal">("choose");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [title, setTitle] = useState("");
  const [area, setArea] = useState("other");
  const kind = DOC_AREA_CHOICES.find((a) => a.id === area)?.kind ?? "important_document"; // legacy kind, derived from the area
  const [share, setShare] = useState(true);
  const [phase, setPhase] = useState<"working" | "open">("working");
  const [error, setError] = useState("");
  // True from tapping a source until its picker returns. The picker can take a moment to appear; this keeps our
  // own themed screen calm (never a bare white frame) and ignores a second tap.
  const [picking, setPicking] = useState(false);
  const first = vault?.releaseSettings?.mainNominee?.split(" ")[0] as string | undefined;

  const done = (p: Picked | null) => {
    if (!p) return;
    setPicked(p);
    setTitle(p.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/^IMG \d+$/i, "").trim());
    setStep("name");
  };
  async function camera() {
    if (picking) return;
    tap(); setError(""); setPicking(true);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) { setError("Allow the camera in Settings to scan a document."); return; }
      const r = await ImagePicker.launchCameraAsync({ quality: 0.85 });
      if (!r.canceled && r.assets[0]) done({ uri: r.assets[0].uri, name: r.assets[0].fileName ?? "Scan", isImage: true });
    } catch { setError("The camera isn't available here. Try a photo or a file."); }
    finally { setPicking(false); }
  }
  async function photo() {
    if (picking) return;
    tap(); setError(""); setPicking(true);
    try {
      // "current" skips the system's re-encode of the chosen photo, which is what made the picker linger.
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.9, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current });
      if (!r.canceled && r.assets[0]) done({ uri: r.assets[0].uri, name: r.assets[0].fileName ?? "Photo", isImage: true });
    } catch { setError("Couldn't open your photos. Allow access in Settings."); }
    finally { setPicking(false); }
  }
  async function file() {
    if (picking) return;
    tap(); setError(""); setPicking(true);
    try {
      const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      if (!r.canceled && r.assets[0]) {
        const a = r.assets[0];
        done({ uri: a.uri, name: a.name, isImage: (a.mimeType ?? "").startsWith("image/"), mime: a.mimeType ?? undefined });
      }
    } catch { setError("Couldn't open that file."); }
    finally { setPicking(false); }
  }

  async function seal() {
    if (!picked || !title.trim()) return;
    if (keysV2Enabled() && !(await canSaveFirstDocument()).allowed) { router.push("/kit-gate"); return; }
    thud(); setStep("seal"); setPhase("working");
    if (keysV2Enabled()) {
      // v2: encrypt on the phone and store through docStore. Queued rows sync later and count as saved.
      const [r] = await Promise.all([
        saveFromUri(v2Store, readFileBytes, { uri: picked.uri, title: title.trim(), fileName: picked.name, mime: guessMime(picked.name, picked.mime, picked.isImage), kind, area }),
        new Promise((res) => setTimeout(res, 2300))
      ]);
      if (!r.ok) { setStep("name"); setError(r.message); if (r.locked) router.push("/unlock-v2" as any); return; }
      setPhase("open"); success();
      setTimeout(() => router.replace("/(tabs)/home"), 2600);
      return;
    }
    const now = new Date().toISOString();
    const record = {
      id: (globalThis as any).crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2),
      type: kind, title: title.trim(), username: "", secret: "", notes: "",
      emergencyEligible: share, createdAt: now, updatedAt: now,
      attachments: [{ uri: picked.uri, name: picked.name }]
    };
    try {
      await Promise.all([
        save((v) => ({ ...v, items: [record, ...(v.items ?? [])] }), `Added document: ${record.title}`),
        new Promise((r) => setTimeout(r, 2300))
      ]);
      setPhase("open"); success();
      setTimeout(() => router.replace("/(tabs)/home"), 2600);
    } catch {
      setStep("name"); setError("Couldn't save that. Try again.");
    }
  }

  if (step === "seal") {
    return (
      <View style={[st.fill, { backgroundColor: c.night, alignItems: "center", justifyContent: "center" }]}>
        <StatusBar style="light" />
        <View>
          <Seal state={phase === "open" ? "sealed" : "loading"} size={112} scheme="dark" />
          {picked?.isImage ? <Image source={{ uri: picked.uri }} style={st.sealThumb} /> : null}
        </View>
        <Text style={[st.sealTitle, { color: c.nightText }]}>{phase === "open" ? "Sealed." : "Sealing…"}</Text>
        <Text style={[st.sealSub, { color: c.nightText2 }]}>
          {phase === "open" ? `Only you${share && first ? ` and ${first}, when the time comes,` : ""} can open it.` : "Locking it on this phone."}
        </Text>
      </View>
    );
  }

  return (
    <View style={[st.fill, { backgroundColor: c.bg }]}>
      <StatusBar style={statusBar} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={st.fill}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: gutter, paddingBottom: insets.bottom + 24 }}>
          <View style={st.bar}>
            <Pressable hitSlop={12} onPress={() => (step === "name" ? setStep("choose") : router.back())} accessibilityRole="button" accessibilityLabel={step === "name" ? "Back" : "Close"} style={st.barBtn}>
              <Icon name={step === "name" ? "chevronLeft" : "close"} size={22} color={c.text} />
            </Pressable>
          </View>

          {step === "choose" ? (
            <>
              <Txt variant="title1" style={{ marginTop: 6 }} accessibilityRole="header">Add Document</Txt>
              <Txt variant="body" style={{ color: c.text2, marginTop: 2, fontSize: 15 }}>Choose how to bring it in.</Txt>
              <View style={{ gap: 12, marginTop: 36 }}>
                <Way icon="documents" title="Scan with Camera" sub="The clearest way for paper" onPress={camera} big />
                <Way icon="sparkle" title="Choose a Photo" sub="From your library" onPress={photo} />
                <Way icon="cloud" title="Choose a File" sub="PDF or image from Files" onPress={file} />
              </View>
              {error ? <Text style={[st.err, { color: c.redInk }]} accessibilityLiveRegion="polite">{error}</Text> : null}
              <View style={st.note}>
                <Icon name="lock" size={14} color={c.text3} />
                <Txt variant="footnote" style={{ color: c.text3, flex: 1 }}>It is locked on this phone before it goes anywhere.</Txt>
              </View>
            </>
          ) : (
            <>
              <Txt variant="title1" style={{ marginTop: 6 }} accessibilityRole="header">Name it</Txt>
              <View style={[st.preview, { backgroundColor: c.surface, borderColor: c.hairline }]}>
                {picked?.isImage ? <Image source={{ uri: picked.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <Icon name="documents" size={40} color={c.text3} />}
              </View>
              <TextInput value={title} onChangeText={setTitle} placeholder="Document name" placeholderTextColor={c.placeholder} autoFocus={false}
                style={[st.name, { color: c.text, borderColor: c.hairline }]} returnKeyType="done" accessibilityLabel="Document name" />
              <View style={st.kinds}><AreaChips value={area} onChange={setArea} /></View>
              <Pressable onPress={() => { tap(); setShare((s) => !s); }} accessibilityRole="switch" accessibilityState={{ checked: share }}
                style={[st.shareRow, { backgroundColor: c.surface, borderColor: c.hairline }]}>
                <View style={{ flex: 1 }}>
                  <Txt variant="body" style={{ fontWeight: "600", color: c.text }}>{first ? `Goes to ${first}` : "Goes to your nominee"}</Txt>
                  <Txt variant="footnote" style={{ color: c.text2, marginTop: 2 }}>If something happens to you.</Txt>
                </View>
                <View style={[st.sw, { backgroundColor: share ? c.green : c.bgDeep }]}><View style={[st.knob, share && { alignSelf: "flex-end" }]} /></View>
              </Pressable>
            </>
          )}
        </ScrollView>
        {step === "name" ? (
          <View style={[st.footer, { paddingHorizontal: gutter, paddingBottom: Math.max(insets.bottom, 16), backgroundColor: c.bg, borderTopColor: c.hairline }]}>
            {error ? <Text style={[st.err, { color: c.redInk, marginTop: 0, marginBottom: 10 }]}>{error}</Text> : null}
            <PrimaryButton label="Seal it" icon="lock" onPress={seal} disabled={!title.trim()} />
          </View>
        ) : null}
      </KeyboardAvoidingView>
      {picking ? (
        <View style={[StyleSheet.absoluteFill, st.picking, { backgroundColor: c.bg }]} accessibilityLiveRegion="polite" accessibilityLabel="Opening">
          <Spinner size={56} />
          <Txt variant="footnote" style={{ color: c.text3, marginTop: 14 }}>Opening…</Txt>
        </View>
      ) : null}
    </View>
  );
}

function Way({ icon, title, sub, onPress, big }: { icon: IconName; title: string; sub: string; onPress: () => void; big?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}`}
      style={({ pressed }) => [st.way, { backgroundColor: big ? c.inkBtn : c.surface, borderColor: c.hairline, minHeight: big ? 108 : 76 }, pressed && { transform: [{ scale: 0.98 }] }]}>
      <View style={[st.wayIcon, { backgroundColor: big ? "rgba(255,255,255,0.12)" : c.bgDeep }]}><Icon name={icon} size={24} color={big ? c.onInk : c.text} /></View>
      <View style={{ flex: 1 }}>
        <Text style={[st.wayT, { color: big ? c.onInk : c.text, fontSize: big ? 20 : 17 }]}>{title}</Text>
        <Text style={[st.wayS, { color: big ? "rgba(255,255,255,0.6)" : c.text2 }]}>{sub}</Text>
      </View>
      <Icon name="chevronRight" size={18} color={big ? "rgba(255,255,255,0.5)" : c.textFaint} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  bar: { height: 48, justifyContent: "center" },
  barBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginLeft: -10 },
  way: { flexDirection: "row", alignItems: "center", gap: 16, borderRadius: 22, borderWidth: 0, paddingHorizontal: 18 },
  wayIcon: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  wayT: { fontWeight: "600", letterSpacing: -0.4 },
  wayS: { fontSize: 14, marginTop: 2 },
  picking: { alignItems: "center", justifyContent: "center" },
  note: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 28 },
  err: { fontSize: 14, marginTop: 16 },
  footer: { paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  preview: { height: 200, maxHeight: 240, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, marginTop: 20, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  name: { fontSize: 22, fontWeight: "600", letterSpacing: 0.35, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 14, marginTop: 20 },
  kinds: { flexDirection: "row", gap: 8, marginTop: 20, flexWrap: "wrap" },
  kind: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  kindT: { fontSize: 15, fontWeight: "500" },
  shareRow: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: 16, marginTop: 24, minHeight: 68 },
  sw: { width: 52, height: 32, borderRadius: 16, padding: 3, justifyContent: "center" },
  knob: { width: 26, height: 26, borderRadius: 13, backgroundColor: "#fff" },
  sealThumb: { position: "absolute", left: 114 - 22, top: 114 - 22 + 0, width: 0, height: 0 },
  sealTitle: { fontSize: 34, fontWeight: "700", letterSpacing: 0.37, marginTop: 40 },
  sealSub: { fontSize: 17, marginTop: 10, textAlign: "center", maxWidth: 290, lineHeight: 22, letterSpacing: -0.4 }
});
