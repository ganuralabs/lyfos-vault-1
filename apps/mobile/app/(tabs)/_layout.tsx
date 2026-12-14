// Four places, one floating bar. Home · Vault · Wealth · Circle.
// The bar is frosted paper that floats above content, with a soft
// ink capsule sliding under the active tab.

import React, { useEffect } from "react";
import { Tabs } from "expo-router";
import { View, Pressable, Text, StyleSheet, Platform, LayoutChangeEvent } from "react-native";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { colors, shadow } from "../../src/theme";
import { Icon, IconName } from "../../src/icons";
import { useApp } from "../../src/AppContext";
import { tap } from "../../src/ui";

const META: Record<string, { label: string; icon: IconName }> = {
  home:   { label: "Home",   icon: "home" },
  vault:  { label: "Vault",  icon: "vault" },
  wealth: { label: "Wealth", icon: "wealth" },
  circle: { label: "Circle", icon: "circle" }
};

export default function TabsLayout() {
  const { unlocked } = useApp();
  if (!unlocked) return null;
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }} tabBar={(p) => <FloatingTabBar {...p} />}>
      <Tabs.Screen name="home" />
      <Tabs.Screen name="vault" />
      <Tabs.Screen name="wealth" />
      <Tabs.Screen name="circle" />
    </Tabs>
  );
}

function FloatingTabBar({ state, navigation }: any) {
  const insets = useSafeAreaInsets();
  const [w, setW] = React.useState(0);
  const x = useSharedValue(0);
  const count = state.routes.length;
  const slot = w / count;

  useEffect(() => { if (slot) x.value = withSpring(state.index * slot, { damping: 20, stiffness: 220, mass: 0.8 }); }, [state.index, slot]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }], width: slot }));

  return (
    <View pointerEvents="box-none" style={[st.wrap, { paddingBottom: Math.max(insets.bottom - 6, 12) }]}>
      <View style={[st.bar, shadow.float]}>
        <BlurView intensity={Platform.OS === "ios" ? 60 : 0} tint="light" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === "ios" ? "rgba(251,250,247,0.72)" : colors.surfaceAlt }]} />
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
                <Icon name={m.icon} size={22} color={focused ? "#fff" : colors.text2} strokeWidth={focused ? 1.8 : 1.6} />
                <Text style={[st.label, { color: focused ? "#fff" : colors.text3 }]}>{m.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center" },
  bar: { width: "88%", maxWidth: 400, height: 66, borderRadius: 33, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(23,21,15,0.10)" },
  inner: { flex: 1, flexDirection: "row", paddingHorizontal: 0 },
  pillTrack: { position: "absolute", top: 0, bottom: 0, left: 0, padding: 6 },
  pill: { flex: 1, borderRadius: 27, backgroundColor: colors.inkBtn },
  item: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3 },
  label: { fontSize: 10.5, fontWeight: "600", letterSpacing: 0.1 }
});
