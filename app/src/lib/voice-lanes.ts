import type { Z0LiveLanes } from "../../../shared/z0live-lanes";
import type { VoiceState } from "./continuous-voice";

type LaneState = "idle" | "thinking" | "answered" | "failed";
type CallPhase = "idle" | "connecting" | "listening" | "thinking" | "speaking";
export interface VoiceLanesFrame {
  call: CallPhase;
  board: { epoch: number; entries: []; lanes: Record<string, LaneState> };
  config: { id: string; label?: string; model?: string }[];
}

/** The legacy bridge poll follows the newest session globally, not necessarily our call.
 * Use it only when its ID matches the ID minted for this Dash call. The inbox routes are
 * already scoped to this call and supply lanes that actually answered even without the poll.
 */
export function voiceLanesFrame(state: VoiceState, sessionId?: string, sample?: Z0LiveLanes): VoiceLanesFrame {
  const matches = sessionId && sample?.sessionId === sessionId ? sample.lanes : [];
  const lanes = new Map<string, LaneState>();
  const config: VoiceLanesFrame["config"] = [];
  for (const route of state.routes ?? []) {
    if (route.lane !== "unknown" && /^[a-z0-9][\w.:-]{0,63}$/i.test(route.lane)) lanes.set(route.lane, "answered");
  }
  for (const lane of matches) {
    lanes.set(lane.id, lane.status === "working" ? "thinking" : lane.status === "error" ? "failed" : lane.handoff ? "answered" : lanes.get(lane.id) ?? "idle");
    config.push({ id: lane.id, label: lane.name, model: lane.model });
  }
  const phase = state.phase;
  const call = state.muted || phase === "error" ? "idle" : phase === "hearing" ? "listening" : phase;
  return { call, board: { epoch: 0, entries: [], lanes: Object.fromEntries(lanes) }, config };
}

type KitSink = { setCall(state: CallPhase): void; update(board: VoiceLanesFrame["board"], config: VoiceLanesFrame["config"]): void };

/** Shared by the offline host and tests; duplicate polls must not grow kit history. */
export function applyVoiceLanesFrame(kit: KitSink, next: VoiceLanesFrame, previous?: VoiceLanesFrame): void {
  if (previous?.call !== next.call) kit.setCall(next.call);
  if (!previous || JSON.stringify(previous.board) !== JSON.stringify(next.board) || JSON.stringify(previous.config) !== JSON.stringify(next.config)) {
    kit.update(next.board, next.config);
  }
}
