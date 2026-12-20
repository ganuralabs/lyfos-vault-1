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
import { useTheme } from "../../ThemeContext";
import { gutterFor } from "../../theme";
import { useWindowDimensions } from "react-native";

export function useV2Opener(): { open: (id: string) => Promise<void>; viewer: React.ReactNode } {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const gutter = gutterFor(width);
  const { c } = useTheme();
  const [opened, setOpened] = useState<OpenedDoc | null>(null);
  useEffect(() => () => { opened?.close(); }, [opened]);
  async function open(id: string) {
    try {
      const o = await openV2Document(v2Store, cacheFiles, id);
      if (o.isImage) setOpened(o);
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
        {opened ? <Image source={{ uri: opened.uri }} resizeMode="contain" accessibilityLabel="Document" style={{ flex: 1, margin: gutter }} /> : null}
      </View>
    </Modal>
  );
  return { open, viewer };
}
const st = StyleSheet.create({ btn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" } });
