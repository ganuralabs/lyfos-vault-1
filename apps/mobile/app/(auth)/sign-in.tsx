// Sign in with your mobile number. A code by SMS, nothing to remember.
// The first screen (welcome + number) is the one place the app is always dark (ThemeScope);
// the code step follows the system appearance like every other screen.

import React, { useEffect, useRef, useState } from "react";
import { View, Text, TextInput, KeyboardAvoidingView, Platform, StyleSheet, Keyboard, Pressable, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";

import { requestPhoneOtp, verifyPhoneOtp } from "../../src/lib/auth";
import { Seal } from "../../src/components/Seal";
import { Icon } from "../../src/icons";
import { Button, Txt, focusRing, success, warn, tap } from "../../src/ui";
import { fontCaps, gutterFor, layout, radii, tabular, type } from "../../src/theme";
import { ThemeScope, useTheme } from "../../src/ThemeContext";
import { balanceHeadline, welcome } from "../../src/lib/screenCopy";
import { formatPhoneNoBreak } from "../../src/lib/phoneDisplay";

export default function SignIn() {
  const parent = useTheme();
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
    <ThemeScope scheme={step === "phone" ? "dark" : parent.scheme}>
      <SignInView
        step={step} digits={digits} code={code} busy={busy} error={error} kb={kb} wait={wait} full={full} phoneOk={phoneOk} codeRef={codeRef}
        onDigits={(t) => { setDigits(t.replace(/\D/g, "").slice(0, 10)); setError(""); }}
        onCode={(t) => { const v = t.replace(/\D/g, "").slice(0, 6); setCode(v); setError(""); if (v.length === 6) verify(v); }}
        onSend={send}
        onBack={() => { tap(); setStep("phone"); setCode(""); setError(""); }}
      />
    </ThemeScope>
  );
}

function SignInView({ step, digits, code, busy, error, kb, wait, full, phoneOk, codeRef, onDigits, onCode, onSend, onBack }: {
  step: "phone" | "code"; digits: string; code: string; busy: boolean; error: string; kb: boolean; wait: number; full: string; phoneOk: boolean;
  codeRef: React.RefObject<TextInput | null>; onDigits: (t: string) => void; onCode: (t: string) => void; onSend: () => void; onBack: () => void;
}) {
  const { c, statusBar, isDark } = useTheme();
  const { width, height } = useWindowDimensions();
  const gutter = gutterFor(width);
  const [focus, setFocus] = useState(false);
  const ring = kb ? 96 : height < 700 ? 112 : 168;
  const headline = step === "code" ? welcome.codeTitle : kb ? welcome.phoneLabel : balanceHeadline(welcome.headline);
  const headType = step === "phone" && !kb ? "title" : "heading";

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={statusBar} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <SafeAreaView style={{ flex: 1, paddingHorizontal: gutter }}>
          <View style={st.top}>
            {step === "code" ? (
              <Pressable hitSlop={8} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={st.back}>
                <Icon name="chevronLeft" size={24} color={c.text} />
              </Pressable>
            ) : null}
            <Text maxFontSizeMultiplier={fontCaps.body} style={[type.bodyMedium, { color: c.text3 }]}>Lyfos</Text>
          </View>

          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <Seal state={busy ? "loading" : error && step === "code" ? "error" : "idle"} size={ring} intro introDelay={350} />
            <Txt
              variant={headType} accessibilityRole="header" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.82}
              {...(Platform.OS === "android" ? { textBreakStrategy: "balanced" as const } : {})}
              style={{ textAlign: "center", marginTop: kb ? 16 : 32, alignSelf: "stretch" }}
            >{headline}</Txt>
            {!kb || step === "code" ? (
              <Txt variant="body" style={{ color: c.text2, textAlign: "center", marginTop: 8, maxWidth: 300 }}>
                {step === "phone" ? welcome.sub : `We sent a 6-digit code to ${formatPhoneNoBreak(full)}.`}
              </Txt>
            ) : null}
          </View>

          <View style={{ paddingTop: 20, paddingBottom: 16 }}>
            {step === "phone" ? (
              <>
                <View style={[st.field, { backgroundColor: c.raised, borderColor: c.hairline }, focus && focusRing(c.accent)]}>
                  <Text maxFontSizeMultiplier={fontCaps.body} style={[type.body, tabular, { color: c.text, paddingLeft: 16, position: "relative", top: 3 }]}>+91</Text>
                  <View style={[st.sep, { backgroundColor: c.hairline }]} />
                  <TextInput
                    value={digits} onChangeText={onDigits} placeholder={welcome.phonePlaceholder} placeholderTextColor={c.text3}
                    onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
                    keyboardType="number-pad" textContentType="telephoneNumber" autoComplete="tel" keyboardAppearance={isDark ? "dark" : "light"} selectionColor={c.accent}
                    accessibilityLabel={welcome.phoneLabel} maxFontSizeMultiplier={fontCaps.body} onSubmitEditing={onSend} returnKeyType="go"
                    style={[type.body, tabular, st.input, { color: c.text }]}
                  />
                </View>
                <Button label={welcome.sendCode} onPress={onSend} busy={busy} disabled={!phoneOk} style={{ marginTop: 12 }} />
              </>
            ) : (
              <View>
                <View style={st.cells} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <View key={i} style={[st.cell, { backgroundColor: c.raised, borderColor: error ? c.danger : code.length === i ? c.accent : c.hairline, borderWidth: code.length === i || error ? 1.5 : StyleSheet.hairlineWidth }]}>
                      <Text maxFontSizeMultiplier={fontCaps.heading} style={[type.heading, tabular, { color: c.text }]}>{code[i] ?? ""}</Text>
                    </View>
                  ))}
                </View>
                {/* The real input overlays the cells at near-zero opacity: VoiceOver reaches it, a tap on the cells focuses it, autofill still lands. */}
                <TextInput ref={codeRef} value={code} onChangeText={onCode} maxLength={6}
                  accessibilityLabel="6-digit code" accessibilityHint="Enter the code from your text message"
                  keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="sms-otp" keyboardAppearance={isDark ? "dark" : "light"} caretHidden
                  style={st.hidden} />
              </View>
            )}
            <Text style={[type.caption, { color: c.danger, minHeight: 18, marginTop: 8, textAlign: "center" }]} maxFontSizeMultiplier={fontCaps.caption} accessibilityLiveRegion="polite">{error}</Text>
            <View style={step === "code" ? st.links : { alignItems: "center" }}>
              {step === "code" ? (
                <Button variant="text" label={wait > 0 ? `${welcome.sendAgain} in ${wait}s` : welcome.sendAgain} disabled={wait > 0} onPress={onSend} />
              ) : null}
              <Button variant="text" label={welcome.useEmail} onPress={() => router.push("/(auth)/email")} />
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
  field: { flexDirection: "row", alignItems: "center", borderRadius: radii.control, borderWidth: StyleSheet.hairlineWidth, minHeight: layout.field },
  sep: { width: StyleSheet.hairlineWidth, height: 24, marginLeft: 12 },
  input: { flex: 1, paddingHorizontal: 12, paddingVertical: 0, minHeight: layout.field },
  cells: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  cell: { flex: 1, height: layout.field, borderRadius: radii.control, alignItems: "center", justifyContent: "center" },
  hidden: { ...StyleSheet.absoluteFillObject, opacity: 0.015, color: "transparent" },
  links: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }
});
