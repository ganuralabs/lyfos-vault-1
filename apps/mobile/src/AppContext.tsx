// Central app state. Wraps the whole app inside <AppProvider>.
//
// Holds:
//   - storedRecord: the encrypted vault from SecureStore (if any)
//   - vaultKey:    raw 32-byte key while unlocked
//   - vault:       decrypted vault state
//   - session:     Supabase session (or null)
//   - subscription + entitlements
//
// Provides actions that the screens compose:
//   - createVault, unlockWithPassphrase, unlockWithRecovery, lock
//   - save (re-encrypts, persists locally, fires server push)
//   - signIn / signOut via auth.ts wrappers

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState, AppStateStatus } from "react-native";
import { Session } from "@supabase/supabase-js";

import {
  createVaultRecord,
  decryptWithPassphrase,
  decryptWithRecoveryPhrase,
  reencryptVaultPayload,
  VaultRecord
} from "./lib/vaultRecord";
import {
  loadVaultRecord, saveVaultRecord, clearVaultRecord,
  loadAutoLockMs, saveAutoLockMs,
  loadPendingAuditEvents, savePendingAuditEvents, drainPendingAuditEvents,
  loadBiometricEnabled, saveBiometricEnabled
} from "./lib/storage";
import {
  pushEncryptedRecord, fetchEncryptedRecord, reconcileLocalAndServer
} from "./lib/vaultSync";
import { ensureDeviceToken } from "./lib/deviceStore";
import { registerOrTouchDevice } from "./lib/devices";
import { getSession, onAuthStateChange, signOut as authSignOut, appendServerAuditEvent, isSupabaseConfigured } from "./lib/auth";
import { fetchMySubscription } from "./lib/billing";
import { entitlementsFor } from "./lib/plans";
import { useEntitlementRefresh } from "./lib/entitlementRefresh";
import { createEmptyVault, appendAuditEvent } from "./lib/balanceSheet";
import { unlockWithBiometric, biometricUnlockConfigured } from "./lib/biometric";

interface AppContextValue {
  // Auth
  session: Session | null;
  sessionLoaded: boolean;
  signOut: () => Promise<void>;
  // Vault key accessor (for the release-plan finalize flow)
  getRawVaultKey: () => Uint8Array | null;

  // Vault state
  storedRecord: VaultRecord | null;
  localLoaded: boolean;   // true once the on-device record has been read
  vault: any | null;
  unlocked: boolean;

  // Settings
  autoLockMs: number;
  setAutoLockMs: (ms: number) => Promise<void>;
  biometricEnabled: boolean;
  setBiometricEnabled: (b: boolean) => Promise<void>;

  // Subscription
  subscription: any | null;
  entitlements: ReturnType<typeof entitlementsFor>;
  refreshSubscription: () => Promise<void>;

  // Actions
  createVault: (input: { passphrase: string; recoveryPhrase: string; initialVault?: any }) => Promise<void>;
  enterDemoVault: () => void;
  unlockWithPassphrase: (passphrase: string) => Promise<void>;
  unlockWithRecovery: (phrase: string) => Promise<void>;
  unlockWithBiometricIfReady: () => Promise<boolean>;
  lock: (reason?: string) => void;
  save: (mutator: (vault: any) => any, eventLabel?: string) => Promise<void>;
  deleteLocalVault: () => Promise<void>;
}

const Ctx = createContext<AppContextValue | null>(null);

export function useApp() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}

