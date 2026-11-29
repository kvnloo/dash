import { useCallback, useEffect, useMemo, useRef } from "react";
import { lanesHtml, lanesMessage, type LanesSurfaceProps } from "../lib/voice-lanes-host";

export function VoiceLanesSurface({ orb, theme, reduce, frame, context, onFailure }: LanesSurfaceProps) {
  const ref = useRef<HTMLIFrameElement>(null);
  const expanded = !!context;
  const html = useMemo(() => lanesHtml(orb, theme, reduce, expanded), [orb, theme, reduce, expanded]);
  const message = useMemo(() => lanesMessage(frame, context), [frame, context]);
  // srcdoc is opaque; target only this frame. The compact view receives no call text.
  const send = useCallback(() => ref.current?.contentWindow?.postMessage(message, "*"), [message]);
  useEffect(send, [send]);
  return <iframe ref={ref} srcDoc={html} onLoad={send} onError={onFailure} sandbox="allow-scripts"
    data-testid={expanded ? "voice-context-surface" : "voice-lanes-surface"}
    aria-hidden={expanded ? undefined : true} tabIndex={expanded ? undefined : -1}
    title={expanded ? "Live call context board" : "Voice lanes visualization"}
    style={expanded ? { display: "block", width: "100%", height: "100%", border: 0 }
      : { display: "block", width: 240, height: 240, border: 0, borderRadius: 120, pointerEvents: "none" }} />;
}
