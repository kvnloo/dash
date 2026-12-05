import "./src/local-env"; // machine-specific settings from the gitignored .env.local; must stay first
import { createVoiceTurbo } from "./src/voice-turbo";
import { createAndroidUpdateHandler } from "./src/android-update";
import { repositoryRoot } from "./src/chat-index/workspace";
// Dash bridge: a WebSocket server on your tailnet that runs agent CLIs on this
// machine and streams their output to the phone.
//
//   bun bridge/index.ts
//
// Env: DASH_PORT (4747), DASH_HOST (detected Tailscale IPv4 only), DASH_CWD (launch dir).
//
// Turns outlive sockets. A phone that locks its screen drops the WebSocket; on
// reconnect it sends `attach` with the last seq it saw and the bridge replays
// the rest. Finished turns are kept for RETAIN_MS so late reattaches still work.

import { ToolDetails } from "./src/tool-details";
import { NoticeService, tryStartNoticeServer } from "./src/notices";
import { UiControlHub, createUiControlHttpHandler, type UiControlPeer } from "./src/ui-control-http";
import { redact, statusUpdate } from "./src/reply-parts";
import type { ReplyPart } from "../shared/protocol";
import { GateService } from "./src/gate/service";
import { GateStore } from "./src/gate/store";
import type { GateServerMessage } from "../shared/protocol";
import { statSync } from "node:fs";
import { homedir, hostname, userInfo } from "node:os";
import { basename, join } from "node:path";
import {
  CHATS_FEATURE,
  NOTICE_MODE_FEATURE,
  UI_CONTROL_FEATURE,
  type NoticeMode,
  MODEL_SELECTION_FEATURE,
  PROTOCOL_VERSION,
  chatKey,
  parseClientMessage,
  type ChatSummary,
  type HistoryMessage,
  type HarnessInfo,
  type HostInfo,
  type AcpStatus,
  type ServerMessage,
  type TurnEvent,
} from "../shared/protocol";
import { claimSession, currentOrCreateSession, startBoundSession } from "./pair";
import { isTailnetIPv4, loadBridgeSecrets, resolveBridgeHost } from "./src/bridge-security";
import { BridgeAuth, configuredIdentity, type BridgePrincipal } from "./src/z0bridge-identity";
import { createPairingHttpHandler } from "./src/pairing-http";
import { playPairCode } from "./pair-audio";
import { decodePairAudio } from "./pair-decode";
import { collectRoster, readLiveTranscript, SelfHost } from "./src/roster";
import { peerRosterCollector } from "./src/peer-roster";
import { AGENTSVIEW_PREFIX, agentsviewMachineId, agentsviewPath, isSelfArchiveProfile, rosterArchiveHead } from "./src/agentsview-sessions";
import { ChatIndexClient } from "./src/chat-index/client";
import { createT3CodeSource } from "./src/t3code";
import { createChatsHttpHandler } from "./src/chat-index/http";
import { hermesWsPage } from "./src/chat-index/hermes-src";
import { sidecarPath } from "./src/chat-index/sidecar";
import { isCatalogHarness } from "../shared/catalog";
import { runHermesSession } from "./src/hermes-session";
import { streamHermesSession } from "./src/hermes-stream";
import { liveArgv } from "./src/hermes-live";
import { sendGatewayMessage } from "./src/hermes-steer";
import { sessionPhaseHttp } from "./src/hermes-phase";
import { sessionWorkersHttp } from "./src/hermes-workers";
import { z0liveLanesHttp, z0liveStateHttp } from "./src/z0live-state";
import { councilRunHttp } from "./src/council-run";
import { councilSessionHttp } from "./src/council-session";
import { voiceBootstrap } from "./src/voice-bootstrap";
import { createVoiceStatusHttpHandler, voiceStatus } from "./src/voice-status";
import { flowTraceHttp } from "./src/flow-trace-http";
const handleFlowTrace = flowTraceHttp(process.env.DASH_DEBUG_FLOW_TRACE === "1");
import { activityHttp } from "./src/hermes-activity";
const nativeActivityHttp = activityHttp((profile, session) => hermesSessions.nativeActivity(profile, session));
import { hermesSessions, hermesSessionAgentId } from "./src/hermes-sessions";
import { awaitHandoff, awaitRunningTurn, chooseHermesRoute, claimContinuation, queueContinuation, HandoffAborted, handoffText, liveText, planContinuation, dashReplyBusy, steerFallsBackToQueue, trackRunningTurn, type HandoffState } from "./src/hermes-continue";
import type { LiveOwner } from "./src/hermes-owner";
import { z0bridgeHermes } from "./src/z0bridge-hermes";
import { HARNESSES, type Harness, type Sink, type TurnInput } from "./src/harnesses";
import { acpCommand, AcpSupervisor, type AcpHandle } from "./src/acp/supervisor";
import { CURSOR_CANCELLED, CURSOR_CLOUD_ID, CursorCloud, cursorHarnessInfo, cursorProfileId, isCursorAgentId, runCursorTurn } from "./src/cursor-cloud";
import { AcpPermissionRouter } from "./src/acp/permission-port";
import { PermissionBroker, type PermissionNotice } from "./src/permission-broker";
import { remoteClaudeHistory } from "./src/remote-history";
import { remoteAcpCommand, remoteHostFor, remoteHosts, remoteRouteIds, remoteTurnProblem, type RemoteHost } from "./src/remote-hosts";
import {
  CANCELLED_EXIT_CODE,
  TIMEOUT_EXIT_CODE,
  attachSocket,
  detachSocket,
  pruneStaleUtterances,
  nonZeroExitMessage,
  replayAfter,
  timeoutMessage,
  turnTimeoutMs,
  waitForExitOrTimeout,
} from "./src/turn-safety";
import { speechAvailable, transcribe, warmup } from "./speech";
import { AttachmentError, AttachmentStore, promptWithAttachments, type StoredAttachment } from "./src/attachments";
import { createFilesHttpHandler } from "./src/files-http";
import { compactionEnabled, contextHttp } from "./src/context-http";
import { createSuggestionsHttpHandler } from "./src/suggestions-http";
import { LiveSurface } from "./src/live-surface";
import { createModelsHttpHandler } from "./src/models-http";
import { loadRoles } from "./src/model-roles";
import { ThinkingSummarizer } from "./src/thinking-summary";
import { TurnSummaries } from "./src/turn-summaries";
import { createSupervisionHttpHandler } from "./src/supervision-http";
import { createPostureHttpHandler } from "./src/posture-http";
import { createOrchestraHttpHandler } from "./src/orchestra-http";
import { createSwarmHttpHandler } from "./src/swarm-http";
import { createHostsHttpHandler } from "./src/hosts-http";
import { createPhoneQueueHttpHandler } from "./src/phone-queue-http";
import { createRoadmapHttpHandler } from "./src/roadmap-http";
import { createPmHttpHandler } from "./src/pm-http";
import { createBridgeHealthHttpHandler, DRAIN_MESSAGE } from "./src/health";
import { createTraceRoute } from "./src/trace-route";
import { createTriageHttpHandler } from "./src/triage-http";
import { SecretBroker, createSudoHttpHandler } from "./src/secret-broker";
import { bunRun, defaultShareDirs, shareRoots } from "./src/share";
import { acknowledgeSocketPing, BRIDGE_WS_IDLE_TIMEOUT_SECONDS } from "./src/ws-keepalive";

// ---------------------------------------------------------------------------
// Turns: one spawned process, a replayable event log, and a set of listeners
// ---------------------------------------------------------------------------

type Socket = Bun.ServerWebSocket<SocketData>;

interface SocketData {
  principal: BridgePrincipal;
  stopIdentityWatch?: () => void;
  stopNotices?: () => void;
  stopChatPosts?: () => void;
  noticeMode: NoticeMode;
  stopSecrets?: () => void;
  /** Turn ids this socket is subscribed to. */
  turns: Set<string>;
  gateSend?: (message: GateServerMessage) => void;
  /** Set once this phone advertises agent UI control (ui_control_hello). */
  uiControl?: UiControlPeer;
}

/** Batches text deltas so a fast model doesn't turn into hundreds of tiny frames per second. */
const FLUSH_MS = 40;
const STDERR_TAIL = 2000;
/** How long a finished turn stays replayable. */
const RETAIN_MS = 10 * 60 * 1000;
const MAX_RETAINED = 50;
const acpSupervisor = new AcpSupervisor();
/** Turns that run on another computer (DASH_REMOTE_HOSTS) are admitted separately: they use none of this host. */
const remoteAcpSupervisor = new AcpSupervisor();
/**
 * ACP permission requests wait for the owner: the PermissionCard on the phone. One owner per
 * bridge; a decision is accepted only from a socket subscribed to that turn.
 */
const PERMISSION_PRINCIPAL = "owner";
const permissions = new AcpPermissionRouter(new PermissionBroker(), (_principal: string, notice: PermissionNotice) => {
  const turn = turns.get(notice.turnId);
  if (!turn) return;
  const message = notice.type === "permission_request"
    ? { ...notice, options: notice.options.map(option => ({ ...option })) }
    : { ...notice };
  for (const ws of turn.listeners) sendTo(ws, message);
});

class Turn implements Sink {
  readonly events: TurnEvent[] = [];
  readonly listeners = new Set<Socket>();
  finished = false;
  /** True only after the final done frame has been emitted to listeners. */
  settled = false;

