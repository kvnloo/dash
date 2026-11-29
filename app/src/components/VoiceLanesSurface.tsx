import { useCallback, useEffect, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { lanesHtml, lanesInjection, lanesMessage, type LanesSurfaceProps } from "../lib/voice-lanes-host";

export function VoiceLanesSurface({ orb, theme, reduce, frame, onFailure }: LanesSurfaceProps) {
  const ref = useRef<WebView>(null);
  const source = useMemo(() => ({ html: lanesHtml(orb, theme, reduce), baseUrl: "about:blank" }), [orb, theme, reduce]);
  const script = lanesInjection(lanesMessage(frame));
  const send = useCallback(() => ref.current?.injectJavaScript(script), [script]);
  useEffect(send, [send]);
  return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={styles.box} testID="voice-lanes-surface">
    <WebView ref={ref} source={source} originWhitelist={["about:blank"]}
      style={styles.screen} javaScriptEnabled domStorageEnabled={false} scrollEnabled={false}
      allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
      thirdPartyCookiesEnabled={false} setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={request => request.url === "about:blank"}
      onLoadEnd={send} onError={onFailure} onContentProcessDidTerminate={onFailure} onRenderProcessGone={onFailure} />
  </View>;
}

const styles = StyleSheet.create({ box: { width: 240, height: 240, borderRadius: 120, overflow: "hidden" }, screen: { backgroundColor: "transparent" } });
