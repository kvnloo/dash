import Constants, { ExecutionEnvironment } from "expo-constants";
import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";
import type { CallServiceHost } from "./call-service-binding";

interface CallModule {
  start(muted: boolean): void;
  stop(): void;
  setMuted(muted: boolean): void;
  addListener(event: "onAction", listener: (event: { action?: unknown }) => void): { remove(): void };
}
const native = Platform.OS === "android" && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient
  ? requireOptionalNativeModule<CallModule>("DashCall") : null;

export const callServiceHost: CallServiceHost | null = native && {
  start: muted => native.start(muted),
  stop: () => native.stop(),
  setMuted: muted => native.setMuted(muted),
  onAction: listener => {
    const subscription = native.addListener("onAction", event => {
      if (event.action === "hangup" || event.action === "mute") listener(event.action);
    });
    return () => subscription.remove();
  },
};
