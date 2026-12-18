import assert from "node:assert/strict";
import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { VrBoxCamera } from "../../src/lib/vr-box/vr-box-camera";

const view = new VrBoxCamera();
const camera = new PerspectiveCamera();
camera.position.set(4, 2, 8);
const start = camera.position.clone();
const head = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.4);
const tracker = { read(out: Quaternion) { out.copy(head); return true; } };
for (const mode of ["cockpit", "chase", "chase_close", "chase_low", "chase_far", "tv_side", "tv_pod", "free"] as const) {
  camera.rotateY(0.12);
  const base = camera.quaternion.clone();
  for (let frame = 0; frame < 20; frame++) {
    assert.ok(view.sample(mode, tracker));
    view.apply(camera);
    assert.ok(camera.quaternion.equals(base.clone().multiply(head)));
    assert.ok(camera.position.equals(start));
    view.restore();
    assert.ok(camera.quaternion.equals(base));
  }
}
assert.equal(view.sample("helicopter", tracker), false);
assert.equal(view.sample("cockpit", { read: () => false }), false);
console.log("VR Box: 8 views, local rotation, no drift, unsupported view and missing pose OK");
