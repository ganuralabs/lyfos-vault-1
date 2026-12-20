// Restore (KEY-DESIGN-v2): the other half of the printed Recovery Page. Scan its QR code, or type the
// 24 words. Nothing is saved or sent from here except the call to keyService.restoreFromPhrase.
// `loadKitBlob` supplies the sealed kit (from the server) in the real flow; the preview route has none.

import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, ScrollView, StyleSheet, Pressable, useWindowDimensions, Animated, Linking, KeyboardAvoidingView, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router, useLocalSearchParams } from "expo-router";
import { BlurView } from "expo-blur";
import { CameraView, useCameraPermissions } from "expo-camera";

import { Icon } from "../src/icons";
import { Seal } from "../src/components/Seal";
import { Button, Input, Txt, tap, success, warn, useReducedMotion } from "../src/ui";
import { gutterFor, tabular } from "../src/theme";
import { restore as copy, vaultChoice } from "../src/lib/screenCopy";
import { useTheme } from "../src/ThemeContext";
import { useSecureScreen } from "../src/lib/useSecureScreen";
import { parseKitQr, validatePhrase, KIT_WORDS } from "../src/lib/keys/kitQr";
import { restoreFromPhrase } from "../src/lib/keys/keyService";
import { fetchKitBlob, hasKitSession } from "../src/lib/keys/kitStore";
import { restoreNoticeText } from "../src/lib/keys/restoreNotice";

type Mode = "home" | "scan" | "type";
type Status = "idle" | "checking" | "success" | "error";

const MISMATCH = "That page didn't match. Check the words and try again.";

