// One trusted person (keys v2): check it's really them (four words), choose which documents they receive,
// see the yearly check, remove them. The words come from the owner's own keys plus the keys the person
// registered, so a match means nothing was swapped on the way.
import React, { useEffect, useState } from "react";
import { Alert, StyleSheet, Switch, View } from "react-native";
import { Seal, Spinner } from "../../src/components/Seal";
import { router, useLocalSearchParams } from "expo-router";

import { Icon } from "../../src/icons";
import { Button, Group, Reveal, SectionLabel, StatusPill, Txt, success, thud, warn } from "../../src/ui";
import { useTheme } from "../../src/ThemeContext";
import { layout } from "../../src/theme";
import { ErrorLine, Lead, Loading, PeopleScreen, Quiet, SafetyWords, SectionTitle, StatePill, TextAction, useFocusLoad, usePreviewReload } from "../../src/components/people/kit";
import { checkStatus, listNominees, markVerified, safetyCodeFor, sendYearlyCheck, shareDocWithNominee, type CheckStatus, type NomineeRow } from "../../src/lib/keys/nomineeStore";
import { listDocuments, type DocSummary } from "../../src/lib/keys/docStore";
import { removeNominee, sharedDocIdsFor } from "../../src/lib/keys/nomineeShares";
import { canSendCheck, checkStage, firstName, isLockedError, peopleErrorCopy, shareConfirm, shareDecision, shareErrorCopy, statusPill, yearlyCheckLine } from "../../src/lib/keys/nomineeView";
import { previewDetail, previewOf } from "../../src/lib/keys/nomineePreview";
import { AREAS, docAreaLabel } from "../../src/lib/areas";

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
    const p = previewDetail(preview, id);
    return { nominee: p.nominee, words: p.words, wordsLocked: false, wordsFailed: false, docs: p.docs, docsLocked: false, shared: p.shared, check: p.check };
  });
  usePreviewReload(preview, reload);
  useEffect(() => { if (__DEV__) setStopped(preview === "mismatch"); }, [preview]);
  const patch = (fn: (d: Detail) => Detail) => setData((d) => (d ? fn(d) : d));
  const unlock = () => router.push("/unlock-v2" as any);

  if (loading && !data) return <PeopleScreen><Loading label="Loading" /></PeopleScreen>;
  if (!data) {
    const gone = (loadError as any)?.name === "PersonNotFound";
    return (
      <PeopleScreen>
        <Txt variant="title" accessibilityRole="header">Trusted person</Txt>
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
    const ask = shareConfirm(n.status, first, shared.size);
    if (ask) {
      Alert.alert(ask.title, ask.message, [
        { text: "Cancel", style: "cancel" },
        { text: ask.confirmLabel, onPress: () => { void doShare(doc); } },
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
      <PeopleScreen
        footer={<View style={{ gap: 4 }}>
          <Button variant="raised" danger label="Remove" busy={busy === "remove"} onPress={confirmRemove} />
          <TextAction label="Go back" onPress={() => setStopped(false)} />
        </View>}>
        <Reveal style={{ flex: 1 }}>
          <View style={{ flex: 1, minHeight: 24 }} />
          <View style={{ alignItems: "center" }}><Seal state="idle" size={112} litAreas={AREAS.map((a) => a.id)} accent={c.amber} /></View>
          <Txt variant="title" accessibilityRole="header" style={{ textAlign: "center", marginTop: 24 }}>Stop</Txt>
          {/* This screen only opens from "They don't match" (or the dev preview of it), so the reason is always the words. */}
          <Lead style={{ textAlign: "center" }}>The words didn't match. Don't share anything with this person. Remove them and invite them again.</Lead>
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
        <Txt variant="title" accessibilityRole="header" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.82}>{n.name}</Txt>
        <View style={st.meta}>
          <Txt variant="caption" style={st.relCol}>{n.relation}</Txt>
          {pill ? <StatePill pill={pill} /> : null}
        </View>

        <SectionTitle>Check it's really them</SectionTitle>
        {stage === "waiting" ? (
          <Quiet>Waiting for them to accept.</Quiet>
        ) : stage === "verified" ? (
          <View style={st.verified} accessible accessibilityLabel={`Verified. You checked the four words with ${first}.`}>
            <Icon name="check" size={20} color={c.accent} />
            <Txt variant="body" style={{ flex: 1 }}>You checked the four words together.</Txt>
          </View>
        ) : data.wordsLocked ? (
          <>
            <Quiet>Unlock Lyfos to see the four words.</Quiet>
            <Button label="Unlock" onPress={unlock} style={{ marginTop: 16 }} />
          </>
        ) : data.words ? (
          <>
            {stage === "recheck" ? <Quiet>{first}'s phone has changed. Check again before you share anything new.</Quiet> : null}
            <SafetyWords words={data.words} />
            <Quiet>Ask {first} to read the four words on their phone. Do they match?</Quiet>
            <Button label="They match" busy={busy === "verify"} busyLabel="Saving…" onPress={() => { void match(); }} style={{ marginTop: 16 }} />
            <TextAction label="They don't match" tone="danger" disabled={busy === "verify"} onPress={() => setStopped(true)} />
          </>
        ) : (
          <>
            <ErrorLine text="Couldn't load the four words." />
            <TextAction label="Try again" tone="accent" onPress={reload} align="start" />
          </>
        )}
        <ErrorLine text={error} />

        <SectionLabel style={st.label}>Documents they receive</SectionLabel>
        {stage === "waiting" ? (
          <Quiet small style={st.note}>You can choose once they accept.</Quiet>
        ) : data.docsLocked || data.docs === null ? (
          <>
            <Quiet small style={st.note}>Unlock Lyfos to see your documents.</Quiet>
            <TextAction label="Unlock" tone="accent" onPress={unlock} align="start" />
          </>
        ) : data.docs.length === 0 ? (
          <Quiet small style={st.note}>You haven't added any documents yet.</Quiet>
        ) : (
          <>
            {stage === "recheck" ? <Quiet small style={[st.note, { marginBottom: 8 }]}>Check the four words again before sharing anything new.</Quiet> : null}
            <Group>
              {data.docs.map((d) => {
                const isShared = shared.has(d.docId);
                return (
                  <View key={d.docId} style={st.docRow}>
                    <View style={{ flex: 1, paddingRight: 12 }}>
                      <Txt variant="bodyMedium" numberOfLines={2}>{d.title}</Txt>
                      <Txt variant="caption">{docAreaLabel(d.area)}</Txt>
                    </View>
                    {isShared ? (
                      <Txt variant="captionMedium" style={{ color: c.accent }} accessibilityLabel={`${d.title} is shared with ${first}`}>Shared</Txt>
                    ) : docBusy === d.docId ? (
                      <Spinner label="Sharing" />
                    ) : (
                      <Switch value={false} disabled={docBusy !== null || stage === "recheck"} onValueChange={(on) => { if (on) { thud(); toggle(d); } }}
                        trackColor={{ true: c.accent, false: c.track }} thumbColor="#FFFFFF" ios_backgroundColor={c.track} accessibilityLabel={`Share ${d.title} with ${first}`} />
                    )}
                  </View>
                );
              })}
            </Group>
          </>
        )}
        <ErrorLine text={docError} />

        <SectionLabel style={st.label}>Yearly check</SectionLabel>
        {stage === "waiting" ? (
          <Quiet small style={st.note}>Starts once they accept.</Quiet>
        ) : (
          <>
            <View style={{ marginLeft: 16 }}><StatusPill label={yearly.text} tone={yearly.tone} /></View>
            <Quiet small style={st.note}>Once a year, their phone confirms they can still open what you shared.</Quiet>
            {canSendCheck(data.check, n.status) ? <TextAction label="Send a check now" tone="accent" busy={busy === "check"} onPress={() => { void sendCheck(); }} align="start" /> : null}
          </>
        )}

        {/* TODO: removal should be signed by this device (owner identity key) and checked on the server. */}
        <View style={{ marginTop: layout.sectionGap }}>
          <TextAction label={`Remove ${first}`} tone="danger" disabled={busy === "remove"} onPress={confirmRemove} />
        </View>
      </Reveal>
    </PeopleScreen>
  );
}

const st = StyleSheet.create({
  meta: { flexDirection: "row", alignItems: "center", marginTop: 4 },
  relCol: { minWidth: 64, marginRight: 8 },
  label: { marginTop: layout.sectionGap },
  note: { marginLeft: 16 },
  verified: { flexDirection: "row", alignItems: "center", marginTop: 12, gap: 12 },
  docRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 8, minHeight: layout.rowList },
});
