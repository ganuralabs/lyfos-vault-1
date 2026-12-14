// Native key derivation for Lyfos. Argon2id (and PBKDF2-SHA256 on iOS) run in
// compiled C on a background thread, so the UI never stalls while keys are
// derived. Returns null when the native module isn't in this build (Expo Go,
// web, tests), and callers fall back to the pure-JS implementation.

import { requireOptionalNativeModule } from "expo-modules-core";

type Native = {
  argon2id(password: string, saltB64: string, t: number, mKiB: number, p: number, dkLen: number): Promise<string>;
  pbkdf2Sha256?(password: string, saltB64: string, iterations: number, dkLen: number): Promise<string>;
};

const native = requireOptionalNativeModule<Native>("LyfosKdf");

export const hasNativeKdf = Boolean(native);
export const hasNativePbkdf2 = Boolean(native?.pbkdf2Sha256);

function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return globalThis.btoa(s);
}
function unb64(s: string): Uint8Array {
  const bin = globalThis.atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function nativeArgon2id(password: string, salt: Uint8Array, p: { m: number; t: number; p: number; dkLen: number }): Promise<Uint8Array | null> {
  if (!native) return null;
  return unb64(await native.argon2id(password, b64(salt), p.t, p.m, p.p, p.dkLen));
}

export async function nativePbkdf2Sha256(password: string, salt: Uint8Array, iterations: number, dkLen = 32): Promise<Uint8Array | null> {
  if (!native?.pbkdf2Sha256) return null;
  return unb64(await native.pbkdf2Sha256(password, b64(salt), iterations, dkLen));
}
