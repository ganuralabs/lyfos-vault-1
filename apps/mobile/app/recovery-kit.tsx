// Recovery Kit (KEY-DESIGN-v2 section 2): 24 words, shown once, then proved with three of them.
// Props come from route params in the real flow; the preview route generates a demo phrase.

import React, { useMemo, useState } from "react";
import { View, Text, ScrollView, TextInput, StyleSheet, KeyboardAvoidingView, Platform, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";

import { Icon } from "../src/icons";
import { PrimaryButton, Txt, tap, success } from "../src/ui";
import { gutterFor } from "../src/theme";
import { useTheme } from "../src/ThemeContext";
import { generateRecoveryPhrase, pickChallengeIndexes } from "../src/lib/keys/recoveryKit";
import { useWindowDimensions } from "react-native";

type Step = "intro" | "words" | "check" | "done";

export default function RecoveryKitScreen({ phrase: given, onDone }: { phrase?: string; onDone?: () => void }) {
  const { c, statusBar } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);
  const phrase = useMemo(() => given ?? generateRecoveryPhrase(), [given]);
  const words = useMemo(() => phrase.split(" "), [phrase]);
  const asked = useMemo(() => [...pickChallengeIndexes(3)].sort((a, b) => a - b), []);
  const [step, setStep] = useState<Step>("intro");
  const [typed, setTyped] = useState<string[]>(["", "", ""]);
  const [wrong, setWrong] = useState(false);
  const correct = asked.every((idx, i) => typed[i].trim().toLowerCase() === words[idx]);

  function next(s: Step) { tap(); setStep(s); }
  function verify() {
    if (correct) { success(); setStep("done"); } else { setWrong(true); }
  }
  function finish() { if (onDone) onDone(); else router.back(); }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={statusBar} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 16, paddingHorizontal: gutter, paddingBottom: insets.bottom + 24 }}>
          <View style={st.dots}>
            {(["intro", "words", "check", "done"] as Step[]).map((s, i) => (
              <View key={s} style={[st.dot, { backgroundColor: i <= ["intro", "words", "check", "done"].indexOf(step) ? c.green : c.hairline }]} />
            ))}
          </View>

          {step === "intro" && (
            <View style={{ flex: 1 }}>
              <View style={[st.badge, { backgroundColor: c.surface }]}><Icon name="key" size={34} color={c.green} /></View>
              <Txt variant="title1" accessibilityRole="header" style={{ marginTop: 28 }}>Your Recovery Kit</Txt>
              <Text style={[st.lead, { color: c.text }]}>24 words that bring your vault back on any phone.</Text>
              <Text style={[st.body, { color: c.text3 }]}>We can't read or recover them. If you lose your phone and these words, your documents are gone, for you.</Text>
              <View style={{ flex: 1 }} />
              <PrimaryButton label="Show My Words" onPress={() => next("words")} />
            </View>
          )}

          {step === "words" && (
            <View style={{ flex: 1 }}>
              <Txt variant="title1" accessibilityRole="header">Write These Down</Txt>
              <Text style={[st.body, { color: c.text3 }]}>On paper, in order. Keep it somewhere safe at home. Don't screenshot it.</Text>
              <View style={[st.grid, { backgroundColor: c.surface }]}>
                {words.map((w, i) => (
                  <View key={i} style={st.cell}>
                    <Text style={[st.num, { color: c.textFaint }]}>{i + 1}</Text>
                    <Text style={[st.word, { color: c.text }]}>{w}</Text>
                  </View>
                ))}
              </View>
              <View style={{ flex: 1, minHeight: 20 }} />
              <PrimaryButton label="I've Written Them Down" onPress={() => next("check")} />
            </View>
          )}

          {step === "check" && (
            <View style={{ flex: 1 }}>
              <Txt variant="title1" accessibilityRole="header">Check Your Copy</Txt>
              <Text style={[st.body, { color: c.text3 }]}>Type these three words from your paper.</Text>
              <View style={{ marginTop: 22, gap: 12 }}>
                {asked.map((idx, i) => (
                  <View key={idx} style={[st.row, { backgroundColor: c.surface }]}>
                    <Text style={[st.rowNum, { color: c.textFaint }]}>Word {idx + 1}</Text>
                    <TextInput
                      value={typed[i]}
                      onChangeText={(t) => { setWrong(false); setTyped((p) => p.map((x, j) => (j === i ? t : x))); }}
                      autoCapitalize="none" autoCorrect={false} spellCheck={false}
                      accessibilityLabel={`Word ${idx + 1}`}
                      style={[st.input, { color: c.text }]}
                    />
                  </View>
                ))}
              </View>
              {wrong ? <Text style={[st.err, { color: c.red }]}>That doesn't match. Check your paper and try again.</Text> : null}
              <View style={{ flex: 1, minHeight: 20 }} />
              <PrimaryButton label="Confirm" disabled={typed.some((t) => !t.trim())} onPress={verify} />
              <Pressable onPress={() => next("words")} style={st.link} accessibilityRole="button"><Text style={[st.linkText, { color: c.green }]}>Show the Words Again</Text></Pressable>
            </View>
          )}

          {step === "done" && (
            <View style={{ flex: 1 }}>
              <View style={[st.badge, { backgroundColor: c.surface }]}><Icon name="check" size={36} color={c.green} /></View>
              <Txt variant="title1" accessibilityRole="header" style={{ marginTop: 28 }}>Kit Saved</Txt>
              <Text style={[st.lead, { color: c.text }]}>Your vault can now come back on any phone.</Text>
              <Text style={[st.body, { color: c.text3 }]}>Keep the paper where you'll find it in ten years.</Text>
              <View style={{ flex: 1 }} />
              <PrimaryButton label="Continue" onPress={finish} />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const st = StyleSheet.create({
  dots: { flexDirection: "row", gap: 6, marginBottom: 28 },
  dot: { height: 4, flex: 1, borderRadius: 2 },
  badge: { width: 72, height: 72, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  lead: { fontSize: 22, lineHeight: 28, fontWeight: "600", marginTop: 12, letterSpacing: 0.2 },
  body: { fontSize: 17, lineHeight: 24, marginTop: 12 },
  grid: { marginTop: 22, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 8, flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "50%", flexDirection: "row", alignItems: "baseline", paddingVertical: 9, paddingHorizontal: 12 },
  num: { width: 26, fontSize: 13, fontWeight: "500", fontVariant: ["tabular-nums"] },
  word: { fontSize: 18, fontWeight: "600" },
  row: { borderRadius: 16, paddingHorizontal: 16, height: 56, flexDirection: "row", alignItems: "center" },
  rowNum: { width: 84, fontSize: 15, fontWeight: "500" },
  input: { flex: 1, fontSize: 18, fontWeight: "600", height: 56 },
  err: { marginTop: 14, fontSize: 15 },
  link: { alignSelf: "center", paddingVertical: 16 },
  linkText: { fontSize: 17, fontWeight: "500" },
});
