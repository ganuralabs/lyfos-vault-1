// The document viewer. A push-style screen on `bg`: a 44 pt bar, the title block,
// the document in a well (radius 28, 8 pt padding, image radius 20), a line that
// says it is sealed, and an action bar pinned to the bottom. Opening and error
// states use the ring. Tap the image to open it full screen and pinch to zoom.

import React, { useEffect, useState } from "react";
import { Image, Modal, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, IconName } from "../../icons";
import { Seal } from "../Seal";
import { Button, Press, Txt } from "../../ui";
import { useTheme, useStyles, Theme } from "../../ThemeContext";
import { fontCaps, gutterFor, layout, radii, type } from "../../theme";
import { AREAS, areaById, shortDate } from "../../lib/areas";
import type { OpenedDoc } from "../../lib/keys/docGlue";

export interface DocMeta { title?: string; area?: string; createdAt?: string }
export type ViewerState = { phase: "opening" | "ready" | "error"; id: string; meta?: DocMeta; doc?: OpenedDoc };

const ALL_AREAS = AREAS.map((a) => a.id);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** "Identity · Added 14 Dec 2026". Pure, so it can be reasoned about on its own. */
export function viewerMetaLine(meta?: DocMeta): string {
  const area = areaById(meta?.area)?.label ?? "";
  const added = shortDate(meta?.createdAt);
  return [area, added ? `Added ${added}` : ""].filter(Boolean).join(" · ");
}

function BarButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Press onPress={onPress} accessibilityRole="button" accessibilityLabel={label} scaleTo={0.94} style={st.hit}>
      <Icon name={icon} size={24} color={c.text} />
    </Press>
  );
}

export function DocumentViewer({ state, onClose, onRetry, onShare, onRename, onMore }: {
  state: ViewerState | null; onClose: () => void; onRetry: () => void; onShare: () => void; onRename: () => void; onMore: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { c } = useTheme();
  const s = useStyles(styles);
  const gutter = gutterFor(width);
  const [aspect, setAspect] = useState(1);
  const [zoom, setZoom] = useState(false);
  const uri = state?.doc?.uri;
  useEffect(() => {
    setZoom(false);
    if (!uri) return;
    Image.getSize(uri, (w, h) => { if (w > 0 && h > 0) setAspect(clamp(w / h, 0.7, 1.4)); }, () => undefined);
  }, [uri]);

  const phase = state?.phase;
  const inner = width - gutter * 2 - 16;
  const imgH = Math.min(inner / aspect, height * 0.58);
  const wellH = phase === "ready" ? imgH + 16 : Math.min(inner, height * 0.4) + 16;
  const title = state?.meta?.title || state?.doc?.title || "";
  const line = viewerMetaLine(state?.meta);

  return (
    <Modal visible={!!state} animationType="fade" onRequestClose={() => (zoom ? setZoom(false) : onClose())}>
      <View style={[s.screen, { paddingTop: insets.top }]}>
        <View style={[s.bar, { paddingHorizontal: gutter - 10 }]}>
          <BarButton icon="chevronLeft" label="Back" onPress={onClose} />
          {phase === "ready" ? <BarButton icon="more" label="More" onPress={onMore} /> : null}
        </View>

        <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 16, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
          <Txt variant="heading" numberOfLines={2} accessibilityRole="header">{title || " "}</Txt>
          {line ? <Txt variant="caption" style={{ marginTop: 4 }}>{line}</Txt> : null}

          <View style={[s.well, { height: wellH }]}>
            {phase === "ready" && state?.doc ? (
              <Press onPress={() => setZoom(true)} scaleTo={1} haptic={false} accessibilityRole="imagebutton" accessibilityLabel="Document. Opens full screen." style={s.imgBox}>
                <Image source={{ uri: state.doc.uri }} resizeMode="contain" style={{ width: inner, height: imgH, borderRadius: radii.card, backgroundColor: c.raised }} />
              </Press>
            ) : phase === "error" ? (
              <View style={s.center} accessibilityLiveRegion="polite">
                <Seal size={56} state="error" />
                <Txt variant="bodyMedium" style={{ marginTop: 16, textAlign: "center" }}>Couldn't open this document</Txt>
                <View style={{ marginTop: 8 }}><Button variant="text" label="Try again" onPress={onRetry} /></View>
              </View>
            ) : (
              <View style={s.center} accessibilityLiveRegion="polite">
                <Seal size={56} state="loading" />
                <Txt variant="caption" style={{ marginTop: 16 }}>Opening your document</Txt>
              </View>
            )}
          </View>

          {phase === "ready" ? (
            <View style={s.sealed}>
              <Seal size={16} state="idle" litAreas={ALL_AREAS} />
              <Text maxFontSizeMultiplier={fontCaps.caption} style={s.sealedText}>Sealed on this phone. Only you can open it</Text>
            </View>
          ) : null}
        </ScrollView>

        {phase === "ready" ? (
          <View style={[s.actions, { paddingHorizontal: gutter, paddingBottom: Math.max(insets.bottom, 0) + layout.bottomInset }]}>
            <View style={s.actionBar}>
              <ActionButton icon="share" label="Share" onPress={onShare} />
              <View style={s.sep} />
              <ActionButton icon="edit" label="Rename" onPress={onRename} />
            </View>
          </View>
        ) : null}

        {zoom && state?.doc ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, paddingTop: insets.top }]}>
            <View style={[s.bar, { paddingHorizontal: gutter - 10 }]}>
              <BarButton icon="close" label="Close" onPress={() => setZoom(false)} />
            </View>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }} minimumZoomScale={1} maximumZoomScale={4} bouncesZoom centerContent showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}>
              <Image source={{ uri: state.doc.uri }} resizeMode="contain" accessibilityLabel="Document, full screen" style={{ width, height: height - insets.top - 44 - Math.max(insets.bottom, 0) }} />
            </ScrollView>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function ActionButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { c } = useTheme();
  const s = useStyles(styles);
  return (
    <Press onPress={onPress} accessibilityRole="button" accessibilityLabel={label} scaleTo={1} focusInset pressedStyle={{ backgroundColor: c.raised }} style={s.actionBtn}>
      <Icon name={icon} size={20} color={c.text2} />
      <Text maxFontSizeMultiplier={fontCaps.caption} style={s.actionLabel}>{label}</Text>
    </Press>
  );
}

const styles = ({ c }: Theme) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  well: { marginTop: 24, borderRadius: radii.sheet, padding: 8, backgroundColor: c.raised, overflow: "hidden" },
  imgBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  sealed: { flexDirection: "row", alignItems: "center", marginTop: 16, gap: 8 },
  sealedText: { ...type.caption, color: c.text3, flexShrink: 1 },
  actions: { paddingTop: 8, backgroundColor: c.bg },
  actionBar: { flexDirection: "row", borderRadius: radii.card, backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline, overflow: "hidden" },
  actionBtn: { flex: 1, minHeight: layout.button, alignItems: "center", justifyContent: "center", paddingVertical: 6, gap: 2 },
  actionLabel: { ...type.caption, color: c.text2 },
  sep: { width: StyleSheet.hairlineWidth, backgroundColor: c.hairline },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: layout.header }
});

const st = StyleSheet.create({ hit: { width: 44, height: 44, alignItems: "center", justifyContent: "center" } });
