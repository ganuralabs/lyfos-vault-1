// Four places, one floating bar. Home · Vault · Wealth · Circle.
// The bar is frosted paper that floats above content, with a soft
// ink capsule sliding under the active tab.

import React, { useEffect } from "react";
import { Tabs } from "expo-router";
import { View, Pressable, Text, StyleSheet, Platform, LayoutChangeEvent } from "react-native";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { type, fontCaps } from "../../src/theme";
import { useTheme, useStyles, Theme } from "../../src/ThemeContext";
import { Icon, IconName } from "../../src/icons";
import { useApp } from "../../src/AppContext";
import { tap } from "../../src/ui";
import { keysV2Enabled } from "../../src/lib/featureFlags";

const META: Record<string, { label: string; icon: IconName }> = {
  home:   { label: "Home",   icon: "home" },
  vault:  { label: "Vault",  icon: "vault" },
  wealth: { label: "Wealth", icon: "wealth" },
  circle: { label: "Circle", icon: "circle" }
};

export default function TabsLayout() {
  const { unlocked } = useApp();
  const { c } = useTheme();
  // keys-v2: the vault key lives in the keystore, not AppContext; /unlock-v2 gates each read.
  if (!unlocked && !keysV2Enabled()) return null;
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }} tabBar={() => null}>
      {/* v1 is documents + nominee only. The other tabs stay in the code, unreachable. */}
      <Tabs.Screen name="home" />
      <Tabs.Screen name="vault" options={{ href: null }} />
      <Tabs.Screen name="wealth" options={{ href: null }} />
      <Tabs.Screen name="circle" options={{ href: null }} />
    </Tabs>
  );
}

function FloatingTabBar({ state, navigation }: any) {
  const insets = useSafeAreaInsets();
  const st = useStyles(tabStyles);
  const { c, isDark, shadow, reduceTransparency } = useTheme();
  const blur = Platform.OS === "ios" && !reduceTransparency;
  const [w, setW] = React.useState(0);
  const x = useSharedValue(0);
  const count = state.routes.length;
  const slot = w / count;

  useEffect(() => { if (slot) x.value = withSpring(state.index * slot, { damping: 20, stiffness: 220, mass: 0.8 }); }, [state.index, slot]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }], width: slot }));

  return (
    <View pointerEvents="box-none" style={[st.wrap, { paddingBottom: Math.max(insets.bottom - 6, 12) }]}>
      <View style={[st.bar, shadow.float]}>
        {blur ? <BlurView intensity={60} tint={isDark ? "dark" : "light"} style={StyleSheet.absoluteFill} /> : null}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: blur ? c.chrome : c.surfaceAlt }]} />
        <View style={st.inner} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
          {slot ? (
            <Animated.View style={[st.pillTrack, pill]}>
              <View style={st.pill} />
            </Animated.View>
          ) : null}
          {state.routes.map((route: any, i: number) => {
            const focused = state.index === i;
            const m = META[route.name] ?? { label: route.name, icon: "home" as IconName };
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={m.label}
                onPress={() => {
                  const ev = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                  if (!focused && !ev.defaultPrevented) { tap(); navigation.navigate(route.name); }
                }}
                style={st.item}
              >
                <Icon name={m.icon} size={22} color={focused ? c.onInk : c.text2} strokeWidth={focused ? 1.8 : 1.6} />
                <Text maxFontSizeMultiplier={fontCaps.caption} style={[st.label, { color: focused ? c.onInk : c.text3 }]}>{m.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const tabStyles = ({ c }: Theme) => StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center" },
  bar: { width: "88%", maxWidth: 400, height: 66, borderRadius: 33, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline },
  inner: { flex: 1, flexDirection: "row", paddingHorizontal: 0 },
  pillTrack: { position: "absolute", top: 0, bottom: 0, left: 0, padding: 6 },
  pill: { flex: 1, borderRadius: 27, backgroundColor: c.inkBtn },
  item: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3 },
  label: { ...type.tabLabel }
});
