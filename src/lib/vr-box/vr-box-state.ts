import { vrBoxSupport, type VrBoxSupport } from "./vr-box-support";
import type { VrBoxFailure, VrBoxState } from "./vr-box-types";

type Reading = Pick<DeviceOrientationEvent, "alpha" | "beta" | "gamma">;

// Each request owns a unique token. A late permission or calibration callback
// from an earlier request must never revive a cancelled presentation.
export class VrBoxSession {
  private current: VrBoxState = "off";
  private readonly observers = new Set<() => void>();
  subscribe = (notify: () => void) => {
    this.observers.add(notify);
    return () => { this.observers.delete(notify); };
  };
  snapshot = () => this.current;
  private get phase() { return this.current; }
  private set phase(value: VrBoxState) {
    this.current = value;
    for (const notify of this.observers) notify();
  }
  private token?: symbol;
  private reason?: VrBoxFailure;
  private disposed = false;

  constructor(
    private readonly xrBusy: () => boolean,
    private readonly webGPU: boolean,
    private readonly support: () => VrBoxSupport = vrBoxSupport
  ) {}

  get state() { return this.phase; }
  get failure() { return this.reason; }
  get busy() { return this.token !== undefined; }

  availability() {
    if (this.disposed) return "disposed";
    if (this.xrBusy()) return "webxr-active";
    if (this.webGPU) return "webgpu-active";
    return this.support();
  }

  begin(): symbol | undefined {
    if (this.busy) return;
    const status = this.availability();
    if (status !== "permission-required" && status !== "probe-required") return;
    this.reason = undefined;
    this.token = Symbol();
    this.phase = status === "permission-required" ? "requesting" : "waiting-sensor";
    return this.token;
  }

  permission(token: symbol, granted: boolean) {
    if (token !== this.token || this.phase !== "requesting") return;
    if (!granted) return this.fail(token, "permission-denied");
    this.phase = "waiting-sensor";
  }

  reading(token: symbol, { alpha, beta, gamma }: Reading) {
    if (token !== this.token || this.phase !== "waiting-sensor") return;
    if ([alpha, beta, gamma].every(Number.isFinite)) this.phase = "calibrating";
  }

  calibrated(token: symbol) {
    if (token === this.token && this.phase === "calibrating" && !this.xrBusy()) this.phase = "active";
  }

  suspend() {
    if (!this.busy) return;
    this.phase = "suspended";
    this.token = Symbol();
  }

  resume() {
    if (this.phase !== "suspended") return;
    this.exit();
    return this.begin();
  }

  fail(token: symbol, reason: VrBoxFailure) {
    if (token !== this.token) return;
    this.token = undefined;
    this.phase = "error";
    this.reason = reason;
  }

  exit() {
    this.token = undefined;
    this.reason = undefined;
    this.phase = "off";
  }

  dispose() {
    this.exit();
    this.disposed = true;
  }
}
