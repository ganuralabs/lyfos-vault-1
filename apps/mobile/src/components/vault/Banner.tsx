// One-line status under the find line: offline, or a sync error with Retry.

import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon } from "../../icons";
import { Txt, tap } from "../../ui";
import { radii } from "../../theme";
import { useColors } from "../../ThemeContext";

export function Banner({ kind, onRetry }: { kind: "offline" | "error"; onRetry?: () => void }) {
  const c = useColors();
  const error = kind === "error";
  const fg = error ? c.amberInk : c.text2;
  return (
    <View accessibilityLiveRegion="polite" accessible accessibilityLabel={error ? "Couldn't sync. Your records are safe on this phone." : "Offline. Changes stay on this phone and sync later."}
      style={[st.wrap, { backgroundColor: error ? c.amberSoft : c.bgDeep }]}>
      <Icon name={error ? "info" : "cloud"} size={16} color={fg} />
      <Txt variant="callout" style={{ flex: 1, marginLeft: 10, fontSize: 14, lineHeight: 19, color: fg }}>
        {error ? "Couldn't sync. Your records are safe on this phone." : "Offline. Changes stay on this phone and sync later."}
      </Txt>
      {error && onRetry ? (
        <Pressable onPress={() => { tap(); onRetry(); }} accessibilityRole="button" accessibilityLabel="Retry sync" hitSlop={8}
          style={({ pressed }) => [st.retry, pressed && { opacity: 0.5 }]}>
          <Txt variant="callout" style={{ fontSize: 14, fontWeight: "600", color: c.amberInk }}>Retry</Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { minHeight: 44, flexDirection: "row", alignItems: "center", paddingLeft: 14, paddingRight: 4, paddingVertical: 8, borderRadius: radii.md },
  retry: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" }
});
