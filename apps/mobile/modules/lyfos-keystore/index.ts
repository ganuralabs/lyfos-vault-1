// SPIKE (KEY-DESIGN-v2 section 10). Throwaway probes; not production crypto.
import { requireOptionalNativeModule } from "expo-modules-core";
import { readTestBuildFlag } from "./testBuild";

export type DeviceKeyInfo = { hardwareBacked: boolean; strongBox?: boolean; level?: string };
export type DeviceKey = { publicKey: string; hardwareBacked: boolean; strongBox?: boolean };

/** Typed result of Restore Credentials calls. Real failures reject with code E_RESTORE_* and a message holding the cause chain. */
export type RestoreResult =
  | { status: "ok"; payload?: string | null; responseJson?: string; authenticationResponseJson?: string; sdk?: number }
  | { status: "unsupported"; reason: string }
  | { status: "not_found"; reason: string };

export const RESTORE_RP_ID = "lyfos.in";

type Native = {
  /** Android constant: true only in a LYFOS_TEST_BUILD build (keys without user auth). Absent on iOS. */
  isTestBuild?: boolean;
  setLocalLocked(key: string, b64: string): Promise<void>;
  getLocalLocked(key: string): Promise<string | null>;
  setSynced(key: string, b64: string): Promise<void>;
  getSynced(key: string): Promise<string | null>;
  deleteItem(key: string): Promise<void>;
  createDeviceKey(alias: string): Promise<DeviceKey>;
  sign(alias: string, b64Data: string): Promise<string>;
  deviceKeyInfo(alias: string): Promise<DeviceKeyInfo>;
  isE2eeBackupAvailable(): Promise<boolean>;
  setBlockStore(key: string, b64: string): Promise<void>;
  getBlockStore(key: string): Promise<string | null>;
  restoreCredentialsSupport(): Promise<RestoreResult>;
  createRestoreCredential(payloadB64: string, rpId: string): Promise<RestoreResult>;
  getRestoreCredential(rpId: string): Promise<RestoreResult>;
  clearRestoreCredential(): Promise<RestoreResult>;
};

const native = requireOptionalNativeModule<Native>("LyfosKeystore");

export const hasKeystoreModule = Boolean(native);

/** True only in a build made with LYFOS_TEST_BUILD=1. NOT SAFE FOR RELEASE; the app shows a TEST BUILD label. */
export const isTestBuild = (): boolean => readTestBuildFlag(native);

function mod(): Native {
  if (!native) throw new Error("LyfosKeystore native module is not in this build");
  return native;
}

export const setLocalLocked = (k: string, b64: string) => mod().setLocalLocked(k, b64);
export const getLocalLocked = (k: string) => mod().getLocalLocked(k);
export const setSynced = (k: string, b64: string) => mod().setSynced(k, b64);
export const getSynced = (k: string) => mod().getSynced(k);
export const deleteItem = (k: string) => mod().deleteItem(k);
export const createDeviceKey = (alias: string) => mod().createDeviceKey(alias);
export const sign = (alias: string, b64Data: string) => mod().sign(alias, b64Data);
export const deviceKeyInfo = (alias: string) => mod().deviceKeyInfo(alias);
export const isE2eeBackupAvailable = () => mod().isE2eeBackupAvailable();
export const setBlockStore = (k: string, b64: string) => mod().setBlockStore(k, b64);
export const getBlockStore = (k: string) => mod().getBlockStore(k);
export const restoreCredentialsSupport = () => mod().restoreCredentialsSupport();
/** payloadBase64 decodes to 1..64 bytes (stored as WebAuthn user.id; returned as userHandle on restore). */
export const createRestoreCredential = (payloadBase64: string, rpId: string = RESTORE_RP_ID) =>
  mod().createRestoreCredential(payloadBase64, rpId);
export const getRestoreCredential = (rpId: string = RESTORE_RP_ID) => mod().getRestoreCredential(rpId);
export const clearRestoreCredential = () => mod().clearRestoreCredential();
