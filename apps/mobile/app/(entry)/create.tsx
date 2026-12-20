// First run. Four calm beats, on the system appearance (only the welcome screen is always dark):
//   0 Vault choice: what Lyfos is, in one breath
//   1 Passphrase, with a live strength meter
//   2 Recovery words, numbered, copyable, on a sheet of paper
//   3 Confirm: tap three requested words (no 24-word retyping)

import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, TextInput, ScrollView, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Keyboard, useWindowDimensions } from "react-native";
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
import { Button, Chip, Reveal, Txt, tap, success, warn, FONT_CAP, hitSlop44 } from "../../src/ui";
import { RecoveryPaper } from "../../src/components/kit/RecoveryPaper";
import { gutterFor, layout, radii, type } from "../../src/theme";
import { useTheme } from "../../src/ThemeContext";
import { balanceHeadline, vaultChoice } from "../../src/lib/screenCopy";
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
  const { c, statusBar, isDark } = useTheme();
  const { width, height } = useWindowDimensions();
  const gutter = gutterFor(width);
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

  const strengthColor = st8.score <= 1 ? c.danger : st8.score <= 2 ? c.amberInk : c.accent;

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

  const ring = height < 700 ? 72 : 96;
  const kbd = isDark ? "dark" : "light";
  const compact = height < 700;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={statusBar} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <SafeAreaView style={{ flex: 1 }}>
          {/* Header: back + progress */}
          <View style={s.header}>
            <View style={{ width: 40 }}>
              {step > 0 ? (
                <Pressable hitSlop={hitSlop44(24, 24)} accessibilityRole="button" accessibilityLabel="Back" onPress={() => { tap(); setError(""); setPpError(""); setStep((x) => (x - 1) as Step); }}>
                  <Icon name="chevronLeft" size={24} color={c.text} />
                </Pressable>
              ) : null}
            </View>
            <View style={s.progress} accessible accessibilityLabel={`Step ${step + 1} of 4`}>
              {[0, 1, 2, 3].map((n) => (
                <View key={n} style={[s.progressBar, { backgroundColor: step >= n ? c.text : c.track }]} />
              ))}
            </View>
            <View style={{ width: 40 }} />
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 24, flexGrow: 1 }}>
            {step === 0 && (
              <View key="s0" style={{ flex: 1, justifyContent: "center", alignItems: "center", paddingTop: compact ? 0 : 16 }}>
                <Reveal><Seal state="idle" size={ring} /></Reveal>
                <Reveal delay={120} style={{ alignSelf: "stretch" }}>
                  <Txt
                    variant="title" accessibilityRole="header" numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.82}
                    {...(Platform.OS === "android" ? { textBreakStrategy: "balanced" as const } : {})}
                    style={{ textAlign: "center", marginTop: 32 }}
                  >{balanceHeadline(vaultChoice.headline)}</Txt>
                </Reveal>
                <Reveal delay={220}>
                  <Txt variant="body" style={{ textAlign: "center", color: c.text2, marginTop: 12, maxWidth: 320 }}>
                    Accounts, IDs, policies and the instructions only you know, sealed on this phone with a key only you hold.
                  </Txt>
                </Reveal>
                <Reveal delay={320} style={{ marginTop: 32, alignSelf: "stretch", gap: 12 }}>
                  {[
                    ["lock", vaultChoice.bullets[0]],
                    ["device", vaultChoice.bullets[1]],
                    ["circle", vaultChoice.bullets[2]]
                  ].map(([ic, t]) => (
                    <View key={t} style={s.promise}>
                      <Icon name={ic as any} size={20} color={c.text2} />
                      <Text maxFontSizeMultiplier={FONT_CAP} style={[type.body, { color: c.text, marginLeft: 12, flex: 1 }]}>{t}</Text>
                    </View>
                  ))}
                </Reveal>
              </View>
            )}

            {step === 1 && (
              <Reveal key="s1">
                <Txt variant="title" accessibilityRole="header">Choose a passphrase</Txt>
                <Txt variant="body" style={{ color: c.text2, marginTop: 8 }}>You'll type it to open Lyfos. Lyfos never sees it and can't reset it. A short sentence is easier to remember than a password.</Txt>
                <View style={[s.group, { backgroundColor: c.raised, borderColor: c.hairline }]}>
                  <View style={s.groupRow}>
                    <TextInput
                      maxFontSizeMultiplier={FONT_CAP}
                      value={passphrase} onChangeText={(v) => { setPassphrase(v); setPpError(""); setError(""); }}
                      placeholder="Passphrase"
                      placeholderTextColor={c.text3}
                      selectionColor={c.accent} keyboardAppearance={kbd}
                      secureTextEntry={!reveal} autoCapitalize="none" autoCorrect={false}
                      textContentType="newPassword" autoFocus returnKeyType="next" blurOnSubmit={false}
                      onSubmitEditing={() => confirmRef.current?.focus()} style={[type.body, s.input, { color: c.text }]}
                    />
                    {passphrase.length > 0 && !ppError ? <Text maxFontSizeMultiplier={FONT_CAP} style={[type.captionMedium, { color: strengthColor }]}>{st8.label}</Text> : null}
                    <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={reveal ? "Hide passphrase" : "Show passphrase"} onPress={() => { tap(); setReveal((r) => !r); }} style={{ paddingHorizontal: 14 }}>
                      <Icon name={reveal ? "eyeOff" : "eye"} size={20} color={c.text2} />
                    </Pressable>
                  </View>
                  <View style={[s.groupLine, { backgroundColor: c.track }]}>
                    <View style={{ width: `${(passphrase ? st8.score : 0) * 20}%`, height: "100%", backgroundColor: strengthColor }} />
                  </View>
                  <View style={s.groupRow}>
                    <TextInput
                      maxFontSizeMultiplier={FONT_CAP}
                      ref={confirmRef}
                      value={confirmPp} onChangeText={(v) => { setConfirmPp(v); setPpError(""); setError(""); }}
                      placeholder="Type it once more"
                      placeholderTextColor={c.text3}
                      selectionColor={c.accent} keyboardAppearance={kbd}
                      secureTextEntry={!reveal} autoCapitalize="none" autoCorrect={false}
                      returnKeyType="go" onSubmitEditing={next} style={[type.body, s.input, { color: c.text }]}
                    />
                    {confirmPp.length > 0 ? (
                      <Icon name={confirmPp === passphrase ? "check" : "close"} size={20}
                        color={confirmPp === passphrase ? c.accent : c.text3} style={{ marginRight: 16 }} />
                    ) : null}
                  </View>
                </View>
                {ppError ? (
                  <View style={s.inlineError} accessibilityLiveRegion="polite">
                    <Icon name="info" size={16} color={c.danger} />
                    <Text maxFontSizeMultiplier={FONT_CAP} style={[type.caption, { flex: 1, color: c.danger, marginLeft: 8 }]}>{ppError}</Text>
                  </View>
                ) : null}
              </Reveal>
            )}

            {step === 2 && (
              <Reveal key="s2">
                <Txt variant="title" accessibilityRole="header">Write down these words</Txt>
                <Txt variant="body" style={{ color: c.text2, marginTop: 8 }}>If you ever forget your passphrase, these 24 words are the only way back in. Keep them on paper, somewhere safe.</Txt>
                <View style={{ marginTop: 24 }}><RecoveryPaper words={words} /></View>
                <Button variant="text" icon={copied ? "check" : "copy"} label={copied ? "Copied, clears in 60 seconds" : "Copy to clipboard"} style={{ alignSelf: "center", marginTop: 8 }}
                  onPress={async () => { await Clipboard.setStringAsync(phrase); success(); setCopied(true); setTimeout(() => setCopied(false), 1800);
                    setTimeout(async () => { if ((await Clipboard.getStringAsync()) === phrase) await Clipboard.setStringAsync(""); }, 60000); }} />
              </Reveal>
            )}

            {step === 3 && (
              <Reveal key="s3">
                <Txt variant="title" accessibilityRole="header">Check your copy</Txt>
                <Txt variant="body" style={{ color: c.text2, marginTop: 8 }}>Tap the word that matches each number on your paper.</Txt>
                <View style={{ marginTop: 24, gap: 24 }}>
                  {checks.map((ck) => (
                    <View key={ck.index}>
                      <Text maxFontSizeMultiplier={FONT_CAP} style={[type.captionMedium, { color: c.text3, marginBottom: 8 }]}>Word {ck.index + 1}</Text>
                      <View style={s.chips}>
                        {ck.options.map((o) => (
                          <Chip key={o} label={o} selected={picked[ck.index] === o} onPress={() => { setError(""); setPicked((p) => ({ ...p, [ck.index]: o })); }} />
                        ))}
                      </View>
                    </View>
                  ))}
                </View>
              </Reveal>
            )}
          </ScrollView>

          <View style={{ paddingHorizontal: gutter, paddingBottom: layout.bottomInset }}>
            <Text maxFontSizeMultiplier={FONT_CAP} style={[type.caption, { color: c.danger, minHeight: 18, marginBottom: 8, textAlign: "center" }]} accessibilityLiveRegion="polite">{error}</Text>
            <Button busy={busy || (step === 0 && choice === "checking")} disabled={!canNext}
              label={restoreFirst ? vaultChoice.restore : step === 0 ? vaultChoice.create : step === 2 ? "I've written them down" : step === 3 ? "Seal the vault" : "Continue"}
              onPress={next} />
            {step === 0 && keysV2Enabled() ? (
              <View style={s.links}>
                {!restoreFirst ? <Button variant="text" label={vaultChoice.restore} onPress={() => router.push("/restore")} /> : <View />}
                <Button variant="text" label={vaultChoice.invited} onPress={() => router.push("/people/accept" as any)} />
              </View>
            ) : null}
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
      {seal ? (
        <Animated.View entering={FadeIn.duration(300)} style={[s.ceremony, { backgroundColor: c.bg }]}>
          <Seal state={seal === "open" ? "sealed" : "loading"} size={112} />
          <Animated.View key={seal} entering={FadeIn.duration(300)} style={{ alignItems: "center" }}>
            <Txt variant="title" accessibilityRole="header" style={{ marginTop: 32, textAlign: "center" }}>{seal === "open" ? "Sealed" : "Sealing your vault"}</Txt>
            <Txt variant="body" style={{ color: c.text2, marginTop: 8, textAlign: "center", maxWidth: 300 }}>
              {seal === "open" ? "Only your passphrase or your 24 words can open it." : "Your keys are being made on this phone. Nothing leaves it unencrypted."}
            </Txt>
          </Animated.View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  ceremony: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", paddingHorizontal: 40 },
  header: { minHeight: layout.header + 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20 },
  progress: { flexDirection: "row", gap: 6 },
  progressBar: { width: 28, height: 4, borderRadius: 2 },
  promise: { flexDirection: "row", alignItems: "center", minHeight: 32 },
  group: { marginTop: 24, borderRadius: radii.control, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  groupRow: { flexDirection: "row", alignItems: "center", minHeight: layout.field },
  groupLine: { height: 2, marginHorizontal: 16, borderRadius: 1, overflow: "hidden" },
  input: { flex: 1, paddingHorizontal: 16, paddingVertical: 14 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  inlineError: { flexDirection: "row", alignItems: "flex-start", marginTop: 12, paddingHorizontal: 4 },
  links: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 }
});
