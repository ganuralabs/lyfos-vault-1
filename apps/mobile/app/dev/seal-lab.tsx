// DEV ONLY: every Seal state at every size, both schemes, with a Reduce Motion
// toggle and a replay button. Not linked from the app. Open with
// lyfos://dev/seal-lab (or lyfos://auth/seal-lab before the vault is unlocked).
import React, { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Seal, SealState } from "../../src/components/Seal";
import { ThemeScope, useTheme } from "../../src/ThemeContext";
import { Scheme } from "../../src/theme";
import { AREAS } from "../../src/lib/areas";

const STATES: SealState[] = ["idle", "loading", "sealed", "restored", "empty", "error"];
const SIZES = [16, 24, 72, 112, 168];
const LIT = [AREAS[0].id, AREAS[2].id, AREAS[3].id, AREAS[5].id];

function Toggle({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 12, justifyContent: "center", backgroundColor: on ? c.text : c.raised ?? c.surface }}>
      <Text style={{ color: on ? c.bg : c.text, fontSize: 15, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

function Panel({ scheme, reduced, run }: { scheme: Scheme; reduced: boolean; run: number }) {
  return (
    <ThemeScope scheme={scheme}>
      <PanelBody scheme={scheme} reduced={reduced} run={run} />
    </ThemeScope>
  );
}

function PanelBody({ scheme, reduced, run }: { scheme: Scheme; reduced: boolean; run: number }) {
  const { c } = useTheme();
  return (
    <View style={{ backgroundColor: c.bg, padding: 16, gap: 24 }}>
      <Text style={{ color: c.text, fontSize: 20, fontWeight: "600" }}>{scheme === "light" ? "Light" : "Dark"}</Text>
      {STATES.map((state) => (
        <View key={state} style={{ gap: 12 }}>
          <Text style={{ color: c.text3, fontSize: 13 }}>{state}{state === "idle" ? " (4 areas lit)" : ""}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: 24 }}>
            {SIZES.map((size) => (
              <View key={`${state}-${size}-${run}-${reduced}`} style={{ alignItems: "center", gap: 6 }}>
                <Seal size={size} state={state} litAreas={state === "idle" || state === "error" ? LIT : undefined} reducedMotion={reduced} scheme={scheme} />
                <Text style={{ color: c.text3, fontSize: 11 }}>{size}</Text>
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

export default function SealLab() {
  const [reduced, setReduced] = useState(false);
  const [run, setRun] = useState(0);
  if (!__DEV__) return null;
  return (
    <ScrollView style={{ flex: 1 }} contentInsetAdjustmentBehavior="automatic">
      <View style={{ flexDirection: "row", gap: 12, padding: 16, paddingTop: 56, backgroundColor: "#888" }}>
        <Toggle label={reduced ? "Reduce motion: on" : "Reduce motion: off"} on={reduced} onPress={() => setReduced((r) => !r)} />
        <Toggle label="Replay" onPress={() => setRun((n) => n + 1)} />
      </View>
      <Panel scheme="light" reduced={reduced} run={run} />
      <Panel scheme="dark" reduced={reduced} run={run} />
    </ScrollView>
  );
}
