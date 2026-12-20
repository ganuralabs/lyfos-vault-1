// Trusted people (keys v2): who can open what you choose to share, if something happens to you.
// A calm list: name, relation and status (dot plus word) per person. Adding and checking happen on their own
// screens, all full-screen pushes.
import React from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { Button, Group, Reveal, Txt, tap } from "../../src/ui";
import { Seal } from "../../src/components/Seal";
import { ErrorLine, Lead, Loading, PeopleScreen, PersonRow, Quiet, TextAction, useFocusLoad, usePreviewReload } from "../../src/components/people/kit";
import { listNominees } from "../../src/lib/keys/nomineeStore";
import { peopleErrorCopy, statusPill, visibleNominees } from "../../src/lib/keys/nomineeView";
import { previewList, previewOf } from "../../src/lib/keys/nomineePreview";

const DETAIL_PREVIEW: Record<string, string> = { invited: "invited", accepted: "accepted", verified: "verified", key_changed: "keychanged" };
const LEAD = "They receive the documents you choose, if something happens to you.";

export default function PeopleList() {
  const params = useLocalSearchParams<{ preview?: string }>();
  const preview = previewOf(params.preview);
  const { data, error, loading, reload } = useFocusLoad(async () => visibleNominees(preview ? previewList(preview) : await listNominees()));

  usePreviewReload(preview, reload);

  const add = () => router.push({ pathname: "/people/add", params: preview ? { preview: "form" } : {} } as any);
  const open = (id: string, status: string) => { tap(); router.push({ pathname: "/people/[id]", params: preview ? { id, preview: DETAIL_PREVIEW[status] ?? "accepted" } : { id } } as any); };

  const people = data ?? [];
  const empty = !loading && !error && people.length === 0;
  const footer = !loading && !error ? <Button label="Add a person" onPress={add} /> : undefined;

  return (
    <PeopleScreen footer={footer}>
      <Txt variant="title" accessibilityRole="header">Trusted people</Txt>
      {empty ? (
        <Reveal style={{ flex: 1 }}>
          <Lead>{LEAD}</Lead>
          <View style={{ flex: 1, minHeight: 24 }} />
          <View style={{ alignItems: "center" }}><Seal state="empty" size={96} /></View>
          <Txt variant="heading" style={{ textAlign: "center", marginTop: 24 }}>Add someone you trust</Txt>
          <Quiet style={{ textAlign: "center" }}>Pick the people who should be able to open what you share, and nobody else.</Quiet>
          <View style={{ flex: 1.2, minHeight: 24 }} />
          <Footer />
        </Reveal>
      ) : loading && !data ? (
        <Loading label="Loading your trusted people" />
      ) : error && !data ? (
        <View style={{ flex: 1 }}>
          <Lead>{LEAD}</Lead>
          <ErrorLine text={peopleErrorCopy(error)} />
          <TextAction label="Try again" tone="accent" onPress={reload} align="start" />
        </View>
      ) : (
        <Reveal>
          <Lead>{LEAD}</Lead>
          <View style={{ marginTop: 24 }} accessibilityRole="list">
            <Group>
              {people.map((n) => {
                const pill = statusPill(n.status);
                return (
                  <PersonRow key={n.id} name={n.name} relation={n.relation} pill={pill} onPress={() => open(n.id, n.status)}
                    accessibilityLabel={`${n.name}, ${n.relation}${pill ? `, ${pill.label}` : ""}`} />
                );
              })}
            </Group>
          </View>
          <Footer style={{ marginTop: 24 }} />
        </Reveal>
      )}
    </PeopleScreen>
  );
}

function Footer({ style }: { style?: any }) {
  return <Quiet small style={[{ textAlign: "center" }, style]}>We can't read your documents. Only the people you choose can.</Quiet>;
}
