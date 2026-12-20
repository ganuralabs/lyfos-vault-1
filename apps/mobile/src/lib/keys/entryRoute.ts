// Where a keys-v2 user goes at entry. Pure so it can be tested. The data-loss case this guards:
// a returning user on a new phone has no local vault but DOES have a kit on the server, so they
// must see Restore, never "Create my vault".
export type EntryRoute = "home" | "create" | "restore" | "sign-in";

export function decideEntry(s: { signedIn: boolean; hasLocalVault: boolean; hasServerKit: boolean | null }): EntryRoute {
  if (!s.signedIn) return "sign-in";
  if (s.hasLocalVault) return "home";
  // null (unknown, e.g. offline) falls through to create; create re-checks and the server refuses overwrites.
  return s.hasServerKit === true ? "restore" : "create";
}
