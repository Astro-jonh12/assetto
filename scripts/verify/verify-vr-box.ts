import assert from "node:assert/strict";
import { ACCOUNT_SETTINGS_FIELDS, SETTINGS_KEY } from "../../src/lib/account/save-model";
import { defaultPlayerSettings, loadPlayerSettings, parsePlayerSettings, savePlayerSettings } from "../../src/lib/settings/player-settings";
import { VrBoxSession } from "../../src/lib/vr-box/vr-box-state";
import { vrBoxSupport } from "../../src/lib/vr-box/vr-box-support";

const defaults = defaultPlayerSettings().vrBox;
assert.deepEqual(parsePlayerSettings({}).vrBox, defaults);
assert.deepEqual(parsePlayerSettings({ vrBox: null }).vrBox, defaults);
defaults.optics.leftCenter.x = 0;
assert.equal(defaultPlayerSettings().vrBox.optics.leftCenter.x, 0.5);
assert.equal(defaults.optics.rightCenter.x, 0.5);
const settings = parsePlayerSettings({ device: "controller", vrBox: {
  optics: { ipdMm: 63, k1: Infinity, leftCenter: { x: -1, y: 0.4 }, enabled: "yes" },
  tracking: { sensitivity: NaN, smoothingMs: 999, enabled: false },
  state: "active", permission: true, renderScale: -1,
} });
const profile = settings.vrBox;
assert.equal(settings.device, "controller");
assert.equal(profile.optics.k1, 0);
assert.equal(profile.optics.enabled, false);
assert.equal(profile.optics.ipdMm, 63);
assert.deepEqual(profile.optics.leftCenter, { x: 0, y: 0.4 });
assert.deepEqual(profile.tracking, { sensitivity: 1, smoothingMs: 200 });
assert.equal(profile.renderScale, 0.5);
assert(!("state" in profile || "permission" in profile));
assert(!ACCOUNT_SETTINGS_FIELDS.includes("vrBox"));
const memory = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => memory.set(key, value),
  removeItem: (key: string) => memory.delete(key),
} });
savePlayerSettings(settings);
assert.deepEqual(JSON.parse(memory.get(SETTINGS_KEY)!).vrBox, profile);
assert.deepEqual(loadPlayerSettings().vrBox, profile);
console.log("PASS device-only preferences, legacy saves, validation and storage round trip");

assert.equal(vrBoxSupport(null), "unknown");
assert.equal(vrBoxSupport({ isSecureContext: false }), "insecure-context");
assert.equal(vrBoxSupport({ isSecureContext: true }), "orientation-unavailable");
assert.equal(vrBoxSupport({ isSecureContext: true, DeviceOrientationEvent: {} }), "probe-required");
assert.equal(vrBoxSupport({ isSecureContext: true, DeviceOrientationEvent: {
  requestPermission() { throw Error("detection must not prompt"); },
} }), "permission-required");
console.log("PASS compatibility without prompting or accessing XR");

let xr = true;
const session = new VrBoxSession(() => xr, false, () => "permission-required");
assert.equal(session.begin(), undefined);
xr = false;
assert.equal(new VrBoxSession(() => false, true, () => "probe-required").begin(), undefined);
const denied = session.begin()!;
assert(session.busy);
assert.equal(session.begin(), undefined);
session.permission(denied, false);
assert.equal(session.failure, "permission-denied");
assert(!session.busy);
const token = session.begin()!;
session.permission(denied, true);
assert.equal(session.state, "requesting");
session.permission(token, true);
session.reading(token, { alpha: null, beta: 0, gamma: 0 });
session.calibrated(token);
assert.equal(session.state, "waiting-sensor");
session.reading(token, { alpha: 0, beta: 0, gamma: 0 });
assert.equal(session.state, "calibrating");
session.calibrated(token);
assert.equal(session.state, "active");
session.suspend();
assert(session.busy);
const next = session.resume()!;
session.fail(token, "tracking-lost");
assert.equal(session.state, "requesting");
session.exit();
session.permission(next, true);
assert.equal(session.state, "off");
session.dispose();
assert.equal(session.begin(), undefined);
console.log("PASS XR exclusion, mandatory 3DoF, interruptions and stale requests");
