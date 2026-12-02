import AsyncStorage from "@react-native-async-storage/async-storage";
import { createStore } from "./createStore";
import type { KitOrb, KitTheme } from "../lib/voice-lanes-host";
import { LANES_KIT_ORBS, LANES_KIT_THEMES } from "../vendor/lanes-kit/options.generated";

const KEY = "dash.appearance.orb";
export const orbStyles = [
  { id: "sphere", label: "Thinking sphere" },
  { id: "rings", label: "Thinking rings" },
  { id: "face", label: "Bot face" },
] as const;
export type OrbStyle = (typeof orbStyles)[number]["id"];
export const orbStyle = createStore<OrbStyle>("sphere");
const VOICE_KEY = "dash.appearance.voice-orb";
export const voiceOrbStyle = createStore<{ orb: KitOrb | "classic"; theme: KitTheme }>({ orb: "classic", theme: "dash" });

export async function hydrateOrbStyle() {
  const [value, voice] = await Promise.all([AsyncStorage.getItem(KEY).catch(() => null), AsyncStorage.getItem(VOICE_KEY).catch(() => null)]);
  const saved = orbStyles.find(({ id }) => id === value);
  if (saved) orbStyle.set(saved.id);
  if (voice) {
    try {
      const { orb, theme } = JSON.parse(voice);
      if ((orb === "classic" || LANES_KIT_ORBS.includes(orb)) && LANES_KIT_THEMES.includes(theme)) voiceOrbStyle.set({ orb, theme });
    } catch { /* Invalid saved preference: keep the classic orb. */ }
  }
}

export function setVoiceOrbStyle(patch: Partial<ReturnType<typeof voiceOrbStyle.get>>) {
  const value = { ...voiceOrbStyle.get(), ...patch };
  voiceOrbStyle.set(value);
  void AsyncStorage.setItem(VOICE_KEY, JSON.stringify(value)).catch(() => {});
}

export function setOrbStyle(value: OrbStyle) {
  orbStyle.set(value);
  void AsyncStorage.setItem(KEY, value).catch(() => {});
}
