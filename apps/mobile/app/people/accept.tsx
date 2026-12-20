// "I was invited" (the trusted person's side, keys v2). Enter the one-time code. On success this phone's keys are
// registered and its four safety words are shown to read to the person who invited you.
import React, { useState } from "react";
import { Platform, StyleSheet, View, useWindowDimensions } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { Button, Input, Reveal, Txt, success, tap, warn } from "../../src/ui";
import { Seal } from "../../src/components/Seal";
import { useSession } from "../../src/SessionContext";
import { useTheme } from "../../src/ThemeContext";
import { gutterFor, radii } from "../../src/theme";
import { ErrorLine, Lead, PeopleScreen, Quiet, SafetyWords } from "../../src/components/people/kit";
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
  // 28 pt monospace when four groups ("XXXX-XXXX-XXXX-XXXX", 19 characters, Menlo 0.602 em wide) fit on a line, so the
  // 32-character code wraps to two lines; narrower phones (320 px) drop to 24 pt and the field grows to a third line.
  const inner = width - 2 * gutterFor(width) - 34;
  const codeSize = inner / (19 * 0.602) >= 28 ? 28 : 24;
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
        footer={words ? <Button label="Done" onPress={done} />
          : <Button label="Show my four words" busy={wordsBusy} busyLabel="Opening…" onPress={() => { void showWords(joined); }} />}>
        <Reveal style={{ flex: 1 }}>
          <View style={{ alignItems: "center", marginTop: 8 }}><Seal state="idle" size={80} /></View>
          <Txt variant="title" accessibilityRole="header" style={{ marginTop: 24, textAlign: "center" }}>You're set up</Txt>
          {words ? (
            <>
              <Lead style={{ textAlign: "center" }}>{`Read these four words to ${owner}. They'll check they match.`}</Lead>
              <SafetyWords words={words} />
              <Quiet small style={{ textAlign: "center" }}>Don't send them in a message. Say them out loud or read them on a call.</Quiet>
            </>
          ) : (
            <>
              <Lead style={{ textAlign: "center" }}>{`Next, read four words to ${owner} so they can check it's you.`}</Lead>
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
        ? <Button label="Sign in" onPress={() => { tap(); router.push("/(auth)/sign-in" as any); }} />
        : <Button label="Continue" busy={busy} busyLabel="Checking…" disabled={!ready} onPress={() => { void submit(); }} />}>
      <View style={{ alignItems: "center", marginTop: 8 }}><Seal state="idle" size={80} /></View>
      <Txt variant="title" accessibilityRole="header" style={{ marginTop: 24, textAlign: "center" }}>Join with a code</Txt>
      {needSignIn ? (
        <Lead style={{ textAlign: "center" }}>Sign in first, then enter the code you were sent.</Lead>
      ) : (
        <>
          <Lead style={{ textAlign: "center" }}>Enter the code {owner === "the person who invited you" ? "they" : owner} sent you. It works once.</Lead>
          <Input value={text} onChangeText={(t) => { setText(groupInviteInput(t)); if (error) setError(""); }} placeholder="Enter the code"
            autoCapitalize="characters" autoCorrect={false} spellCheck={false} autoComplete="off" textContentType="oneTimeCode" keyboardType="ascii-capable"
            returnKeyType="done" multiline submitBehavior="blurAndSubmit" accessibilityLabel="Invite code" accessibilityHint="Twenty six letters and numbers"
            style={[st.input, { fontSize: codeSize }, text.length === 0 ? { paddingTop: Math.round((72 - codeSize * 1.25) / 2) } : null, error ? { borderColor: c.danger } : null]} />
          <ErrorLine text={error} />
        </>
      )}
    </PeopleScreen>
  );
}

const MONO = Platform.select({ ios: "Menlo", default: "monospace" });
const st = StyleSheet.create({
  input: { marginTop: 24, fontFamily: MONO, letterSpacing: 0, fontWeight: "600", minHeight: 72, paddingVertical: 12, borderRadius: radii.control, textAlign: "center", textAlignVertical: "center" },
});
