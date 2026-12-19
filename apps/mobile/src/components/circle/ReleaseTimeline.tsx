// "What happens": three steps on a single hairline. First time it scrolls in
// per session the line draws top to bottom and each dot pops. Reduce Motion:
// drawn.

import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";
import { Txt } from "../../ui";
import { useMotion, useStyles, Theme } from "../../ThemeContext";
import { motion } from "../../theme";

const STEPS = [
  { title: "Three of five confirm.", body: "No single person can open it, not even Lyfos." },
  { title: "You have 14 days to stop it.", body: "Alerts reach you everywhere. One tap cancels." },
  { title: "Your nominee receives it.", body: "Only the records you marked for emergency release." }
];

let playedThisSession = false;

export function ReleaseTimeline() {
  const s = useStyles(styles);
  const { reduce } = useMotion();
  const [h, setH] = useState(0); // distance from the first dot to the last
  const play = !reduce && !playedThisSession;
  const line = useSharedValue(play ? 0 : 1);
  useEffect(() => {
    if (!play || h === 0) return;
    playedThisSession = true;
    line.value = withTiming(1, { duration: 600, easing: Easing.bezier(...motion.bezier.easeOut) });
  }, [play, h]);
  const lineStyle = useAnimatedStyle(() => ({ height: h * line.value }));

  return (
    <View accessibilityRole="list">
      <Animated.View style={[s.line, lineStyle]} />
      {STEPS.map((step, i) => (
        <View key={step.title} style={s.item} onLayout={i === STEPS.length - 1 ? (e) => setH(e.nativeEvent.layout.y) : undefined} accessible accessibilityLabel={`Step ${i + 1}. ${step.title} ${step.body}`}>
          <Dot delay={play ? 200 + i * 220 : 0} animate={play} />
          <View style={{ flex: 1 }}>
            <Txt variant="title3">{step.title}</Txt>
            <Txt variant="body" style={s.body}>{step.body}</Txt>
          </View>
        </View>
      ))}
    </View>
  );
}

function Dot({ delay, animate }: { delay: number; animate: boolean }) {
  const s = useStyles(styles);
  const sc = useSharedValue(animate ? 0 : 1);
  useEffect(() => {
    if (animate) sc.value = withDelay(delay, withSpring(1, motion.spring.pop));
  }, [animate]);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: sc.value }] }));
  return <Animated.View style={[s.dot, a]} />;
}

const styles = ({ c }: Theme) => StyleSheet.create({
  line: { position: "absolute", left: 4, top: 12, width: StyleSheet.hairlineWidth * 2, backgroundColor: c.hairline },
  item: { flexDirection: "row", gap: 20, paddingBottom: 24, alignItems: "flex-start" },
  dot: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: c.text, marginTop: 8 },
  body: { color: c.text2, fontSize: 14, lineHeight: 20, marginTop: 2 }
});
