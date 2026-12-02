import { describe, expect, test } from "bun:test";
import { bindCallService, type CallServiceHost } from "./call-service-binding";

function fakeHost() {
  const log: string[] = [];
  let tap: (action: "hangup" | "mute") => void = () => {};
  const host: CallServiceHost = {
    start: muted => log.push(`start:${muted}`),
    stop: () => log.push("stop"),
    setMuted: muted => log.push(`muted:${muted}`),
    onAction: listener => { tap = listener; return () => log.push("unsubscribe"); },
  };
  return { host, log, tap: (action: "hangup" | "mute") => tap(action) };
}
const noop = { hangup() {}, mute() {} };

describe("call foreground service lifecycle", () => {
  test("starts once when the call connects and stays up through every live phase", () => {
    const { host, log } = fakeHost();
    const binding = bindCallService(host, noop);
    for (const phase of ["connecting", "listening", "hearing", "thinking", "speaking", "listening"] as const) binding.sync({ phase, muted: false });
    expect(log).toEqual(["start:false"]);
  });

  test("leaving the app is not an input: nothing the binding sees can stop a live call", () => {
    const { host, log } = fakeHost();
    const binding = bindCallService(host, noop);
    binding.sync({ phase: "listening", muted: false });
    // The root no longer observes AppState; re-syncing the same call state is the only thing a background does.
    binding.sync({ phase: "listening", muted: false });
    expect(log).toEqual(["start:false"]);
  });

  test("hangup (call ends or errors) stops the service exactly once", () => {
    const { host, log } = fakeHost();
    const binding = bindCallService(host, noop);
    binding.sync({ phase: "speaking", muted: false });
    binding.sync({ phase: "idle", muted: false });
    binding.sync({ phase: "idle", muted: false });
    binding.sync({ phase: "error", muted: false });
    expect(log).toEqual(["start:false", "stop"]);
  });

  test("an errored call never starts the service", () => {
    const { host, log } = fakeHost();
    bindCallService(host, noop).sync({ phase: "error", muted: false });
    expect(log).toEqual([]);
  });

  test("mute changes reach the notification", () => {
    const { host, log } = fakeHost();
    const binding = bindCallService(host, noop);
    binding.sync({ phase: "listening", muted: false });
    binding.sync({ phase: "listening", muted: true });
    binding.sync({ phase: "listening", muted: true });
    expect(log).toEqual(["start:false", "muted:true"]);
  });

  test("notification Hang up and Mute are routed to the call", () => {
    const { host, tap } = fakeHost();
    const seen: string[] = [];
    bindCallService(host, { hangup: () => seen.push("hangup"), mute: () => seen.push("mute") });
    tap("mute"); tap("hangup");
    expect(seen).toEqual(["mute", "hangup"]);
  });

  test("dispose stops a running service and unsubscribes", () => {
    const { host, log } = fakeHost();
    const binding = bindCallService(host, noop);
    binding.sync({ phase: "listening", muted: false });
    binding.dispose();
    expect(log).toEqual(["start:false", "unsubscribe", "stop"]);
  });

  test("without a native host (web, iOS) everything is a no-op", () => {
    const binding = bindCallService(null, noop);
    binding.sync({ phase: "listening", muted: false });
    binding.dispose();
  });
});

describe("call foreground service start failure", () => {
  test("a refused start is reported, not thrown, and the next sync retries", () => {
    const { host, log } = fakeHost();
    let fail = true;
    host.start = muted => { if (fail) throw new Error("not allowed"); log.push(`start:${muted}`); };
    const errors: unknown[] = [];
    const binding = bindCallService(host, { ...noop, startFailed: e => errors.push(e) });
    binding.sync({ phase: "connecting", muted: false });
    expect(errors).toHaveLength(1);
    binding.sync({ phase: "idle", muted: false });
    expect(log).toEqual([]);
    fail = false;
    binding.sync({ phase: "listening", muted: false });
    expect(log).toEqual(["start:false"]);
  });
});
