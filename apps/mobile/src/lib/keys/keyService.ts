// Key service (KEY-DESIGN-v2 sections 1-3): orchestrates sign-up key creation, the
// Recovery Kit state, and unlock/restore. Pure TS with injectable deps so it runs under
// node:test. Never logs key material or the phrase; the phrase is returned once, never stored.
// Vault-key cache trade-off: one Face ID unlock is reused for 60 s (memory only, copies out, zeroed on
// background/inactive, lock, wipe, rotate, restore, expiry) so a save/open pair prompts once, not twice.
// The cost: for up to 60 s a memory-reading attacker on an unlocked, running app could see the key.
import { createKeyCache } from "./keyCache";
import { fromBase64, toBase64, concat, wipe } from "./bytes";
import { generateVaultKey, generateIdentityKeyPair, identityFromSeed } from "./vaultKeys";
import { generateRecoveryPhrase, sealRecoveryKit, openRecoveryKit, type KitSecrets } from "./recoveryKit";
import type { BackupSource } from "./androidBackup";

export type E2eeBackup = "confirmed" | "unconfirmed" | "unsupported";
export type Os = "ios" | "android";

export const KEY_PREFIX = "lyfos-keys-v2-";
const SK = {
  kitConfirmed: `${KEY_PREFIX}kitConfirmed`,
  kitConfirmedAt: `${KEY_PREFIX}kitConfirmedAt`,
  kitNagCount: `${KEY_PREFIX}kitNagCount`,
  e2ee: `${KEY_PREFIX}e2eeBackup`,
  restoreProven: `${KEY_PREFIX}restoreProven`,
  devicePub: `${KEY_PREFIX}devicePublicKey`,
};
/** Keystore item name for the {vaultKey, identitySeed} pair (64 bytes, base64). */
export const VAULT_ITEM = "lyfos.vault.v2";
export const DEVICE_ALIAS = "lyfos.device.v2";

export interface KeystoreDep {
  setLocalLocked(key: string, b64: string): Promise<void>;
  getLocalLocked(key: string): Promise<string | null>;
  setSynced(key: string, b64: string): Promise<void>;
  getSynced(key: string): Promise<string | null>;
  deleteItem(key: string): Promise<void>;
  createDeviceKey(alias: string): Promise<{ publicKey: string; hardwareBacked: boolean }>;
  isE2eeBackupAvailable(): Promise<boolean>;
}
export interface AndroidBackupDep {
  saveBackupKey(bytes: Uint8Array): Promise<{ saved: BackupSource[] }>;
  loadBackupKey(): Promise<{ source: BackupSource | null; bytes: Uint8Array | null }>;
  clearBackupKey(): Promise<void>;
}
export interface StorageDep {
  getItem(k: string): Promise<string | null>;
  setItem(k: string, v: string): Promise<void>;
  removeItem(k: string): Promise<void>;
}
export interface KeyServiceDeps {
  keystore: KeystoreDep;
  androidBackup: AndroidBackupDep;
  storage: StorageDep;
  clock: () => number;
  os: Os;
  /** Subscribe to app state changes; returns an unsubscribe. Defaults to react-native AppState. */
  appState?: { subscribe(cb: (state: string) => void): () => void };
}

export interface SignupResult {
  /** Shown once. The caller must not persist it. */
  phrase: string;
  kitBlob: string;
  identityPublicKey: string;
  devicePublicKey: string;
  e2eeBackup: E2eeBackup;
}
export interface KitState { kitConfirmed: boolean; kitConfirmedAt: number | null; kitNagCount: number; }

let injected: KeyServiceDeps | null = null;
/** Tests (and app bootstrap) can replace the dependencies. Pass null to reset. */
export function configureKeyService(d: KeyServiceDeps | null): void {
  lockVault();
  stopAppStateWatch?.(); stopAppStateWatch = null; cache = null;
  injected = d;
}

let cache: ReturnType<typeof createKeyCache> | null = null;
let stopAppStateWatch: (() => void) | null = null;
/** Wipes the cached vault key. Hook for a future auto-lock; also used on lock, wipe, rotate, restore. */
export function lockVault(): void { cache?.wipe(); }

async function keyCache(d: KeyServiceDeps) {
  if (!cache) cache = createKeyCache(d.clock);
  if (!stopAppStateWatch) {
    let sub: ((cb: (state: string) => void) => () => void) | undefined = d.appState ? (cb) => d.appState!.subscribe(cb) : undefined;
    if (!sub) {
      try {
        // require, not import(): Metro's async-require importAll() touches every lazy getter of react-native,
        // and PushNotificationIOS throws on construction.
        const rn = require("react-native");
        sub = (cb) => { const s = rn.AppState.addEventListener("change", cb); return () => s.remove(); };
      } catch { sub = undefined; }
    }
    if (sub) stopAppStateWatch = sub((st) => { if (st === "background" || st === "inactive") lockVault(); });
  }
  return cache;
}

