// One adapter per agent CLI. Each adapter knows two things: how to build the
// argv for a turn, and how to turn the CLI's stdout into protocol events.

import type { ReplyPart, AcpStatus } from "../../shared/protocol";
import { PartEmitter, contentText } from "./reply-parts";
import { hermesCliArgv } from "./hermes-session";
import { approvalArgs, type ApprovalEnv } from "./argv-policy";
import { parseHarnessJsonLine } from "./turn-safety";
import { CURSOR_CLOUD_ID, CURSOR_CLOUD_NAME } from "./cursor-cloud";

export interface TurnInput {
  mode?: "steer" | "queue";
  /** Prompt text. Attachment paths are already listed in it (see src/attachments.ts). */
  text: string;
  cwd: string;
  /** Explicit ACP model choice (model config option, else session/set_model); never inferred from a host label. */
  model?: string;
  sessionId?: string;
  profileId?: string;
  /** Files the phone attached, stored on this host. ACP turns also get native blocks. */
  attachments?: readonly { path: string; name: string; mime: string; size: number }[];
}

export interface Sink {
  part?(part: ReplyPart): void;
  session(sessionId: string): void;
  delta(text: string): void;
  /** Short line describing what the agent is doing right now. Empty string clears it. */
  status(text: string, acp?: AcpStatus): void;
  error(message: string): void;
}

export interface TurnParser {
  /** One line of stdout, without the trailing newline. */
  line(line: string): void;
  /** Process exited; flush anything still buffered. */
  end(): void;
}

