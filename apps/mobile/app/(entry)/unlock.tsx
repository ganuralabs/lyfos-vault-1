// The vault door. System appearance, the Seal at centre, one field.
// Face ID first when it is set up; passphrase always; recovery phrase
// as the quiet fallback.

import React, { useEffect, useRef, useState } from "react";
import { View, TextInput, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Keyboard, Text, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { router } from "expo-router";

import { useApp } from "../../src/AppContext";
import { biometricUnlockConfigured } from "../../src/lib/biometric";
import { Seal } from "../../src/components/Seal";
import { Icon } from "../../src/icons";
import { Button, Txt, focusRing, success, warn, tap } from "../../src/ui";
import { fontCaps, gutterFor, layout, radii, type } from "../../src/theme";
import { useTheme } from "../../src/ThemeContext";
import { unlock as copy } from "../../src/lib/screenCopy";

export default function UnlockScreen() {
  const { unlockWithPassphrase, unlockWithRecovery, unlockWithBiometricIfReady, biometricEnabled } = useApp();
  const { c, statusBar, isDark } = useTheme();
  const { width, height } = useWindowDimensions();
  const gutter = gutterFor(width);
  const [focus, setFocus] = useState(false);
  const [mode, setMode] = useState<"passphrase" | "recovery">("passphrase");
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<"idle" | "working" | "open" | "error">("idle");
  const [error, setError] = useState("");
  const [bioReady, setBioReady] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [kb, setKb] = useState(false);
  const shakeX = useSharedValue(0);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setKb(true));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKb(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  useEffect(() => { biometricUnlockConfigured().then(setBioReady).catch(() => {}); }, []);
  useEffect(() => { if (biometricEnabled) tryBiometric(true); }, [biometricEnabled]);

  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: shakeX.value }] }));

  function fail(msg: string) {
    warn();
    setPhase("error");
    setError(msg);
    shakeX.value = withSequence(
      withTiming(-10, { duration: 50 }), withTiming(10, { duration: 50 }),
      withTiming(-7, { duration: 50 }), withTiming(7, { duration: 50 }), withTiming(0, { duration: 50 })
    );
  }

  async function submit() {
    if (!text.trim() || phase === "working") return;
    Keyboard.dismiss();
    setError(""); setPhase("working");
    // Let the seal start its sequence before the CPU-heavy derivation.
    await new Promise((r) => setTimeout(r, 60));
    try {
      if (mode === "passphrase") await unlockWithPassphrase(text);
      else await unlockWithRecovery(text);
      setPhase("open"); success();
    } catch (err: any) {
      fail(mode === "passphrase" ? "That passphrase didn't open the vault." : (err?.message || "That phrase didn't match."));
    }
  }

  async function tryBiometric(silent = false) {
    setPhase("working");
    const ok = await unlockWithBiometricIfReady();
    if (ok) { setPhase("open"); success(); return; }
    setPhase("idle");
    if (!silent) setError("Face ID didn't unlock. Type your passphrase.");
  }

  const canSubmit = text.trim().length > 0 && phase !== "working";
  const ring = kb ? 96 : height < 700 ? 112 : 168;
  const title = phase === "open" ? copy.open : phase === "working" ? copy.working : copy.sealed;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={statusBar} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <SafeAreaView style={{ flex: 1, paddingHorizontal: gutter }}>
          <View style={st.top}>
            <Text maxFontSizeMultiplier={fontCaps.body} style={[type.bodyMedium, { color: c.text3 }]}>Lyfos</Text>
          </View>

          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <Seal state={phase === "working" ? "loading" : phase === "open" ? "restored" : phase === "error" ? "error" : "idle"} size={ring} />
            <Txt variant={kb ? "heading" : "title"} accessibilityRole="header" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.82} style={{ textAlign: "center", marginTop: kb ? 16 : 32 }}>{title}</Txt>
            {!kb || phase === "working" ? <Txt variant="body" style={{ color: c.text2, textAlign: "center", marginTop: 8, maxWidth: 300 }}>
              {phase === "working" ? "Deriving your key on this device. Nothing leaves your phone."
                : mode === "passphrase" ? "Only your passphrase opens it. Not even Lyfos can."
                : "Use the 24 words you wrote down when you created the vault."}
            </Txt> : null}
          </View>

          <Animated.View style={[{ paddingBottom: 16 }, shake]}>
            <View style={[st.field, { backgroundColor: c.raised, borderColor: phase === "error" ? c.danger : c.hairline, borderWidth: phase === "error" ? 1.5 : StyleSheet.hairlineWidth }, mode === "recovery" && { minHeight: 112, alignItems: "flex-start" }, focus && focusRing(c.accent)]}>
              <TextInput
                ref={inputRef}
                value={text}
                onChangeText={(t) => { setText(t); if (phase === "error") { setPhase("idle"); setError(""); } }}
                onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
                placeholder={mode === "passphrase" ? "Passphrase" : "Twenty-four words separated by spaces"}
                placeholderTextColor={c.text3}
                selectionColor={c.accent}
                keyboardAppearance={isDark ? "dark" : "light"}
                secureTextEntry={mode === "passphrase" && !reveal}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                textContentType="password"
                multiline={mode === "recovery"}
                returnKeyType="go"
                onSubmitEditing={submit}
                editable={phase !== "working"}
                maxFontSizeMultiplier={fontCaps.body}
                accessibilityLabel={mode === "passphrase" ? "Passphrase" : "Recovery words"}
                style={[type.body, st.input, { color: c.text }, mode === "recovery" && { paddingTop: 16, textAlignVertical: "top" }]}
              />
              {mode === "passphrase" && text.length > 0 ? (
                <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={reveal ? "Hide passphrase" : "Show passphrase"} onPress={() => { tap(); setReveal((r) => !r); }} style={{ paddingHorizontal: 14, minHeight: layout.field, justifyContent: "center" }}>
                  <Icon name={reveal ? "eyeOff" : "eye"} size={20} color={c.text2} />
                </Pressable>
              ) : null}
            </View>
            <Text style={[type.caption, { color: c.danger, minHeight: 18, marginTop: 8, marginLeft: 4 }]} maxFontSizeMultiplier={fontCaps.caption} accessibilityLiveRegion="polite">{error}</Text>

            <Button label={copy.button} onPress={submit} disabled={!canSubmit} busy={phase === "working"} style={{ marginTop: 8 }} />

            <View style={st.links}>
              {bioReady && mode === "passphrase" ? (
                <Button variant="text" icon="faceid" label={copy.faceId} onPress={() => tryBiometric()} />
              ) : <View />}
              <Button variant="text" label={mode === "passphrase" ? copy.forgot : copy.usePassphrase}
                onPress={() => { setError(""); setText(""); setPhase("idle"); setMode((m) => m === "passphrase" ? "recovery" : "passphrase"); }} />
            </View>
          </Animated.View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </View>
  );
}

const st = StyleSheet.create({
  top: { height: 52, alignItems: "center", justifyContent: "center" },
  field: { flexDirection: "row", alignItems: "center", borderRadius: radii.control, minHeight: layout.field },
  input: { flex: 1, paddingHorizontal: 16, paddingVertical: 0, minHeight: layout.field },
  links: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 }
});
