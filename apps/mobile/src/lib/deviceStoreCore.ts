// Device token + appearance preference, independent of the vault.
// Pure logic over an injected key-value store so it can be unit tested;
// deviceStore.ts binds it to AsyncStorage.

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export type AppearancePref = "system" | "light" | "dark";

export const DEVICE_TOKEN_KEY = "lyfos-device-token-v1";
export const APPEARANCE_KEY = "lyfos.appearance";

export function makeFallbackUuid(random: () => number = Math.random): string {
  // Last-resort UUID v4 if crypto polyfill missed for some reason
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) bytes[i] = Math.floor(random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

export function createDeviceStore(kv: KeyValueStore, newUuid?: () => string) {
  const uuid = newUuid ?? (() => (globalThis as any).crypto?.randomUUID?.() ?? makeFallbackUuid());

  async function ensureDeviceToken(): Promise<string> {
    const existing = await kv.getItem(DEVICE_TOKEN_KEY);
    if (existing) return existing;
    const id = uuid();
    await kv.setItem(DEVICE_TOKEN_KEY, id);
    return id;
  }
  const getDeviceToken = () => kv.getItem(DEVICE_TOKEN_KEY);

  async function loadAppearance(): Promise<AppearancePref> {
    let v: unknown = "system";
    try {
      const raw = await kv.getItem(APPEARANCE_KEY);
      v = raw ? JSON.parse(raw) : "system";
    } catch { v = "system"; }
    return v === "light" || v === "dark" ? v : "system";
  }
  async function saveAppearance(v: AppearancePref): Promise<void> {
    try { await kv.setItem(APPEARANCE_KEY, JSON.stringify(v)); } catch {}
  }

  return { ensureDeviceToken, getDeviceToken, loadAppearance, saveAppearance };
}
