import type { VrBoxCenter, VrBoxSettings } from "./vr-box-types";

function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function bounded(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}
function center(value: unknown): VrBoxCenter {
  const c = fields(value);
  return { x: bounded(c.x, 0, 1, 0.5), y: bounded(c.y, 0, 1, 0.5) };
}

// Neutral starting profile. These bounds protect saved preferences, not a lens calibration.
export function parseVrBoxSettings(value?: unknown): VrBoxSettings {
  const raw = fields(value);
  const o = fields(raw.optics);
  const t = fields(raw.tracking);
  return {
    optics: {
      enabled: o.enabled === true,
      ipdMm: bounded(o.ipdMm, 45, 80, 64),
      lensSeparationMm: bounded(o.lensSeparationMm, 40, 90, 64),
      distortionScale: bounded(o.distortionScale, 0.5, 2, 1),
      leftCenter: center(o.leftCenter),
      rightCenter: center(o.rightCenter),
      k1: bounded(o.k1, -2, 2, 0),
      k2: bounded(o.k2, -2, 2, 0),
      k3: bounded(o.k3, -2, 2, 0),
    },
    tracking: {
      sensitivity: bounded(t.sensitivity, 0.5, 2, 1),
      smoothingMs: bounded(t.smoothingMs, 0, 200, 0),
    },
    verticalFovDeg: bounded(raw.verticalFovDeg, 40, 120, 90),
    renderScale: bounded(raw.renderScale, 0.5, 1, 0.75),
    comfortMode: raw.comfortMode !== false,
    showHud: raw.showHud !== false,
  };
}
