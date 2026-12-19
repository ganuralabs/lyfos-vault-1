// The plan statement: the one filled block on Settings. Serif sentence, one
// primary action. The free limit and usage come from entitlements, never a
// hard-coded number.

import React from "react";
import { View } from "react-native";
import { Txt, PrimaryButton, LinkText } from "../../ui";
import { Icon } from "../../icons";
import { useTheme } from "../../ThemeContext";
import { radii } from "../../theme";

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

export function PlanPanel(p: PlanPanelProps) {
  const { c, isDark } = useTheme();
  const finite = Number.isFinite(p.limit);
  const frac = finite && p.limit! > 0 ? Math.min(1, (p.used ?? 0) / p.limit!) : 0;
  const unlock = p.price ? `Unlock Lyfos Vault · ${p.price}` : "Unlock Lyfos Vault";
  const keep = p.price ? `Keep Lyfos Vault · ${p.price}` : "Keep Lyfos Vault";

  return (
    <View style={{ backgroundColor: isDark ? c.surface : c.bgDeep, borderRadius: radii.xl, padding: 24, borderWidth: isDark ? 1 : 0, borderColor: c.hairline }}>
      {p.variant === "paid" ? (
        <>
          <Txt variant="title1">Lyfos Vault.</Txt>
          <Txt variant="italic" style={{ marginTop: 4, color: c.text2 }}>{`Yours for life.${p.provenance ? ` ${p.provenance}` : ""}`}</Txt>
        </>
      ) : null}

      {p.variant === "trial" ? (
        <>
          <Txt variant="title1">Lyfos Vault, free trial.</Txt>
          <Txt variant="italic" style={{ marginTop: 4, color: c.text2 }}>
            {p.daysLeft == null ? "Everything is unlocked for now." : `${p.daysLeft} day${p.daysLeft === 1 ? "" : "s"} left.`}
          </Txt>
        </>
      ) : null}

      {p.variant === "free" ? (
        <>
          <Txt variant="title1">Lyfos Free.</Txt>
          {finite ? (
            <>
              <Txt variant="italic" style={{ marginTop: 4, color: c.text2 }}>{`${p.used ?? 0} of ${p.limit} records used.`}</Txt>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: 4, borderRadius: 2, marginTop: 16, overflow: "hidden" }}>
                <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: c.text, opacity: 0.12 }} />
                <View style={{ width: `${Math.round(frac * 100)}%`, height: 4, borderRadius: 2, backgroundColor: c.text }} />
              </View>
            </>
          ) : null}
          {p.bullets && p.bullets.length ? (
            <View style={{ marginTop: 20, gap: 10 }}>
              {p.bullets.slice(0, 3).map((b) => (
                <View key={b} style={{ flexDirection: "row", alignItems: "flex-start" }}>
                  <View style={{ height: 22, justifyContent: "center", marginRight: 10 }}><Icon name="check" size={14} color={c.text2} /></View>
                  <Txt variant="body" style={{ flex: 1, fontSize: 15, lineHeight: 22 }}>{b}</Txt>
                </View>
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      {p.canBuy && p.variant !== "paid" ? (
        <View style={{ marginTop: 24 }}>
          <PrimaryButton onPress={p.onBuy} busy={p.busy} label={p.variant === "trial" ? keep : unlock} />
          <View style={{ alignItems: "center", marginTop: 8, minHeight: 44, justifyContent: "center" }}>
            <LinkText onPress={p.onRestore}>Restore purchases</LinkText>
          </View>
        </View>
      ) : null}

      <View accessibilityLiveRegion="polite">
        {p.note ? <Txt variant="footnote" style={{ marginTop: 12, fontSize: 14, lineHeight: 20, color: c.greenInk }}>{p.note}</Txt> : null}
        {p.error ? <Txt variant="footnote" style={{ marginTop: 12, fontSize: 14, lineHeight: 20, color: c.redInk }}>{p.error}</Txt> : null}
      </View>
    </View>
  );
}
