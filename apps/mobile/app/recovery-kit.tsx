// Recovery Kit (KEY-DESIGN-v2 section 2). Main path: print or save a one-page PDF with a QR code.
// Alternative: write the 24 words by hand. Both end in a check: pick the right word, three times.
// Props come from route params in the real flow; the preview route generates a demo phrase.

import React, { useMemo, useState } from "react";
import { View, Text, ScrollView, StyleSheet, Pressable, useWindowDimensions, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";
import { BlurView } from "expo-blur";
import Svg, { Circle, Rect, Path, G } from "react-native-svg";

import { Icon } from "../src/icons";
import { PrimaryButton, Txt, tap, success, warn } from "../src/ui";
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

function Illustration({ c }: { c: any }) {
  // A page with a key on it, resting on a soft disc. Calm, no wallet look.
  return (
    <Svg width={220} height={168} viewBox="0 0 220 168">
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
  const { c, statusBar } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);
  const phrase = useMemo(() => given ?? generateRecoveryPhrase(), [given]);
  const words = useMemo(() => phrase.split(" "), [phrase]);
  const asked = useMemo(() => [...pickChallengeIndexes(3)].sort((a, b) => a - b), []);
  const choices = useMemo(() => asked.map((i) => decoys(words, i)), [asked, words]);
  const [step, setStep] = useState<Step>("intro");
  const [picked, setPicked] = useState<(string | null)[]>([null, null, null]);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pdfNote, setPdfNote] = useState<string | null>(null);

  const sensitive = step === "save" || step === "words";
  const { covered } = useSecureScreen(sensitive);

  const allPicked = picked.every(Boolean);
  const wrongAt = picked.map((p, i) => p !== null && p !== words[asked[i]]);
  const hasWrong = checked && wrongAt.some(Boolean);

  function go(s: Step) { tap(); setStep(s); }
  async function printKit() {
    setBusy(true); setPdfNote(null);
    try {
      const uri = await makeKitPdf({ phrase, ownerName, dateISO: new Date().toISOString().slice(0, 10), appName: "Lyfos" });
      await shareKitPdf(uri);
      setPdfNote("Saved. Keep it with your will and property papers.");
    } catch (e) {
      setPdfNote("Couldn't make the PDF. You can write the words by hand instead.");
    } finally { setBusy(false); }
  }
  function verify() {
    if (wrongAt.some(Boolean)) { warn(); setChecked(true); return; }
    success(); setStep("done");
  }
  function finish() { if (onDone) onDone(); else router.back(); }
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
            <View style={{ alignItems: "center", marginTop: 4 }}><Illustration c={c} /></View>
            <Txt variant="title1" accessibilityRole="header" style={{ marginTop: 8 }}>Your Recovery Kit</Txt>
            <Text style={[st.lead, { color: c.text }]}>If you lose your phone, this is the only way back in. Not even Lyfos can open your vault.</Text>
            <Text style={[st.body, { color: c.text3 }]}>Print one page and keep it with your will and property papers.</Text>
            <View style={{ flex: 1, minHeight: 24 }} />
            <PrimaryButton label="Print or Save My Recovery Kit" onPress={() => go("save")} />
            <Pressable onPress={() => go("words")} style={st.link} accessibilityRole="button"><Text style={[st.linkText, { color: c.green }]}>Write the Words by Hand Instead</Text></Pressable>
          </View>
        )}

        {step === "save" && (
          <View style={{ flex: 1 }}>
            <Txt variant="title1" accessibilityRole="header">Your Kit Is Ready</Txt>
            <Text style={[st.body, { color: c.text3 }]}>One page with a QR code and your 24 words. Print it, or save it to Files.</Text>
            <View style={[st.paper, { backgroundColor: c.surface, borderColor: c.hairline }]}>
              <View style={st.paperHead}>
                <View>
                  <Text style={[st.paperTitle, { color: c.text }]}>Lyfos Recovery Kit</Text>
                  <Text style={[st.paperSub, { color: c.textFaint }]}>{ownerName || "Your name"}</Text>
                </View>
                <View style={st.qrTile}><QRCode value={`lyfos-kit:1:${phrase}`} size={84} color="#000000" bg="#FFFFFF" /></View>
              </View>
              <View style={[st.paperLines]}>
                {[0, 1, 2, 3, 4, 5].map((i) => <View key={i} style={[st.paperLine, { backgroundColor: c.hairline }]} />)}
              </View>
            </View>
            {pdfNote ? <Text style={[st.note, { color: c.text3 }]}>{pdfNote}</Text> : null}
            <View style={{ flex: 1, minHeight: 20 }} />
            <PrimaryButton label="Print or Save as PDF" busy={busy} onPress={printKit} icon="arrowUp" />
            <Pressable onPress={() => go("words")} style={st.link} accessibilityRole="button"><Text style={[st.linkText, { color: c.green }]}>Show the Words</Text></Pressable>
            <Pressable onPress={() => go("check")} style={st.linkTight} accessibilityRole="button"><Text style={[st.linkText, { color: c.text3 }]}>I Have It. Continue</Text></Pressable>
          </View>
        )}

        {step === "words" && (
          <View style={{ flex: 1 }}>
            <Txt variant="title1" accessibilityRole="header">Write These Down</Txt>
            <Text style={[st.body, { color: c.text3 }]}>On paper, in order. Keep it with your will and property papers.</Text>
            <View style={st.groups}>
              {[0, 1, 2, 3, 4, 5].map((g) => (
                <View key={g} style={[st.group, { backgroundColor: c.surface }]}>
                  {words.slice(g * 4, g * 4 + 4).map((w, k) => (
                    <View key={k} style={st.wrow}>
                      <Text style={[st.num, { color: c.textFaint }]}>{g * 4 + k + 1}</Text>
                      <Text style={[st.word, { color: c.text }]} maxFontSizeMultiplier={1.2}>{w}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
            <View style={{ flex: 1, minHeight: 16 }} />
            <PrimaryButton label="I've Written Them Down" onPress={() => go("check")} />
            <Pressable onPress={() => go("save")} style={st.link} accessibilityRole="button"><Text style={[st.linkText, { color: c.green }]}>Print or Save Instead</Text></Pressable>
          </View>
        )}

        {step === "check" && (
          <View style={{ flex: 1 }}>
            <Txt variant="title1" accessibilityRole="header">Check Your Copy</Txt>
            <Text style={[st.body, { color: c.text3 }]}>Look at your page. Which word is it?</Text>
            {asked.map((idx, q) => (
              <View key={idx} style={{ marginTop: 22 }}>
                <Text style={[st.q, { color: c.text }]}>Word {idx + 1}</Text>
                <View style={st.opts}>
                  {choices[q].map((w) => {
                    const on = picked[q] === w;
                    const bad = checked && on && w !== words[idx];
                    return (
                      <Pressable
                        key={w} accessibilityRole="button" accessibilityState={{ selected: on }}
                        onPress={() => { tap(); setChecked(false); setPicked((p) => p.map((x, j) => (j === q ? w : x))); }}
                        style={[st.opt, { backgroundColor: on ? (bad ? c.redSoft : c.greenSoft) : c.surface, borderColor: on ? (bad ? c.red : c.green) : "transparent" }]}
                      >
                        <Text style={[st.optText, { color: bad ? c.red : c.text }]}>{w}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
            {hasWrong ? <Text style={[st.err, { color: c.red }]}>One of those isn't right. Look at your page again.</Text> : null}
            <View style={{ flex: 1, minHeight: 20 }} />
            <PrimaryButton label="Confirm" disabled={!allPicked} onPress={verify} />
            <Pressable onPress={() => go("save")} style={st.link} accessibilityRole="button"><Text style={[st.linkText, { color: c.green }]}>Show My Kit Again</Text></Pressable>
          </View>
        )}

        {step === "done" && (
          <View style={{ flex: 1 }}>
            <View style={[st.badge, { backgroundColor: c.greenSoft }]}><Icon name="check" size={38} color={c.green} /></View>
            <Txt variant="title1" accessibilityRole="header" style={{ marginTop: 28 }}>Kit Saved</Txt>
            <Text style={[st.lead, { color: c.text }]}>Your vault can come back on any phone.</Text>
            <Text style={[st.body, { color: c.text3 }]}>Keep the page where your family will find it.</Text>
            <View style={{ flex: 1 }} />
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
  badge: { width: 72, height: 72, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  lead: { fontSize: 22, lineHeight: 30, fontWeight: "600", marginTop: 12 },
  body: { fontSize: 17, lineHeight: 24, marginTop: 12 },
  note: { fontSize: 15, lineHeight: 21, marginTop: 14 },
  paper: { marginTop: 22, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: 18 },
  paperHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  qrTile: { backgroundColor: "#FFFFFF", borderRadius: 10, padding: 4 },
  paperTitle: { fontSize: 20, fontWeight: "700" },
  paperSub: { fontSize: 15, marginTop: 4 },
  paperLines: { marginTop: 18, gap: 10 },
  paperLine: { height: 6, borderRadius: 3 },
  groups: { marginTop: 20, flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
  group: { width: "48.5%", borderRadius: 18, paddingVertical: 10, paddingHorizontal: 14 },
  wrow: { flexDirection: "row", alignItems: "baseline", paddingVertical: 6 },
  num: { width: 26, fontSize: 13, fontWeight: "500", fontVariant: ["tabular-nums"] },
  word: { fontSize: 20, fontWeight: "600", flexShrink: 1 },
  q: { fontSize: 20, fontWeight: "700" },
  opts: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10, marginTop: 10 },
  opt: { width: "48.5%", height: 54, borderRadius: 16, alignItems: "center", justifyContent: "center", borderWidth: 2 },
  optText: { fontSize: 18, fontWeight: "600" },
  err: { marginTop: 16, fontSize: 15, fontWeight: "500" },
  link: { alignSelf: "center", paddingVertical: 14 },
  linkTight: { alignSelf: "center", paddingBottom: 6 },
  linkText: { fontSize: 17, fontWeight: "500" },
  coverCenter: { flex: 1, alignItems: "center", justifyContent: "center" },
});
