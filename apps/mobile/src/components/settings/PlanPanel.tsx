// The plan statement: one grouped block, one heading line, one action. The free
// limit and usage come from entitlements, never a hard-coded number. The trial
// line only states days left when the subscription says so.

import React from "react";
import { View } from "react-native";
import { Txt, Button, Group } from "../../ui";
import { Icon } from "../../icons";
import { useTheme } from "../../ThemeContext";

export type PlanPanelProps = {
  variant: "paid" | "trial" | "free";
  /** "Bought on the App Store." etc. (paid only) */
  provenance?: string;
  daysLeft?: number | null;
  used?: number;
  limit?: number;
  bullets?: string[];
  /** Store purchase is possible (store available and signed in). */
  canBuy: boolean;
  price: string | null;
  busy: boolean;
  onBuy: () => void;
  onRestore: () => void;
  note?: string;
  error?: string;
};

const headline = { fontSize: 20, lineHeight: 26, fontWeight: "600" as const };

export function PlanPanel(p: PlanPanelProps) {
  const { c } = useTheme();
  const finite = Number.isFinite(p.limit);
  const frac = finite && p.limit! > 0 ? Math.min(1, (p.used ?? 0) / p.limit!) : 0;
  const trialLine = p.daysLeft == null ? "Free trial" : `Free trial, ${p.daysLeft} day${p.daysLeft === 1 ? "" : "s"} left`;

  // One child inside the Group: the Group draws a hairline between its children, and this card has none.
  // Side inset 16 matches the list rows below, so every text left edge lines up.
  return (
    <Group>
     <View style={{ paddingHorizontal: 16, paddingVertical: 20 }}>
      {p.variant === "paid" ? (
        <>
          <Txt variant="heading" style={headline} accessibilityRole="header">Lyfos Vault</Txt>
          <Txt variant="caption" style={{ marginTop: 4 }}>{`Yours for life.${p.provenance ? ` ${p.provenance}` : ""}`}</Txt>
        </>
      ) : null}

      {p.variant === "trial" ? (
        <Txt variant="heading" style={headline} accessibilityRole="header">{trialLine}</Txt>
      ) : null}

      {p.variant === "free" ? (
        <>
          <Txt variant="heading" style={headline} accessibilityRole="header">Lyfos Free</Txt>
          {finite ? (
            <>
              <Txt variant="caption" style={{ marginTop: 4, fontVariant: ["tabular-nums"] }}>{`${p.used ?? 0} of ${p.limit} records used`}</Txt>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: 4, borderRadius: 2, marginTop: 12, overflow: "hidden", backgroundColor: c.track }}>
                <View style={{ width: `${Math.round(frac * 100)}%`, height: 4, borderRadius: 2, backgroundColor: c.text }} />
              </View>
            </>
          ) : null}
          {p.bullets && p.bullets.length ? (
            <View style={{ marginTop: 16, gap: 8 }}>
              {p.bullets.slice(0, 3).map((b) => (
                <View key={b} style={{ flexDirection: "row", alignItems: "flex-start" }}>
                  <View style={{ height: 24, justifyContent: "center", marginRight: 12 }}><Icon name="check" size={20} color={c.text2} /></View>
                  <Txt variant="body" style={{ flex: 1 }}>{b}</Txt>
                </View>
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      {p.canBuy && p.variant !== "paid" ? (
        <View style={{ marginTop: 16 }}>
          {p.variant === "trial" ? (
            <Button variant="text" onPress={p.onBuy} busy={p.busy} label="Keep your vault" style={{ alignSelf: "flex-start", paddingHorizontal: 0 }} />
          ) : (
            <Button variant="ink" onPress={p.onBuy} busy={p.busy} label="Unlock Lyfos Vault" />
          )}
          {p.price ? <Txt variant="caption" style={{ marginTop: p.variant === "trial" ? 0 : 8 }}>{p.price}</Txt> : null}
          <Button variant="text" onPress={p.onRestore} label="Restore purchases" style={{ alignSelf: "flex-start", paddingHorizontal: 0, marginTop: 4 }} />
        </View>
      ) : null}

      <View accessibilityLiveRegion="polite">
        {p.note ? <Txt variant="caption" style={{ marginTop: 12, color: c.accent }}>{p.note}</Txt> : null}
        {p.error ? <Txt variant="caption" style={{ marginTop: 12, color: c.danger }}>{p.error}</Txt> : null}
      </View>
     </View>
    </Group>
  );
}
