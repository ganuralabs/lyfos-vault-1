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

// The first screen of /create ("Create my vault" / "Restore my vault" / "I was invited") can be reached
// without the layout redirect (sign-in lands straight on it), so it asks the server itself and orders
// its buttons from the answer.
//   checking       asked, no answer yet: the primary button waits (busy) so nothing is tapped by mistake
//   restore-first  a kit exists for this account: Restore is the only way forward, Create is not offered
//   create-first   no kit (or unknown, e.g. offline): Create leads, Restore stays below it;
//                  startV2 re-checks the server and the database refuses an overwrite
export type ChoiceLayout = "checking" | "restore-first" | "create-first";

/** serverKit: undefined = not answered yet, null = unknown (offline / signed out), boolean = answered. */
export function decideChoice(s: { v2: boolean; serverKit: boolean | null | undefined }): ChoiceLayout {
  if (!s.v2) return "create-first";
  if (s.serverKit === undefined) return "checking";
  return s.serverKit === true ? "restore-first" : "create-first";
}
