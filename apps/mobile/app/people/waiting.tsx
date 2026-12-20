// Home for a trusted person (keys v2). Quiet by design: nothing is visible to them until the owner's release.
// On open it answers any yearly check silently; a cancelled Face ID prompt changes nothing.
import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { Icon } from "../../src/icons";
import { PrimaryButton, Reveal, Txt, tap } from "../../src/ui";
import { useTheme } from "../../src/ThemeContext";
import { ErrorLine, Lead, Loading, PeopleScreen, Quiet, SafetyWords, SoftDisc, TextAction, useFocusLoad } from "../../src/components/people/kit";
import { answerYearlyChecks, myNomineeships, type NomineeRow } from "../../src/lib/keys/nomineeStore";
import { nomineeSelfSafetyCode } from "../../src/lib/keys/nomineeShares";
import { monthYear, peopleErrorCopy } from "../../src/lib/keys/nomineeView";
import { PREVIEW_OWNERS, PREVIEW_WORDS, previewOf } from "../../src/lib/keys/nomineePreview";

export default function Waiting() {
  const { c } = useTheme();
  const params = useLocalSearchParams<{ preview?: string }>();
  const preview = previewOf(params.preview);
  const { data, error, loading, reload } = useFocusLoad(async () => (preview ? PREVIEW_OWNERS : (await myNomineeships()).filter((n) => n.status !== "removed")));
  const [yearly, setYearly] = useState("");
  const [shown, setShown] = useState<Record<string, string[]>>({});
  const [wordsError, setWordsError] = useState("");

  // Answer any yearly check once per visit. The keystore asks for Face ID; cancelling is harmless.
  useEffect(() => {
    if (preview) return;
    let live = true;
    answerYearlyChecks().then((r) => {
      if (!live) return;
      if (r.failed > 0) setYearly("Couldn't answer a yearly check. We'll try again next time you open Lyfos.");
      else if (r.answered > 0) setYearly("Your yearly check was just answered. Thank you.");
    }, () => undefined);
    return () => { live = false; };
  }, [preview]);

  async function showWords(n: NomineeRow) {
    setWordsError("");
    try { const w = preview ? PREVIEW_WORDS : (await nomineeSelfSafetyCode(n)).words; setShown((s) => ({ ...s, [n.id]: w })); }
    catch { setWordsError("Couldn't show your four words. Try again."); }
  }

  const owners = data ?? [];
  const many = owners.length > 1;
  const who = many ? "the people who invited you" : "the person who invited you";

  return (
    <PeopleScreen back={false}>
      {loading && !data ? <Loading label="Loading" /> : error && !data ? (
        <View>
          <Txt variant="title1" accessibilityRole="header">Trusted contact</Txt>
          <ErrorLine text={peopleErrorCopy(error)} />
          <TextAction label="Try again" tone="accent" onPress={reload} align="start" />
        </View>
      ) : owners.length === 0 ? (
        <Reveal style={{ flex: 1 }}>
          <View style={{ flex: 1, minHeight: 24 }} />
          <View style={{ alignItems: "center" }}><SoftDisc icon="person" /></View>
          <Txt variant="title1" accessibilityRole="header" style={{ textAlign: "center", marginTop: 28 }}>No invite yet</Txt>
          <Quiet style={{ textAlign: "center" }}>When someone invites you, enter their code here.</Quiet>
          <View style={{ flex: 1.4, minHeight: 24 }} />
          <PrimaryButton label="Enter a code" onPress={() => router.replace("/people/accept" as any)} />
        </Reveal>
      ) : (
        <Reveal>
          <Txt variant="title1" accessibilityRole="header">You're a trusted contact</Txt>
          <Lead>{`If something happens to ${who}, you'll be notified and can open what they chose to share. Nothing is visible to you now.`}</Lead>

          <View style={[st.list, { backgroundColor: c.surface, borderColor: c.hairline }]}>
            {owners.map((n, i) => {
              const verified = n.status === "verified";
              const open = shown[n.id];
              return (
                <View key={n.id} style={[st.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hairline }]}>
                  <View style={st.rowTop}>
                    <View style={[st.dot, { backgroundColor: c.greenSoft }]}><Icon name={verified ? "check" : "person"} size={16} color={c.green} /></View>
                    <View style={{ flex: 1 }}>
                      <Text maxFontSizeMultiplier={1.4} style={[st.rowTitle, { color: c.text }]}>{`Trusted contact${monthYear(n.created_at) ? ` since ${monthYear(n.created_at)}` : ""}`}</Text>
                      <Text maxFontSizeMultiplier={1.4} style={[st.rowSub, { color: c.text3 }]}>{verified ? "They checked it's you." : "Waiting for them to check the four words."}</Text>
                    </View>
                  </View>
                  {!verified ? (open && open.length ? <SafetyWords words={open} /> : <TextAction label="Show my four words" tone="accent" onPress={() => { tap(); void showWords(n); }} align="start" />) : null}
                </View>
              );
            })}
          </View>
          <ErrorLine text={wordsError} />
          <Quiet style={{ fontSize: 15, lineHeight: 21 }}>{yearly || "Once a year, Lyfos quietly confirms you can still open what's shared with you."}</Quiet>
        </Reveal>
      )}
    </PeopleScreen>
  );
}

const st = StyleSheet.create({
  list: { marginTop: 28, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  row: { paddingHorizontal: 18, paddingVertical: 16 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  dot: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: 17, lineHeight: 22, fontWeight: "500", letterSpacing: -0.3 },
  rowSub: { fontSize: 15, lineHeight: 20, marginTop: 2 },
});
