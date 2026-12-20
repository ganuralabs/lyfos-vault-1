// Sign in / sign up / magic link. Single-screen with mode toggle.

import React, { useState } from "react";
import { ScrollView, View, KeyboardAvoidingView, Platform, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";

import { Screen, Txt, Field, Input, Button, Chip } from "../../src/ui";
import { gutterFor } from "../../src/theme";
import { useTheme } from "../../src/ThemeContext";
import { signInWithPassword, signUpWithPassword, signInWithMagicLink } from "../../src/lib/auth";

type Mode = "sign-in" | "sign-up" | "magic";

export default function SignInScreen() {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);
  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  async function submit() {
    setError(""); setInfo(""); setBusy(true);
    try {
      if (mode === "sign-in")  await signInWithPassword({ email: email.trim(), password });
      else if (mode === "sign-up") {
        if (password.length < 12) throw new Error("Account password must be at least 12 characters. (This is separate from your vault passphrase.)");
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

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <SafeAreaView style={{ flex: 1 }}>
          <ScrollView keyboardShouldPersistTaps="always" contentContainerStyle={{ paddingHorizontal: gutter, paddingVertical: 32, flexGrow: 1 }}>
            <Txt variant="bodyMedium" style={{ color: c.text3 }}>Lyfos</Txt>
            <Txt variant="title" accessibilityRole="header" style={{ marginTop: 16 }}>
              {mode === "sign-up" ? "Create your account" : "Welcome back"}
            </Txt>
            <Txt variant="body" style={{ marginTop: 8, color: c.text2 }}>
              {mode === "sign-up"
                ? "Your account lets you open your vault on more than one device. Lyfos never sees your vault contents."
                : "Sign in to sync your vault across devices. Your encrypted vault stays unreadable to Lyfos."}
            </Txt>

            <View style={{ flexDirection: "row", gap: 8, marginTop: 24 }}>
              {(["sign-in","sign-up","magic"] as Mode[]).map((m) => (
                <Chip key={m} selected={mode === m} onPress={() => { setMode(m); setError(""); setInfo(""); }}
                  label={m === "sign-in" ? "Sign in" : m === "sign-up" ? "Sign up" : "Magic link"} />
              ))}
            </View>

            <View style={{ marginTop: 24 }}>
              <Field label="Email">
                <Input
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  placeholder="you@example.com"
                />
              </Field>
              {mode !== "magic" && (
                <Field label={mode === "sign-up" ? "Account password (at least 12 characters)" : "Account password"}>
                  <Input
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </Field>
              )}
            </View>

            <View accessibilityLiveRegion="polite">
              {error ? <Txt variant="body" style={{ color: c.danger, marginTop: 8 }}>{error}</Txt> : null}
              {info  ? <Txt variant="body" style={{ color: c.text2, marginTop: 8 }}>{info}</Txt> : null}
            </View>

            <Button
              onPress={submit}
              busy={busy}
              disabled={!email}
              label={mode === "sign-in" ? "Sign in" : mode === "sign-up" ? "Create account" : "Email me a link"}
              style={{ marginTop: 20 }}
            />

            <Txt variant="caption" style={{ textAlign: "center", marginTop: 32 }}>
              By continuing you agree to the Terms, Privacy and Product disclaimer.
            </Txt>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function humanize(err: any): string {
  const raw = err?.message || String(err) || "Something went wrong.";
  if (raw.includes("Invalid login credentials")) return "That email and password don't match an account.";
  if (raw.includes("User already registered")) return "An account already exists for this email. Try signing in instead.";
  if (raw.toLowerCase().includes("rate limit")) return "Too many attempts. Wait a minute and try again.";
  return raw;
}
