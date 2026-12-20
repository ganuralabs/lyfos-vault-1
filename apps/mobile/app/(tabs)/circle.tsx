// Circle — who can open the vault for your family, and how.
// The orbit is the page: five key holders around the mark, an outer arc that
// lights as people join. Below it, plain type: the nominee, and what happens
// at release. No cards.

import React, { useCallback, useMemo, useState } from "react";
import { View, ScrollView, Pressable, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";

import { useApp } from "../../src/AppContext";
import { useSession } from "../../src/SessionContext";
import { Screen, Reveal, PrimaryButton, Txt, tap } from "../../src/ui";
import { useStyles, useTheme, Theme } from "../../src/ThemeContext";
import { TopScrim } from "../../src/components/TopScrim";
import { OrbitV2, ORBIT_TOTAL } from "../../src/components/circle/OrbitV2";
import { HolderSheet, HolderInfo } from "../../src/components/circle/HolderSheet";
import { ReleaseTimeline } from "../../src/components/circle/ReleaseTimeline";

const WORDS = ["No one", "One", "Two", "Three", "Four", "Five"];

export default function CircleTab() {
  const { vault } = useApp();
  const { entitlements, session } = useSession();
  const insets = useSafeAreaInsets();
  const { statusBar, c } = useTheme();
  const s = useStyles(styles);
  const [open, setOpen] = useState<HolderInfo | null>(null);

  const loading = !vault;
  const settings = vault?.releaseSettings ?? {};
  const holders = useMemo(
    () => (Array.isArray(settings.keyHolders) ? settings.keyHolders : [])
      .map((h: any) => ({ name: String(h?.name ?? h ?? "").trim(), email: String(h?.email ?? "").trim() || undefined }))
      .filter((h: { name: string }) => !!h.name)
      .slice(0, ORBIT_TOTAL),
    [settings]
  );
  const nominee = String(settings.mainNominee || "").trim();
  const nomineeEmail = String(settings.nomineeEmail || "").trim();
  const full = holders.length >= ORBIT_TOTAL;
  const ready = full && !!(nomineeEmail || /@/.test(nominee));

  const status = loading ? " " : holders.length === 0 ? "No one yet." : full ? "All five are in." : `${WORDS[holders.length]} of five so far.`;

  const openInvite = useCallback((index: number) => {
    router.push(session ? { pathname: "/release-plan", params: { invite: String(index) } } : "/(auth)/sign-in");
  }, [session]);

  const label = !session ? "Sign in to set up your circle"
    : !entitlements.releaseEnabled ? "Set up circle with Vault plan"
    : ready ? "Manage circle"
    : full ? "Choose your nominee"
    : "Invite key holders";

  return (
    <Screen>
      <StatusBar style={statusBar} />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
        <View style={s.pad}>
          <Txt variant="largeTitle" accessibilityRole="header" style={{ marginTop: 12 }}>Circle</Txt>
          <Txt variant="italic" style={s.lede}>The people who can open your vault for your family. Together, never alone.</Txt>
        </View>

        <Reveal style={{ alignItems: "center", marginTop: 24 }}>
          <OrbitV2
            holders={holders}
            loading={loading}
            ready={ready}
            onFilled={(i) => setOpen({ index: i, name: holders[i].name, email: holders[i].email })}
            onEmpty={openInvite}
          />
        </Reveal>

        <Reveal delay={60} style={[s.pad, { alignItems: "center", marginTop: 24 }]}>
          <Txt variant="title2" style={{ textAlign: "center" }} accessibilityLiveRegion="polite">{status}</Txt>
          <Txt variant="italic" style={{ textAlign: "center", marginTop: 4, maxWidth: 300 }}>Any three of them, together, can start a release.</Txt>
        </Reveal>

        <Reveal delay={120} style={[s.pad, { marginTop: 48 }]}>
          <Txt variant="caption">Nominee</Txt>
          <View style={s.nomineeRow}>
            <View style={{ flex: 1 }}>
              {nominee
                ? <Txt variant="title2">{nominee}</Txt>
                : <Txt variant="italic" style={{ color: c.text3 }}>Not chosen yet</Txt>}
              <Txt variant="body" style={{ color: c.text3, fontSize: 14, marginTop: 2 }}>
                {nomineeEmail || "The one person who receives your vault."}
              </Txt>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={nominee ? "Change nominee" : "Choose nominee"}
              onPress={() => { tap(); router.push("/release-plan"); }}
              style={({ pressed }) => [s.change, pressed && { opacity: 0.5 }]}
            >
              <Txt variant="body" style={{ color: c.text, fontWeight: "600" }}>{nominee ? "Change" : "Choose"}</Txt>
            </Pressable>
          </View>
        </Reveal>

        <View style={[s.pad, { marginTop: 48 }]}>
          <Txt variant="caption" style={{ marginBottom: 20 }}>What happens</Txt>
          <ReleaseTimeline />
        </View>

        <Reveal delay={180} style={[s.pad, { marginTop: 12 }]}>
          <PrimaryButton
            label={label}
            icon="circle"
            onPress={() => router.push(session ? "/release-plan" : "/(auth)/sign-in")}
          />
          {!entitlements.releaseEnabled ? (
            <Txt variant="footnote" style={{ textAlign: "center", marginTop: 12, color: c.text3 }}>
              The release service is part of the Vault plan. Your vault and records stay free.
            </Txt>
          ) : null}
        </Reveal>
      </ScrollView>

      <HolderSheet
        holder={open}
        onClose={() => setOpen(null)}
        onReplace={(h) => { setOpen(null); openInvite(h.index); }}
        onRemove={() => { setOpen(null); router.push("/release-plan"); }}
      />
      <TopScrim />
    </Screen>
  );
}

const styles = (_t: Theme) => StyleSheet.create({
  pad: { paddingHorizontal: 24 },
  lede: { marginTop: 8, maxWidth: 320, fontSize: 19, lineHeight: 24 },
  nomineeRow: { flexDirection: "row", alignItems: "center", marginTop: 10, minHeight: 56 },
  change: { minHeight: 44, minWidth: 44, paddingHorizontal: 8, alignItems: "center", justifyContent: "center", marginRight: -8 }
});
