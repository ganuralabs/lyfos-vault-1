// The vault door. Night ground, the Seal at centre, one field.
// Face ID first when it is set up; passphrase always; recovery phrase
// as the quiet fallback.

import React, { useEffect, useRef, useState } from "react";
import { View, Text, TextInput, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Keyboard } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { router } from "expo-router";

import { useApp } from "../../src/AppContext";
import { biometricUnlockConfigured } from "../../src/lib/biometric";
import { LockSeal } from "../../src/components/Seal";
import { Icon } from "../../src/icons";
import { success, warn, tap } from "../../src/ui";
import { colors, fonts, type } from "../../src/theme";

export default function UnlockScreen() {
  const { unlockWithPassphrase, unlockWithRecovery, unlockWithBiometricIfReady, biometricEnabled, enterDemoVault } = useApp();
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

  const armed = canSubmit;
  return (
    <View style={{ flex: 1, backgroundColor: colors.night }}>
      <StatusBar style="light" />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <SafeAreaView style={{ flex: 1, paddingHorizontal: 24 }}>
          <View style={st.top}>
            <Text style={st.brand}>Lyfos</Text>
          </View>

          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <LockSeal phase={phase} size={kb ? 112 : 236} />
            <Text style={[st.title, kb && { fontSize: 30, lineHeight: 34, marginTop: 18 }]} maxFontSizeMultiplier={1.2}>
              {phase === "open" ? "Welcome back." : phase === "working" ? "Opening your vault." : kb ? "Your vault is sealed." : "Your vault\nis sealed."}
            </Text>
            {!kb || phase === "working" ? <Text style={st.sub} maxFontSizeMultiplier={1.2}>
              {phase === "working" ? "Deriving your key on this device. Nothing leaves your phone."
                : mode === "passphrase" ? "Only your passphrase opens it. Not even Lyfos can."
                : "Use the 24 words you wrote down when you created the vault."}
            </Text> : null}
          </View>

          <Animated.View style={[{ paddingBottom: 10 }, shake]}>
            <View style={[st.field, mode === "recovery" && { minHeight: 112, alignItems: "flex-start" }, phase === "error" && { borderColor: "rgba(224,133,124,0.7)" }]}>
              <TextInput
                ref={inputRef}
                value={text}
                onChangeText={(t) => { setText(t); if (phase === "error") { setPhase("idle"); setError(""); } }}
                placeholder={mode === "passphrase" ? "Passphrase" : "twenty four words separated by spaces"}
                placeholderTextColor={colors.nightText3}
                selectionColor={colors.greenBright}
                keyboardAppearance="dark"
                secureTextEntry={mode === "passphrase" && !reveal}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                textContentType="password"
                multiline={mode === "recovery"}
                returnKeyType="go"
                onSubmitEditing={submit}
                editable={phase !== "working"}
                style={[st.input, mode === "recovery" && { paddingTop: 18, textAlignVertical: "top" }]}
              />
              {mode === "passphrase" && text.length > 0 ? (
                <Pressable hitSlop={10} onPress={() => { tap(); setReveal((r) => !r); }} style={{ paddingHorizontal: 10 }}>
                  <Icon name={reveal ? "eyeOff" : "eye"} size={20} color={colors.nightText2} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={submit}
                disabled={!armed}
                accessibilityRole="button"
                accessibilityLabel="Unlock"
                accessibilityState={{ disabled: !armed }}
                style={({ pressed }) => [st.go, armed && st.goOn, pressed && { opacity: 0.8, transform: [{ scale: 0.96 }] }, mode === "recovery" && { alignSelf: "flex-end", marginBottom: 7 }]}
              >
                <Icon name="arrowRight" size={22} color={armed ? colors.night : colors.nightText3} />
              </Pressable>
            </View>
            <Text style={st.error} accessibilityLiveRegion="polite">{error}</Text>

            {bioReady && mode === "passphrase" ? (
              <Pressable onPress={() => { tap(); tryBiometric(); }} style={({ pressed }) => [st.bio, pressed && { opacity: 0.6 }]} accessibilityLabel="Unlock with Face ID" accessibilityRole="button">
                <Icon name="faceid" size={22} color={colors.nightText} />
                <Text style={st.bioText}>Use Face ID</Text>
              </Pressable>
            ) : null}

            <View style={st.links}>
              <Pressable hitSlop={12} onPress={() => { tap(); setError(""); setText(""); setPhase("idle"); setMode((m) => m === "passphrase" ? "recovery" : "passphrase"); }}>
                <Text style={st.link}>{mode === "passphrase" ? "Forgot passphrase?" : "Use passphrase"}</Text>
              </Pressable>
              {__DEV__ ? (
                <Pressable hitSlop={12} onPress={() => { tap(); enterDemoVault(); router.replace("/(tabs)/home"); }}>
                  <Text style={st.link}>Explore demo</Text>
                </Pressable>
              ) : null}
            </View>
          </Animated.View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </View>
  );
}

const st = StyleSheet.create({
  top: { height: 52, alignItems: "center", justifyContent: "center" },
  brand: { fontFamily: fonts.serifMedium, fontSize: 20, letterSpacing: 0.2, color: colors.nightText2 },
  title: { fontFamily: fonts.serifLight, fontSize: 42, lineHeight: 46, letterSpacing: -0.8, color: colors.nightText, marginTop: 36, textAlign: "center" },
  sub: { fontFamily: fonts.serifItalic, fontSize: 18, lineHeight: 25, color: colors.nightText2, marginTop: 14, textAlign: "center", maxWidth: 300 },
  field: { flexDirection: "row", alignItems: "center", borderRadius: 32, borderWidth: 1, borderColor: colors.nightLine, backgroundColor: colors.nightField, minHeight: 64, paddingRight: 8 },
  input: { flex: 1, color: colors.nightText, fontSize: 18, paddingLeft: 24, paddingRight: 8, paddingVertical: 16, letterSpacing: -0.2 },
  go: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(243,240,232,0.10)" },
  goOn: { backgroundColor: colors.nightText },
  error: { color: "#E0857C", fontSize: 14, minHeight: 20, marginTop: 10, marginBottom: 4, marginLeft: 8 },
  bio: { alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 20 },
  bioText: { color: colors.nightText, fontSize: 16, fontWeight: "500", letterSpacing: -0.15 },
  links: { flexDirection: "row", justifyContent: "space-between", marginTop: 6, paddingHorizontal: 8, minHeight: 44, alignItems: "center" },
  link: { color: colors.nightText2, fontSize: 15, fontWeight: "500", letterSpacing: -0.1 }
});
