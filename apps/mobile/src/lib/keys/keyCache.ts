// Short-lived in-memory cache for the 32-byte vault key. Memory only: never persisted, never logged.
// It keeps its OWN buffer and hands out copies, so callers may wipe() what they get without harming it.
// Expiry is checked on read with an injected clock (no timers); wipe() zeroes the buffer.
import { wipe } from "./bytes";

export const KEY_CACHE_TTL_MS = 60_000;

export interface KeyCache {
  /** Stores a private copy of `key`. Ignored if `epoch` is stale (a wipe happened since the read began). */
  put(key: Uint8Array, epoch?: number): void;
  /** A fresh copy while valid, else null (and the buffer is zeroed if it had expired). */
  get(): Uint8Array | null;
  /** Zeroes and drops the cached key; bumps the epoch so in-flight reads cannot repopulate it. */
  wipe(): void;
  epoch(): number;
  isCached(): boolean;
}

export function createKeyCache(clock: () => number, ttlMs: number = KEY_CACHE_TTL_MS): KeyCache {
  let buf: Uint8Array | null = null;
  let expiresAt = 0;
  let epoch = 0;
  const clear = () => { if (buf) wipe(buf); buf = null; expiresAt = 0; };
  return {
    put(key, e) {
      if (e !== undefined && e !== epoch) return;
      clear();
      buf = key.slice();
      expiresAt = clock() + ttlMs;
    },
    get() {
      if (!buf) return null;
      if (clock() >= expiresAt) { clear(); return null; }
      return buf.slice();
    },
    wipe() { clear(); epoch++; },
    epoch: () => epoch,
    isCached: () => buf !== null,
  };
}
