// Opens a v2 (encrypted) document: images in the document viewer (opening and error
// states included), anything else through the share sheet.
import React, { useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import * as Sharing from "expo-sharing";
import { openV2Document, type OpenedDoc } from "../../lib/keys/docGlue";
import { v2Store, cacheFiles } from "../../lib/keys/docNative";
import { DocumentViewer, type DocMeta, type ViewerState } from "./DocumentViewer";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function useV2Opener(): {
  /** `meta` (title, area, createdAt from the list row) fills the title block while the document decrypts. */
  open: (id: string, meta?: DocMeta) => Promise<void>;
  /** long-press menu for a document row */
  showActions: (id: string, meta?: DocMeta) => void;
  viewer: React.ReactNode;
} {
  const [view, setView] = useState<ViewerState | null>(null);
  const docRef = useRef<OpenedDoc | null>(null);
  const edit = (id: string) => router.push(`/edit-document?docId=${encodeURIComponent(id)}` as any);
  const askMove = (id: string) => Alert.alert("Document", undefined, [
    { text: "Rename", onPress: () => edit(id) },
    { text: "Move to another area", onPress: () => edit(id) },
    { text: "Cancel", style: "cancel" }
  ]);

  function releaseDoc() { docRef.current?.close(); docRef.current = null; }
  useEffect(() => () => { releaseDoc(); }, []);
  function close() { releaseDoc(); setView(null); }

  async function open(id: string, meta?: DocMeta) {
    releaseDoc();
    setView({ phase: "opening", id, meta });
    try {
      const o = await openV2Document(v2Store, cacheFiles, id);
      if (o.isImage) { docRef.current = o; setView({ phase: "ready", id, meta: { title: o.title, ...meta }, doc: o }); }
      else {
        // Let the viewer dismiss before the share sheet presents, or iOS drops it.
        setView(null);
        await sleep(350);
        try { await Sharing.shareAsync(o.uri, { mimeType: o.mime }); } finally { o.close(); }
      }
    } catch (e) {
      if ((e as any)?.name === "VaultLockedError") { setView(null); router.push("/unlock-v2" as any); }
      else setView({ phase: "error", id, meta });
    }
  }

  const viewer = (
    <DocumentViewer
      state={view}
      onClose={close}
      onRetry={() => { if (view) open(view.id, view.meta); }}
      onShare={() => { const d = docRef.current; if (d) Sharing.shareAsync(d.uri, { mimeType: d.mime }).catch(() => undefined); }}
      onRename={() => { if (view) { const id = view.id; close(); edit(id); } }}
      onMore={() => { if (view) { const id = view.id; Alert.alert("Document", undefined, [
        { text: "Rename", onPress: () => { close(); edit(id); } },
        { text: "Move to another area", onPress: () => { close(); edit(id); } },
        { text: "Cancel", style: "cancel" }
      ]); } }}
    />
  );
  return { open, showActions: (id) => askMove(id), viewer };
}
