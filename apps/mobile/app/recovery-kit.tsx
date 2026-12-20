// Recovery Kit (KEY-DESIGN-v2 section 2). Main path: print or save a one-page PDF with a QR code.
// Alternative: write the 24 words by hand. Both end in a check: pick the right word, three times.
// Props come from route params in the real flow; the preview route generates a demo phrase.

import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, Pressable, useWindowDimensions, ActivityIndicator, Animated, Easing } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router, useLocalSearchParams } from "expo-router";
import { BlurView } from "expo-blur";
import Svg, { Circle, Rect, Path, G } from "react-native-svg";

import { Icon } from "../src/icons";
import { PrimaryButton, Txt, tap, success, warn, useReducedMotion } from "../src/ui";
import { gutterFor } from "../src/theme";
import { useTheme } from "../src/ThemeContext";
import { generateRecoveryPhrase, pickChallengeIndexes } from "../src/lib/keys/recoveryKit";
import { randomInt } from "../src/lib/keys/bytes";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { QRCode } from "../src/components/QRCode";
import { makeKitPdf, shareKitPdf } from "../src/lib/keys/kitPdf";
import { useSecureScreen } from "../src/lib/useSecureScreen";

type Step = "intro" | "save" | "words" | "check" | "done";
const ORDER: Step[] = ["intro", "save", "check", "done"];

function Illustration({ c, w = 300, glow = false }: { c: any; w?: number; glow?: boolean }) {
  // A page with a key on it, resting on a soft disc. Calm, no wallet look.
  return (
    <Svg width={w} height={Math.round(w * 0.764)} viewBox="0 0 220 168" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {glow ? <Circle cx="110" cy="92" r="84" fill={c.green} opacity={0.08} /> : null}
      <Circle cx="110" cy="92" r="70" fill={c.greenSoft} />
      <G rotation="-6" origin="110, 88">
        <Rect x="68" y="30" width="84" height="108" rx="12" fill={c.surface} stroke={c.hairline} strokeWidth="1.5" />
        <Rect x="80" y="44" width="36" height="6" rx="3" fill={c.text3} opacity={0.35} />
        <Rect x="80" y="58" width="58" height="5" rx="2.5" fill={c.text3} opacity={0.2} />
        <Rect x="80" y="69" width="50" height="5" rx="2.5" fill={c.text3} opacity={0.2} />
        <Rect x="80" y="80" width="54" height="5" rx="2.5" fill={c.text3} opacity={0.2} />
        <Rect x="106" y="98" width="30" height="30" rx="5" fill="none" stroke={c.green} strokeWidth="2" />
        <Rect x="112" y="104" width="7" height="7" rx="1.5" fill={c.green} />
        <Rect x="123" y="104" width="7" height="7" rx="1.5" fill={c.green} opacity={0.5} />
        <Rect x="112" y="115" width="7" height="7" rx="1.5" fill={c.green} opacity={0.5} />
      </G>
      <G rotation="28" origin="150, 62">
        <Circle cx="150" cy="62" r="17" fill={c.green} />
        <Circle cx="150" cy="62" r="6.5" fill={c.surface} />
        <Path d="M150 78 L150 124 L161 124 L161 116 L168 116 L168 108 L161 108 L161 78 Z" fill={c.green} />
      </G>
    </Svg>
  );
}

