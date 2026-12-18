import { PerspectiveCamera, Vector2, Vector4, type Scene, type WebGLRenderer } from "three";
import type { VrBoxSettings } from "./vr-box-types";

// Metres. Parallel eye axes with zero disparity at the standard Three.js stereo focus.
const FOCUS_M = 10;

export class VrBoxStereo {
  private readonly eyes = [new PerspectiveCamera(), new PerspectiveCamera()];
  private readonly size = new Vector2();
  private readonly viewport = new Vector4();
  private readonly scissor = new Vector4();

  render(r: WebGLRenderer, scene: Scene, head: PerspectiveCamera, settings: VrBoxSettings) {
    const { x: width, y: height } = r.getDrawingBufferSize(this.size);
    if (width < 2 || height < 1 || r.xr.isPresenting) return;
    const split = Math.floor(width / 2);
    const ratio = r.getPixelRatio();
    const target = r.getRenderTarget();
    const face = r.getActiveCubeFace();
    const mip = r.getActiveMipmapLevel();
    r.getViewport(this.viewport);
    r.getScissor(this.scissor);
    const test = r.getScissorTest();
    try {
      r.setRenderTarget(null);
      r.setScissorTest(true);
      for (let i = 0; i < 2; i++) {
        const x = i ? split : 0;
        const w = i ? width - split : split;
        const offset = (i ? 1 : -1) * settings.optics.ipdMm / 2000;
        const eye = this.eyes[i];
        eye.position.copy(head.position);
        eye.quaternion.copy(head.quaternion);
        eye.translateX(offset);
        eye.layers.mask = head.layers.mask;
        eye.near = head.near;
        eye.far = head.far;
        eye.aspect = w / height;
        eye.fov = settings.verticalFovDeg;
        // filmOffset keeps the asymmetric frustum even if Three rebuilds it for reverse depth.
        eye.filmOffset = -offset * eye.getFilmWidth() / FOCUS_M;
        eye.updateProjectionMatrix();
        eye.updateMatrixWorld();
        r.setViewport(x / ratio, 0, w / ratio, height / ratio);
        r.setScissor(x / ratio, 0, w / ratio, height / ratio);
        r.clear();
        r.render(scene, eye);
      }
    } finally {
      r.setViewport(this.viewport);
      r.setScissor(this.scissor);
      r.setScissorTest(test);
      r.setRenderTarget(target, face, mip);
    }
  }
}