  readonly details = new ToolDetails();
  part(part: ReplyPart): void {
    if (part.kind === "reasoning") this.reasoning(part.text);
    else if (part.kind === "tool_start") this.summaries?.action(`${part.name} · ${part.summary}`);
    const preview = this.details.preview(part);
    if (!preview) return;
    this.flush();
    this.emit({ type: "status", id: this.id, seq: 0, text: "", part: preview });
  }
  private summaries: TurnSummaries | undefined;
  enableSummaries(): void {
    try {
      const roles = loadRoles();
      this.summaries = new TurnSummaries(this.id, new ThinkingSummarizer(() => roles), summary => {
        this.emit({ type: "status", id: this.id, seq: 0, text: "", summary });
      });
    } catch { /* Invalid role config disables summaries, never the user's turn. */ }
  }
  reasoning(text: string): void { this.summaries?.reasoning(text); }

  private buffer = "";
  private timer: ReturnType<typeof setTimeout> | null = null;
  private cancelled = false;
  private proc: Bun.Subprocess<"ignore", "pipe", "pipe"> | null = null;
  private abort: AbortController | null = null;
  private acp: AcpHandle | null = null;
  /** Last two characters of text sent so far; used to separate prose around tool calls. */
  private textTail = "";
  private breakPending = false;

  constructor(
    readonly id: string,
    readonly harness: Harness,
    readonly voice = false,
  ) {}

  /** Host profile that owns this Hermes turn's session, once known. */
  private hermesProfile?: string;
  private workspaceRepo?: string;
  private hermesTransport?: "api" | "acp" | "z0bridge" | "gateway";
  /** Set for Cursor cloud turns: the session is a cloud agent id, the profile is `cursor-cloud:<id>`. */
  private cursorAgent = false;
  private cursorSession?: string;
  /** Ends this turn's entry in the running-turn registry, so queued follow-ups go after it (#498). */
  private untrack?: () => void;

  start(input: TurnInput, remote?: RemoteHost): void {
    if (!remote && !input.sessionId) this.workspaceRepo = repositoryRoot(input.cwd);
    if (input.model && !remote && ((this.harness.id === "hermes" && input.sessionId) || process.env.DASH_ENABLE_LEGACY_CLI === "1")) {
      this.endWithout("Model switching requires an ACP-controlled session on this host; no prompt was submitted.");
      return;
    }
    if (input.mode === "steer" && (this.harness.id !== "hermes" || !input.sessionId)) { this.endWithout("Steer requires a gateway-hosted Hermes session."); return; }
    // A spoken turn is transcribed before it starts, so a cancel can arrive
    // while there is no process to kill yet.
    if (this.cancelled || this.finished) return;
    if (remote) {
      // The session lives on another computer: run that computer's ACP adapter over SSH.
      log("turn.remote", { id: this.id, harness: this.harness.id, machine: remote.machine, session: "resume" });
      this.runAcp(remoteAcpCommand(remote, this.harness.id, input.cwd), input, undefined, undefined, { spawnCwd: DEFAULT_CWD, timeoutMs: turnTimeoutMs() });
      return;
    }
    if (this.harness.id === "hermes" && input.sessionId) {
      this.continueHermes(input);
      return;
    }
    if (this.harness.id === CURSOR_CLOUD_ID) {
      this.runCursor(input);
      return;
    }
    if (process.env.DASH_ENABLE_LEGACY_CLI !== "1") {
      const command = acpCommand(this.harness.id);
      if (!command) {
        this.endWithout(`${this.harness.name} ACP unavailable. Install its maintained ACP adapter on the host.`);
        return;
      }
      let env: Record<string, string> | undefined;
      if (this.harness.id === "hermes") {
        // A new chat with a Hermes bot (`hermes:<profile>`) runs in that profile's home. Any other
        // new Hermes chat lands in the bridge's own HERMES_HOME profile. Name the profile so the
        // phone keeps one conversation when the roster reports that session.
        const bot = hermesBotProfile(input.profileId);
        const home = bot ? hermesSessions.homeOf(bot) : undefined;
        if (bot && !home) { this.endWithout(`No Hermes profile "${bot}" on ${HOST_NAME}.`); return; }
        if (bot && home) env = { HERMES_HOME: home };
        this.hermesProfile = bot ?? hermesSessions.profileForHome(process.env.HERMES_HOME?.trim() || join(homedir(), ".hermes"));
        this.hermesTransport = "acp";
        if (bot) log("hermes.bot", { id: this.id, profile: bot });
      }
      this.runAcp(command, input, env, undefined, { timeoutMs: turnTimeoutMs() });
      return;
    }
    if (this.harness.id === "hermes") {
      this.startHermes(input);
      return;
    }
    this.spawnCli(input);
  }

  /** A Cursor cloud agent turn: launch or follow up over Cursor's API, then poll (src/cursor-cloud.ts). */
  private runCursor(input: TurnInput): void {
    const abort = new AbortController();
    this.abort = abort;
    this.cursorAgent = true;
    log("turn.start", { id: this.id, harness: CURSOR_CLOUD_ID, resume: Boolean(input.sessionId) });
    void runCursorTurn({ client: new CursorCloud(), input, sink: this, signal: abort.signal, timeoutMs: turnTimeoutMs() }).then(
      code => {
        if (this.finished) return;
        const exit = this.cancelled ? CANCELLED_EXIT_CODE : code === CURSOR_CANCELLED ? CANCELLED_EXIT_CODE : code;
        this.finish(exit);
        log("turn.end", { id: this.id, harness: CURSOR_CLOUD_ID, exitCode: exit });
      },
      error => {
        if (this.finished) return;
        if (this.cancelled) { this.finish(CANCELLED_EXIT_CODE); return; }
        this.error(error instanceof Error ? error.message : "Cursor cloud turn failed");
        this.finish(1);
        log("turn.end", { id: this.id, harness: CURSOR_CLOUD_ID, exitCode: 1 });
      },
    );
  }

  private runAcp(command: string[], input: TurnInput, env?: Record<string, string>, release?: () => void, connection?: { spawnCwd?: string; timeoutMs: number }): void {
    try {
      // The id keys the agent's usage_update readings; /chat/context looks them up by harness, not by turn.
      this.acp = (connection?.spawnCwd ? remoteAcpSupervisor : acpSupervisor).start({ id: this.harness.id, command, input, sink: this, env, ...connection, permissions: { principalId: PERMISSION_PRINCIPAL, turnId: this.id, broker: permissions.port } });
      void this.acp.done.then(
        () => { release?.(); this.finish(0); },
        error => {
          release?.();
          if (this.cancelled) this.finish(CANCELLED_EXIT_CODE);
          else { this.error(error instanceof Error ? error.message : "ACP turn failed"); this.finish(1); }
        },
      );
    } catch (error) {
      release?.();
      this.endWithout(error instanceof Error ? error.message : "ACP could not start");
    }
  }

  private handoff(state: HandoffState, owner: LiveOwner): void {
    const handoff = { state, surface: owner.surface, host: HOST_NAME };
    this.flush();
    this.emit({ type: "status", id: this.id, seq: 0, text: handoffText(handoff), handoff });
  }

