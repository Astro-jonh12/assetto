import type { Quaternion } from "three";
import { currentSensorFrameAngle, requestTiltPermission } from "../input/touch-input";
import { VrBoxPose } from "./vr-box-pose";
import type { VrBoxSession } from "./vr-box-state";
import type { VrBoxSettings } from "./vr-box-types";

export class VrBoxTracker {
  private readonly pose = new VrBoxPose();
  private request?: symbol;
  private listeners?: AbortController;
  private watchdog?: number;
  private started = 0;
  private last?: number;
  private rate = 0;
  private frame = 0;

  constructor(readonly session: VrBoxSession, private readonly tuning: VrBoxSettings["tracking"]) {}

  // Call directly from a tap so Safari still has user activation.
  async start() {
    if (this.request || typeof window === "undefined" || document.hidden) return;
    const token = this.session.state === "suspended" ? this.session.resume() : this.session.begin();
    if (!token) return;
    this.request = token;
    const listeners = this.listeners = new AbortController();
    const { signal } = listeners;
    const interrupt = () => {
      if (this.request !== token) return;
      this.detach();
      this.session.suspend();
    };
    document.addEventListener("visibilitychange", () => { if (document.hidden) interrupt(); }, { signal });
    window.addEventListener("pagehide", interrupt, { signal });
    if (this.session.state === "requesting") {
      const granted = await requestTiltPermission();
      if (this.request !== token) return;
      this.session.permission(token, granted);
    }
    if (this.session.state !== "waiting-sensor") return this.detach();
    this.started = performance.now();
    this.frame = currentSensorFrameAngle();
    window.addEventListener("deviceorientation", event => {
      const { alpha, beta, gamma } = event;
      if (token !== this.request || alpha == null || beta == null || gamma == null ||
          !Number.isFinite(alpha) || !Number.isFinite(beta) || !Number.isFinite(gamma)) return;
      const now = performance.now();
      if (this.expired(now)) return;
      this.session.reading(token, event);
      this.frame = currentSensorFrameAngle();
      this.pose.update(alpha, beta, gamma, this.frame, now, this.tuning);
      if (this.last !== undefined && now > this.last) {
        const hz = 1000 / (now - this.last);
        this.rate = this.rate ? 0.9 * this.rate + 0.1 * hz : hz;
      }
      this.last = now;
      this.session.calibrated(token);
    }, { signal });
    this.watchdog = window.setInterval(() => this.expired(performance.now()), 200);
  }

  private expired(now: number) {
    if (!this.request) return true;
    if (!this.session.busy) {
      this.detach();
      return true;
    }
    if (now - (this.last ?? this.started) <= (this.last === undefined ? 3000 : 1000)) return false;
    this.session.fail(this.request, this.last === undefined ? "sensor-unavailable" : "tracking-lost");
    this.detach();
    return true;
  }

  get sampleHz() { return this.rate; }
  get screenAngle() { return this.frame; }
  get ageMs() { return this.last === undefined ? null : performance.now() - this.last; }

  read(out: Quaternion): boolean {
    if (this.session.state !== "active" || this.expired(performance.now()) || this.frame !== currentSensorFrameAngle()) return false;
    this.pose.copyTo(out);
    return true;
  }

  recenter() {
    if (this.session.state === "active" && !this.expired(performance.now())) this.pose.recenter();
  }

  private detach() {
    this.listeners?.abort();
    if (this.watchdog !== undefined) window.clearInterval(this.watchdog);
    this.watchdog = undefined;
    this.request = this.last = undefined;
    this.rate = 0;
    this.pose.reset();
  }

  stop() {
    this.detach();
    this.session.exit();
  }
}
