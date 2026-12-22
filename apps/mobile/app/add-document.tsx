// Add a document. Three ways in, a name, then the signature moment: the seal
// closes around it. Calm, final, a little ceremonial.

import React, { useRef, useState } from "react";
import { View, Text, Pressable, Image, ScrollView, StyleSheet, KeyboardAvoidingView, Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";

import { useApp } from "../src/AppContext";
import { keysV2Enabled } from "../src/lib/featureFlags";
import { canSaveFirstDocument } from "../src/lib/keys/firstSaveGate";
import { guessMime, saveFromUri } from "../src/lib/keys/docGlue";
import { v2Store, readFileBytes } from "../src/lib/keys/docNative";
import { Icon, IconName } from "../src/icons";
import { Button, Field, Group, Input, Press, ToggleRow, Txt, tap, thud } from "../src/ui";
import { fontCaps, gutterFor, layout, radii, type } from "../src/theme";
import { add } from "../src/lib/screenCopy";
import { useTheme } from "../src/ThemeContext";
import { Seal, Spinner } from "../src/components/Seal";
import { AreaGrid } from "../src/components/vault/AreaGrid";
import { DOC_AREA_CHOICES } from "../src/lib/areas";

type Picked = { uri: string; name: string; isImage: boolean; mime?: string };

export default function AddDocument() {
  const { save, vault } = useApp();
  const { c, statusBar, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();   // fontScale in keys: re-lay out on a live text-size change
  const gutter = gutterFor(width);
  const [step, setStep] = useState<"choose" | "name" | "seal">("choose");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [title, setTitle] = useState("");
  const params = useLocalSearchParams<{ area?: string }>();
  const [area, setArea] = useState(typeof params.area === "string" && params.area ? params.area : "other");
  const kind = DOC_AREA_CHOICES.find((a) => a.id === area)?.kind ?? "important_document"; // legacy kind, derived from the area
  // Sharing with trusted people is off until the person turns it on.
  const [share, setShare] = useState(false);
  const [phase, setPhase] = useState<"working" | "open">("working");
  const [error, setError] = useState("");
  // True from tapping a source until its picker returns. The picker can take a moment to appear; this keeps our
  // own themed screen calm (never a bare white frame) and ignores a second tap.
  const [picking, setPicking] = useState(false);
  const first = vault?.releaseSettings?.mainNominee?.split(" ")[0] as string | undefined;
  const [gating, setGating] = useState(false);
  const handedOff = useRef(false);
  const goHome = () => { if (handedOff.current) return; handedOff.current = true; setTimeout(() => router.replace("/(tabs)/home"), 600); };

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
    if (!picked || !title.trim() || gating) return;
    if (keysV2Enabled()) {
      setGating(true);
      const gate = await canSaveFirstDocument();
      setGating(false);
      if (!gate.allowed) { router.push("/kit-gate"); return; }
    }
    thud(); setStep("seal"); setPhase("working");
    if (keysV2Enabled()) {
      // v2: encrypt on the phone and store through docStore. Queued rows sync later and count as saved.
      const [r] = await Promise.all([
        saveFromUri(v2Store, readFileBytes, { uri: picked.uri, title: title.trim(), fileName: picked.name, mime: guessMime(picked.name, picked.mime, picked.isImage), kind, area }),
        new Promise((res) => setTimeout(res, 1200))
      ]);
      if (!r.ok) { setStep("name"); setError(r.message); if (r.locked) router.push("/unlock-v2" as any); return; }
      setPhase("open"); // the ring plays its sealing sequence (and the success haptic), then hands off to home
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
        new Promise((r) => setTimeout(r, 1200))
      ]);
      setPhase("open");
    } catch {
      setStep("name"); setError("Couldn't save that. Try again.");
    }
  }

  if (step === "seal") {
    return (
      <View style={[st.fill, { backgroundColor: c.bg, alignItems: "center", justifyContent: "center", paddingHorizontal: gutter }]}>
        <StatusBar style={statusBar} />
        <Seal state={phase === "open" ? "sealed" : "loading"} size={112} onDone={phase === "open" ? goHome : undefined} />
        <Txt variant="title" style={{ marginTop: 32, textAlign: "center" }} accessibilityRole="header" accessibilityLiveRegion="polite">{phase === "open" ? add.sealed : add.sealing}</Txt>
        <Txt variant="body" style={{ color: c.text2, marginTop: 8, textAlign: "center", maxWidth: 300 }}>
          {phase === "open" ? `Only you${share && first ? ` and ${first}, when the time comes,` : ""} can open it.` : "Locking it on this phone."}
        </Txt>
      </View>
    );
  }

  const inkSub = isDark ? "rgba(11,11,10,0.70)" : "rgba(244,243,240,0.70)";

  return (
    <View style={[st.fill, { backgroundColor: c.bg }]}>
      <StatusBar style={statusBar} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={st.fill}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: gutter, paddingBottom: layout.fabScrollPad }}>
          <View style={st.bar}>
            <Pressable hitSlop={8} onPress={() => (step === "name" ? setStep("choose") : router.back())} accessibilityRole="button" accessibilityLabel={step === "name" ? "Back" : "Close"} style={st.barBtn}>
              <Icon name={step === "name" ? "chevronLeft" : "close"} size={24} color={c.text} />
            </Pressable>
          </View>

          {step === "choose" ? (
            <>
              <Txt variant="title" style={{ marginTop: 8 }} accessibilityRole="header">{add.title}</Txt>
              <Txt variant="body" style={{ color: c.text2, marginTop: 4 }}>{add.chooseSub}</Txt>
              <View style={{ gap: 12, marginTop: 32 }}>
                <Way icon="camera" title={add.camera} sub={add.cameraSub} onPress={camera} ink inkSub={inkSub} />
                <Way icon="image" title={add.photo} sub={add.photoSub} onPress={photo} />
                <Way icon="documents" title={add.file} sub={add.fileSub} onPress={file} />
              </View>
              {error ? <Txt variant="caption" style={{ color: c.danger, marginTop: 16 }} accessibilityLiveRegion="polite">{error}</Txt> : null}
              <View style={st.note}>
                <Icon name="lock" size={16} color={c.text3} />
                <Txt variant="caption" style={{ flex: 1, marginLeft: 8 }}>It is locked on this phone before it goes anywhere.</Txt>
              </View>
            </>
          ) : (
            <>
              <Txt key={`t${fontScale}`} variant="title" numberOfLines={undefined} style={{ marginTop: 8, paddingBottom: 4, flexShrink: 1 }} accessibilityRole="header">{add.nameTitle}</Txt>
              <View style={[st.preview, { backgroundColor: c.surface, borderColor: c.hairline }]}>
                {picked?.isImage ? <Image source={{ uri: picked.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <Icon name="documents" size={40} color={c.text3} />}
              </View>
              {picked ? <Txt key={`n${fontScale}`} variant="caption" numberOfLines={2} style={{ marginTop: 8, paddingBottom: 4 }}>{picked.name}</Txt> : null}
              <View style={{ marginTop: 24 }}>
                <Field label={add.nameLabel}>
                  <Input value={title} onChangeText={setTitle} placeholder={add.namePlaceholder} returnKeyType="done" accessibilityLabel={add.namePlaceholder} />
                </Field>
              </View>
              <Txt variant="captionMedium" accessibilityRole="header" style={{ marginBottom: 8 }}>{add.areaLabel}</Txt>
              <AreaGrid value={area} onChange={setArea} />
              <Group key={`g${fontScale}`} style={{ marginTop: 24 }}>
                <ToggleRow title={add.shareTitle} subtitle={add.shareSub} wrap value={share} onValueChange={setShare} />
              </Group>
            </>
          )}
        </ScrollView>
        {step === "name" ? (
          <View key={`f${fontScale}`} style={[st.footer, { paddingHorizontal: gutter, paddingBottom: insets.bottom + layout.bottomInset, backgroundColor: c.bg, borderTopColor: c.hairline }]}>
            {error ? <Txt variant="caption" style={{ color: c.danger, marginBottom: 8 }} accessibilityLiveRegion="polite">{error}</Txt> : null}
            <Button variant="seal" label={add.seal} icon="lock" busy={gating} onPress={seal} disabled={!title.trim()} />
          </View>
        ) : null}
      </KeyboardAvoidingView>
      {/* Content scrolls under the clock: a scrim in the page colour, as tall as the safe area, fading out over 16 pt. */}
      <LinearGradient
        pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        colors={[c.bg, c.bg, c.scrimClear]}
        locations={[0, insets.top / (insets.top + 16), 1]}
        style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top + 16 }}
      />
      {picking ? (
        <View style={[StyleSheet.absoluteFill, st.picking, { backgroundColor: c.bg }]} accessibilityLiveRegion="polite" accessibilityLabel={add.opening}>
          <Spinner size={56} />
          <Txt variant="caption" style={{ marginTop: 16 }}>{add.opening}</Txt>
        </View>
      ) : null}
    </View>
  );
}

