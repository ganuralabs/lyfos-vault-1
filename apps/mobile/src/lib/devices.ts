// Device list / register / rename / revoke, bound to the Supabase client.
import { getSupabase, isSupabaseConfigured } from "./supabase";
import { createDevices } from "./devicesCore";

export const { listDevices, registerOrTouchDevice, renameDevice, revokeDevice } = createDevices({
  isConfigured: isSupabaseConfigured,
  getClient: getSupabase,
  platform: process.env.EXPO_PUBLIC_PLATFORM
});
