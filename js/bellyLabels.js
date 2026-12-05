/**
 * 3D 라벨 스탬프 판 — paint는 htmlLabelPaint 공용 함수만 사용.
 * includeInsert=false(츄츄) / true(드래그)는 호출측 옵션.
 */

import * as THREE from "three";
import {
  paintHtmlLabels,
  stampTextureSize,
} from "./htmlLabelPaint.js?v=scrollSnap1";

/**
 * @param {object} api
 */
export function createBellyLabels(api) {
  let canvas = null;
  let tex = null;
  let mesh = null;
  let mat = null;
  let active = false;
  let labelZ = 3800;
  let includeInsert = false;
  let colorMode = "html";

  function setHtmlHidden(hidden) {
    if (typeof document === "undefined") return;
    document.documentElement.classList.toggle("water-labels-stamped", !!hidden);
  }

  function ensureCanvas(tw, th) {
    if (!canvas) {
      canvas = document.createElement("canvas");
      tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.NoColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.flipY = true;
    }
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }
    return canvas;
  }

  function paint(tw, th) {
    const c = ensureCanvas(tw, th);
    const ctx = c.getContext("2d");
    const ok = paintHtmlLabels(ctx, tw, th, api, {
      colorMode,
      includeInsert,
      labelZ,
    });
    if (ok) tex.needsUpdate = true;
    return ok ? tex : null;
  }

  function ensureMesh() {
    const parent = api.getFrontRoot?.();
    if (!parent) return null;
    const dw = api.designW || 1440;
    const dh = api.designH || 1024;
    if (!mesh) {
      mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
      });
      mesh = new THREE.Mesh(new THREE.PlaneGeometry(dw, dh), mat);
      mesh.name = "bellyHtmlLabels";
      mesh.frustumCulled = false;
      mesh.renderOrder = 40;
    }
    const w = api.boardToWorld(dw * 0.5, dh * 0.5, labelZ);
    mesh.position.set(w.x, w.y, w.z);
    mesh.scale.set(1, 1, 1);
    if (mat && tex) mat.map = tex;
    if (!mesh.parent) parent.add(mesh);
    mesh.visible = true;
    return mesh;
  }

  /**
   * @param {object} [opts]
   * @param {number} [opts.z]
   * @param {boolean} [opts.tri] includeInsert
   * @param {'html'|'water'} [opts.colorMode]
   */
  function show(opts = {}) {
    labelZ = opts.z ?? 3800;
    includeInsert = !!opts.tri;
    colorMode = opts.colorMode || "html";
    const { tw, th } = stampTextureSize(api.designW, api.designH);
    const t = paint(tw, th);
    if (!t) return false;
    ensureMesh();
    setHtmlHidden(true);
    active = true;
    return true;
  }

  function hide(opts = {}) {
    if (!opts.keepClass) setHtmlHidden(false);
    if (mesh) {
      mesh.visible = false;
      if (mesh.parent) mesh.parent.remove(mesh);
    }
    active = false;
  }

  function refresh() {
    if (!active) return;
    const { tw, th } = stampTextureSize(api.designW, api.designH);
    const had = document.documentElement.classList.contains(
      "water-labels-stamped"
    );
    paint(tw, th);
    if (had) setHtmlHidden(true);
    if (mat && tex) {
      mat.map = tex;
      mat.needsUpdate = true;
    }
  }

  function destroy() {
    hide();
    mesh?.geometry?.dispose?.();
    mat?.dispose?.();
    tex?.dispose?.();
    mesh = null;
    mat = null;
    tex = null;
    canvas = null;
  }

  function setRenderOrder(n) {
    if (mesh) mesh.renderOrder = n;
  }

  return {
    show,
    hide,
    refresh,
    setRenderOrder,
    isActive: () => active,
    destroy,
  };
}
