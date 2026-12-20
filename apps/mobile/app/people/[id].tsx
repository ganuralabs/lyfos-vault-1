// One trusted person (keys v2): check it's really them (four words), choose which documents they receive,
// see the yearly check, remove them. The words come from the owner's own keys plus the keys the person
// registered, so a match means nothing was swapped on the way.
import React, { useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Switch, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { Icon } from "../../src/icons";
import { DangerButton, PrimaryButton, Reveal, StatusPill, Txt, success, thud, warn } from "../../src/ui";
import { useTheme } from "../../src/ThemeContext";
import { ErrorLine, Lead, Loading, PeopleScreen, Quiet, SafetyWords, SectionTitle, SoftDisc, StatePill, TextAction, useFocusLoad } from "../../src/components/people/kit";
import { checkStatus, listNominees, markVerified, safetyCodeFor, sendYearlyCheck, shareDocWithNominee, type CheckStatus, type NomineeRow } from "../../src/lib/keys/nomineeStore";
import { listDocuments, type DocSummary } from "../../src/lib/keys/docStore";
import { removeNominee, sharedDocIdsFor } from "../../src/lib/keys/nomineeShares";
import { canSendCheck, checkStage, firstName, isLockedError, peopleErrorCopy, shareDecision, shareErrorCopy, statusPill, yearlyCheckLine } from "../../src/lib/keys/nomineeView";
import { previewDetail, previewOf } from "../../src/lib/keys/nomineePreview";
import { docAreaLabel } from "../../src/lib/areas";

interface Detail { nominee: NomineeRow; words: string[] | null; wordsLocked: boolean; wordsFailed: boolean; docs: DocSummary[] | null; docsLocked: boolean; shared: string[]; check: CheckStatus | null; }
const NOT_FOUND = Object.assign(new Error("not found"), { name: "PersonNotFound" });

async function loadReal(id: string): Promise<Detail> {
  const nominee = (await listNominees()).find((n) => n.id === id && n.status !== "removed");
  if (!nominee) throw NOT_FOUND;
  const shared = [...(await sharedDocIdsFor(nominee).catch(() => new Set<string>()))];
  const check = nominee.status === "invited" ? null : await checkStatus(id).catch(() => null);
  let words: string[] | null = null, wordsLocked = false, wordsFailed = false;
  if ((nominee.status === "accepted" || nominee.status === "key_changed") && nominee.nominee_box_pub) {
    try { words = (await safetyCodeFor(nominee)).words; } catch (e) { if (isLockedError(e)) wordsLocked = true; else wordsFailed = true; }
  }
  let docs: DocSummary[] | null = null, docsLocked = false;
  if (nominee.status !== "invited") { try { docs = await listDocuments(); } catch (e) { if (isLockedError(e)) docsLocked = true; else docs = []; } }
  return { nominee, words, wordsLocked, wordsFailed, docs, docsLocked, shared, check };
}

export default function PersonDetail() {
  const { c } = useTheme();
  const params = useLocalSearchParams<{ id: string; preview?: string }>();
  const preview = previewOf(params.preview);
  const id = String(params.id ?? "");
  const [stopped, setStopped] = useState(preview === "mismatch");
  const [busy, setBusy] = useState<"verify" | "remove" | "check" | null>(null);
  const [docBusy, setDocBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [docError, setDocError] = useState("");

  const { data, setData, error: loadError, loading, reload } = useFocusLoad<Detail>(async () => {
    if (!preview) return loadReal(id);
    const p = previewDetail(preview);
    return { nominee: p.nominee, words: p.words, wordsLocked: false, wordsFailed: false, docs: p.docs, docsLocked: false, shared: p.shared, check: p.check };
  });
  const patch = (fn: (d: Detail) => Detail) => setData((d) => (d ? fn(d) : d));
  const unlock = () => router.push("/unlock-v2" as any);

  if (loading && !data) return <PeopleScreen><Loading label="Loading" /></PeopleScreen>;
  if (!data) {
    const gone = (loadError as any)?.name === "PersonNotFound";
    return (
      <PeopleScreen>
        <Txt variant="title1" accessibilityRole="header">Trusted person</Txt>
        <ErrorLine text={gone ? "We couldn't find that person." : peopleErrorCopy(loadError)} />
        {gone ? <TextAction label="Back to trusted people" tone="accent" onPress={() => router.replace("/people" as any)} align="start" /> : <TextAction label="Try again" tone="accent" onPress={reload} align="start" />}
      </PeopleScreen>
    );
  }

  const n = data.nominee;
  const first = firstName(n.name) || n.name;
  const pill = statusPill(n.status);
  const stage = checkStage(n.status);
  const shared = new Set(data.shared);

  async function remove() {
    setBusy("remove"); setError("");
    try { if (!preview) await removeNominee(n.id); success(); router.back(); }
    catch (e) { warn(); setError(peopleErrorCopy(e)); setBusy(null); setStopped(false); }
  }
  function confirmRemove() {
    Alert.alert(`Remove ${first}?`, "They won't receive anything new from you. What you've already shared can't be taken back yet.", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => { void remove(); } },
    ]);
  }
  async function match() {
    setBusy("verify"); setError("");
    try { if (!preview) await markVerified(n.id, true); success(); patch((d) => ({ ...d, nominee: { ...d.nominee, status: "verified" }, words: null })); }
    catch (e) { warn(); setError(peopleErrorCopy(e)); }
    finally { setBusy(null); }
  }
  async function doShare(doc: DocSummary) {
    setDocBusy(doc.docId); setDocError("");
    try {
      if (!preview) await shareDocWithNominee({ nomineeId: n.id, docId: doc.docId, version: doc.latestVersion });
      success(); patch((d) => ({ ...d, shared: [...new Set([...d.shared, doc.docId])] }));
    } catch (e) { warn(); setDocError(shareErrorCopy(e, first)); }
    finally { setDocBusy(null); }
  }
  function toggle(doc: DocSummary) {
    const d = shareDecision(n.status);
    if (d === "wait") { warn(); setDocError(shareErrorCopy({ name: "NomineeNotReadyError" }, first)); return; }
    if (d === "confirm") {
      Alert.alert("Not verified yet", "Share anyway?", [
        { text: "Cancel", style: "cancel" },
        { text: "I'll check later", onPress: () => { void doShare(doc); } },
      ]);
      return;
    }
    void doShare(doc);
  }
  async function sendCheck() {
    setBusy("check"); setError("");
    try { if (!preview) await sendYearlyCheck(n.id); success(); patch((d) => ({ ...d, check: { answered: d.check?.answered ?? false, lastAnsweredAt: d.check?.lastAnsweredAt ?? null, pending: 1 } })); }
    catch (e) { warn(); setError(peopleErrorCopy(e)); }
    finally { setBusy(null); }
  }

  // The stop screen: the words did not match, so nothing should be shared with this person.
  if (stopped) {
    return (
      <PeopleScreen onBack={() => setStopped(false)}
        footer={<View style={{ gap: 4 }}>
          <DangerButton label="Remove" busy={busy === "remove"} onPress={() => { void remove(); }} />
          <TextAction label="Go back" onPress={() => setStopped(false)} />
        </View>}>
        <Reveal style={{ flex: 1 }}>
          <View style={{ flex: 1, minHeight: 24 }} />
          <View style={{ alignItems: "center" }}><SoftDisc icon="emergency" tone="amber" /></View>
          <Txt variant="title1" accessibilityRole="header" style={{ textAlign: "center", marginTop: 28 }}>Stop</Txt>
          <Lead style={{ textAlign: "center" }}>Don't share anything. Remove this person and invite them again.</Lead>
          <ErrorLine text={error} />
          <View style={{ flex: 1.4, minHeight: 24 }} />
        </Reveal>
      </PeopleScreen>
    );
  }

  const yearly = yearlyCheckLine(data.check, n.status);
  return (
    <PeopleScreen secure={!preview && (stage === "check" || stage === "recheck")}>
      <Reveal>
        <Txt variant="title1" accessibilityRole="header">{n.name}</Txt>
        <View style={st.meta}>
          <Text maxFontSizeMultiplier={1.4} style={[st.rel, { color: c.text3 }]}>{n.relation}</Text>
          {pill ? <StatePill pill={pill} /> : null}
        </View>

        <SectionTitle>Check it's really them</SectionTitle>
        {stage === "waiting" ? (
          <Quiet>Waiting for them to accept.</Quiet>
        ) : stage === "verified" ? (
          <View style={st.verified} accessible accessibilityLabel={`Verified. You checked the four words with ${first}.`}>
            <View style={[st.tick, { backgroundColor: c.greenSoft }]}><Icon name="check" size={16} color={c.green} /></View>
            <Text maxFontSizeMultiplier={1.4} style={[st.verifiedText, { color: c.text }]}>You checked the four words together.</Text>
          </View>
        ) : data.wordsLocked ? (
          <>
            <Quiet>Unlock Lyfos to see the four words.</Quiet>
            <PrimaryButton label="Unlock" onPress={unlock} style={{ marginTop: 16 }} />
          </>
        ) : data.words ? (
          <>
            {stage === "recheck" ? <Quiet>{first}'s phone has changed. Check again before you share anything new.</Quiet> : null}
            <SafetyWords words={data.words} />
            <Quiet>Ask {first} to read the four words on their phone. Do they match?</Quiet>
            <PrimaryButton label="They match" busy={busy === "verify"} busyLabel="Saving…" onPress={() => { void match(); }} style={{ marginTop: 20 }} />
            <TextAction label="They don't match" tone="danger" disabled={busy === "verify"} onPress={() => setStopped(true)} />
          </>
        ) : (
          <>
            <ErrorLine text="Couldn't load the four words." />
            <TextAction label="Try again" tone="accent" onPress={reload} align="start" />
          </>
        )}
        <ErrorLine text={error} />

        <SectionTitle>Documents they receive</SectionTitle>
        {stage === "waiting" ? (
          <Quiet>You can choose once they accept.</Quiet>
        ) : data.docsLocked || data.docs === null ? (
          <>
            <Quiet>Unlock Lyfos to see your documents.</Quiet>
            <TextAction label="Unlock" tone="accent" onPress={unlock} align="start" />
          </>
        ) : data.docs.length === 0 ? (
          <Quiet>You haven't added any documents yet.</Quiet>
        ) : (
          <>
            {stage === "recheck" ? <Quiet>Check the four words again before sharing anything new.</Quiet> : null}
            <View style={[st.list, { backgroundColor: c.surface, borderColor: c.hairline }]}>
              {data.docs.map((d, i) => {
                const isShared = shared.has(d.docId);
                return (
                  <View key={d.docId} style={[st.docRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hairline }]}>
                    <View style={{ flex: 1, paddingRight: 12 }}>
                      <Text maxFontSizeMultiplier={1.4} style={[st.docTitle, { color: c.text }]} numberOfLines={2}>{d.title}</Text>
                      <Text maxFontSizeMultiplier={1.4} style={[st.docSub, { color: c.text3 }]}>{isShared ? docAreaLabel(d.area) : `Share with ${first}`}</Text>
                    </View>
                    {isShared ? (
                      <Text maxFontSizeMultiplier={1.4} style={[st.sharedText, { color: c.greenInk }]} accessibilityLabel={`${d.title} is shared with ${first}`}>Shared</Text>
                    ) : docBusy === d.docId ? (
                      <ActivityIndicator color={c.green} accessibilityLabel="Sharing" />
                    ) : (
                      <Switch value={false} disabled={docBusy !== null || stage === "recheck"} onValueChange={(on) => { if (on) { thud(); toggle(d); } }}
                        trackColor={{ true: c.green, false: c.track }} ios_backgroundColor={c.track} accessibilityLabel={`Share ${d.title} with ${first}`} />
                    )}
                  </View>
                );
              })}
            </View>
            <Quiet style={{ fontSize: 15, lineHeight: 21 }}>Once you share a document, you can't take it back.</Quiet>
          </>
        )}
        <ErrorLine text={docError} />

        <SectionTitle>Yearly check</SectionTitle>
        {stage === "waiting" ? (
          <Quiet>Starts once they accept.</Quiet>
        ) : (
          <>
            <View style={{ marginTop: 12 }}><StatusPill label={yearly.text} tone={yearly.tone} /></View>
            <Quiet style={{ fontSize: 15, lineHeight: 21 }}>Once a year, their phone confirms they can still open what you shared.</Quiet>
            {canSendCheck(data.check, n.status) ? <TextAction label="Send a check now" tone="accent" busy={busy === "check"} onPress={() => { void sendCheck(); }} align="start" /> : null}
          </>
        )}

        {/* TODO: removal should be signed by this device (owner identity key) and checked on the server. */}
        <View style={{ marginTop: 40, marginBottom: 8 }}>
          <TextAction label={`Remove ${first}`} tone="danger" disabled={busy === "remove"} onPress={confirmRemove} />
        </View>
      </Reveal>
    </PeopleScreen>
  );
}

const st = StyleSheet.create({
  meta: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 10, rowGap: 6, marginTop: 8 },
  rel: { fontSize: 17, lineHeight: 22 },
  verified: { flexDirection: "row", alignItems: "center", marginTop: 14, gap: 12 },
  tick: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  verifiedText: { flex: 1, fontSize: 17, lineHeight: 24 },
  list: { marginTop: 16, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  docRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 18, paddingVertical: 14, minHeight: 66 },
  docTitle: { fontSize: 17, lineHeight: 22, fontWeight: "500", letterSpacing: -0.3 },
  docSub: { fontSize: 14, lineHeight: 19, marginTop: 2 },
  sharedText: { fontSize: 15, fontWeight: "600" },
});
