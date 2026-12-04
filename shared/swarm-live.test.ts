import { expect, test } from "bun:test";
import { parseSwarmSnapshot, stageRollup } from "./swarm-live";

const base = { contractId: "c-r1", revision: 1, generatedAt: 1, nodes: [
  { id: "E0", stage: "engine", state: "done", title: "E0 ingest", card: "t_310902c5", receipt: { name: "E0.receipt.json", passed: 3, failed: 0 } },
  { id: "Q0", stage: "engine", state: "running", title: "Q0 canary" },
  { id: "G", stage: "generated", state: "queued", title: "G deps" },
] };

test("rejects malformed snapshots whole", () => {
  expect(parseSwarmSnapshot(null)).toBeNull();
  expect(parseSwarmSnapshot({ ...base, nodes: [{ ...base.nodes[0], state: "weird" }] })).toBeNull();
  expect(parseSwarmSnapshot({ ...base, nodes: [base.nodes[0], base.nodes[0]] })).toBeNull();
  expect(parseSwarmSnapshot({ ...base, nodes: [{ ...base.nodes[0], stage: "nope" }] })).toBeNull();
});

test("drops card ids that are not kanban ids", () => {
  const s = parseSwarmSnapshot({ ...base, nodes: [{ ...base.nodes[0], card: "../etc/passwd" }] });
  expect(s?.nodes[0]?.card).toBeUndefined();
});

test("rolls stages up; unobserved stages have no rollup", () => {
  const s = parseSwarmSnapshot(base);
  expect(stageRollup(s, "engine")).toEqual({ state: "running", done: 1, total: 2 });
  expect(stageRollup(s, "generated")).toEqual({ state: "queued", done: 0, total: 1 });
  expect(stageRollup(s, "probe")).toBeNull();
  expect(stageRollup(null, "engine")).toBeNull();
});

test("failed outranks running; all done is done", () => {
  const failed = parseSwarmSnapshot({ ...base, nodes: [{ ...base.nodes[0], state: "failed" }, base.nodes[1]] });
  expect(stageRollup(failed, "engine")?.state).toBe("failed");
  const done = parseSwarmSnapshot({ ...base, nodes: [base.nodes[0]] });
  expect(stageRollup(done, "engine")?.state).toBe("done");
});