export default function RestoreScreen({ loadKitBlob = fetchKitBlob, onDone }: { loadKitBlob?: () => Promise<string | null>; onDone?: () => void }) {
  const { c, statusBar } = useTheme();
  const { preview, notice } = useLocalSearchParams<{ preview?: string; notice?: string }>();
  const noticeLine = restoreNoticeText(notice);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const ring = height < 700 ? 112 : 168;
  const gutter = gutterFor(width);
  const reduced = useReducedMotion();
  const { covered } = useSecureScreen(true);

  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => { void hasKitSession().then(setSignedIn, () => setSignedIn(false)); }, []);
  const [mode, setMode] = useState<Mode>("home");
  const [status, setStatus] = useState<Status>(preview === "success" ? "success" : "idle");
  const [message, setMessage] = useState<string>(MISMATCH);
  const [text, setText] = useState("");
  const [perm, requestPerm] = useCameraPermissions();
  const scanned = useRef(false);

  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) { fade.setValue(1); return; }
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [mode, status, reduced, fade]);

  const run = useCallback(async (phrase: string) => {
    setStatus("checking");
    try {
      const blob = loadKitBlob ? await loadKitBlob() : null;
      if (!blob) { warn(); setMessage("Couldn't find your saved vault. Check your connection and try again."); setStatus("error"); return; }
      await restoreFromPhrase(phrase, blob);
      setText("");
      success(); setStatus("success");
    } catch {
      warn(); setMessage(MISMATCH); setStatus("error");
    }
  }, [loadKitBlob]);

  function onScan({ data }: { data: string }) {
    if (scanned.current) return;
    scanned.current = true;           // scan once, then stop
    const r = parseKitQr(data);
    if (!r.ok) { warn(); setMessage(r.reason === "not-lyfos" ? "That isn't a Lyfos Recovery Page." : MISMATCH); setStatus("error"); return; }
    void run(r.phrase);
  }

  function open(m: Mode) { tap(); scanned.current = false; setStatus("idle"); setMode(m); }
  async function startScan() {
    tap();
    if (!perm?.granted && (perm?.canAskAgain ?? true)) { const p = await requestPerm(); if (!p.granted) { setMode("scan"); return; } }
    open("scan");
  }
  // After a restore the stack may hold leftovers (a deep-linked screen, sign-in). Clear it, then land on the root.
  function finish() {
    if (onDone) { onDone(); return; }
    try { if (router.canDismiss()) router.dismissAll(); } catch {}
    router.replace("/");
  }

  // Back from the entry step: pop if something is under us, else (root after sign-out or a replace) go to the vault choice.
  function leave() {
    tap();
    if (router.canGoBack()) router.back();
    else router.replace("/(entry)/create" as any);
  }

  const check = validatePhrase(text);
  const typing = text.length > 0 && !/\s$/.test(text);
  let hint = "";
  let hintBad = false;
  if (text.trim()) {
    if (check.ok) hint = "24 words. Ready to check.";
    else if (check.reason === "unknown-word" && !(typing && check.unknownIndex === check.count)) { hint = `Word ${check.unknownIndex} isn't recognised. Check its spelling.`; hintBad = true; }
    else if (check.reason === "checksum") { hint = "These 24 words don't go together. One may be wrong or out of order."; hintBad = true; }
    else if (check.count > KIT_WORDS) { hint = `That is ${check.count} words. There should be ${KIT_WORDS}.`; hintBad = true; }
    else hint = `${check.count} of ${KIT_WORDS}`;
  }
  const denied = mode === "scan" && !perm?.granted;
  const showCamera = mode === "scan" && !!perm?.granted && status === "idle";

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={statusBar} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 16, paddingHorizontal: gutter, paddingBottom: insets.bottom + 16 }}>
          {status !== "success" ? (
            <Pressable onPress={mode === "home" ? leave : () => open("home")} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back" style={st.back}>
              <Icon name="chevronLeft" size={24} color={c.text} /><Txt variant="body">Back</Txt>
            </Pressable>
          ) : <View style={st.back} />}

          <Animated.View style={{ flex: 1, opacity: fade }}>
            {status === "success" ? (
              <View style={{ flex: 1 }}>
                <View style={{ flex: 1, minHeight: 24 }} />
                <View style={{ alignItems: "center" }}>
                  <Seal state="restored" size={112} />
                </View>
                <Txt variant="title" accessibilityRole="header" style={{ marginTop: 32 }}>{copy.doneTitle}</Txt>
                <Txt variant="body" style={{ color: c.text2, marginTop: 4 }}>{copy.doneBody}</Txt>
                <View style={{ flex: 1.4, minHeight: 24 }} />
                <Button label="Continue" onPress={finish} />
              </View>
            ) : status === "checking" ? (
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }} accessibilityLiveRegion="polite" accessible accessibilityLabel="Checking your page">
                <Seal state="loading" size={56} />
                <Txt variant="body" style={{ color: c.text2, marginTop: 16 }}>Checking your page</Txt>
              </View>
            ) : mode === "home" && signedIn === false && preview !== "home" ? (
              <View style={{ flex: 1 }}>
                <Txt variant="title" accessibilityRole="header">{copy.title}</Txt>
                <Txt variant="body" style={{ color: c.text2, marginTop: 4 }}>Sign in first so we can find your vault.</Txt>
                <View style={{ marginTop: 24 }}><Seal state="idle" size={96} /></View>
                <View style={{ flex: 1, minHeight: 24 }} />
                <Button label="Sign in" onPress={() => router.push("/(auth)/sign-in" as any)} />
              </View>
            ) : mode === "home" ? (
              <View style={{ flex: 1 }}>
                <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                  <Seal state="idle" size={ring} />
                  <Txt variant="title" accessibilityRole="header" style={{ marginTop: 32, textAlign: "center", alignSelf: "stretch" }}>{copy.title}</Txt>
                  <Txt variant="body" style={{ color: c.text2, marginTop: 8, textAlign: "center", maxWidth: 320 }}>Use the recovery page you printed or saved when you set up Lyfos.</Txt>
                  <Txt variant="body" style={{ color: c.text2, marginTop: 12, textAlign: "center", maxWidth: 320 }}>Scan its code with the camera, or type the 24 words in order.</Txt>
                  {noticeLine ? <Txt variant="body" style={{ color: c.text2, marginTop: 12, textAlign: "center", maxWidth: 320 }}>{noticeLine}</Txt> : null}
                </View>
                <Button label="Scan the code" icon="camera" onPress={startScan} />
                <Button variant="text" label="Type the 24 words" onPress={() => open("type")} style={st.textBtn} />
              </View>
            ) : mode === "scan" ? (
              <View style={{ flex: 1 }}>
                <Txt variant="title" accessibilityRole="header">Scan your page</Txt>
                {status === "error" ? (
                  <View style={{ flex: 1 }}>
                    <View accessibilityLiveRegion="polite"><Txt variant="body" style={{ color: c.danger, marginTop: 16 }}>{message}</Txt></View>
                    <View style={{ flex: 1, minHeight: 24 }} />
                    <Button label="Scan again" onPress={() => open("scan")} />
                    <Button variant="text" label="Type the 24 words" onPress={() => open("type")} style={st.textBtn} />
                  </View>
                ) : denied ? (
                  <View style={{ flex: 1 }}>
                    <Txt variant="body" style={{ color: c.text2, marginTop: 4 }}>Lyfos can't use the camera, so it can't scan the code. That's fine. You can type the 24 words from your page instead.</Txt>
                    <View style={{ flex: 1, minHeight: 24 }} />
                    <Button label="Type the 24 words" onPress={() => open("type")} />
                    {perm && !perm.canAskAgain ? (
                      <Button variant="text" label="Open Settings" onPress={() => { Linking.openSettings().catch(() => {}); }} style={st.textBtn} />
                    ) : (
                      <Button variant="text" label="Allow camera" onPress={() => { void requestPerm(); }} style={st.textBtn} />
                    )}
                  </View>
                ) : (
                  <View style={{ flex: 1 }}>
                    <Txt variant="body" style={{ color: c.text2, marginTop: 4 }}>Hold your phone over the code on the page. It scans by itself.</Txt>
                    <View style={[st.camWrap, { backgroundColor: c.surface }]} accessible accessibilityLabel="Camera view. Point it at the code on your recovery page.">
                      {showCamera ? (
                        <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={onScan} />
                      ) : null}
                      <View pointerEvents="none" style={[st.frame, { borderColor: "#FFFFFF" }]} />
                    </View>
                    <View style={{ flex: 1, minHeight: 16 }} />
                    <Button variant="text" label="Type the 24 words instead" onPress={() => open("type")} style={st.textBtn} />
                  </View>
                )}
              </View>
            ) : (
              <View style={{ flex: 1 }}>
                <Txt variant="title" accessibilityRole="header">Type your 24 words</Txt>
                <Txt variant="body" style={{ color: c.text2, marginTop: 4 }}>In order, from your page. Spaces or new lines both work.</Txt>
                <View style={{ marginTop: 24 }}>
                  <Input
                    value={text}
                    onChangeText={(t) => { setText(t); if (status === "error") setStatus("idle"); }}
                    multiline autoCapitalize="none" autoCorrect={false} spellCheck={false} autoComplete="off" textContentType="none" keyboardType="default"
                    placeholder="word1 word2 word3 …"
                    accessibilityLabel="Your 24 recovery words"
                    invalid={hintBad || status === "error"}
                    style={{ minHeight: 168, ...(check.ok ? { paddingRight: 48 } : null) }}
                  />
                  {check.ok ? <View style={st.okMark} pointerEvents="none"><Icon name="check" size={24} color={c.accent} /></View> : null}
                </View>
                <View accessibilityLiveRegion="polite" style={{ minHeight: 24, marginTop: 8 }}>
                  {status === "error" ? <Txt variant="caption" style={{ color: c.danger }}>{message}</Txt>
                    : hint ? <Txt variant="caption" style={[tabular, { color: hintBad ? c.danger : check.ok ? c.accent : c.text3 }]}>{hint}</Txt> : null}
                </View>
                <View style={{ flex: 1, minHeight: 24 }} />
                <Button label={vaultChoice.restore} disabled={!check.ok} onPress={() => { if (check.ok) void run(check.phrase); }} />
              </View>
            )}
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
      {covered ? (
        <BlurView intensity={90} tint={statusBar === "light" ? "dark" : "light"} style={StyleSheet.absoluteFill} pointerEvents="none">
          <View style={st.coverCenter}><Icon name="lock" size={28} color={c.text3} /></View>
        </BlurView>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", minHeight: 48, marginBottom: 8, alignSelf: "flex-start" },
  camWrap: { marginTop: 24, aspectRatio: 1, width: "100%", borderRadius: 28, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  frame: { width: "62%", aspectRatio: 1, borderWidth: 3, borderRadius: 20, opacity: 0.9 },
  textBtn: { alignSelf: "center", marginTop: 4 },
  okMark: { position: "absolute", top: 16, right: 16 },
  coverCenter: { flex: 1, alignItems: "center", justifyContent: "center" }
});
