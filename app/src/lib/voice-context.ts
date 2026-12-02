// Call-local projection. A broker final answer is displayable, not independently verified.
// Keep the payload small and never couple a visual update to voice delivery.
export type VoiceContextEvent = { at: number } & (
  | { type: "ask"; id: string; text: string }
  | { type: "answer"; id: string; version: number; text: string; lane?: string }
  | { type: "speak" | "heard"; id: string; version: number }
);
export type VoiceContextChange =
  | { type: "ask"; id: string; text: string }
  | { type: "answer"; id: string; text: string; lane?: string }
  | { type: "speak" | "heard"; id: string; version: number };

/** One question is one slot. A late result cannot become the answer to a different question. */
export function appendVoiceContext(events: readonly VoiceContextEvent[], change: VoiceContextChange, now: number): readonly VoiceContextEvent[] {
  const at = Math.max(now, (events.at(-1)?.at ?? 0) + 1);
  const clean = (text: string, cap: number) => text.replace(/\s+/g, " ").trim().slice(0, cap);
  if (change.type === "ask") {
    if (events.some(event => event.type === "ask" && event.id === change.id)) return events;
    // Bound the timeline by complete slots, not partial event windows.
    const asks = events.filter(event => event.type === "ask");
    const keep = new Set(asks.slice(-7).map(event => event.id));
    return [...events.filter(event => keep.has(event.id)), { ...change, text: clean(change.text, 180), at }];
  }
  if (!events.some(event => event.type === "ask" && event.id === change.id)) return events;
  const answers = events.filter((event): event is Extract<VoiceContextEvent, { type: "answer" }> => event.type === "answer" && event.id === change.id);
  const latest = answers.at(-1);
  if (change.type === "answer") {
    const text = clean(change.text, 360);
    if (!text || latest?.text === text || answers.length >= 8) return events;
    return [...events, { ...change, text, version: (latest?.version ?? 0) + 1, at }];
  }
  if (!latest || latest.version !== change.version || events.some(event => event.type === change.type && event.id === change.id && event.version === change.version)) return events;
  return [...events, { ...change, at }];
}
