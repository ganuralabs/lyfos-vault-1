// Web handoff for hold-release, invite, claim and download links. Night ground
// in both schemes (it continues the web ceremony and the unlock door). The
// copy names the route; the button is pinned to the thumb.

import React, { useEffect, useRef, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { Spinner } from "./components/Seal";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router, usePathname } from "expo-router";
import * as Linking from "expo-linking";
import * as Clipboard from "expo-clipboard";
import Constants from "expo-constants";
import * as Haptics from "expo-haptics";

import { Txt, Press, IconButton, LinkText } from "./ui";
import { useTheme } from "./ThemeContext";
import { Icon } from "./icons";
import { IntroSeal } from "./components/settings/IntroSeal";
import { publicAppOrigin } from "./lib/appUrls";

function titleFor(pathname: string): string {
  const p = pathname.toLowerCase();
  if (p.includes("hold-release") || p.includes("/release")) return "Review this release on the web.";
  if (p.includes("claim")) return "Claim the vault on the web.";
  if (p.includes("invite")) return "Accept your invitation on the web.";
  return "Finish this on the web.";
}

export default function RecoveryWebHandoff() {
  const { c } = useTheme();
  const { height } = useWindowDimensions();
  const pathname = usePathname();
  const origin = publicAppOrigin((Constants?.expoConfig?.extra as any)?.APP_URL);
  const destination = `${origin}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
  const host = origin.replace(/^https?:\/\//, "");

  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function go() {
    setBusy(true); setFailed(false); setCopied(false);
    try {
      await Linking.openURL(destination);
      setOpened(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      // Keep the spinner just long enough to read as "opening".
      timer.current = setTimeout(() => setBusy(false), 1200);
    } catch {
      setBusy(false); setFailed(true);
    }
  }
  async function copy() {
    await Clipboard.setStringAsync(destination).catch(() => {});
    setCopied(true);
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.night }}>
      <StatusBar style="light" />
      <SafeAreaView style={{ flex: 1 }}>
        <View style={{ paddingHorizontal: 12, paddingTop: 4 }}>
          <IconButton name="chevronLeft" tone="night" size={44} label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
        </View>

        <View style={{ flex: 1, paddingHorizontal: 24, alignItems: "center", paddingTop: Math.max(8, height * 0.1) }}>
          <IntroSeal size={132} opened={opened} />
          <Txt variant="title1" accessibilityRole="header" style={{ color: c.nightText, textAlign: "center", marginTop: 32, maxWidth: 340 }}>
            {titleFor(pathname)}
          </Txt>
          <Txt variant="body" style={{ fontSize: 17, lineHeight: 24, color: c.nightText2, textAlign: "center", marginTop: 16, maxWidth: 320 }}>
            Opening or releasing a vault happens on Lyfos web, so everyone sees the same steps.
          </Txt>
          <Txt variant="footnote" style={{ fontSize: 14, lineHeight: 20, color: c.nightText3, textAlign: "center", marginTop: 16, maxWidth: 320 }}>
            You'll sign in with your own Lyfos account, never as the vault owner. No recovery key is sent by email.
          </Txt>
        </View>

        <View style={{ paddingHorizontal: 24, paddingBottom: 16 }}>
          <View accessibilityLiveRegion="polite" style={{ alignItems: "center", marginBottom: failed || copied ? 12 : 0 }}>
            {failed ? (
              <>
                <Txt variant="footnote" style={{ fontSize: 14, lineHeight: 20, color: c.nightRed, textAlign: "center" }}>Your browser didn't open. Copy the link instead.</Txt>
                <View style={{ minHeight: 44, justifyContent: "center" }}>
                  <LinkText onPress={copy} style={{ color: c.nightText }}>Copy link</LinkText>
                </View>
              </>
            ) : null}
            {copied ? <Txt variant="footnote" style={{ fontSize: 14, color: c.nightText2 }}>Link copied.</Txt> : null}
          </View>
          <Press
            onPress={go}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Continue on Lyfos web"
            accessibilityState={{ busy }}
            style={{ backgroundColor: c.nightText, minHeight: 54, borderRadius: 9999, paddingHorizontal: 24, paddingVertical: 14, alignItems: "center", justifyContent: "center" }}
          >
            {busy ? <Spinner color={c.night} /> : (
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Txt variant="callout" maxFontSizeMultiplier={1.6} style={{ color: c.night, fontWeight: "600", letterSpacing: -0.3 }}>Continue on Lyfos web</Txt>
                <Icon name="arrowUp" size={18} color={c.night} style={{ marginLeft: 8, transform: [{ rotate: "45deg" }] }} />
              </View>
            )}
          </Press>
          <Txt variant="footnote" accessibilityLabel={`Opens ${host} in your browser`} style={{ color: c.nightText3, textAlign: "center", marginTop: 12, fontVariant: ["tabular-nums"] }}>
            {host}
          </Txt>
        </View>
      </SafeAreaView>
    </View>
  );
}
