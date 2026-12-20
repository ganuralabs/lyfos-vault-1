// Trusted people stack. Presentation lives here (a module-level constant), never in a screen body:
// an inline <Stack.Screen options={{...}} /> re-sets options on every render and can loop.
import { Stack } from "expo-router";

const SCREEN_OPTIONS = { presentation: "card", headerShown: false } as const;

export default function PeopleLayout() {
  return <Stack screenOptions={SCREEN_OPTIONS} />;
}
