// Root layout. Mounts the AppProvider + decides whether to push the
// user to AuthScreen, EntryScreen, or the (tabs) group based on
// session + storedRecord + unlocked state.

import React, { useEffect, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Stack, useRouter, useSegments, useRootNavigationState } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useFonts, Newsreader_300Light, Newsreader_400Regular, Newsreader_500Medium, Newsreader_400Regular_Italic } from "@expo-google-fonts/newsreader";
import { ThemeProvider as NavThemeProvider, DefaultTheme, DarkTheme } from "@react-navigation/native";
import { ThemeProvider, useTheme } from "../src/ThemeContext";
import { PrivacyCover } from "../src/components/motion/PrivacyCover";

SplashScreen.preventAutoHideAsync().catch(() => {});

import { AppProvider, useApp } from "../src/AppContext";
import { SessionProvider, useSession } from "../src/SessionContext";
import { registerForPushNotifications, attachNotificationTapHandler } from "../src/lib/notifications";
import { isSupabaseConfigured } from "../src/lib/auth";
import { nextRoute } from "../src/lib/routing";
import { keysV2Enabled } from "../src/lib/featureFlags";
import { hasLocalVault } from "../src/lib/keys/keyService";
import { hasServerKit } from "../src/lib/keys/kitStore";
import { decideEntry } from "../src/lib/keys/entryRoute";

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Newsreader_300Light, Newsreader_400Regular, Newsreader_500Medium, Newsreader_400Regular_Italic });
  if (!fontsLoaded) return null;
  return (
    // GestureHandlerRootView is required at the app root for React Navigation /
    // expo-router touch + gesture handling to work on native. Without it,
    // taps can silently fail to reach buttons.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <SessionProvider>
            <AppProvider>
              <Routing />
            </AppProvider>
          </SessionProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Routing() {
  const { session, sessionLoaded } = useSession();
  const { storedRecord, unlocked, localLoaded } = useApp();
  const { c, isDark, statusBar } = useTheme();
  const router = useRouter();
  const segments = useSegments();
  // Becomes truthy only once the root navigator has actually mounted. Calling
  // router.replace() before that throws "Attempted to navigate before mounting
  // the Root Layout component", so we gate all redirects on it.
  const navState = useRootNavigationState();
  const navReady = Boolean(navState?.key);

  // keys-v2: a v2 vault lives in the keystore, not in AppContext, so the legacy gate would bounce a
  // freshly created or restored v2 user back to /create. Re-read on every top-level segment change.
  // The answer is tagged with the segment it was read for, so a stale "false" never drives a redirect.
  const seg0 = segments[0] ?? "";
  const [v2Read, setV2Read] = useState<{ has: boolean; seg: string; uid: string } | null>(null);
  const uid = session?.user?.id ?? "";
  useEffect(() => {
    if (!keysV2Enabled()) return;
    let live = true;
    hasLocalVault().then((v) => { if (live) setV2Read({ has: v, seg: seg0, uid }); }, () => { if (live) setV2Read({ has: false, seg: seg0, uid }); });
    return () => { live = false; };
  }, [seg0, uid]);
  const v2Fresh = !keysV2Enabled() || (v2Read !== null && v2Read.seg === seg0 && v2Read.uid === uid);
  const v2Local = keysV2Enabled() && v2Read?.has === true;

  // keys-v2: a signed-in phone with no local vault may still have a vault on the server (new phone).
  // Ask once per user before any redirect to "create", so a returning user lands on Restore.
  const [kitRead, setKitRead] = useState<{ uid: string; has: boolean | null } | null>(null);
  const needKitRead = keysV2Enabled() && Boolean(uid) && v2Fresh && v2Read?.has === false;
  useEffect(() => {
    if (!needKitRead || kitRead?.uid === uid) return;
    let live = true;
    hasServerKit().then((has) => { if (live) setKitRead({ uid, has }); }, () => { if (live) setKitRead({ uid, has: null }); });
    return () => { live = false; };
  }, [needKitRead, uid, kitRead?.uid]);
  const kitPending = needKitRead && kitRead?.uid !== uid;

  // Register push + attach tap handler when signed in
  useEffect(() => {
    if (!session) return;
    registerForPushNotifications().catch(() => {});
    return attachNotificationTapHandler();
  }, [session?.user?.id]);

  // Keep the splash up until we know where to send the user, so the first
  // frame is the right screen (never a flash of onboarding).
  useEffect(() => {
    if (!navReady || !localLoaded) return;
    const id = setTimeout(() => SplashScreen.hideAsync().catch(() => {}), 120);
    return () => clearTimeout(id);
  }, [navReady, localLoaded]);

  useEffect(() => {
    if (!navReady || !localLoaded || !v2Fresh || kitPending) return;
    let target = nextRoute({
      sessionLoaded,
      supabaseConfigured: isSupabaseConfigured(),
      hasSession: Boolean(session),
      hasStoredRecord: Boolean(storedRecord),
      unlocked: unlocked || v2Local,
      first: segments[0] ?? "",
      second: (segments as string[])[1] ?? ""
    });
    if (!target) return;
    if (target === "/(entry)/create" && keysV2Enabled() && session
      && decideEntry({ signedIn: true, hasLocalVault: v2Local, hasServerKit: kitRead?.uid === uid ? kitRead.has : null }) === "restore") {
      target = "/restore";
    }
    // Defer to the next macrotask: even once navState has a key, the navigator
    // may not be fully committed on the very first tick, which throws
    // "Attempted to navigate before mounting the Root Layout". A 0ms timeout
    // lands after the commit and navigates reliably.
    const id = setTimeout(() => router.replace(target as any), 0);
    return () => clearTimeout(id);
  }, [navReady, localLoaded, sessionLoaded, session?.user?.id, storedRecord, unlocked, v2Local, v2Fresh, kitPending, kitRead, segments[0], (segments as string[])[1]]);

  // Entry screens (welcome, create, unlock) are the fixed night palette in both schemes.
  const inEntry = segments[0] === "(entry)";
  const navTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme : DefaultTheme).colors,
      primary: c.text, background: c.bg, card: c.surface, text: c.text, border: c.hairline, notification: c.red
    }
  };

  return (
    <NavThemeProvider value={navTheme}>
      <StatusBar style={inEntry ? "light" : statusBar} />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: "default",
          contentStyle: { backgroundColor: c.bg }
        }}
      >
        <Stack.Screen name="(entry)" options={{ animation: "fade", contentStyle: { backgroundColor: c.night } }} />
        {/* Welcome: fade only, on the night surface, so launch to welcome is one dark surface (no slide, no light frame). */}
        <Stack.Screen name="(auth)" options={{ animation: "fade", contentStyle: { backgroundColor: c.night } }} />
        <Stack.Screen name="(tabs)" options={{ animation: "fade" }} />
        <Stack.Screen name="record/edit" options={{ presentation: "modal" }} />
        <Stack.Screen name="add-document" options={{ presentation: "fullScreenModal", animation: "fade" }} />
        <Stack.Screen name="edit-document" options={{ presentation: "modal" }} />
        <Stack.Screen name="nominee" options={{ presentation: "modal" }} />
        <Stack.Screen name="restore" options={{ gestureEnabled: true }} />
        <Stack.Screen name="settings" options={{ presentation: "modal", contentStyle: { backgroundColor: c.bg } }} />
      </Stack>
      <PrivacyCover active={unlocked} />
    </NavThemeProvider>
  );
}
