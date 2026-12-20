// Opens a v2 (encrypted) document: images in a full-screen viewer, anything else through the share sheet.
import React, { useEffect, useState } from "react";
import { Alert, Image, Modal, Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import * as Sharing from "expo-sharing";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { openV2Document, OPEN_FAILED_MESSAGE, type OpenedDoc } from "../../lib/keys/docGlue";
import { v2Store, cacheFiles } from "../../lib/keys/docNative";
import { Glass } from "../Glass";
import { Icon } from "../../icons";
import { Txt, tap } from "../../ui";
import { useTheme } from "../../ThemeContext";
import { gutterFor } from "../../theme";
import { useWindowDimensions } from "react-native";

export function useV2Opener(): { open: (id: string) => Promise<void>; /** long-press menu for a document card */ showActions: (id: string) => void; viewer: React.ReactNode } {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);
  const { c } = useTheme();
  const [opened, setOpened] = useState<OpenedDoc | null>(null);
  const [openedId, setOpenedId] = useState("");
  const edit = (id: string) => router.push(`/edit-document?docId=${encodeURIComponent(id)}` as any);
  function showActions(id: string) { Alert.alert("Document", undefined, [{ text: "Rename or move", onPress: () => edit(id) }, { text: "Cancel", style: "cancel" }]); }
  useEffect(() => () => { opened?.close(); }, [opened]);
  async function open(id: string) {
    try {
      const o = await openV2Document(v2Store, cacheFiles, id);
      if (o.isImage) { setOpenedId(id); setOpened(o); }
      else { try { await Sharing.shareAsync(o.uri, { mimeType: o.mime }); } finally { o.close(); } }
    } catch (e) {
      if ((e as any)?.name === "VaultLockedError") router.push("/unlock-v2" as any);
      else Alert.alert("Couldn't open", OPEN_FAILED_MESSAGE);
    }
  }
  const viewer = (
    <Modal visible={!!opened} animationType="fade" onRequestClose={() => setOpened(null)}>
      <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top + 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={() => setOpened(null)} style={{ alignSelf: "flex-start", marginLeft: gutter }}>
          <Glass style={st.btn}><Icon name="close" size={19} color={c.text} /></Glass>
        </Pressable>
        <Pressable accessibilityRole="link" accessibilityLabel="Rename or move" hitSlop={8} onPress={() => { tap(); setOpened(null); edit(openedId); }}
          style={{ position: "absolute", top: insets.top + 8, right: gutter, minHeight: 44, justifyContent: "center" }}>
          <Txt variant="callout" style={{ color: c.text2 }}>Rename or move</Txt>
        </Pressable>
        {opened ? <Image source={{ uri: opened.uri }} resizeMode="contain" accessibilityLabel="Document" style={{ flex: 1, margin: gutter }} /> : null}
      </View>
    </Modal>
  );
  return { open, showActions, viewer };
}
const st = StyleSheet.create({ btn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" } });
