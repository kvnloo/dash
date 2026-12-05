import { createContext, useContext, useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { LiveIntent } from "../../../../shared/live";
import type { EphemeralKind } from "../../vendor/ephemeral-ui/kinds.generated";
import { colors, radius, space, type } from "../../theme";
import { PressScale } from "../PressScale";
import { CatalogEphemeralCard } from "./CatalogEphemeralCard";

type Spec = { kind: EphemeralKind; app: string };
type Card = { id: string; spec: Spec; onIntent?: (value: LiveIntent) => boolean };
type Pin = Card & { thread: string; expanded: boolean };
const Pins = createContext<{ current: Pin | null; pin(card: Card): void; toggle(): void; unpin(): void } | null>(null);
const label = ({ app, kind }: Spec) => `${app} ${kind}`;

export function EphemeralPins({ thread, children }: { thread?: string; children: ReactNode }) {
  const [pin, setPin] = useState<Pin | null>(null);
  const current = pin?.thread === thread ? pin : null;
  return <Pins.Provider value={{
    current,
    pin: card => { if (thread) setPin({ ...card, thread, expanded: false }); },
    toggle: () => setPin(prev => prev && prev.thread === thread ? { ...prev, expanded: !prev.expanded } : prev),
    unpin: () => setPin(prev => prev?.thread === thread ? null : prev),
  }}>{children}</Pins.Provider>;
}

export function TranscriptEphemeralCard({ id, kind, app, onIntent }: { id?: string; kind: EphemeralKind; app: string; onIntent?: (value: LiveIntent) => boolean }) {
  const pins = useContext(Pins);
  const spec: Spec = { kind, app };
  if (id && pins?.current?.id === id) return <Text style={styles.receipt}>Pinned to input bar · {label(spec)}</Text>;
  return <>
    <CatalogEphemeralCard kind={kind} app={app} onIntent={onIntent} />
    {id && pins ? <PressScale accessibilityRole="button" accessibilityLabel={`Pin ${label(spec)} to input bar`}
      onPress={() => pins.pin({ id, spec, onIntent })} style={styles.button}><Text style={styles.text}>Pin to input bar</Text></PressScale> : null}
  </>;
}

export function EphemeralPinDock() {
  const pins = useContext(Pins);
  const { height } = useWindowDimensions();
  if (!pins?.current) return null;
  const { id, spec, onIntent, expanded } = pins.current;
  return <View style={styles.dock} testID="ephemeral-pin-dock">
    {expanded ? <ScrollView style={{ maxHeight: Math.floor(height * 0.4) }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
      <CatalogEphemeralCard key={id} kind={spec.kind} app={spec.app} onIntent={onIntent} />
    </ScrollView> : null}
    <View style={styles.rail}>
      <PressScale accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded} accessibilityLabel={`Pinned ${label(spec)}`}
        onPress={pins.toggle} style={[styles.button, styles.chip]}><Text numberOfLines={1} style={styles.text}>{label(spec)} · {expanded ? "Collapse" : "Expand"}</Text></PressScale>
      <PressScale accessibilityRole="button" accessibilityLabel={`Unpin ${label(spec)}`}
        onPress={pins.unpin} style={styles.button}><Text style={styles.text}>Unpin</Text></PressScale>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  dock: { marginHorizontal: 12, gap: space.xs },
  rail: { flexDirection: "row", gap: space.xs },
  chip: { flexShrink: 1 },
  button: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.hair },
  text: { ...type.small, color: colors.gold },
  receipt: { ...type.small, color: colors.textMuted },
});
