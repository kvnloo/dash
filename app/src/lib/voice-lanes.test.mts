import assert from "node:assert/strict";
import { test } from "node:test";
import { voiceLanesFrame, applyVoiceLanesFrame } from "./voice-lanes.ts";
import type { VoiceState } from "./continuous-voice";
import type { Z0LiveLanes } from "../../../shared/z0live-lanes";

const voice: VoiceState = { phase: "thinking", muted: false, lines: [], routes: [{ lane: "fast", ms: 250 }, { lane: "unknown", ms: 400 }] };
const sample: Z0LiveLanes = { sessionId: "call-a", updated: 100, now: 100, lanes: [
  { id: "fast", name: "Fast", model: "gpt-mini", since: 99, status: "working" },
  { id: "small", name: "Small", since: 98, status: "error" },
] };

test("only the local call's matching projection can add in-progress lanes", () => {
  assert.deepEqual(voiceLanesFrame(voice, "call-b", sample).board.lanes, { fast: "answered" });
  assert.deepEqual(voiceLanesFrame(voice, "call-a", sample).board.lanes, { fast: "thinking", small: "failed" });
  assert.deepEqual(voiceLanesFrame({ ...voice, routes: [] }).board.lanes, {});
});

test("voice updates call state, deduplicates the lane snapshot and carries no transcript to the visualizer", () => {
  const calls: unknown[][] = [];
  const kit = { setCall: (state: string) => { calls.push(["call", state]); }, update: (board: unknown, config: unknown) => { calls.push(["lanes", board, config]); } };
  const initial = voiceLanesFrame(voice, "call-a", sample);
  const next = voiceLanesFrame({ ...voice, phase: "hearing", muted: true, lines: [{ role: "user", text: "private transcript" }] }, "call-a", sample);
  applyVoiceLanesFrame(kit, initial);
  applyVoiceLanesFrame(kit, next, initial);
  applyVoiceLanesFrame(kit, next, next);
  assert.deepEqual(calls, [["call", "thinking"], ["lanes", initial.board, initial.config], ["call", "idle"]]);
  assert.ok(!JSON.stringify(next).includes("private transcript"));
});
