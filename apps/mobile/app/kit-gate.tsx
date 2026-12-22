// Reached only behind the keys-v2 flag, when the first save is blocked until the Recovery
// Kit is confirmed. Reopens the kit while the phrase is still in memory. If the phrase is
// gone (app restarted) it cannot be shown again: key service has no way to make a fresh
// kit yet, so we say so plainly instead of showing a made-up phrase.
import React, { useEffect, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import RecoveryKitScreen from "./recovery-kit";
import { Seal } from "../src/components/Seal";
import { BackButton } from "../src/components/StepBar";
import { peekKitPhrase, clearKitPhrase, holdKitPhrase, holdRotation, takeRotation } from "../src/lib/keys/kitSession";
import { getKitState, markKitConfirmed, rotateKit } from "../src/lib/keys/keyService";
import { rotateKitUpload } from "../src/lib/keys/kitStore";
import { Button, Txt, tap } from "../src/ui";
import { useTheme } from "../src/ThemeContext";
import { gutterFor } from "../src/theme";
import { kitGateCopy } from "../src/lib/keys/kitGateCopy";

export default function KitGate() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();   // fontScale in keys: re-lay out on a live text-size change
  // Opened from Settings it sits inside the sheet, which already clears the status bar.
  const { from } = useLocalSearchParams<{ from?: string }>();
  const inSheet = from === "settings";
  const top = (inSheet ? 0 : insets.top) + 16;
  const gutter = gutterFor(width);
  const [phrase, setPhrase] = useState<string | null>(() => peekKitPhrase());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<boolean | null>(null);
  useEffect(() => { getKitState().then((k) => setConfirmed(k.kitConfirmed)).catch(() => setConfirmed(null)); }, []);
  const copy = kitGateCopy(confirmed);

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
        inSheet={inSheet}
        onDone={async () => {
          const rot = takeRotation();
          if (rot) {
            // The server only accepts a rotation that proves it saw the current kit. If it can't be saved,
            // the new page would not restore anything, so we do not mark it confirmed; the old page still works.
            const r = await rotateKitUpload(rot);
            if (r !== "rotated") {
              clearKitPhrase(); setPhrase(null);
              setErr(r === "conflict"
                ? "Your recovery page changed on another phone. Nothing was replaced. Please try again."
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
  const goBack = () => { tap(); if (router.canGoBack()) router.back(); else router.replace("/(tabs)/home"); };
  // Same shape as the recovery intro: back chevron at the top left, 112 pt ring, centred title and body.
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingHorizontal: gutter, paddingTop: top, paddingBottom: insets.bottom + 16 }}>
      <BackButton onPress={goBack} />
      <View key={fontScale} style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <Seal state="idle" size={112} />
        <Txt variant="title" accessibilityRole="header" style={{ marginTop: 32, textAlign: "center", alignSelf: "stretch" }}>{copy.title}</Txt>
        <Txt variant="body" style={{ color: c.text2, marginTop: 12, textAlign: "center", maxWidth: 320 }}>{copy.body}</Txt>
        {err ? <Txt variant="body" style={{ color: c.danger, marginTop: 12, textAlign: "center", maxWidth: 320 }} accessibilityLiveRegion="polite">{err}</Txt> : null}
      </View>
      <Button label={copy.cta} busy={busy} onPress={makeNew} />
    </View>
  );
}