async function defaults(): Promise<KeyServiceDeps> {
  if (injected) return injected;
  const [ks, ab, as, rn] = await Promise.all([
    import("../../../modules/lyfos-keystore"),
    import("./androidBackup"),
    import("@react-native-async-storage/async-storage"),
    Promise.resolve(require("react-native")),
  ]);
  injected = {
    keystore: ks as unknown as KeystoreDep,
    androidBackup: ab as unknown as AndroidBackupDep,
    storage: (as as any).default as StorageDep,
    clock: () => Date.now(),
    os: rn.Platform.OS === "android" ? "android" : "ios",
  };
  return injected;
}

const pack = (s: KitSecrets) => concat(s.vaultKey, s.identitySeed);
function unpack(b: Uint8Array): KitSecrets {
  if (b.length !== 64) throw new Error("stored vault item has wrong length");
  return { vaultKey: b.slice(0, 32), identitySeed: b.slice(32, 64) };
}

async function persist(d: KeyServiceDeps, secrets: KitSecrets): Promise<E2eeBackup> {
  const packed = pack(secrets);
  const b64 = toBase64(packed);
  try {
    await d.keystore.setLocalLocked(VAULT_ITEM, b64);
    let e2ee: E2eeBackup = "unsupported";
    if (d.os === "ios") {
      try {
        await d.keystore.setSynced(VAULT_ITEM, b64);
        e2ee = (await d.keystore.isE2eeBackupAvailable().catch(() => false)) ? "confirmed" : "unconfirmed";
      } catch { e2ee = "unsupported"; }
    } else {
      try {
        const r = await d.androidBackup.saveBackupKey(packed);
        if (r.saved.length === 0) e2ee = "unsupported";
        else e2ee = (await d.keystore.isE2eeBackupAvailable().catch(() => false)) ? "confirmed" : "unconfirmed";
      } catch { e2ee = "unsupported"; }
    }
    return e2ee;
  } finally { wipe(packed); }
}

export async function createVaultOnSignup(): Promise<SignupResult> {
  const d = await defaults();
  const vaultKey = generateVaultKey();
  const id = generateIdentityKeyPair();
  const secrets: KitSecrets = { vaultKey, identitySeed: id.seed };
  const phrase = generateRecoveryPhrase();
  try {
    const kitBlob = sealRecoveryKit(phrase, secrets);
    const e2eeBackup = await persist(d, secrets);
    let devicePublicKey = await d.storage.getItem(SK.devicePub);
    if (!devicePublicKey) {
      devicePublicKey = (await d.keystore.createDeviceKey(DEVICE_ALIAS)).publicKey;
      await d.storage.setItem(SK.devicePub, devicePublicKey);
    }
    await d.storage.setItem(SK.e2ee, e2eeBackup);
    await d.storage.setItem(SK.kitConfirmed, "false");
    await d.storage.removeItem(SK.kitConfirmedAt);
    await d.storage.setItem(SK.kitNagCount, "0");
    return { phrase, kitBlob, identityPublicKey: toBase64(id.publicKey), devicePublicKey, e2eeBackup };
  } finally { wipe(vaultKey, id.seed); }
}

export interface RotatedKit { phrase: string; kitBlob: string; identityPublicKey: string; devicePublicKey: string | null; e2eeBackup: E2eeBackup; }

/**
 * Makes a fresh 24-word phrase and re-seals the SAME vault key + identity under it. The old phrase
 * stops opening the new blob; the vault key is untouched. Returns null if the vault is not unlocked here.
 * Rotation changes ONLY the recovery phrase and the sealed kit blob. The vault key and the Ed25519 identity
 * seed are read from secure storage and reused, never regenerated: nominees pin the owner's identity public
 * key, so it must survive kit rotation (identityPublicKey returned here equals the previous one).
 * The kit becomes unconfirmed again until the new phrase is written down.
 */
export async function rotateKit(): Promise<RotatedKit | null> {
  const d = await defaults();
  lockVault();
  const secrets = await unlockSecrets();
  if (!secrets) return null;
  try {
    const phrase = generateRecoveryPhrase();
    const kitBlob = sealRecoveryKit(phrase, secrets);
    const id = identityFromSeed(secrets.identitySeed);
    const identityPublicKey = toBase64(id.publicKey);
    wipe(id.seed);
    const e = await d.storage.getItem(SK.e2ee);
    const e2eeBackup: E2eeBackup = e === "confirmed" || e === "unconfirmed" ? e : "unsupported";
    const devicePublicKey = await d.storage.getItem(SK.devicePub);
    await d.storage.setItem(SK.kitConfirmed, "false");
    await d.storage.removeItem(SK.kitConfirmedAt);
    await d.storage.setItem(SK.kitNagCount, "0");
    return { phrase, kitBlob, identityPublicKey, devicePublicKey, e2eeBackup };
  } finally { wipe(secrets.vaultKey, secrets.identitySeed); }
}