export interface Harness {
  id: string;
  name: string;
  bin: string;
  argv(input: TurnInput, env?: ApprovalEnv): string[];
  parser(sink: Sink): TurnParser;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function str(value: unknown): value is string {
  return typeof value === "string";
}

function parseJsonLine(line: string, sink?: Sink): Record<string, unknown> | null {
  const parsed = parseHarnessJsonLine(line);
  if (!parsed) return null;
  if (!parsed.ok) {
    sink?.error(parsed.error);
    return null;
  }
  return parsed.value;
}

const STATUS_MAX = 100;

function oneLine(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > STATUS_MAX ? `${flat.slice(0, STATUS_MAX - 1)}…` : flat;
}

/** Turn a tool call into a short human-readable status line. */
function describeTool(name: string, args: unknown): string {
  if (isRecord(args)) {
    if (str(args.command)) return oneLine(`$ ${args.command}`);
    for (const key of ["path", "file_path", "filePath", "file", "pattern", "query", "url"]) {
      const value = args[key];
      if (str(value)) return oneLine(`${name} ${value}`);
    }
  }
  return oneLine(name);
}

// omp and pi share Pi's `--mode json` event stream (session, text_delta, tools).
function sessionNdjsonParser(sink: Sink): TurnParser {
  const outputs = new Map<string, string>();
  const parts = new PartEmitter(part => sink.part?.(part));
  return {
    line(line) {
      const ev = parseJsonLine(line, sink);
      if (!ev) return;
      switch (ev.type) {
        case "session":
          if (str(ev.id)) sink.session(ev.id);
          break;
        case "message_update": {
          const e = ev.assistantMessageEvent;
          if (isRecord(e) && e.type === "text_delta" && str(e.delta)) sink.delta(e.delta);
          if (isRecord(e) && e.type === "thinking_delta") parts.reasoning(e.delta);
          break;
        }
        case "tool_execution_start":
          if (str(ev.toolCallId) && str(ev.toolName)) parts.start(ev.toolCallId, ev.toolName, ev.args);
          if (str(ev.toolName)) sink.status(describeTool(ev.toolName, ev.args));
          break;
        case "tool_execution_update":
          // Pi updates carry a cumulative partialResult; emit only its new suffix.
          if (str(ev.toolCallId)) {
            const text = contentText(ev.partialResult);
            const previous = outputs.get(ev.toolCallId) ?? "";
            parts.output(ev.toolCallId, text.startsWith(previous) ? text.slice(previous.length) : text);
            outputs.set(ev.toolCallId, text);
          }
          break;
        case "tool_execution_end":
          if (str(ev.toolCallId)) {
            const text = contentText(ev.result);
            const previous = outputs.get(ev.toolCallId) ?? "";
            parts.output(ev.toolCallId, text.startsWith(previous) ? text.slice(previous.length) : text, true);
            parts.finish(ev.toolCallId, ev.isError === true);
          }
          sink.status("");
          break;
      }
    },
    end() {},
  };
}

// omp: `--mode json` streams one event per line.
const omp: Harness = {
  id: "omp",
  name: "OMP",
  bin: "omp",
  argv({ text, cwd, sessionId }, env) {
    return [
      "-p",
      "--mode",
      "json",
      ...approvalArgs("omp", env),
      "--cwd",
      cwd,
      ...(sessionId ? ["--resume", sessionId] : []),
      text,
    ];
  },
  parser: sessionNdjsonParser,
};

// codex: `exec --json` emits thread/turn/item events. Messages arrive whole, not as deltas.
const codex: Harness = {
  id: "codex",
  name: "Codex",
  bin: "codex",
  argv({ text, cwd, sessionId }, env) {
    return sessionId
      ? [...approvalArgs("codex", env), "exec", "resume", "--json", "--skip-git-repo-check", sessionId, text]
      : [...approvalArgs("codex", env), "exec", "--json", "--skip-git-repo-check", "-C", cwd, text];
  },
  parser(sink) {
    let emitted = false;
    const parts = new PartEmitter(part => sink.part?.(part));
    const outputs = new Map<string, string>();
    const started = new Set<string>();
    return {
      line(line) {
        const ev = parseJsonLine(line, sink);
        if (!ev) return;
        if (ev.type === "thread.started" && str(ev.thread_id)) {
          sink.session(ev.thread_id);
          return;
        }
        const item = ev.item;
        if (!isRecord(item)) return;
        if (str(item.id)) {
          if (item.type === "reasoning" && ev.type === "item.completed") parts.reasoning(item.text);
          if (["command_execution", "mcp_tool_call", "web_search", "file_change"].includes(String(item.type))) {
            if (!started.has(item.id)) {
              parts.start(item.id, str(item.tool) ? item.tool : String(item.type), item.command ?? item.arguments ?? item.query ?? item.changes);
              started.add(item.id);
            }
            if (str(item.aggregated_output)) {
              const previous = outputs.get(item.id) ?? "";
              parts.output(item.id, item.aggregated_output.startsWith(previous) ? item.aggregated_output.slice(previous.length) : item.aggregated_output, ev.type === "item.completed");
              outputs.set(item.id, item.aggregated_output);
            }
            if (ev.type === "item.completed") {
              if (item.result !== undefined) parts.output(item.id, item.result, true);
              parts.finish(item.id, item.status === "failed" || (typeof item.exit_code === "number" && item.exit_code !== 0));
            }
          }
        }
        if (ev.type === "item.started" || ev.type === "item.updated") {
          switch (item.type) {
            case "command_execution":
              if (str(item.command)) sink.status(oneLine(`$ ${item.command}`));
              break;
            case "reasoning":
              sink.status("Thinking");
              break;
            case "file_change":
              sink.status("Editing files");
              break;
            case "web_search":
              sink.status("Searching the web");
              break;
          }
        } else if (ev.type === "item.completed") {
          if (item.type === "agent_message" && str(item.text)) {
            sink.delta(emitted ? `\n\n${item.text}` : item.text);
            emitted = true;
          }
          sink.status("");
        }
      },
      end() {},
    };
  },
};

// grok and claude both speak the Anthropic Messages wire format over NDJSON.
function anthropicStreamParser(sink: Sink): TurnParser {
  let sawDelta = false;
  const parts = new PartEmitter(part => sink.part?.(part));
  let sawThought = false;
  return {
    line(line) {
      const ev = parseJsonLine(line, sink);
      if (!ev) return;
      switch (ev.type) {
        case "system":
          if (ev.subtype === "init" && str(ev.session_id)) sink.session(ev.session_id);
          break;
        case "stream_event": {
          const e = ev.event;
          if (!isRecord(e)) return;
          if (e.type === "content_block_delta") {
            const d = e.delta;
            if (isRecord(d) && d.type === "thinking_delta") { sawThought = true; parts.reasoning(d.thinking); }
            if (isRecord(d) && d.type === "text_delta" && str(d.text)) {
              sawDelta = true;
              sink.delta(d.text);
            }
          } else if (e.type === "content_block_start") {
            const b = e.content_block;
            if (isRecord(b) && b.type === "tool_use" && str(b.name)) sink.status(oneLine(b.name));
          }
          break;
        }
        case "assistant": {
          const m = ev.message;
          if (!isRecord(m) || !Array.isArray(m.content)) return;
          for (const block of m.content) {
            if (!isRecord(block)) continue;
            if (block.type === "thinking" && !sawThought) parts.reasoning(block.thinking);
            if (block.type === "tool_use" && str(block.name)) {
              if (str(block.id)) parts.start(block.id, block.name, block.input);
              sink.status(describeTool(block.name, block.input));
            } else if (block.type === "text" && str(block.text) && !sawDelta) {
              // CLI built without partial-message support: fall back to whole messages.
              sink.delta(block.text);
            }
          }
          break;
        }
        case "user":
          if (isRecord(ev.message) && Array.isArray(ev.message.content)) for (const block of ev.message.content) {
            if (isRecord(block) && block.type === "tool_result" && str(block.tool_use_id)) { parts.output(block.tool_use_id, block.content, true); parts.finish(block.tool_use_id, block.is_error === true); }
          }
          // Tool results come back as user messages; the tool is finished.
          sink.status("");
          break;
        case "result":
          if (ev.is_error === true) {
            sink.error(str(ev.result) ? ev.result : "The agent reported an error.");
          }
          break;
      }
    },
    end() {},
  };
}

const grok: Harness = {
  id: "grok",
  name: "Grok",
  bin: "grok",
  argv({ text, cwd, sessionId }, env) {
    return [
      "-p",
      text,
      "--output-format",
      "streaming-messages-json",
      "--include-partial-messages",
      ...approvalArgs("grok", env),
      "--cwd",
      cwd,
      ...(sessionId ? ["--resume", sessionId] : []),
    ];
  },
  parser: anthropicStreamParser,
};

const claude: Harness = {
  id: "claude",
  name: "Claude Code",
  bin: "claude",
  argv({ text, sessionId }, env) {
    return [
      "-p",
      text,
      "--output-format",
      "stream-json",
      "--verbose",
      "--include-partial-messages",
      ...approvalArgs("claude", env),
      ...(sessionId ? ["--resume", sessionId] : []),
    ];
  },
  parser: anthropicStreamParser,
};

// hermes: quiet mode prints the final answer, then `session_id: <id>`. No streaming.
const HERMES_NOISE = /^(Warning:|⚠|\s{2}\S.*(gateway|hermes update))/i;

const hermes: Harness = {
  id: "hermes",
  name: "Hermes",
  bin: "hermes",
  argv: hermesCliArgv,
  parser(sink) {
    const lines: string[] = [];
    return {
      line(line) {
        const match = /^session_id:\s*(\S+)\s*$/.exec(line);
        if (match?.[1]) {
          sink.session(match[1]);
          return;
        }
        if (HERMES_NOISE.test(line)) return;
        lines.push(line);
      },
      end() {
        const text = lines.join("\n").trim();
        if (text) sink.delta(text);
      },
    };
  },
};

// pi: Earendil CLI. cwd comes from spawn.
const pi: Harness = {
  id: "pi",
  name: "Pi",
  bin: "pi",
  argv({ text, sessionId }, env) {
    return [
      "--mode",
      "json",
      ...approvalArgs("pi", env),
      ...(sessionId ? ["--session", sessionId] : []),
      "--",
      text,
    ];
  },
  parser: sessionNdjsonParser,
};

// fx: `fx ask --json` emits one object with session_id, output, final_output.
function fxAskParser(sink: Sink): TurnParser {
  const lines: string[] = [];
  return {
    line(line) {
      lines.push(line);
    },
    end() {
      const raw = lines.join("\n").trim();
      if (!raw) return;
      const ev = parseJsonLine(raw, sink);
      if (!ev) return;
      if (str(ev.session_id)) sink.session(ev.session_id);
      const text =
        str(ev.output) && ev.output.length > 0
          ? ev.output
          : str(ev.final_output)
            ? ev.final_output
            : "";
      if (text) sink.delta(text);
    },
  };
}

const fx: Harness = {
  id: "fx",
  name: "fx",
  bin: "fx",
  argv({ text, sessionId }, env) {
    return [
      "ask",
      "--json",
      ...approvalArgs("fx", env),
      ...(sessionId ? ["--resume-id", sessionId] : []),
      "--",
      text,
    ];
  },
  parser: fxAskParser,
};

// Cursor cloud agents run on Cursor's machines through its HTTP API, not a local CLI. The bridge
// runs those turns in src/cursor-cloud.ts; this entry only names the harness in the catalog.
const cursorCloud: Harness = {
  id: CURSOR_CLOUD_ID,
  name: CURSOR_CLOUD_NAME,
  bin: "",
  argv() { throw new Error("Cursor cloud agents have no CLI argv."); },
  parser() { return { line() {}, end() {} }; },
};

export const HARNESSES: readonly Harness[] = [omp, codex, grok, claude, hermes, pi, fx, cursorCloud];


