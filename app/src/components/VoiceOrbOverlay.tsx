// One app-wide dotted hero: pointer events pass through everywhere except the orb itself.
import { useEffect, useState } from "react";
import { AccessibilityInfo, AppState, BackHandler, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { debugNavigationRef } from "../debug/nav";
import type { VoiceState } from "../lib/continuous-voice";
import { voiceOrbPhase } from "../lib/voice-orb";
import { voiceLanesFrame } from "../lib/voice-lanes";
import { useZ0LiveLanes } from "../lib/z0live-lanes";
import { annotate } from "../store/annotate";
import { store } from "../store/app";
import { voiceOrbStyle } from "../store/orb-style";
import { surfaceMode } from "../store/ephemeral-mode";
import { createStore } from "../store/createStore";
import { colors, glass, radius, type } from "../theme";
import { AgentOrb } from "./AgentOrb";
import { VoiceLanesSurface } from "./VoiceLanesSurface";

/** A composer tap during an existing call brings attention to the already-live orb. */
const attention = createStore(0);
export function focusVoiceOrbOverlay(): void { attention.set(value => value + 1); }

const captions = {
  connecting: "Connecting", listening: "Listening", hearing: "Hearing",
  thinking: "Thinking", speaking: "Speaking",
};

export function VoiceOrbOverlay({ state, onMute, onEnd }: { state: VoiceState; onMute(): void; onEnd(): void }) {
  const annotating = annotate.use(s => s.active);
  // Learn is a visual surface: its cards and panel stay readable; the header pill and dock keep the call's status and Mute.
  const learning = surfaceMode.use(s => s === "learn");
  const [voiceScreen, setVoiceScreen] = useState(() => debugNavigationRef.getCurrentRoute()?.name === "Voice");
  const requested = attention.use(value => value);
  const [highlight, setHighlight] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", next => setForeground(next !== "background"));
    return () => subscription.remove();
  }, []);
  const live = state.phase !== "idle" && state.phase !== "error";
  // The call keeps running in the background; only the orb's animation stops while nobody can see it.
  const visible = live && foreground && !annotating && !learning && !voiceScreen;
  const { orb, theme } = voiceOrbStyle.use(value => value);
  const reduce = useReducedMotion();
  const settings = store.use(value => value.settings);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const useKit = visible && orb !== "classic" && !failed;
  const lanes = useZ0LiveLanes(settings, (useKit || (visible && expanded)) && !!state.brokerSessionId);
  useEffect(() => setFailed(false), [orb, theme, visible]);
  useEffect(() => { if (!visible) setExpanded(false); }, [visible]);
  useEffect(() => {
    if (!expanded) return;
    const close = () => { setExpanded(false); return true; };
    if (Platform.OS === "web") {
      const key = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
      window.addEventListener("keydown", key);
      return () => window.removeEventListener("keydown", key);
    }
    const back = BackHandler.addEventListener("hardwareBackPress", close);
    return () => back.remove();
  }, [expanded]);
  useEffect(() => {
    const sync = () => setVoiceScreen(debugNavigationRef.getCurrentRoute()?.name === "Voice");
    const unsubscribe = debugNavigationRef.addListener("state", sync);
    sync();
    return unsubscribe;
  }, []);
  useEffect(() => {
    if (!requested || !visible) return;
    setHighlight(true);
    if (Platform.OS !== "web") AccessibilityInfo.announceForAccessibility("Live voice orb. Tap to mute or unmute.");
    const timeout = setTimeout(() => setHighlight(false), 1200);
    return () => clearTimeout(timeout);
  }, [requested, visible]);

  if (state.phase === "idle" || state.phase === "error" || !visible) return null;
  const phase = state.phase === "connecting" ? "connecting" : voiceOrbPhase(state.phase, true);
  const caption = captions[state.phase];
  const classic = orb === "classic";
  const frame = voiceLanesFrame(state, state.brokerSessionId, lanes?.lanes);
  const displayOrb = classic ? "thinking-orbs" : orb;
  if (expanded && !failed) {
    const latest = [...state.lines].reverse();
    const heard = latest.find(line => line.role === "user")?.text.slice(0, 360) ?? "";
    const said = latest.find(line => line.role === "assistant")?.text.slice(0, 360) ?? "";
    const lead = state.lines.at(-1)?.role ?? "user";
    return <View style={[styles.layer, styles.shade]}>
      <View accessibilityViewIsModal style={styles.panel} testID="voice-context-panel">
        <View style={styles.controls}>
          <Pressable style={styles.control} accessibilityRole="button" accessibilityLabel="Minimize live call" onPress={() => setExpanded(false)}><Text style={styles.controlText}>Minimize</Text></Pressable>
          <Pressable style={styles.control} accessibilityRole="button" accessibilityLabel={state.muted ? "Unmute live call" : "Mute live call"} onPress={onMute}><Text style={styles.controlText}>{state.muted ? "Unmute" : "Mute"}</Text></Pressable>
          <Pressable style={styles.control} accessibilityRole="button" accessibilityLabel="End live call" onPress={onEnd}><Text style={styles.controlText}>End call</Text></Pressable>
        </View>
        <View style={styles.content}>
          <VoiceLanesSurface orb={displayOrb} theme={theme} reduce={reduce} frame={frame}
            context={{ events: state.context ?? [], heard, said, lead, status: state.muted ? "Muted" : caption, classic }}
            onFailure={() => { setFailed(true); setExpanded(false); }} />
          {classic ? <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={styles.classic}>
            <AgentOrb size={88} thinking={{ phase }} label="Dash voice" animated={!reduce} />
          </View> : null}
        </View>
      </View>
    </View>;
  }
  return <View pointerEvents="box-none" style={styles.layer}>
    <View pointerEvents="box-none" style={styles.compact}>
    <Pressable
      testID="voice-orb-overlay"
      accessibilityRole="button"
      accessibilityLabel={`${state.muted ? "Unmute" : "Mute"} voice · ${caption}`}
      accessibilityHint="Tap the large orb to toggle the live microphone."
      accessibilityState={{ selected: state.muted }}
      onPress={onMute}
      style={[styles.hit, highlight && styles.focused]}
    >
      {useKit ? <VoiceLanesSurface orb={displayOrb} theme={theme} reduce={reduce} frame={frame} onFailure={() => setFailed(true)} />
        : <AgentOrb size="hero" thinking={{ phase }} label={`Dash voice ${caption}`} />}
      <Text testID="voice-orb-caption" accessibilityLiveRegion="polite" style={styles.caption}>
        {caption}{state.muted ? " · Muted" : ""}
      </Text>
    </Pressable>
    <Pressable style={[styles.control, styles.expand]} accessibilityRole="button" accessibilityLabel="Expand live call" onPress={() => { setFailed(false); setExpanded(true); }}>
      <Text style={styles.controlText}>Expand call</Text>
    </Pressable>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  layer: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", zIndex: 950 },
  compact: { alignItems: "center", paddingTop: 52 },
  shade: { zIndex: 1100, backgroundColor: "rgba(0,0,0,0.84)" },
  panel: { width: "94%", maxWidth: 480, height: "92%", maxHeight: 820, overflow: "hidden", borderRadius: radius.lg, backgroundColor: "#101113", borderWidth: 1, borderColor: glass.hair2 },
  controls: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: glass.hair2 },
  control: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center", paddingHorizontal: 12 },
  expand: { marginTop: 8, borderRadius: radius.pill, backgroundColor: "#101113", borderWidth: 1, borderColor: glass.hair2 },
  controlText: { ...type.body, color: colors.text },
  content: { flex: 1, minHeight: 0 },
  classic: { position: "absolute", top: 90, left: 0, right: 0, alignItems: "center" },
  hit: {
    width: 256, minHeight: 270, justifyContent: "center", alignItems: "center", gap: 8,
    borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth,
    borderColor: glass.hair2, backgroundColor: "rgba(0,0,0,0.90)",
  },
  focused: { borderColor: colors.text, borderWidth: 2 },
  caption: { ...type.body, color: colors.text, textAlign: "center" },
});
