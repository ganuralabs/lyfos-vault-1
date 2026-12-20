// THROWAWAY dev-only screen for the native key-storage spike (KEY-DESIGN-v2 s10).
// MUST BE REMOVED BEFORE RELEASE together with app/auth/keystore-spike.tsx
// (the re-export that makes it reachable through the public "auth" route
// segment) and modules/lyfos-keystore.
import React, { useState } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import * as K from "../../modules/lyfos-keystore";
import { loadBackupKey, saveBackupKey, clearBackupKey } from "../../src/lib/keys/androidBackup";

type Line = { name: string; ok: boolean; ms: number; detail: string };

const TEST_B64 = "c3Bpa2UtdGVzdC1ieXRlcy0wMTIzNDU2Nzg5"; // not a real secret
let lastPub = "";
const SIGN_B64 = "aGVsbG8gbHlmb3M=";

export default function KeystoreSpike() {
  const [lines, setLines] = useState<Line[]>([]);
  if (!__DEV__) return null;

  async function run(name: string, fn: () => Promise<unknown>) {
    const t0 = Date.now();
    let line: Line;
    try {
      const r = await fn();
      line = { name, ok: true, ms: Date.now() - t0, detail: typeof r === "string" ? r : JSON.stringify(r) };
    } catch (e: any) {
      line = { name, ok: false, ms: Date.now() - t0, detail: String(e?.message ?? e) };
    }
    console.log(`[lyfos:spike] ${line.ok ? "PASS" : "FAIL"} ${name} ${line.ms}ms ${line.detail}`);
    setLines((l) => [...l, line]);
  }

  const ios = Platform.OS === "ios";
  const tests: [string, () => Promise<unknown>][] = [
    ["module present", async () => { if (!K.hasKeystoreModule) throw new Error("missing"); return Platform.OS; }],
    ...(ios
      ? ([
          ["setLocalLocked", () => K.setLocalLocked("spike", TEST_B64)],
          ["getLocalLocked", async () => { const v = await K.getLocalLocked("spike"); if (v !== TEST_B64) throw new Error("mismatch " + v); return "roundtrip ok"; }],
          ["setSynced", () => K.setSynced("spike", TEST_B64)],
          ["getSynced", async () => { const v = await K.getSynced("spike"); if (v !== TEST_B64) throw new Error("mismatch " + v); return "roundtrip ok"; }],
          ["deleteItem", () => K.deleteItem("spike")],
          ["getLocalLocked after delete", async () => { const v = await K.getLocalLocked("spike"); if (v !== null) throw new Error("still there"); return "null"; }],
          ["isE2eeBackupAvailable (expect reject)", async () => { try { await K.isE2eeBackupAvailable(); } catch (e: any) { return "rejected: " + e.message; } throw new Error("did not reject"); }],
        ] as [string, () => Promise<unknown>][])
      : ([
          ["isE2eeBackupAvailable", () => K.isE2eeBackupAvailable()],
          ["setBlockStore", () => K.setBlockStore("spike", TEST_B64)],
          ["getBlockStore", async () => { const v = await K.getBlockStore("spike"); if (v !== TEST_B64) throw new Error("mismatch " + v); return "roundtrip ok"; }],
          ["restoreCredentialsSupport", () => K.restoreCredentialsSupport()],
          ["createRestoreCredential", async () => { const r = await K.createRestoreCredential(TEST_B64); if (r.status === "ok") return "created"; return `${r.status} (acceptable on emulator): ${"reason" in r ? r.reason : ""}`; }],
          ["getRestoreCredential", async () => { const r = await K.getRestoreCredential(); if (r.status === "ok") { if (r.payload !== TEST_B64) throw new Error("payload mismatch " + r.payload); return "payload roundtrip ok"; } return `${r.status}: ${"reason" in r ? r.reason : ""}`; }],
          ["saveBackupKey (both)", async () => JSON.stringify(await saveBackupKey(new Uint8Array(Array.from({ length: 32 }, (_, i) => i))))],
          ["loadBackupKey (rc then blockstore)", async () => { const r = await loadBackupKey(); if (!r.bytes || r.bytes.length !== 32 || r.bytes[31] !== 31) throw new Error("no/incorrect bytes: " + JSON.stringify(r.tried)); return `source=${r.source} ${JSON.stringify(r.tried)}`; }],
          ["clearRestoreCredential", async () => JSON.stringify(await K.clearRestoreCredential())],
          ["clearBackupKey", async () => { await clearBackupKey(); return "cleared"; }],
          ["setLocalLocked (expect reject)", async () => { try { await K.setLocalLocked("spike", TEST_B64); } catch (e: any) { return "rejected: " + e.message; } throw new Error("did not reject"); }],
        ] as [string, () => Promise<unknown>][])),
    ["createDeviceKey", async () => { const r = await K.createDeviceKey("spike"); lastPub = r.publicKey; return JSON.stringify(r); }],
    ["deviceKeyInfo", () => K.deviceKeyInfo("spike")],
    ["sign", async () => { const s = await K.sign("spike", SIGN_B64); return JSON.stringify({ data: SIGN_B64, pub: lastPub, sig: s }); }],
  ];

  return (
    <ScrollView style={{ backgroundColor: "#fff" }} contentContainerStyle={{ padding: 16, paddingTop: 60 }}>
      <Text style={{ fontSize: 18, fontWeight: "600", color: "#000" }}>Keystore spike ({Platform.OS}) - dev only</Text>
      <Pressable accessibilityRole="button" onPress={async () => { for (const [n, f] of tests) await run(n, f); }}
        style={{ backgroundColor: "#222", padding: 12, marginVertical: 12, borderRadius: 8 }}>
        <Text style={{ color: "#fff" }}>Run all</Text>
      </Pressable>
      {tests.map(([n, f]) => (
        <Pressable key={n} accessibilityRole="button" onPress={() => run(n, f)} style={{ padding: 8, borderWidth: 1, borderColor: "#999", marginBottom: 6, borderRadius: 6 }}>
          <Text style={{ color: "#000" }}>{n}</Text>
        </Pressable>
      ))}
      <View style={{ marginTop: 12 }}>
        {lines.map((l, i) => (
          <Text key={i} style={{ color: l.ok ? "#0a7" : "#c22", fontSize: 12, marginBottom: 4 }}>
            {l.ok ? "PASS" : "FAIL"} {l.name} {l.ms}ms {l.detail}
          </Text>
        ))}
      </View>
    </ScrollView>
  );
}
