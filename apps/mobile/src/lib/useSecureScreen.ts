// Blocks screenshots/recording where the OS allows (Android FLAG_SECURE) and
// reports `covered` so the screen can blur itself in the app switcher or right
// after a screenshot (iOS cannot block screenshots, only react to them).
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import * as ScreenCapture from "expo-screen-capture";

const KEY = "lyfos-secure-screen";

export function useSecureScreen(active = true): { covered: boolean } {
  const [covered, setCovered] = useState(false);

  useEffect(() => {
    if (!active) return;
    try { ScreenCapture.preventScreenCaptureAsync(KEY).catch(() => {}); } catch {}
    return () => {
      try { ScreenCapture.allowScreenCaptureAsync(KEY).catch(() => {}); } catch {}
    };
  }, [active]);

  useEffect(() => {
    if (!active || Platform.OS !== "ios") return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let appSub: { remove(): void } | undefined;
    let shotSub: { remove(): void } | undefined;
    try {
      appSub = AppState.addEventListener("change", (s) => setCovered(s !== "active"));
      if (AppState.currentState !== "active") setCovered(true);
    } catch {}
    try {
      shotSub = ScreenCapture.addScreenshotListener(() => {
        setCovered(true);
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => setCovered(AppState.currentState !== "active"), 1500);
      });
    } catch {}
    return () => {
      if (timer) clearTimeout(timer);
      try { appSub?.remove(); } catch {}
      try { shotSub?.remove(); } catch {}
    };
  }, [active]);

  return { covered };
}
