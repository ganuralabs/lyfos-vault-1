// The eight-arc figure. One arc per life area, drawn from 12 o'clock clockwise
// (Identity, Property, Money & Bank, Insurance, Medical, Vehicle, Emergency, Other). A mark lights the
// arc of its own area, so identity comes from position, never from colour.

import React from "react";
import Svg, { Path } from "react-native-svg";
import { AREAS } from "../../lib/areas";
import { useColors } from "../../ThemeContext";

const GAP = 10; // degrees between arcs

export function areaIndex(areaId: string): number {
  return AREAS.findIndex((a) => a.id === areaId);
}

const SEG = 360 / AREAS.length;

function arcPath(cx: number, r: number, i: number) {
  const start = ((-90 + i * SEG + GAP / 2) * Math.PI) / 180;
  const end = ((-90 + (i + 1) * SEG - GAP / 2) * Math.PI) / 180;
  const a = { x: cx + r * Math.cos(start), y: cx + r * Math.sin(start) };
  const b = { x: cx + r * Math.cos(end), y: cx + r * Math.sin(end) };
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${r} ${r} 0 0 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

/** `lit` = index of the single lit arc, "all", or -1 for none (track only). */
export function SixArc({ size, lit = -1, litColor, unlitColor, unlitOpacity = 1, strokeWidth }: {
  size: number; lit?: number | "all"; litColor?: string; unlitColor?: string; unlitOpacity?: number; strokeWidth?: number;
}) {
  const c = useColors();
  const w = strokeWidth ?? Math.max(2, size * 0.075);
  const cx = size / 2;
  const r = cx - w;
  const on = litColor ?? c.text;
  const off = unlitColor ?? c.textFaint;
  return (
    <Svg width={size} height={size} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {AREAS.map((_, i) => {
        const isLit = lit === "all" || lit === i;
        return (
          <Path key={i} d={arcPath(cx, r, i)} fill="none" strokeLinecap="round"
            stroke={isLit ? on : off} strokeOpacity={isLit ? 1 : unlitOpacity}
            strokeWidth={isLit ? w * 1.25 : w} />
        );
      })}
    </Svg>
  );
}

export function AreaMark({ areaId, size = 32, color }: { areaId: string; size?: number; color?: string }) {
  return <SixArc size={size} lit={areaIndex(areaId)} litColor={color} unlitOpacity={0.5} />;
}