export async function getKitState(): Promise<KitState> {
  const d = await defaults();
  const [c, at, n] = await Promise.all([d.storage.getItem(SK.kitConfirmed), d.storage.getItem(SK.kitConfirmedAt), d.storage.getItem(SK.kitNagCount)]);
  return { kitConfirmed: c === "true", kitConfirmedAt: at ? Number(at) : null, kitNagCount: n ? Number(n) || 0 : 0 };
}

export async function markKitConfirmed(): Promise<void> {
  const d = await defaults();
  await d.storage.setItem(SK.kitConfirmed, "true");
  await d.storage.setItem(SK.kitConfirmedAt, String(d.clock()));
}

/** Count one more reminder shown (app open); returns the new count. */
export async function bumpKitNag(): Promise<number> {
  const d = await defaults();
  const n = (await getKitState()).kitNagCount + 1;
  await d.storage.setItem(SK.kitNagCount, String(n));
  return n;
}

/** Record that a real new-phone restore worked on this device class (spike outcome). */
export async function markRestoreProven(): Promise<void> {
  const d = await defaults();
  await d.storage.setItem(SK.restoreProven, "true");
}

/**
 * Pure rule: first save is blocked until the kit is confirmed when the phone has no
 * proven end-to-end backup, or on Android while restore is unproven (design s2/s3).
 */
export function kitRequired(i: { kitConfirmed: boolean; e2eeBackup: E2eeBackup; os: Os; restoreProven: boolean }): boolean {
  if (i.kitConfirmed) return false;
  return i.e2eeBackup !== "confirmed" || (i.os === "android" && !i.restoreProven);
}

export async function requiresKitBeforeFirstSave(): Promise<boolean> {
  const d = await defaults();
  const [state, e, p] = await Promise.all([getKitState(), d.storage.getItem(SK.e2ee), d.storage.getItem(SK.restoreProven)]);
  const e2eeBackup: E2eeBackup = e === "confirmed" || e === "unconfirmed" ? e : "unsupported";
  return kitRequired({ kitConfirmed: state.kitConfirmed, e2eeBackup, os: d.os, restoreProven: p === "true" });
}

/**
 * Returns a copy of the vault key: from the 60 s cache while valid, else reads the Face ID locked
 * local copy (prompting) and caches it. Caller should wipe() the result after use; that is safe.
 */
export async function unlockVaultKey(): Promise<Uint8Array | null> {
  const d = await defaults();
  const c = await keyCache(d);
  const hit = c.get();
  if (hit) return hit;
  const epoch = c.epoch();
  const b64 = await d.keystore.getLocalLocked(VAULT_ITEM);
  if (!b64) return null;
  const packed = fromBase64(b64);
  try {
    const key = unpack(packed).vaultKey;
    c.put(key, epoch);
    return key;
  } finally { wipe(packed); }
}

/** Reads identity seed too (for signing). Caller wipes. */
export async function unlockSecrets(): Promise<KitSecrets | null> {
  const d = await defaults();
  const b64 = await d.keystore.getLocalLocked(VAULT_ITEM);
  if (!b64) return null;
  const packed = fromBase64(b64);
  try { return unpack(packed); } finally { wipe(packed); }
}

async function adopt(d: KeyServiceDeps, secrets: KitSecrets): Promise<KitSecrets> {
  lockVault();
  const e2ee = await persist(d, secrets);
  await d.storage.setItem(SK.e2ee, e2ee);
  return secrets;
}

/** Tries the synced (iOS) or Block Store / Restore Credentials (Android) copy. Null if none. */
export async function restoreFromBackup(): Promise<KitSecrets | null> {
  const d = await defaults();
  let packed: Uint8Array | null = null;
  try {
    if (d.os === "ios") {
      const b64 = await d.keystore.getSynced(VAULT_ITEM);
      packed = b64 ? fromBase64(b64) : null;
    } else {
      packed = (await d.androidBackup.loadBackupKey()).bytes;
    }
    if (!packed || packed.length !== 64) return null;
    return await adopt(d, unpack(packed));
  } finally { wipe(packed ?? undefined); }
}

/** Opens the kit with the phrase. Throws RecoveryError on a wrong phrase or damaged kit. */
export async function restoreFromPhrase(phrase: string, kitBlob: string): Promise<KitSecrets> {
  const d = await defaults();
  const secrets = openRecoveryKit(phrase, kitBlob);
  const adopted = await adopt(d, secrets);
  // Opening the kit with the 24 words proves the person has them, so the Recovery Page counts as confirmed.
  await markKitConfirmed();
  return adopted;
}

/** True when this phone holds a v2 vault (set on sign-up or restore, cleared by wipeLocalKeys). Never prompts. */
export async function hasLocalVault(): Promise<boolean> {
  const d = await defaults();
  return (await d.storage.getItem(SK.e2ee)) != null;
}

export async function wipeLocalKeys(): Promise<void> {
  lockVault();
  const d = await defaults();
  await d.keystore.deleteItem(VAULT_ITEM).catch(() => undefined);
  await d.androidBackup.clearBackupKey().catch(() => undefined);
  await Promise.all(Object.values(SK).map((k) => d.storage.removeItem(k)));
}

