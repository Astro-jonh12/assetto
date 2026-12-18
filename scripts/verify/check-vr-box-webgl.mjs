// Run from the project root with CHROMIUM_PATH pointing at a local Chromium binary.
import { build } from "esbuild";
import { chromium } from "playwright-core";

function verify(THREE, VrBoxStereo, parseVrBoxSettings) {
  function check(condition, message) {
    if (!condition) throw Error(message);
  }
  const renderer = new THREE.WebGLRenderer();
  renderer.setPixelRatio(1.5);
  renderer.setSize(202, 100);
  renderer.autoClear = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(1, 2, 3);
  camera.rotateY(0.5);
  camera.updateMatrixWorld();
  const point = z => new THREE.Vector3(0, 0, -z).applyMatrix4(camera.matrixWorld);
  const views = [];
  scene.onBeforeRender = (r, s, eye) => {
    views.push(eye);
    r.setClearColor(views.length === 1 ? 0xff0000 : 0x00ff00);
    r.clear();
  };
  const stereo = new VrBoxStereo();
  stereo.render(renderer, scene, camera, parseVrBoxSettings());
  const [left, right] = views;
  check(views.length === 2 && left !== right, "two views");
  check(Math.abs(left.position.distanceTo(right.position) - 0.064) < 1e-8, "IPD");
  for (const eye of views) {
    check(eye.quaternion.equals(camera.quaternion), "parallel axes");
    check(Math.abs(point(10).project(eye).x) < 1e-8, "zero disparity");
  }
  check(point(1).project(left).x > 0 && point(1).project(right).x < 0, "near disparity");
  const gl = renderer.getContext();
  const pixels = new Uint8Array(303 * 4);
  function row() { gl.readPixels(0, 75, 303, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels); }
  row();
  for (let x = 0; x < 303; x++) check(pixels[4*x + Number(x >= 151)] === 255, "split " + x);
  const target = new THREE.WebGLRenderTarget(16, 16);
  renderer.setRenderTarget(target);
  scene.onBeforeRender = () => { throw Error("interrupted"); };
  try { stereo.render(renderer, scene, camera, parseVrBoxSettings()); }
  catch (error) { check(error.message === "interrupted", "unexpected error"); }
  check(renderer.getRenderTarget() === target && !renderer.getScissorTest(), "restore target");
  renderer.setRenderTarget(null);
  check(renderer.getViewport(new THREE.Vector4()).z === 202, "restore viewport");
  renderer.setClearColor(0x0000ff);
  renderer.clear();
  row();
  for (let x = 0; x < 303; x++) check(pixels[4*x+2] === 255, "mono " + x);
  target.dispose();
  renderer.dispose();
}

const bundle = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import * as THREE from "three";
    import { VrBoxStereo } from "./src/lib/vr-box/vr-box-stereo";
    import { parseVrBoxSettings } from "./src/lib/vr-box/vr-box-settings";
    (${verify})(THREE, VrBoxStereo, parseVrBoxSettings);
  ` },
  bundle: true, write: false,
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage();
  await page.evaluate(bundle.outputFiles[0].text);
  console.log("PASS WebGL stereo projection, odd-width fractional DPR, interrupted draw and mono restore");
} finally {
  await browser.close();
}
