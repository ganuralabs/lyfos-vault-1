// Manage accounts: add / rename / remove per category.
// Doubles as first-time setup when the balance sheet is empty.

import React, { useMemo, useState } from "react";
import { View, Alert, Pressable, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";

import { Screen, Txt, Input, PrimaryButton, LinkText, Press } from "../src/ui";
import { useApp } from "../src/AppContext";
import { useTheme } from "../src/ThemeContext";
import { BackButton, FlatGroup, FlatRow, useGutter } from "../src/components/settings/kit";
import { BALANCE_SHEET_CATEGORIES, categoryById, monthKey, snapshotForMonth } from "../src/lib/balanceSheet";

export default function SetupScreen() {
  const { vault } = useApp();
  if (!vault) return null;
  return <SetupInner />;
}

function SetupInner() {
  const { vault, save } = useApp();
  const { c, statusBar } = useTheme();
  const gutter = useGutter();
  const existing = vault.balanceSheet?.accounts ?? [];
  const isManage = existing.length > 0;
  const [accounts, setAccounts] = useState<any[]>(existing);
  const [openCategory, setOpenCategory] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const byCat = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const cat of BALANCE_SHEET_CATEGORIES) m.set(cat.id, []);
    for (const a of accounts) m.get(a.category)?.push(a);
    return m;
  }, [accounts]);

  function addAccount(catId: string) {
    if (!draftName.trim()) return;
    const cat = categoryById(catId);
    if (!cat) return;
    setAccounts((prev) => [...prev, {
      id: `acc_${(globalThis as any).crypto?.randomUUID?.().slice(0,8) ?? Math.random().toString(36).slice(2,10)}`,
      category: catId, kind: cat.kind, name: draftName.trim(),
      createdAt: new Date().toISOString()
    }]);
    setDraftName("");
  }

  function removeAccount(id: string) {
    const acc = accounts.find((a) => a.id === id);
    if (!acc) return;
    const hasHistory = vault?.balanceSheet?.snapshots?.some((s: any) => (s.values?.[id] ?? 0) > 0);
    if (hasHistory) {
      Alert.alert(
        `Remove "${acc.name}"?`,
        `Past values stay in your monthly history but stop counting toward future net worth.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Remove", style: "destructive", onPress: () => setAccounts((prev) => prev.filter((a) => a.id !== id)) }
        ]
      );
    } else {
      setAccounts((prev) => prev.filter((a) => a.id !== id));
    }
  }

  async function finish() {
    if (accounts.length === 0) return;
    setBusy(true);
    try {
      const bs = vault.balanceSheet ?? { accounts: [], snapshots: [], goal: null };
      await save((v) => ({ ...v, balanceSheet: { ...bs, accounts } }), "Balance sheet accounts updated");
      // Route into the update flow if any newly added accounts lack a current-month value
      const currentSnap = snapshotForMonth(bs.snapshots ?? [], monthKey());
      const hasUnseen = accounts.some((a) => {
        const isNew = !existing.find((e: any) => e.id === a.id);
        return isNew && !currentSnap?.values?.[a.id];
      });
      router.replace(hasUnseen ? "/update" : "/(tabs)/home");
    } finally {
      setBusy(false);
    }
  }

  const label = accounts.length === 0
    ? "Add at least one account"
    : isManage
      ? `Save · ${accounts.length} ${accounts.length === 1 ? "account" : "accounts"}`
      : `Continue · ${accounts.length} ${accounts.length === 1 ? "account" : "accounts"}`;

  return (
    <Screen>
      <StatusBar style={statusBar} />
      <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
        <View style={{ height: 48, justifyContent: "center", paddingHorizontal: 8 }}><BackButton /></View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 8, paddingBottom: 120 }}>
          <Txt variant="caption">{isManage ? "Manage accounts" : "Set up balance sheet"}</Txt>
          <Txt variant="title1" accessibilityRole="header" style={{ marginTop: 8 }}>
            {isManage ? "Rename, add, or remove." : "List what you own and what you owe."}
          </Txt>
          <Txt variant="body" style={{ marginTop: 12, color: c.text2 }}>
            {isManage
              ? "Past monthly history stays attached to each account. Removed accounts stop counting from this month forward."
              : "Add an account name under each category. Values come next."}
          </Txt>

          <View style={{ marginTop: 32 }}>
            <FlatGroup>
              {BALANCE_SHEET_CATEGORIES.map((cat) => {
                const list = byCat.get(cat.id) ?? [];
                const open = openCategory === cat.id;
                return (
                  <FlatRow
                    key={cat.id}
                    title={cat.label}
                    subtitle={cat.hint}
                    value={list.length > 0 ? String(list.length) : undefined}
                    expanded={open}
                    onPress={() => { setOpenCategory(open ? null : cat.id); setDraftName(""); setRenamingId(null); }}
                  >
                    {open ? (
                      <View style={{ paddingBottom: 16 }}>
                        {list.map((acc) => (
                          <View key={acc.id} style={{ minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                            {renamingId === acc.id ? (
                              <Input
                                value={renameDraft}
                                onChangeText={setRenameDraft}
                                autoFocus
                                accessibilityLabel="Account name"
                                onBlur={() => { if (renameDraft.trim()) setAccounts((p) => p.map((a) => a.id === acc.id ? { ...a, name: renameDraft.trim() } : a)); setRenamingId(null); setRenameDraft(""); }}
                                style={{ flex: 1, paddingVertical: 8 }}
                              />
                            ) : (
                              <Pressable style={{ flex: 1, minHeight: 44, justifyContent: "center" }} accessibilityRole="button" accessibilityLabel={`Rename ${acc.name}`} onPress={() => { setRenamingId(acc.id); setRenameDraft(acc.name); }}>
                                <Txt variant="folio">{acc.name}</Txt>
                              </Pressable>
                            )}
                            <View style={{ minHeight: 44, justifyContent: "center", marginLeft: 12 }}>
                              <LinkText onPress={() => removeAccount(acc.id)} style={{ color: c.redInk }}>Remove</LinkText>
                            </View>
                          </View>
                        ))}
                        <View style={{ flexDirection: "row", gap: 8, marginTop: list.length ? 8 : 0 }}>
                          <Input
                            value={draftName}
                            onChangeText={setDraftName}
                            onSubmitEditing={() => addAccount(cat.id)}
                            accessibilityLabel={`New ${cat.label} account name`}
                            placeholder={cat.id === "cash" ? "HDFC savings" : cat.id === "investments" ? "Equity mutual funds" : "Account name"}
                            style={{ flex: 1 }}
                          />
                          <Press
                            onPress={() => addAccount(cat.id)}
                            accessibilityRole="button"
                            accessibilityLabel={`Add to ${cat.label}`}
                            disabled={!draftName.trim()}
                            style={{ backgroundColor: draftName.trim() ? c.inkBtn : c.inkOff, minHeight: 48, minWidth: 64, paddingHorizontal: 18, justifyContent: "center", alignItems: "center", borderRadius: 9999 }}
                          >
                            <Txt variant="callout" style={{ fontWeight: "600", color: draftName.trim() ? c.onInk : c.text3 }}>Add</Txt>
                          </Press>
                        </View>
                      </View>
                    ) : null}
                  </FlatRow>
                );
              })}
            </FlatGroup>
          </View>

          <PrimaryButton onPress={finish} disabled={accounts.length === 0} busy={busy} label={label} style={{ marginTop: 32 }} />
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}
