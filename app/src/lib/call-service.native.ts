import Constants, { ExecutionEnvironment } from "expo-constants";
import { requireOptionalNativeModule } from "expo-modules-core";
import { PermissionsAndroid, Platform } from "react-native";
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
  start: muted => {
    native.start(muted);
    // Android 13+: without this the service runs but its Hang up / Mute notification stays hidden.
    if (Number(Platform.Version) >= 33) void PermissionsAndroid.request("android.permission.POST_NOTIFICATIONS" as never).catch(() => {});
  },
  stop: () => native.stop(),
  setMuted: muted => native.setMuted(muted),
  onAction: listener => {
    const subscription = native.addListener("onAction", event => {
      if (event.action === "hangup" || event.action === "mute") listener(event.action);
    });
    return () => subscription.remove();
  },
};
