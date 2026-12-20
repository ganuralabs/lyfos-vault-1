// SPIKE (KEY-DESIGN-v2 section 10). Throwaway probes; not production crypto.
import { requireOptionalNativeModule } from "expo-modules-core";

export type DeviceKeyInfo = { hardwareBacked: boolean; strongBox?: boolean; level?: string };
export type DeviceKey = { publicKey: string; hardwareBacked: boolean; strongBox?: boolean };

type Native = {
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
  restoreCredentialsStub(): Promise<string>;
};

const native = requireOptionalNativeModule<Native>("LyfosKeystore");

export const hasKeystoreModule = Boolean(native);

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
export const restoreCredentialsStub = () => mod().restoreCredentialsStub();
