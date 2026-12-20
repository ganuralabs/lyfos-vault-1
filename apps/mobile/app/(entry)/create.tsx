// First run. Four calm beats on the night ground:
//   0 Welcome — what Lyfos is, in one breath
//   1 Passphrase — with a live strength meter
//   2 Recovery words — numbered, copyable, a paper-like card
//   3 Confirm — tap three requested words (no 24-word retyping)

import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, TextInput, ScrollView, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Keyboard } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import Animated, { FadeIn } from "react-native-reanimated";

import { useApp } from "../../src/AppContext";
import { generateRecoveryPhrase } from "../../src/lib/vaultRecord";
import { Seal } from "../../src/components/Seal";
import { keysV2Enabled } from "../../src/lib/featureFlags";
import { createVaultOnSignup, markKitConfirmed, wipeLocalKeys } from "../../src/lib/keys/keyService";
import { createKit, hasServerKit } from "../../src/lib/keys/kitStore";
import { holdKitPhrase, clearKitPhrase } from "../../src/lib/keys/kitSession";
import RecoveryKitScreen from "../recovery-kit";
import { Icon } from "../../src/icons";
import { PrimaryButton, Reveal, tap, success, warn, FONT_CAP, hitSlop44 } from "../../src/ui";
import { colors, fonts, type } from "../../src/theme";
import { restoreNoticeParam } from "../../src/lib/keys/restoreNotice";
import { decideChoice } from "../../src/lib/keys/entryRoute";

type Step = 0 | 1 | 2 | 3;

function strength(p: string): { score: number; label: string } {
  if (p.length === 0) return { score: 0, label: "" };
  if (p.length < 12) return { score: 1, label: `${12 - p.length} more characters` };
  let s = 2;
  if (p.length >= 16) s++;
  if (/\s/.test(p) || (/[A-Z]/.test(p) && /[0-9]/.test(p))) s++;
  if (p.length >= 24) s++;
  return { score: Math.min(5, s), label: ["", "Too short", "Okay", "Good", "Strong", "Excellent"][Math.min(5, s)] };
}

