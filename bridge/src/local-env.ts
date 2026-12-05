// Side-effect import: load the repo's gitignored .env.local before any module reads process.env.
// Entry points import this first; tests never do, so a developer's local values cannot leak into them.
import { loadLocalEnv } from "./local-config";

loadLocalEnv();
