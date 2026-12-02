import { useCallback, useEffect, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { lanesHtml, lanesInjection, lanesMessage, type LanesSurfaceProps } from "../lib/voice-lanes-host";

export function VoiceLanesSurface({ orb, theme, reduce, frame, context, onFailure }: LanesSurfaceProps) {
  const ref = useRef<WebView>(null);
  const expanded = !!context;
  const source = useMemo(() => ({ html: lanesHtml(orb, theme, reduce, expanded), baseUrl: "about:blank" }), [orb, theme, reduce, expanded]);
  const script = lanesInjection(lanesMessage(frame, context));
  const send = useCallback(() => ref.current?.injectJavaScript(script), [script]);
  useEffect(send, [send]);
  return <View pointerEvents={expanded ? "auto" : "none"} importantForAccessibility={expanded ? "auto" : "no-hide-descendants"}
    style={expanded ? styles.expanded : styles.box} testID={expanded ? "voice-context-surface" : "voice-lanes-surface"}>
    <WebView ref={ref} source={source} originWhitelist={["about:blank"]}
      style={styles.screen} javaScriptEnabled domStorageEnabled={false} scrollEnabled={expanded}
      allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
      thirdPartyCookiesEnabled={false} setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={request => request.url === "about:blank"}
      onLoadEnd={send} onError={onFailure} onContentProcessDidTerminate={onFailure} onRenderProcessGone={onFailure} />
  </View>;
}

const styles = StyleSheet.create({ box: { width: 240, height: 240, borderRadius: 120, overflow: "hidden" }, expanded: { flex: 1, width: "100%" }, screen: { backgroundColor: "transparent" } });
