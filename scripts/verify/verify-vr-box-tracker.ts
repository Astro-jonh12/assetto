import assert from "node:assert/strict";
import { Quaternion, MathUtils } from "three";
import { VrBoxPose } from "../../src/lib/vr-box/vr-box-pose";
import { VrBoxTracker } from "../../src/lib/vr-box/vr-box-tracker";
import { VrBoxSession } from "../../src/lib/vr-box/vr-box-state";

const q = new Quaternion();
const pose = new VrBoxPose();
const tuning = { sensitivity: 1, smoothingMs: 0 };
const angle = () => MathUtils.radToDeg(q.angleTo(new Quaternion()));
const close = (degrees: number) => assert(Math.abs(angle() - degrees) < 0.001, String(angle()));
for (const frame of [90, 270]) {
  const gamma = frame === 90 ? -89.99 : 89.99;
  pose.update(359, 0, gamma, frame, 0, tuning);
  pose.copyTo(q);
  close(0);
  pose.update(1, 0, gamma, frame, 10, tuning);
  pose.copyTo(q);
  close(2);
  assert(q.y > 0);
  pose.recenter();
  pose.copyTo(q);
  close(0);
  pose.update(1, 10, gamma, frame, 20, tuning);
  pose.copyTo(q);
  close(10);
  assert(frame === 90 ? q.z < 0 : q.z > 0);
  pose.update(1, 0, gamma * 0.9, frame, 30, tuning);
  pose.copyTo(q);
  close(8.999);
  assert(q.x < 0);
}
pose.reset();
pose.update(0, 90, 0, 0, 0, tuning);
pose.update(20, 90, 0, 0, 10, { sensitivity: 1.5, smoothingMs: 10 });
pose.copyTo(q);
close(30 * (1 - Math.exp(-1)));
console.log("PASS quaternion wrap, screen rotation, recenter, gain and filtering");

async function lifecycle() {
  let now = 0;
  let tick = () => {};
  const phone = Object.assign(new EventTarget(), {
    orientation: 90, screen: {}, setInterval(fn: () => void) { tick = fn; return 1; }, clearInterval() {},
  });
  const page = Object.assign(new EventTarget(), {hidden: false});
  Object.defineProperties(globalThis, {
    window: {value:phone}, document: {value:page}, performance: {value:{now: () => now}},
  });
  const session = new VrBoxSession(() => false, false, () => "probe-required");
  const sensor = new VrBoxTracker(session, tuning);
  const emit = (alpha: number | null) => phone.dispatchEvent(Object.assign(new Event("deviceorientation"), {alpha, beta:90, gamma:0}));
  await sensor.start();
  emit(null);
  assert(!sensor.read(q));
  now = 3100;
  tick();
  assert.equal(session.failure, "sensor-unavailable");
  await sensor.start();
  emit(0);
  now += 20;
  emit(30);
  assert(sensor.read(q));
  close(30);
  assert.equal(sensor.sampleHz, 50);
  sensor.recenter();
  assert(sensor.read(q));
  close(0);
  now += 1100;
  tick();
  assert.equal(session.failure, "tracking-lost");
  await sensor.start();
  emit(45);
  page.hidden = true;
  page.dispatchEvent(new Event("visibilitychange"));
  assert.equal(session.state, "suspended");
  assert(!sensor.read(q));
  page.hidden = false;
  await sensor.start();
  emit(85);
  assert(sensor.read(q));
  close(0);
  sensor.stop();
  emit(20);
  assert(!sensor.read(q));
  console.log("PASS missing sensor, timeout, suspension, resume and stop");
}
lifecycle().catch(error => { console.error(error); process.exitCode = 1; });
