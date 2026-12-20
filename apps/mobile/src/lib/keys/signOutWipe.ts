// "Sign out of this phone" (keys-v2). Removes the vault key from this phone, drops local pending
// queues and signs out of Supabase. The documents and the sealed kit stay on the server, so the
// person can bring the key back with their Recovery Page. Pure logic with injected deps so the
// order of operations is testable.
export interface SignOutDeps {
  getKitConfirmed(): Promise<boolean>;
  lockVault(): void;
  wipeLocalKeys(): Promise<void>;
  clearKitQueue(): Promise<void>;
  clearDocQueue(): Promise<void>;
  signOut(): Promise<void>;
}

export interface Prompt { title: string; message: string; confirmLabel: string; destructive: true }

export const SIGN_OUT_COPY: Prompt = {
  title: "Sign out of this phone?",
  message: "This removes your vault key from this phone. Your documents stay safe in your account, and you can bring the key back with your Recovery Page.",
  confirmLabel: "Sign out",
  destructive: true,
};
export const UNCONFIRMED_COPY: Prompt = {
  title: "You haven't confirmed your Recovery Page",
  message: "You haven't confirmed your Recovery Page. Without it, signing out can lose your vault.",
  confirmLabel: "Sign out anyway",
  destructive: true,
};

/** The confirmations to show, in order. An unconfirmed kit adds a second, explicit one. */
export function signOutPrompts(kitConfirmed: boolean): Prompt[] {
  return kitConfirmed ? [SIGN_OUT_COPY] : [SIGN_OUT_COPY, UNCONFIRMED_COPY];
}

export interface SignOutResult { keysWiped: boolean; signedOut: boolean }

/** Wipe first, sign out last: a failed sign-out must never leave the key on the phone. */
export async function wipeAndSignOut(d: SignOutDeps): Promise<SignOutResult> {
  let keysWiped = true;
  try { d.lockVault(); } catch { /* the wipe below clears the cache too */ }
  try { await d.wipeLocalKeys(); } catch { keysWiped = false; }
  await d.clearKitQueue().catch(() => undefined);
  await d.clearDocQueue().catch(() => undefined);
  let signedOut = true;
  try { await d.signOut(); } catch { signedOut = false; }
  return { keysWiped, signedOut };
}

/** Full flow: read kit state, ask every confirmation, then wipe. Resolves "cancelled" if any prompt is declined. */
export async function runSignOutFlow(d: SignOutDeps, confirm: (p: Prompt) => Promise<boolean>): Promise<"cancelled" | SignOutResult> {
  let confirmed = false;
  try { confirmed = await d.getKitConfirmed(); } catch { confirmed = false; } // unknown counts as unconfirmed
  for (const p of signOutPrompts(confirmed)) if (!(await confirm(p))) return "cancelled";
  return wipeAndSignOut(d);
}
