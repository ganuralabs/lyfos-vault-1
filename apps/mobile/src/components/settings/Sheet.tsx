// Bottom sheet for confirmations and short forms. Own Modal so the scrim and
// the sheet move separately; Reduce Motion swaps the slide for a fade.

import React, { useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Txt } from "../../ui";
import { Icon } from "../../icons";
import { useMotion, useTheme } from "../../ThemeContext";
import { motion, radii } from "../../theme";

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const { c, isDark } = useTheme();
  const { reduce } = useMotion();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const p = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      p.value = reduce ? withTiming(1, { duration: motion.duration.fast }) : withSpring(1, motion.spring.settle);
    } else if (mounted) {
      p.value = withTiming(0, { duration: reduce ? motion.duration.fast : motion.duration.base }, (done) => { if (done) runOnJS(setMounted)(false); });
    }
  }, [visible, reduce]);

  const scrim = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, p.value)) }));
  const sheet = useAnimatedStyle(() => ({
    opacity: reduce ? Math.min(1, p.value) : 1,
    transform: [{ translateY: reduce ? 0 : (1 - p.value) * height * 0.6 }]
  }));

  if (!mounted) return null;
  return (
    <Modal transparent animationType="none" visible statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "flex-end" }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(8,8,6,0.52)" }, scrim]}>
          <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          style={[{
            maxHeight: height * 0.9, backgroundColor: c.surfaceHi, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl,
            borderWidth: isDark ? StyleSheet.hairlineWidth : 0, borderColor: c.hairline, paddingBottom: Math.max(insets.bottom, 16) + 8
          }, sheet]}
        >
          <View style={{ alignItems: "center", paddingTop: 8 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: c.textFaint, opacity: 0.5 }} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 24, paddingRight: 8, paddingTop: 4 }}>
            <Txt variant="title2" accessibilityRole="header" style={{ flex: 1, paddingVertical: 8 }}>{title}</Txt>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
              <Icon name="close" size={20} color={c.text2} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 8, paddingBottom: 8 }} bounces={false}>
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
