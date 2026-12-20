// Lyfos icon set — one stroke weight (1.6), rounded caps, 24 grid.
// Drawn in-house so iOS and Android look identical.

import React from "react";
import Svg, { Path, Circle, Rect } from "react-native-svg";
import { ViewStyle, Platform } from "react-native";
import { SymbolView } from "expo-symbols";

export type IconName =
  | "home" | "vault" | "wealth" | "circle" | "plus" | "search" | "settings" | "lock" | "unlock"
  | "chevronLeft" | "chevronRight" | "chevronDown" | "close" | "check" | "copy" | "eye" | "eyeOff"
  | "faceid" | "key" | "identity" | "money" | "access" | "insurance" | "documents" | "emergency"
  | "shield" | "person" | "bell" | "trash" | "edit" | "sparkle" | "arrowUp" | "arrowRight" | "arrowDown" | "cloud" | "device" | "info"
  | "bank" | "card" | "pin" | "mail" | "password" | "property" | "medical" | "vehicle";

const SF: Partial<Record<IconName, string>> = {
  home: "house", vault: "lock.rectangle.stack", lock: "lock.fill", unlock: "lock.open.fill", plus: "plus", close: "xmark",
  chevronLeft: "chevron.left", chevronRight: "chevron.right", chevronDown: "chevron.down", settings: "gearshape",
  person: "person.fill", documents: "doc.text", key: "key.fill", faceid: "faceid", eye: "eye", eyeOff: "eye.slash",
  check: "checkmark", copy: "doc.on.doc", shield: "checkmark.shield.fill", trash: "trash", edit: "pencil", cloud: "icloud",
  arrowRight: "arrow.right", arrowUp: "arrow.up", arrowDown: "arrow.down", identity: "person.text.rectangle", bank: "building.columns",
  card: "creditcard", insurance: "umbrella", info: "info.circle", mail: "envelope", bell: "bell", sparkle: "photo",
  search: "magnifyingglass", emergency: "exclamationmark.circle", money: "banknote", access: "lock.shield", password: "key", pin: "number.square", device: "iphone", wealth: "chart.line.uptrend.xyaxis", circle: "person.3", property: "building.2", medical: "cross.case", vehicle: "car"
};

