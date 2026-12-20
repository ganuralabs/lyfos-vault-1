// Colours for the selectable area rows on Add, Edit and Capture. Outlines are
// real borders (not the 10% hairline), so selected and unselected rows both
// keep a 3:1 edge against the ground in light and dark. Pure data, tested.
import type { Palette } from "../theme";

export interface AreaRowLook { fill: string; border: string; borderWidth: number; text: string; icon: string }

export function areaRowLook(p: Palette, selected: boolean): AreaRowLook {
  return selected
    ? { fill: p.accentSoft, border: p.accent, borderWidth: 1.5, text: p.text, icon: p.text }
    : { fill: p.surface, border: p.faint, borderWidth: 1, text: p.text2, icon: p.text2 };
}
