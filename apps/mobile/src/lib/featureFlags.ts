// Build-time feature flags. Expo inlines EXPO_PUBLIC_* at bundle time.
/** v2 key layer (Recovery Kit sign-up). Off unless EXPO_PUBLIC_KEYS_V2 is exactly "1". */
export function keysV2Enabled(): boolean {
  return process.env.EXPO_PUBLIC_KEYS_V2 === "1";
}
