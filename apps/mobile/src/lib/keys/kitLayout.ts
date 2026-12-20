// Pure layout helpers for the Recovery Page paper sheet and its check step.
// No React Native imports so plain node can test them.

export interface GridWord { n: number; word: string }

/** Widths at or below this are the 320 class: words drop from 22/28 to 17/24. */
export const COMPACT_WIDTH = 340;

/** Two columns read top to bottom: 1 to 12 on the left, 13 to 24 on the right (an odd count puts the extra on the left). */
export function splitWordColumns(words: readonly string[]): [GridWord[], GridWord[]] {
  const half = Math.ceil(words.length / 2);
  const all = words.map((word, i) => ({ n: i + 1, word }));
  return [all.slice(0, half), all.slice(half)];
}

/** Word type on the sheet: 22/28 normally, 17/24 at 320 wide. `compact` is the small preview sheet on the save step. */
export function kitWordType(width: number, compact = false): { fontSize: number; lineHeight: number; rowHeight: number } {
  if (compact) return { fontSize: 15, lineHeight: 20, rowHeight: 28 };
  return width <= COMPACT_WIDTH
    ? { fontSize: 17, lineHeight: 24, rowHeight: 36 }
    : { fontSize: 22, lineHeight: 28, rowHeight: 36 };
}

export type OptionState = "idle" | "selected" | "wrong";

/** State of one answer option on the check step. Wrong only shows after a failed check, on the answer that was picked. */
export function optionState(picked: string | null, option: string, correct: string, checked: boolean): OptionState {
  if (picked !== option) return "idle";
  return checked && option !== correct ? "wrong" : "selected";
}
