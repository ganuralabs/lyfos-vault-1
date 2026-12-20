// A six-arc mini seal with one arc lit: the Home/Area stand-in for the life-area
// icon. Same geometry as Seal.tsx (arc 0 starts at 12 o'clock, 9 degree gaps).
// Static; decorative, so it is hidden from screen readers (the parent labels).

import React from "react";
import { View } from "react-native";
import Svg, { Circle, G } from "react-native-svg";
import { useTheme } from "../../ThemeContext";
import { AREAS } from "../../lib/areas";

const SEGMENTS = AREAS.length;
const GAP_DEG = 9;

export function AreaGlyph({ index, size = 28, color, dim = false }: { index: number; size?: number; color?: string; dim?: boolean }) {
  const { c } = useTheme();
  const s = Math.max(24, size);
  const width = Math.max(2.5, s * 0.11);
  const cx = s / 2;
  const r = cx - width;
  const circ = 2 * Math.PI * r;
  const segLen = circ / SEGMENTS - (circ * GAP_DEG) / 360;
  const lit = color ?? c.text;
  return (
    <View style={{ width: s, height: s }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={s} height={s}>
        {Array.from({ length: SEGMENTS }).map((_, i) => (
          <G key={i} rotation={-90 + (i * 360) / SEGMENTS + GAP_DEG / 2} origin={`${cx}, ${cx}`}>
            <Circle cx={cx} cy={cx} r={r} fill="none" strokeLinecap="round" strokeWidth={width}
              stroke={i === index ? lit : c.track} strokeOpacity={dim && i === index ? 0.5 : 1}
              strokeDasharray={[segLen, circ]} />
          </G>
        ))}
      </Svg>
    </View>
  );
}