// The Keychain can refuse reads for a moment right after install or device
// unlock. A failed read must never look like "no vault" (that would route an
// existing user into onboarding), so retry before giving up.
async function loadVaultRecordWithRetry(): Promise<any | null> {
  for (let attempt = 0; ; attempt++) {
    try { return await loadVaultRecord(); }
    catch (e: any) {
      if (attempt >= 5) { console.warn("[lyfos:boot] vault record unreadable:", e?.message ?? e); throw e; }
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(!isSupabaseConfigured());
  const [storedRecord, setStoredRecord] = useState<VaultRecord | null>(null);
  const [localLoaded, setLocalLoaded] = useState(false);
  const [vault, setVault] = useState<any | null>(null);
  const vaultKeyRef = useRef<Uint8Array | null>(null);
  const isDemoRef = useRef(false);
  const [autoLockMs, setAutoLockMsState] = useState(300_000);
  const [biometricEnabled, setBiometricEnabledState] = useState(false);
  const [subscription, setSubscription] = useState<any | null>(null);
  const lastActivityRef = useRef(Date.now());

  // Boot: load local state
  useEffect(() => {
    (async () => {
      try {
        await ensureDeviceToken().catch(() => {});
        const [rec, lockMs, bioOn] = await Promise.all([
          loadVaultRecordWithRetry(),
          loadAutoLockMs(),
          loadBiometricEnabled()
        ]);
        setStoredRecord(rec);
        setAutoLockMsState(typeof lockMs === "number" ? lockMs : 300_000);
        setBiometricEnabledState(Boolean(bioOn));
        setLocalLoaded(true);
      } catch {
        // Keychain stayed unreadable: hold on the splash rather than route a
        // possibly-existing vault owner into onboarding.
      }
    })();
  }, []);

  // Boot: hydrate Supabase session + subscribe
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let mounted = true;
    getSession()
      .then((s) => { if (mounted) { setSession(s); setSessionLoaded(true); } })
      .catch(() => { if (mounted) setSessionLoaded(true); });
    const unsub = onAuthStateChange((next) => {
      if (!mounted) return;
      setSession(next);
      setSessionLoaded(true);
    });
    return () => { mounted = false; unsub(); };
  }, []);

  // When session arrives: register device, fetch sub, reconcile vault
  useEffect(() => {
    if (!session) { setSubscription(null); return; }
    let cancelled = false;
    (async () => {
      try {
        const token = await ensureDeviceToken();
        await registerOrTouchDevice({ deviceToken: token });
      } catch {}
      try {
        const sub = await fetchMySubscription();
        if (!cancelled) setSubscription(sub);
      } catch {}
      try {
        const { record: serverRecord } = await fetchEncryptedRecord();
        if (cancelled) return;
        const decision = reconcileLocalAndServer({ localRecord: storedRecord as any, serverRecord });
        if (decision.needsReplaceLocal && decision.record) {
          await saveVaultRecord(decision.record);
          setStoredRecord(decision.record);
        } else if (decision.needsPush && decision.record) {
          pushEncryptedRecord(decision.record).catch(() => {});
        }
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [session?.user?.id]);

  // Auto-lock on activity timer + background
  useEffect(() => {
    const interval = setInterval(() => {
      if (!vaultKeyRef.current) return;
      if (Date.now() - lastActivityRef.current > autoLockMs) lock("inactivity");
    }, 30_000);

    const sub = AppState.addEventListener("change", (s: AppStateStatus) => {
      if (s === "active") {
        lastActivityRef.current = Date.now();
      } else if (vaultKeyRef.current) {
        // any non-active state (background / inactive) → lock
        lock("background");
      }
    });

    return () => { clearInterval(interval); sub.remove(); };
  }, [autoLockMs]);

  // ============================================================
  // Actions
  // ============================================================

  const persistDecrypted = useCallback(async (record: VaultRecord, decryptedVault: any) => {
    await saveVaultRecord(record);
    setStoredRecord(record);
    setVault(decryptedVault);
    if (session) pushEncryptedRecord(record).catch(() => {});
  }, [session]);

  const createVault = useCallback(async (input: { passphrase: string; recoveryPhrase: string; initialVault?: any }) => {
    const log = (m: string) => { try { console.log("[lyfos:createVault]", m); } catch {} };
    const v = input.initialVault ?? createEmptyVault();
    log("createVaultRecord start (argon2id ×2)…");
    const t0 = Date.now();
    const { record, vaultKey } = await createVaultRecord({
      vault: v, passphrase: input.passphrase, recoveryPhrase: input.recoveryPhrase
    });
    log(`createVaultRecord done in ${Date.now() - t0}ms; persisting…`);
    vaultKeyRef.current = vaultKey;
    await persistDecrypted(record, v);
    log("persisted ok");
    lastActivityRef.current = Date.now();
  }, [persistDecrypted]);

  // OUT-OF-BAND: enter a fully in-memory demo vault with NO key derivation and
  // NO persistence. Lets you explore/use the app instantly, bypassing the heavy
  // Argon2id step entirely. Changes live only until the app is closed/locked.
  const enterDemoVault = useCallback(() => {
    const now = new Date().toISOString();
    const mkId = () => (globalThis as any).crypto?.randomUUID?.() ?? `demo_${Math.random().toString(36).slice(2)}`;
    const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
    const item = (type: string, title: string, username: string, secret: string, notes: string, age = 3, emergencyEligible = true) =>
      ({ id: mkId(), type, title, username, secret, notes, emergencyEligible, createdAt: daysAgo(age + 20), updatedAt: daysAgo(age), attachments: [] });
    const months = Array.from({ length: 8 }).map((_, i) => {
      const d = new Date(); d.setMonth(d.getMonth() - (7 - i));
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    });
    const accounts = [
      { id: "a1", name: "HDFC savings", category: "cash", kind: "asset" },
      { id: "a2", name: "Zerodha portfolio", category: "investments", kind: "asset" },
      { id: "a3", name: "Flat, Indiranagar", category: "real_estate", kind: "asset" },
      { id: "a4", name: "Gold", category: "gold", kind: "asset" },
      { id: "l1", name: "Home loan · SBI", category: "home_loan", kind: "liability" }
    ];
    const snapshots = months.map((m, i) => ({
      month: m, createdAt: now,
      values: { a1: 640000 + i * 38000, a2: 2150000 + i * 61000 + (i % 3) * 22000, a3: 9800000, a4: 420000 + i * 6000, l1: 4200000 - i * 41000 }
    }));
    const demo = {
      ...createEmptyVault(),
      balanceSheet: { accounts, snapshots },
      releaseSettings: { mainNominee: "Priya Sharma", nomineeEmail: "priya@example.com", keyHolders: ["Anil Sharma", "Meera Iyer", "Dev Kapoor"] },
      items: [
        item("bank_account", "HDFC salary account", "A/C 50100123456789 · IFSC HDFC0001234", "NetBanking ID rahul.s · PIN 4471", "Primary salary account. Branch: Indiranagar, 100 Ft Road.", 2),
        item("card", "ICICI Amazon Pay card", "Visa •••• 4821", "PIN 0912", "Auto-pays electricity and phone bills.", 12),
        item("password", "Apple ID", "rahul@example.com", "correct-horse-battery", "Family Sharing organiser. Photos are in iCloud.", 6),
        item("email_account", "Primary Gmail", "rahul.sharma@gmail.com", "mango-tree-1987!", "Recovery phone is Priya's number.", 30),
        item("identity_document", "Passport", "M1234567", "", "Expires March 2031. Original in the blue folder, bedroom cupboard.", 4),
        item("insurance_policy", "Term insurance · LIC", "Policy 0042-118-907", "Agent: Suresh, 98450 12345", "Cover ₹1 Cr. Nominee: Priya. Claim form inside the policy folder.", 140),
        item("emergency_instruction", "First 72 hours", "For Priya, first", "", "1. Call Anil (brother) — he knows the CA.\n2. Don't sell the flat in the first year.\n3. Inform HDFC branch with the death certificate.", 9)
      ]
    };
    isDemoRef.current = true;
    vaultKeyRef.current = new Uint8Array(32); // dummy; never used to persist
    setVault(demo);
    lastActivityRef.current = Date.now();
  }, []);

  const unlockWithPassphrase = useCallback(async (passphrase: string) => {
    if (!storedRecord) throw new Error("No vault to unlock on this device.");
    const t0 = Date.now();
    const result = await decryptWithPassphrase(storedRecord, passphrase);
    if (__DEV__) console.log(`[lyfos:unlock] key derived + vault decrypted in ${Date.now() - t0} ms`);
    vaultKeyRef.current = result.vaultKey;
    // Append unlock audit + drain pending events from background-locked sessions
    const pending = await drainPendingAuditEvents();
    let auditedVault = appendAuditEvent(result.vault, "Vault unlocked with phrase");
    for (const evt of pending.reverse()) auditedVault = appendAuditEvent(auditedVault, evt);
    const updated = await reencryptVaultPayload(storedRecord, result.vaultKey, auditedVault);
    await persistDecrypted(updated, auditedVault);
    lastActivityRef.current = Date.now();
  }, [storedRecord, persistDecrypted]);

  const unlockWithRecovery = useCallback(async (phrase: string) => {
    if (!storedRecord) throw new Error("No vault to unlock on this device.");
    const result = await decryptWithRecoveryPhrase(storedRecord, phrase);
    vaultKeyRef.current = result.vaultKey;
    const pending = await drainPendingAuditEvents();
    let auditedVault = appendAuditEvent(result.vault, "Vault unlocked with recovery key");
    for (const evt of pending.reverse()) auditedVault = appendAuditEvent(auditedVault, evt);
    const updated = await reencryptVaultPayload(storedRecord, result.vaultKey, auditedVault);
    await persistDecrypted(updated, auditedVault);
    lastActivityRef.current = Date.now();
  }, [storedRecord, persistDecrypted]);

  const unlockWithBiometricIfReady = useCallback(async () => {
    if (!biometricEnabled) return false;
    if (!(await biometricUnlockConfigured())) return false;
    const passphrase = await unlockWithBiometric();
    if (!passphrase) return false;
    try {
      await unlockWithPassphrase(passphrase);
      return true;
    } catch {
      return false;
    }
  }, [biometricEnabled, unlockWithPassphrase]);

  const lock = useCallback((reason?: string) => {
    if (vaultKeyRef.current) {
      // Best-effort zero the key buffer
      for (let i = 0; i < vaultKeyRef.current.length; i++) vaultKeyRef.current[i] = 0;
      vaultKeyRef.current = null;
    }
    isDemoRef.current = false;
    setVault(null);
    if (reason && reason !== "manual") {
      // Buffer the audit event for next unlock to record
      loadPendingAuditEvents().then((arr) => savePendingAuditEvents([...arr, `Vault auto-locked (${reason})`]));
    }
  }, []);

  const save = useCallback(async (mutator: (vault: any) => any, eventLabel?: string) => {
    // Demo mode: update in memory only, no encryption / persistence.
    if (isDemoRef.current) {
      setVault((cur: any) => { const next = mutator(cur); return eventLabel ? appendAuditEvent(next, eventLabel) : next; });
      lastActivityRef.current = Date.now();
      return;
    }
    if (!vault || !vaultKeyRef.current || !storedRecord) throw new Error("Vault is locked.");
    const next = mutator(vault);
    const audited = eventLabel ? appendAuditEvent(next, eventLabel) : next;
    const updated = await reencryptVaultPayload(storedRecord, vaultKeyRef.current, audited);
    await persistDecrypted(updated, audited);
    lastActivityRef.current = Date.now();
  }, [vault, storedRecord, persistDecrypted]);

  const setAutoLockMs = useCallback(async (ms: number) => {
    await saveAutoLockMs(ms);
    setAutoLockMsState(ms);
  }, []);

  const setBiometricEnabled = useCallback(async (b: boolean) => {
    await saveBiometricEnabled(b);
    setBiometricEnabledState(b);
  }, []);

  const refreshSubscription = useCallback(async () => {
    const fresh = await fetchMySubscription().catch(() => null);
    setSubscription(fresh);
  }, []);

  // A purchase or refund on another channel (web, other device, store webhook) shows up here.
  useEntitlementRefresh(session?.user?.id, refreshSubscription);

  const signOut = useCallback(async () => {
    await appendServerAuditEvent("sign_out", {}).catch(() => {});
    await authSignOut();
    setSession(null);
    setSubscription(null);
  }, []);

  const deleteLocalVault = useCallback(async () => {
    await clearVaultRecord();
    setStoredRecord(null);
    setVault(null);
    vaultKeyRef.current = null;
  }, []);

  const entitlements = useMemo(() => entitlementsFor(subscription), [subscription]);

  const getRawVaultKey = useCallback(() => vaultKeyRef.current, []);

  const value = useMemo<AppContextValue>(() => ({
    session, sessionLoaded, signOut, getRawVaultKey,
    storedRecord, localLoaded, vault, unlocked: Boolean(vault),
    autoLockMs, setAutoLockMs,
    biometricEnabled, setBiometricEnabled,
    subscription, entitlements, refreshSubscription,
    createVault, enterDemoVault, unlockWithPassphrase, unlockWithRecovery, unlockWithBiometricIfReady,
    lock, save, deleteLocalVault
  }), [
    session, sessionLoaded, signOut,
    storedRecord, localLoaded, vault,
    autoLockMs, setAutoLockMs,
    biometricEnabled, setBiometricEnabled,
    subscription, entitlements, refreshSubscription,
    createVault, enterDemoVault, unlockWithPassphrase, unlockWithRecovery, unlockWithBiometricIfReady,
    lock, save, deleteLocalVault
  ]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// Pulse activity on user interaction (called from a touchable wrapper in the layout)
export function pulseActivity() {
  // Imperative side-channel: the AppProvider holds the ref. We expose a
  // hookable that updates lastActivityRef via context, but for now any
  // navigation event implicitly counts as activity since AppState change
  // also pulses. Leaving this stub for completeness.
}