function decoys(words: string[], idx: number): string[] {
  const set = new Set<string>([words[idx]]);
  while (set.size < 4) set.add(wordlist[randomInt(wordlist.length)]);
  const arr = [...set];
  for (let i = arr.length - 1; i > 0; i--) { const j = randomInt(i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

export default function RecoveryKitScreen({ phrase: given, ownerName = "", onDone }: { phrase?: string; ownerName?: string; onDone?: () => void }) {
  const { c, statusBar, isDark } = useTheme();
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
  const introIn = useRef(new Animated.Value(0)).current;
  const seal = useRef(new Animated.Value(0.6)).current;
  const [checked, setChecked] = useState(false);
  const [q, setQ] = useState(0);
  const reduced = useReducedMotion();
  const fade = useRef(new Animated.Value(1)).current;
    const shake = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) { fade.setValue(1); return; }
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [step, q, reduced, fade]);
  useEffect(() => {
    if (step !== "intro" && step !== "done") return;
    if (reduced) { introIn.setValue(1); seal.setValue(1); return; }
    introIn.setValue(0); seal.setValue(0.6);
    Animated.timing(introIn, { toValue: 1, duration: 420, useNativeDriver: true }).start();
    if (step === "done") {
      Animated.sequence([Animated.delay(260), Animated.timing(seal, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true })]).start();
    }
  }, [step, reduced, introIn, seal]);
  useEffect(() => { if (preview === "selected") setPicked([words[asked[0]], null, null]); }, [preview, words, asked]);
  function doShake() {
    if (reduced) return;
    Animated.sequence([8, -8, 8, -8, 0].map((v) => Animated.timing(shake, { toValue: v, duration: 48, useNativeDriver: true }))).start();
  }
  const [busy, setBusy] = useState(preview === "preparing");
  const [pdfNote, setPdfNote] = useState<string | null>(null);
  const [pdfFailed, setPdfFailed] = useState(false);

  const sensitive = step === "save" || step === "words";
  const { covered } = useSecureScreen(sensitive);

  const allPicked = picked.every(Boolean);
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

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={statusBar} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 16, paddingHorizontal: gutter, paddingBottom: insets.bottom + 24 }}>
        <View style={st.dots}>
          {ORDER.map((s, i) => <View key={s} style={[st.dot, { backgroundColor: i <= pos ? c.green : c.hairline }]} />)}
        </View>

        {step === "intro" && (
          <View style={{ flex: 1 }}>
            <View style={{ flex: 1, minHeight: 16 }} />
            <Animated.View style={{ alignItems: "center", opacity: introIn, transform: [{ translateY: introIn.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }, { scale: introIn.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }}><Illustration c={c} w={300} glow={isDark} /></Animated.View>
            <Txt variant="title1" accessibilityRole="header" style={{ marginTop: 8 }}>Your recovery page</Txt>
            <Text style={[st.lead, { color: c.text }]}>If you lose this phone, this page is how you open your vault on a new one. Lyfos can't open it for you. That is what keeps it private.</Text>
            <Text style={[st.body, { color: c.text3 }]}>Print it and keep it with your will and property papers.</Text>
            <View style={{ flex: 1.2, minHeight: 24 }} />
            <PrimaryButton label="Print or save my recovery page" onPress={() => go("save")} />
            <Pressable onPress={() => go("words")} style={st.link} hitSlop={8} accessibilityRole="button"><Text style={[st.linkText, { color: c.green }]}>Write the words by hand instead</Text></Pressable>
          </View>
        )}

        {step === "save" && (
          <View style={{ flex: 1 }}>
            <Txt variant="title1" accessibilityRole="header">Your page is ready</Txt>
            <Text style={[st.body, { color: c.text3 }]}>Your 24 words and a QR code on one page. Scan the code on a new phone to open your vault. Print it, or save it to Files.</Text>
            <View style={[st.paper, { backgroundColor: c.surface, borderColor: c.hairline }]}>
              <View style={st.paperHead}>
                <View style={{ flex: 1, marginRight: 14 }}>
                  <Text style={[st.paperTitle, { color: c.text }]}>Lyfos Recovery Page</Text>
                  {ownerName ? <Text style={[st.paperSub, { color: c.text3 }]}>{ownerName}</Text> : null}
                  <Text style={[st.paperSub, { color: c.text3, marginTop: 2 }]}>{new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</Text>
                </View>
                <View style={st.qrTile}><QRCode value={`lyfos-kit:1:${phrase}`} size={72} color="#000000" bg="#FFFFFF" /></View>
              </View>
              <View style={st.miniGrid}>
                {[0, 1, 2, 3, 4, 5].map((g) => (
                  <View key={g} style={[st.miniGroup, { borderColor: c.hairline }]}>
                    {words.slice(g * 4, g * 4 + 4).map((w, k) => (
                      <Text key={k} numberOfLines={1} style={[st.miniWord, { color: c.text }]}><Text style={{ color: c.text3 }}>{g * 4 + k + 1}  </Text>{w}</Text>
                    ))}
                  </View>
                ))}
              </View>
            </View>
            {pdfNote ? <Text style={[st.note, { color: c.text3 }]}>{pdfNote}</Text> : null}
            <View style={{ flex: 1, minHeight: 20 }} />
            <PrimaryButton label={pdfFailed ? "Try Again" : "Print or save as PDF"} busy={busy} onPress={printKit} icon="arrowUp" />
            <Pressable onPress={() => go("words")} style={st.link} hitSlop={8} accessibilityRole="button"><Text style={[st.linkText, { color: c.green }]}>Show the words</Text></Pressable>
            <Pressable onPress={() => go("check")} style={st.linkTight} hitSlop={8} accessibilityRole="button"><Text style={[st.linkText, { color: c.text2, fontWeight: "600" }]}>I've saved it</Text></Pressable>
          </View>
        )}

        {step === "words" && (
          <View style={{ flex: 1 }}>
            <Txt variant="title1" accessibilityRole="header">Write these down</Txt>
            <Text style={[st.body, { color: c.text3 }]}>On paper, in order. Keep it with your will and property papers.</Text>
            <View style={st.groups}>
              {[0, 1, 2, 3, 4, 5].map((g) => (
                <View key={g} style={[st.group, { backgroundColor: c.surface }]}>
                  {words.slice(g * 4, g * 4 + 4).map((w, k) => (
                    <View key={k} style={st.wrow} accessible accessibilityLabel={`${g * 4 + k + 1}, ${w}`}>
                      <Text style={[st.num, { color: c.text3 }]}>{g * 4 + k + 1}</Text>
                      <Text style={[st.word, { color: c.text }]} maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{w}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
            <View style={{ flex: 1, minHeight: 16 }} />
            <PrimaryButton label="I've written them down" onPress={() => go("check")} />
            <Pressable onPress={() => go("save")} style={st.link} hitSlop={8} accessibilityRole="button"><Text style={[st.linkText, { color: c.green }]}>Print or save instead</Text></Pressable>
          </View>
        )}

        {step === "check" && (
          <Animated.View style={{ flex: 1, opacity: fade }}>
            <Txt variant="title1" accessibilityRole="header">Check your page</Txt>
            <Text style={[st.body, { color: c.text3 }]}>Question {q + 1} of 3</Text>
            <View style={{ flex: 0.45, minHeight: 8 }} />
            <Animated.View style={{ transform: [{ translateX: shake }] }}>
              <Text style={[st.q, { color: c.text }]}>Which is word {asked[q] + 1}?</Text>
              <View style={st.opts}>
                {choices[q].map((w) => {
                  const on = picked[q] === w;
                  const bad = checked && on && w !== words[asked[q]];
                  return (
                    <Pressable
                      key={w} accessibilityRole="button" accessibilityLabel={`Word ${asked[q] + 1}, option ${w}`} accessibilityState={{ selected: on }}
                      onPress={() => {
                        tap(); setChecked(false);
                        const next = picked.map((x, j) => (j === q ? w : x));
                        setPicked(next);
                        if (next.every(Boolean)) setTimeout(() => verifyWith(next), 320);
                        else { const nq = next.findIndex((x, j) => !x && j !== q); setTimeout(() => setQ(nq >= 0 ? nq : Math.min(2, q + 1)), 220); }
                      }}
                      style={({ pressed }) => [st.opt, { backgroundColor: on ? (bad ? c.redSoft : c.greenSoft) : c.surface, borderColor: on ? (bad ? c.red : c.green) : "transparent", transform: [{ scale: pressed ? 0.98 : 1 }] }]}
                    >
                      {on ? <Icon name={bad ? "close" : "check"} size={18} color={bad ? c.red : c.green} style={{ marginRight: 6 }} /> : null}
                      <Text style={[st.optText, { color: bad ? c.red : c.text }]} maxFontSizeMultiplier={1.3}>{w}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </Animated.View>
            <View accessibilityLiveRegion="polite">
              {hasWrong ? <Text style={[st.err, { color: c.red }]}>Not quite. Look at your page and try again.</Text> : null}
            </View>
            <View style={{ flex: 1.3, minHeight: 20 }} />
            <Pressable disabled={q === 0} onPress={() => setQ((n) => Math.max(0, n - 1))} style={[st.link, q === 0 && { opacity: 0 }]} hitSlop={8} accessibilityRole="button" accessibilityElementsHidden={q === 0} importantForAccessibility={q === 0 ? "no-hide-descendants" : "auto"}><Text style={[st.linkText, { color: c.text3 }]}>Previous question</Text></Pressable>
            <Pressable onPress={() => go("save")} style={st.link} hitSlop={8} accessibilityRole="button"><Text style={[st.linkText, { color: c.green }]}>Show my page again</Text></Pressable>
          </Animated.View>
        )}

        {step === "done" && (
          <View style={{ flex: 1 }}>
            <View style={{ flex: 0.8, minHeight: 16 }} />
            <View style={{ alignItems: "center" }}>
              <Animated.View style={{ opacity: introIn }}><Illustration c={c} w={280} glow={isDark} /></Animated.View>
              <Animated.View style={[st.seal, { backgroundColor: c.green, borderColor: c.bg, opacity: seal.interpolate({ inputRange: [0.6, 1], outputRange: [0, 1] }), transform: [{ scale: seal }] }]}><Icon name="check" size={26} color={c.onInk} /></Animated.View>
            </View>
            <Txt variant="title1" accessibilityRole="header" style={{ marginTop: 8 }}>Page saved</Txt>
            <Text style={[st.lead, { color: c.text }]}>Your vault can come back on any phone.</Text>
            <Text style={[st.body, { color: c.text3 }]}>Keep the page where your family will find it.</Text>
            <View style={{ flex: 1.2 }} />
            <PrimaryButton label="Continue" onPress={finish} />
          </View>
        )}
      </ScrollView>
      {sensitive && covered ? (
        <BlurView intensity={90} tint={statusBar === "light" ? "dark" : "light"} style={StyleSheet.absoluteFill} pointerEvents="none">
          <View style={st.coverCenter}><ActivityIndicator animating={false} /><Icon name="lock" size={28} color={c.text3} /></View>
        </BlurView>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  dots: { flexDirection: "row", gap: 6, marginBottom: 20 },
  dot: { height: 4, flex: 1, borderRadius: 2 },
  seal: { position: "absolute", right: 38, bottom: 8, width: 52, height: 52, borderRadius: 26, borderWidth: 3, alignItems: "center", justifyContent: "center" },
  badge: { width: 72, height: 72, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  lead: { fontSize: 20, lineHeight: 28, fontWeight: "600", marginTop: 12 },
  body: { fontSize: 17, lineHeight: 24, marginTop: 12 },
  note: { fontSize: 15, lineHeight: 21, marginTop: 14 },
  paper: { marginTop: 22, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: 18 },
  paperHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  qrTile: { backgroundColor: "#FFFFFF", borderRadius: 10, padding: 4 },
  paperTitle: { fontSize: 20, fontWeight: "700" },
  paperSub: { fontSize: 15, marginTop: 4 },
  miniGrid: { marginTop: 14, flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 },
  miniGroup: { width: "31.5%", borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 7 },
  miniWord: { fontSize: 11, lineHeight: 16, fontWeight: "600" },
  groups: { marginTop: 20, flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
  group: { width: "48.5%", borderRadius: 18, paddingVertical: 10, paddingHorizontal: 12 },
  wrow: { flexDirection: "row", alignItems: "baseline", paddingVertical: 4 },
  num: { width: 28, fontSize: 16, fontWeight: "500", fontVariant: ["tabular-nums"] },
  word: { fontSize: 22, fontWeight: "600", flexShrink: 1 },
  q: { fontSize: 20, fontWeight: "700" },
  opts: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12, marginTop: 12 },
  opt: { width: "100%", minHeight: 64, flexDirection: "row", borderRadius: 16, alignItems: "center", justifyContent: "center", borderWidth: 2 },
  optText: { fontSize: 18, fontWeight: "600" },
  err: { marginTop: 16, fontSize: 15, fontWeight: "500" },
  link: { alignSelf: "center", minHeight: 48, justifyContent: "center", paddingHorizontal: 12 },
  linkTight: { alignSelf: "center", minHeight: 48, justifyContent: "center", paddingHorizontal: 12 },
  linkText: { fontSize: 17, fontWeight: "500" },
  coverCenter: { flex: 1, alignItems: "center", justifyContent: "center" },
});
