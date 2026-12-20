import React from "react";
import Svg, { Circle, Rect, Path, G } from "react-native-svg";

// A page with a key on it, resting on a soft disc. Shared by the Recovery Page and Restore screens.
export function KitIllustration({ c, w = 300, glow = false }: { c: any; w?: number; glow?: boolean }) {
  // A page with a key on it, resting on a soft disc. Calm, no wallet look.
  return (
    <Svg width={w} height={Math.round(w * 0.818)} viewBox="0 0 220 180" style={{ overflow: "visible" }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {glow ? <Circle cx="110" cy="92" r="84" fill={c.green} opacity={0.08} /> : null}
      <Circle cx="110" cy="92" r="70" fill={c.greenSoft} />
      <G rotation="-6" origin="110, 88">
        <Rect x="68" y="30" width="84" height="108" rx="12" fill={c.surface} stroke={c.hairline} strokeWidth="1.5" />
        <Rect x="80" y="44" width="36" height="6" rx="3" fill={c.text3} opacity={0.35} />
        <Rect x="80" y="58" width="58" height="5" rx="2.5" fill={c.text3} opacity={0.2} />
        <Rect x="80" y="69" width="50" height="5" rx="2.5" fill={c.text3} opacity={0.2} />
        <Rect x="80" y="80" width="54" height="5" rx="2.5" fill={c.text3} opacity={0.2} />
        <Rect x="106" y="98" width="30" height="30" rx="5" fill="none" stroke={c.green} strokeWidth="2" />
        <Rect x="112" y="104" width="7" height="7" rx="1.5" fill={c.green} />
        <Rect x="123" y="104" width="7" height="7" rx="1.5" fill={c.green} opacity={0.5} />
        <Rect x="112" y="115" width="7" height="7" rx="1.5" fill={c.green} opacity={0.5} />
      </G>
      <G rotation="28" origin="150, 62">
        <Circle cx="150" cy="62" r="17" fill={c.green} />
        <Circle cx="150" cy="62" r="6.5" fill={c.surface} />
        <Path d="M150 78 L150 124 L161 124 L161 116 L168 116 L168 108 L161 108 L161 78 Z" fill={c.green} />
      </G>
    </Svg>
  );
}
