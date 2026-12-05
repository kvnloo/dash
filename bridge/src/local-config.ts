import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Machine-specific settings (paths, hosts, names) live in the repository's gitignored `.env.local`,
 * never in code; `.env.example` lists every key. Each reader below has a portable default, so a fresh
 * checkout runs without any local file. Secrets stay in `.env`.
 */
type Env = Record<string, string | undefined>;

/** KEY=value lines of a dotenv file (comments, `export ` and surrounding quotes allowed). */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let value = (m[2] ?? "").trim();
    const q = value[0];
    if ((q === '"' || q === "'") && value.endsWith(q) && value.length >= 2) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, "");
    out[m[1]!] = value;
  }
  return out;
}

/** Fill unset keys of `env` from the repo's `.env.local` (or $DASH_ENV_FILE). Set variables always win. */
export function loadLocalEnv(env: Env = process.env, file = env.DASH_ENV_FILE || join(import.meta.dir, "..", "..", ".env.local")): string[] {
  if (!existsSync(file)) return [];
  const loaded: string[] = [];
  for (const [k, v] of Object.entries(parseEnvFile(readFileSync(file, "utf8")))) {
    if (env[k] === undefined) { env[k] = v; loaded.push(k); }
  }
  return loaded;
}

function home(env: Env): string { return env.HOME?.trim() || homedir(); }

/** Root of the zer0 operations data (gate store, supervision, z0live). $DASH_ZER0_DATA, else $XDG_DATA_HOME/zer0. */
export function zer0DataDir(env: Env = process.env): string {
  const explicit = env.DASH_ZER0_DATA?.trim();
  if (explicit) return explicit;
  return join(env.XDG_DATA_HOME?.trim() || join(home(env), ".local", "share"), "zer0");
}

/** Checkout of the oss-factory repo (read-only project registry). $DASH_FACTORY_REPO, else ~/zer0/oss-factory. */
export function factoryRepoDir(env: Env = process.env): string {
  return env.DASH_FACTORY_REPO?.trim() || join(home(env), "zer0", "oss-factory");
}

/** The owner's display name in approval receipts and posted audit text. $DASH_OWNER_NAME, else "The owner". */
export function ownerName(env: Env = process.env): string {
  return env.DASH_OWNER_NAME?.trim() || "The owner";
}
