// Small reads and one write the people screens need on top of nomineeStore (which stays as it was).
// Uses the same injected deps, so node:test can drive it.
import { ed25519, x25519 } from "@noble/curves/ed25519";
import { nomineeDeps, withNomineeKeys, resolveNomineeOwnerPub, type NomineeRow } from "./nomineeStore";
import { safetyCode, type SafetyCode } from "./nomineeCrypto";
import { sharedDocIds } from "./nomineeView";

/** Document ids the owner has already boxed for this person's current keys. Needs no vault key. */
export async function sharedDocIdsFor(n: NomineeRow): Promise<Set<string>> {
  const d = await nomineeDeps();
  const uid = await d.backend.userId();
  const boxes = (await d.backend.fetchBoxes({ nomineeId: n.id })).filter((b) => b.owner_id === uid);
  return sharedDocIds(boxes, n.id, n.key_version);
}

/**
 * Owner removes a person. Boxes already uploaded stay (they are immutable), but nothing new goes to them.
 * TODO: removal should carry a signature from this device (like the owner's box signatures) so a stolen
 * session alone cannot remove people. Needs a server-side check first.
 */
export async function removeNominee(nomineeId: string): Promise<void> {
  const d = await nomineeDeps();
  await d.backend.setStatus(nomineeId, "removed");
}

/**
 * The nominee's own view of the safety code: the owner key pinned on this phone plus THIS phone's keys, never the
 * public keys the server holds. The owner sees the same four words only if nothing was swapped on the way.
 */
export async function nomineeSelfSafetyCode(row: NomineeRow): Promise<SafetyCode> {
  const d = await nomineeDeps();
  return withNomineeKeys(d, async (k) => {
    const ownerPub = await resolveNomineeOwnerPub(d, row);
    return safetyCode(ownerPub, x25519.getPublicKey(k.boxSecret), ed25519.getPublicKey(k.signSeed));
  });
}
