// Email sign-in: password, sign-up or magic link. Same layout as the phone screen (centred ring and
// headline, form pinned to the bottom, one primary button). Dark like the welcome it is reached from.

import React, { useEffect, useState } from "react";
import { ScrollView, View, Text, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Keyboard, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { Txt, Field, Input, Button, tap, useReducedMotion } from "../../src/ui";
import { Seal } from "../../src/components/Seal";
import { Icon } from "../../src/icons";
import { fontCaps, gutterFor, type } from "../../src/theme";
import { ThemeScope, useTheme } from "../../src/ThemeContext";
import { emailAuth, emailTitle } from "../../src/lib/screenCopy";
import { signInWithPassword, signUpWithPassword, signInWithMagicLink } from "../../src/lib/auth";

type Mode = "sign-in" | "sign-up" | "magic";

export default function EmailScreen() {
  return (
    <ThemeScope scheme="dark">
      <EmailView />
    </ThemeScope>
  );
}

function EmailView() {
  const { c, statusBar } = useTheme();
  const { width, height } = useWindowDimensions();
  const gutter = gutterFor(width);
  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [kb, setKb] = useState(false);

  useEffect(() => {
    const a = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setKb(true));
    const b = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKb(false));
    return () => { a.remove(); b.remove(); };
  }, []);

  const ring = height < 700 ? 96 : 120;
  // With the keyboard up the ring folds away so the form and its button stay in view. The Seal stays
  // mounted (its intro must not replay); only its box fades and collapses.
  const reduced = useReducedMotion();
  const away = useSharedValue(0);
  useEffect(() => { away.value = withTiming(kb ? 1 : 0, { duration: reduced ? 0 : 180 }); }, [kb, reduced, away]);
  const ringBox = useAnimatedStyle(() => ({ height: ring * (1 - away.value), opacity: 1 - away.value }));

  function switchMode(m: Mode) { tap(); setMode(m); setError(""); setInfo(""); }

  async function submit() {
    setError(""); setInfo(""); setBusy(true);
    try {
      if (mode === "sign-in")  await signInWithPassword({ email: email.trim(), password });
      else if (mode === "sign-up") {
        if (password.length < 12) throw new Error("Use at least 12 characters.");
        const data = await signUpWithPassword({ email: email.trim(), password });
        if (!data?.session) setInfo(`We sent a confirmation link to ${email}. Open it on this device to finish setting up.`);
      } else {
        await signInWithMagicLink({ email: email.trim() });
        setInfo(`Sent a sign-in link to ${email}. Open it on this device.`);
      }
    } catch (err: any) {
      setError(humanize(err));
    } finally {
      setBusy(false);
    }
  }

  const sub = mode === "sign-up" ? emailAuth.signUpSub : mode === "magic" ? emailAuth.magicSub : emailAuth.signInSub;
  const primary = mode === "sign-in" ? emailAuth.signIn : mode === "sign-up" ? emailAuth.createAccount : emailAuth.sendLink;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={statusBar} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <SafeAreaView style={{ flex: 1, paddingHorizontal: gutter }}>
          <View style={st.top}>
            <Pressable hitSlop={8} onPress={() => { tap(); if (router.canGoBack()) router.back(); else router.replace("/(auth)/sign-in" as any); }} accessibilityRole="button" accessibilityLabel="Back" style={st.back}>
              <Icon name="chevronLeft" size={24} color={c.text} />
            </Pressable>
            <Text maxFontSizeMultiplier={fontCaps.body} style={[type.bodyMedium, { color: c.text3 }]}>Lyfos</Text>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
            style={{ marginHorizontal: -8 }} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 8 }}>
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 16 }}>
              <Animated.View style={[{ width: ring, overflow: "hidden", alignItems: "center", justifyContent: "center" }, ringBox]} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden={kb}>
                <Seal state={busy ? "loading" : error ? "error" : "idle"} size={ring} intro />
              </Animated.View>
              <Txt variant="heading" accessibilityRole="header" style={{ textAlign: "center", marginTop: kb ? 4 : 24, alignSelf: "stretch" }}>{emailTitle(mode)}</Txt>
              {!kb ? <Txt variant="body" style={{ color: c.text2, textAlign: "center", marginTop: 8, maxWidth: 300 }} {...(Platform.OS === "android" ? { textBreakStrategy: "balanced" as const } : {})}>{sub}</Txt> : null}
            </View>

            <View style={{ paddingBottom: 16 }}>
              <Field label={emailAuth.emailLabel}>
                <Input value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" autoComplete="email" placeholder="you@example.com" />
              </Field>
              {mode !== "magic" && (
                <Field label={mode === "sign-up" ? emailAuth.newPasswordLabel : emailAuth.passwordLabel}>
                  <Input value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType={mode === "sign-up" ? "newPassword" : "password"} />
                </Field>
              )}

              <View accessibilityLiveRegion="polite" style={{ minHeight: 18 }}>
                {error ? <Txt variant="caption" style={{ color: c.danger, textAlign: "center" }}>{error}</Txt> : null}
                {info ? <Txt variant="caption" style={{ color: c.text2, textAlign: "center" }}>{info}</Txt> : null}
              </View>

              <Button onPress={submit} busy={busy} disabled={!email || (mode !== "magic" && !password)} label={primary} style={{ marginTop: 12 }} />

              <View style={{ alignItems: "center" }}>
                <Button variant="text" label={mode === "sign-up" ? emailAuth.toSignIn : emailAuth.toSignUp} onPress={() => switchMode(mode === "sign-up" ? "sign-in" : "sign-up")} />
                <Button variant="text" label={mode === "magic" ? emailAuth.toPassword : emailAuth.toMagic} onPress={() => switchMode(mode === "magic" ? "sign-in" : "magic")} />
              </View>

              <Txt variant="caption" style={{ textAlign: "center", marginTop: 8 }}>{emailAuth.agree}</Txt>
            </View>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </View>
  );
}

const st = StyleSheet.create({
  top: { height: 52, alignItems: "center", justifyContent: "center" },
  back: { position: "absolute", left: -10, width: 44, height: 44, alignItems: "center", justifyContent: "center" }
});

function humanize(err: any): string {
  const raw = err?.message || String(err) || "Something went wrong.";
  if (raw.includes("Invalid login credentials")) return "That email and password don't match an account.";
  if (raw.includes("User already registered")) return "An account already exists for this email. Try signing in instead.";
  if (raw.toLowerCase().includes("rate limit")) return "Too many attempts. Wait a minute and try again.";
  return raw;
}
