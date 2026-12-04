import { readFileSync } from "node:fs";
import { parseSwarmSnapshot } from "../../shared/swarm-live";

/**
 * GET /swarm/memory-v3: the latest observed run snapshot, read-only. The producer writes the file
 * atomically; DASH_SWARM_SNAPSHOT names it. Unset or invalid is "no snapshot", never an invented one.
 */
export function createSwarmHttpHandler(options: { authorize(request: Request): Promise<boolean>; path?: string }) {
  return async (request: Request): Promise<Response | null> => {
    if (new URL(request.url).pathname !== "/swarm/memory-v3") return null;
    if (!await options.authorize(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
    if (request.method !== "GET") return Response.json({ error: "method not allowed" }, { status: 405 });
    const path = options.path ?? process.env.DASH_SWARM_SNAPSHOT;
    if (!path) return Response.json({ error: "no snapshot configured" }, { status: 404 });
    try {
      const snapshot = parseSwarmSnapshot(JSON.parse(readFileSync(path, "utf8")));
      if (!snapshot) return Response.json({ error: "snapshot invalid" }, { status: 503 });
      return Response.json(snapshot, { headers: { "Cache-Control": "no-store" } });
    } catch {
      return Response.json({ error: "snapshot unavailable" }, { status: 503 });
    }
  };
}
