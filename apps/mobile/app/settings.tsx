// Settings: one statement (the plan), then grouped lists (radius 20, rows 56):
// Security, People, Appearance, Account (danger rows inside it) and Devices.
// The header sits on the page background, so there is no band at the top.

import React, { useEffect, useState } from "react";
import { View, Alert, Pressable, StyleSheet } from "react-native";
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, interpolate, withTiming } from "react-native-reanimated";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router, useFocusEffect } from "expo-router";
import * as Linking from "expo-linking";

import { Screen, Txt, Field, Input, Button, LinkText, Group } from "../src/ui";
import { useApp } from "../src/AppContext";
import { useSession } from "../src/SessionContext";
import { useMotion, useTheme } from "../src/ThemeContext";
import { BackButton, Caption, ListRow, SegmentedControl, SwitchRow, useGutter } from "../src/components/settings/kit";
import { Sheet } from "../src/components/settings/Sheet";
import { AppearancePicker } from "../src/components/settings/AppearancePicker";
import { PlanPanel } from "../src/components/settings/PlanPanel";
import { fetchMyBillingEvents, fetchInvoiceUrl } from "../src/lib/billing";
import {
  storePurchasesAvailable, loadVaultPrice, buyVault, restorePurchases, listenForPurchases
} from "../src/lib/storePurchase";
import { listDevices, renameDevice, revokeDevice } from "../src/lib/devices";
import { planFor, daysLeftFor } from "../src/lib/plans";
import {
  isBiometricAvailable, enableBiometricUnlock, disableBiometricUnlock, biometricUnlockConfigured
} from "../src/lib/biometric";
import { deleteAccount } from "../src/lib/auth";
import { keysV2Enabled } from "../src/lib/featureFlags";
import { getKitState, wipeLocalKeys, lockVault } from "../src/lib/keys/keyService";
import { clearKitQueue } from "../src/lib/keys/kitStore";
import { clearPendingDocRows } from "../src/lib/keys/docStore";
import { runSignOutFlow, type Prompt } from "../src/lib/keys/signOutWipe";
import { formatCurrency } from "../src/lib/currency";
import { getDeviceToken } from "../src/lib/deviceStore";
import { motion, layout, radii } from "../src/theme";

