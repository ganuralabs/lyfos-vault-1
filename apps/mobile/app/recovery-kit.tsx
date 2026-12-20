// Recovery Kit (KEY-DESIGN-v2 section 2). Main path: print or save a one-page PDF with a QR code.
// Alternative: write the 24 words by hand. Both end in a check: pick the right word, three times.
// Props come from route params in the real flow; the preview route generates a demo phrase.
// Look: the page is a sheet of paper (RecoveryPaper); the ring sits at 112 on the first and last steps.

import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, useWindowDimensions, Animated } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router, useLocalSearchParams } from "expo-router";
import { BlurView } from "expo-blur";

import { Icon } from "../src/icons";
import { Button, Press, Txt, tap, success, warn, useReducedMotion } from "../src/ui";
import { gutterFor, radii, type, fontCaps, tabular } from "../src/theme";
import { useTheme } from "../src/ThemeContext";
import { generateRecoveryPhrase, pickChallengeIndexes } from "../src/lib/keys/recoveryKit";
import { randomInt } from "../src/lib/keys/bytes";
import { optionState } from "../src/lib/keys/kitLayout";
import { recovery } from "../src/lib/screenCopy";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { Seal } from "../src/components/Seal";
import { RecoveryPaper } from "../src/components/kit/RecoveryPaper";
import { makeKitPdf, shareKitPdf } from "../src/lib/keys/kitPdf";
import { useSecureScreen } from "../src/lib/useSecureScreen";

type Step = "intro" | "save" | "words" | "check" | "done";
const ORDER: Step[] = ["intro", "save", "check", "done"];

