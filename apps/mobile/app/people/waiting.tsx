// Home for a trusted person (keys v2). Quiet by design: nothing is visible to them until the owner's release.
// On open it answers any yearly check silently; a cancelled Face ID prompt changes nothing.
import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { Button, Group, Reveal, StatusPill, Txt, tap } from "../../src/ui";
import { Seal } from "../../src/components/Seal";
import { layout } from "../../src/theme";
import { ErrorLine, Lead, Loading, PeopleScreen, Quiet, SafetyWords, SectionTitle, TextAction, useFocusLoad, usePreviewReload } from "../../src/components/people/kit";
import { answerYearlyChecks, myNomineeships, type NomineeRow } from "../../src/lib/keys/nomineeStore";
import { nomineeSelfSafetyCode } from "../../src/lib/keys/nomineeShares";
import { inviterTitle, monthYear, peopleErrorCopy } from "../../src/lib/keys/nomineeView";
import { PREVIEW_OWNERS, PREVIEW_WORDS, previewOf } from "../../src/lib/keys/nomineePreview";

export default function Waiting() {
  const params = useLocalSearchParams<{ preview?: string }>();
  const preview = previewOf(params.preview);
  const { data, error, loading, reload } = useFocusLoad(async () => (preview ? PREVIEW_OWNERS : (await myNomineeships()).filter((n) => n.status !== "removed")));
  usePreviewReload(preview, reload);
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
    <PeopleScreen>
      {loading && !data ? <Loading label="Loading" /> : error && !data ? (
        <View>
          <Txt variant="title" accessibilityRole="header">Trusted contact</Txt>
          <ErrorLine text={peopleErrorCopy(error)} />
          <TextAction label="Try again" tone="accent" onPress={reload} align="start" />
        </View>
      ) : owners.length === 0 ? (
        <Reveal style={{ flex: 1 }}>
          <View style={{ flex: 1, minHeight: 24 }} />
          <View style={{ alignItems: "center" }}><Seal state="empty" size={80} /></View>
          <Txt variant="title" accessibilityRole="header" style={{ textAlign: "center", marginTop: 24 }}>No invite yet</Txt>
          <Quiet style={{ textAlign: "center" }}>When someone invites you, enter their code here.</Quiet>
          <View style={{ flex: 1.4, minHeight: 24 }} />
          <Button label="Enter a code" onPress={() => router.replace("/people/accept" as any)} />
        </Reveal>
      ) : (
        <Reveal>
          <View style={{ alignItems: "center", marginTop: 8 }}><Seal state="idle" size={80} /></View>
          <Txt variant="title" accessibilityRole="header" style={{ textAlign: "center", marginTop: 24 }}>You're a trusted contact</Txt>
          <Lead style={{ textAlign: "center" }}>{`If something happens to ${who}, you can open what they chose to share. Nothing is visible to you now.`}</Lead>

          <View style={{ marginTop: 24 }}>
            <Group>
              {owners.map((n) => {
                const verified = n.status === "verified";
                const since = monthYear(n.created_at);
                return (
                  <View key={n.id} style={st.row} accessible accessibilityLabel={`${many ? `Invited you ${since}` : inviterTitle(null)}. ${verified ? "They checked it's you." : "Waiting for them to check the four words."}`}>
                    <View style={{ flex: 1, paddingRight: 12 }}>
                      <Txt variant="bodyMedium">{many ? `Invited you ${since}`.trim() : inviterTitle(null)}</Txt>
                      {since && !many ? <Txt variant="caption">{`Since ${since}`}</Txt> : null}
                    </View>
                    <View><StatusPill label={verified ? "Checked" : "Waiting"} tone={verified ? "green" : "amber"} /></View>
                  </View>
                );
              })}
            </Group>
          </View>

          {owners.filter((n) => n.status !== "verified").map((n) => {
            const open = shown[n.id];
            return (
              <View key={`w-${n.id}`}>
                <SectionTitle>Read these to the person who invited you</SectionTitle>
                {open && open.length ? <SafetyWords words={open} /> : <TextAction label="Show my four words" tone="accent" onPress={() => { tap(); void showWords(n); }} align="start" />}
              </View>
            );
          })}
          <ErrorLine text={wordsError} />
          <Quiet small style={{ textAlign: "center", marginTop: 24 }}>{yearly || "Once a year, Lyfos quietly confirms you can still open what's shared with you."}</Quiet>
        </Reveal>
      )}
    </PeopleScreen>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 8, minHeight: layout.rowList },
});
