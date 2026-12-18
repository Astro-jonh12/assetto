import { Euler, MathUtils, Quaternion, Vector3 } from "three";
import type { VrBoxSettings } from "./vr-box-types";

const rad = MathUtils.DEG2RAD;
const cameraFrame = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
const screenAxis = new Vector3(0, 0, 1);
const neutral = new Quaternion();

export class VrBoxPose {
  private readonly angles = new Euler();
  private readonly screen = new Quaternion();
  private readonly raw = new Quaternion();
  private readonly inverseZero = new Quaternion();
  private readonly relative = new Quaternion();
  private readonly target = new Quaternion();
  private readonly filtered = new Quaternion();
  private frame?: number;
  private lastMs = 0;

  reset() { this.frame = undefined; }

  recenter() {
    this.inverseZero.copy(this.raw).invert();
    this.filtered.identity();
  }

  update(alpha: number, beta: number, gamma: number, frame: number, now: number, tuning: VrBoxSettings["tracking"]) {
    // W3C intrinsic Z-X-Y in phone coordinates, expressed in Three's Y-up camera frame.
    this.raw.setFromEuler(this.angles.set(beta * rad, alpha * rad, -gamma * rad, "YXZ"))
      .multiply(cameraFrame).multiply(this.screen.setFromAxisAngle(screenAxis, -frame * rad)).normalize();
    if (this.frame !== frame) {
      this.frame = frame;
      this.recenter();
    }
    this.relative.multiplyQuaternions(this.inverseZero, this.raw).normalize();
    // Shortest arc gain, capped at a half turn to avoid wrapping past the back.
    const angle = neutral.angleTo(this.relative);
    const gain = angle > 0 ? Math.min(tuning.sensitivity, Math.PI / angle) : 1;
    this.target.slerpQuaternions(neutral, this.relative, gain).normalize();
    const dt = Math.max(0, now - this.lastMs);
    this.lastMs = now;
    this.filtered.slerp(this.target, tuning.smoothingMs ? -Math.expm1(-dt / tuning.smoothingMs) : 1).normalize();
  }

  copyTo(out: Quaternion) { return out.copy(this.filtered); }
}
