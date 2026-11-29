import { useCallback, useEffect, useMemo, useRef } from "react";
import { lanesHtml, lanesMessage, type LanesSurfaceProps } from "../lib/voice-lanes-host";

export function VoiceLanesSurface({ orb, theme, reduce, frame, onFailure }: LanesSurfaceProps) {
  const ref = useRef<HTMLIFrameElement>(null);
  const html = useMemo(() => lanesHtml(orb, theme, reduce), [orb, theme, reduce]);
  const message = useMemo(() => JSON.stringify(lanesMessage(frame)), [frame]);
  // srcdoc is opaque by design. Target only this specific iframe window and send metadata, never call text.
  const send = useCallback(() => ref.current?.contentWindow?.postMessage(JSON.parse(message), "*"), [message]);
  useEffect(send, [send]);
  return <iframe ref={ref} srcDoc={html} onLoad={send} onError={onFailure} sandbox="allow-scripts"
    data-testid="voice-lanes-surface" aria-hidden="true" tabIndex={-1} title="Voice lanes visualization"
    style={{ display: "block", width: 240, height: 240, border: 0, borderRadius: 120, pointerEvents: "none" }} />;
}
