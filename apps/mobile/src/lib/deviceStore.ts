// Device token + appearance preference (non-secret, AsyncStorage-backed).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createDeviceStore } from "./deviceStoreCore";

export type { AppearancePref } from "./deviceStoreCore";

export const { ensureDeviceToken, getDeviceToken, loadAppearance, saveAppearance } =
  createDeviceStore(AsyncStorage);
