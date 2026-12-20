// Restore (KEY-DESIGN-v2): the other half of the printed Recovery Page. Scan its QR code, or type the
// 24 words. Nothing is saved or sent from here except the call to keyService.restoreFromPhrase.
// `loadKitBlob` supplies the sealed kit (from the server) in the real flow; the preview route has none.

import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, Pressable, TextInput, useWindowDimensions, Animated, Easing, Linking, KeyboardAvoidingView, Platform, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router, useLocalSearchParams } from "expo-router";
import { BlurView } from "expo-blur";
import { CameraView, useCameraPermissions } from "expo-camera";

import { Icon } from "../src/icons";
import { KitIllustration } from "../src/components/KitIllustration";
import { PrimaryButton, Txt, tap, success, warn, useReducedMotion } from "../src/ui";
import { gutterFor } from "../src/theme";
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
  const { c, statusBar, isDark } = useTheme();
  const seal = useRef(new Animated.Value(0.6)).current;
  const { preview, notice } = useLocalSearchParams<{ preview?: string; notice?: string }>();
  const noticeLine = restoreNoticeText(notice);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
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

  useEffect(() => {
    if (status !== "success") return;
    if (reduced) { seal.setValue(1); return; }
    seal.setValue(0.6);
    Animated.sequence([Animated.delay(260), Animated.timing(seal, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true })]).start();
  }, [status, reduced, seal]);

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
  function finish() { if (onDone) onDone(); else if (router.canGoBack()) router.back(); else router.replace("/"); }

  const check = validatePhrase(text);
  const typing = text.length > 0 && !/\s$/.test(text);
  let hint = "";
  let hintBad = false;
  if (text.trim()) {
    if (check.ok) hint = "24 words. Ready to check.";
    else if (check.reason === "unknown-word" && !(typing && check.unknownIndex === check.count)) { hint = `Word ${check.unknownIndex} isn't recognised. Check its spelling.`; hintBad = true; }
    else if (check.reason === "checksum") { hint = "These 24 words don't go together. One may be wrong or out of order."; hintBad = true; }
    else if (check.count > KIT_WORDS) { hint = `That is ${check.count} words. There should be ${KIT_WORDS}.`; hintBad = true; }
    else hint = `${check.count} of ${KIT_WORDS} words`;
  }
  const denied = mode === "scan" && !perm?.granted;
  const showCamera = mode === "scan" && !!perm?.granted && status === "idle";

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={statusBar} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 16, paddingHorizontal: gutter, paddingBottom: insets.bottom + 24 }}>
          {status !== "success" && mode !== "home" ? (
            <Pressable onPress={() => open("home")} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back" style={st.back}>
              <Icon name="chevronLeft" size={22} color={c.text2} /><Text style={[st.linkText, { color: c.text2 }]}>Back</Text>
            </Pressable>
          ) : <View style={st.back} />}

          <Animated.View style={{ flex: 1, opacity: fade }}>
            {status === "success" ? (
              <View style={{ flex: 1 }}>
                <View style={{ flex: 1, minHeight: 24 }} />
                <View style={{ alignItems: "center" }}>
                  <KitIllustration c={c} w={260} glow={isDark} />
                  <Animated.View style={[st.sealCorner, { backgroundColor: c.green, borderColor: c.bg, opacity: seal.interpolate({ inputRange: [0.6, 1], outputRange: [0, 1] }), transform: [{ scale: seal }] }]}><Icon name="check" size={26} color={c.onInk} /></Animated.View>
                </View>
                <Txt variant="title1" accessibilityRole="header" style={{ marginTop: 8 }}>Welcome back.</Txt>
                <Text style={[st.lead, { color: c.text }]}>Your vault key is back on this phone.</Text>
                <Text style={[st.body, { color: c.text3 }]}>Your vault can open here now.</Text>
                <View style={{ flex: 1.4, minHeight: 24 }} />
                <PrimaryButton label="Continue" onPress={finish} />
              </View>
            ) : status === "checking" ? (
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }} accessibilityLiveRegion="polite" accessible accessibilityLabel="Checking your page">
                <ActivityIndicator color={c.green} size="large" />
                <Text style={[st.body, { color: c.text3, marginTop: 16 }]}>Checking your page</Text>
              </View>
            ) : mode === "home" && signedIn === false && preview !== "home" ? (
              <View style={{ flex: 1 }}>
                <Txt variant="title1" accessibilityRole="header">Restore your vault</Txt>
                <Text style={[st.lead, { color: c.text }]}>Sign in first so we can find your vault.</Text>
                <View style={{ flex: 1, minHeight: 16 }} />
                <View style={{ alignItems: "center" }}><KitIllustration c={c} w={260} glow={isDark} /></View>
                <View style={{ flex: 1, minHeight: 16 }} />
                <PrimaryButton label="Sign in" onPress={() => { tap(); router.push("/(auth)/sign-in" as any); }} />
              </View>
            ) : mode === "home" ? (
              <View style={{ flex: 1 }}>
                <Txt variant="title1" accessibilityRole="header">Restore your vault</Txt>
                <Text style={[st.lead, { color: c.text }]}>Use the recovery page you printed or saved when you set up Lyfos.</Text>
                <Text style={[st.body, { color: c.text3 }]}>Scan its code with the camera, or type the 24 words in order.</Text>
                {noticeLine ? <Text style={[st.body, { color: c.text3 }]}>{noticeLine}</Text> : null}
                <View style={{ flex: 1, minHeight: 16 }} />
                <View style={{ alignItems: "center" }}><KitIllustration c={c} w={260} glow={isDark} /></View>
                <View style={{ flex: 1, minHeight: 16 }} />
                <PrimaryButton label="Scan the code" icon="search" onPress={startScan} />
                <Pressable onPress={() => open("type")} style={st.link} hitSlop={8} accessibilityRole="button"><Text style={[st.linkText, { color: c.green }]}>Type the 24 words</Text></Pressable>
              </View>
            ) : mode === "scan" ? (
              <View style={{ flex: 1 }}>
                <Txt variant="title1" accessibilityRole="header">Scan your page</Txt>
                {status === "error" ? (
                  <View style={{ flex: 1 }}>
                    <View accessibilityLiveRegion="polite"><Text style={[st.err, { color: c.red }]}>{message}</Text></View>
                    <View style={{ flex: 1, minHeight: 24 }} />
                    <PrimaryButton label="Scan again" onPress={() => open("scan")} />
                    <Pressable onPress={() => open("type")} style={st.link} hitSlop={8} accessibilityRole="button"><Text style={[st.linkText, { color: c.green }]}>Type the 24 words</Text></Pressable>
                  </View>
                ) : denied ? (
                  <View style={{ flex: 1 }}>
                    <Text style={[st.body, { color: c.text3 }]}>Lyfos can't use the camera, so it can't scan the code. That's fine. You can type the 24 words from your page instead.</Text>
                    <View style={{ flex: 1, minHeight: 24 }} />
                    <PrimaryButton label="Type the 24 words" onPress={() => open("type")} />
                    {perm && !perm.canAskAgain ? (
                      <Pressable onPress={() => Linking.openSettings().catch(() => {})} style={st.link} hitSlop={8} accessibilityRole="button"><Text style={[st.linkText, { color: c.green }]}>Open Settings</Text></Pressable>
                    ) : (
                      <Pressable onPress={() => { void requestPerm(); }} style={st.link} hitSlop={8} accessibilityRole="button"><Text style={[st.linkText, { color: c.green }]}>Allow camera</Text></Pressable>
                    )}
                  </View>
                ) : (
                  <View style={{ flex: 1 }}>
                    <Text style={[st.body, { color: c.text3 }]}>Hold your phone over the code on the page. It scans by itself.</Text>
                    <View style={[st.camWrap, { backgroundColor: c.surface }]} accessible accessibilityLabel="Camera view. Point it at the code on your recovery page.">
                      {showCamera ? (
                        <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={onScan} />
                      ) : null}
                      <View pointerEvents="none" style={[st.frame, { borderColor: "#FFFFFF" }]} />
                    </View>
                    <View style={{ flex: 1, minHeight: 16 }} />
                    <Pressable onPress={() => open("type")} style={st.link} hitSlop={8} accessibilityRole="button"><Text style={[st.linkText, { color: c.green }]}>Type the 24 words instead</Text></Pressable>
                  </View>
                )}
              </View>
            ) : (
              <View style={{ flex: 1 }}>
                <Txt variant="title1" accessibilityRole="header">Type your 24 words</Txt>
                <Text style={[st.body, { color: c.text3 }]}>In order, from your page. Spaces or new lines both work.</Text>
                <TextInput
                  value={text}
                  onChangeText={(t) => { setText(t); if (status === "error") setStatus("idle"); }}
                  multiline autoCapitalize="none" autoCorrect={false} spellCheck={false} autoComplete="off" textContentType="none" keyboardType="default"
                  placeholder="word1 word2 word3 …" placeholderTextColor={c.text3}
                  accessibilityLabel="Your 24 recovery words"
                  maxFontSizeMultiplier={1.3}
                  style={[st.field, { backgroundColor: c.surface, color: c.text, borderColor: hintBad || status === "error" ? c.red : "transparent" }]}
                />
                <View accessibilityLiveRegion="polite" style={{ minHeight: 28, marginTop: 10 }}>
                  {status === "error" ? <Text style={[st.hint, { color: c.red }]}>{message}</Text>
                    : hint ? <Text style={[st.hint, { color: hintBad ? c.red : check.ok ? c.green : c.text3 }]}>{hint}</Text> : null}
                </View>
                <View style={{ flex: 1, minHeight: 20 }} />
                <PrimaryButton label="Restore my vault" disabled={!check.ok} onPress={() => { if (check.ok) void run(check.phrase); }} />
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
  sealCorner: { position: "absolute", right: 38, bottom: 8, width: 52, height: 52, borderRadius: 26, borderWidth: 3, alignItems: "center", justifyContent: "center" },
  seal: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center" },
  lead: { fontSize: 18, lineHeight: 26, fontWeight: "500", marginTop: 12 },
  body: { fontSize: 17, lineHeight: 24, marginTop: 12 },
  err: { marginTop: 16, fontSize: 17, lineHeight: 24, fontWeight: "500" },
  hint: { fontSize: 15, lineHeight: 21, fontWeight: "500" },
  field: { marginTop: 20, minHeight: 168, borderRadius: 18, borderWidth: 2, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16, fontSize: 20, lineHeight: 28, fontWeight: "500", textAlignVertical: "top" },
  camWrap: { marginTop: 20, aspectRatio: 1, width: "100%", borderRadius: 24, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  frame: { width: "62%", aspectRatio: 1, borderWidth: 3, borderRadius: 20, opacity: 0.9 },
  link: { alignSelf: "center", minHeight: 52, justifyContent: "center", paddingHorizontal: 12 },
  linkText: { fontSize: 17, fontWeight: "500" },
  coverCenter: { flex: 1, alignItems: "center", justifyContent: "center" },
});
