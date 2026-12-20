// Root layout. Mounts the AppProvider + decides whether to push the
// user to AuthScreen, EntryScreen, or the (tabs) group based on
// session + storedRecord + unlocked state.

import React, { useEffect } from "react";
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
    if (!navReady || !localLoaded) return;
    const target = nextRoute({
      sessionLoaded,
      supabaseConfigured: isSupabaseConfigured(),
      hasSession: Boolean(session),
      hasStoredRecord: Boolean(storedRecord),
      unlocked,
      first: segments[0] ?? ""
    });
    if (!target) return;
    // Defer to the next macrotask: even once navState has a key, the navigator
    // may not be fully committed on the very first tick, which throws
    // "Attempted to navigate before mounting the Root Layout". A 0ms timeout
    // lands after the commit and navigates reliably.
    const id = setTimeout(() => router.replace(target as any), 0);
    return () => clearTimeout(id);
  }, [navReady, localLoaded, sessionLoaded, session?.user?.id, storedRecord, unlocked, segments[0]]);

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
        <Stack.Screen name="(tabs)" options={{ animation: "fade" }} />
        <Stack.Screen name="record/edit" options={{ presentation: "modal" }} />
        <Stack.Screen name="add-document" options={{ presentation: "fullScreenModal", animation: "fade" }} />
        <Stack.Screen name="nominee" options={{ presentation: "modal" }} />
        <Stack.Screen name="settings" options={{ presentation: "modal" }} />
      </Stack>
      <PrivacyCover active={unlocked} />
    </NavThemeProvider>
  );
}
