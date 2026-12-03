import { Fragment, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { z } from "zod";
import contract from "../../catalog/memory-swarm-v3.json";
import { aodlTopologyGlyph, type TopologyGlyphProps } from "../../lib/aodl";
import { colors, radius, space, type } from "../../theme";

const patterns = {
  fanout: { label: "Fan-out", glyph: "swarm" },
  solo_check: { label: "Solo + check", glyph: "paired" },
  best_of_n: { label: "Best of N", glyph: "parallel" },
  abab: { label: "ABAB critic loop", glyph: "ring" },
  arena: { label: "Arena", glyph: "cluster" },
  solo: { label: "Solo", glyph: "solo" },
  human_gate: { label: "Human approval", glyph: null },
} satisfies Record<string, { label: string; glyph: TopologyGlyphProps["topologyId"] | null }>;

const stageSchema = z.object({
  title: z.string(),
  patterns: z.array(z.enum(["fanout", "solo_check", "best_of_n", "abab", "arena", "solo", "human_gate"])),
  scouts: z.number().int().positive().optional(),
});
const stages = z.record(z.string(), stageSchema).parse(contract.policies.stages);
const dependencyEdges = contract.intentGraph.edges.filter(edge => edge.relation === "dependency");
const replan = contract.intentGraph.edges.find(edge => edge.id === contract.policies.replan.edgeId && edge.relation === "observation");
const Glyph = aodlTopologyGlyph();

export function RippleAodlTopology() {
  const [selected, select] = useState<string | null>(null);
  return <View style={styles.graph} testID="ripple-aodl-topology">
    <View style={styles.heading}>
      <Text style={styles.kicker}>RIPPLE · AODL</Text>
      <Text style={styles.title} accessibilityRole="header">Memory swarm v3</Text>
      <Text style={styles.muted}>{`Contract ${contract.specVersion} · Revision ${contract.revision} · No live snapshot`}</Text>
    </View>
    {contract.intentGraph.nodes.map(node => {
      const stage = stages[node.id];
      if (!stage) return null;
      const expanded = node.id === selected;
      const parent = dependencyEdges.find(edge => edge.to === node.id);
      const parentTitle = parent && stages[parent.from]?.title;
      return <Fragment key={node.id}>
        {parentTitle ? <Text accessibilityLabel={`${parentTitle} precedes ${stage.title}`} style={styles.edge}>↓</Text> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={stage.title}
          accessibilityState={{ expanded }}
          onPress={() => select(expanded ? null : node.id)}
          style={[styles.node, expanded && styles.selected]}
        >
          <View style={styles.glyphs} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {stage.patterns.map(pattern => {
              const glyph = patterns[pattern].glyph;
              return glyph && Glyph ? <Glyph key={pattern} topologyId={glyph} size={stage.patterns.length > 1 ? 24 : 40} state="paused" />
                : glyph ? null : <Text key={pattern} style={styles.gate}>◇</Text>;
            })}
          </View>
          <View style={styles.copy}>
            <Text style={styles.label}>{stage.title}</Text>
            <Text style={styles.muted}>{stage.patterns.map(pattern => patterns[pattern].label).join(" · ")}{stage.scouts ? ` · ${stage.scouts} scouts` : ""}</Text>
          </View>
        </Pressable>
        {expanded ? <View style={styles.detail}>
          <Text style={styles.label}>{`${stage.title} details`}</Text>
          <Text style={styles.muted}>{node.kind === "humanGate" ? "Human approval required before any post." : "Declared in the orchestration contract."}</Text>
          <Text style={styles.muted}>No live card or receipt reported.</Text>
        </View> : null}
        {replan?.from === node.id ? <Text style={styles.loop}>{`↶ Re-plan → ${stages[replan.to]?.title ?? replan.to} · max ${contract.policies.replan.maxAttempts}`}</Text> : null}
      </Fragment>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  graph: { gap: space.xs },
  heading: { gap: space.xs, marginBottom: space.sm },
  kicker: { ...type.small, color: colors.gold, letterSpacing: 1.4 },
  title: { ...type.body, color: colors.text, fontWeight: "700" },
  node: { borderWidth: 1, borderColor: colors.hair, borderRadius: radius.sm, minHeight: 52, flexDirection: "row", alignItems: "center", gap: space.sm, padding: space.sm },
  selected: { borderColor: colors.gold },
  glyphs: { width: 64, flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center" },
  copy: { flex: 1, gap: space.xs },
  label: { ...type.body, color: colors.text, fontWeight: "600" },
  muted: { ...type.small, color: colors.textMuted },
  edge: { ...type.small, color: colors.textMuted, marginLeft: space.md },
  loop: { ...type.small, color: colors.gold, marginLeft: space.md },
  detail: { padding: space.sm, gap: space.xs, borderLeftWidth: 1, borderLeftColor: colors.gold },
  gate: { ...type.body, color: colors.gold, fontSize: 24 },
});
