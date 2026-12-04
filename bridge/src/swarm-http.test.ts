import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSwarmHttpHandler } from "./swarm-http";

const snap = { contractId: "c", revision: 1, generatedAt: 1, nodes: [{ id: "E0", stage: "engine", state: "done", title: "E0" }] };
const get = (h: ReturnType<typeof createSwarmHttpHandler>, path = "/swarm/memory-v3", method = "GET") => h(new Request(`http://x${path}`, { method }));

test("serves a valid snapshot, refuses the unauthorized, ignores other paths", async () => {
  const dir = mkdtempSync(join(tmpdir(), "swarm-"));
  const file = join(dir, "s.json");
  writeFileSync(file, JSON.stringify(snap));
  const ok = createSwarmHttpHandler({ authorize: async () => true, path: file });
  expect((await get(ok))?.status).toBe(200);
  expect(await get(ok, "/other")).toBeNull();
  expect((await get(ok, undefined, "POST"))?.status).toBe(405);
  expect((await get(createSwarmHttpHandler({ authorize: async () => false, path: file })))?.status).toBe(401);
});

test("missing, unset and invalid snapshots are reported, not invented", async () => {
  const dir = mkdtempSync(join(tmpdir(), "swarm-"));
  const bad = join(dir, "bad.json");
  writeFileSync(bad, JSON.stringify({ ...snap, nodes: [{ id: "E0" }] }));
  expect((await get(createSwarmHttpHandler({ authorize: async () => true, path: bad })))?.status).toBe(503);
  expect((await get(createSwarmHttpHandler({ authorize: async () => true, path: join(dir, "none.json") })))?.status).toBe(503);
  delete process.env.DASH_SWARM_SNAPSHOT;
  expect((await get(createSwarmHttpHandler({ authorize: async () => true })))?.status).toBe(404);
});
