// Optimistic rename. The real rename re-seals the whole file (see renameDocument), which can take seconds,
// so the screen closes at once and this holds the new title/area in memory for the lists until the server
// copy catches up. Memory only: nothing here is written anywhere. Pure TS so node:test can run it.
import type { RenameInput } from "./docStore";

export interface OverlayEntry { title?: string; area?: string }
export interface OverlayItem { id: string; title: string; area: string }

const pending = new Map<string, OverlayEntry>();
const listeners = new Set<() => void>();
const emit = () => { for (const l of [...listeners]) { try { l(); } catch { /* a listener must never break a rename */ } } };

/** Lists call this to reload when a background rename finishes or fails. Returns the unsubscribe. */
export function onRenameSettled(fn: () => void): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }

/** Shows pending title/area on top of freshly fetched list items, and drops entries the server has caught up with. */
export function applyRenameOverlay<T extends OverlayItem>(items: T[]): T[] {
  if (pending.size === 0) return items;
  return items.map((it) => {
    const o = pending.get(it.id);
    if (!o) return it;
    const title = o.title ?? it.title, area = o.area ?? it.area;
    if (title === it.title && area === it.area) { pending.delete(it.id); return it; }
    return { ...it, title, area };
  });
}

/**
 * Starts a rename in the background. Resolves when it has settled (success or failure); it never throws.
 * onFail gets the error so the screen can tell the person. The overlay is cleared on failure so the list
 * goes back to the real, unchanged title.
 */
export async function startBackgroundRename(
  run: (i: RenameInput) => Promise<unknown>,
  input: RenameInput,
  onFail: (e: unknown) => void
): Promise<void> {
  pending.set(input.docId, { title: input.title?.trim(), area: input.area });
  try {
    await run(input);
  } catch (e) {
    pending.delete(input.docId);
    try { onFail(e); } catch { /* ignore */ }
  }
  emit();
}

export function _resetRenameOverlay(): void { pending.clear(); listeners.clear(); }
export function _pendingCount(): number { return pending.size; }
