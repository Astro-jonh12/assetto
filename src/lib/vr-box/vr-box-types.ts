export interface VrBoxCenter {
  x: number;
  y: number;
}

export interface VrBoxSettings {
  optics: {
    enabled: boolean;
    ipdMm: number;
    lensSeparationMm: number;
    distortionScale: number;
    leftCenter: VrBoxCenter;
    rightCenter: VrBoxCenter;
    k1: number;
    k2: number;
    k3: number;
  };
  tracking: { sensitivity: number; smoothingMs: number };
  verticalFovDeg: number;
  renderScale: number;
  comfortMode: boolean;
  showHud: boolean;
}

export type VrBoxState = "off" | "requesting" | "waiting-sensor" | "calibrating" | "active" | "suspended" | "error";
export type VrBoxFailure = "permission-denied" | "sensor-unavailable" | "tracking-lost" | "context-lost";