export default function SettingsScreen() {
  const { session, subscription, entitlements, refreshSubscription, signOut } = useSession();
  const { deleteLocalVault, autoLockMs, setAutoLockMs, biometricEnabled, setBiometricEnabled,
          vault } = useApp();
  const { c, statusBar, appearance, setAppearance } = useTheme();
  const { reduce } = useMotion();
  const gutter = useGutter();

  const [events, setEvents] = useState<any[]>([]);
  const [sheet, setSheet] = useState<null | "invoices" | "deleteVault" | "deleteAccount">(null);
  const close = () => setSheet(null);

  useEffect(() => { if (session) fetchMyBillingEvents().then(setEvents).catch(() => {}); }, [session]);
  const invoices = events.filter((e) => e.invoice_pdf_path);

  // Large title collapses into a small centred title once it scrolls away.
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => { y.value = e.contentOffset.y; });
  const smallTitle = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [36, 64], [0, 1], "clamp") }));

  // Switching appearance re-themes at once; the content eases back in rather than snapping.
  const fade = useSharedValue(1);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  function pickAppearance(v: typeof appearance) {
    setAppearance(v);
    fade.value = reduce ? 1 : 0.35;
    fade.value = withTiming(1, { duration: reduce ? motion.duration.fast : motion.duration.base });
  }

  // keys-v2: remove this phone's vault key, then sign out. Documents stay in the account.
  async function signOutOfThisPhone() {
    const ask = (p: Prompt) => new Promise<boolean>((resolve) => {
      Alert.alert(p.title, p.message, [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: p.confirmLabel, style: "destructive", onPress: () => resolve(true) },
      ], { cancelable: true, onDismiss: () => resolve(false) });
    });
    const r = await runSignOutFlow({
      getKitConfirmed: async () => (await getKitState()).kitConfirmed,
      lockVault, wipeLocalKeys, clearKitQueue, clearDocQueue: clearPendingDocRows, signOut,
    }, ask);
    if (r === "cancelled") return;
    if (!r.keysWiped) Alert.alert("Couldn't remove the key", "Something went wrong removing your vault key from this phone. Please try again.");
    // Settings is a modal: close it first so the entry screens are not drawn inside the sheet.
    try { if (router.canDismiss()) router.dismissAll(); } catch {}
    router.replace("/");
  }

  const insets = useSafeAreaInsets();
  const v2 = keysV2Enabled();
  const [kitSaved, setKitSaved] = useState<boolean | null>(null);
  // Reload on every focus: after saving the recovery page and coming back, the row must not still say "Not saved yet".
  useFocusEffect(React.useCallback(() => {
    if (!v2) return;
    let live = true;
    getKitState().then((k) => { if (live) setKitSaved(k.kitConfirmed); }).catch(() => { if (live) setKitSaved(null); });
    return () => { live = false; };
  }, [v2]));

  return (
    <Screen>
      <StatusBar style={statusBar} />
      <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={["top", "left", "right"]}>
        <View style={{ height: layout.header, justifyContent: "center", paddingLeft: Math.max(0, gutter - 10), backgroundColor: c.bg }}>
          <BackButton />
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }, smallTitle]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Txt style={{ fontSize: 17, lineHeight: 22, fontWeight: "600" }} accessibilityRole="header">Settings</Txt>
          </Animated.View>
          <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: c.hairline }, smallTitle]} />
        </View>

        <Animated.ScrollView
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 8, paddingBottom: insets.bottom + 48 }}
        >
          <Animated.View style={fadeStyle}>
            <Txt variant="title" accessibilityRole="header">Settings</Txt>

            <View style={{ marginTop: 24 }}>
              <PlanSection
                session={session}
                subscription={subscription}
                entitlements={entitlements}
                used={vault?.items?.length ?? 0}
                onChanged={refreshSubscription}
              />
            </View>

            <SecuritySection
              autoLockMs={autoLockMs}
              setAutoLockMs={setAutoLockMs}
              biometricEnabled={biometricEnabled}
              setBiometricEnabled={setBiometricEnabled}
              recovery={v2 ? { saved: kitSaved } : null}
            />

            {v2 ? (
              <>
                <Caption>People</Caption>
                <Group>
                  <ListRow icon="users" title="Trusted people" onPress={() => router.push("/people" as any)} accessibilityHint="Who can open what you share if something happens to you" />
                </Group>
              </>
            ) : null}

            <Caption>Appearance</Caption>
            <AppearancePicker value={appearance} onChange={pickAppearance} />

            <Caption>Account</Caption>
            {session ? (
              <>
                <Group>
                  {invoices.length ? <ListRow title="Invoices" value={String(invoices.length)} onPress={() => setSheet("invoices")} /> : null}
                  <ListRow title="Sign out of this phone" chevron={false} onPress={() => { if (v2) void signOutOfThisPhone(); else { void signOut(); try { if (router.canDismiss()) router.dismissAll(); } catch {} } }} />
                  <ListRow title="Delete this phone's vault" tone="danger" chevron={false} onPress={() => setSheet("deleteVault")} />
                  <ListRow title="Delete account" tone="danger" chevron={false} onPress={() => setSheet("deleteAccount")} />
                </Group>
                {session.user?.email ? <Txt variant="caption" style={{ marginTop: 8, marginLeft: 16 }}>{`Signed in as ${session.user.email}`}</Txt> : null}
                <DevicesSection />
              </>
            ) : (
              <Group>
                <ListRow title="Sign in" onPress={() => router.push("/(auth)/sign-in")} />
                <ListRow title="Delete this phone's vault" tone="danger" chevron={false} onPress={() => setSheet("deleteVault")} />
              </Group>
            )}
          </Animated.View>
        </Animated.ScrollView>
      </SafeAreaView>

      <InvoicesSheet visible={sheet === "invoices"} onClose={close} invoices={invoices} />
      <Sheet visible={sheet === "deleteVault"} onClose={close} title="Delete this phone's vault?">
        <DeleteVaultBody onClose={close} onConfirm={deleteLocalVault} />
      </Sheet>
      <Sheet visible={sheet === "deleteAccount"} onClose={close} title="Delete your account?">
        <DeleteAccountBody onClose={close} />
      </Sheet>
    </Screen>
  );
}