  /**
   * Reply into an existing Hermes session. A gateway-hosted CLI/TUI owner is one viewer of the
   * gateway that runs the session: the reply goes into that gateway now (next turn, or queued
   * behind a running one). Only a standalone owner that runs its own agent keeps the session:
   * then the reply waits (queued, nothing sent) until it closes. See src/hermes-continue.ts.
   */
  private continueHermes(input: TurnInput): void {
    const sessionId = input.sessionId;
    const target = sessionId ? hermesSessions.target(input.profileId, sessionId) : undefined;
    if (!sessionId || !target) { this.endWithout("Unknown or ambiguous Hermes profile/session."); return; }
    this.hermesProfile = target.profile;
    // Steering is a control message into the current turn, not a second continuation.
    let release: (() => void) | undefined = input.mode === "steer" ? () => {} : claimContinuation(target.profile, sessionId);
    const abort = new AbortController();
    this.abort = abort;
    log("turn.start", { id: this.id, harness: "hermes", cwd: input.cwd, resume: true });
    void (async () => {
      let handedOff = false;
      try {
        if (!release) {
          // An earlier Dash message in this session is still queued or running: wait in line (#498).
          this.flush();
          this.emit({ type: "status", id: this.id, seq: 0, text: "Queued behind your earlier message.", delivery: "queued", deliveryAt: Date.now() });
          log("hermes.queue", { id: this.id, waited: "dash-reply" });
          release = await queueContinuation(target.profile, sessionId, abort.signal);
          if (this.cancelled || this.finished) return;
        }
        const hosting = (owner: LiveOwner) => hermesSessions.ownerHosting(target.profile, sessionId, owner);
        const plan = planContinuation(hermesSessions.liveOwner(target.profile, sessionId), hosting, hermesSessions.gatewayHosted(target.profile, sessionId));
        if (steerFallsBackToQueue(input.mode, plan.kind, input.mode === "steer" && dashReplyBusy(target.profile, sessionId))) {
          // No gateway hosts this session (often Dash's own turn is running it): send it as the next turn.
          release = await queueContinuation(target.profile, sessionId, abort.signal);
          input = { ...input, mode: "queue" };
          this.flush();
          this.emit({ type: "status", id: this.id, seq: 0, text: "This session can't be steered here; queued for the next turn.", delivery: "queued", deliveryAt: Date.now() });
          log("hermes.steer", { id: this.id, fallback: "queue" });
        }
        if (plan.kind !== "live" && await awaitRunningTurn(sessionId, abort.signal)) log("hermes.queue", { id: this.id, waited: "dash-turn" });
        if (this.cancelled || this.finished) return;
        this.untrack ??= trackRunningTurn(sessionId);
        if (plan.kind === "live") {
          if (plan.owner) this.status(liveText(plan.owner.surface, HOST_NAME));
          log("hermes.live", { id: this.id, surface: plan.owner?.surface ?? "none", hosting: "gateway" });
        }
        const waited = plan.kind !== "handoff" ? undefined : await awaitHandoff({
          // Only an owner that runs its own agent blocks; a gateway viewer that appears meanwhile does not.
          owner: () => { const owner = hermesSessions.liveOwner(target.profile, sessionId); return owner && hosting(owner) === "standalone" ? owner : undefined; },
          signal: abort.signal,
          onQueued: owner => { this.handoff("queued", owner); log("hermes.handoff", { id: this.id, state: "queued", surface: owner.surface }); },
        });
        if (waited) { this.handoff("sending", waited); log("hermes.handoff", { id: this.id, state: "sending", surface: waited.surface }); }
        if (this.cancelled || this.finished) return;
        if (plan.kind === "live") {
          // Into the owning gateway, as one more client of the live session (src/hermes-live.ts).
          const hermesBin = Bun.which("hermes");
          const route = chooseHermesRoute({ home: hermesSessions.homeOf(target.profile), acpCommand: null, liveArgv: hermesBin ? liveArgv(hermesBin, sessionId) : null });
          if (route.kind !== "live") throw new Error(route.kind === "unavailable" ? route.reason : "No live route.");
          this.hermesTransport = "gateway";
          log("hermes.path", { path: "gateway" });
          const result = await sendGatewayMessage({ argv: route.argv, home: route.home, sessionId, text: input.text, mode: input.mode, sink: this, cwd: input.cwd, signal: abort.signal, delivery: (delivery, text) => {
            this.flush();
            this.emit({ type: "status", id: this.id, seq: 0, text, delivery, deliveryAt: Date.now() });
          } });
          if (this.cancelled) { if (!this.finished) this.finish(CANCELLED_EXIT_CODE); return; }
          if (this.finished) return;
          this.session(result.sessionId);
          this.finish(0);
          log("turn.end", { id: this.id, harness: "hermes", exitCode: 0, path: "gateway" });
          return;
        }
        // Prefer the host's z0bridge daemon (ACP to `hermes -p <profile> acp`) once any live
        // owner has handed off. Fall back only when z0bridge is not running; its answer is final.
        const z0 = await z0bridgeHermes.ready();
        if (z0) {
          this.hermesTransport = "z0bridge";
          log("hermes.path", { path: "z0bridge" });
          const outcome = await z0bridgeHermes.continue(z0, { profile: target.profile, sessionId, text: input.text }, this, abort.signal);
          if (this.finished) return;
          if (this.cancelled || outcome.exitCode === "cancelled") { this.finish(CANCELLED_EXIT_CODE); return; }
          if (outcome.exitCode === 1) this.error(outcome.message);
          this.finish(outcome.exitCode);
          log("turn.end", { id: this.id, harness: "hermes", exitCode: outcome.exitCode, path: "z0bridge" });
          return;
        }
        const route = chooseHermesRoute({ api: target.api, home: hermesSessions.homeOf(target.profile), acpCommand: acpCommand("hermes") });
        if (route.kind === "unavailable") throw new Error(route.reason);
        if (route.kind === "live") throw new Error("Live route chosen without a live owner. Nothing was sent.");
        if (route.kind === "acp") {
          this.hermesTransport = "acp";
          log("hermes.path", { path: "acp" });
          handedOff = true;
          this.runAcp(route.command, input, { HERMES_HOME: route.home }, release, { timeoutMs: turnTimeoutMs() });
          return;
        }
        this.hermesTransport = "api";
        // Native SSE: deltas and tool steps reach the phone live, and a long turn is bounded by
        // silence rather than a total timeout (the plain /chat call gave up after 120 s).
        const result = await streamHermesSession({ api: route.api, sessionId, text: input.text, sink: this, signal: abort.signal });
        if (this.cancelled) { if (!this.finished) this.finish(CANCELLED_EXIT_CODE); return; }
        if (this.finished) return;
        this.session(result.sessionId);
        this.finish(0);
        log("turn.end", { id: this.id, harness: "hermes", exitCode: 0, path: "api-stream", streamed: result.streamed });
      } catch (error) {
        if (this.cancelled) { if (!this.finished) this.finish(CANCELLED_EXIT_CODE); return; }
        if (this.finished) return;
        this.error(error instanceof HandoffAborted ? error.message : String(error));
        this.finish(1);
      } finally {
        if (!handedOff) release?.();
      }
    })();
  }

  private startHermes(input: TurnInput): void {
    const abort = new AbortController();
    this.abort = abort;
    log("turn.start", {
      id: this.id,
      harness: "hermes",
      cwd: input.cwd,
      resume: Boolean(input.sessionId),
    });
    void (async () => {
      try {
        const target = input.sessionId ? hermesSessions.target(input.profileId, input.sessionId) : undefined;
        if (target) this.hermesProfile = target.profile;
        if (input.sessionId && !target?.api) throw new Error("No native API configured for this Hermes profile. History is read-only until the host configures DASH_HERMES_APIS. CLI resume is not attempted.");
        const result = await runHermesSession({
          input,
          api: target?.api,
          env: process.env,
          log,
          signal: abort.signal,
        });
        if (this.cancelled) {
          if (!this.finished) this.finish(CANCELLED_EXIT_CODE);
          return;
        }
        if (this.finished) return;
        if (result.path === "cli") {
          this.spawnCli(input);
          return;
        }
        if (result.sessionId) this.session(result.sessionId);
        if (result.text) this.delta(result.text);
        this.finish(0);
        log("turn.end", { id: this.id, harness: "hermes", exitCode: 0, path: result.path });
      } catch (error) {
        if (this.cancelled) {
          if (!this.finished) this.finish(CANCELLED_EXIT_CODE);
          return;
        }
        if (this.finished) return;
        this.error(String(error));
        this.finish(1);
      }
    })();
  }

  private spawnCli(input: TurnInput): void {
    if (this.cancelled || this.finished) return;
    const parser = this.harness.parser(this);
    const proc = Bun.spawn([this.harness.bin, ...this.harness.argv(input)], {
      cwd: input.cwd,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0", TERM: "dumb" },
    });
    this.proc = proc;
    log("turn.start", {
      id: this.id,
      harness: this.harness.id,
      pid: proc.pid,
      cwd: input.cwd,
      resume: Boolean(input.sessionId),
    });

    let stderrTail = "";
    const stdoutDone = readLines(proc.stdout, (line) => {
      try {
        parser.line(line);
      } catch (error) {
        log("turn.parse_error", { id: this.id, error: String(error) });
      }
    });
    const stderrDone = readLines(proc.stderr, (line) => {
      stderrTail = `${stderrTail}${line}\n`.slice(-STDERR_TAIL);
    });

    void (async () => {
      const timeoutMs = turnTimeoutMs();
      const { exitCode, timedOut } = await waitForExitOrTimeout(proc, timeoutMs);
      await Promise.all([stdoutDone, stderrDone]);
      parser.end();
      if (this.cancelled) {
        this.finish(CANCELLED_EXIT_CODE);
      } else if (timedOut) {
        this.error(timeoutMessage(this.harness.name, timeoutMs));
        this.finish(TIMEOUT_EXIT_CODE);
      } else {
        if (exitCode !== 0) {
          this.error(nonZeroExitMessage(this.harness.name, exitCode, stderrTail));
        }
        this.finish(exitCode);
      }
      log("turn.end", { id: this.id, harness: this.harness.id, exitCode, cancelled: this.cancelled, timedOut });
    })();
  }

  cancel(): void {
    if (this.cancelled || this.finished) return;
    this.cancelled = true;
    if (this.cursorSession) void new CursorCloud().stop(this.cursorSession);
    if (this.acp) { void this.acp.cancel(); return; }
    this.abort?.abort();
    if (!this.proc) {
      this.finish(CANCELLED_EXIT_CODE);
      return;
    }
    const proc = this.proc;
    proc.kill("SIGTERM");
    setTimeout(() => {
      if (proc.exitCode === null) proc.kill("SIGKILL");
    }, 3000);
  }

  /** Send every event after `afterSeq` to one socket. */
  replay(ws: Socket, afterSeq: number): void {
    for (const event of replayAfter(this.events, afterSeq)) sendTo(ws, event);
  }

  /** Re-subscribe after a drop: flush the coalesced batch, then replay. */
  attach(ws: Socket, afterSeq: number): void {
    for (const event of attachSocket(this, ws, afterSeq)) sendTo(ws, event);
  }

  // Sink -------------------------------------------------------------------

