import { Pressable, StyleSheet, Text, View } from "react-native";
import { orbStyle, orbStyles, setOrbStyle, setVoiceOrbStyle, voiceOrbStyle } from "../store/orb-style";
import { colors, glass, radius, space, type } from "../theme";
import { LANES_KIT_ORBS, LANES_KIT_THEMES } from "../vendor/lanes-kit/options.generated";
import { AgentOrb } from "./AgentOrb";

export function OrbStylePicker() {
  const selected = orbStyle.use(value => value);
  const voice = voiceOrbStyle.use(value => value);
  return <View style={styles.group}>
    <View accessibilityRole="radiogroup" accessibilityLabel="Orb style" style={styles.row}>
    {orbStyles.map(({ id, label }) => <Pressable key={id} accessibilityRole="radio" accessibilityLabel={label}
      aria-checked={selected === id} onPress={() => setOrbStyle(id)}
      style={[styles.option, selected === id && styles.selected]}>
      <AgentOrb variant={id} thinking={{ phase: "thinking" }} size={28} animated={false} />
      <Text style={styles.label}>{label}</Text>
    </Pressable>)}
    </View>
    <Text style={styles.label}>Live call orb</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel="Live call orb" style={styles.row}>
      {(["classic", ...LANES_KIT_ORBS] as const).map(orb => <Pressable key={orb} accessibilityRole="radio"
        aria-checked={voice.orb === orb} onPress={() => setVoiceOrbStyle({ orb })}
        style={[styles.choice, voice.orb === orb && styles.selected]}>
        <Text style={styles.label}>{orb === "classic" ? "Classic" : label(orb)}</Text>
      </Pressable>)}
    </View>
    {voice.orb !== "classic" && <>
      <Text style={styles.label}>Lane theme</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Lane theme" style={styles.row}>
        {LANES_KIT_THEMES.map(theme => <Pressable key={theme} accessibilityRole="radio"
          aria-checked={voice.theme === theme} onPress={() => setVoiceOrbStyle({ theme })}
          style={[styles.choice, voice.theme === theme && styles.selected]}><Text style={styles.label}>{label(theme)}</Text></Pressable>)}
      </View>
    </>}
  </View>;
}

const label = (id: string) => id.replace(/(^|-)([a-z])/g, (_match, separator: string, initial: string) => `${separator ? " " : ""}${initial.toUpperCase()}`);

const styles = StyleSheet.create({
  group: { gap: space.sm },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  choice: { minHeight: 44, minWidth: 64, justifyContent: "center", alignItems: "center", paddingHorizontal: space.sm, borderWidth: 1, borderColor: glass.hair, borderRadius: radius.md, backgroundColor: glass.fill },
  option: { flexGrow: 1, alignItems: "center", padding: space.sm, gap: space.xs, borderWidth: 1, borderColor: glass.hair, borderRadius: radius.md, backgroundColor: glass.fill },
  selected: { borderColor: colors.accent, backgroundColor: glass.fillNavStrong },
  label: { ...type.small, color: colors.text },
});
