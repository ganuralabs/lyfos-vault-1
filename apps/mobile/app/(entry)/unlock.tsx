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
import { PrimaryButton, success, warn, tap } from "../../src/ui";
import { colors, fonts } from "../../src/theme";

export default function UnlockScreen() {
  const { unlockWithPassphrase, unlockWithRecovery, unlockWithBiometricIfReady, biometricEnabled, enterDemoVault } = useApp();
  const [mode, setMode] = useState<"passphrase" | "recovery">("passphrase");
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<"idle" | "working" | "open" | "error">("idle");
  const [error, setError] = useState("");
  const [bioReady, setBioReady] = useState(false);
  const [reveal, setReveal] = useState(false);
  const shakeX = useSharedValue(0);
  const inputRef = useRef<TextInput>(null);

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

  return (
    <View style={{ flex: 1, backgroundColor: colors.night }}>
      <StatusBar style="light" />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <SafeAreaView style={{ flex: 1, paddingHorizontal: 28 }}>
          <View style={st.top}>
            <Text style={st.brand}>Lyfos</Text>
          </View>

          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <LockSeal phase={phase} />
            <Text style={st.title}>
              {phase === "open" ? "Welcome back." : phase === "working" ? "Opening your vault" : "Your vault is sealed."}
            </Text>
            <Text style={st.sub}>
              {phase === "working" ? "Deriving your key on this device. Nothing leaves your phone."
                : mode === "passphrase" ? "Only your passphrase opens it. Not even Lyfos can."
                : "Use the 24 words you wrote down when you created the vault."}
            </Text>
          </View>

          <Animated.View style={[{ paddingBottom: 12 }, shake]}>
            <View style={[st.field, mode === "recovery" && { minHeight: 108, alignItems: "flex-start" }, phase === "error" && { borderColor: "rgba(178,67,58,0.6)" }]}>
              <TextInput
                ref={inputRef}
                value={text}
                onChangeText={(t) => { setText(t); if (phase === "error") { setPhase("idle"); setError(""); } }}
                placeholder={mode === "passphrase" ? "Vault passphrase" : "twenty four words separated by spaces"}
                placeholderTextColor={colors.nightText3}
                selectionColor={colors.greenBright}
                secureTextEntry={mode === "passphrase" && !reveal}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                textContentType="password"
                multiline={mode === "recovery"}
                returnKeyType="go"
                onSubmitEditing={submit}
                editable={phase !== "working"}
                style={[st.input, mode === "recovery" && { paddingTop: 16, textAlignVertical: "top" }]}
              />
              {mode === "passphrase" && text.length > 0 ? (
                <Pressable hitSlop={10} onPress={() => { tap(); setReveal((r) => !r); }} style={{ paddingHorizontal: 14 }}>
                  <Icon name={reveal ? "eyeOff" : "eye"} size={20} color={colors.nightText2} />
                </Pressable>
              ) : null}
            </View>
            <Text style={st.error}>{error}</Text>

            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton tone="light" onPress={submit} disabled={!canSubmit} busy={phase === "working"} label="Unlock" style={{ flex: 1 }} />
              {bioReady && mode === "passphrase" ? (
                <Pressable onPress={() => { tap(); tryBiometric(); }} style={({ pressed }) => [st.bio, pressed && { opacity: 0.6 }]} accessibilityLabel="Unlock with Face ID">
                  <Icon name="faceid" size={26} color={colors.nightText} />
                </Pressable>
              ) : null}
            </View>

            <View style={st.links}>
              <Pressable hitSlop={8} onPress={() => { tap(); setError(""); setText(""); setPhase("idle"); setMode((m) => m === "passphrase" ? "recovery" : "passphrase"); }}>
                <Text style={st.link}>{mode === "passphrase" ? "Forgot passphrase?" : "Use passphrase"}</Text>
              </Pressable>
              {__DEV__ ? (
                <Pressable hitSlop={8} onPress={() => { tap(); enterDemoVault(); router.replace("/(tabs)/home"); }}>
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
  brand: { fontFamily: fonts.serif, fontSize: 22, color: colors.nightText, letterSpacing: 0.2 },
  title: { fontFamily: fonts.serif, fontSize: 34, lineHeight: 38, color: colors.nightText, marginTop: 32, textAlign: "center", letterSpacing: -0.3 },
  sub: { fontSize: 15, lineHeight: 21, color: colors.nightText2, marginTop: 10, textAlign: "center", maxWidth: 300, letterSpacing: -0.15 },
  field: { flexDirection: "row", alignItems: "center", borderRadius: 16, borderWidth: 1, borderColor: colors.nightLine, backgroundColor: colors.nightField, minHeight: 56 },
  input: { flex: 1, color: colors.nightText, fontSize: 17, paddingHorizontal: 18, paddingVertical: 14, letterSpacing: -0.2 },
  error: { color: "#E0857C", fontSize: 13, minHeight: 18, marginTop: 8, marginBottom: 6, marginLeft: 4 },
  bio: { width: 54, height: 54, borderRadius: 27, borderWidth: 1, borderColor: colors.nightLine, alignItems: "center", justifyContent: "center", backgroundColor: colors.nightField },
  links: { flexDirection: "row", justifyContent: "space-between", marginTop: 18, paddingHorizontal: 4 },
  link: { color: colors.nightText2, fontSize: 14, fontWeight: "500", letterSpacing: -0.1 }
});
