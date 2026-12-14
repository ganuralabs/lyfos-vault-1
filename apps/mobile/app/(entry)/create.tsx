// First run. Four calm beats on the night ground:
//   0 Welcome — what Lyfos is, in one breath
//   1 Passphrase — with a live strength meter
//   2 Recovery words — numbered, copyable, a paper-like card
//   3 Confirm — tap three requested words (no 24-word retyping)

import React, { useMemo, useState } from "react";
import { View, Text, TextInput, ScrollView, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Keyboard } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";

import { useApp } from "../../src/AppContext";
import { generateRecoveryPhrase } from "../../src/lib/vaultRecord";
import { LockSeal } from "../../src/components/Seal";
import { Icon } from "../../src/icons";
import { PrimaryButton, Reveal, tap, success, warn } from "../../src/ui";
import { colors, fonts } from "../../src/theme";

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
  const { createVault, enterDemoVault } = useApp();
  const [step, setStep] = useState<Step>(0);
  const [passphrase, setPassphrase] = useState("");
  const [confirmPp, setConfirmPp] = useState("");
  const [reveal, setReveal] = useState(false);
  const [phrase] = useState(() => generateRecoveryPhrase());
  const words = useMemo(() => phrase.split(" "), [phrase]);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Three positions to verify, plus a shuffled choice set per position.
  const checks = useMemo(() => {
    const idx = new Set<number>();
    while (idx.size < 3) idx.add(Math.floor(Math.random() * 24));
    return [...idx].sort((a, b) => a - b).map((i) => {
      const decoys = new Set<string>([words[i]]);
      while (decoys.size < 4) decoys.add(words[Math.floor(Math.random() * 24)]);
      return { index: i, options: [...decoys].sort(() => Math.random() - 0.5) };
    });
  }, [words]);
  const [picked, setPicked] = useState<Record<number, string>>({});

  const st8 = strength(passphrase);

  function next() {
    setError("");
    if (step === 0) { setStep(1); return; }
    if (step === 1) {
      if (passphrase.length < 12) { warn(); return setError("Use at least 12 characters. A short sentence works well."); }
      if (passphrase !== confirmPp) { warn(); return setError("The two passphrases don't match."); }
      Keyboard.dismiss(); setStep(2); return;
    }
    if (step === 2) { setStep(3); return; }
    if (step === 3) finish();
  }

  async function finish() {
    const ok = checks.every((c) => picked[c.index] === words[c.index]);
    if (!ok) { warn(); return setError("One of those words isn't right. Check your written copy."); }
    try {
      setBusy(true);
      await new Promise((r) => setTimeout(r, 60));
      await createVault({ passphrase, recoveryPhrase: phrase });
      success();
      router.replace("/(tabs)/home");
    } catch (err: any) {
      warn();
      setError(err?.message || "Couldn't create the vault.");
    } finally {
      setBusy(false);
    }
  }

  const allPicked = checks.every((c) => picked[c.index]);
  const canNext = step === 0 || step === 2 || (step === 1 && passphrase.length > 0 && confirmPp.length > 0) || (step === 3 && allPicked);

  return (
    <View style={{ flex: 1, backgroundColor: colors.night }}>
      <StatusBar style="light" />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <SafeAreaView style={{ flex: 1 }}>
          {/* Header: back + progress hairlines */}
          <View style={s.header}>
            <View style={{ width: 40 }}>
              {step > 0 ? (
                <Pressable hitSlop={12} onPress={() => { tap(); setError(""); setStep((x) => (x - 1) as Step); }}>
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
                <Reveal><LockSeal phase="idle" size={150} /></Reveal>
                <Reveal delay={120}><Text style={[s.title, { textAlign: "center", marginTop: 40 }]}>Everything your family{"\n"}will one day need.</Text></Reveal>
                <Reveal delay={220}>
                  <Text style={[s.sub, { textAlign: "center" }]}>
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
                      <Text style={s.promiseText}>{t}</Text>
                    </View>
                  ))}
                </Reveal>
              </View>
            )}

            {step === 1 && (
              <Reveal key="s1">
                <Text style={s.kicker}>Step 1 of 3</Text>
                <Text style={s.title}>Choose a passphrase.</Text>
                <Text style={s.sub}>You'll type it to open Lyfos. Lyfos never sees it and can't reset it — a short sentence is easier to remember than a password.</Text>
                <View style={[s.field, { marginTop: 28 }]}>
                  <TextInput
                    value={passphrase} onChangeText={setPassphrase}
                    placeholder="e.g. mango tree behind grandma's house"
                    placeholderTextColor={colors.nightText3}
                    selectionColor={colors.greenBright}
                    secureTextEntry={!reveal} autoCapitalize="none" autoCorrect={false}
                    textContentType="newPassword" autoFocus style={s.input}
                  />
                  <Pressable hitSlop={10} onPress={() => { tap(); setReveal((r) => !r); }} style={{ paddingHorizontal: 14 }}>
                    <Icon name={reveal ? "eyeOff" : "eye"} size={20} color={colors.nightText2} />
                  </Pressable>
                </View>
                <View style={s.meter}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <View key={n} style={[s.meterBar, n <= st8.score && { backgroundColor: st8.score <= 1 ? "#E0857C" : st8.score <= 2 ? "#D9A85B" : colors.greenBright }]} />
                  ))}
                  <Text style={s.meterLabel}>{st8.label}</Text>
                </View>
                <View style={[s.field, { marginTop: 14 }]}>
                  <TextInput
                    value={confirmPp} onChangeText={setConfirmPp}
                    placeholder="Type it once more"
                    placeholderTextColor={colors.nightText3}
                    selectionColor={colors.greenBright}
                    secureTextEntry={!reveal} autoCapitalize="none" autoCorrect={false}
                    returnKeyType="next" onSubmitEditing={next} style={s.input}
                  />
                  {confirmPp.length > 0 && confirmPp === passphrase ? <Icon name="check" size={20} color={colors.greenBright} style={{ marginRight: 14 }} /> : null}
                </View>
              </Reveal>
            )}

            {step === 2 && (
              <Reveal key="s2">
                <Text style={s.kicker}>Step 2 of 3</Text>
                <Text style={s.title}>Write down these words.</Text>
                <Text style={s.sub}>If you ever forget your passphrase, these 24 words are the only way back in. Keep them on paper, somewhere safe.</Text>
                <View style={s.paper}>
                  {words.map((w, i) => (
                    <View key={i} style={s.word}>
                      <Text style={s.wordNum}>{i + 1}</Text>
                      <Text style={s.wordText}>{w}</Text>
                    </View>
                  ))}
                </View>
                <Pressable onPress={async () => { await Clipboard.setStringAsync(phrase); success(); setCopied(true); setTimeout(() => setCopied(false), 1800); }}
                  style={({ pressed }) => [s.copy, pressed && { opacity: 0.6 }]}>
                  <Icon name={copied ? "check" : "copy"} size={16} color={colors.nightText2} />
                  <Text style={s.copyText}>{copied ? "Copied" : "Copy to clipboard"}</Text>
                </Pressable>
              </Reveal>
            )}

            {step === 3 && (
              <Reveal key="s3">
                <Text style={s.kicker}>Step 3 of 3</Text>
                <Text style={s.title}>Prove you have them.</Text>
                <Text style={s.sub}>Pick the right word for each position from your written copy.</Text>
                <View style={{ marginTop: 24, gap: 22 }}>
                  {checks.map((c) => (
                    <View key={c.index}>
                      <Text style={s.checkLabel}>Word {c.index + 1}</Text>
                      <View style={s.chips}>
                        {c.options.map((o) => {
                          const on = picked[c.index] === o;
                          return (
                            <Pressable key={o} onPress={() => { tap(); setError(""); setPicked((p) => ({ ...p, [c.index]: o })); }}
                              style={[s.chip, on && s.chipOn]}>
                              <Text style={[s.chipText, on && { color: colors.night }]}>{o}</Text>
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
            <Text style={s.error}>{error}</Text>
            {busy ? <Text style={s.working}>Sealing your vault on this device…</Text> : null}
            <PrimaryButton tone="light" busy={busy} disabled={!canNext}
              label={step === 0 ? "Create my vault" : step === 2 ? "I've written them down" : step === 3 ? "Seal the vault" : "Continue"}
              onPress={next} />
            {step === 0 && __DEV__ ? (
              <Pressable hitSlop={8} onPress={() => { tap(); enterDemoVault(); router.replace("/(tabs)/home"); }} style={{ alignItems: "center", marginTop: 16 }}>
                <Text style={s.link}>Explore a demo vault</Text>
              </Pressable>
            ) : null}
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  header: { height: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20 },
  progress: { flexDirection: "row", gap: 6 },
  progressBar: { width: 28, height: 3, borderRadius: 2, backgroundColor: colors.nightLine },
  kicker: { fontSize: 13, fontWeight: "600", color: colors.nightText3, marginTop: 20, letterSpacing: -0.05 },
  title: { fontFamily: fonts.serif, fontSize: 38, lineHeight: 42, color: colors.nightText, marginTop: 8, letterSpacing: -0.4 },
  sub: { fontSize: 16, lineHeight: 23, color: colors.nightText2, marginTop: 12, letterSpacing: -0.2 },
  promise: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 4 },
  promiseText: { color: colors.nightText, fontSize: 16, letterSpacing: -0.25 },
  field: { flexDirection: "row", alignItems: "center", borderRadius: 16, borderWidth: 1, borderColor: colors.nightLine, backgroundColor: colors.nightField, minHeight: 56 },
  input: { flex: 1, color: colors.nightText, fontSize: 17, paddingHorizontal: 18, paddingVertical: 14, letterSpacing: -0.2 },
  meter: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 12, paddingHorizontal: 2 },
  meterBar: { flex: 1, maxWidth: 34, height: 3, borderRadius: 2, backgroundColor: colors.nightLine },
  meterLabel: { color: colors.nightText2, fontSize: 13, marginLeft: 8 },
  paper: { marginTop: 26, backgroundColor: "#F3EFE4", borderRadius: 20, paddingVertical: 18, paddingHorizontal: 14, flexDirection: "row", flexWrap: "wrap" },
  word: { width: "33.33%", flexDirection: "row", alignItems: "baseline", paddingVertical: 7, paddingHorizontal: 6 },
  wordNum: { width: 20, fontSize: 11, color: "#A39C8C", fontVariant: ["tabular-nums"] },
  wordText: { fontSize: 15, color: colors.text, fontWeight: "500", letterSpacing: -0.2 },
  copy: { flexDirection: "row", alignItems: "center", alignSelf: "center", gap: 8, marginTop: 18, paddingVertical: 8, paddingHorizontal: 14 },
  copyText: { color: colors.nightText2, fontSize: 14, fontWeight: "500" },
  checkLabel: { color: colors.nightText2, fontSize: 13, fontWeight: "600", marginBottom: 10, letterSpacing: 0.2 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 16, height: 42, borderRadius: 21, borderWidth: 1, borderColor: colors.nightLine, backgroundColor: colors.nightField, justifyContent: "center" },
  chipOn: { backgroundColor: colors.nightText, borderColor: colors.nightText },
  chipText: { color: colors.nightText, fontSize: 15, fontWeight: "500", letterSpacing: -0.2 },
  error: { color: "#E0857C", fontSize: 13, minHeight: 18, marginBottom: 8, textAlign: "center" },
  working: { color: colors.nightText2, fontSize: 13, textAlign: "center", marginBottom: 10 },
  link: { color: colors.nightText2, fontSize: 14, fontWeight: "500" }
});