// ============================================================
// Plan and billing (store purchase)
// ============================================================
function PlanSection({ session, subscription, entitlements, used, onChanged }: { session: any; subscription: any; entitlements: any; used: number; onChanged: () => Promise<void> }) {
  const [price, setPrice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const isVault = entitlements.effective === "vault";
  const onTrial = subscription?.status === "trialing" && isVault;
  const days = daysLeftFor(subscription);
  const vault = planFor("vault");
  const canBuy = storePurchasesAvailable && !!session;

  // Store price + purchase results (verified on our server before anything unlocks).
  useEffect(() => {
    if (!storePurchasesAvailable || !session || (isVault && !onTrial)) return;
    let off: (() => void) | undefined; let alive = true;
    loadVaultPrice().then((p) => alive && setPrice(p)).catch(() => {});
    listenForPurchases(
      async (r) => {
        setBusy(false);
        if (r.ok) { setNote("Lyfos Vault is unlocked. Thank you."); setError(""); await onChanged(); }
        else setError(r.error || "We couldn't confirm that purchase. You have not been charged twice; try Restore purchases.");
      },
      (message, cancelled) => { setBusy(false); if (!cancelled) setError(message); },
    ).then((u) => { off = u; }).catch(() => {});
    return () => { alive = false; off?.(); };
  }, [isVault, onTrial, !!session]);

  async function buy() {
    if (!session?.user?.id) { setError("Sign in to unlock Lyfos Vault."); return; }
    setBusy(true); setError(""); setNote("");
    try { await buyVault(session.user.id); }   // result arrives through the listener above
    catch (e: any) { setBusy(false); setError(e?.message || "Purchase could not start."); }
  }
  async function restore() {
    setBusy(true); setError(""); setNote("");
    try {
      const r = await restorePurchases();
      if (r.restored > 0) { setNote("Purchase restored."); await onChanged(); }
      else if (r.failed > 0) setError("We found a purchase but couldn't confirm it yet. Try again in a minute.");
      else setNote("No earlier purchase found for this store account.");
    } catch (e: any) { setError(e?.message || "Restore failed."); }
    finally { setBusy(false); }
  }

  const provenance = subscription?.provider === "apple" ? "Bought on the App Store."
    : subscription?.provider === "google" ? "Bought on Google Play." : undefined;

  return (
    <PlanPanel
      variant={isVault && !onTrial ? "paid" : onTrial ? "trial" : "free"}
      provenance={provenance}
      daysLeft={days}
      used={used}
      limit={entitlements.vaultItemLimit}
      bullets={vault.bullets}
      canBuy={canBuy}
      price={price}
      busy={busy}
      onBuy={buy}
      onRestore={restore}
      note={note}
      error={error}
    />
  );
}

// ============================================================
// Security: Face ID and auto-lock
// ============================================================
const LOCK_OPTIONS: { label: string; value: number }[] = [
  { label: "1 min", value: 60_000 },
  { label: "5 min", value: 300_000 },
  { label: "15 min", value: 900_000 },
  { label: "1 hour", value: 3_600_000 }
];

function SecuritySection({ autoLockMs, setAutoLockMs, biometricEnabled, setBiometricEnabled, recovery }: {
  autoLockMs: number; setAutoLockMs: (ms: number) => Promise<void>;
  biometricEnabled: boolean; setBiometricEnabled: (b: boolean) => Promise<void>;
  /** keys-v2 only: `saved` is null until the kit state has loaded. */
  recovery: { saved: boolean | null } | null;
}) {
  const { c } = useTheme();
  const [bioAvail, setBioAvail] = useState(false);
  const [bioConfigured, setBioConfigured] = useState(false);
  const [lockOpen, setLockOpen] = useState(false);

  useEffect(() => {
    isBiometricAvailable().then(setBioAvail).catch(() => setBioAvail(false));
    biometricUnlockConfigured().then(setBioConfigured).catch(() => setBioConfigured(false));
  }, [biometricEnabled]);

  async function onToggleBio(v: boolean) {
    if (v) {
      Alert.prompt?.(
        "Turn on Face ID",
        "Confirm your vault passphrase to enable biometric unlock.",
        async (pp) => {
          if (!pp) return;
          try {
            await enableBiometricUnlock(pp);
            await setBiometricEnabled(true);
            setBioConfigured(true);
          } catch (e: any) {
            Alert.alert("Couldn't turn it on", e?.message ?? "Try again.");
          }
        },
        "secure-text"
      );
    } else {
      await disableBiometricUnlock();
      await setBiometricEnabled(false);
      setBioConfigured(false);
    }
  }

  const current = LOCK_OPTIONS.find((o) => o.value === autoLockMs);
  const currentLabel = current ? current.label : `${Math.max(1, Math.round(autoLockMs / 60_000))} min`;

  return (
    <>
      <Caption>Security</Caption>
      <Group>
        <SwitchRow
          icon="faceid"
          title="Face ID"
          subtitle={bioAvail ? undefined : "Not available on this device"}
          value={biometricEnabled && bioConfigured}
          disabled={!bioAvail}
          onValueChange={onToggleBio}
        />
        <ListRow icon="access" title="Lock after" value={currentLabel} onPress={() => setLockOpen((o) => !o)} expanded={lockOpen}>
          {lockOpen ? (
            <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
              <SegmentedControl label="Lock after" options={LOCK_OPTIONS} value={autoLockMs} onChange={(ms) => { setAutoLockMs(ms); }} />
              <Txt variant="caption" style={{ marginTop: 8 }}>Also locks the moment the app goes to the background.</Txt>
            </View>
          ) : null}
        </ListRow>
        {recovery ? (
          <ListRow
            icon="key"
            title="Recovery page"
            value={recovery.saved === null ? undefined : recovery.saved ? "Saved" : "Not saved yet"}
            onPress={() => router.push({ pathname: "/kit-gate", params: { from: "settings" } } as any)}
            accessibilityHint="Show the page that opens your vault on a new phone"
          />
        ) : null}
      </Group>
    </>
  );
}

// ============================================================
// Devices
// ============================================================
function DevicesSection() {
  const { c } = useTheme();
  const [devices, setDevices] = useState<any[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [currentToken, setCurrentToken] = useState<string | null>(null);

  async function refresh() {
    setDevices(await listDevices().catch(() => []));
    setCurrentToken(await getDeviceToken());
  }
  useEffect(() => { refresh(); }, []);

  async function commitRename(id: string) {
    const label = draft.trim();
    if (label) await renameDevice(id, label).catch(() => {});
    setEditingId(null); setDraft(""); await refresh();
  }
  function revoke(id: string) {
    Alert.alert("Sign out this device?", "It can sign back in with the account password and the vault phrase.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: async () => { await revokeDevice(id); await refresh(); } }
    ]);
  }

  const others = devices.filter((d) => d.device_token !== currentToken);
  return (
    <>
      <Caption>Devices</Caption>
      {others.length === 0 ? (
        <Txt variant="caption" style={{ marginLeft: 16 }}>No other devices signed in.</Txt>
      ) : (
        <Group>
          {others.map((d) => (
            <View key={d.id} style={{ minHeight: layout.rowSettings, paddingHorizontal: 16, paddingVertical: 6, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                {editingId === d.id ? (
                  <Input value={draft} onChangeText={setDraft} autoFocus onBlur={() => commitRename(d.id)} accessibilityLabel="Device name" />
                ) : (
                  <Pressable onPress={() => { setEditingId(d.id); setDraft(d.label ?? ""); }} accessibilityRole="button" accessibilityLabel={`Rename ${d.label || "device"}`} style={{ minHeight: 44, justifyContent: "center" }}>
                    <Txt variant="bodyMedium">{d.label || "Untitled device"}</Txt>
                    <Txt variant="caption">{`Last seen ${new Date(d.last_seen_at).toLocaleDateString()}`}</Txt>
                  </Pressable>
                )}
              </View>
              <View style={{ minHeight: 44, justifyContent: "center" }}>
                <LinkText onPress={() => revoke(d.id)} style={{ color: c.danger }}>Sign out</LinkText>
              </View>
            </View>
          ))}
        </Group>
      )}
    </>
  );
}

// ============================================================
// Sheets
// ============================================================
function InvoicesSheet({ visible, onClose, invoices }: { visible: boolean; onClose: () => void; invoices: any[] }) {
  const { c } = useTheme();
  const [error, setError] = useState("");
  async function openInvoice(path: string) {
    setError("");
    try { const url = await fetchInvoiceUrl(path); if (url) await Linking.openURL(url); }
    catch (e: any) { setError(e?.message || "That invoice didn't open. Try again."); }
  }
  return (
    <Sheet visible={visible} onClose={onClose} title="Invoices">
      <Group>
        {invoices.map((e) => (
          <ListRow
            key={e.id}
            title={e.invoice_number}
            subtitle={new Date(e.created_at).toLocaleDateString()}
            value={e.amount_paise != null ? formatCurrency(e.amount_paise / 100, e.currency || "INR") : "—"}
            onPress={() => openInvoice(e.invoice_pdf_path)}
            chevron={false}
            accessibilityHint="Opens the invoice"
          />
        ))}
      </Group>
      {error ? <Txt variant="caption" style={{ color: c.danger, marginTop: 12 }} accessibilityLiveRegion="polite">{error}</Txt> : null}
    </Sheet>
  );
}

function DangerNote({ children }: { children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ borderRadius: radii.control, padding: 16, marginBottom: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline }}>
      <Txt variant="body" style={{ color: c.danger }}>{children}</Txt>
    </View>
  );
}

function DeleteVaultBody({ onClose, onConfirm }: { onClose: () => void; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try { await onConfirm(); } finally { setBusy(false); onClose(); }
  }
  return (
    <View>
      <DangerNote>This removes the vault stored on this phone. Without an export, those records are gone for good. Your account and your other devices aren't touched.</DangerNote>
      <Button variant="raised" danger onPress={go} busy={busy} label="Delete this phone's vault" />
      <Button variant="text" onPress={onClose} label="Keep my vault" style={{ marginTop: 8 }} />
    </View>
  );
}

function DeleteAccountBody({ onClose }: { onClose: () => void }) {
  const { c } = useTheme();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function doIt() {
    if (text !== "delete my account") { setError("Type exactly: delete my account"); return; }
    setBusy(true); setError("");
    try {
      await deleteAccount();
      onClose();
      try { if (router.canDismiss()) router.dismissAll(); } catch {}
      router.replace("/(auth)/sign-in");
    } catch (e: any) { setError(e?.message ?? "We couldn't finish. Check your connection and try again."); setBusy(false); }
  }

  return (
    <View>
      <DangerNote>This permanently deletes your account, the encrypted vault on our servers, every device record, and the vault on this phone. It can't be undone.</DangerNote>
      <Field label='Type "delete my account" to confirm'>
        <Input value={text} onChangeText={(t) => { setText(t); setError(""); }} placeholder="delete my account" autoCapitalize="none" autoCorrect={false} />
      </Field>
      {error ? <Txt variant="caption" style={{ color: c.danger, marginBottom: 12 }} accessibilityLiveRegion="polite">{error}</Txt> : null}
      <Button variant="raised" danger onPress={doIt} busy={busy} label="Delete account" />
      <Button variant="text" onPress={onClose} label="Keep my account" style={{ marginTop: 8 }} />
    </View>
  );
}
