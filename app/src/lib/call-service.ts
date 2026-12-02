import type { CallServiceHost } from "./call-service-binding";
/** Web and iOS have no foreground service. */
export const callServiceHost: CallServiceHost | null = null;
