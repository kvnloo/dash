/** Observed run state for the Memory swarm v3 topology. The contract declares; this reports. */
export const SWARM_STAGES = ["probe", "engine", "generated", "integrate", "gate"] as const;
export type SwarmStage = (typeof SWARM_STAGES)[number];
export const SWARM_STATES = ["queued", "running", "done", "failed", "blocked"] as const;
export type SwarmState = (typeof SWARM_STATES)[number];
export interface SwarmReceipt { name: string; passed: number; failed: number }
export interface SwarmNode { id: string; stage: SwarmStage; state: SwarmState; title: string; card?: string; receipt?: SwarmReceipt }
export interface SwarmSnapshot { contractId: string; revision: number; generatedAt: number; nodes: SwarmNode[] }
export interface StageRollup { state: SwarmState; done: number; total: number }

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(set: readonly T[], v: unknown): v is T => typeof v === "string" && (set as readonly string[]).includes(v);
const MAX_NODES = 200;

/** Boundary check: anything malformed makes the whole snapshot unusable, never partially trusted. */
export function parseSwarmSnapshot(raw: unknown): SwarmSnapshot | null {
  if (!record(raw) || typeof raw.contractId !== "string" || !raw.contractId || !Number.isInteger(raw.revision)
    || typeof raw.generatedAt !== "number" || !Array.isArray(raw.nodes) || raw.nodes.length > MAX_NODES) return null;
  const ids = new Set<string>();
  const nodes: SwarmNode[] = [];
  for (const n of raw.nodes) {
    if (!record(n) || typeof n.id !== "string" || !n.id || ids.has(n.id) || typeof n.title !== "string"
      || !oneOf(SWARM_STAGES, n.stage) || !oneOf(SWARM_STATES, n.state)) return null;
    const node: SwarmNode = { id: n.id, stage: n.stage, state: n.state, title: n.title.slice(0, 200) };
    if (typeof n.card === "string" && /^t_[0-9a-f]{8}$/.test(n.card)) node.card = n.card;
    if (record(n.receipt) && typeof n.receipt.name === "string" && Number.isInteger(n.receipt.passed) && Number.isInteger(n.receipt.failed)) {
      node.receipt = { name: n.receipt.name.slice(0, 120), passed: n.receipt.passed as number, failed: n.receipt.failed as number };
    }
    ids.add(n.id); nodes.push(node);
  }
  return { contractId: raw.contractId, revision: raw.revision as number, generatedAt: raw.generatedAt, nodes };
}

/** A stage with no reported nodes has no rollup: it is unobserved, not queued. */
export function stageRollup(snapshot: SwarmSnapshot | null, stage: SwarmStage): StageRollup | null {
  const nodes = snapshot?.nodes.filter(n => n.stage === stage) ?? [];
  if (!nodes.length) return null;
  const done = nodes.filter(n => n.state === "done").length;
  const has = (s: SwarmState) => nodes.some(n => n.state === s);
  const state: SwarmState = has("failed") ? "failed" : has("blocked") ? "blocked" : has("running") ? "running" : done === nodes.length ? "done" : "queued";
  return { state, done, total: nodes.length };
}
