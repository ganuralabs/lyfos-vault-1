// "I was invited" (the trusted person's side, keys v2). Enter the one-time code. On success this phone's keys are
// registered and its four safety words are shown to read to the person who invited you.
import React, { useState } from "react";
import { Platform, StyleSheet, View, useWindowDimensions } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { Input, PrimaryButton, Reveal, Txt, success, tap, warn } from "../../src/ui";
import { useSession } from "../../src/SessionContext";
import { useTheme } from "../../src/ThemeContext";
import { gutterFor } from "../../src/theme";
import { ErrorLine, Lead, PeopleScreen, Quiet, SafetyWords, SoftDisc } from "../../src/components/people/kit";
import { acceptInvite, myNomineeships } from "../../src/lib/keys/nomineeStore";
import { nomineeSelfSafetyCode } from "../../src/lib/keys/nomineeShares";
import { acceptErrorCopy, groupInviteInput, inviteInputReady, isLockedError, personOrFallback } from "../../src/lib/keys/nomineeView";
import { PREVIEW_WORDS, previewOf } from "../../src/lib/keys/nomineePreview";

async function wordsFor(nomineeId: string): Promise<string[]> {
  const row = (await myNomineeships()).find((n) => n.id === nomineeId);
  if (!row) throw new Error("not found");
  return (await nomineeSelfSafetyCode(row)).words;
}

export default function AcceptInvite() {
  const { c } = useTheme();
  const params = useLocalSearchParams<{ preview?: string }>();
  const preview = previewOf(params.preview);
  const { session } = useSession();
  const { width } = useWindowDimensions();
  // One line must hold "XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XX" (32 characters, Menlo is 0.602 em wide): size the text to fit, 12 to 20 pt.
  const codeSize = Math.max(12, Math.min(20, Math.floor((width - 2 * gutterFor(width) - 40) / (32 * 0.602))));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [joined, setJoined] = useState<string | null>(preview === "done" ? "preview" : null);
  const [words, setWords] = useState<string[] | null>(preview === "done" ? PREVIEW_WORDS : null);
  const [wordsBusy, setWordsBusy] = useState(false);
  const [wordsError, setWordsError] = useState("");

  const owner = personOrFallback(null);
  const ready = inviteInputReady(text);

  async function showWords(id: string) {
    setWordsBusy(true); setWordsError("");
    try { setWords(await wordsFor(id)); }
    catch (e) { warn(); setWordsError(isLockedError(e) ? "Confirm it's you to see your four words." : "Couldn't show your four words. Try again."); }
    finally { setWordsBusy(false); }
  }
  async function submit() {
    if (busy || !ready) return;
    setBusy(true); setError("");
    try {
      const r = await acceptInvite(text);
      success(); setJoined(r.nomineeId); setText("");
      void showWords(r.nomineeId);
    } catch (e) { warn(); setError(acceptErrorCopy(e)); }
    finally { setBusy(false); }
  }
  function done() { tap(); router.replace("/people/waiting" as any); }

  if (joined) {
    return (
      <PeopleScreen back={false} secure={!preview}
        footer={words ? <PrimaryButton label="Done" onPress={done} />
          : <PrimaryButton label="Show my four words" busy={wordsBusy} busyLabel="Opening…" onPress={() => { void showWords(joined); }} />}>
        <Reveal style={{ flex: 1 }}>
          <View style={{ height: 8 }} />
          <View style={{ alignItems: "flex-start" }}><SoftDisc icon="check" size={64} /></View>
          <Txt variant="title1" accessibilityRole="header" style={{ marginTop: 20 }}>You're set up.</Txt>
          {words ? (
            <>
              <Lead>{`Read these four words to ${owner}. They'll check they match.`}</Lead>
              <SafetyWords words={words} />
              <Quiet style={{ fontSize: 15, lineHeight: 21 }}>Don't send them in a message. Say them out loud or read them on a call.</Quiet>
            </>
          ) : (
            <>
              <Lead>{`Next, read four words to ${owner} so they can check it's you.`}</Lead>
              <ErrorLine text={wordsError} />
            </>
          )}
        </Reveal>
      </PeopleScreen>
    );
  }

  const needSignIn = !preview && !session;
  return (
    <PeopleScreen
      footer={needSignIn
        ? <PrimaryButton label="Sign in" onPress={() => { tap(); router.push("/(auth)/sign-in" as any); }} />
        : <PrimaryButton label="Continue" busy={busy} busyLabel="Checking…" disabled={!ready} onPress={() => { void submit(); }} />}>
      <Txt variant="title1" accessibilityRole="header">Join with a code</Txt>
      {needSignIn ? (
        <Lead>Sign in first, then enter the code you were sent.</Lead>
      ) : (
        <>
          <Lead>Enter the code {owner === "the person who invited you" ? "they" : owner} sent you. It works once.</Lead>
          <Input value={text} onChangeText={(t) => { setText(groupInviteInput(t)); if (error) setError(""); }} placeholder="Enter the code"
            autoCapitalize="characters" autoCorrect={false} spellCheck={false} autoComplete="off" textContentType="oneTimeCode" keyboardType="ascii-capable"
            returnKeyType="done" accessibilityLabel="Invite code" accessibilityHint="Twenty six letters and numbers"
            style={[st.input, { fontSize: codeSize }, error ? { borderColor: c.red } : null]} />
          <ErrorLine text={error} />
        </>
      )}
    </PeopleScreen>
  );
}

const MONO = Platform.select({ ios: "Menlo", default: "monospace" });
const st = StyleSheet.create({
  input: { marginTop: 28, fontFamily: MONO, letterSpacing: 0, fontWeight: "600", height: 52, paddingVertical: 0, borderRadius: 18, textAlign: "center" },
});