  session(sessionId: string): void {
    if (this.harness.id === "hermes" && !this.finished) this.untrack ??= trackRunningTurn(sessionId);
    this.flush();
    if (this.cursorAgent) {
      this.cursorSession = sessionId;
      this.emit({ type: "session", id: this.id, seq: 0, sessionId, hostId: SELF.id(), harnessId: this.harness.id, profileId: cursorProfileId(sessionId), transport: "cloud" });
      return;
    }
    this.emit({ type: "session", id: this.id, seq: 0, sessionId, ...(this.workspaceRepo ? { repoRoot: this.workspaceRepo } : {}), hostId: SELF.id(), harnessId: this.harness.id, profileId: this.hermesProfile ? hermesSessionAgentId(this.hermesProfile, sessionId) : process.env.DASH_PROFILE_ID ?? "default", transport: this.hermesTransport ?? (this.hermesProfile ? "api" : process.env.DASH_ENABLE_LEGACY_CLI === "1" ? "legacy" : "acp") });
  }

  /** What we heard, for a turn the user spoke rather than typed. */
  transcript(text: string): void {
    this.emit({ type: "transcript", id: this.id, seq: 0, text });
  }

  /** End a turn that never spawned: transcription failed, or heard nothing. */
  endWithout(message?: string): void {
    if (this.finished) return;
    if (message) this.error(message);
    this.finish(message ? 1 : 0);
  }

  delta(text: string): void {
    if (!text) return;
    this.summaries?.endBlock();
    if (this.breakPending) {
      // Prose resumed after a tool call. Models rarely emit the separator themselves.
      this.breakPending = false;
      if (!this.textTail.endsWith("\n") && !text.startsWith("\n")) text = `\n\n${text.trimStart()}`;
    }
    this.buffer += text;
    this.textTail = (this.textTail + text).slice(-2);
    if (this.timer === null) this.timer = setTimeout(() => this.flush(), FLUSH_MS);
  }

  status(text: string, acp?: AcpStatus): void {
    if (text && text !== "Thinking") this.summaries?.action(text);
    this.flush();
    if (text && this.textTail) this.breakPending = true;
    this.emit({ type: "status", id: this.id, seq: 0, text: redact(text), ...(acp ? { acp: { sessionId: acp.sessionId, update: statusUpdate(acp.update) } } : {}) });
  }

  error(message: string): void {
    this.flush();
    this.emit({ type: "error", id: this.id, seq: 0, message });
  }

  private finish(exitCode: number): void {
    if (this.finished) return;
    this.flush();
    this.finished = true;
    this.untrack?.();
    const done = () => {
      this.emit({ type: "done", id: this.id, seq: 0, exitCode });
      this.settled = true;
      setTimeout(() => {
        if (turns.get(this.id) === this) turns.delete(this.id);
      }, RETAIN_MS);
      pruneTurns();
      maybeFinishDrain();
    };
    if (this.summaries) void this.summaries.finish().then(done, done);
    else done();
  }

  flush(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.buffer) {
      const text = this.buffer;
      this.buffer = "";
      this.emit({ type: "delta", id: this.id, seq: 0, text });
    }
  }

  private emit(event: TurnEvent): void {
    event.seq = this.events.length + 1;
    this.events.push(event);
    for (const ws of this.listeners) sendTo(ws, event);
  }
}

const turns = new Map<string, Turn>();
/** Retained finished turns are replayable but never count as running agents. */
function runningTurns(): number {
  let running = 0;
  for (const turn of turns.values()) if (!turn.settled) running++;
  return running;
}
function activeVoiceSessions(): number {
  let voice = 0;
  for (const turn of turns.values()) if (!turn.settled && turn.voice) voice++;
  return voice;
}

function pruneTurns(): void {
  let retained = 0;
  for (const turn of turns.values()) if (turn.settled) retained++;
  if (retained <= MAX_RETAINED) return;
  for (const [id, turn] of turns) {
    if (retained <= MAX_RETAINED) break;
    if (turn.settled) {
      turns.delete(id);
      retained--;
    }
  }
}

async function readLines(
  stream: ReadableStream<Uint8Array>,
  onLine: (line: string) => void,
): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    rest += decoder.decode(value, { stream: true });
    let newline = rest.indexOf("\n");
    while (newline >= 0) {
      onLine(rest.slice(0, newline).replace(/\r$/, ""));
      rest = rest.slice(newline + 1);
      newline = rest.indexOf("\n");
    }
  }
  rest += decoder.decode();
  if (rest) onLine(rest);
}

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------

const PORT = Number(process.env.DASH_PORT ?? "4747");
const DEFAULT_CWD = process.env.DASH_CWD ?? process.cwd();
const HOST_NAME = hostname();
const SELF = new SelfHost(HOST_NAME);
/** Last assembled roster: the live overlay for GET /chats reads it without waiting. */
let lastHosts: HostInfo[] = [];
const collectPeers = peerRosterCollector();
/** Roster for this bridge, remembering the id the phone uses for this computer. */
async function selfRoster(harnesses: HarnessInfo[], address?: string): Promise<HostInfo[]> {
  const remote = await collectPeers();
  const hosts = await collectRoster(harnesses, { hostname: HOST_NAME, address }, remote.remoteAgents);
  SELF.remember(hosts);
  lastHosts = hosts;
  return hosts;
}
/** True when a phone-supplied host id names this computer (refreshing the roster once if unknown). */
async function isSelfHost(hostId: string | undefined): Promise<boolean> {
  if (SELF.matches(hostId)) return true;
  await selfRoster(harnessList(), HOST);
  return SELF.matches(hostId);
}

