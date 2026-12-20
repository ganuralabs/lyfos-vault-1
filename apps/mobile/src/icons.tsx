// Lyfos icon set: one custom line-icon set, 24 box, 1.75 stroke, round caps
// and joins, drawn with react-native-svg so iOS and Android render
// identically. Colour is `currentColor`, which defaults to the theme text
// role; pass `color` (a text role: text, text2, text3) to change it.
// Geometry lives in iconPaths.ts (pure data, tested under node).

import React from "react";
import Svg, { Path, Circle, Rect } from "react-native-svg";
import { ViewStyle } from "react-native";
import { useColors } from "./ThemeContext";
import { ICONS, ICON_STROKE, ICON_BOX, AREA_ICONS, type IconName } from "./iconPaths";

export type { IconName } from "./iconPaths";
export { AREA_ICONS };

export function Icon({ name, size = 24, color, style, strokeWidth = ICON_STROKE }: { name: IconName; size?: number; color?: string; style?: ViewStyle; strokeWidth?: number }) {
  const c = useColors();
  const shapes = ICONS[name] ?? [];
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${ICON_BOX} ${ICON_BOX}`} color={color ?? c.text} style={style}>
      {shapes.map((s, i) => {
        const common = { stroke: "currentColor", strokeWidth: strokeWidth, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" };
        if (s.k === "c") return <Circle key={i} {...common} cx={s.cx} cy={s.cy} r={s.r} />;
        if (s.k === "r") return <Rect key={i} {...common} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.rx} />;
        return <Path key={i} {...common} d={s.d} strokeWidth={s.w ?? strokeWidth} />;
      })}
    </Svg>
  );
}
