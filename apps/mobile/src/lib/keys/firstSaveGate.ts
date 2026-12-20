// First-save gate (KEY-DESIGN-v2 s2/s3): the first document cannot be saved until the
// Recovery Kit is confirmed, when the phone has no proven end-to-end backup.
import { requiresKitBeforeFirstSave } from "./keyService";

export type FirstSaveDecision = { allowed: true } | { allowed: false; reason: "kit_required" };

export async function canSaveFirstDocument(): Promise<FirstSaveDecision> {
  return (await requiresKitBeforeFirstSave()) ? { allowed: false, reason: "kit_required" } : { allowed: true };
}
