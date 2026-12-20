// Trusted people (keys v2): who receives the documents you choose, if something happens to you.
// A calm list with one status pill per person. Adding and checking happen on their own screens.
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { Icon } from "../../src/icons";
import { PrimaryButton, Reveal, Txt, tap } from "../../src/ui";
import { useTheme } from "../../src/ThemeContext";
import { ErrorLine, Lead, Loading, PeopleScreen, Quiet, SoftDisc, StatePill, TextAction, useFocusLoad } from "../../src/components/people/kit";
import { listNominees } from "../../src/lib/keys/nomineeStore";
import { peopleErrorCopy, statusPill, visibleNominees } from "../../src/lib/keys/nomineeView";
import { previewList, previewOf } from "../../src/lib/keys/nomineePreview";

const DETAIL_PREVIEW: Record<string, string> = { invited: "invited", accepted: "accepted", verified: "verified", key_changed: "keychanged" };

export default function PeopleList() {
  const { c } = useTheme();
  const params = useLocalSearchParams<{ preview?: string }>();
  const preview = previewOf(params.preview);
  const { data, error, loading, reload } = useFocusLoad(async () => visibleNominees(preview ? previewList(preview) : await listNominees()));

  const add = () => router.push({ pathname: "/people/add", params: preview ? { preview: "form" } : {} } as any);
  const open = (id: string, status: string) => { tap(); router.push({ pathname: "/people/[id]", params: preview ? { id, preview: DETAIL_PREVIEW[status] ?? "accepted" } : { id } } as any); };

  const people = data ?? [];
  const empty = !loading && !error && people.length === 0;
  const footer = !loading && !error ? <PrimaryButton label="Add a person" onPress={add} /> : undefined;

  return (
    <PeopleScreen footer={footer}>
      <Txt variant="title1" accessibilityRole="header">Trusted people</Txt>
      {empty ? (
        <Reveal style={{ flex: 1 }}>
          <Lead>They receive the documents you choose, if something happens to you.</Lead>
          <View style={{ flex: 1, minHeight: 24 }} />
          <View style={{ alignItems: "center" }}><SoftDisc icon="person" /></View>
          <Txt variant="title2" style={{ textAlign: "center", marginTop: 28 }}>Add someone you trust</Txt>
          <Quiet style={{ textAlign: "center" }}>Pick the people who should be able to open what you share, and nobody else.</Quiet>
          <View style={{ flex: 1.2, minHeight: 24 }} />
          <Footer />
        </Reveal>
      ) : loading && !data ? (
        <Loading label="Loading your trusted people" />
      ) : error && !data ? (
        <View style={{ flex: 1 }}>
          <Lead>They receive the documents you choose, if something happens to you.</Lead>
          <ErrorLine text={peopleErrorCopy(error)} />
          <TextAction label="Try again" tone="accent" onPress={reload} align="start" />
        </View>
      ) : (
        <Reveal>
          <Lead>They receive the documents you choose, if something happens to you.</Lead>
          <View style={[st.list, { backgroundColor: c.surface, borderColor: c.hairline }]} accessibilityRole="list">
            {people.map((n, i) => {
              const pill = statusPill(n.status);
              return (
                <Pressable key={n.id} onPress={() => open(n.id, n.status)} accessibilityRole="button"
                  accessibilityLabel={`${n.name}, ${n.relation}${pill ? `, ${pill.label}` : ""}`}
                  style={({ pressed }) => [st.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hairline }, pressed && { backgroundColor: c.bgDeep }]}>
                  <View style={{ flex: 1 }}>
                    <Text maxFontSizeMultiplier={1.4} style={[st.name, { color: c.text }]} numberOfLines={2}>{n.name}</Text>
                    <View style={st.meta}>
                      <Text maxFontSizeMultiplier={1.4} style={[st.rel, { color: c.text3 }]}>{n.relation}</Text>
                      {pill ? <StatePill pill={pill} /> : null}
                    </View>
                  </View>
                  <Icon name="chevronRight" size={16} color={c.textFaint} />
                </Pressable>
              );
            })}
          </View>
          <Footer style={{ marginTop: 28 }} />
        </Reveal>
      )}
    </PeopleScreen>
  );
}

function Footer({ style }: { style?: any }) {
  return <Quiet style={[{ fontSize: 15, lineHeight: 21, textAlign: "center" }, style]}>We can't read your documents. Only the people you choose can.</Quiet>;
}

const st = StyleSheet.create({
  list: { marginTop: 24, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 18, paddingVertical: 16, minHeight: 72 },
  name: { fontSize: 17, lineHeight: 22, fontWeight: "600", letterSpacing: -0.3 },
  meta: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 10, rowGap: 6, marginTop: 6 },
  rel: { fontSize: 15, lineHeight: 20 },
});
