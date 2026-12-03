import type { VoiceState } from "./continuous-voice";

/** The native foreground service that keeps a live call (peer + microphone) running when Dash leaves the screen. */
export interface CallServiceHost {
  start(muted: boolean): void;
  stop(): void;
  setMuted(muted: boolean): void;
  /** Notification taps. Returns the unsubscribe. */
  onAction(listener: (action: "hangup" | "mute") => void): () => void;
}

export const callServiceWanted = (phase: VoiceState["phase"]): boolean => phase !== "idle" && phase !== "error";

/**
 * Ties the service to the call phase and nothing else: running exactly while a call is up, whatever
 * the app's foreground state. Idempotent, so every render can call sync().
 */
export function bindCallService(host: CallServiceHost | null, handlers: { hangup(): void; mute(): void; startFailed?(error: unknown): void }) {
  let running = false;
  let muted = false;
  const unsubscribe = host?.onAction(action => { if (action === "hangup") handlers.hangup(); else handlers.mute(); });
  return {
    sync(state: Pick<VoiceState, "phase" | "muted">): void {
      if (!host) return;
      if (!callServiceWanted(state.phase)) {
        if (running) { running = false; host.stop(); }
        return;
      }
      if (!running) {
        // Android may refuse the start (not visible, missing permission). Stay not-running so the next phase change retries.
        try { host.start(state.muted); running = true; muted = state.muted; } catch (error) { handlers.startFailed?.(error); }
        return;
      }
      if (muted !== state.muted) { muted = state.muted; host.setMuted(muted); }
    },
    dispose(): void { unsubscribe?.(); if (running) { running = false; host?.stop(); } },
  };
}
