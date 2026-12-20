// Reached only behind the keys-v2 flag, when the first save is blocked until the Recovery
// Kit is confirmed. Reopens the kit while the phrase is still in memory. If the phrase is
// gone (app restarted) it cannot be shown again: key service has no way to make a fresh
// kit yet, so we say so plainly instead of showing a made-up phrase.
import React, { useState } from "react";
import { View, Text } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import RecoveryKitScreen from "./recovery-kit";
import { peekKitPhrase, clearKitPhrase, holdKitPhrase, holdRotation, takeRotation } from "../src/lib/keys/kitSession";
import { markKitConfirmed, rotateKit } from "../src/lib/keys/keyService";
import { rotateKitUpload } from "../src/lib/keys/kitStore";
import { PrimaryButton } from "../src/ui";
import { useTheme } from "../src/ThemeContext";

export default function KitGate() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [phrase, setPhrase] = useState<string | null>(() => peekKitPhrase());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function makeNew() {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await rotateKit();
      if (!r) { setErr("Unlock Lyfos on this phone first, then try again."); return; }
      // Upload happens only after the check step passes (see onDone), so abandoning keeps the old kit.
      holdRotation({ kitBlob: r.kitBlob, identityPublicKey: r.identityPublicKey, devicePublicKey: r.devicePublicKey, e2eeBackup: r.e2eeBackup === "confirmed" });
      holdKitPhrase(r.phrase);
      setPhrase(r.phrase);
    } catch {
      setErr("We couldn't make a new page just now. Nothing changed. Please try again.");
    } finally { setBusy(false); }
  }
  if (phrase) {
    return (
      <RecoveryKitScreen
        phrase={phrase}
        onDone={async () => {
          const rot = takeRotation();
          if (rot) {
            // The server only accepts a rotation that proves it saw the current kit. If it can't be saved,
            // the new page would not restore anything, so we do not mark it confirmed; the old page still works.
            const r = await rotateKitUpload(rot);
            if (r !== "rotated") {
              clearKitPhrase(); setPhrase(null);
              setErr(r === "conflict"
                ? "Your Recovery Page changed on another phone. Nothing was replaced. Please try again."
                : "We couldn't save your new page. Your old page still works. Please try again when you're online.");
              return;
            }
          }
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
          For your safety, Lyfos shows the 24 words only once. They are no longer on this phone, so this page can't be reopened here. You can make a new one. The old page will stop working.
        </Text>
        {err ? <Text style={{ fontSize: 16, lineHeight: 23, color: c.red, marginTop: 12 }} accessibilityLiveRegion="polite">{err}</Text> : null}
      </View>
      <PrimaryButton label="Make a new Recovery Page" busy={busy} onPress={makeNew} />
      <View style={{ height: 12 }} />
      <PrimaryButton label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/home"))} />
    </View>
  );
}
