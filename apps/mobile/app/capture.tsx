// Capture — paste a note (or attach a photo), let a regex extractor propose a
// draft, and save it as a record only when you say so. No OCR on mobile in
// v1: a photo is kept as an attachment, the text is what gets read.

import React, { useState } from "react";
import { ScrollView, View, Pressable, Alert, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";

import { Screen, NavBar, Txt, Input, PrimaryButton, StatusPill, success, tap } from "../src/ui";
import { Icon } from "../src/icons";
import { useApp } from "../src/AppContext";
import { useSession } from "../src/SessionContext";
import { keysV2Enabled } from "../src/lib/featureFlags";
import { canSaveFirstDocument } from "../src/lib/keys/firstSaveGate";
import { guessMime, saveBytes, saveFromUri } from "../src/lib/keys/docGlue";
import { v2Store, readFileBytes } from "../src/lib/keys/docNative";
import { analyzeMessyInput } from "../src/lib/extract";
import { areaForType, TYPE_META } from "../src/lib/areas";
import { AreaMark } from "../src/components/vault/AreaMark";
import { AreaChips } from "../src/components/vault/AreaChips";
import { DOC_AREA_CHOICES } from "../src/lib/areas";
import { gutterFor } from "../src/theme";
import { useTheme } from "../src/ThemeContext";

export default function CaptureScreen() {
  const { vault, save } = useApp();
  const { entitlements } = useSession();
  const { c, statusBar } = useTheme();
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [areaPick, setAreaPick] = useState<string | null>(null); // v2: the person's own choice, else inferred from the draft
  const [attachment, setAttachment] = useState<{ uri: string; name: string } | null>(null);

  async function pickAttachment() {
    tap();
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.9 });
      if (!res.canceled && res.assets?.[0]) {
        const a = res.assets[0];
        setAttachment({ uri: a.uri, name: a.fileName ?? `capture-${Date.now()}.jpg` });
      }
    } catch {
      setError("Couldn't open your photos. Allow access to Photos in Settings, then try again.");
    }
  }

  function structure() {
    if (!text.trim()) return;
    tap();
    setError("");
    setDraft(analyzeMessyInput(text));
    setAreaPick(null);
  }

  async function saveDraft() {
    if (!draft) return;
    if (Number.isFinite(entitlements.vaultItemLimit) && (vault?.items ?? []).length >= entitlements.vaultItemLimit) {
      Alert.alert("Your free vault is full", `You've used all ${entitlements.vaultItemLimit} free records. Unlock Lyfos Vault to keep adding.`, [
        { text: "Not now", style: "cancel" }, { text: "See plans", onPress: () => router.push("/settings") }
      ]);
      return;
    }
    if (keysV2Enabled() && !(await canSaveFirstDocument()).allowed) { router.push("/kit-gate"); return; }
    setBusy(true);
    setError("");
    if (keysV2Enabled()) {
      // v2: save the photo (or the pasted note as text) encrypted through docStore.
      const title = String(draft.title ?? "").trim() || "Captured note";
      const areaId = areaPick ?? areaForType(String(draft.type ?? "")).id;
      const kind = DOC_AREA_CHOICES.find((a) => a.id === areaId)?.kind ?? String(draft.type ?? "important_document");
      const r = attachment
        ? await saveFromUri(v2Store, readFileBytes, { uri: attachment.uri, title, fileName: attachment.name, mime: guessMime(attachment.name, null, true), kind, area: areaId })
        : await saveBytes(v2Store, { title, fileName: "note.txt", mime: "text/plain", kind, area: areaId, bytes: new TextEncoder().encode(text) });
      setBusy(false);
      if (!r.ok) { setError(r.message); if (r.locked) router.push("/unlock-v2" as any); return; }
      success();
      router.replace("/(tabs)/home");
      return;
    }
    try {
      const id = (globalThis as any).crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
      const now = new Date().toISOString();
      const record = {
        id, ...draft, createdAt: now, updatedAt: now,
        attachments: attachment ? [{
          id: (globalThis as any).crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2),
          name: attachment.name, type: "image/*", size: 0, dataUrl: attachment.uri
        }] : []
      };
      await save((v) => ({ ...v, items: [record, ...(v.items ?? [])] }), `Captured record: ${record.title}`);
      success();
      router.replace("/(tabs)/vault");
    } catch (e: any) {
      setError(e?.message ? `Couldn't save: ${e.message}` : "Couldn't save this record. Your other records are safe. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const meta = draft ? (TYPE_META[draft.type] ?? TYPE_META.important_document) : null;
  const area = draft ? areaForType(draft.type) : null;
  const found = draft ? (draft.extractedFields?.length ?? 0) > 0 : false;

  return (
    <Screen>
      <StatusBar style={statusBar} />
      <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
        <NavBar />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 8, paddingBottom: 96 }} showsVerticalScrollIndicator={false}>
          <Txt variant="title1" accessibilityRole="header">Drop in the mess.</Txt>
          <Txt variant="italic" style={{ marginTop: 8, color: c.text2 }}>
            Paste a note or attach a photo. We propose a draft; you decide what becomes a record.
          </Txt>

          <View style={{ marginTop: 24 }}>
            <Input
              value={text}
              onChangeText={(v: string) => { setText(v); if (draft) setDraft(null); setError(""); }}
              multiline
              accessibilityLabel="Note to read"
              placeholder="HDFC salary account ending 5678, IFSC HDFC0001234, nominee Priya, login details in the blue notebook."
              style={{ minHeight: 148, textAlignVertical: "top", paddingTop: 14 }}
            />
          </View>

          <Pressable onPress={pickAttachment} accessibilityRole="button" accessibilityLabel={attachment ? `Photo attached: ${attachment.name}. Choose another.` : "Attach a photo"}
            style={({ pressed }) => [{ minHeight: 44, flexDirection: "row", alignItems: "center", marginTop: 8 }, pressed && { opacity: 0.5 }]}>
            <Icon name={attachment ? "check" : "plus"} size={17} color={attachment ? c.greenInk : c.text2} />
            <Txt variant="callout" numberOfLines={1} style={{ marginLeft: 8, color: attachment ? c.greenInk : c.text2, flexShrink: 1 }}>
              {attachment ? `Attached · ${attachment.name}` : "Attach a photo"}
            </Txt>
          </Pressable>

          <View style={{ marginTop: 16 }}>
            <PrimaryButton onPress={structure} disabled={!text.trim()} label="Structure this" />
          </View>

          {draft && meta && area ? (
            <View style={{ marginTop: 40 }} accessibilityLiveRegion="polite">
              <View style={{ height: 0.5, backgroundColor: c.hairline, marginBottom: 24 }} />
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <AreaMark areaId={area.id} size={28} />
                <Txt variant="caption" style={{ marginLeft: 10, flexShrink: 1 }}>{area.label} · {meta.label}</Txt>
              </View>
              {keysV2Enabled() ? (
                <View style={{ marginTop: 16 }}><AreaChips value={areaPick ?? area.id} onChange={setAreaPick} /></View>
              ) : null}
              <Txt variant="title2" style={{ marginTop: 14 }}>{draft.title}</Txt>
              <View style={{ marginTop: 10 }}>
                <StatusPill label={draft.emergencyEligible ? "Shared on release" : "Private"} tone={draft.emergencyEligible ? "green" : "neutral"} />
              </View>

              <View style={{ marginTop: 20 }}>
                <DraftRow label={meta.idLabel} value={draft.username || "Not found"} dim={!draft.username} />
                <DraftRow label={meta.secretLabel} value={draft.secret ? "Found, kept hidden" : "Not found"} dim={!draft.secret} />
                {draft.bankDetails ? <DraftRow label="Bank details" value={draft.bankDetails} /> : null}
                {draft.extractedFields?.filter((f: any) => ["Amount", "Phone"].includes(f.label)).map((f: any) => (
                  <DraftRow key={f.label} label={f.label} value={f.value} />
                ))}
              </View>
              {!found ? (
                <Txt variant="footnote" style={{ color: c.text3, marginTop: 12 }}>
                  We couldn't pick out an identifier, so your note will be saved as written. You can edit it afterwards.
                </Txt>
              ) : null}

              <View style={{ marginTop: 24 }}>
                <PrimaryButton onPress={saveDraft} busy={busy} label="Save as protected record" />
              </View>
              <Txt variant="footnote" style={{ marginTop: 10, textAlign: "center", color: c.text3 }}>
                Lyfos never saves anything without your confirmation.
              </Txt>
            </View>
          ) : null}

          {error ? (
            <Txt variant="callout" accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: c.redInk, fontSize: 14, lineHeight: 20, marginTop: 20 }}>{error}</Txt>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

function DraftRow({ label, value, dim }: { label: string; value: string; dim?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ minHeight: 52, paddingVertical: 10, borderBottomWidth: 0.5, borderBottomColor: c.hairline, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <Txt variant="label" style={{ color: c.text3, flexShrink: 1, marginRight: 12 }}>{label}</Txt>
      <Txt variant="callout" style={{ flexShrink: 1, textAlign: "right", color: dim ? c.text3 : c.text, fontVariant: ["tabular-nums"] }}>{value}</Txt>
    </View>
  );
}
