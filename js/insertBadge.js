/**
 * DRAG & INSERT + ▼ — 상시 3D 배지.
 * HTML .insert-label / .insert-triangle 대신 캔버스 텍스처 평면.
 * float는 scene3d objectFloat(dualSin)에 아이템으로 등록해 재사용.
 */

import * as THREE from "three";
import { HTML_LAYOUT, FLOAT, INSERT_BADGE, DRAG_WAIT } from "./layout.js?v=scrollSnap1";
import { sampleDragWaitCycle, getDragWaitCycleDuration } from "./dragWaitHop.js?v=scrollSnap1";

/**
 * @param {object} api
 */
export function createInsertBadge(api) {
  let canvas = null;
  let tex = null;
  let mesh = null;
  let mat = null;
  let restPos = new THREE.Vector3();
  let restRotZ = 0;
  const textRest = new THREE.Vector3();
  let textWorldH = 1;
  let opacity = 1;
  let opacityTarget = 1;
  let built = false;
  let contentW = 200;
  let contentH = 50;
  /** 캔버스 위에서 글자/▼ 나누는 위치(위에서부터 비율) */
  let splitFrac = 0.6;
  let textMesh = null;
  let maskUrl = null;
  let triMesh = null;

  function cfg() {
    return INSERT_BADGE || {};
  }

  function ensureTex() {
    const c = cfg();
    const dpr =
      typeof window !== "undefined" ? Math.max(1, window.devicePixelRatio || 1) : 1;
    const scale = Math.max(2, dpr * 2);
    const fontPx = (HTML_LAYOUT?.insertLabel?.fontSize ?? 25.64) * scale;
    const triW = (HTML_LAYOUT?.insertTriangle?.w ?? 27.2) * scale;
    const triH = (HTML_LAYOUT?.insertTriangle?.h ?? 14.02) * scale;
    const gap = (c.triGapPx ?? 6) * scale;
    const pad = (c.padPx ?? 8) * scale;

    if (!canvas) {
      canvas = document.createElement("canvas");
      tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.flipY = true;
    }

    const ctx = canvas.getContext("2d");
    ctx.font = `400 ${fontPx}px "Headline Gothic ATF", "Arial Narrow", Impact, sans-serif`;
    const text = HTML_LAYOUT?.insertLabel?.text || "DRAG & INSERT";
    const metrics = ctx.measureText(text);
    const textW = Math.ceil(metrics.width);
    const ascent =
      metrics.actualBoundingBoxAscent > 0
        ? metrics.actualBoundingBoxAscent
        : fontPx * 0.8;
    const descent =
      metrics.actualBoundingBoxDescent > 0
        ? metrics.actualBoundingBoxDescent
        : fontPx * 0.2;
    const textH = Math.ceil(ascent + descent);

    const tw = Math.ceil(Math.max(textW, triW) + pad * 2);
    const th = Math.ceil(textH + gap + triH + pad * 2);
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }
    ctx.clearRect(0, 0, tw, th);
    ctx.font = `400 ${fontPx}px "Headline Gothic ATF", "Arial Narrow", Impact, sans-serif`;
    ctx.fillStyle = c.color || "#111";
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    const cx = tw * 0.5;
    const textBaselineY = pad + ascent;
    ctx.fillText(text, cx, textBaselineY);

    // ▼ 이미지
    const triSrc =
      HTML_LAYOUT?.insertTriangle?.src || "assets/insert.png";
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const tx = (tw - triW) * 0.5;
        const ty = pad + textH + gap;
        ctx.drawImage(img, tx, ty, triW, triH);
        splitFrac = (pad + textH + gap * 0.5) / th;
        tex.needsUpdate = true;
        contentW = tw / scale;
        contentH = th / scale;
        resolve(tex);
      };
      img.onerror = () => {
        // fallback triangle
        ctx.fillStyle = c.color || "#111";
        const tx = tw * 0.5;
        const ty = pad + textH + gap;
        ctx.beginPath();
        ctx.moveTo(tx, ty + triH);
        ctx.lineTo(tx - triW * 0.5, ty);
        ctx.lineTo(tx + triW * 0.5, ty);
        ctx.closePath();
        ctx.fill();
        splitFrac = (pad + textH + gap * 0.5) / th;
        tex.needsUpdate = true;
        contentW = tw / scale;
        contentH = th / scale;
        resolve(tex);
      };
      img.src = triSrc;
    });
  }

  function buildMesh() {
    if (mesh) return mesh;
    const parent = api.getFrontRoot?.();
    if (!parent) return null;
    mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
      opacity: 1,
    });
    // 물 틴트·블러
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uBadgeTint = { value: new THREE.Color(1, 1, 1) };
      shader.uniforms.uBadgeTintAmt = { value: 0 };
      shader.uniforms.uBadgeBlur = { value: 0 }; // UV 오프셋
      mat.userData.shader = shader;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform vec3 uBadgeTint;