function decoys(words: string[], idx: number): string[] {
  const set = new Set<string>([words[idx]]);
  while (set.size < 4) set.add(wordlist[randomInt(wordlist.length)]);
  const arr = [...set];
  for (let i = arr.length - 1; i > 0; i--) { const j = randomInt(i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

export default function RecoveryKitScreen({ phrase: given, ownerName = "", onDone }: { phrase?: string; ownerName?: string; onDone?: () => void }) {
  const { c, statusBar } = useTheme();
  const { preview } = useLocalSearchParams<{ preview?: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);
  const phrase = useMemo(() => given ?? generateRecoveryPhrase(), [given]);
  const words = useMemo(() => phrase.split(" "), [phrase]);
  const asked = useMemo(() => [...pickChallengeIndexes(3)].sort((a, b) => a - b), []);
  const choices = useMemo(() => asked.map((i) => decoys(words, i)), [asked, words]);
  const [step, setStep] = useState<Step>(preview === "selected" ? "check" : preview === "preparing" ? "save" : "intro");
  const [picked, setPicked] = useState<(string | null)[]>([null, null, null]);
  const [checked, setChecked] = useState(false);
  const [q, setQ] = useState(0);
  const reduced = useReducedMotion();
  const fade = useRef(new Animated.Value(1)).current;
  const rise = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) { fade.setValue(1); rise.setValue(0); return; }
    fade.setValue(0); rise.setValue(8);
    const cfg = { duration: 300, useNativeDriver: true };
    Animated.parallel([Animated.timing(fade, { toValue: 1, ...cfg }), Animated.timing(rise, { toValue: 0, ...cfg })]).start();
  }, [step, q, reduced, fade, rise]);
  useEffect(() => { if (preview === "selected") setPicked([words[asked[0]], null, null]); }, [preview, words, asked]);
  function doShake() {
    if (reduced) return;
    Animated.sequence([6, -6, 6, -6, 0].map((v) => Animated.timing(shake, { toValue: v, duration: 60, useNativeDriver: true }))).start();
  }
  const [busy, setBusy] = useState(preview === "preparing");
  const [pdfNote, setPdfNote] = useState<string | null>(null);
  const [pdfFailed, setPdfFailed] = useState(false);

  const sensitive = step === "save" || step === "words";
  const { covered } = useSecureScreen(sensitive);

  const wrongAt = picked.map((p, i) => p !== null && p !== words[asked[i]]);
  const hasWrong = checked && wrongAt.some(Boolean);

  function go(s: Step) { tap(); if (s === "check") { setQ(0); setPicked([null, null, null]); setChecked(false); } setStep(s); }
  async function printKit() {
    setBusy(true); setPdfNote(null); setPdfFailed(false);
    try {
      const uri = await makeKitPdf({ phrase, ownerName, dateISO: new Date().toISOString().slice(0, 10), appName: "Lyfos" });
      await shareKitPdf(uri);
      setPdfNote("Saved. Keep it with your will and property papers.");
    } catch (e) {
      setPdfFailed(true); setPdfNote("Couldn't make the page just now. Try again, or write the words by hand.");
    } finally { setBusy(false); }
  }
  function verifyWith(ps: (string | null)[]) {
    const bad = ps.map((p, i) => p !== words[asked[i]]);
    if (bad.some(Boolean)) { warn(); setChecked(true); setQ(bad.findIndex(Boolean)); doShake(); return; }
    success(); setStep("done");
  }
  function finish() { if (onDone) onDone(); else if (router.canGoBack()) router.back(); else router.replace("/"); }
  const pos = Math.max(0, ORDER.indexOf(step === "words" ? "save" : step));
  const dateLabel = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={statusBar} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 16, paddingHorizontal: gutter, paddingBottom: insets.bottom + 16 }}>
        <View style={st.bars} accessible accessibilityLabel={`Step ${pos + 1} of ${ORDER.length}`}>
          {ORDER.map((s, i) => <View key={s} style={[st.bar, { backgroundColor: i <= pos ? c.text : c.track }]} />)}
        </View>

        <Animated.View style={{ flex: 1, opacity: fade, transform: [{ translateY: rise }] }}>
          {step === "intro" && (
            <View style={{ flex: 1 }}>
              <View style={{ flex: 0.5, minHeight: 8 }} />
              <View style={{ alignSelf: "flex-start" }}><Seal state="idle" size={112} /></View>
              <Txt variant="title" accessibilityRole="header" style={{ marginTop: 32 }}>{recovery.introTitle}</Txt>
              <Txt variant="body" style={{ marginTop: 12 }}>{recovery.introBody}</Txt>
              <Txt variant="caption" style={{ marginTop: 12 }}>{recovery.introCaption}</Txt>
              <View style={{ flex: 1, minHeight: 24 }} />
              <Button label={recovery.printCta} onPress={() => go("save")} />
              <Button variant="text" label={recovery.handCta} onPress={() => go("words")} style={st.textBtn} />
            </View>
          )}

          {step === "save" && (
            <View style={{ flex: 1 }}>
              <Txt variant="heading" accessibilityRole="header">{recovery.saveTitle}</Txt>
              <Txt variant="body" style={{ marginTop: 4, color: c.text2 }}>Your 24 words and a QR code on one page. Scan the code on a new phone to open your vault. Print it, or save it to Files.</Txt>
              <View style={{ marginTop: 24 }}>
                <RecoveryPaper compact words={words} qr={`lyfos-kit:1:${phrase}`} owner={ownerName} date={dateLabel} />
              </View>
              {pdfNote ? <Txt variant="caption" style={{ marginTop: 12 }} accessibilityLiveRegion="polite">{pdfNote}</Txt> : null}
              <View style={{ flex: 1, minHeight: 24 }} />
              <Button label={pdfFailed ? "Try again" : "Print or save as PDF"} busy={busy} busyLabel="Preparing" onPress={printKit} icon="arrowUp" />
              <Button variant="text" label="Show the words" onPress={() => go("words")} style={st.textBtn} />
              <Button variant="text" label="I've saved it" onPress={() => go("check")} style={st.textBtn} />
            </View>
          )}

          {step === "words" && (
            <View style={{ flex: 1 }}>
              <Txt variant="heading" accessibilityRole="header">{recovery.wordsTitle}</Txt>
              <Txt variant="body" style={{ marginTop: 4, color: c.text2 }}>On paper, in order. Keep it with your will and property papers.</Txt>
              <View style={{ marginTop: 24 }}>
                <RecoveryPaper words={words} />
              </View>
              <View style={{ flex: 1, minHeight: 24 }} />
              <Button label="I've written them down" onPress={() => go("check")} />
              <Button variant="text" label="Print or save instead" onPress={() => go("save")} style={st.textBtn} />
            </View>
          )}

          {step === "check" && (
            <View style={{ flex: 1 }}>
              <Txt variant="heading" accessibilityRole="header">{recovery.checkTitle}</Txt>
              <Txt variant="caption" style={[tabular, { marginTop: 4 }]}>Question {q + 1} of 3</Txt>
              <Animated.View style={{ marginTop: 32, transform: [{ translateX: shake }] }}>
                <Txt variant="bodyMedium" style={tabular}>Which is word {asked[q] + 1}?</Txt>
                <View style={st.opts}>
                  {choices[q].map((w) => {
                    const state = optionState(picked[q], w, words[asked[q]], checked);
                    const on = state !== "idle";
                    const bad = state === "wrong";
                    return (
                      <Press
                        key={w} accessibilityRole="button" accessibilityLabel={`Word ${asked[q] + 1}, option ${w}`} accessibilityState={{ selected: on }}
                        pressedStyle={!on && { backgroundColor: c.raised }}
                        onPress={() => {
                          setChecked(false);
                          const next = picked.map((x, j) => (j === q ? w : x));
                          setPicked(next);
                          if (next.every(Boolean)) setTimeout(() => verifyWith(next), 320);
                          else { const nq = next.findIndex((x, j) => !x && j !== q); setTimeout(() => setQ(nq >= 0 ? nq : Math.min(2, q + 1)), 220); }
                        }}
                        style={[st.opt, {
                          backgroundColor: bad ? c.surface : on ? c.accentSoft : c.surface,
                          borderColor: bad ? c.danger : on ? c.accent : c.faint,
                          borderWidth: on ? 1.5 : 1
                        }]}
                      >
                        <Text maxFontSizeMultiplier={fontCaps.body} style={[type.bodyMedium, { color: bad ? c.danger : c.text, flex: 1 }]}>{w}</Text>
                        {on ? <Icon name={bad ? "close" : "check"} size={20} color={bad ? c.danger : c.accent} /> : null}
                      </Press>
                    );
                  })}
                </View>
              </Animated.View>
              <View accessibilityLiveRegion="polite">
                {hasWrong ? <Txt variant="body" style={{ color: c.danger, marginTop: 16 }}>Not quite. Look at your page and try again.</Txt> : null}
              </View>
              <View style={{ flex: 1, minHeight: 24 }} />
              {q > 0 ? <Button variant="text" label="Previous question" onPress={() => setQ((n) => Math.max(0, n - 1))} style={st.textBtn} /> : null}
              <Button variant="text" label="Show my page again" onPress={() => go("save")} style={st.textBtn} />
            </View>
          )}

          {step === "done" && (
            <View style={{ flex: 1 }}>
              <View style={{ flex: 0.5, minHeight: 8 }} />
              <View style={{ alignSelf: "flex-start" }}><Seal state="sealed" size={112} /></View>
              <Txt variant="heading" accessibilityRole="header" style={{ marginTop: 32 }}>{recovery.savedTitle}</Txt>
              <Txt variant="body" style={{ marginTop: 4, color: c.text2 }}>{recovery.savedBody}</Txt>
              <View style={{ flex: 1, minHeight: 24 }} />
              <Button label="Continue" onPress={finish} />
            </View>
          )}
        </Animated.View>
      </ScrollView>
      {sensitive && covered ? (
        <BlurView intensity={90} tint={statusBar === "light" ? "dark" : "light"} style={StyleSheet.absoluteFill} pointerEvents="none">
          <View style={st.coverCenter}><Icon name="lock" size={28} color={c.text3} /></View>
        </BlurView>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  bars: { flexDirection: "row", gap: 6, marginBottom: 32 },
  bar: { height: 4, flex: 1, borderRadius: 2 },
  opts: { gap: 12, marginTop: 16 },
  opt: { minHeight: 56, flexDirection: "row", alignItems: "center", borderRadius: radii.control, paddingHorizontal: 16 },
  textBtn: { alignSelf: "center", marginTop: 4 },
  coverCenter: { flex: 1, alignItems: "center", justifyContent: "center" }
});
