// Step counting for the entry flows, derived from the step orders themselves so a total can never drift
// from the screens. First run counts the whole journey: the vault choice is step 1, then the recovery
// steps. Opened on its own (Settings, the recovery gate) the recovery page counts only its own steps.

/** The recovery page steps, in order. "words" (write by hand) sits at the same place as "save". */
export const KIT_ORDER = ["intro", "save", "check", "done"] as const;
export type KitStepName = "intro" | "save" | "words" | "check" | "done";

/** Steps that come before the recovery page on first run (keys v2): the vault choice. */
export const FIRST_RUN_LEAD = ["choice"] as const;

/** The old (non-v2) create flow: its four screens. */
export const LEGACY_ORDER = ["choice", "passphrase", "words", "confirm"] as const;

export interface Progress { /** zero-based */ step: number; total: number }

/** Progress for a recovery page step. `firstRun`: continue after the vault choice. */
export function kitProgress(step: KitStepName, firstRun: boolean): Progress {
  const lead = firstRun ? FIRST_RUN_LEAD.length : 0;
  const at = KIT_ORDER.indexOf((step === "words" ? "save" : step) as (typeof KIT_ORDER)[number]);
  return { step: lead + Math.max(0, at), total: lead + KIT_ORDER.length };
}

/** Progress for the vault choice screen: the first step of the whole first-run journey. */
export function choiceProgress(v2: boolean): Progress {
  return { step: 0, total: v2 ? FIRST_RUN_LEAD.length + KIT_ORDER.length : LEGACY_ORDER.length };
}
