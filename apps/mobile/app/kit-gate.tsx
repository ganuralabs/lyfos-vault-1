// Reached only behind the keys-v2 flag, when the first save is blocked until the Recovery
// Kit is confirmed. Reopens the kit while the phrase is still in memory. If the phrase is
// gone (app restarted) it cannot be shown again: key service has no way to make a fresh
// kit yet, so we say so plainly instead of showing a made-up phrase.
import React from "react";
import { View, Text } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import RecoveryKitScreen from "./recovery-kit";
import { peekKitPhrase, clearKitPhrase } from "../src/lib/keys/kitSession";
import { markKitConfirmed } from "../src/lib/keys/keyService";
import { PrimaryButton } from "../src/ui";
import { useTheme } from "../src/ThemeContext";

export default function KitGate() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const phrase = peekKitPhrase();
  if (phrase) {
    return (
      <RecoveryKitScreen
        phrase={phrase}
        onDone={async () => {
          await markKitConfirmed();
          clearKitPhrase();
          if (router.canGoBack()) router.back(); else router.replace("/(tabs)/home");
        }}
      />
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingHorizontal: 28, paddingTop: insets.top + 48, paddingBottom: insets.bottom + 16 }}>
      <View style={{ flex: 1, justifyContent: "center" }}>
        <Text style={{ fontSize: 28, fontWeight: "700", color: c.text, letterSpacing: -0.5 }}>Your Recovery Page isn't confirmed yet.</Text>
        <Text style={{ fontSize: 16, lineHeight: 23, color: c.text2, marginTop: 12 }}>
          For your safety, Lyfos shows the 24 words only once. They are no longer on this phone, so this page can't be reopened here.
        </Text>
      </View>
      <PrimaryButton label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/home"))} />
    </View>
  );
}
