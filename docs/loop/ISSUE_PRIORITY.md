# Issue Priority Rubric

> **Current backlog snapshot (2026-12-22, dash-issue-reprio)** — ranked by impact × effort toward the personalized compute mesh (phone + Tailscale + edge as compute; Expo↔host Tailscale `:4747`; hermes mesh bus; nvidia PAIR + Tailscale as first-class libs; keel production HOLD). NVIDIA PAIR ≠ dash phone pair.
>
> Scope: 264 open issues. 169 are `chatgpt-lane` task shards and are ranked as a lane, not one by one. Owner `priority:*` labels are kept as-is; this snapshot orders the work, it does not relabel. Supersedes the 2026-09-15 snapshot, which only covered the first ~30 issues.
>
> | Rank | Issue | Pri | Why now |
> |------|-------|-----|---------|
> | 1 | [#499](https://github.com/kvnloo/dash/issues/499) Messages to OMP chats fail while Hermes chats work | P0 | open harness hole in the phone→agent send path; no linked fix |
> | 2 | [#498](https://github.com/kvnloo/dash/issues/498) Messages stuck on sending / never delivered | P0 | fix on staging (#678, duplicate-render leftover #738); close only after army proof of ack/retry |
> | 3 | [#493](https://github.com/kvnloo/dash/issues/493) Chats list misses chats from some harnesses/hosts | P0 | fix on staging (#678); multi-host "every host" still unproven, #659 closed unmerged |
> | 4 | [#20](https://github.com/kvnloo/dash/issues/20) Adopt live harness sessions started off-phone | P0 | same roster gap as #493; phone attach loop |
> | 5 | [#26](https://github.com/kvnloo/dash/issues/26) Live row opens an empty transcript | P0 | cannot drive a session you cannot read |
> | 6 | [#28](https://github.com/kvnloo/dash/issues/28) Composer `/live` list + attach | P0 | attach path for live sessions |
> | 7 | [#8](https://github.com/kvnloo/dash/issues/8) Roster residuals: measured state, identity, remote routing | P0 | claimable; feeds #493/#20 |
> | 8 | [#527](https://github.com/kvnloo/dash/issues/527) Dictation and live voice fail | P0 | #582 added voice readiness diagnostics only; STT path still broken |
> | 9 | [#566](https://github.com/kvnloo/dash/issues/566) Phone build lags finished work | P1 | blocks proving any staging fix on the phone |
> | 10 | [#10](https://github.com/kvnloo/dash/issues/10) Verification pyramid | P0 | pinned; AGENTS.md now routes proof through the tester army |
> | 11 | [#571](https://github.com/kvnloo/dash/issues/571) E2E covers few features, not on real phone build | P1 | proof gap behind ranks 2–3 |
> | 12 | [#731](https://github.com/kvnloo/dash/issues/731) Fleet staging: merge dash-int + android-int once gates green | P1 | unlabeled; lands finished work where the phone can get it |
> | 13 | [#658](https://github.com/kvnloo/dash/issues/658) PR #657 dead-code deletion fails army + required gates | P1 | unlabeled; gate flake blocks #731 |
> | 14 | [#5](https://github.com/kvnloo/dash/issues/5) Tailscale auto-discover bridges | P1 | mesh primitive; needs-discussion |
> | 15 | [#79](https://github.com/kvnloo/dash/issues/79) Pair Dash through z0bridge | P1 | unlabeled; one pairing for phone + bridge |
> | 16 | [#81](https://github.com/kvnloo/dash/issues/81) Send into live Hermes sessions via z0bridge /send | P1 | unlabeled; hermes mesh bus path |
> | 17 | [#9](https://github.com/kvnloo/dash/issues/9) Hermes transport residuals | P1 | claimable |
> | 18 | [#500](https://github.com/kvnloo/dash/issues/500) Replies arrive so late turns time out | P1 | |
> | 19 | [#564](https://github.com/kvnloo/dash/issues/564) Auto onboarding: detect hardware, harnesses, bridge | P2 | contribute/unattended onboarding |
> | 20 | [#728](https://github.com/kvnloo/dash/issues/728) Bulk approve HITL gate in Dash | P2 | unlabeled; body says P1, but after the core send/roster loop works |
> | 21 | [#19](https://github.com/kvnloo/dash/issues/19) [#29](https://github.com/kvnloo/dash/issues/29) [#21](https://github.com/kvnloo/dash/issues/21) Orchestra / default view / avatars | P1 | Kevin owns `app/`; do not start unassigned |
> | 22 | [#15](https://github.com/kvnloo/dash/issues/15) Ethos thin-UI docs | P1 | pinned |
> | 23 | [#11](https://github.com/kvnloo/dash/issues/11) Maestro nav-dot CI | P1 | claimable |
> | 24 | [#12](https://github.com/kvnloo/dash/issues/12) Mutation testing | P2 | claimable |
> | 25 | [#27](https://github.com/kvnloo/dash/issues/27) Thinking orbs | P2 | UI polish |
>
> Lower: UI polish and DESIGN.md conformance (#505, #518, #522, #529, #530, #541, #553, stale #52–#58, #64), ChatGPT v2 audits (#51, #59–#63, #65, stale), lane trackers (#50, #577, #614), #754 landing page (new repo, launch-time). #52–#65 were marked stale by the stale bot 2026-12-19..21; no ranking change from that.
>
> Re-rank quietly when unchanged next weekday.

## Priority Framework: Impact × Effort

**High Priority (P0):**

- **High impact, low effort.** Quick wins that unblock users or improve stability.
- Examples: Bug fixes, critical harness failures, WebSocket reconnect issues.

**Medium Priority (P1):**

- **High impact, medium effort.** Features or improvements that significantly advance the mesh vision.
- Examples: New harness support, multi-machine orchestration, Tailscale primitives.

**Low Priority (P2):**

- **Medium impact, low effort.** Nice-to-have improvements or polish.
- Examples: Better logging, example scripts, skill refinements.

**Backlog (P3):**

- **Low impact or high effort.** Future work that's not critical right now.
- Examples: Production deployment of keel, native modules outside Expo SDK, UI polish (Kevin is iterating).

## Priority Themes (2026 Roadmap)

These themes reflect current priorities toward the mesh vision:

### Theme 1: Bridge Stability (P0–P1)

**Goal:** Reliable WebSocket connection across network changes, screen locks, and harness failures.

**High-priority work:**

- Reconnect and replay correctness (ensure no events are lost on reattach).
- Graceful harness failures (non-zero exit, parse errors, timeout handling).
- Session management (multi-turn resumption, session pruning).

**Examples of issues:**

- "Live roster rows still not chatable / Cursor host empty" (P0) — see #8
- "Phone attach loses last buffered events on rare path" (P0 residual; core #3/#4 shipped)
- "Hermes CLI times out after 60s with no status" (P1)

### Theme 2: Harness Coverage (P1)

**Goal:** Support all major coding agents with clean, streaming output.

**High-priority work:**

- Add adapters for new agents (Aider, Sweep, Mentat, others).
- Improve streaming for existing harnesses (partial messages, tool status).
- Standardize output parsing (shared utilities for common formats).

**Examples of issues:**

- "Add support for Aider agent" (P1)
- "Codex adapter doesn't show tool execution status" (P1)
- "Grok streaming is choppy on slow networks" (P1)

### Theme 3: Community Tooling (P1–P2)

**Goal:** Make it easy for agents and humans to contribute cleanly.

**High-priority work:**

- Agent skills (short `SKILL.md` files teaching agents how to work with this repo).
- Contribution docs (search-first, fail-then-pass proofs, ownership rules).
- Examples and templates (conversation logs, integration tests).

**Examples of issues:**

- "Example: multi-turn conversation with session resume" (P2) — `dash-debug` shipped (#6 / PR #36)
- "Template: PR description for new harness" (P2)
- "Onboarding: search-first + fail-then-pass proofs" (P2)

### Theme 4: Mesh Primitives (P1–P2)

**Goal:** Tailscale integration, multi-machine orchestration, and edge compute.

**High-priority work:**

- Discover and register available machines on the tailnet (mesh directory).
- Route agent spawns to available compute (load balancing, affinity).
- NVIDIA PAIR (Personal-AI-Router): Integrate as a first-class mesh building block for home inference routing across devices. NVIDIA PAIR is distinct from Dash phone pairing; it's a separate mesh compute library alongside Tailscale.
- Edge compute integration (not yet unlocked; keel is internal scaffolding).

**Examples of issues:**

- "Auto-discover Tailscale machines running the bridge" (P1)
- "Spawn sub-agents on remote machines via Tailscale" (P1)
- "Document keel mesh architecture (design doc only)" (P2)

## What's NOT a Priority (For Now)

- **Production deployment of keel or backend services.** Keel is internal scaffolding and not ready.
- **Native modules outside Expo SDK.** Must run in Expo Go (no custom native code).
- **UI polish.** Kevin is actively iterating on `app/src/**`; avoid app UI changes unless assigned.

## How to Use This Rubric

**For maintainers:**

- Tag issues with `P0`, `P1`, `P2`, or `P3` based on impact and effort.
- Focus reviews on P0/P1 work first.
- Close or defer P3 issues that don't align with the vision.

**For contributors:**

- Check issue labels and priority tags before starting work.
- Open a discussion for large P1/P2 work to align on approach.
- P0 bug fixes can skip discussion (but include a reproduction case).

**For agents:**

- Read `.cursor/skills/dash-onboard/SKILL.md` to understand priorities before opening PRs.
- Prioritize P0/P1 work over P2/P3 polish.
- Ask in discussions if you're unsure about priority.

## Example Priority Assignments

| Issue | Theme | Impact | Effort | Priority |
|-------|-------|--------|--------|----------|
| WebSocket drops events on reconnect | Bridge Stability | High | Low | P0 |
| Add support for Aider agent | Harness Coverage | High | Medium | P1 |
| Improve bridge logging | Community Tooling | Medium | Low | P2 |
| Deploy keel to production | Mesh Primitives | Low (not ready) | High | P3 |

## Questions?

Open a discussion or issue in the repo. See [CONTRIBUTING.md](../../CONTRIBUTING.md) for details.
