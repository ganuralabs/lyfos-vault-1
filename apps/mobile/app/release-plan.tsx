// Release plan — set up the circle of five. Plain type on paper; the invite
// and finalize steps are sheets. `?invite=<index>` (from an empty node on the
// Circle orbit) opens the invite sheet straight away.

import React, { useEffect, useRef, useState } from "react";
import { ScrollView, View, Pressable, Alert, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router, useLocalSearchParams } from "expo-router";
import * as Clipboard from "expo-clipboard";
import Constants from "expo-constants";

import { Screen, NavBar, Txt, Field, Input, PrimaryButton, Card, StatusPill, tap } from "../src/ui";
import { useSession } from "../src/SessionContext";
import {
  listMyKeyHolders, createKeyHolderInvite, requeueKeyHolderInvite, revokeKeyHolder, sendInviteEmail, finalizeReleasePlan
} from "../src/lib/releasePlan";
import { useVaultKey } from "../src/useVaultKey";
import { useStyles, useTheme, Theme } from "../src/ThemeContext";
import { radii } from "../src/theme";
import { publicAppOrigin } from "../src/lib/appUrls";
import { BottomSheet } from "../src/components/circle/BottomSheet";

type Role = "primary" | "backup" | "trusted";
const ROLE_LABEL: Record<Role, string> = { primary: "First contact", backup: "Backup", trusted: "Trusted" };
const STATUS_LABEL: Record<string, string> = {
  pending: "Invited", accepted: "Accepted", verified: "Confirmed", revoked: "Removed",
  queued: "Sending", sent: "Email sent", delivered: "Email delivered", failed: "Email failed", bounced: "Email bounced", suppressed: "Email blocked"
};