export function Icon({ name, size = 22, color = "#17150F", style, strokeWidth = 1.6 }: { name: IconName; size?: number; color?: string; style?: ViewStyle; strokeWidth?: number }) {
  if (Platform.OS === "ios" && SF[name]) {
    return <SymbolView name={SF[name] as any} size={size} tintColor={color} weight={strokeWidth > 1.7 ? "semibold" : "medium"} resizeMode="scaleAspectFit" style={[{ width: size, height: size }, style as any]} />;
  }
  const p = { stroke: color, strokeWidth, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" };
  const body = (() => {
    switch (name) {
      case "home": return <><Path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1v-8.5Z" {...p} /></>;
      case "vault": return <><Rect x="3.5" y="4.5" width="17" height="15" rx="3" {...p} /><Circle cx="12" cy="12" r="3.6" {...p} /><Path d="M12 8.4V7M12 17v-1.4M15.6 12H17M7 12h1.4" {...p} /></>;
      case "wealth": return <><Path d="M4 17.5 9 12l3.5 3.2L20 7.5" {...p} /><Path d="M15 7.5h5v5" {...p} /></>;
      case "circle": return <><Circle cx="12" cy="6.5" r="2.2" {...p} /><Circle cx="5.8" cy="15.8" r="2.2" {...p} /><Circle cx="18.2" cy="15.8" r="2.2" {...p} /><Path d="M10.3 8.2 7.3 13.9M13.7 8.2l3 5.7M8 16.4h8" {...p} /></>;
      case "bank": return <><Path d="M4 9.5 12 5l8 4.5" {...p} /><Path d="M5.5 10v7M10 10v7M14 10v7M18.5 10v7M4 19.5h16" {...p} /></>;
      case "card": return <><Rect x="3.5" y="6" width="17" height="12" rx="2.6" {...p} /><Path d="M3.5 10h17M7 14.5h3" {...p} /></>;
      case "pin": return <><Circle cx="7.5" cy="8" r="1" {...p} /><Circle cx="12" cy="8" r="1" {...p} /><Circle cx="16.5" cy="8" r="1" {...p} /><Circle cx="7.5" cy="12.5" r="1" {...p} /><Circle cx="12" cy="12.5" r="1" {...p} /><Circle cx="16.5" cy="12.5" r="1" {...p} /><Circle cx="12" cy="17" r="1" {...p} /></>;
      case "mail": return <><Rect x="3.5" y="5.5" width="17" height="13" rx="2.6" {...p} /><Path d="m4.5 7.5 7.5 5.5 7.5-5.5" {...p} /></>;
      case "password": return <><Rect x="3" y="8" width="18" height="8" rx="2.6" {...p} /><Path d="M7.5 12h.01M11 12h.01M14.5 12h.01" {...p} strokeWidth={2.4} /><Path d="M18 10.5v3" {...p} /></>;
      case "property": return <><Path d="M4 20.5h16M6 20.5V8.5l6-4 6 4v12" {...p} /><Path d="M10 20.5v-5h4v5M9.5 11.5h.01M14.5 11.5h.01" {...p} /></>;
      case "medical": return <><Rect x="3.5" y="7.5" width="17" height="12" rx="2.6" {...p} /><Path d="M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5M12 11v5M9.5 13.5h5" {...p} /></>;
      case "vehicle": return <><Path d="M5 16.5v-4l1.6-4.2A1.6 1.6 0 0 1 8.1 7.2h7.8a1.6 1.6 0 0 1 1.5 1.1L19 12.5v4" {...p} /><Path d="M3.8 12.5h16.4v4H3.8zM7 16.5v2M17 16.5v2M7.5 14.5h.01M16.5 14.5h.01" {...p} /></>;
      case "plus": return <Path d="M12 5v14M5 12h14" {...p} />;
      case "search": return <><Circle cx="11" cy="11" r="6.5" {...p} /><Path d="m16 16 4 4" {...p} /></>;
      case "settings": return <><Circle cx="12" cy="12" r="3" {...p} /><Path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6" {...p} /></>;
      case "lock": return <><Rect x="5" y="10.5" width="14" height="10" rx="2.6" {...p} /><Path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" {...p} /><Path d="M12 14.5v2" {...p} /></>;
      case "unlock": return <><Rect x="5" y="10.5" width="14" height="10" rx="2.6" {...p} /><Path d="M8 10.5V8a4 4 0 0 1 7.6-1.7" {...p} /></>;
      case "chevronLeft": return <Path d="M14.5 5.5 8 12l6.5 6.5" {...p} />;
      case "chevronRight": return <Path d="m9.5 5.5 6.5 6.5-6.5 6.5" {...p} />;
      case "chevronDown": return <Path d="m6 9.5 6 6 6-6" {...p} />;
      case "close": return <Path d="M6.5 6.5l11 11M17.5 6.5l-11 11" {...p} />;
      case "check": return <Path d="m5 12.5 4.5 4.5L19 7.5" {...p} />;
      case "copy": return <><Rect x="8.5" y="8.5" width="11" height="11" rx="2.4" {...p} /><Path d="M15.5 8.5V6.4A1.9 1.9 0 0 0 13.6 4.5H6.4A1.9 1.9 0 0 0 4.5 6.4v7.2a1.9 1.9 0 0 0 1.9 1.9h2.1" {...p} /></>;
      case "eye": return <><Path d="M2.8 12S6 5.8 12 5.8 21.2 12 21.2 12 18 18.2 12 18.2 2.8 12 2.8 12Z" {...p} /><Circle cx="12" cy="12" r="2.8" {...p} /></>;
      case "eyeOff": return <><Path d="M9.9 6.1A9.6 9.6 0 0 1 12 5.8c6 0 9.2 6.2 9.2 6.2a16 16 0 0 1-2.7 3.4M6.3 7.6A15.4 15.4 0 0 0 2.8 12s3.2 6.2 9.2 6.2a9.4 9.4 0 0 0 4.5-1.1" {...p} /><Path d="m4 4 16 16" {...p} /></>;
      case "faceid": return <><Path d="M4 8.5V6.5a2.5 2.5 0 0 1 2.5-2.5h2M15.5 4h2A2.5 2.5 0 0 1 20 6.5v2M20 15.5v2a2.5 2.5 0 0 1-2.5 2.5h-2M8.5 20h-2A2.5 2.5 0 0 1 4 17.5v-2" {...p} /><Path d="M9 9.5v1.2M15 9.5v1.2M12 9.5v3.6h-1M9.2 15.8a4.2 4.2 0 0 0 5.6 0" {...p} /></>;
      case "key": return <><Circle cx="8" cy="15.5" r="3.8" {...p} /><Path d="m10.8 12.8 8.2-8.3M16 7.5l2.5 2.5M14 9.5l2 2" {...p} /></>;
      case "identity": return <><Rect x="3.5" y="5.5" width="17" height="13" rx="2.6" {...p} /><Circle cx="9" cy="11" r="2" {...p} /><Path d="M6.2 15.5a3.1 3.1 0 0 1 5.6 0M14 10h3.5M14 13h3.5" {...p} /></>;
      case "money": return <><Rect x="3.5" y="6.5" width="17" height="11" rx="2.6" {...p} /><Path d="M3.5 10h17M7 14.5h3" {...p} /></>;
      case "access": return <><Circle cx="12" cy="12" r="8.5" {...p} /><Path d="M12 8v4l2.6 1.6" {...p} /></>;
      case "insurance": return <><Path d="M12 3.8 5 6.5v5c0 4.4 3 7.6 7 8.7 4-1.1 7-4.3 7-8.7v-5l-7-2.7Z" {...p} /><Path d="m9.2 12 2 2 3.8-4" {...p} /></>;
      case "documents": return <><Path d="M7 3.5h6.5L18 8v11.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1Z" {...p} /><Path d="M13 3.5V8.5h5M9 13h6M9 16.5h4" {...p} /></>;
      case "emergency": return <><Circle cx="12" cy="12" r="8.5" {...p} /><Path d="M12 7.5v5.5M12 16.2v.3" {...p} /></>;
      case "shield": return <Path d="M12 3.8 5 6.5v5c0 4.4 3 7.6 7 8.7 4-1.1 7-4.3 7-8.7v-5l-7-2.7Z" {...p} />;
      case "person": return <><Circle cx="12" cy="8.5" r="3.5" {...p} /><Path d="M5 19.5a7 7 0 0 1 14 0" {...p} /></>;
      case "bell": return <><Path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5l1.5-1.5Z" {...p} /><Path d="M10 20.2a2.2 2.2 0 0 0 4 0" {...p} /></>;
      case "trash": return <><Path d="M4.5 7h15M9.5 7V5h5v2M6.5 7l.8 12a1.6 1.6 0 0 0 1.6 1.5h6.2a1.6 1.6 0 0 0 1.6-1.5l.8-12" {...p} /></>;
      case "edit": return <><Path d="M14.5 5.5 18.5 9.5 9 19H5v-4l9.5-9.5Z" {...p} /></>;
      case "sparkle": return <Path d="M12 3.5c.6 4.6 2.9 6.9 7.5 7.5-4.6.6-6.9 2.9-7.5 7.5-.6-4.6-2.9-6.9-7.5-7.5 4.6-.6 6.9-2.9 7.5-7.5Z" {...p} />;
      case "arrowRight": return <Path d="M5 12h14M13 6l6 6-6 6" {...p} />;
      case "arrowUp": return <Path d="M12 19V5M6 11l6-6 6 6" {...p} />;
      case "arrowDown": return <Path d="M12 5v14M6 13l6 6 6-6" {...p} />;
      case "cloud": return <Path d="M7.5 18.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6 1.5 3.3 3.3 0 0 1-.7 6.5H7.5Z" {...p} />;
      case "device": return <><Rect x="7" y="3.5" width="10" height="17" rx="2.4" {...p} /><Path d="M11 17.5h2" {...p} /></>;
      case "info": return <><Circle cx="12" cy="12" r="8.5" {...p} /><Path d="M12 11v5M12 7.8v.2" {...p} /></>;
    }
  })();
  return <Svg width={size} height={size} viewBox="0 0 24 24" style={style}>{body}</Svg>;
}
