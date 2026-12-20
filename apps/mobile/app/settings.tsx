// Settings: one statement (the plan), then flat hairline lists. Plan,
// Security, Appearance, Balance-sheet goal, Account, Devices, and a Danger
// section whose actions each open a confirmation sheet.

import React, { useEffect, useState } from "react";
import { View, Alert, Pressable, StyleSheet } from "react-native";
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, interpolate, withTiming } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";
import * as Linking from "expo-linking";

import { Screen, Txt, Field, Input, PrimaryButton, LinkText, DangerButton } from "../src/ui";
import { useApp } from "../src/AppContext";
import { useSession } from "../src/SessionContext";
import { useMotion, useTheme } from "../src/ThemeContext";
import { TopScrim } from "../src/components/TopScrim";
import { BackButton, Caption, FlatGroup, FlatRow, SegmentedControl, SwitchRow, useGutter } from "../src/components/settings/kit";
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
import { motion, layout } from "../src/theme";

const SECTION_GAP = layout.sectionGap;

export default function SettingsScreen() {
  const { session, subscription, entitlements, refreshSubscription, signOut } = useSession();
  const { deleteLocalVault, autoLockMs, setAutoLockMs, biometricEnabled, setBiometricEnabled,
          vault, save } = useApp();
  const { statusBar, appearance, setAppearance } = useTheme();
  const { reduce } = useMotion();
  const gutter = useGutter();

  const [events, setEvents] = useState<any[]>([]);
  const [sheet, setSheet] = useState<null | "goal" | "invoices" | "deleteVault" | "deleteAccount">(null);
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
    router.replace("/");
  }

  const goal = vault?.balanceSheet?.goal ?? null;
  const goalValue = goal ? `${formatCurrency(goal.targetNet)}${goal.targetDate ? ` by ${goal.targetDate}` : ""}` : "Not set";

  return (
    <Screen>
      <StatusBar style={statusBar} />
      <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
        <View style={{ height: 48, justifyContent: "center", paddingHorizontal: 8 }}>
          <BackButton />
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }, smallTitle]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Txt variant="title3" style={{ fontSize: 17 }}>Settings</Txt>
          </Animated.View>
        </View>

        <Animated.ScrollView
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 8, paddingBottom: 120 }}
        >
          <Animated.View style={fadeStyle}>
            <Txt variant="largeTitle" accessibilityRole="header">Settings</Txt>

            <View style={{ marginTop: 32 }}>
              <PlanSection
                session={session}
                subscription={subscription}
                entitlements={entitlements}
                used={vault?.items?.length ?? 0}
                onChanged={refreshSubscription}
              />
            </View>

            <View style={{ marginTop: SECTION_GAP }}>
              <SecuritySection
                autoLockMs={autoLockMs}
                setAutoLockMs={setAutoLockMs}
                biometricEnabled={biometricEnabled}
                setBiometricEnabled={setBiometricEnabled}
              />
            </View>

            <View style={{ marginTop: SECTION_GAP }}>
              <Caption>Appearance</Caption>
              <AppearancePicker value={appearance} onChange={pickAppearance} />
            </View>

            <View style={{ marginTop: SECTION_GAP }}>
              <Caption>Balance sheet</Caption>
              <FlatGroup>
                <FlatRow title="Net worth goal" value={goalValue} onPress={() => setSheet("goal")} />
              </FlatGroup>
            </View>

            {session ? (
              <>
                <View style={{ marginTop: SECTION_GAP }}>
                  <Caption>Account</Caption>
                  <FlatGroup>
                    <FlatRow title="Account" value={session.user?.email || "Signed in"} />
                    <FlatRow title="Invoices" value={invoices.length ? String(invoices.length) : "None yet"} onPress={invoices.length ? () => setSheet("invoices") : undefined} />
                    <FlatRow title="Sign out" onPress={() => { signOut(); }} chevron={false} />
                    {keysV2Enabled() ? <FlatRow title="Sign out of this phone" onPress={() => { void signOutOfThisPhone(); }} chevron={false} /> : null}
                  </FlatGroup>
                </View>
                <View style={{ marginTop: SECTION_GAP }}>
                  <DevicesSection />
                </View>
              </>
            ) : (
              <View style={{ marginTop: SECTION_GAP }}>
                <Caption>Account</Caption>
                <FlatGroup>
                  <FlatRow title="Sign in" onPress={() => router.push("/(auth)/sign-in")} />
                </FlatGroup>
              </View>
            )}

            <View style={{ marginTop: 64 }}>
              <Caption>Danger</Caption>
              <FlatGroup>
                <FlatRow title="Delete this phone's vault" tone="danger" onPress={() => setSheet("deleteVault")} />
                {session ? <FlatRow title="Delete account" tone="danger" onPress={() => setSheet("deleteAccount")} /> : null}
              </FlatGroup>
            </View>
          </Animated.View>
        </Animated.ScrollView>
      </SafeAreaView>
      <TopScrim />

      <GoalSheet visible={sheet === "goal"} onClose={close} vault={vault} onSave={save} />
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

