import type { CameraMode } from "@/types/f1";
import { Quaternion, type Camera } from "three";
import { isChaseCameraMode } from "../render/camera-modes";
import type { VrBoxTracker } from "./vr-box-tracker";

export class VrBoxCamera {
  private readonly base = new Quaternion();
  private readonly head = new Quaternion();
  private applied?: Camera;

  sample(mode: CameraMode, tracker: Pick<VrBoxTracker, "read">) {
    return (mode === "cockpit" || mode === "free" || mode === "tv_side" ||
      mode === "tv_pod" || isChaseCameraMode(mode)) && tracker.read(this.head);
  }

  apply(camera: Camera) {
    this.applied = camera;
    this.base.copy(camera.quaternion);
    camera.quaternion.multiply(this.head);
    camera.updateMatrixWorld();
  }

  // Never feed the previous frame's head rotation back into the rig.
  restore() {
    if (!this.applied) return;
    this.applied.quaternion.copy(this.base);
    this.applied.updateMatrixWorld();
    this.applied = undefined;
  }
}
