// Central app state. Wraps the whole app inside <AppProvider>.
//
// Holds:
//   - storedRecord: the encrypted vault from SecureStore (if any)
//   - vaultKey:    raw 32-byte key while unlocked
//   - vault:       decrypted vault state
//   (session + entitlements live in SessionContext)
//
// Provides actions that the screens compose:
//   - createVault, unlockWithPassphrase, unlockWithRecovery, lock
//   - save (re-encrypts, persists locally, fires server push)

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState, AppStateStatus } from "react-native";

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
  loadBiometricEnabled, saveBiometricEnabled
} from "./lib/storage";
import {
  pushEncryptedRecord, fetchEncryptedRecord, reconcileLocalAndServer
} from "./lib/vaultSync";
import { ensureDeviceToken } from "./lib/deviceStore";
import { useSession } from "./SessionContext";
import { createEmptyVault } from "./lib/balanceSheet";
import { unlockWithBiometric, biometricUnlockConfigured } from "./lib/biometric";

interface AppContextValue {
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

  // Actions
  createVault: (input: { passphrase: string; recoveryPhrase: string; initialVault?: any }) => Promise<void>;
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
  const { session } = useSession();
  const [storedRecord, setStoredRecord] = useState<VaultRecord | null>(null);
  const [localLoaded, setLocalLoaded] = useState(false);
  const [vault, setVault] = useState<any | null>(null);
  const vaultKeyRef = useRef<Uint8Array | null>(null);
  const [autoLockMs, setAutoLockMsState] = useState(300_000);
  const [biometricEnabled, setBiometricEnabledState] = useState(false);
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

  // When session arrives: reconcile vault
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    (async () => {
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

  const unlockWithPassphrase = useCallback(async (passphrase: string) => {
    if (!storedRecord) throw new Error("No vault to unlock on this device.");
    const t0 = Date.now();
    const result = await decryptWithPassphrase(storedRecord, passphrase);
    if (__DEV__) console.log(`[lyfos:unlock] key derived + vault decrypted in ${Date.now() - t0} ms`);
    vaultKeyRef.current = result.vaultKey;
    const updated = await reencryptVaultPayload(storedRecord, result.vaultKey, result.vault);
    await persistDecrypted(updated, result.vault);
    lastActivityRef.current = Date.now();
  }, [storedRecord, persistDecrypted]);

  const unlockWithRecovery = useCallback(async (phrase: string) => {
    if (!storedRecord) throw new Error("No vault to unlock on this device.");
    const result = await decryptWithRecoveryPhrase(storedRecord, phrase);
    vaultKeyRef.current = result.vaultKey;
    const updated = await reencryptVaultPayload(storedRecord, result.vaultKey, result.vault);
    await persistDecrypted(updated, result.vault);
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
    setVault(null);
  }, []);

  const save = useCallback(async (mutator: (vault: any) => any, _eventLabel?: string) => { // label kept for callers; the audit log is gone
    if (!vault || !vaultKeyRef.current || !storedRecord) throw new Error("Vault is locked.");
    const next = mutator(vault);
    const updated = await reencryptVaultPayload(storedRecord, vaultKeyRef.current, next);
    await persistDecrypted(updated, next);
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

  const deleteLocalVault = useCallback(async () => {
    await clearVaultRecord();
    setStoredRecord(null);
    setVault(null);
    vaultKeyRef.current = null;
  }, []);

  const getRawVaultKey = useCallback(() => vaultKeyRef.current, []);

  const value = useMemo<AppContextValue>(() => ({
    getRawVaultKey,
    storedRecord, localLoaded, vault, unlocked: Boolean(vault),
    autoLockMs, setAutoLockMs,
    biometricEnabled, setBiometricEnabled,
    createVault, unlockWithPassphrase, unlockWithRecovery, unlockWithBiometricIfReady,
    lock, save, deleteLocalVault
  }), [
    storedRecord, localLoaded, vault,
    autoLockMs, setAutoLockMs,
    biometricEnabled, setBiometricEnabled,
    createVault, unlockWithPassphrase, unlockWithRecovery, unlockWithBiometricIfReady,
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