function SecuritySection({ autoLockMs, setAutoLockMs, biometricEnabled, setBiometricEnabled }: {
  autoLockMs: number; setAutoLockMs: (ms: number) => Promise<void>;
  biometricEnabled: boolean; setBiometricEnabled: (b: boolean) => Promise<void>;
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
        "Enable Face ID / Touch ID",
        "Confirm your vault passphrase to enable biometric unlock.",
        async (pp) => {
          if (!pp) return;
          try {
            await enableBiometricUnlock(pp);
            await setBiometricEnabled(true);
            setBioConfigured(true);
          } catch (e: any) {
            Alert.alert("Couldn't enable", e?.message ?? "Try again.");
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
    <View>
      <Caption>Security</Caption>
      <FlatGroup>
        <SwitchRow
          title="Face ID"
          subtitle={bioAvail ? undefined : "Not available on this device"}
          value={biometricEnabled && bioConfigured}
          disabled={!bioAvail}
          onValueChange={onToggleBio}
        />
        <FlatRow title="Lock after" value={currentLabel} onPress={() => setLockOpen((o) => !o)} expanded={lockOpen}>
          {lockOpen ? (
            <View style={{ paddingBottom: 16 }}>
              <SegmentedControl label="Lock after" options={LOCK_OPTIONS} value={autoLockMs} onChange={(ms) => { setAutoLockMs(ms); }} />
              <Txt variant="footnote" style={{ marginTop: 10, color: c.text3 }}>Also locks the moment the app goes to the background.</Txt>
            </View>
          ) : null}
        </FlatRow>
      </FlatGroup>
    </View>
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
    <View>
      <Caption>Devices</Caption>
      <FlatGroup>
        <FlatRow title="This device" value="Last seen today" />
        {others.map((d) => (
          <View key={d.id} style={{ minHeight: layout.rowSettings, paddingVertical: 6, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              {editingId === d.id ? (
                <Input value={draft} onChangeText={setDraft} autoFocus onBlur={() => commitRename(d.id)} accessibilityLabel="Device name" />
              ) : (
                <Pressable onPress={() => { setEditingId(d.id); setDraft(d.label ?? ""); }} accessibilityRole="button" accessibilityLabel={`Rename ${d.label || "device"}`} style={{ minHeight: 44, justifyContent: "center" }}>
                  <Txt variant="callout" style={{ fontSize: 17, lineHeight: 22 }}>{d.label || "Untitled device"}</Txt>
                  <Txt variant="footnote" style={{ color: c.text3 }}>Last seen {new Date(d.last_seen_at).toLocaleDateString()}</Txt>
                </Pressable>
              )}
            </View>
            <View style={{ minHeight: 44, justifyContent: "center" }}>
              <LinkText onPress={() => revoke(d.id)} style={{ color: c.redInk }}>Sign out</LinkText>
            </View>
          </View>
        ))}
      </FlatGroup>
      {others.length === 0 ? <Txt variant="footnote" style={{ marginTop: 8, color: c.text3 }}>No other devices signed in.</Txt> : null}
    </View>
  );
}

// ============================================================
// Sheets
// ============================================================
function GoalSheet({ visible, onClose, vault, onSave }: { visible: boolean; onClose: () => void; vault: any; onSave: (m: (v: any) => any, label?: string) => Promise<void> }) {
  const { c } = useTheme();
  const goal = vault?.balanceSheet?.goal ?? null;
  const [label, setLabel] = useState("");
  const [target, setTarget] = useState("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setLabel(goal?.label ?? "");
    setTarget(goal?.targetNet ? String(goal.targetNet) : "");
    setDate(goal?.targetDate ?? "");
    setTried(false);
  }, [visible]);

  const n = Number(target);
  const dateOk = !date || /^\d{4}-\d{2}-\d{2}$/.test(date);
  const targetError = tried && !(n > 0) ? "Enter a target above zero." : "";
  const dateError = tried && !dateOk ? "Use the format YYYY-MM-DD." : "";

  async function commit() {
    setTried(true);
    if (!(n > 0) || !dateOk) return;
    setBusy(true);
    try {
      await onSave((v) => ({
        ...v,
        balanceSheet: { ...(v.balanceSheet ?? { accounts: [], snapshots: [] }), goal: {
          id: goal?.id ?? ((globalThis as any).crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)),
          label: label.trim() || null,
          targetNet: n,
          targetDate: date || null,
          createdAt: goal?.createdAt ?? new Date().toISOString()
        } }
      }), "Goal updated");
      onClose();
    } finally { setBusy(false); }
  }
  async function clear() {
    await onSave((v) => ({ ...v, balanceSheet: { ...v.balanceSheet, goal: null } }), "Goal removed");
    onClose();
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="Net worth goal">
      <Txt variant="footnote" style={{ color: c.text2, marginBottom: 16 }}>One goal at a time. It's tracked on Home.</Txt>
      <Field label="Label (optional)"><Input value={label} onChangeText={setLabel} placeholder="House down payment" /></Field>
      <Field label="Target net worth">
        <Input value={target} onChangeText={(t) => setTarget(t.replace(/[^0-9]/g, ""))} keyboardType="number-pad" placeholder="10000000" />
        {targetError ? <Txt variant="footnote" style={{ color: c.redInk, marginTop: 6 }} accessibilityLiveRegion="polite">{targetError}</Txt> : null}
      </Field>
      <Field label="By (YYYY-MM-DD)">
        <Input value={date} onChangeText={setDate} placeholder="2027-12-31" autoCapitalize="none" autoCorrect={false} />
        {dateError ? <Txt variant="footnote" style={{ color: c.redInk, marginTop: 6 }} accessibilityLiveRegion="polite">{dateError}</Txt> : null}
      </Field>
      <PrimaryButton onPress={commit} busy={busy} disabled={!target} label="Save goal" style={{ marginTop: 8 }} />
      {goal ? (
        <View style={{ alignItems: "center", marginTop: 8, minHeight: 44, justifyContent: "center" }}>
          <LinkText onPress={clear} style={{ color: c.redInk }}>Remove goal</LinkText>
        </View>
      ) : null}
    </Sheet>
  );
}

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
      <FlatGroup>
        {invoices.map((e) => (
          <FlatRow
            key={e.id}
            title={e.invoice_number}
            subtitle={new Date(e.created_at).toLocaleDateString()}
            value={e.amount_paise != null ? formatCurrency(e.amount_paise / 100, e.currency || "INR") : "—"}
            onPress={() => openInvoice(e.invoice_pdf_path)}
            chevron={false}
            accessibilityHint="Opens the invoice"
          />
        ))}
      </FlatGroup>
      {error ? <Txt variant="footnote" style={{ color: c.redInk, marginTop: 12 }} accessibilityLiveRegion="polite">{error}</Txt> : null}
    </Sheet>
  );
}

