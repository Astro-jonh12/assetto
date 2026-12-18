export type VrBoxSupport = "unknown" | "insecure-context" | "orientation-unavailable" | "permission-required" | "probe-required";

interface SensorEnvironment {
  isSecureContext: boolean;
  DeviceOrientationEvent?: { requestPermission?: unknown };
}

// Presence of the API alone cannot establish that the phone reports all three axes.
export function vrBoxSupport(env: SensorEnvironment | null = typeof window === "undefined" ? null : window as SensorEnvironment): VrBoxSupport {
  if (!env) return "unknown";
  if (!env.isSecureContext) return "insecure-context";
  if (!env.DeviceOrientationEvent) return "orientation-unavailable";
  return typeof env.DeviceOrientationEvent.requestPermission === "function" ? "permission-required" : "probe-required";
}
