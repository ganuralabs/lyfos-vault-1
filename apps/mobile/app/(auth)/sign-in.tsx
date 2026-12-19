// Sign in with your mobile number. A code by SMS, nothing to remember.

import React, { useEffect, useRef, useState } from "react";
import { View, Text, TextInput, Pressable, KeyboardAvoidingView, Platform, StyleSheet, Keyboard } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";

import { requestPhoneOtp, verifyPhoneOtp } from "../../src/lib/auth";
import { LockSeal } from "../../src/components/Seal";
import { Icon } from "../../src/icons";
import { success, warn, tap } from "../../src/ui";
import { colors, fonts } from "../../src/theme";

export default function SignIn() {
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [digits, setDigits] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [kb, setKb] = useState(false);
  const [wait, setWait] = useState(0);
  const codeRef = useRef<TextInput>(null);
  const full = `+91${digits}`;
  const phoneOk = digits.replace(/\D/g, "").length === 10;

  useEffect(() => {
    const a = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setKb(true));
    const b = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKb(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);

  async function send() {
    if (!phoneOk || busy) return;
    setError(""); setBusy(true); Keyboard.dismiss();
    try { await requestPhoneOtp(full); setStep("code"); setWait(30); setTimeout(() => codeRef.current?.focus(), 250); }
    catch (e: any) { warn(); setError(/provider|sms|phone/i.test(e?.message ?? "") ? "Sign-in by SMS isn't switched on yet." : "We couldn't send the code. Check the number and try again."); }
    finally { setBusy(false); }
  }
  async function verify(token: string) {
    if (token.length !== 6 || busy) return;
    setError(""); setBusy(true);
    try { await verifyPhoneOtp(full, token); success(); }
    catch { warn(); setError("That code didn't match. Try again."); setCode(""); }
    finally { setBusy(false); }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.night }}>
      <StatusBar style="light" />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <SafeAreaView style={{ flex: 1, paddingHorizontal: 24 }}>
          <View style={st.top}>
            {step === "code" ? (
              <Pressable hitSlop={12} onPress={() => { tap(); setStep("phone"); setCode(""); setError(""); }} accessibilityRole="button" accessibilityLabel="Back" style={st.back}>
                <Icon name="chevronLeft" size={22} color={colors.nightText2} />
              </Pressable>
            ) : null}
            <Text style={st.brand}>Lyfos</Text>
          </View>

          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <LockSeal phase={busy ? "working" : "idle"} size={kb ? 96 : 176} />
            <Text style={[st.title, kb && { fontSize: 30, lineHeight: 34, marginTop: 18 }]} maxFontSizeMultiplier={1.2}>
              {step === "phone" ? (kb ? "Your mobile number" : "Keep what matters.\nPass it on.") : "Enter the code"}
            </Text>
            {!kb || step === "code" ? (
              <Text style={st.sub} maxFontSizeMultiplier={1.2}>
                {step === "phone" ? "Sign in with your mobile number. We'll text you a code." : `We sent a 6-digit code to ${full.replace(/(\+91)(\d{5})(\d{5})/, "$1 $2 $3")}.`}
              </Text>
            ) : null}
          </View>

          <View style={{ paddingBottom: 14 }}>
            {step === "phone" ? (
              <View style={st.field}>
                <Text style={st.cc}>+91</Text>
                <View style={st.sep} />
                <TextInput value={digits} onChangeText={(t) => { setDigits(t.replace(/\D/g, "").slice(0, 10)); setError(""); }} placeholder="Mobile number" placeholderTextColor={colors.nightText3}
                  keyboardType="number-pad" textContentType="telephoneNumber" autoComplete="tel" keyboardAppearance="dark" selectionColor={colors.greenBright}
                  returnKeyType="go" onSubmitEditing={send} accessibilityLabel="Mobile number" style={st.input} />
                <Pressable onPress={send} disabled={!phoneOk || busy} accessibilityRole="button" accessibilityLabel="Send code" accessibilityState={{ disabled: !phoneOk || busy }}
                  style={({ pressed }) => [st.go, phoneOk && st.goOn, pressed && { opacity: 0.8, transform: [{ scale: 0.96 }] }]}>
                  <Icon name="arrowRight" size={22} color={phoneOk ? colors.night : colors.nightText3} />
                </Pressable>
              </View>
            ) : (
              <>
                <Pressable onPress={() => codeRef.current?.focus()} style={st.cells} accessibilityLabel="Code">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <View key={i} style={[st.cell, code.length === i && st.cellOn, error ? { borderColor: "rgba(224,133,124,0.7)" } : null]}>
                      <Text style={st.cellT}>{code[i] ?? ""}</Text>
                    </View>
                  ))}
                  <TextInput ref={codeRef} value={code} onChangeText={(t) => { const v = t.replace(/\D/g, "").slice(0, 6); setCode(v); setError(""); if (v.length === 6) verify(v); }}
                    keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="sms-otp" keyboardAppearance="dark" caretHidden style={st.hidden} />
                </Pressable>
              </>
            )}
            <Text style={st.error} accessibilityLiveRegion="polite">{error}</Text>
            <View style={st.links}>
              {step === "code" ? (
                <Pressable hitSlop={12} disabled={wait > 0} onPress={() => { tap(); send(); }}><Text style={[st.link, wait > 0 && { opacity: 0.5 }]}>{wait > 0 ? `Send again in ${wait}s` : "Send again"}</Text></Pressable>
              ) : <View />}
              <Pressable hitSlop={12} onPress={() => { tap(); router.push("/(auth)/email"); }}><Text style={st.link}>Use email instead</Text></Pressable>
            </View>
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </View>
  );
}