function DangerNote({ children }: { children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ backgroundColor: c.redSoft, borderRadius: 14, padding: 16, marginBottom: 20 }}>
      <Txt variant="body" style={{ color: c.text }}>{children}</Txt>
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
      <DangerButton onPress={go} busy={busy} label="Delete this phone's vault" />
      <View style={{ alignItems: "center", marginTop: 8, minHeight: 44, justifyContent: "center" }}><LinkText onPress={onClose}>Keep my vault</LinkText></View>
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
      router.replace("/(auth)/sign-in");
    } catch (e: any) { setError(e?.message ?? "We couldn't finish. Check your connection and try again."); setBusy(false); }
  }

  return (
    <View>
      <DangerNote>This permanently deletes your account, the encrypted vault on our servers, every device record, the audit log, and the vault on this phone. It can't be undone.</DangerNote>
      <Field label='Type "delete my account" to confirm'>
        <Input value={text} onChangeText={(t) => { setText(t); setError(""); }} placeholder="delete my account" autoCapitalize="none" autoCorrect={false} />
      </Field>
      {error ? <Txt variant="footnote" style={{ color: c.redInk, marginBottom: 12 }} accessibilityLiveRegion="polite">{error}</Txt> : null}
      <DangerButton onPress={doIt} busy={busy} label="Delete account" />
      <View style={{ alignItems: "center", marginTop: 8, minHeight: 44, justifyContent: "center" }}><LinkText onPress={onClose}>Keep my account</LinkText></View>
    </View>
  );
}