function log(event: string, fields: Record<string, unknown> = {}): void {
  const time = new Date().toISOString().slice(11, 19);
  const detail = Object.entries(fields)
    .map(([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join(" ");
  process.stderr.write(`${time} ${event} ${detail}\n`);
}

function tailscaleIPv4(): string | null {
  try {
    const result = Bun.spawnSync(["tailscale", "ip", "-4"], { stdout: "pipe", stderr: "ignore" });
    if (result.exitCode !== 0) return null;
    const ip = result.stdout.toString().split("\n").map((line) => line.trim()).find(isTailnetIPv4);
    return ip ?? null;
  } catch {
    return null;
  }
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** `hermes:<profile>` names a Hermes gateway profile bot (bridge/src/bots.ts); the default profile is the plain harness. */
function hermesBotProfile(profileId: string | undefined): string | undefined {
  const m = /^hermes:([A-Za-z0-9._-]{1,64})$/.exec(profileId ?? "");
  return m?.[1] && m[1] !== "default" ? m[1] : undefined;
}

/**
 * Profile routes the New-agent sheet starts: a new chat with a Hermes profile bot
 * (`hermes:<profile>`, the profile must exist here), and a Cursor cloud agent's own chat
 * (`cursor-cloud:<agent id>`, only with that same agent id as the session).
 */
function spawnProfileRoute(harness: string, profileId: string, sessionId: string | undefined): boolean {
  if (harness === "hermes" && !sessionId) {
    const bot = hermesBotProfile(profileId);
    return bot !== undefined && hermesSessions.homeOf(bot) !== undefined;
  }
  if (harness === CURSOR_CLOUD_ID) return sessionId !== undefined && isCursorAgentId(sessionId) && profileId === cursorProfileId(sessionId);
  return false;
}

function harnessList(): HarnessInfo[] {
  return HARNESSES.map((h) => h.id === CURSOR_CLOUD_ID ? cursorHarnessInfo() : ({ id: h.id, name: h.name, available: process.env.DASH_ENABLE_LEGACY_CLI === "1" ? Bun.which(h.bin) !== null : acpCommand(h.id) !== null }));
}

function parseJson(raw: string | Buffer): unknown {
  try {
    return JSON.parse(typeof raw === "string" ? raw : raw.toString());
  } catch {
    return null;
  }
}

function sendTo(ws: Socket, message: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

/** A turn that failed before its process could start still needs a well-formed event stream. */
function rejectTurn(ws: Socket, id: string, message: string): void {
  // A refused turn used to leave no trace on the host, so "the phone can't send" was undiagnosable.
  log("turn.rejected", { id, reason: message });
  sendTo(ws, { type: "error", id, seq: 1, message });
  sendTo(ws, { type: "done", id, seq: 2, exitCode: 1 });
}

// ---------------------------------------------------------------------------
// Spoken turns
// ---------------------------------------------------------------------------

/** Audio for a turn the phone is still streaming, before it has been transcribed. */
interface Utterance {
  chunks: Uint8Array[];
  bytes: number;
  cwd: string;
  sessionId?: string;
  profileId?: string;
  startedAt: number;
}

/** Utterances are seconds long; this only catches a runaway recorder. */
const MAX_UTTERANCE_BYTES = 4 * 1024 * 1024;

const utterances = new Map<string, Utterance>();

async function runVoiceTurn(turn: Turn, utterance: Utterance): Promise<void> {
  const audio = Buffer.concat(utterance.chunks);
  const uploadMs = Date.now() - utterance.startedAt;
  turn.status("Transcribing…");
  try {
    const heard = await transcribe(new Uint8Array(audio), turn.id);
    log("voice.heard", {
      id: turn.id,
      bytes: audio.byteLength,
      uploadMs,
      audioSec: Number(heard.audioSeconds.toFixed(2)),
      transcodeMs: heard.transcodeMs,
      sttMs: heard.sttMs,
      rtf: Number((heard.sttMs / 1000 / Math.max(heard.audioSeconds, 0.01)).toFixed(2)),
      chars: heard.text.length,
    });
    if (!heard.text) {
      // Silence or background noise. End quietly instead of showing an error;
      // in hands-free use this happens all the time.
      turn.endWithout();
      return;
    }
    turn.transcript(heard.text);
    turn.start({ text: heard.text, cwd: utterance.cwd, sessionId: utterance.sessionId, profileId: utterance.profileId });
  } catch (error) {
    log("voice.failed", { id: turn.id, error: String(error) });
    const ready = speechAvailable();
    turn.endWithout(!ready.ok ? ready.reason ?? "Speech-to-text is not available on this host." : error instanceof Error ? error.message : String(error));
  }
}


let pairPlay: Promise<void> = Promise.resolve();
let pendingPairPlayback = 0;
function queuePairPlayback(code: string): void {
  if (pendingPairPlayback >= 2) return;
  pendingPairPlayback += 1;
  pairPlay = pairPlay
    .then(() => Promise.resolve(playPairCode(code)))
    .catch(() => {})
    .finally(() => { pendingPairPlayback -= 1; });
}

const tailscaleIp = tailscaleIPv4();
const HOST = resolveBridgeHost({
  tailnetIp: tailscaleIp,
  requestedHost: process.env.DASH_HOST,
  allowLoopback: process.env.DASH_ALLOW_LOOPBACK === "1",
});
const { token: TOKEN, bootstrapToken: BOOTSTRAP_TOKEN } = loadBridgeSecrets(process.env.DASH_CREDENTIAL_DIR ?? join(homedir(), ".dash"));
const bridgeAuth = new BridgeAuth(TOKEN, configuredIdentity(), process.env.DASH_LEGACY_TOKEN !== "0");
const authorize = async (request: Request, queryLegacy = false) => Boolean(await bridgeAuth.authenticate(request, queryLegacy));
let bridgeAddress = `${HOST.includes(":") ? `[${HOST}]` : HOST}:${PORT}`;
const handleHttp = createPairingHttpHandler({
  bootstrapToken: BOOTSTRAP_TOKEN,
  authorize,
  legacyEnabled: process.env.DASH_LEGACY_TOKEN !== "0",
  token: TOKEN,
  hostname: HOST_NAME,
  get address() { return bridgeAddress; },
  cwd: DEFAULT_CWD,
  harnesses: harnessList,
  roster: localOnly => localOnly
    ? collectRoster(harnessList(), { hostname: HOST_NAME, address: HOST })
    : selfRoster(harnessList(), HOST),
  pairing: { currentOrCreateSession, startBoundSession, claimSession },
  playCode: queuePairPlayback,
  decodeAudio: decodePairAudio,
  // Expo Go dogfood: Metro serves Dash on 8097 beside this bridge unless configured.
  expoGoOrigin: process.env.DASH_EXPO_GO_URL?.trim() || `${HOST.includes(":") ? `[${HOST}]` : HOST}:8097`,
  onEvent: log,
});

const CREDENTIAL_DIR = process.env.DASH_CREDENTIAL_DIR ?? join(homedir(), ".dash");
const notices = new NoticeService(CREDENTIAL_DIR, (notice, delivered) => log("notice.published", { id: notice.id, delivered }));
const chatPosts = new NoticeService(CREDENTIAL_DIR, (post, delivered) => log("chat_post.published", { id: post.id, delivered }), "chat-posts");
const noticePort = Number(process.env.DASH_NOTICE_PORT ?? (PORT === 0 ? 0 : PORT + 1));
if (!Number.isInteger(noticePort) || noticePort < 0 || noticePort > 65535) throw new Error("Invalid DASH_NOTICE_PORT");
if (notices.quarantined) log("notices.quarantined", { file: basename(notices.quarantined) });
// Secure sudo (#559): `dash-sudo` reaches it only on the loopback listener; the phone answers over /ws.
const secretBroker = new SecretBroker({ sudo: () => Bun.which("sudo"), account: `${(() => { try { return userInfo().username; } catch { return "user"; } })()}@${HOST_NAME}`, log });
// Agent UI control (docs/specs/ui-control.md): `dash-ui` posts here; consenting phones get the frame over /ws.
const uiControl = new UiControlHub();
const handleUiControl = createUiControlHttpHandler({ token: TOKEN, hub: uiControl, onEvent: log });
const handleSudo = createSudoHttpHandler({ token: TOKEN, broker: secretBroker });
const noticeServer = tryStartNoticeServer({ token: TOKEN, notices, port: noticePort, file: process.env.DASH_POSTURE_FILE, configFile: process.env.DASH_POSTURE_CONFIG,
  postToChat, extra: async (request, peer, holdOpen) => (await handleUiControl(request, peer)) ?? handleSudo(request, peer, holdOpen) }, reason => log("notices.disabled", { reason }));
// Agents this bridge spawns inherit the real loopback port, so dash-notify, dash-sudo and dash-ui
// reach it even when it was chosen by the OS (DASH_PORT=0) or set apart from DASH_PORT+1.
if (noticeServer?.port) process.env.DASH_NOTICE_PORT = String(noticeServer.port);
const attachments = new AttachmentStore(process.env.DASH_ATTACHMENT_DIR?.trim() || join(CREDENTIAL_DIR, "attachments"));
const handleFiles = createFilesHttpHandler({
  token: TOKEN,
  store: attachments,
  authorize,
  shareRoots: () => shareRoots(defaultShareDirs(DEFAULT_CWD, attachments.root, homedir()), process.env.DASH_SHARE_DIRS, homedir()),
  device: process.env.DASH_KDECONNECT_DEVICE,
  run: bunRun,
  onEvent: log,
  transcribe,
  speechAvailable,
});

// Chat index: every archived/native chat, paged and searchable. All SQLite reads run in
// Bun Workers (src/chat-index/); this thread only routes requests and caches snapshots.
const chatIndex = new ChatIndexClient({
  workers: Math.max(1, Math.min(2, Number(process.env.DASH_CHAT_WORKERS ?? "2") || 2)),
  config: {
    sidecarPath: sidecarPath(),
    agentsviewPath: agentsviewPath(),
    ...(process.env.DASH_HERMES_ROOT ? { hermesRoot: process.env.DASH_HERMES_ROOT } : {}),
    archiveHead: rosterArchiveHead(),
    selfMachines: [HOST_NAME, ...[agentsviewMachineId()].filter((id): id is string => Boolean(id)), ...(process.env.DASH_CHAT_SELF_MACHINES ?? "").split(",").filter(Boolean)],
    remoteMachines: remoteHosts().map(h => h.machine),
  },
});
const liveSince = new Map<string, number>();
/** Roster-only chats across hosts, including native-store fallbacks, keyed like the index. */
function liveChats(): ChatSummary[] {
  const self = lastHosts.find(h => h.self);
  if (!self) { void selfRoster(harnessList(), HOST).catch(() => undefined); return []; }
  const now = Date.now();
  const out: ChatSummary[] = [];
  for (const host of lastHosts) for (const agent of host.agents) {
    if (!host.online || agent.status === "offline" || !agent.sessionId || !isCatalogHarness(agent.kind)) continue;
    if (host.self && agent.status !== "running" && !agent.openIn && agent.source !== "local-store") continue;
    const profileId = agent.kind === "hermes" ? agent.profileId : undefined;
    const key = chatKey({ hostId: host.id, kind: agent.kind, sessionId: agent.sessionId, ...(profileId ? { profileId } : {}) });
    if (!liveSince.has(key)) liveSince.set(key, now);
    const since = liveSince.get(key) ?? now;
    const repoRoot = host.self ? repositoryRoot(agent.cwd) : undefined;
    out.push({
      key, kind: agent.kind, sessionId: agent.sessionId, hostId: host.id, hostName: host.name, ...(profileId ? { profileId } : {}), agentId: agent.id,
      title: agent.name, ...(agent.cwd ? { cwd: agent.cwd } : {}), startedAt: since, lastActivityAt: agent.lastActivityAt ?? since,
      ...(agent.model ? { model: agent.model } : {}),
      ...(repoRoot ? { repoRoot } : {}),
      messageCount: agent.messageCount ?? 0, origin: "live", chatable: host.self && isCatalogHarness(agent.kind),
      ...(agent.status === "running" ? { running: true } : {}), ...(agent.openIn ? { openIn: agent.openIn } : {}),
    });
  }
  if (liveSince.size > 512) for (const key of liveSince.keys()) if (!out.some(row => row.key === key)) liveSince.delete(key);
  return out;
}
/** Exact title only; incomplete or ambiguous results must never pick a recipient. */
async function postToChat(title: string, body: string, signal: AbortSignal): Promise<Response> {
  const self = { id: SELF.id(), name: HOST_NAME };
  const hits = await chatIndex.titleSearch({ q: title, qh: title, kinds: [], hosts: [], limit: 100, self }, signal);
  const matching = new Set([...liveChats(), ...hits.hits.map(hit => hit.chat)]
    .filter(chat => chat.title.trim() === title)
    .map(chat => chat.key));
  if (matching.size > 1 || hits.next) return new Response("ambiguous chat title", { status: 409 });
  const [chat] = matching;
  if (!chat) return new Response("chat not found", { status: 404 });
  if (signal.aborted) return new Response(null, { status: 408 });
  const post = chatPosts.publish({ title: "Agent message", chat, body, postedAt: Date.now() });
  return Response.json(post, { status: 201 });
}
const handleChats = createChatsHttpHandler({
  authorize: request => authorize(request, false),
  client: chatIndex,
  self: () => ({ id: SELF.id(), name: HOST_NAME, matches: (hostId: string) => SELF.matches(hostId) }),
  live: liveChats,
  t3code: createT3CodeSource(process.env.DASH_T3CODE_SERVER, process.env.DASH_T3CODE_TOKEN, log),
});

/** Paged ws history for Hermes: the newest `limit`, and an older-page cursor when more may exist. */

const contextCompaction = compactionEnabled();
const handleContext = contextHttp({ sessions: hermesSessions, compaction: contextCompaction });
const handleOrchestra = createOrchestraHttpHandler({ authorize, roster: () => selfRoster(harnessList(), HOST) });
const handleSwarm = createSwarmHttpHandler({ authorize });
const handleHosts = createHostsHttpHandler({ authorize, hostId: () => SELF.id() });
const handlePhoneQueue = createPhoneQueueHttpHandler({ authorize });
const handleRoadmap = createRoadmapHttpHandler({ authorize });
const handlePm = createPmHttpHandler({ authorize });
const handleVoiceTurbo = createVoiceTurbo(log);
const handleVoiceStatus = createVoiceStatusHttpHandler({ authorize });
const handleHealth = createBridgeHealthHttpHandler({ authorize, running: runningTurns, voiceSessions: activeVoiceSessions, onDrain: beginDrain });
const handleTrace = createTraceRoute({ authorize, roster: () => selfRoster(harnessList(), HOST) });
const handleTriage = createTriageHttpHandler({ authorize });
const handleModels = createModelsHttpHandler({ authorize });
const handleSuggestions = createSuggestionsHttpHandler({ token: TOKEN, cwd: DEFAULT_CWD });

const gate = process.env.DASH_GATE_ENABLED === "1" ? new GateService(new GateStore(process.env.DASH_GATE_DIR), process.env.DASH_GATE_LIVE !== "1", undefined, process.env.DASH_GATE_OWNER_DECISIONS === "1") : null;
const liveSurface = new LiveSurface({ log });
const handleAndroidUpdate = createAndroidUpdateHandler(process.env.DASH_ANDROID_UPDATE_DIR, process.env.DASH_ANDROID_UPDATE_SERIAL);
const handleSupervision = createSupervisionHttpHandler({ token: TOKEN, directory: process.env.DASH_SUPERVISION_DIR });
const handlePosture = createPostureHttpHandler({ authorize, file: process.env.DASH_POSTURE_FILE, configFile: process.env.DASH_POSTURE_CONFIG });
const gatePoll = gate ? setInterval(() => { try { gate.refresh(); } catch { /* Explicit next request returns corruption error. */ } }, 2000) : null;

const server = Bun.serve<SocketData>({
  hostname: HOST,
  port: PORT,
  async fetch(request, server) {
    const url = new URL(request.url);
    // Reports use their own loopback-only listener, never the tailnet surface.
    if (url.pathname === "/notice" || url.pathname === "/chat/post") return new Response("use the local notice listener", { status: 403 });
    // Native clients omit Origin; browser clients must use the exact bridge
    // origin or an explicitly configured origin. Never trust forwarded headers.
    const authority = `${HOST.includes(":") ? `[${HOST}]` : HOST}:${server.port}`;
    const origin = request.headers.get("origin");
    const origins = (process.env.DASH_ALLOWED_ORIGINS ?? "").split(",").filter(Boolean);
    if ((request.headers.get("host") ?? url.host) !== authority ||
        (origin !== null && origin !== `http://${authority}` && !origins.includes(origin))) {
      return new Response("forbidden origin or host", { status: 403 });
    }
    if (url.pathname !== "/ws") {
      const cors = (response: Response): Response => {
        if (origin !== null) {
          response.headers.set("Access-Control-Allow-Origin", origin);
          response.headers.set("Vary", "Origin");
          response.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
          response.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type, If-None-Match");
          response.headers.set("Access-Control-Expose-Headers", "ETag");
        }
        return response;
      };
      // Only origins admitted above can preflight. The actual request still
      // requires the endpoint's separate bootstrap or execution credential.
      if (request.method === "OPTIONS") return cors(new Response(null, { status: 204 }));
      if (url.pathname === "/android/update") {
        if (request.method === "POST") server.timeout(request, 195);
        return cors(await handleAndroidUpdate(request, Boolean(await authorize(request, false))));
      }
      if (url.pathname === "/debug/trace") {
        const trace = await handleFlowTrace(request, await authorize(request));
        if (trace) return cors(trace);
      }
      if (url.pathname === "/voice/turbo") {
        const principal = await bridgeAuth.authenticate(request, false, true);
        server.timeout(request, 100);
        return cors(await handleVoiceTurbo(request, principal?.kind === "identity" && !handleHealth.draining));
      }
      if (url.pathname === "/voice/bootstrap") {
        const principal = await bridgeAuth.authenticate(request, false, true);
        const voice = await voiceBootstrap(request, principal?.kind === "identity", (profile, session) => hermesSessions.target(profile.startsWith("hermes:") && !profile.startsWith("hermes:session:") ? profile.slice("hermes:".length) : profile, session));
        if (voice) return cors(voice);
      }
      const voiceReadiness = await handleVoiceStatus(request);
      if (voiceReadiness) return cors(voiceReadiness);
      if (url.pathname === "/chat/context/compact" && request.method === "POST" && contextCompaction) server.timeout(request, 255);
      const context = await handleContext(request, await authorize(request));
      if (context) return cors(context);
      const trace = await handleTrace(request); if (trace) return cors(trace);
      const triage = await handleTriage(request); if (triage) return cors(triage);
      const hosts = await handleHosts(request);
      if (hosts) return cors(hosts);
      const phoneQueue = await handlePhoneQueue(request);
      if (phoneQueue) return cors(phoneQueue);
      const orchestra = await handleOrchestra(request);
      if (orchestra) return cors(orchestra);
      const swarm = await handleSwarm(request);
      if (swarm) return cors(swarm);
      const roadmap = await handleRoadmap(request);
      if (roadmap) return cors(roadmap);
      const pm = await handlePm(request);
      if (pm) return cors(pm);
      const health = await handleHealth.handle(request);
      if (health) return cors(health);
      const models = await handleModels(request);
      if (models) return cors(models);
      const supervision = await handleSupervision(request);
      if (supervision) return cors(supervision);
      const posture = await handlePosture(request);
      if (posture) return cors(posture);
      const activity = nativeActivityHttp(request, await authorize(request));
      if (activity) return cors(activity);
      const phase = sessionPhaseHttp(request, await authorize(request), (profile, session) => hermesSessions.phase(profile, session));
      if (phase) return cors(phase);
      const workers = sessionWorkersHttp(request, await authorize(request), (profile, session) => hermesSessions.workers(profile, session));
      if (workers) return cors(workers);
      const z0live = z0liveStateHttp(request, await authorize(request));
      if (z0live) return cors(z0live);
      const handoff = await councilSessionHttp(request, () => authorize(request), (profile, session) => hermesSessions.nativeHome(profile, session), isSelfHost);
      if (handoff) return cors(handoff);
      const council = councilRunHttp(request, await authorize(request));
      if (council) return cors(council);
      const lanes = z0liveLanesHttp(request, await authorize(request));
      if (lanes) return cors(lanes);
      const suggestions = await handleSuggestions(request);
      if (suggestions) return cors(suggestions);
      const files = await handleFiles(request);
      if (files) return cors(files);
      const chats = await handleChats(request);
      if (chats) return cors(chats);
      const http = await handleHttp(request, server.requestIP(request)?.address ?? null);
      return cors(http ?? new Response("not found", { status: 404 }));
    }
    const principal = await bridgeAuth.authenticate(request, true, true);
    if (!principal) {
      return new Response("unauthorized", { status: 401 });
    }
    if (server.upgrade(request, { data: { turns: new Set(), principal, noticeMode: url.searchParams.get("notice_mode") === "me" ? "me" : "worker" } })) return;
    return new Response("upgrade failed", { status: 400 });
  },
  websocket: {
    idleTimeout: BRIDGE_WS_IDLE_TIMEOUT_SECONDS,
    async open(ws) {
      ws.data.stopIdentityWatch = bridgeAuth.identity?.watch(ws.data.principal, () => ws.close(1008, "Identity authorization expired or revoked"));
      log("ws.open", { remote: ws.remoteAddress });
      const harnesses = harnessList();
      const voice = voiceStatus();
      sendTo(ws, {
        type: "hello",
        version: PROTOCOL_VERSION,
        host: HOST_NAME,
        cwd: DEFAULT_CWD,
        harnesses,
        hosts: await selfRoster(harnesses, tailscaleIp ?? undefined),
        features: [CHATS_FEATURE, MODEL_SELECTION_FEATURE, NOTICE_MODE_FEATURE, UI_CONTROL_FEATURE],
        routes: remoteRouteIds(),
        voice: { stt: voice.stt.ok, nativeVoice: voice.nativeVoice },
      });
      if (ws.readyState === WebSocket.OPEN) ws.data.stopNotices = notices.subscribe(notice => {
        if (ws.data.principal.kind === "identity" && ws.data.principal.expiresAt <= Date.now()) { ws.close(1008, "Identity authorization expired"); return; }
        sendTo(ws, ws.data.noticeMode === "me" ? { ...notice, silent: true } : notice);
      });
      if (ws.readyState === WebSocket.OPEN) ws.data.stopChatPosts = chatPosts.subscribe(post => {
        if (ws.data.principal.kind === "identity" && ws.data.principal.expiresAt <= Date.now()) { ws.close(1008, "Identity authorization expired"); return; }
        if (post.chat && post.postedAt) sendTo(ws, { type: "chat_post", id: post.id, body: post.body, chat: post.chat, postedAt: post.postedAt });
      });
      if (ws.readyState === WebSocket.OPEN) ws.data.stopSecrets = secretBroker.subscribe(message => sendTo(ws, message));
    },
    async message(ws, raw) {
      if (ws.data.principal.kind === "identity" && ws.data.principal.expiresAt <= Date.now()) {
        ws.close(1008, "Identity authorization expired");
        return;
      }
      const payload = parseJson(raw);
      if (acknowledgeSocketPing(payload, response => {
        if (ws.readyState === WebSocket.OPEN) ws.send(response);
      })) return;
      const message = parseClientMessage(payload);
      if (!message) {
        const kind = payload !== null && typeof payload === "object" && typeof (payload as { type?: unknown }).type === "string" ? String((payload as { type: string }).type).slice(0, 32) : "-";
        log("ws.bad_message", { remote: ws.remoteAddress, type: kind });
        return;
      }
      switch (message.type) {
        case "notice_mode": ws.data.noticeMode = message.mode; break;
        case "notices_clear": {
          try { notices.clear(); chatPosts.clear(); log("notices.cleared", {}); }
          catch { log("notices.clear_failed", {}); }
          break;
        }
        case "gate_list":
        case "gate_decide":
        case "gate_post": {
          if (!gate) { sendTo(ws, { type: "gate_error", message: "Approvals are not enabled on this bridge" }); break; }
          ws.data.gateSend ??= event => sendTo(ws, event);
          void gate.handle(message, ws.data.gateSend);
          break;
        }
        case "live_open":
        case "live_turn":
        case "live_intent":
        case "live_receipts": {
          // Fast lane of a Hermes chat: a libfx worker behind z0bridge on this host. Hermes stays in charge.
          void liveSurface.handle(message, event => sendTo(ws, event));
          break;
        }
        case "chat": {
          if (handleHealth.draining) return rejectTurn(ws, message.id, DRAIN_MESSAGE);
          log("ws.chat", { id: message.id, harness: message.harness, hostId: message.hostId ?? "-", profileId: message.profileId ?? "-", session: message.sessionId ? "resume" : "new", mode: message.mode ?? "-" });
          const remote = SELF.matches(message.hostId) ? undefined : remoteHostFor(message.hostId);
          if (remote) {
            // A chat recorded on another computer (DASH_REMOTE_HOSTS): its session and directory
            // are checked there, by that computer's own adapter.
            const problem = remoteTurnProblem(remote, { harness: message.harness, profileId: message.profileId, sessionId: message.sessionId, cwd: message.cwd, attachments: message.attachments?.length ?? 0 });
            const harness = HARNESSES.find((h) => h.id === message.harness);
            if (problem || !harness) return rejectTurn(ws, message.id, problem ?? `Unknown agent "${message.harness}".`);
            if (turns.has(message.id)) return;
            const turn = new Turn(message.id, harness);
            turn.listeners.add(ws);
            ws.data.turns.add(message.id);
            turns.set(message.id, turn);
            if (message.summariesEnabled) turn.enableSummaries();
            turn.start({ text: message.text, mode: message.mode, model: message.model, cwd: message.cwd ?? "", sessionId: message.sessionId, profileId: message.profileId }, remote);
            break;
          }
          if (!(await isSelfHost(message.hostId))) return rejectTurn(ws, message.id, "Remote routing unavailable; connect to that host's authenticated bridge.");
          if (message.harness === "hermes" && message.sessionId) {
            if (!hermesSessions.target(message.profileId, message.sessionId)) return rejectTurn(ws, message.id, "Unknown or ambiguous Hermes profile/session.");
          } else if (message.harness === "omp" && message.profileId?.startsWith("omp:")) {
            const hosts = await selfRoster(harnessList(), HOST);
            if (!hosts.some(h => h.self && h.agents.some(a => a.id === message.profileId && a.sessionId === message.sessionId && a.status === "running"))) return rejectTurn(ws, message.id, "This OMP session has ended on the host.");
          } else if (message.profileId && message.profileId !== (process.env.DASH_PROFILE_ID ?? "default") && message.profileId !== `harness:${message.harness}` && !isSelfArchiveProfile(message.profileId, message.harness, message.sessionId) && !(message.harness === "hermes" && message.profileId === "hermes:default") && !spawnProfileRoute(message.harness, message.profileId, message.sessionId)) return rejectTurn(ws, message.id, "Profile routing unavailable on this bridge.");
          if (turns.has(message.id)) return;
          const harness = HARNESSES.find((h) => h.id === message.harness);
          if (!harness) return rejectTurn(ws, message.id, `Unknown agent "${message.harness}".`);
          const listed = harnessList().find(h => h.id === harness.id);
          if (!listed?.available) {
            return rejectTurn(
              ws,
              message.id,
              listed?.hint ?? `${harness.name} isn't installed on ${HOST_NAME} ("${harness.bin}" not on PATH).`,
            );
          }
          const cwd = message.cwd?.trim() || DEFAULT_CWD;
          if (!isDirectory(cwd)) return rejectTurn(ws, message.id, `Not a directory on ${HOST_NAME}: ${cwd}`);

          let files: StoredAttachment[] = [];
          if (message.attachments?.length) {
            try { files = attachments.claim(message.id, message.attachments); }
            catch (error) { return rejectTurn(ws, message.id, error instanceof AttachmentError ? error.message : "Could not prepare the attachments on the host."); }
            log("turn.attachments", { id: message.id, count: files.length, bytes: files.reduce((n, f) => n + f.size, 0) });
          }

          if (handleHealth.draining) return rejectTurn(ws, message.id, DRAIN_MESSAGE);
          const turn = new Turn(message.id, harness);
          turn.listeners.add(ws);
          ws.data.turns.add(message.id);
          turns.set(message.id, turn);
          if (message.summariesEnabled) turn.enableSummaries();
          turn.start({ text: promptWithAttachments(message.text, files), mode: message.mode, model: message.model, cwd, sessionId: message.sessionId, profileId: message.profileId, ...(files.length ? { attachments: files } : {}) });
          break;
        }
        case "voice_begin": {
          if (handleHealth.draining) return rejectTurn(ws, message.id, DRAIN_MESSAGE);
          if (!(await isSelfHost(message.hostId))) return rejectTurn(ws, message.id, "Remote routing unavailable; connect to that host's authenticated bridge.");
          if (message.harness === "hermes" && message.sessionId) {
            if (!hermesSessions.target(message.profileId, message.sessionId)) return rejectTurn(ws, message.id, "Unknown or ambiguous Hermes profile/session.");
          } else if (message.harness === "omp" && message.profileId?.startsWith("omp:")) {
            const hosts = await selfRoster(harnessList(), HOST);
            if (!hosts.some(h => h.self && h.agents.some(a => a.id === message.profileId && a.sessionId === message.sessionId && a.status === "running"))) return rejectTurn(ws, message.id, "This OMP session has ended on the host.");
          } else if (message.profileId && message.profileId !== (process.env.DASH_PROFILE_ID ?? "default") && message.profileId !== `harness:${message.harness}` && !isSelfArchiveProfile(message.profileId, message.harness, message.sessionId) && !(message.harness === "hermes" && message.profileId === "hermes:default") && !spawnProfileRoute(message.harness, message.profileId, message.sessionId)) return rejectTurn(ws, message.id, "Profile routing unavailable on this bridge.");
          if (turns.has(message.id) || utterances.has(message.id)) return;
          const ready = speechAvailable();
          if (!ready.ok) {
            return rejectTurn(ws, message.id, ready.reason ?? "Speech isn't set up on this computer.");
          }
          const harness = HARNESSES.find((h) => h.id === message.harness);
          if (!harness) return rejectTurn(ws, message.id, `Unknown agent "${message.harness}".`);
          const listed = harnessList().find(h => h.id === harness.id);
          if (!listed?.available) {
            return rejectTurn(
              ws,
              message.id,
              listed?.hint ?? `${harness.name} isn't installed on ${HOST_NAME} ("${harness.bin}" not on PATH).`,
            );
          }
          const cwd = message.cwd?.trim() || DEFAULT_CWD;
          if (!isDirectory(cwd)) return rejectTurn(ws, message.id, `Not a directory on ${HOST_NAME}: ${cwd}`);

          if (handleHealth.draining) return rejectTurn(ws, message.id, DRAIN_MESSAGE);
          const turn = new Turn(message.id, harness, true);
          turn.listeners.add(ws);
          ws.data.turns.add(message.id);
          turns.set(message.id, turn);
          if (message.summariesEnabled) turn.enableSummaries();
          utterances.set(message.id, {
            chunks: [],
            bytes: 0,
            cwd,
            sessionId: message.sessionId,
            profileId: message.profileId,
            startedAt: Date.now(),
          });
          break;
        }
        case "voice_chunk": {
          const utterance = utterances.get(message.id);
          if (!utterance) return;
          const slice = Buffer.from(message.data, "base64");
          utterance.bytes += slice.byteLength;
          if (utterance.bytes > MAX_UTTERANCE_BYTES) {
            utterances.delete(message.id);
            turns.get(message.id)?.endWithout("That recording was too long.");
            return;
          }
          utterance.chunks.push(new Uint8Array(slice));
          break;
        }
        case "voice_commit": {
          const pending = utterances.get(message.id);
          if (!pending) return;
          utterances.delete(message.id);
          const voiceTurn = turns.get(message.id);
          if (voiceTurn) void runVoiceTurn(voiceTurn, pending);
          break;
        }
        case "tool_detail": {
          if (message.sessionId) {
            if (!(await isSelfHost(message.hostId))) break;
            const target = hermesSessions.target(message.profileId, message.sessionId);
            const part = target ? hermesSessions.toolDetail(target.profile, message.sessionId, message.messageId ?? message.id, message.callId) : undefined;
            if (part) sendTo(ws, { type: "status", id: message.id, seq: 0, text: "", part });
            break;
          }
          const turn = turns.get(message.id);
          // A detail request never grants a subscription to another socket's turn.
          if (!turn || !ws.data.turns.has(message.id)) break;
          const part = turn.details.get(message.callId);
          if (part) sendTo(ws, { type: "status", id: turn.id, seq: turn.events.length, text: "", part });
          break;
        }
        case "secret_submit": {
          // Sealed to the request's own key; never logged. The broker writes it only into sudo's stdin.
          void secretBroker.submit(message);
          break;
        }
        case "secret_cancel": {
          secretBroker.cancel(message.id);
          break;
        }
        case "ui_control_hello": {
          ws.data.uiControl ??= { send: frame => { if (ws.readyState !== WebSocket.OPEN) return false; sendTo(ws, frame); return true; } };
          uiControl.hello(ws.data.uiControl, message.enabled);
          log("ui_control.hello", { enabled: message.enabled });
          break;
        }
        case "ui_control_ack": {
          if (ws.data.uiControl) uiControl.ack(ws.data.uiControl, message);
          break;
        }
        case "permission_decision": {
          // Only a socket that owns or attached to the turn may answer its permission requests.
          if (!ws.data.turns.has(message.turnId)) break;
          const decided = permissions.decide(message.turnId, message.requestId, message.optionId);
          log("permission.decision", { id: message.turnId, accepted: decided });
          break;
        }
        case "cancel": {
          utterances.delete(message.id);
          turns.get(message.id)?.cancel();
          break;
        }
        case "attach":
          for (const { id, seq } of message.turns) {
            const turn = turns.get(id);
            if (!turn) {
              sendTo(ws, { type: "lost", id });
              continue;
            }
            ws.data.turns.add(id);
            turn.attach(ws, seq);
          }
          permissions.replay(PERMISSION_PRINCIPAL);
          log("ws.attach", { remote: ws.remoteAddress, count: message.turns.length });
          break;
        case "history": {
          // Without `limit` the reply is exactly today's (old apps). With it: newest `limit`,
          // the echoed requestId, and `before` for GET /chats/history.
          const limit = message.limit;
          const paging = (before: string | null) => (limit === undefined ? {} : { ...(message.requestId ? { requestId: message.requestId } : {}), before });
          if (message.harness === "hermes") {
            const target = hermesSessions.target(message.profileId, message.sessionId);
            const all = (await isSelfHost(message.hostId)) && target
              ? await hermesSessions.history(target.profile, message.sessionId) : [];
            const page = limit === undefined ? { messages: all, before: null } : hermesWsPage(all, limit);
            sendTo(ws, { type: "history", harness: message.harness, sessionId: message.sessionId, hostId: SELF.id(), profileId: target ? hermesSessionAgentId(target.profile, message.sessionId) : message.profileId, messages: page.messages, ...paging(page.before) });
            break;
          }
          const routed = SELF.matches(message.hostId) ? undefined : remoteHostFor(message.hostId);
          if (routed) {
            // Read the recording computer first; an unreachable host keeps its archive readable.
            const live = message.harness === "claude" && isSelfArchiveProfile(message.profileId, "claude", message.sessionId)
              ? await remoteClaudeHistory(routed, message.sessionId, limit ?? 200) : undefined;
            const page = live ?? await chatIndex.history({ kind: message.harness, sessionId: message.sessionId, host: routed.hostId, limit: limit ?? 400, self: { id: SELF.id(), name: HOST_NAME } }).catch(() => ({ messages: [], before: null }));
            sendTo(ws, { type: "history", harness: message.harness, sessionId: message.sessionId, messages: page.messages, ...paging(page.before) });
            break;
          }
          if (!(await isSelfHost(message.hostId)) || (message.profileId && message.profileId !== (process.env.DASH_PROFILE_ID ?? "default") && !message.profileId.startsWith("omp:") && !message.profileId.startsWith(AGENTSVIEW_PREFIX))) {
            sendTo(ws, { type: "history", harness: message.harness, sessionId: message.sessionId, messages: [], ...paging(null) });
            break;
          }
          const home = homedir();
          const sessionRoot = join(process.env.PI_CODING_AGENT_DIR ?? join(home, ".omp", "agent"), "sessions");
          const live = readLiveTranscript(message.harness, message.sessionId, sessionRoot, message.cwd, home);
          // A live OMP transcript is already in memory: it is sent whole and has no older page.
          const archived = live.length ? { messages: live, before: null }
            : await chatIndex.wsHistory({ kind: message.harness, sessionId: message.sessionId, ...(limit !== undefined ? { limit } : {}) }).catch(() => ({ messages: [], before: null }));
          sendTo(ws, {
            type: "history",
            harness: message.harness,
            sessionId: message.sessionId,
            messages: archived.messages,
            ...paging(archived.before),
          });
          break;
        }
      }
    },
    close(ws) {
      ws.data.stopIdentityWatch?.();
      ws.data.stopNotices?.();
      ws.data.stopChatPosts?.();
      ws.data.stopSecrets?.();
      if (ws.data.uiControl) uiControl.leave(ws.data.uiControl);
      if (ws.data.gateSend) gate?.unsubscribe(ws.data.gateSend);
      detachSocket(ws.data.turns, (id) => turns.get(id), ws);
      for (const id of pruneStaleUtterances(utterances, Date.now())) {
        turns.get(id)?.endWithout("That recording was interrupted.");
      }
      log("ws.close", { remote: ws.remoteAddress, subscribed: ws.data.turns.size });
      ws.data.turns.clear();
    },
  },
});

bridgeAddress = `${HOST.includes(":") ? `[${HOST}]` : HOST}:${server.port}`;

let stopping = false;
let drainDeadline: ReturnType<typeof setTimeout> | null = null;
let drainIdle: ReturnType<typeof setTimeout> | null = null;

/** Let the terminal reply frame flush before shutting down the socket. */
function maybeFinishDrain(): void {
  if (stopping || !handleHealth.draining || runningTurns() !== 0 || drainIdle !== null) return;
  drainIdle = setTimeout(() => {
    drainIdle = null;
    if (!stopping && handleHealth.draining && runningTurns() === 0) {
      log("bridge.drain_idle");
      shutdown();
    }
  }, 200);
}

function beginDrain(): void {
  if (stopping) return;
  const requested = Number(process.env.DASH_DRAIN_MAX_MS ?? "600000");
  const maxMs = Number.isSafeInteger(requested) && requested >= 0 ? requested : 600000;
  log("bridge.draining", { running: runningTurns(), maxMs });
  drainDeadline = setTimeout(() => {
    log("bridge.drain_deadline", { running: runningTurns() });
    shutdown();
  }, maxMs);
  maybeFinishDrain();
}

function shutdown(): void {
  if (stopping) return;
  stopping = true;
  if (drainDeadline !== null) clearTimeout(drainDeadline);
  if (drainIdle !== null) clearTimeout(drainIdle);
  if (gatePoll) clearInterval(gatePoll);
  // Stop admission before awaiting cleanup; sockets must not launch new work.
  server.stop(true);
  noticeServer?.stop(true);
  secretBroker.dispose();
  chatIndex.stop();
  for (const turn of turns.values()) turn.cancel();
  void Promise.all([acpSupervisor.close(), remoteAcpSupervisor.close()]).then(() => {
    log("bridge.stopped");
    process.exit(0);
  }, () => process.exit(1));
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
process.on("SIGUSR2", () => handleHealth.drain());

const agents = harnessList()
  .map((h) => `${h.id} ${h.available ? "✓" : "✗"}`)
  .join("  ");

const speech = speechAvailable();
if (speech.ok) {
  // Loading the model costs ~13s. Pay it now so the first spoken turn isn't the slow one.
  void warmup().then(
    () => log("speech.ready", {}),
    (error: unknown) => log("speech.warmup_failed", { error: String(error), rssBytes: process.memoryUsage().rss }),
  );
}

process.stderr.write(
  [
    "",
    `  dash bridge   ws://${bridgeAddress}/ws`,
    noticeServer ? `  notices       http://127.0.0.1:${noticeServer.port}/notice (authenticated local reports)` : "  notices       disabled (local listener could not bind; chat unaffected)",
    `  computer      ${HOST_NAME}`,
    `  cwd           ${DEFAULT_CWD}`,
    `  agents        ${agents}`,
    `  voice         ${speech.ok ? "loading model…" : `unavailable — ${speech.reason ?? "not set up"}`}`,
    "",
    `  pairing       authenticated bootstrap; see bridge/PAIRING.md`,
    "",
    tailscaleIp
      ? `  Tailscale       ${tailscaleIp}:${server.port}  ·  computer name "${HOST_NAME}"`
      : "  loopback verification mode enabled explicitly",
    "",
  ].join("\n"),
);