const st = StyleSheet.create({
  top: { height: 52, alignItems: "center", justifyContent: "center" },
  back: { position: "absolute", left: -10, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  brand: { fontFamily: fonts.serifMedium, fontSize: 20, letterSpacing: 0.2, color: colors.nightText2 },
  title: { fontFamily: fonts.serifLight, fontSize: 40, lineHeight: 44, letterSpacing: -0.8, color: colors.nightText, marginTop: 34, textAlign: "center" },
  sub: { fontFamily: fonts.serifItalic, fontSize: 18, lineHeight: 25, color: colors.nightText2, marginTop: 14, textAlign: "center", maxWidth: 300 },
  field: { flexDirection: "row", alignItems: "center", borderRadius: 32, borderWidth: 1, borderColor: colors.nightLine, backgroundColor: colors.nightField, minHeight: 64, paddingRight: 8 },
  cc: { color: colors.nightText, fontSize: 18, paddingLeft: 24, letterSpacing: -0.2 },
  sep: { width: StyleSheet.hairlineWidth, height: 26, backgroundColor: colors.nightLine, marginLeft: 14 },
  input: { flex: 1, color: colors.nightText, fontSize: 18, paddingHorizontal: 14, paddingVertical: 16, letterSpacing: 0.3 },
  go: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(243,240,232,0.10)" },
  goOn: { backgroundColor: colors.nightText },
  cells: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  cell: { flex: 1, height: 64, borderRadius: 16, borderWidth: 1, borderColor: colors.nightLine, backgroundColor: colors.nightField, alignItems: "center", justifyContent: "center" },
  cellOn: { borderColor: colors.nightText2 },
  cellT: { fontFamily: fonts.serifMedium, fontSize: 28, color: colors.nightText },
  hidden: { position: "absolute", opacity: 0, width: 1, height: 1 },
  error: { color: "#E0857C", fontSize: 14, minHeight: 20, marginTop: 10, marginLeft: 8 },
  links: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 8, minHeight: 44, alignItems: "center" },
  link: { color: colors.nightText2, fontSize: 15, fontWeight: "500" }
});