export default function ReleasePlanScreen() {
  const { entitlements, session } = useSession();
  const vaultKey = useVaultKey();
  const { statusBar, c } = useTheme();
  const s = useStyles(styles);
  const params = useLocalSearchParams<{ invite?: string }>();

  const [holders, setHolders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteKey, setInviteKey] = useState(0);
  const [inviteSlot, setInviteSlot] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [inviteError, setInviteError] = useState("");
  const [feedbackUrl, setFeedbackUrl] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackOk, setFeedbackOk] = useState(false);
  const [copied, setCopied] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const inviteParamHandled = useRef(false);

  const accepted = holders.filter((h) => h.status === "accepted").length + holders.filter((h) => h.status === "verified").length;
  const verified = holders.filter((h) => h.status === "verified").length;
  const planActive = verified >= 5;
  const canPay = entitlements.releaseEnabled;
  const rolesReady = holders.filter((h) => h.role === "primary").length === 1
    && holders.filter((h) => h.role === "backup").length === 1;
  const canFinalize = !planActive && holders.length === 5 && accepted === 5 && rolesReady && canPay;

  async function refresh() {
    setLoading(true); setError(""); setLoadFailed(false);
    try { setHolders(await listMyKeyHolders()); }
    catch { setLoadFailed(true); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, []);

  // Deep link from an empty orbit node: open the invite sheet once the roster is known.
  useEffect(() => {
    if (inviteParamHandled.current || loading || !session) return;
    const raw = params.invite;
    if (raw === undefined || raw === "") return;
    inviteParamHandled.current = true;
    const idx = Number.parseInt(String(raw), 10);
    router.setParams({ invite: "" });
    if (!Number.isFinite(idx) || idx < 0 || idx > 4) return;
    if (holders.length >= 5) {
      setNotice("Your circle already has five people. Remove someone below, then invite their replacement.");
      return;
    }
    openInvite(Math.min(idx, holders.length));
  }, [loading, session, params.invite]);

  function openInvite(slot: number) {
    setInviteSlot(slot); setInviteError(""); setInviteKey((k) => k + 1); setShowInvite(true);
  }

  async function invite(input: { label: string; email: string; phone?: string; role: Role }) {
    setBusy(true); setInviteError("");
    try {
      const created = await createKeyHolderInvite({ label: input.label, holderEmail: input.email, holderPhone: input.phone, role: input.role });
      const appUrl = publicAppOrigin((Constants?.expoConfig?.extra as any)?.APP_URL);
      const url = `${appUrl}/invite/${created.invite_token}`;
      try {
        const delivery = await sendInviteEmail(created.delivery_id);
        setFeedbackOk(delivery?.state !== "failed");
        setFeedbackMessage(delivery?.state === "failed"
          ? delivery?.reason || "The email provider rejected this invite."
          : "The email is on its way. It can take a moment to arrive.");
      } catch (sendError: any) {
        setFeedbackOk(false);
        setFeedbackMessage(sendError?.message || "The invite was created, but the email could not be sent.");
      }
      setFeedbackUrl(url); setCopied(false);
      setShowInvite(false);
      await refresh();
    } catch {
      setInviteError("That invitation didn't send. Check the email address and try again.");
    } finally { setBusy(false); }
  }

  async function resend(holder: any) {
    setResendingId(holder.id); setError("");
    let url: string | null = null;
    try {
      const next = await requeueKeyHolderInvite(holder.id);
      const appUrl = publicAppOrigin((Constants?.expoConfig?.extra as any)?.APP_URL);
      url = `${appUrl}/invite/${next.invite_token}`;
      const delivery = await sendInviteEmail(next.delivery_id);
      setFeedbackOk(delivery?.state !== "failed");
      setFeedbackMessage(delivery?.state === "failed"
        ? delivery?.reason || "The email provider rejected this invite."
        : "A fresh invite is on its way.");
      setFeedbackUrl(url); setCopied(false);
      await refresh();
    } catch (e: any) {
      if (url) {
        setFeedbackOk(false);
        setFeedbackMessage(e?.message || "The email could not be sent. Share this fresh link directly.");
        setFeedbackUrl(url); setCopied(false);
        await refresh();
      } else {
        setError("We couldn't make a fresh invite. Try again in a moment.");
      }
    } finally { setResendingId(null); }
  }

  function revoke(holder: any) {
    Alert.alert("Remove this key holder?", `${holder.label} will no longer be able to help open your vault.`, [
      { text: "Keep", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: async () => {
        try { await revokeKeyHolder(holder.id); await refresh(); } catch { setError("We couldn't remove them. Try again in a moment."); }
      }}
    ]);
  }

  if (!session) {
    return (
      <Screen>
        <StatusBar style={statusBar} />
        <SafeAreaView style={{ flex: 1 }}>
          <NavBar title="Release plan" />
          <View style={s.empty}>
            <Txt variant="title1" accessibilityRole="header">Sign in to build your circle.</Txt>
            <Txt variant="italic" style={{ marginTop: 12 }}>
              Your circle needs an account, so the people you invite can answer you.
            </Txt>
            <PrimaryButton label="Sign in" onPress={() => router.replace("/(auth)/sign-in")} style={{ marginTop: 32 }} />
          </View>
        </SafeAreaView>
      </Screen>
    );
  }

  const nextSlot = inviteSlot ?? holders.length;

  return (
    <Screen>
      <StatusBar style={statusBar} />
      <SafeAreaView style={{ flex: 1 }}>
        <NavBar title="Release plan" />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 16, paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
          <Txt variant="title1" accessibilityRole="header">
            {planActive ? "Your circle is active." : "Build your circle of five."}
          </Txt>
          <Txt variant="italic" style={{ marginTop: 10 }}>
            Pick five people you trust. Any three of them, together, can start a release, and you always get 14 days to stop it.
          </Txt>

          {/* Where things stand */}
          <View style={s.stats} accessible accessibilityLabel={`${holders.length} invited, ${accepted} accepted, ${verified} confirmed`}>
            <Stat label="Invited" value={holders.length} good={holders.length === 5} />
            <Stat label="Accepted" value={accepted} good={accepted === 5} />
            <Stat label="Confirmed" value={verified} good={verified === 5} />
          </View>

          <View accessibilityLiveRegion="polite">
            {error ? <Card tone="danger" style={s.panel}><Txt variant="body" style={{ color: c.redInk }}>{error}</Txt></Card> : null}
            {notice ? <Card tone="amber" style={s.panel}><Txt variant="body" style={{ color: c.amberInk }}>{notice}</Txt></Card> : null}
            {loadFailed ? (
              <Card tone="amber" style={s.panel}>
                <Txt variant="body" style={{ color: c.amberInk }}>We couldn't load your circle. Check your connection and try again.</Txt>
                <View style={{ marginTop: 4 }}><TapLink label="Try again" onPress={refresh} /></View>
              </Card>
            ) : null}
          </View>

          {feedbackUrl ? (
            <Card tone={feedbackOk ? "success" : "amber"} style={s.panel}>
              <Txt variant="label" style={{ color: feedbackOk ? c.greenInk : c.amberInk }}>{feedbackOk ? "Invite sent" : "The email needs attention"}</Txt>
              <Txt variant="body" style={{ marginTop: 4, color: feedbackOk ? c.greenInk : c.amberInk }}>
                {feedbackMessage} You can also share this link yourself:
              </Txt>
              <Txt variant="footnote" selectable style={{ marginTop: 8, fontFamily: "Courier", fontSize: 12, color: c.text }}>{feedbackUrl}</Txt>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
                <TapLink label={copied ? "Copied" : "Copy link"} onPress={() => { Clipboard.setStringAsync(feedbackUrl).catch(() => {}); setCopied(true); }} />
                <TapLink label="Close" onPress={() => { setFeedbackUrl(null); setFeedbackMessage(""); }} />
              </View>
            </Card>
          ) : null}

          {/* The five */}
          <View style={{ marginTop: 32 }}>
            <Txt variant="caption">Key holders</Txt>
            {loading && holders.length === 0 ? (
              <View style={{ marginTop: 16, gap: 22 }} accessibilityLabel="Loading your circle">
                {[0, 1, 2].map((i) => <View key={i} style={s.skel} />)}
              </View>
            ) : holders.length === 0 && !loadFailed ? (
              <Txt variant="italic" style={{ marginTop: 14, color: c.text2 }}>No one yet. Invite the first of your five.</Txt>
            ) : (
              <View style={{ marginTop: 8 }}>
                {holders.map((h, i) => {
                  const key = h.status === "pending" && h.delivery_state ? h.delivery_state : h.status;
                  const tone = ["verified", "accepted", "delivered", "sent"].includes(key) ? "green"
                    : h.status === "revoked" || ["failed", "bounced", "suppressed"].includes(h.delivery_state) ? "red" : "amber";
                  return (
                    <View key={h.id} style={[s.holder, i > 0 && s.holderRule]}>
                      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
                        <View style={{ flex: 1 }}>
                          <Txt variant="folio">{h.label}</Txt>
                          <Txt variant="footnote" numberOfLines={1} style={{ color: c.text3, marginTop: 2 }}>
                            {h.holder_email} · {ROLE_LABEL[(h.role as Role) || "trusted"] ?? "Trusted"}
                          </Txt>
                        </View>
                        <StatusPill label={STATUS_LABEL[key] ?? String(key)} tone={tone} />
                      </View>
                      {h.delivery_failure_reason ? <Txt variant="footnote" style={{ marginTop: 6, color: c.redInk }}>{h.delivery_failure_reason}</Txt> : null}
                      <View style={s.actions}>
                        {h.status === "pending" ? (
                          <TapLink label={resendingId === h.id ? "Sending…" : "Send email again"} disabled={resendingId === h.id} onPress={() => resend(h)} />
                        ) : null}
                        <TapLink label="Remove" danger onPress={() => revoke(h)} />
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>

          {/* What to do next */}
          <View style={{ marginTop: 32 }}>
            {!planActive && holders.length < 5 && !loading && (
              <PrimaryButton onPress={() => openInvite(holders.length)} label={`Invite key holder ${holders.length + 1} of 5`} />
            )}
            {!planActive && accepted === 5 && holders.length === 5 && !canPay && (
              <Card tone="amber">
                <Txt variant="label" style={{ color: c.amberInk }}>One step left</Txt>
                <Txt variant="body" style={{ marginTop: 4, color: c.amberInk }}>
                  All five have accepted. Turning your circle on needs the Vault plan.
                </Txt>
                <PrimaryButton onPress={() => router.push("/settings")} label="Open Settings" style={{ marginTop: 14 }} />
              </Card>
            )}
            {canFinalize && (
              <View>
                <PrimaryButton onPress={() => setFinalizeOpen(true)} label="Turn on your circle" />
                <Txt variant="footnote" style={{ marginTop: 12, color: c.text3, textAlign: "center" }}>
                  All five accepted. This is the last step.
                </Txt>
              </View>
            )}
            {!planActive && holders.length === 5 && accepted === 5 && !rolesReady && (
              <Txt variant="footnote" style={{ color: c.amberInk, textAlign: "center" }}>
                Before you can turn it on, one person needs to be your first contact and one your backup.
              </Txt>
            )}
            {planActive && (
              <Txt variant="body" style={{ color: c.greenInk }}>
                Your circle is on. Your first contact or backup still needs two others to agree, and then a 14-day wait begins that you can stop.
              </Txt>
            )}
          </View>

          {planActive && <RecoveryAccessPanel />}
        </ScrollView>
      </SafeAreaView>

      <BottomSheet visible={showInvite} onClose={() => !busy && setShowInvite(false)}>
        <InviteForm key={inviteKey} slot={nextSlot} busy={busy} error={inviteError} onCancel={() => setShowInvite(false)} onSubmit={invite} />
      </BottomSheet>

      <FinalizeSheet
        open={finalizeOpen}
        hasVaultKey={!!vaultKey}
        busy={busy}
        onCancel={() => setFinalizeOpen(false)}
        onConfirm={async (instructions) => {
          if (!vaultKey) { setError("Unlock your vault first."); return; }
          setBusy(true);
          try {
            await finalizeReleasePlan({ rawVaultKey: vaultKey, holders: holders.filter((h) => ["accepted", "verified"].includes(h.status)), instructions });
            setFinalizeOpen(false);
            await refresh();
          } catch {
            setFinalizeOpen(false);
            setError("We couldn't turn on your circle. Nothing was changed. Try again in a moment.");
          } finally { setBusy(false); }
        }}
      />
    </Screen>
  );
}

/** Text action with a 44 pt target. */
function TapLink({ label, onPress, danger, disabled }: { label: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button" disabled={disabled}
      onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => ({ minHeight: 44, minWidth: 44, paddingHorizontal: 4, justifyContent: "center", opacity: pressed || disabled ? 0.5 : 1 })}
    >
      <Txt variant="body" style={{ fontSize: 15, fontWeight: "600", color: danger ? c.redInk : c.text }}>{label}</Txt>
    </Pressable>
  );
}

function Stat({ label, value, good }: { label: string; value: number; good?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: "center", flex: 1 }}>
      <Txt variant="title1" style={{ color: good ? c.greenInk : c.text }}>{value}</Txt>
      <Txt variant="footnote" style={{ marginTop: 2, color: c.text3 }}>{label}</Txt>
    </View>
  );
}

function InviteForm({ slot, busy, error, onCancel, onSubmit }: {
  slot: number; busy: boolean; error: string; onCancel: () => void;
  onSubmit: (input: { label: string; email: string; phone?: string; role: Role }) => Promise<void>;
}) {
  const s = useStyles(styles);
  const { c } = useTheme();
  const [label, setLabel] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Role>("trusted");
  const valid = label.trim().length > 0 && /.+@.+\..+/.test(email.trim());
  return (
    <View>
      <Txt variant="caption" accessibilityRole="header">{`Key holder ${Math.min(slot, 4) + 1} of 5`}</Txt>
      <Txt variant="title2" style={{ marginTop: 6, marginBottom: 20 }}>Who should help?</Txt>
      <Field label="Their name">
        <Input autoFocus value={label} onChangeText={setLabel} placeholder="Vikram Sharma (brother)" autoCapitalize="words" textContentType="name" returnKeyType="next" />
      </Field>
      <Field label="Their email">
        <Input value={email} onChangeText={setEmail} placeholder="vikram@example.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} textContentType="emailAddress" />
      </Field>
      <Field label="Their phone (optional, for text alerts)">
        <Input value={phone} onChangeText={setPhone} placeholder="+91 98765 43210" keyboardType="phone-pad" textContentType="telephoneNumber" />
      </Field>
      <Field label="Their part" hint="Choose one first contact and one backup. Everyone else is trusted.">
        <View style={{ flexDirection: "row", gap: 8 }} accessibilityRole="radiogroup">
          {(["primary", "backup", "trusted"] as const).map((value) => {
            const on = role === value;
            return (
              <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={ROLE_LABEL[value]}
                onPress={() => { tap(); setRole(value); }}
                style={[s.seg, on && { backgroundColor: c.inkBtn, borderColor: c.inkBtn }]}>
                <Txt variant="label" numberOfLines={1} style={{ color: on ? c.onInk : c.text2 }}>{ROLE_LABEL[value]}</Txt>
              </Pressable>
            );
          })}
        </View>
      </Field>
      {error ? <Txt variant="body" accessibilityLiveRegion="polite" style={{ color: c.redInk, marginBottom: 12 }}>{error}</Txt> : null}
      <PrimaryButton onPress={() => onSubmit({ label: label.trim(), email: email.trim(), phone: phone.trim() || undefined, role })} disabled={!valid} busy={busy} label="Send invite" />
      <View style={{ alignItems: "center", marginTop: 4 }}>
        <TapLink label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}

function RecoveryAccessPanel() {
  const { c } = useTheme();
  const host = publicAppOrigin((Constants?.expoConfig?.extra as any)?.APP_URL).replace(/^https?:\/\//, "");
  return (
    <Card tone="success" style={{ marginTop: 32 }}>
      <Txt variant="label" style={{ color: c.greenInk }}>When it's time</Txt>
      <Txt variant="body" style={{ marginTop: 4, color: c.greenInk }}>
        Your first contact and backup sign in to their own Lyfos accounts at {host}/claim. There is no separate code and no one signs in as you.
      </Txt>
    </Card>
  );
}

function FinalizeSheet({ open, hasVaultKey, onCancel, onConfirm, busy }: {
  open: boolean; hasVaultKey: boolean; onCancel: () => void; onConfirm: (instructions: string) => void; busy: boolean;
}) {
  const { c } = useTheme();
  const [text, setText] = useState("");
  const [instructions, setInstructions] = useState("");
  const ready = text.trim().toLowerCase() === "turn on";
  const steps = [
    "Your nominee asks for the vault and shows proof.",
    "Lyfos checks the request.",
    "Your first contact or backup approves with their own key.",
    "Two other key holders agree.",
    "A 14-day wait begins. You get daily alerts and can stop it with one tap."
  ];
  return (
    <BottomSheet visible={open} onClose={() => !busy && onCancel()}>
      <Txt variant="caption" accessibilityRole="header">Last step</Txt>
      <Txt variant="title2" style={{ marginTop: 6 }}>Turn on your circle.</Txt>
      <Txt variant="body" style={{ marginTop: 10, color: c.text2 }}>
        Lyfos divides the key to your vault into five pieces and locks one piece for each person. No one can open it alone. To release your vault:
      </Txt>
      <View style={{ marginTop: 12, gap: 8 }}>
        {steps.map((t, i) => (
          <View key={t} style={{ flexDirection: "row", gap: 12 }}>
            <Txt variant="body" style={{ color: c.text3, width: 18, fontVariant: ["tabular-nums"] }}>{i + 1}</Txt>
            <Txt variant="body" style={{ flex: 1, color: c.text2 }}>{t}</Txt>
          </View>
        ))}
      </View>
      {!hasVaultKey && (
        <Card tone="danger" style={{ marginTop: 16 }}>
          <Txt variant="body" style={{ color: c.redInk }}>Unlock your vault first. The key never leaves this phone.</Txt>
        </Card>
      )}
      <View style={{ marginTop: 20 }}>
        <Field label="A note for your first contact and backup (optional)">
          <Input value={instructions} onChangeText={setInstructions} multiline numberOfLines={4} style={{ minHeight: 96, textAlignVertical: "top" }} placeholder="What should they do first when the vault is released?" />
        </Field>
        <Field label='Type "turn on" to confirm'>
          <Input value={text} onChangeText={setText} placeholder="turn on" autoCapitalize="none" autoCorrect={false} editable={hasVaultKey && !busy} />
        </Field>
      </View>
      <PrimaryButton onPress={() => onConfirm(instructions)} disabled={!ready || !hasVaultKey} busy={busy} label="Turn on circle" />
      <View style={{ alignItems: "center", marginTop: 4 }}>
        <TapLink label="Not now" onPress={onCancel} />
      </View>
    </BottomSheet>
  );
}

const styles = ({ c }: Theme) => StyleSheet.create({
  empty: { flex: 1, paddingHorizontal: 24, paddingTop: 48 },
  stats: {
    flexDirection: "row", marginTop: 28, paddingVertical: 20,
    borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.hairline
  },
  panel: { marginTop: 16 },
  skel: { height: 44, borderRadius: 8, backgroundColor: c.bgDeep },
  holder: { paddingVertical: 16 },
  holderRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hairline },
  actions: { flexDirection: "row", gap: 16, marginTop: 4, marginLeft: -4 },
  seg: { flex: 1, minHeight: 44, borderRadius: radii.pill, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.hairline, backgroundColor: c.surface, paddingHorizontal: 6 }
});
