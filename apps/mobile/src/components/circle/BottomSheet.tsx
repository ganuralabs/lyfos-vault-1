// A themed bottom sheet used by the circle screens: holder details, invite
// form, finalize. Modal-based so it works regardless of how the route itself
// is presented. Backdrop tap and the system back gesture both close it.

import React from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStyles, useMotion, Theme } from "../../ThemeContext";
import { radii } from "../../theme";

export function BottomSheet({ visible, onClose, children, closeLabel = "Close" }: {
  visible: boolean; onClose: () => void; children: React.ReactNode; closeLabel?: string;
}) {
  const s = useStyles(styles);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { reduce } = useMotion();
  return (
    <Modal visible={visible} transparent animationType={reduce ? "fade" : "slide"} onRequestClose={onClose} statusBarTranslucent>
      <View style={s.root}>
        <Pressable style={s.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel={closeLabel} />
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} pointerEvents="box-none">
          <View style={[s.sheet, { maxHeight: height * 0.9, paddingBottom: Math.max(insets.bottom, 16) + 8 }]} accessibilityViewIsModal>
            <View style={s.handle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} bounces={false}>
              {children}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = ({ c, isDark }: Theme) => StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: isDark ? "rgba(0,0,0,0.62)" : "rgba(23,21,15,0.38)" },
  sheet: {
    backgroundColor: c.surfaceHi, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl,
    paddingHorizontal: 24, paddingTop: 10,
    borderTopWidth: isDark ? StyleSheet.hairlineWidth : 0, borderColor: c.hairline
  },
  handle: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: c.textFaint, opacity: 0.5, marginBottom: 16 }
});
