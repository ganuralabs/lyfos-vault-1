// Device list / register / rename / revoke, independent of the vault.
// Takes its Supabase client via injection so the logic is unit-testable;
// devices.ts binds it to the real client.

export interface DevicesDeps {
  isConfigured: () => boolean;
  getClient: () => any | null;
  platform?: string;
  now?: () => Date;
}

export function createDevices(deps: DevicesDeps) {
  const now = deps.now ?? (() => new Date());

  async function listDevices() {
    if (!deps.isConfigured()) return [];
    const sb = deps.getClient()!;
    const { data, error } = await sb
      .from("devices")
      .select("id, device_token, label, user_agent, created_at, last_seen_at, revoked_at")
      .is("revoked_at", null)
      .order("last_seen_at", { ascending: false });
    if (error) throw error;
    return data ?? [];
  }

  async function registerOrTouchDevice({ deviceToken, label }: { deviceToken: string; label?: string }) {
    if (!deps.isConfigured()) return null;
    if (!deviceToken) return null;
    const sb = deps.getClient()!;
    const { data: userData } = await sb.auth.getUser();
    if (!userData?.user?.id) return null;

    const ua = `Lyfos Mobile / ${deps.platform ?? "unknown"}`;
    const { data, error } = await sb
      .from("devices")
      .upsert(
        {
          user_id: userData.user.id,
          device_token: deviceToken,
          label: label ?? "Lyfos Mobile",
          user_agent: ua,
          last_seen_at: now().toISOString()
        },
        { onConflict: "user_id,device_token" }
      )
      .select()
      .single();
    if (error) return null;
    return data;
  }

  async function renameDevice(deviceId: string, label: string) {
    if (!deps.isConfigured()) return;
    const sb = deps.getClient()!;
    const { error } = await sb.from("devices").update({ label }).eq("id", deviceId);
    if (error) throw error;
  }

  async function revokeDevice(deviceId: string) {
    if (!deps.isConfigured()) return;
    const sb = deps.getClient()!;
    const { error } = await sb.from("devices").update({ revoked_at: now().toISOString() }).eq("id", deviceId);
    if (error) throw error;
  }

  return { listDevices, registerOrTouchDevice, renameDevice, revokeDevice };
}
