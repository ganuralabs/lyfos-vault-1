import { Stack } from "expo-router";
import { useTheme } from "../../src/ThemeContext";

export default function AuthLayout() {
  const { c } = useTheme();
  // Night behind every auth screen, so no light frame shows between the fade and the first paint.
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.night } }} />;
}