/** One way in. The first (camera) is the ink card: ink fill with onInk text, legible in both schemes. */
function Way({ icon, title, sub, onPress, ink, inkSub }: { icon: IconName; title: string; sub: string; onPress: () => void; ink?: boolean; inkSub?: string }) {
  const { c } = useTheme();
  const fg = ink ? c.onInk : c.text;
  const fg2 = ink ? inkSub! : c.text3;
  return (
    <Press onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}`}
      pressedStyle={ink ? undefined : { backgroundColor: c.raised }}
      style={[st.way, ink ? { backgroundColor: c.ink } : { backgroundColor: c.surface, borderColor: c.hairline, borderWidth: StyleSheet.hairlineWidth }, { minHeight: ink ? 96 : 76 }]}>
      <Icon name={icon} size={24} color={ink ? c.onInk : c.text2} />
      <View style={{ flex: 1, marginLeft: 16 }}>
        <Text maxFontSizeMultiplier={fontCaps.body} style={[type.bodyMedium, { color: fg }]}>{title}</Text>
        <Text maxFontSizeMultiplier={fontCaps.body} style={[type.caption, { color: fg2, marginTop: 2 }]}>{sub}</Text>
      </View>
      <Icon name="chevronRight" size={20} color={ink ? inkSub! : c.faint} />
    </Press>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  bar: { height: layout.header, justifyContent: "center" },
  barBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginLeft: -10 },
  way: { flexDirection: "row", alignItems: "center", borderRadius: radii.card, paddingHorizontal: 20 },
  picking: { alignItems: "center", justifyContent: "center" },
  note: { flexDirection: "row", alignItems: "center", marginTop: 32 },
  footer: { paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  preview: { height: 200, borderRadius: radii.card, borderWidth: StyleSheet.hairlineWidth, marginTop: 24, overflow: "hidden", alignItems: "center", justifyContent: "center" }
});