uniform float uBadgeTintAmt;
uniform float uBadgeBlur;
`
        )
        .replace(
          "#include <map_fragment>",
          `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = vec4(0.0);
  float blur = uBadgeBlur;
  if (blur < 0.0005) {
    sampledDiffuseColor = texture2D( map, vMapUv );
  } else {
    vec2 px = vec2(blur);
    for (int iy = -1; iy <= 1; iy++) {
      for (int ix = -1; ix <= 1; ix++) {
        sampledDiffuseColor += texture2D( map, vMapUv + vec2(float(ix), float(iy)) * px );
      }
    }
    sampledDiffuseColor /= 9.0;
  }
  sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, uBadgeTint, clamp(uBadgeTintAmt, 0.0, 1.0));
  diffuseColor *= sampledDiffuseColor;
#endif
`
        );
    };
    mat.customProgramCacheKey = () => "insertBadgeBlur1";

    // 글자와 ▼를 따로: 같은 텍스처·재질, UV만 위/아래로 잘라 두 장
    mesh = new THREE.Group();
    mesh.name = "insertBadge";
    textMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    textMesh.name = "insertBadgeText";
    triMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    triMesh.name = "insertBadgeTri";
    for (const m of [textMesh, triMesh]) {
      m.frustumCulled = false;
      m.renderOrder = 35;
      mesh.add(m);
    }
    parent.add(mesh);
    return mesh;
  }

  function placeRest() {
    if (!mesh || !api.boardToWorld) return;
    const c = cfg();
    const centerX = c.centerX ?? HTML_LAYOUT?.insertLabel?.centerX ?? 724.574;
    const boardY = c.boardY ?? 240;
    const z = c.z ?? 1700;
    const w = api.boardToWorld(centerX, boardY, z);
    restPos.set(w.x, w.y, w.z);
    mesh.position.copy(restPos);
    // 보드 px → 월드: 가로 1보드px 길이
    const a = api.boardToWorld(0, 0, z);
    const b = api.boardToWorld(contentW, contentH, z);
    const worldW = Math.abs(b.x - a.x) || contentW;
    const worldH = Math.abs(b.y - a.y) || contentH;
    mesh.scale.set(1, 1, 1);
    mesh.rotation.set(0, 0, 0);
    // 위(글자)·아래(▼) 판 — 월드 크기로 지오메트리 생성(부모 비균일 스케일로 회전 찌그러짐 방지)
    const f = Math.min(0.95, Math.max(0.05, splitFrac));
    const mk = (h0, h1) => {
      // h0..h1: 위에서부터 비율
      const g = new THREE.PlaneGeometry(worldW, worldH * (h1 - h0));
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        const v = uv.getY(i); // 0 아래 ~ 1 위
        uv.setY(i, 1 - (h0 + (1 - v) * (h1 - h0)));
      }
      uv.needsUpdate = true;
      return g;
    };
    textMesh.geometry.dispose();
    triMesh.geometry.dispose();
    textMesh.geometry = mk(0, f);
    textWorldH = worldH * f;
    triMesh.geometry = mk(f, 1);
    textRest.set(0, worldH * (0.5 - f / 2), 0);
    triMesh.position.set(0, worldH * (0.5 - (f + 1) / 2), 0);
    textMesh.position.copy(textRest);
    textMesh.rotation.set(0, 0, 0);
    restRotZ = 0;
  }

  async function ensure() {
    if (built && mesh) return mesh;
    await ensureTex();
    buildMesh();
    if (mat && tex) mat.map = tex;
    placeRest();
    built = true;
    return mesh;
  }

  function getFloatItem() {
    if (!mesh) return null;
    // 알람 모션을 쓰면 둥실(float)에서 빠짐 — 둥실+알람 겹치면 멀미
    if ((cfg().motion ?? "alarm") === "alarm") return null;
    const d = FLOAT.defaults || {};
    const o = FLOAT.objects?.insertBadge || {};
    return {
      name: "insertBadge",
      obj: mesh,
      restPos,
      restRotZ,
      z: cfg().z ?? 1700,
      ampY: o.ampY ?? d.ampY ?? 7,
      ampX: o.ampX ?? d.ampX ?? 2.5,
      ampRot: ((o.ampRot ?? d.ampRot ?? 1.5) * Math.PI) / 180,
      period1: o.period1 ?? d.period1 ?? 5,
      period2: o.period2 ?? d.period2 ?? 7.2,
      phase: o.phase ?? 1.7,
      phase2: o.phase2 ?? 3.4,
      phaseX: o.phaseX ?? 0.9,
      phaseX2: o.phaseX2 ?? 2.2,
      phaseRot: o.phaseRot ?? 0.5,
      phaseRot2: o.phaseRot2 ?? 4.1,
      zScale: 1,
    };
  }

  function setOpacityTarget(v) {
    opacityTarget = Math.max(0, Math.min(1, v));
  }

  function step(dt) {
    if (!mesh || !mat) return;
    const fade = cfg().fadeSec ?? 0.2;
    const speed = 1 / Math.max(0.05, fade);
    if (opacity < opacityTarget) opacity = Math.min(opacityTarget, opacity + dt * speed);
    else if (opacity > opacityTarget) opacity = Math.max(opacityTarget, opacity - dt * speed);
    mat.opacity = opacity;
    mesh.visible = opacity > 0.001;
    stepAlarm(dt);
  }

  /**
   * 알람처럼: 좌우로 흔들리며 톡 튀었다 제자리 → 쉬었다 반복.
   * burstSec 동안 흔들기+점프, gapSec 동안 정지.
   */
  /** 동공 통통 곡선에서 '위에 머무는' 구간(lift ≥ 90% 최대)을 hangKeep 비율만 남기고 압축 */
  let hopWarp = null;
  function ensureHopWarp() {
    const keep = Math.max(0.05, Math.min(1, cfg().alarm?.hangKeep ?? 0.3));
    if (hopWarp && hopWarp.keep === keep) return hopWarp;
    const dur = Math.max(0.2, getDragWaitCycleDuration(DRAG_WAIT));
    const N = 240;
    let maxL = 0;
    const L = [];
    for (let i = 0; i <= N; i++) {
      const l = sampleDragWaitCycle((i / N) * dur, 1, DRAG_WAIT).lift || 0;
      L.push(l);
      if (l > maxL) maxL = l;
    }
    let a = -1, b = -1;
    for (let i = 0; i <= N; i++) {
      if (L[i] >= maxL * 0.9) {
        if (a < 0) a = i;
        b = i;
      }
    }
    const t0 = a < 0 ? 0 : (a / N) * dur;
    const t1 = b < 0 ? 0 : (b / N) * dur;
    const hold = Math.max(0, t1 - t0);
    hopWarp = { keep, dur, t0, t1, hold, effDur: dur - hold * (1 - keep) };
    return hopWarp;
  }
  function warpHopT(t, _effDur) {
    const w = ensureHopWarp();
    if (w.hold <= 0) return t;
    if (t <= w.t0) return t;
    const short = w.hold * w.keep;
    if (t <= w.t0 + short) return w.t0 + (t - w.t0) / w.keep;
    return t + w.hold * (1 - w.keep);
  }
  let alarmT = 0;
  let motionPaused = false;
  function setMotionPaused(v) {
    motionPaused = !!v;
  }
  function stepAlarm(dt) {
    if (!mesh) return;
    const c = cfg();
    if ((c.motion ?? "alarm") !== "alarm") return;
    const a = c.alarm || {};
    const burst = Math.max(0.2, a.burstSec ?? 0.7);
    const gap = Math.max(0, a.gapSec ?? 2.6);
    if (motionPaused) {
      // 물 속: 제자리 정지(진행 중 흔들림은 부드럽게 0으로)
      alarmT = 0; // 물 빠지면 통통부터 다시
      const k = Math.min(1, dt * 10);
      textMesh.position.lerp(textRest, k);
      textMesh.rotation.z += (0 - textMesh.rotation.z) * k;
      textMesh.scale.lerp(new THREE.Vector3(1, 1, 1), k);
      mesh.position.copy(restPos);
      return;
    }
    // 동공 '통통'과 같은 곡선(움츠림→튐→착지 찌부→탄성) — 아래 가장자리 기준
    // 동공 곡선을 그대로 쓰되, 공중에 머무는 구간만 줄인 시간으로 재생(동공 설정은 안 건드림)
    const hopDur = Math.max(0.2, ensureHopWarp().effDur);
    const cyc = hopDur * (a.hops ?? 1) + gap;
    alarmT = (alarmT + dt) % cyc;
    // 보드 px → 월드
    const a0 = api.boardToWorld(0, 0, restPos.z);
    const a1 = api.boardToWorld(0, 100, restPos.z);
    const pxW = Math.abs(a1.y - a0.y) / 100;
    let sx = 1, sy = 1, lift = 0;
    if (alarmT < hopDur * (a.hops ?? 1)) {
      const h = sampleDragWaitCycle(warpHopT(alarmT % hopDur, hopDur), 1, DRAG_WAIT);
      // 튐마다 높이 배율(탄성 감쇠): 첫 튐 그대로, 다음 튐은 낮게
      const hopIdx = Math.floor(alarmT / hopDur);
      const hs = Array.isArray(a.hopScales) ? (a.hopScales[hopIdx] ?? a.hopScales[a.hopScales.length - 1] ?? 1) : 1;
      // 글자는 동공보다 작으니 찌부·높이를 비율로 줄임(낮은 튐은 찌부도 덜)
      const k = (a.squashMul ?? 0.8) * (0.5 + 0.5 * hs);
      sx = 1 + (h.sx - 1) * k;
      sy = 1 + (h.sy - 1) * k;
      lift = (h.lift || 0) * (a.liftMul ?? 0.55) * hs;
    }
    mesh.position.copy(restPos);
    mesh.rotation.set(0, 0, 0);
    textMesh.scale.set(sx, sy, 1);
    textMesh.rotation.set(0, 0, 0);
    // 아래쪽(▼ 쪽) 가장자리를 바닥으로 — 찌부돼도 바닥선 유지
    textMesh.position.set(
      textRest.x,
      textRest.y + lift * pxW + (textWorldH * 0.5) * (sy - 1),
      textRest.z
    );
  }

  /** 물 틴트·블러 — EYE DARE YOU HTML과 동일 값 */
  function setWaterLook({ tintRgb, tintAmt, blurPx } = {}) {
    const sh = mat?.userData?.shader;
    if (!sh) return;
    if (tintRgb && sh.uniforms.uBadgeTint) {
      sh.uniforms.uBadgeTint.value.set(
        tintRgb[0] / 255,
        tintRgb[1] / 255,
        tintRgb[2] / 255
      );
    }
    if (sh.uniforms.uBadgeTintAmt) {
      sh.uniforms.uBadgeTintAmt.value = tintAmt ?? 0;
    }
    if (sh.uniforms.uBadgeBlur) {
      // CSS blur px → UV 오프셋 (텍스처 ~512 기준 대략)
      sh.uniforms.uBadgeBlur.value = Math.max(0, (blurPx || 0) / 400);
    }
  }

  function clearWaterLook() {
    setWaterLook({ tintAmt: 0, blurPx: 0 });
  }

  function destroy() {
    if (mesh?.parent) mesh.parent.remove(mesh);
    mesh?.geometry?.dispose?.();
    mat?.dispose?.();
    tex?.dispose?.();
    mesh = null;
    mat = null;
    tex = null;
    canvas = null;
    built = false;
  }

  return {
    ensure,
    getFloatItem,
    getMesh: () => mesh,
    getTextMesh: () => textMesh,
    getSplitFrac: () => splitFrac,
    /** 글자+▼ 캔버스(알파) — HTML 부제 마스크용 */
    getMaskUrl: () => {
      if (!canvas) return null;
      if (!maskUrl) {
        try {
          maskUrl = canvas.toDataURL("image/png");
        } catch (_) {
          maskUrl = null;
        }
      }
      return maskUrl;
    },
    getRestPos: () => restPos,
    getOpacity: () => opacity,
    getOpacityTarget: () => opacityTarget,
    setOpacityTarget,
    step,
    setWaterLook,
    clearWaterLook,
    setMotionPaused,
    placeRest,
    destroy,
  };
}
