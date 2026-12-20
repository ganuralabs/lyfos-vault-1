// v1 is one screen: Your vault. The tab bar is hidden; Home owns its own header
// (lock, search, settings). The other tabs stay in the code, unreachable.

import React from "react";
import { Tabs } from "expo-router";
import { useTheme } from "../../src/ThemeContext";
import { useApp } from "../../src/AppContext";
import { keysV2Enabled } from "../../src/lib/featureFlags";

export default function TabsLayout() {
  const { unlocked } = useApp();
  const { c } = useTheme();
  // keys-v2: the vault key lives in the keystore, not AppContext; /unlock-v2 gates each read.
  if (!unlocked && !keysV2Enabled()) return null;
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }} tabBar={() => null}>
      <Tabs.Screen name="home" />
      <Tabs.Screen name="vault" options={{ href: null }} />
      <Tabs.Screen name="circle" options={{ href: null }} />
    </Tabs>
  );
}
