/**
 * Checks how the podium shot parks its cars (`src/lib/render/podium-shot.ts`), on a synthetic straight and synthetic
 * ground, so it runs in a clone without the hosted circuits (verify-podium-shot.ts, which needs RISE Motordrome's
 * model, checks the flow, the framing and the cars drawn).
 *
 * The player's car at rest: the drive poses the player's rig from the cool-down lap and the podium poses it again,
 * parked, in the same frame. The parked pose has to leave nothing of the first on the car: no speed, force or gear in
 * the telemetry the rig is given, and the tyres written at rest (on the LC26's own wheels, by the real `updateCorners`).
 *
 * Run: npx tsx scripts/verify/verify-podium-park.ts
 */
import { existsSync } from "node:fs";
import * as THREE from "three";
import type { CarTelemetry, RaceResultEntry, RaceStatus } from "../../src/types/f1";
import type { BuiltTrackData } from "../../src/lib/track-data";
import type { SimCarRig } from "../../src/lib/car-builder-2026";
import type { InterpolatedPeerState } from "../../src/lib/sim/multiplayer-sync";
import type { TyreVisualState } from "../../src/lib/sim/simulator-car";
import { updateCorners, type WheelSeating } from "../../src/lib/render/corner-rig";
import { PodiumDirector, podiumStillTelemetry } from "../../src/lib/render/podium-shot";
import { LC26_GLB, buildLc26Rig } from "../lib/wheel-hub-seating";

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    passed++;
    console.log(`  ok  ${name}${detail ? ` (${detail})` : ""}`);
  } else {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

/** A level straight along +Z, 14 m wide, the pole 100 m along it */
const straight = {
  totalLengthM: 2000,
  spawnGrid: [{ s: 100 }],
  getSampleAtDistance: (s: number) => ({
    position: new THREE.Vector3(0, 0, s),
    tangent: new THREE.Vector3(0, 0, 1),
    binormal: new THREE.Vector3(-1, 0, 0),
    width: 14,
  }),
} as unknown as BuiltTrackData;

const row = (position: number, code: string): RaceResultEntry => ({
  position,
  driverCode: code,
  name: code,
  teamColorHex: "#fff",
  isPlayer: code === "YOU",
  finishTimeS: 300 + position,
  gapS: null,
  lapsDown: 0,
  lapsCompleted: 2,
  bestLapMs: null,
  dnf: false,
});
const race = { phase: "finished", lightsOn: 0, position: 1, fieldSize: 3, lap: 2, standings: [], results: [row(1, "YOU"), row(2, "B"), row(3, "C")] } as unknown as RaceStatus;
const peer = (id: string, code: string): InterpolatedPeerState =>
  ({ peerId: id, driverCode: code, teamColorHex: "#fff", position: new THREE.Vector3(50, 0, 50), quaternion: new THREE.Quaternion(), linearVelocity: new THREE.Vector3(), wheelRPMs: [0, 0, 0, 0], speedKmh: 90 }) as unknown as InterpolatedPeerState;
const peers = [peer("b", "B"), peer("c", "C")];

/** The cool-down lap's telemetry at frame `k`: at speed, steering, braking, changing gear */
const live = (k: number): CarTelemetry =>
  ({
    speedKmh: 144,
    speedMs: 40,
    rpm: 9000 + 800 * Math.sin(k),
    gear: 3 + (k % 3),
    throttle: 0.4,
    brake: k % 2 ? 0.6 : 0,
    clutch: 1,
    steering: 0.5 * Math.sin(k * 0.7),
    steerInput: 0.5 * Math.sin(k * 0.7),
    longitudinalG: -1.2 * (k % 2),
    lateralG: 1.8 * Math.sin(k * 0.7),
    verticalG: 1 + 0.3 * Math.sin(k * 2.1),
    chassisVerticalG: 1 + 0.2 * Math.sin(k * 1.3),
    driveshaftRadS: 120,
    mgukPowerKw: -80,
    icePowerKw: 200,
    totalPowerKw: 120,
    turboBoostBar: 0.8,
    manualOverrideActive: true,
    activeAeroMode: "Z_MODE",
    tireSlipRatio: [0.4, 0.3, 0.2, 0.1],
    wheelSlipRatios: [0.05, -0.05, 0.1, -0.1],
    wheelSlipAnglesDeg: [3, -3, 2, -2],
    suspensionVelocityMs: [0.2, -0.2, 0.1, -0.1],
    suspensionTravelMm: [10, 12, 8, 9],
    frontSlipAngleDeg: 3,
    rearSlipAngleDeg: 2,
    ffbTorqueNorm: 0.4,
    onKerbLeft: true,
    onKerbRight: false,
    tireWearPct: [12, 13, 14, 15],
    tireTempsC: [90, 91, 92, 93],
    brakeTempsC: [400, 410, 300, 310],
    fuelKg: 20,
  }) as unknown as CarTelemetry;

console.log("The telemetry the parked car is posed with");
{
  const t = live(3);
  const s = podiumStillTelemetry(t);
  const zero = (a: readonly number[]) => a.every((v) => v === 0);
  check("no speed, in either unit (the rigs spin and blur the wheels by speedMs)", s.speedKmh === 0 && s.speedMs === 0, `${s.speedKmh} km/h, ${s.speedMs} m/s`);
  check("no steering, no pedal", s.steering === 0 && s.steerInput === 0 && s.throttle === 0 && s.brake === 0);
  check("no cornering or braking force (the driver's head leans by them), the car's weight alone", s.lateralG === 0 && s.longitudinalG === 0 && s.verticalG === 1 && s.chassisVerticalG === 1, `${s.lateralG} / ${s.longitudinalG} / ${s.verticalG}`);
  check("neutral, the engine and the driveshaft not turning (a gear change plays the driver's shift)", s.gear === 0 && s.rpm === 0 && s.driveshaftRadS === 0);
  check("no slip, no suspension movement, no steering torque", zero(s.tireSlipRatio) && zero(s.wheelSlipRatios) && zero(s.wheelSlipAnglesDeg) && zero(s.suspensionVelocityMs) && s.frontSlipAngleDeg === 0 && s.rearSlipAngleDeg === 0 && s.ffbTorqueNorm === 0);
  check("no power, boost or kerb", s.mgukPowerKw === 0 && s.icePowerKw === 0 && s.totalPowerKw === 0 && s.turboBoostBar === 0 && !s.manualOverrideActive && !s.onKerbLeft && !s.onKerbRight);
  check("the car as it is kept: tyre wear and heat, brake heat, fuel", s.tireWearPct === t.tireWearPct && s.tireTempsC === t.tireTempsC && s.brakeTempsC === t.brakeTempsC && s.fuelKg === 20);
  check("the car's own telemetry untouched", t.speedMs === 40 && t.gear === 3 && t.lateralG !== 0);
  const bare = podiumStillTelemetry({ ...t, steerInput: undefined, chassisVerticalG: undefined, driveshaftRadS: undefined, ffbTorqueNorm: undefined } as CarTelemetry);
  check("channels a car does not have stay absent", bare.steerInput === undefined && bare.chassisVerticalG === undefined && bare.driveshaftRadS === undefined && bare.ffbTorqueNorm === undefined);
}

console.log("The player's rig, posed twice a frame");
if (!existsSync(LC26_GLB)) {
  console.log(`  SKIP: the LC26's model is not in this copy (${LC26_GLB}): npm run fetch-dev-content fetches it`);
} else {
  // 60 fps frames on a clock of the suite's own: the drawn spin is timed by performance.now()
  let clockMs = 1000;
  const realNow = performance.now.bind(performance);
  performance.now = () => clockMs;

  /** The cool-down lap's tyres at frame `k`, in rig order (FR, FL, RR, RL): loaded, pushed sideways, turning */
  const liveTyres = (k: number): TyreVisualState[] =>
    [0, 1, 2, 3].map((i) => ({
      loadedRadiusM: 0.33,
      verticalDeflectionM: 0.012 + 0.01 * Math.abs(Math.sin(k * 0.7 + i)),
      lateralForceN: 6000 * Math.sin(k * 0.7 + i),
      camberRad: 0,
      onRoad: true,
      spinRad: k * 2.3 + i,
      spinVelRadS: 120,
    }));

  /** One run of `frames` frames; `drivePoses`: the drive poses the rig from the cool-down lap before the podium does */
  const run = (drivePoses: boolean, frames = 40) => {
    const lc26 = buildLc26Rig();
    const seen: { t: CarTelemetry; wheels?: WheelSeating }[] = [];
    const rig = {
      root: lc26.root,
      chassisGroup: lc26.root.children[0] as THREE.Group,
      updateFromTelemetry: (t: CarTelemetry, _pitch: number, _roll: number, wheelRotationRad: number, _dt?: number, wheels?: WheelSeating) => {
        seen.push({ t, wheels });
        updateCorners(lc26.corners, -t.steering * 0.3, wheelRotationRad, wheels, t.speedMs);
      },
    } as unknown as SimCarRig;
    const director = new PodiumDirector(straight, () => {});
    director.update({ race, dt: 1 / 60, allowed: true, peers, ground: null });
    const carPos = new THREE.Vector3(300, 0, 900);
    const carQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.4);
    const driveWheels: WheelSeating = { ground: null, position: carPos, quaternion: carQuat, hubs: true };
    const fronts = lc26.corners.filter((c) => c.isFront);
    const all = lc26.corners;
    const rows: { drop: number[]; plane: number[]; hub: number[]; steer: number[]; spin: number[] }[] = [];
    for (let k = 0; k < frames; k++) {
      clockMs += 1000 / 60;
      const t = live(k);
      if (drivePoses) {
        rig.root.position.copy(carPos);
        rig.root.quaternion.copy(carQuat);
        driveWheels.tyres = liveTyres(k);
        driveWheels.timeS = clockMs / 1000;
        rig.updateFromTelemetry(t, 0.01, 0.02, k * 2.3, 1 / 60, driveWheels);
      }
      clockMs += 0.05;
      director.drawPlayer(rig, t, null, 1 / 60);
      rows.push({
        drop: all.map((c) => c.tyre!.axleDropM),
        plane: all.map((c) => c.tyre!.road.plane.w),
        hub: all.map((c) => c.steer.position.y),
        steer: fronts.map((c) => c.steer.rotation.y),
        spin: all.map((c) => c.spin.rotation.x),
      });
    }
    const spread = (key: keyof (typeof rows)[number]) =>
      Math.max(...rows[0][key].map((_, i) => Math.max(...rows.map((r) => r[key][i])) - Math.min(...rows.map((r) => r[key][i]))));
    return { director, rig, seen, rows, spread, shot: director.shot, parked: rig.root.position.clone() };
  };

  const twice = run(true);
  const last = twice.seen[twice.seen.length - 1];
  check("the shot is on, the player's car on its place (P1, on the centre line at the pole)", twice.shot && twice.parked.distanceTo(new THREE.Vector3(0, 0, 100)) < 1e-6, twice.parked.toArray().join(", "));
  check("the parked pose gets the telemetry at rest", last.t.speedMs === 0 && last.t.lateralG === 0 && last.t.gear === 0 && last.t.steering === 0);
  check("and four tyres at rest, seated on the road (not on the physics' hubs)", last.wheels?.tyres?.length === 4 && last.wheels.tyres.every((s) => s.onRoad && s.lateralForceN === 0 && s.verticalDeflectionM === 0) && !last.wheels.hubs);
  check("the front wheels straight", twice.spread("steer") === 0 && twice.rows.every((r) => r.steer.every((a) => a === 0)));
  check(
    "every tyre's squash is the parked car's own, the same every frame (not the cool-down lap's load)",
    twice.spread("drop") < 1e-9,
    `varies by ${(twice.spread("drop") * 1000).toFixed(3)} mm over ${twice.rows.length} frames`
  );
  check(
    "and the road plane it flattens on",
    twice.spread("plane") < 1e-9 && twice.spread("hub") < 1e-9,
    `plane by ${(twice.spread("plane") * 1000).toFixed(3)} mm, hub by ${(twice.spread("hub") * 1000).toFixed(3)} mm`
  );
  // Not checked: with the drive's pose still made, the drawn spin is fed the lap's angle and then 0 each frame, and
  // above ~8 m/s it does not come back to where it was (corner-rig.ts `drawnSpin`). The drive has to leave its pose out
  console.log(`  note  with the drive's own pose still made, the wheels' drawn spin moves by up to ${twice.spread("spin").toFixed(3)} rad between frames of the shot`);

  const once = run(false);
  check("posed by the podium alone (the drive leaving its pose out while `shot` is true): the wheels do not turn", once.shot && once.spread("spin") === 0, `${once.spread("spin")} rad`);
  check("nor move", once.spread("drop") < 1e-9 && once.spread("plane") < 1e-9 && once.spread("hub") < 1e-9 && once.spread("steer") === 0);
  check("the same parked tyres either way", Math.abs(once.rows[5].drop[0] - twice.rows[5].drop[0]) < 1e-9 && Math.abs(once.rows[5].hub[0] - twice.rows[5].hub[0]) < 1e-9);

  performance.now = realNow;
}

console.log(failed ? `\n${failed} check(s) failed, ${passed} passed` : `\n${passed} checks passed`);
process.exit(failed ? 1 : 0);
