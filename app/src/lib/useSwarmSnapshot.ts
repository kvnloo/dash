import { executionToken, type AuthSettings } from "./bridge-auth";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { parseSwarmSnapshot, type SwarmSnapshot } from "../../../shared/swarm-live";
type Source = AuthSettings & { address: string };

/** Polls the bridge's read-only run snapshot. Null means nothing was observed (not paired, no run, or error). */
export function useSwarmSnapshot(settings: Source | null): SwarmSnapshot | null {
  const [snapshot, setSnapshot] = useState<SwarmSnapshot | null>(null);
  useEffect(() => {
    setSnapshot(null);
    if (!settings) return;
    let disposed = false, pending = false;
    const controller = new AbortController();
    async function load() {
      if (pending || disposed || AppState.currentState !== "active" || !settings) return;
      pending = true;
      try {
        const token = await executionToken(settings);
        const response = await fetch(`http://${settings.address}/swarm/memory-v3`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
        const parsed = response.ok ? parseSwarmSnapshot(await response.json()) : null;
        if (!disposed) setSnapshot(parsed);
      } catch { if (!disposed) setSnapshot(null); } finally { pending = false; }
    }
    void load();
    const timer = setInterval(() => void load(), 15000);
    return () => { disposed = true; controller.abort(); clearInterval(timer); };
  }, [settings?.address, settings?.token, settings?.identity]);
  return snapshot;
}