export default function CreateVaultScreen() {
  const { createVault } = useApp();
  const [step, setStep] = useState<Step>(0);
  const [passphrase, setPassphrase] = useState("");
  const [confirmPp, setConfirmPp] = useState("");
  const [reveal, setReveal] = useState(false);
  const confirmRef = useRef<TextInput>(null);
  const [phrase] = useState(() => generateRecoveryPhrase());
  const words = useMemo(() => phrase.split(" "), [phrase]);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [seal, setSeal] = useState<null | "working" | "open">(null);
  const [error, setError] = useState("");
  // Passphrase-step errors live under the field and clear as soon as either field changes.
  const [ppError, setPpError] = useState("");
  // keys-v2 (flag): the phrase lives only in this state, never in storage or logs.
  const [kitPhrase, setKitPhrase] = useState<string | null>(null);
  const v2Busy = useRef(false);
  // Does this account already have a vault on the server? Decides which way the first screen leads.
  const [serverKit, setServerKit] = useState<boolean | null | undefined>(keysV2Enabled() ? undefined : null);
  useEffect(() => {
    if (!keysV2Enabled()) return;
    let live = true;
    hasServerKit().then((h) => { if (live) setServerKit(h); }, () => { if (live) setServerKit(null); });
    return () => { live = false; };
  }, []);
  const choice = decideChoice({ v2: keysV2Enabled(), serverKit });
  const restoreFirst = step === 0 && choice === "restore-first";

  // Three positions to verify, plus a shuffled choice set per position.
  // Every word shown across the three groups is distinct, so no word can be
  // a plausible answer to more than one question.
  const checks = useMemo(() => {
    const idx: number[] = [];
    const used = new Set<string>();
    let guard = 0;
    while (idx.length < 3 && guard++ < 500) {
      const i = Math.floor(Math.random() * 24);
      if (idx.includes(i) || used.has(words[i])) continue;
      idx.push(i); used.add(words[i]);
    }
    idx.sort((a, b) => a - b);
    return idx.map((i) => {
      const opts = [words[i]];
      let g = 0;
      while (opts.length < 4 && g++ < 500) {
        const w = words[Math.floor(Math.random() * 24)];
        if (used.has(w)) continue;
        used.add(w); opts.push(w);
      }
      return { index: i, options: opts.sort(() => Math.random() - 0.5) };
    });
  }, [words]);
  const [picked, setPicked] = useState<Record<number, string>>({});

  const st8 = strength(passphrase);

  const strengthColor = st8.score <= 1 ? "#E0857C" : st8.score <= 2 ? "#D9A85B" : colors.greenBright;

  function next() {
    setError(""); setPpError("");
    if (step === 0) {
      if (keysV2Enabled()) {
        if (choice === "checking") return;
        if (choice === "restore-first") { router.replace({ pathname: "/restore", params: { notice: restoreNoticeParam(true) ?? undefined } } as any); return; }
        void startV2(); return;
      }
      setStep(1); return;
    }
    if (step === 1) {
      if (passphrase.length < 12) { warn(); return setPpError("Use at least 12 characters. A short sentence works well."); }
      if (passphrase !== confirmPp) { warn(); return setPpError("The two passphrases don't match."); }
      Keyboard.dismiss(); setStep(2); return;
    }
    if (step === 2) { setStep(3); return; }
    if (step === 3) finish();
  }

  async function startV2() {
    if (v2Busy.current) return; // double-tap safe
    v2Busy.current = true;
    try {
      setBusy(true);
      setSeal("working");
      await new Promise((r) => setTimeout(r, 420));
      // A vault may already exist on the server (new phone, returning user). Never create over it.
      if ((await hasServerKit()) === true) { setSeal(null); router.replace({ pathname: "/restore", params: { notice: restoreNoticeParam(true) ?? undefined } } as any); return; }
      const r = await createVaultOnSignup();
      // Insert-only: if a vault appeared meanwhile the server says "exists". Drop the keys just made and send them to Restore.
      const made = await createKit({ kitBlob: r.kitBlob, identityPublicKey: r.identityPublicKey, devicePublicKey: r.devicePublicKey, e2eeBackup: r.e2eeBackup === "confirmed" });
      if (made === "exists") { await wipeLocalKeys(); setSeal(null); router.replace({ pathname: "/restore", params: { notice: restoreNoticeParam(true) ?? undefined } } as any); return; }
      holdKitPhrase(r.phrase);
      setKitPhrase(r.phrase);
      setSeal(null);
    } catch {
      setSeal(null);
      warn();
      setError("We couldn't make your keys just now. Nothing was saved. Please try again.");
    } finally {
      setBusy(false);
      v2Busy.current = false;
    }
  }

  async function finishV2() {
    try { await markKitConfirmed(); } catch { /* confirmation is retried by the first-save gate */ return; }
    clearKitPhrase();
    router.replace("/(tabs)/home");
  }

  async function finish() {
    const ok = checks.every((c) => picked[c.index] === words[c.index]);
    if (!ok) { warn(); return setError("One of those words isn't right. Check your written copy."); }
    try {
      Keyboard.dismiss();
      setBusy(true);
      setSeal("working");
      await new Promise((r) => setTimeout(r, 420)); // let the ceremony fade in before the CPU-heavy KDF
      await createVault({ passphrase, recoveryPhrase: phrase });
      setSeal("open");
      success();
      await new Promise((r) => setTimeout(r, 1100));
      router.replace("/(tabs)/home");
    } catch (err: any) {
      setSeal(null);
      warn();
      setError(err?.message || "Couldn't create the vault.");
    } finally {
      setBusy(false);
    }
  }

  const allPicked = checks.every((c) => picked[c.index]);
  const canNext = step === 0 || step === 2 || (step === 1 && passphrase.length > 0 && confirmPp.length > 0) || (step === 3 && allPicked);

  if (kitPhrase) return <RecoveryKitScreen phrase={kitPhrase} onDone={finishV2} />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.night }}>
      <StatusBar style="light" />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <SafeAreaView style={{ flex: 1 }}>
          {/* Header: back + progress hairlines */}
          <View style={s.header}>
            <View style={{ width: 40 }}>
              {step > 0 ? (
                <Pressable hitSlop={hitSlop44(24, 24)} accessibilityRole="button" accessibilityLabel="Back" onPress={() => { tap(); setError(""); setPpError(""); setStep((x) => (x - 1) as Step); }}>
                  <Icon name="chevronLeft" size={24} color={colors.nightText} />
                </Pressable>
              ) : null}
            </View>
            <View style={s.progress}>
              {[1, 2, 3].map((n) => (
                <View key={n} style={[s.progressBar, step >= n && { backgroundColor: colors.nightText }]} />
              ))}
            </View>
            <View style={{ width: 40 }} />
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 28, paddingBottom: 24, flexGrow: 1 }}>
            {step === 0 && (
              <View key="s0" style={{ flex: 1, justifyContent: "center", alignItems: "center", paddingTop: 20 }}>
                <Reveal><Seal state="idle" size={168} scheme="dark" /></Reveal>
                <Reveal delay={120}><Text maxFontSizeMultiplier={FONT_CAP} style={[s.title, { textAlign: "center", marginTop: 40 }]}>{"Everything your\u00A0family will one\u00A0day\u00A0need."}</Text></Reveal>
                <Reveal delay={220}>
                  <Text maxFontSizeMultiplier={FONT_CAP} style={[s.sub, { textAlign: "center" }]}>
                    Accounts, IDs, policies and the instructions only you know — sealed on this phone with a key only you hold.
                  </Text>
                </Reveal>
                <Reveal delay={320} style={{ marginTop: 36, alignSelf: "stretch", gap: 14 }}>
                  {[
                    ["lock", "Encrypted before it's saved"],
                    ["device", "Works offline, on this device"],
                    ["circle", "Released only to people you choose"]
                  ].map(([ic, t]) => (
                    <View key={t} style={s.promise}>
                      <Icon name={ic as any} size={18} color={colors.nightText2} />
                      <Text maxFontSizeMultiplier={FONT_CAP} style={s.promiseText}>{t}</Text>
                    </View>
                  ))}
                </Reveal>
              </View>
            )}

            {step === 1 && (
              <Reveal key="s1">
                <Text maxFontSizeMultiplier={FONT_CAP} style={s.title}>Choose a passphrase.</Text>
                <Text maxFontSizeMultiplier={FONT_CAP} style={s.sub}>You'll type it to open Lyfos. Lyfos never sees it and can't reset it — a short sentence is easier to remember than a password.</Text>
                <View style={s.group}>
                  <View style={s.groupRow}>
                    <TextInput
                      maxFontSizeMultiplier={FONT_CAP}
                      value={passphrase} onChangeText={(v) => { setPassphrase(v); setPpError(""); setError(""); }}
                      placeholder="Passphrase"
                      placeholderTextColor={colors.nightText3}
                      selectionColor={colors.greenBright} keyboardAppearance="dark"
                      secureTextEntry={!reveal} autoCapitalize="none" autoCorrect={false}
                      textContentType="newPassword" autoFocus returnKeyType="next" blurOnSubmit={false}
                      onSubmitEditing={() => confirmRef.current?.focus()} style={s.input}
                    />
                    {passphrase.length > 0 && !ppError ? <Text maxFontSizeMultiplier={FONT_CAP} style={[s.strength, { color: strengthColor }]}>{st8.label}</Text> : null}
                    <Pressable hitSlop={10} onPress={() => { tap(); setReveal((r) => !r); }} style={{ paddingHorizontal: 14 }}>
                      <Icon name={reveal ? "eyeOff" : "eye"} size={20} color={colors.nightText2} />
                    </Pressable>
                  </View>
                  <View style={s.groupLine}>
                    <View style={{ width: `${(passphrase ? st8.score : 0) * 20}%`, height: "100%", backgroundColor: strengthColor }} />
                  </View>
                  <View style={s.groupRow}>
                    <TextInput
                      maxFontSizeMultiplier={FONT_CAP}
                      ref={confirmRef}
                      value={confirmPp} onChangeText={(v) => { setConfirmPp(v); setPpError(""); setError(""); }}
                      placeholder="Type it once more"
                      placeholderTextColor={colors.nightText3}
                      selectionColor={colors.greenBright} keyboardAppearance="dark"
                      secureTextEntry={!reveal} autoCapitalize="none" autoCorrect={false}
                      returnKeyType="go" onSubmitEditing={next} style={s.input}
                    />
                    {confirmPp.length > 0 ? (
                      <Icon name={confirmPp === passphrase ? "check" : "close"} size={18}
                        color={confirmPp === passphrase ? colors.greenBright : colors.nightText3} style={{ marginRight: 16 }} />
                    ) : null}
                  </View>
                </View>
                {ppError ? (
                  <View style={s.inlineError} accessibilityLiveRegion="polite">
                    <Icon name="info" size={16} color="#E0857C" />
                    <Text maxFontSizeMultiplier={FONT_CAP} style={s.inlineErrorText}>{ppError}</Text>
                  </View>
                ) : null}
              </Reveal>
            )}

            {step === 2 && (
              <Reveal key="s2">
                <Text maxFontSizeMultiplier={FONT_CAP} style={s.title}>Write down these words.</Text>
                <Text maxFontSizeMultiplier={FONT_CAP} style={s.sub}>If you ever forget your passphrase, these 24 words are the only way back in. Keep them on paper, somewhere safe.</Text>
                <View style={s.paper}>
                  {words.map((w, i) => (
                    <View key={i} style={s.word}>
                      <Text maxFontSizeMultiplier={FONT_CAP} style={s.wordNum}>{i + 1}</Text>
                      <Text maxFontSizeMultiplier={FONT_CAP} style={s.wordText}>{w}</Text>
                    </View>
                  ))}
                </View>
                <Pressable onPress={async () => { await Clipboard.setStringAsync(phrase); success(); setCopied(true); setTimeout(() => setCopied(false), 1800);
                    setTimeout(async () => { if ((await Clipboard.getStringAsync()) === phrase) await Clipboard.setStringAsync(""); }, 60000); }}
                  style={({ pressed }) => [s.copy, pressed && { opacity: 0.6 }]}>
                  <Icon name={copied ? "check" : "copy"} size={16} color={colors.nightText2} />
                  <Text maxFontSizeMultiplier={FONT_CAP} style={s.copyText}>{copied ? "Copied · clears in 60 seconds" : "Copy to clipboard"}</Text>
                </Pressable>
              </Reveal>
            )}

            {step === 3 && (
              <Reveal key="s3">
                <Text maxFontSizeMultiplier={FONT_CAP} style={s.title}>Check your copy.</Text>
                <Text maxFontSizeMultiplier={FONT_CAP} style={s.sub}>Tap the word that matches each number on your paper.</Text>
                <View style={{ marginTop: 24, gap: 22 }}>
                  {checks.map((c) => (
                    <View key={c.index}>
                      <Text maxFontSizeMultiplier={FONT_CAP} style={s.checkLabel}>Word {c.index + 1}</Text>
                      <View style={s.chips}>
                        {c.options.map((o) => {
                          const on = picked[c.index] === o;
                          return (
                            <Pressable key={o} onPress={() => { tap(); setError(""); setPicked((p) => ({ ...p, [c.index]: o })); }}
                              style={[s.chip, on && s.chipOn]}>
                              <Text maxFontSizeMultiplier={FONT_CAP} style={[s.chipText, on && { color: colors.night }]}>{o}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                </View>
              </Reveal>
            )}
          </ScrollView>

          <View style={{ paddingHorizontal: 28, paddingBottom: 8 }}>
            <Text maxFontSizeMultiplier={FONT_CAP} style={s.error} accessibilityLiveRegion="polite">{error}</Text>
            <PrimaryButton tone="light" busy={busy || (step === 0 && choice === "checking")} disabled={!canNext}
              label={restoreFirst ? "Restore my vault" : step === 0 ? "Create my vault" : step === 2 ? "I've written them down" : step === 3 ? "Seal the vault" : "Continue"}
              onPress={next} />
            {step === 0 && keysV2Enabled() && !restoreFirst ? (
              <Pressable hitSlop={8} accessibilityRole="button" onPress={() => { tap(); router.push("/restore"); }} style={{ alignItems: "center", marginTop: 16, minHeight: 44, justifyContent: "center" }}>
                <Text maxFontSizeMultiplier={FONT_CAP} style={s.link}>Restore my vault</Text>
              </Pressable>
            ) : null}
            {step === 0 && keysV2Enabled() ? (
              <Pressable hitSlop={8} accessibilityRole="button" onPress={() => { tap(); router.push("/people/accept" as any); }} style={{ alignItems: "center", marginTop: 4, minHeight: 44, justifyContent: "center" }}>
                <Text maxFontSizeMultiplier={FONT_CAP} style={s.link}>I was invited</Text>
              </Pressable>
            ) : null}
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
      {seal ? (
        <Animated.View entering={FadeIn.duration(380)} style={s.ceremony}>
          <Seal state={seal === "open" ? "sealed" : "loading"} size={168} scheme="dark" />
          <Animated.Text maxFontSizeMultiplier={FONT_CAP} key={seal} entering={FadeIn.duration(300)} style={s.ceremonyTitle}>
            {seal === "open" ? "Sealed." : "Sealing your vault"}
          </Animated.Text>
          <Text maxFontSizeMultiplier={FONT_CAP} style={s.ceremonySub}>
            {seal === "open" ? "Only your passphrase or your 24 words can open it." : "Your keys are being made on this phone. Nothing leaves it unencrypted."}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  ceremony: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.night, alignItems: "center", justifyContent: "center", paddingHorizontal: 40 },
  ceremonyTitle: { ...type.title1, color: colors.nightText, marginTop: 40, textAlign: "center" },
  ceremonySub: { fontSize: 15, lineHeight: 22, color: colors.nightText2, marginTop: 10, textAlign: "center", letterSpacing: -0.15, maxWidth: 300 },
  header: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20 },
  progress: { flexDirection: "row", gap: 6 },
  progressBar: { width: 28, height: 3, borderRadius: 2, backgroundColor: colors.nightLine },
  kicker: { fontSize: 13, fontWeight: "600", color: colors.nightText3, marginTop: 20, letterSpacing: -0.05 },
  title: { ...type.title1, color: colors.nightText, marginTop: 8 },
  sub: { fontSize: 16, lineHeight: 23, color: colors.nightText2, marginTop: 12, letterSpacing: -0.2 },
  promise: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 4 },
  promiseText: { color: colors.nightText, fontSize: 16, letterSpacing: -0.25 },
  group: { marginTop: 24, borderRadius: 18, borderWidth: 1, borderColor: colors.nightLine, backgroundColor: colors.nightField, overflow: "hidden" },
  groupRow: { flexDirection: "row", alignItems: "center", minHeight: 56 },
  groupLine: { height: 2, backgroundColor: colors.nightLine, marginHorizontal: 18, borderRadius: 1, overflow: "hidden" },
  strength: { fontSize: 13, fontWeight: "600", letterSpacing: -0.1 },
  field: { flexDirection: "row", alignItems: "center", borderRadius: 16, borderWidth: 1, borderColor: colors.nightLine, backgroundColor: colors.nightField, minHeight: 56 },
  input: { flex: 1, color: colors.nightText, fontSize: 17, paddingHorizontal: 18, paddingVertical: 14, letterSpacing: -0.2 },
  meter: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 14, paddingHorizontal: 2 },
  meterBar: { flex: 1, maxWidth: 34, height: 3, borderRadius: 2, backgroundColor: colors.nightLine },
  meterLabel: { color: colors.nightText2, fontSize: 13, marginLeft: 8 },
  paper: { marginTop: 26, backgroundColor: "#F3EFE4", borderRadius: 20, paddingVertical: 18, paddingHorizontal: 14, flexDirection: "row", flexWrap: "wrap" },
  word: { width: "33.33%", flexDirection: "row", alignItems: "baseline", paddingVertical: 7, paddingHorizontal: 6 },
  wordNum: { width: 22, fontSize: 11, fontWeight: "500", color: colors.text3, fontVariant: ["tabular-nums"] },
  wordText: { fontFamily: fonts.serif, fontSize: 18, color: colors.text, letterSpacing: -0.2 },
  copy: { flexDirection: "row", alignItems: "center", alignSelf: "center", gap: 8, marginTop: 18, paddingVertical: 8, paddingHorizontal: 14, minHeight: 44 },
  copyText: { color: colors.nightText2, fontSize: 14, fontWeight: "500" },
  checkLabel: { color: colors.nightText2, fontSize: 13, fontWeight: "600", marginBottom: 10, letterSpacing: 0.2 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 16, minHeight: 44, paddingVertical: 8, borderRadius: 22, borderWidth: 1, borderColor: colors.nightLine, backgroundColor: colors.nightField, justifyContent: "center" },
  chipOn: { backgroundColor: colors.nightText, borderColor: colors.nightText },
  chipText: { color: colors.nightText, fontSize: 15, fontWeight: "500", letterSpacing: -0.2 },
  inlineError: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 12, paddingHorizontal: 4 },
  inlineErrorText: { flex: 1, color: "#E0857C", fontSize: 14, lineHeight: 20, letterSpacing: -0.1 },
  error: { color: "#E0857C", fontSize: 13, minHeight: 18, marginBottom: 8, textAlign: "center" },
  working: { color: colors.nightText2, fontSize: 13, textAlign: "center", marginBottom: 10 },
  link: { color: colors.nightText2, fontSize: 14, fontWeight: "500" }
});
