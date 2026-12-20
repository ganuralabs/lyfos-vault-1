// Appearance: System / Light / Dark as three miniature screens. The tiles draw
// the real palettes, so each shows what it will look like in either scheme.

import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { ClipPath, Defs, G, Polygon, Rect } from "react-native-svg";
import { Txt, tap } from "../../ui";
import { Icon } from "../../icons";
import { useTheme, AppearancePref } from "../../ThemeContext";
import { palettes, Palette, radii } from "../../theme";

const W = 96, H = 76;

function Page({ p }: { p: Palette }) {
  // A title line, two body lines and a hairline: enough to read as "a screen".
  return (
    <G>
      <Rect x={0} y={0} width={W} height={H} fill={p.bg} />
      <Rect x={12} y={14} width={34} height={6} rx={3} fill={p.text} />
      <Rect x={12} y={28} width={56} height={3} rx={1.5} fill={p.text3} opacity={0.7} />
      <Rect x={12} y={36} width={44} height={3} rx={1.5} fill={p.text3} opacity={0.7} />
      <Rect x={12} y={48} width={W - 24} height={1} fill={p.hairline} />
      <Rect x={12} y={56} width={22} height={5} rx={2.5} fill={p.ink} />
    </G>
  );
}

function Mini({ kind }: { kind: AppearancePref }) {
  const L = palettes.light, D = palettes.dark;
  if (kind === "light") return <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice"><Page p={L} /></Svg>;
  if (kind === "dark") return <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice"><Page p={D} /></Svg>;
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
      <Defs>
        <ClipPath id="lo"><Polygon points={`0,0 ${W},0 0,${H}`} /></ClipPath>
        <ClipPath id="da"><Polygon points={`${W},0 ${W},${H} 0,${H}`} /></ClipPath>
      </Defs>
      <G clipPath="url(#lo)"><Page p={L} /></G>
      <G clipPath="url(#da)"><Page p={D} /></G>
    </Svg>
  );
}

const OPTIONS: { value: AppearancePref; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" }
];

export function AppearancePicker({ value, onChange }: { value: AppearancePref; onChange: (v: AppearancePref) => void }) {
  const { c } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Appearance" style={{ flexDirection: "row", gap: 12 }}>
      {OPTIONS.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => { if (!on) { tap(); onChange(o.value); } }}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={on ? `${o.label}. Selected.` : o.label}
            style={{ flex: 1, maxWidth: 120, minHeight: 44 }}
          >
            <View style={{ height: H, borderRadius: radii.control, overflow: "hidden", borderWidth: on ? 1.5 : StyleSheet.hairlineWidth, borderColor: on ? c.accent : c.hairline }}>
              <Mini kind={o.value} />
              {on ? (
                <View style={{ position: "absolute", right: 6, bottom: 6, width: 16, height: 16, borderRadius: 8, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="check" size={12} color={c.onAccent} strokeWidth={2.4} />
                </View>
              ) : null}
            </View>
            <Txt variant="captionMedium" style={{ textAlign: "center", marginTop: 8, color: on ? c.text : c.text2 }}>{o.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}
