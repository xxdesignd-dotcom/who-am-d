/**
 * 책 팝 거품 — 절차적 셰이더 쿼드.
 * 물 합성 끝난 최종 RT를 렌즈 샘플(마지막 패스).
 * 거품별 형태·테두리·반사점·렌즈는 생성 시 확정(프레임마다 변경 금지).
 * bubble.png / tBubbles 스크린 경로는 OFF(보존은 waterFx).
 */

import * as THREE from "three";
import { circleHitsConvex } from "./hitGeom2d.js?v=chuchuBelly7";

const CAPACITY = 100;
const DROPLET_CAP = 60;
const RIPPLE_CAP = 24;
/** 거품 가장자리(r=1) 밖 — 밝은배경 1~2px용. 후광 없음 */
const GEO_PAD = 1.06;
const POP_SWELL_T = 0.04;
const POP_LENS_FADE_T = 0.05;

function lerp(a, b, t) {
  return a + (b - a) * t;
}
function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
function rand(a, b) {
  return lerp(a, b, Math.random());
}
function parseHexColor(hex, fallback = [0.22, 0.42, 0.72]) {
  if (typeof hex !== "string") return fallback;
  const m = hex.trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/**
 * Attribute budget (MAX_VERTEX_ATTRIBS=16, target ≤12):
 * position(1) + uv(1) + instanceMatrix(4) + aParam·aHL·aHLShape·aRimExtra·aTear(5) = 11
 * PlaneGeometry normal은 삭제.
 * aParam:    op, lensMag, radiusPx, flash
 * aHL:       hl0.xy, hl1.xy
 * aHLShape:  hl0Size, hl0Aspect, hl0Angle, hl1Size
 * aRimExtra: rimStrength, rimBand0, rimBottom, hl1Intensity
 * aTear:     tearAngle, tearProgress, lensFade, rimBoost
 */
const BUBBLE_VERT = /* glsl */ `
attribute vec4 aParam;
attribute vec4 aHL;
attribute vec4 aHLShape;
attribute vec4 aRimExtra;
attribute vec4 aTear;

varying vec2 vLocal;
varying vec2 vCenterUv;
varying vec2 vRadiusUv;
varying float vOp;
varying float vLensMag;
varying vec3 vRim;
varying vec2 vHL0;
varying vec3 vHL0Shape;
varying vec2 vHL1;
varying vec2 vHL1Shape;
varying float vRadiusPx;
varying float vFlash;
varying vec4 vTear;

void main() {
  vLocal = position.xy;
  vOp = aParam.x;
  vLensMag = aParam.y;
  vRadiusPx = max(4.0, aParam.z);
  vFlash = aParam.w;
  vHL0 = aHL.xy;
  vHL1 = aHL.zw;
  vHL0Shape = aHLShape.xyz;
  vHL1Shape = vec2(aHLShape.w, aRimExtra.w);
  vRim = aRimExtra.xyz;
  vTear = aTear;

  // 인스턴스 중심·반지름(화면 UV, XY 분리) — 미분 추정 금지
  vec4 centerClip = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vCenterUv = centerClip.xy / max(1e-5, centerClip.w) * 0.5 + 0.5;
  vec4 edgeXClip = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 1.0);
  vec4 edgeYClip = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(0.0, 1.0, 0.0, 1.0);
  vec2 edgeXUv = edgeXClip.xy / max(1e-5, edgeXClip.w) * 0.5 + 0.5;
  vec2 edgeYUv = edgeYClip.xy / max(1e-5, edgeYClip.w) * 0.5 + 0.5;
  vRadiusUv = vec2(distance(edgeXUv, vCenterUv), distance(edgeYUv, vCenterUv));

  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const BUBBLE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vLocal;
varying vec2 vCenterUv;
varying vec2 vRadiusUv;
varying float vOp;
varying float vLensMag;
varying vec3 vRim;
varying vec2 vHL0;
varying vec3 vHL0Shape;
varying vec2 vHL1;
varying vec2 vHL1Shape;
varying float vRadiusPx;
varying float vFlash;
varying vec4 vTear;

uniform sampler2D tFinal;
uniform float uInnerBright;
uniform float uOuterGlow;
uniform vec3 uBrightBgEdge;
uniform float uBrightBgEdgeStrength;
uniform vec2 uResolution;

float ellipseGlow(vec2 local, vec2 center, float rad, float aspect, float angle) {
  vec2 d = local - center;
  float c = cos(angle);
  float s = sin(angle);
  vec2 p = vec2(c * d.x + s * d.y, -s * d.x + c * d.y);
  p.y /= max(0.35, aspect);
  float R = max(0.012, rad);
  return exp(-pow(length(p) / R, 2.0));
}

float angDist(float a, float b) {
  float d = mod(a - b + 3.14159265, 6.2831853) - 3.14159265;
  return abs(d);
}

void main() {
  float r = length(vLocal);
  float aa = max(1e-4, fwidth(r) * 1.15);
  if (r > ${GEO_PAD.toFixed(2)} + aa) discard;

  float tearAng = vTear.x;
  float tearP = clamp(vTear.y, 0.0, 1.0);
  float lensFade = clamp(vTear.z, 0.0, 1.0);
  float rimBoost = vTear.w;

  // 찢어짐: 한 지점에서 양쪽으로 각도 마스크 지움
  float ang = atan(vLocal.y, vLocal.x);
  float dAng = angDist(ang, tearAng);
  float wipe = tearP * 3.14159265;
  float keep = 1.0 - smoothstep(wipe - 0.1, wipe + 0.04, dAng);
  // 찢어진 가장자리 조각 — 바깥으로 살짝
  float edgePiece = smoothstep(wipe - 0.14, wipe - 0.02, dAng)
    * (1.0 - smoothstep(wipe - 0.02, wipe + 0.08, dAng));
  vec2 outward = r > 1e-4 ? vLocal / r : vec2(0.0);
  vec2 localAdj = vLocal + outward * edgePiece * tearP * 0.14;

  float r2 = length(localAdj);
  float inside = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r2);
  inside *= mix(1.0, keep, step(0.001, tearP));

  float lensMag = clamp(vLensMag, 1.02, 1.2);
  float zoomK = mix(1.0 / lensMag, 1.0, pow(clamp(r2, 0.0, 1.0), 0.55));
  vec2 sampleLocal = localAdj * zoomK;
  vec2 sampleUv = clamp(
    vCenterUv + vec2(sampleLocal.x * vRadiusUv.x, sampleLocal.y * vRadiusUv.y),
    vec2(0.001),
    vec2(0.999)
  );
  vec2 px = 2.5 / max(uResolution, vec2(1.0));
  vec3 lens =
    texture2D(tFinal, sampleUv).rgb * 0.36 +
    texture2D(tFinal, clamp(sampleUv + vec2(px.x, 0.0), 0.001, 0.999)).rgb * 0.16 +
    texture2D(tFinal, clamp(sampleUv - vec2(px.x, 0.0), 0.001, 0.999)).rgb * 0.16 +
    texture2D(tFinal, clamp(sampleUv + vec2(0.0, px.y), 0.001, 0.999)).rgb * 0.16 +
    texture2D(tFinal, clamp(sampleUv - vec2(0.0, px.y), 0.001, 0.999)).rgb * 0.16;
  lens *= 1.0 + uInnerBright;
  lens *= lensFade;

  float band0 = clamp(vRim.y, 0.7, 0.98);
  float rimT = smoothstep(band0, 1.0, r2);
  float glow = clamp(uOuterGlow, 0.0, 0.3);
  float outerW = aa * mix(0.12, 1.0, glow / 0.3);
  float rimFall = 1.0 - smoothstep(1.0 - aa, 1.0 + outerW, r2);
  float topGate = smoothstep(-0.55, 0.55, localAdj.y);
  float bottomRatio = clamp(vRim.z, 0.05, 1.0);
  float rimVert = mix(bottomRatio, 1.0, topGate);
  float rim = rimT * rimFall * rimVert * max(0.0, vRim.x) * (1.0 + rimBoost);
  rim *= mix(1.0, keep + edgePiece * 0.85, step(0.001, tearP));
  lens += vec3(rim);

  float hl0 = ellipseGlow(
    localAdj, vHL0,
    max(0.02, vHL0Shape.x * 0.5),
    vHL0Shape.y,
    vHL0Shape.z
  ) * inside * lensFade;
  float hl1 = 0.0;
  if (vHL1Shape.y > 0.01) {
    hl1 = ellipseGlow(
      localAdj, vHL1,
      max(0.01, vHL1Shape.x * 0.5),
      0.85,
      0.4
    ) * inside * vHL1Shape.y * lensFade;
  }
  lens += vec3(hl0 * 0.92 + hl1);

  // 찢어진 지점 흰 반짝
  vec2 tearPt = vec2(cos(tearAng), sin(tearAng)) * 0.9;
  float nearTear = exp(-pow(length(localAdj - tearPt) / 0.14, 2.0));
  lens += vec3(vFlash * 0.95 * nearTear);

  float edgeLocal = 1.6 / max(vRadiusPx, 1.0);
  float outer = smoothstep(1.0 - aa, 1.0 + edgeLocal, r2)
    * (1.0 - smoothstep(1.0 + edgeLocal, 1.0 + edgeLocal * 2.0 + aa, r2));
  outer *= keep;
  vec2 fragUv = clamp(
    vCenterUv + vec2(localAdj.x * vRadiusUv.x, localAdj.y * vRadiusUv.y),
    vec2(0.001),
    vec2(0.999)
  );
  vec3 bg = texture2D(tFinal, fragUv).rgb;
  float luma = dot(bg, vec3(0.299, 0.587, 0.114));
  float shadow = outer * smoothstep(0.55, 0.92, luma) * uBrightBgEdgeStrength;
  vec3 edgeCol = bg * (1.0 - shadow * 0.4) + uBrightBgEdge * shadow * 0.5;

  float cover = max(inside, edgePiece * (1.0 - tearP * 0.5));
  vec3 col = mix(edgeCol, lens, clamp(inside, 0.0, 1.0));
  // 찢어진 링 조각은 흰 테두리 위주
  col = mix(col, col + vec3(0.35 * edgePiece), edgePiece * tearP);
  float alpha = max(cover, shadow * 0.85) * vOp;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;

/** ripple: position+uv+instanceMatrix(4)+aRipple(1) = 7 slots */
const RIPPLE_VERT = /* glsl */ `
attribute vec4 aRipple; // op, prog, unused, unused
varying vec2 vLocal;
varying vec2 vCenterUv;
varying vec2 vRadiusUv;
varying float vOp;
varying float vProg;
void main() {
  vLocal = position.xy;
  vOp = aRipple.x;
  vProg = aRipple.y;
  vec4 centerClip = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vCenterUv = centerClip.xy / max(1e-5, centerClip.w) * 0.5 + 0.5;
  vec4 edgeClip = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 1.0);
  vec2 edgeUv = edgeClip.xy / max(1e-5, edgeClip.w) * 0.5 + 0.5;
  vRadiusUv = vec2(distance(edgeUv, vCenterUv));
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const RIPPLE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vLocal;
varying vec2 vCenterUv;
varying vec2 vRadiusUv;
varying float vOp;
varying float vProg;
uniform sampler2D tFinal;
uniform vec2 uResolution;
void main() {
  float r = length(vLocal);
  float aa = max(1e-4, fwidth(r) * 1.2);
  // 얇은 링: 진행에 따라 반지름 1→밖으로, 로컬은 쿼드가 커지므로 r≈0.55~0.72 띠
  float ring = smoothstep(0.52, 0.58, r) * (1.0 - smoothstep(0.68, 0.78, r));
  if (ring < 0.01) discard;
  vec2 dir = r > 1e-4 ? vLocal / r : vec2(0.0);
  float distort = (0.012 * (1.0 - vProg)) * ring;
  vec2 uv = clamp(
    vCenterUv + dir * vRadiusUv.x * distort,
    vec2(0.001),
    vec2(0.999)
  );
  vec3 col = texture2D(tFinal, uv).rgb;
  // 색 덮기 없이 살짝 밝기만
  col *= 1.0 + 0.04 * ring * (1.0 - vProg);
  float alpha = ring * vOp * (1.0 - vProg * 0.85);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;


/**
 * @param {object} api
 */
export function createWaterBubbles(api) {
  let root = null;
  let mesh = null;
  let geo = null;
  let mat = null;
  let dropletMesh = null;
  let dropletGeo = null;
  let rippleMesh = null;
  let rippleGeo = null;
  let rippleMat = null;
  /** @type {object[]} */
  let items = [];
  /** @type {object[]} */
  let droplets = [];
  /** @type {object[]} */
  let ripples = [];
  let clusters = [];
  let surfacePopT = 0;
  let nextSurfacePop = 4.5;
  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _qSpin = new THREE.Quaternion();
  const _z = new THREE.Vector3(0, 0, 1);
  const _box = new THREE.Box3();
  const _inv = new THREE.Matrix4();
  const _local = new THREE.Vector3();

  const attrParam = new Float32Array(CAPACITY * 4);
  const attrHL = new Float32Array(CAPACITY * 4);
  const attrHLShape = new Float32Array(CAPACITY * 4);
  const attrRimExtra = new Float32Array(CAPACITY * 4);
  const attrTear = new Float32Array(CAPACITY * 4);
  const dropParam = new Float32Array(DROPLET_CAP * 4);
  const dropHL = new Float32Array(DROPLET_CAP * 4);
  const dropHLShape = new Float32Array(DROPLET_CAP * 4);
  const dropRimExtra = new Float32Array(DROPLET_CAP * 4);
  const dropTear = new Float32Array(DROPLET_CAP * 4);
  const ripAttr = new Float32Array(RIPPLE_CAP * 4);
  /** 연쇄 방지 — 한 번에 히트팝 하나 */
  let hitPopLockT = 0;

  function cfg() {
    return api.getCfg?.()?.bookPop || {};
  }

  /** 보이는 링 반경(보드). r=설정 지름, instance scale=r/2 → 링=meshR */
  function meshR(r) {
    return Math.max(1, r * 0.5);
  }

  /** 충돌용 반경 = 보이는 링 × bubbleHitScale(기본 0.9) */
  function hitR(r) {
    const scale = cfg().bubbleHitScale ?? 0.9;
    return meshR(r) * scale;
  }

  function syncMatUniforms() {
    const pc = cfg();
    const edge = Array.isArray(pc.brightBgEdge)
      ? pc.brightBgEdge
      : parseHexColor(pc.brightBgEdge || "#386bb8", [0.22, 0.42, 0.72]);
    const canvas = api.getCanvas?.();
    const rw = canvas?.width || 1;
    const rh = canvas?.height || 1;
    const apply = (m) => {
      if (!m?.uniforms) return;
      if (m.uniforms.uInnerBright)
        m.uniforms.uInnerBright.value = pc.innerBright ?? 0.06;
      if (m.uniforms.uOuterGlow)
        m.uniforms.uOuterGlow.value = Math.min(0.3, pc.outerGlow ?? 0.25);
      if (m.uniforms.uBrightBgEdge)
        m.uniforms.uBrightBgEdge.value.set(edge[0], edge[1], edge[2]);
      if (m.uniforms.uBrightBgEdgeStrength)
        m.uniforms.uBrightBgEdgeStrength.value =
          pc.brightBgEdgeStrength ?? 0.4;
      if (m.uniforms.uResolution) m.uniforms.uResolution.value.set(rw, rh);
    };
    apply(mat);
    apply(dropletMesh?.material);
    if (rippleMat?.uniforms?.uResolution)
      rippleMat.uniforms.uResolution.value.set(rw, rh);
    api.setBubbleEdgeColor?.(edge);
  }

  function setFinalTexture(tex) {
    if (mat) mat.uniforms.tFinal.value = tex;
    if (dropletMesh?.material) dropletMesh.material.uniforms.tFinal.value = tex;
    if (rippleMat) rippleMat.uniforms.tFinal.value = tex;
  }

  function makeBubbleMaterial(empty) {
    return new THREE.ShaderMaterial({
      vertexShader: BUBBLE_VERT,
      fragmentShader: BUBBLE_FRAG,
      uniforms: {
        tFinal: { value: empty },
        uInnerBright: { value: 0.06 },
        uOuterGlow: { value: 0.25 },
        uBrightBgEdge: { value: new THREE.Color(0.22, 0.42, 0.72) },
        uBrightBgEdgeStrength: { value: 0.4 },
        uResolution: { value: new THREE.Vector2(1, 1) },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.NormalBlending,
      toneMapped: false,
    });
  }

  function ensureMesh(parent) {
    if (mesh) {
      if (parent && mesh.parent !== parent) {
        parent.add(mesh);
        if (dropletMesh) parent.add(dropletMesh);
        if (rippleMesh) parent.add(rippleMesh);
      }
      root = parent || root;
      return mesh;
    }
    geo = new THREE.PlaneGeometry(2 * GEO_PAD, 2 * GEO_PAD);
    geo.deleteAttribute("normal");
    geo.setAttribute("aParam", new THREE.InstancedBufferAttribute(attrParam, 4));
    geo.setAttribute("aHL", new THREE.InstancedBufferAttribute(attrHL, 4));
    geo.setAttribute(
      "aHLShape",
      new THREE.InstancedBufferAttribute(attrHLShape, 4)
    );
    geo.setAttribute(
      "aRimExtra",
      new THREE.InstancedBufferAttribute(attrRimExtra, 4)
    );
    geo.setAttribute("aTear", new THREE.InstancedBufferAttribute(attrTear, 4));

    const empty = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    empty.needsUpdate = true;
    empty.colorSpace = THREE.NoColorSpace;

    mat = makeBubbleMaterial(empty);
    syncMatUniforms();

    mesh = new THREE.InstancedMesh(geo, mat, CAPACITY);
    mesh.name = "waterBubblesIM";
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.renderOrder = 90;
    for (let i = 0; i < CAPACITY; i++) {
      _m.makeScale(0, 0, 0);
      mesh.setMatrixAt(i, _m);
      attrParam[i * 4] = 0;
      attrTear[i * 4] = 0;
      attrTear[i * 4 + 1] = 0;
      attrTear[i * 4 + 2] = 1;
      attrTear[i * 4 + 3] = 0;
    }
    mesh.instanceMatrix.needsUpdate = true;

    // 미세 방울 — 같은 셰이더, 상한 60
    dropletGeo = new THREE.PlaneGeometry(2 * GEO_PAD, 2 * GEO_PAD);
    dropletGeo.deleteAttribute("normal");
    dropletGeo.setAttribute(
      "aParam",
      new THREE.InstancedBufferAttribute(dropParam, 4)
    );
    dropletGeo.setAttribute(
      "aHL",
      new THREE.InstancedBufferAttribute(dropHL, 4)
    );
    dropletGeo.setAttribute(
      "aHLShape",
      new THREE.InstancedBufferAttribute(dropHLShape, 4)
    );
    dropletGeo.setAttribute(
      "aRimExtra",
      new THREE.InstancedBufferAttribute(dropRimExtra, 4)
    );
    dropletGeo.setAttribute(
      "aTear",
      new THREE.InstancedBufferAttribute(dropTear, 4)
    );
    const dropMat = makeBubbleMaterial(empty);
    dropletMesh = new THREE.InstancedMesh(dropletGeo, dropMat, DROPLET_CAP);
    dropletMesh.name = "waterBubbleDroplets";
    dropletMesh.frustumCulled = false;
    dropletMesh.count = 0;
    dropletMesh.renderOrder = 91;
    for (let i = 0; i < DROPLET_CAP; i++) {
      _m.makeScale(0, 0, 0);
      dropletMesh.setMatrixAt(i, _m);
      dropTear[i * 4 + 2] = 1;
    }

    rippleGeo = new THREE.PlaneGeometry(2.2, 2.2);
    rippleGeo.deleteAttribute("normal");
    rippleGeo.setAttribute(
      "aRipple",
      new THREE.InstancedBufferAttribute(ripAttr, 4)
    );
    rippleMat = new THREE.ShaderMaterial({
      vertexShader: RIPPLE_VERT,
      fragmentShader: RIPPLE_FRAG,
      uniforms: {
        tFinal: { value: empty },
        uResolution: { value: new THREE.Vector2(1, 1) },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.NormalBlending,
      toneMapped: false,
    });
    rippleMesh = new THREE.InstancedMesh(rippleGeo, rippleMat, RIPPLE_CAP);
    rippleMesh.name = "waterBubbleRipples";
    rippleMesh.frustumCulled = false;
    rippleMesh.count = 0;
    rippleMesh.renderOrder = 89;
    for (let i = 0; i < RIPPLE_CAP; i++) {
      _m.makeScale(0, 0, 0);
      rippleMesh.setMatrixAt(i, _m);
    }

    if (parent) {
      parent.add(mesh);
      parent.add(dropletMesh);
      parent.add(rippleMesh);
    }
    root = parent;
    return mesh;
  }

  function attach(parent) {
    ensureMesh(parent);
    if (mesh) mesh.renderOrder = 90;
    if (dropletMesh) dropletMesh.renderOrder = 91;
    if (rippleMesh) rippleMesh.renderOrder = 89;
  }

  function getMesh() {
    return mesh;
  }

  function localBox(rootObj) {
    _box.makeEmpty();
    _inv.copy(rootObj.matrixWorld).invert();
    rootObj.traverse((n) => {
      if (!n.isMesh || !n.geometry) return;
      if (!n.geometry.boundingBox) n.geometry.computeBoundingBox();
      if (!n.geometry.boundingBox) return;
      const b = n.geometry.boundingBox.clone();
      b.applyMatrix4(n.matrixWorld);
      b.applyMatrix4(_inv);
      _box.union(b);
    });
    if (_box.isEmpty()) {
      _box.setFromCenterAndSize(
        new THREE.Vector3(),
        new THREE.Vector3(40, 30, 20)
      );
    }
    return _box;
  }

  function boardOfWorld(x, y) {
    if (api.worldToBoard) {
      const b = api.worldToBoard(x, y);
      return { x: b.x, y: b.y };
    }
    return { x, y: -y };
  }

  function softSeparate(list, iters = 4) {
    for (let k = 0; k < iters; k++) {
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i];
          const b = list[j];
          let dx = b.lx - a.lx;
          let dy = b.ly - a.ly;
          let dz = b.lz - a.lz;
          let d = Math.hypot(dx, dy, dz) || 1e-4;
          // 비슷한 크기가 붙지 않게 최소 간격 보강
          const sizeSim =
            1 - Math.min(1, Math.abs(a.r - b.r) / Math.max(a.r, b.r, 1));
          // 출발 간격 벌림 — 처음부터 크게 겹치지 않게
          const minD = (a.r + b.r) * (1.05 + 0.2 * sizeSim);
          if (d >= minD) continue;
          const push = (minD - d) * 0.55;
          dx /= d;
          dy /= d;
          dz /= d;
          a.lx -= dx * push;
          a.ly -= dy * push;
          a.lz -= dz * push;
          b.lx += dx * push;
          b.ly += dy * push;
          b.lz += dz * push;
        }
      }
    }
  }

  /** 생성 시 확정 — 프레임마다 바꾸지 않음 */
  function makeVisualLocked(pc) {
    const [asp0, asp1] = pc.shapeAspect || [0.92, 1.06];
    const aspect = rand(asp0, asp1);
    const tilt = rand(0, Math.PI * 2);

    const rimBase = pc.rimStrength ?? 0.6;
    const rimJ = pc.rimJitter ?? 0.25;
    const rimStrength = rimBase * (1 + rand(-rimJ, rimJ));
    const [rb0, rb1] = pc.rimBand || [0.88, 1.0];
    const bandW = Math.max(0.04, (rb1 ?? 1) - rb0);
    const band0 = clamp(rb0 + bandW * rand(-0.2, 0.2), 0.75, 0.96);
    const bottomBase = pc.rimBottomRatio ?? 0.35;
    const rimBottom = clamp(bottomBase * rand(0.75, 1.25), 0.12, 0.55);

    const [lm0, lm1] = Array.isArray(pc.lensMag)
      ? pc.lensMag
      : [1.04, 1.12];
    const lensMag = rand(lm0, lm1);

    const [a0, a1] = pc.bubbleAlpha || [0.65, 1.0];
    const baseAlpha = rand(a0, a1);

    // 기본 위 왼쪽(≈130°) ± hlAngleJitter
    const jitterDeg = pc.hlAngleJitter ?? 35;
    const baseAng = Math.PI * 0.72;
    const ang = baseAng + rand(-jitterDeg, jitterDeg) * (Math.PI / 180);
    const hlRad = rand(0.28, 0.44);
    const hl0x = Math.cos(ang) * hlRad;
    const hl0y = Math.sin(ang) * hlRad;
    const [hs0, hs1] = pc.hlSize || [0.1, 0.18];
    const hl0Size = rand(hs0, hs1);
    const hl0Aspect = rand(0.7, 1.0);
    const hl0Angle = rand(0, Math.PI * 2);

    const hl2Chance = pc.hl2Chance ?? 0.6;
    let hl1x = 0;
    let hl1y = 0;
    let hl1Size = 0.04;
    let hl1Intensity = 0;
    if (Math.random() < hl2Chance) {
      // 아래 오른쪽 사분면 근처 무작위
      const a2 = rand(-0.55, 0.15);
      const r2 = rand(0.22, 0.48);
      hl1x = Math.cos(a2) * r2;
      hl1y = Math.sin(a2) * r2;
      // 아래쪽이 되도록 y 음수 보정
      if (hl1y > -0.08) hl1y = -Math.abs(hl1y) - 0.12;
      if (hl1x < 0.05) hl1x = Math.abs(hl1x) + 0.1;
      hl1Size = rand(0.04, 0.09);
      hl1Intensity = rand(0.18, 0.38);
    }

    // 터짐 파라미터는 생성 시 확정
    const [dn0, dn1] = pc.popDroplets || [3, 6];
    return {
      aspectX: aspect,
      aspectY: 1,
      tilt,
      lensMag,
      rimStrength,
      rimBand0: band0,
      rimBottom,
      baseAlpha,
      hl0x,
      hl0y,
      hl0Size,
      hl0Aspect,
      hl0Angle,
      hl1x,
      hl1y,
      hl1Size,
      hl1Intensity,
      rimPhase: rand(0, Math.PI * 2),
      tearAngle: rand(0.15, Math.PI - 0.15),
      popDropletN: Math.round(rand(dn0, dn1)),
    };
  }

  function pickRadius(pc, kind) {
    const [m0, m1] = pc.bubbleSizeMid || [32, 50];
    const [b0, b1] = pc.bubbleSizeBig || [60, 110];
    const [t0, t1] = pc.bubbleSizeTiny || [14, 20];
    if (kind === "big") return { r: rand(b0, b1), big: true };
    if (kind === "tiny") return { r: rand(t0, t1), big: false };
    if (kind === "edge") return { r: rand(18, 28), big: false };
    return { r: rand(m0, m1), big: false };
  }

  /** 같은 크기 군집 완화 — 이미 고른 크기와 너무 가까우면 재추첨 */
  function diversifyRadius(picks, next, tries = 8) {
    for (let t = 0; t < tries; t++) {
      const ok = picks.every(
        (p) => Math.abs(p.r - next.r) / Math.max(p.r, next.r) > 0.12
      );
      if (ok || picks.length < 2) return next;
      const kind = next.big ? "big" : next.r < 24 ? "tiny" : "mid";
      next = { ...pickRadius(cfg(), kind), edge: next.edge };
    }
    return next;
  }

  function spawnGhostFromBook(bookIt) {
    const pc = cfg();
    if (!bookIt?.root || !api.boardToWorld) return;
    const parent = root || bookIt.root.parent?.parent || bookIt.root.parent;
    ensureMesh(parent);
    syncMatUniforms();
    bookIt.root.updateMatrixWorld(true);
    const box = localBox(bookIt.root);
    const [g0, g1] = pc.ghostCount || [10, 15];
    const n = Math.round(rand(g0, g1));
    const bigRatio = clamp(pc.bigRatio ?? 0.18, 0.1, 0.25);
    const bigN = Math.max(1, Math.round(n * bigRatio));
    const tinyN = Math.max(1, Math.round(n * rand(0.1, 0.18)));
    const hold = pc.ghostHold ?? 0.8;
    const disperse = pc.ghostDisperse ?? 1.2;
    const riseMul = pc.riseSpeedMul ?? 1.8;

    const picks = [];
    for (let i = 0; i < bigN; i++) {
      picks.push(
        diversifyRadius(picks, { ...pickRadius(pc, "big"), edge: false })
      );
    }
    for (let i = 0; i < tinyN; i++) {
      picks.push(
        diversifyRadius(picks, {
          ...pickRadius(pc, "tiny"),
          edge: Math.random() < 0.45,
        })
      );
    }
    const edgeTinyN = Math.min(1, Math.random() < 0.35 ? 1 : 0);
    while (picks.length < n - edgeTinyN) {
      picks.push(
        diversifyRadius(picks, {
          ...pickRadius(pc, "mid"),
          edge: Math.random() < 0.35,
        })
      );
    }
    while (picks.length < n) {
      picks.push(
        diversifyRadius(picks, { ...pickRadius(pc, "edge"), edge: true })
      );
    }

    const locals = [];
    for (const p of picks) {
      let lx;
      let ly;
      let lz;
      if (p.edge) {
        const face = Math.floor(Math.random() * 6);
        const u = Math.random();
        const v = Math.random();
        const min = box.min;
        const max = box.max;
        if (face === 0) {
          lx = min.x;
          ly = lerp(min.y, max.y, u);
          lz = lerp(min.z, max.z, v);
        } else if (face === 1) {
          lx = max.x;
          ly = lerp(min.y, max.y, u);
          lz = lerp(min.z, max.z, v);
        } else if (face === 2) {
          ly = min.y;
          lx = lerp(min.x, max.x, u);
          lz = lerp(min.z, max.z, v);
        } else if (face === 3) {
          ly = max.y;
          lx = lerp(min.x, max.x, u);
          lz = lerp(min.z, max.z, v);
        } else if (face === 4) {
          lz = min.z;
          lx = lerp(min.x, max.x, u);
          ly = lerp(min.y, max.y, v);
        } else {
          lz = max.z;
          lx = lerp(min.x, max.x, u);
          ly = lerp(min.y, max.y, v);
        }
        const c = box.getCenter(new THREE.Vector3());
        lx = lerp(lx, c.x, 0.2);
        ly = lerp(ly, c.y, 0.2);
        lz = lerp(lz, c.z, 0.2);
      } else {
        lx = rand(box.min.x, box.max.x);
        ly = rand(box.min.y, box.max.y);
        lz = rand(box.min.z, box.max.z);
      }
      locals.push({ lx, ly, lz, r: p.r, big: p.big });
    }
    softSeparate(locals, 5);

    const groupId = performance.now() + Math.random();
    const baseZ = (bookIt.z ?? 1520) + 40;
    const spawned = [];
    for (const L of locals) {
      if (items.length >= CAPACITY) break;
      _local.set(L.lx, L.ly, L.lz);
      _local.applyMatrix4(bookIt.root.matrixWorld);
      const b = boardOfWorld(_local.x, _local.y);
      const vis = makeVisualLocked(pc);
      const it = {
        mode: "hold",
        boardX: b.x,
        boardY: b.y,
        z: baseZ + (Math.random() - 0.5) * 12,
        homeX: b.x,
        homeY: b.y,
        r: L.r,
        baseR: L.r,
        big: !!L.big,
        sourceBookId: bookIt.cfg?.id ?? bookIt.id ?? null,
        holdT: 0,
        holdDur: hold,
        releaseOrder: b.y + Math.random() * 6,
        phase: Math.random() * Math.PI * 2,
        wobble: rand(0.7, 1.3),
        zigAmp: L.big ? rand(10, 20) : rand(1.5, 4),
        zigHz: L.big ? rand(0.55, 1.0) : rand(0.25, 0.5),
        riseSpeed: (L.big ? rand(90, 140) : rand(280, 420)) * riseMul,
        groupId,
        clusterId: -1,
        popT: 0,
        popDur: 0,
        opacity: vis.baseAlpha,
        age: 0,
        velX: 0,
        velY: 0,
        seatX: b.x,
        seatYOff: 0,
        seatFromX: b.x,
        seatFromYOff: 0,
        seatEaseT: 1,
        seatEaseDur: 0.2,
        flash: 0,
        hitPopping: false,
        waveAmpY: rand(1.0, 2.0),
        waveAmpX: rand(0.35, 0.55),
        waveHz: rand(0.32, 0.55),
        ...vis,
      };
      items.push(it);
      spawned.push(it);
    }
    spawned.sort((a, b) => b.releaseOrder - a.releaseOrder);
    const nSp = Math.max(1, spawned.length - 1);
    spawned.forEach((it, i) => {
      it.releaseIndex = i;
      it.releaseAt = hold + (i / nSp) * disperse;
    });
  }

  function syncInstances() {
    if (!mesh) return;
    syncMatUniforms();
    const n = Math.min(items.length, CAPACITY);
    mesh.count = n;
    const cam = api.getCamera?.();
    for (let i = 0; i < n; i++) {
      const it = items[i];
      const sc = Math.max(0.001, it.r * 0.5);
      if (!api.boardToWorld) continue;
      const w = api.boardToWorld(it.boardX, it.boardY, it.z);
      _p.set(w.x, w.y, w.z);
      _s.set(sc * (it.aspectX ?? 1), sc * (it.aspectY ?? 1), 1);
      if (cam) _q.copy(cam.quaternion);
      else _q.identity();
      _qSpin.setFromAxisAngle(_z, it.tilt || 0);
      _q.multiply(_qSpin);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
      writeBubbleAttrs(attrParam, attrHL, attrHLShape, attrRimExtra, attrTear, i, it);
    }
    for (let i = n; i < CAPACITY; i++) {
      _m.makeScale(0, 0, 0);
      mesh.setMatrixAt(i, _m);
      attrParam[i * 4] = 0;
      attrTear[i * 4 + 2] = 1;
    }
    mesh.instanceMatrix.needsUpdate = true;
    for (const a of ["aParam", "aHL", "aHLShape", "aRimExtra", "aTear"]) {
      geo.attributes[a].needsUpdate = true;
    }
    syncDroplets(cam);
    syncRipples(cam);
  }

  function writeBubbleAttrs(param, hl, hlShape, rimExtra, tear, i, it) {
    const o = i * 4;
    param[o] = it.opacity;
    param[o + 1] = it.lensMag ?? 1.08;
    // radiusPx = 보이는 링 반경(meshR)과 동일(보드 단위)
    param[o + 2] = meshR(it.r);
    param[o + 3] = it.flash || 0;
    hl[o] = it.hl0x ?? 0;
    hl[o + 1] = it.hl0y ?? 0;
    hl[o + 2] = it.hl1x ?? 0;
    hl[o + 3] = it.hl1y ?? 0;
    hlShape[o] = it.hl0Size ?? 0.14;
    hlShape[o + 1] = it.hl0Aspect ?? 0.85;
    hlShape[o + 2] = it.hl0Angle ?? 0;
    hlShape[o + 3] = it.hl1Size ?? 0.05;
    rimExtra[o] = it.rimStrength ?? 0.6;
    rimExtra[o + 1] = it.rimBand0 ?? 0.88;
    rimExtra[o + 2] = it.rimBottom ?? 0.35;
    rimExtra[o + 3] = it.hl1Intensity ?? 0;
    tear[o] = it.tearAngle ?? 0;
    tear[o + 1] = it.tearProgress ?? 0;
    tear[o + 2] = it.lensFade != null ? it.lensFade : 1;
    tear[o + 3] = it.rimBoost ?? 0;
  }

  function syncDroplets(cam) {
    if (!dropletMesh) return;
    const n = Math.min(droplets.length, DROPLET_CAP);
    dropletMesh.count = n;
    for (let i = 0; i < n; i++) {
      const it = droplets[i];
      const sc = Math.max(0.001, it.r * 0.5);
      if (!api.boardToWorld) continue;
      const w = api.boardToWorld(it.boardX, it.boardY, it.z);
      _p.set(w.x, w.y, w.z);
      _s.set(sc * (it.aspectX ?? 1), sc * (it.aspectY ?? 1), 1);
      if (cam) _q.copy(cam.quaternion);
      else _q.identity();
      _qSpin.setFromAxisAngle(_z, it.tilt || 0);
      _q.multiply(_qSpin);
      _m.compose(_p, _q, _s);
      dropletMesh.setMatrixAt(i, _m);
      writeBubbleAttrs(
        dropParam,
        dropHL,
        dropHLShape,
        dropRimExtra,
        dropTear,
        i,
        {
          ...it,
          flash: 0,
          hl1x: 0,
          hl1y: 0,
          hl1Size: 0,
          hl1Intensity: 0,
          tearAngle: 0,
          tearProgress: 0,
          lensFade: 1,
          rimBoost: 0,
        }
      );
    }
    for (let i = n; i < DROPLET_CAP; i++) {
      _m.makeScale(0, 0, 0);
      dropletMesh.setMatrixAt(i, _m);
      dropParam[i * 4] = 0;
    }
    dropletMesh.instanceMatrix.needsUpdate = true;
    for (const a of ["aParam", "aHL", "aHLShape", "aRimExtra", "aTear"]) {
      if (dropletGeo.attributes[a]) dropletGeo.attributes[a].needsUpdate = true;
    }
  }

  function syncRipples(cam) {
    if (!rippleMesh) return;
    const n = Math.min(ripples.length, RIPPLE_CAP);
    rippleMesh.count = n;
    for (let i = 0; i < n; i++) {
      const it = ripples[i];
      const u = clamp(it.age / Math.max(0.05, it.life), 0, 1);
      const sc = Math.max(0.001, it.baseR * 0.5 * lerp(1, it.scaleEnd || 1.8, u));
      if (!api.boardToWorld) continue;
      const w = api.boardToWorld(it.boardX, it.boardY, it.z);
      _p.set(w.x, w.y, w.z);
      _s.set(sc, sc, 1);
      if (cam) _q.copy(cam.quaternion);
      else _q.identity();
      _m.compose(_p, _q, _s);
      rippleMesh.setMatrixAt(i, _m);
      const o = i * 4;
      ripAttr[o] = (it.opacity ?? 0.5) * (1 - u * 0.9);
      ripAttr[o + 1] = u;
      ripAttr[o + 2] = 0;
      ripAttr[o + 3] = 0;
    }
    for (let i = n; i < RIPPLE_CAP; i++) {
      _m.makeScale(0, 0, 0);
      rippleMesh.setMatrixAt(i, _m);
      ripAttr[i * 4] = 0;
    }
    rippleMesh.instanceMatrix.needsUpdate = true;
    rippleGeo.attributes.aRipple.needsUpdate = true;
  }

  function surfaceY(x) {
    return (
      api.getSurfaceBoardY?.(x) ??
      (api.designH || 1024) *
        (1 - Math.min(1, Math.max(0, api.getFill01?.() ?? 1)) * 0.9)
    );
  }

  function hitTargetsOn(list, name) {
    if (!list || !list.length) return true;
    return list.includes(name);
  }

  /** 원 ↔ 볼록 껍질(보드). hull 없으면 AABB 폴백 */
  function circleHitsShape(cx, cy, cr, shape) {
    if (!shape || !(cr >= 0)) return false;
    if (shape.hull?.length >= 3) {
      return circleHitsConvex(cx, cy, cr, shape.hull);
    }
    if (shape.minX != null) {
      const qx = clamp(cx, shape.minX, shape.maxX);
      const qy = clamp(cy, shape.minY, shape.maxY);
      const dx = cx - qx;
      const dy = cy - qy;
      return dx * dx + dy * dy <= cr * cr;
    }
    return false;
  }

  /** 잔상 출처 책은 계속 제외(나오자마자 오폭 방지). 다른 책은 충돌. */
  function excludeHomeBook(it, bookId) {
    if (it.sourceBookId == null || bookId == null) return false;
    return it.sourceBookId === bookId;
  }

  /** @type {{books:object[],fish:object[]}|null} */
  let _hitCache = null;
  let _hitDebugEl = null;

  function refreshHitCache() {
    _hitCache = {
      books: api.getBookHitShapes?.() || [],
      fish: api.getFishHitShapes?.() || [],
    };
    return _hitCache;
  }

  function boardToCss(bx, by) {
    const scene =
      api.getSceneEl?.() ||
      (typeof document !== "undefined"
        ? document.getElementById("scene")
        : null);
    if (!scene) return null;
    const rect = scene.getBoundingClientRect();
    const dw = api.designW || 1440;
    const o = api.getTitleOverflow?.() || 0;
    const dh = (api.designH || 1024) + o;
    // 카메라 top=halfH+o → 보드 y=-o 가 화면 상단
    return {
      x: (bx / dw) * rect.width,
      y: ((by + o) / dh) * rect.height,
    };
  }

  function ensureHitDebug() {
    const on = !!(
      api.getHitDebug?.() ||
      (typeof location !== "undefined" &&
        /(?:\?|&)hitdebug=1(?:&|$)/.test(location.search || ""))
    );
    if (!on) {
      if (_hitDebugEl) {
        _hitDebugEl.remove();
        _hitDebugEl = null;
      }
      return null;
    }
    const scene =
      api.getSceneEl?.() ||
      (typeof document !== "undefined"
        ? document.getElementById("scene")
        : null);
    if (!scene) return null;
    if (!_hitDebugEl) {
      const el = document.createElement("canvas");
      el.id = "hitdebug-overlay";
      el.style.cssText =
        "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:40;";
      scene.appendChild(el);
      _hitDebugEl = el;
    }
    return _hitDebugEl;
  }

  function drawHitDebug() {
    const el = ensureHitDebug();
    if (!el) return;
    const scene =
      api.getSceneEl?.() || document.getElementById("scene");
    if (!scene) return;
    const rect = scene.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (el.width !== w || el.height !== h) {
      el.width = w;
      el.height = h;
    }
    const ctx = el.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const cache = _hitCache || refreshHitCache();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(40,220,90,0.95)";
    ctx.fillStyle = "rgba(40,220,90,0.08)";
    for (const list of [cache.books, cache.fish]) {
      for (const s of list || []) {
        const hull = s.hull;
        if (!hull?.length) continue;
        ctx.beginPath();
        for (let i = 0; i < hull.length; i++) {
          const p = boardToCss(hull[i].x, hull[i].y);
          if (!p) continue;
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.strokeStyle = "rgba(255,40,40,0.95)";
    ctx.fillStyle = "rgba(255,40,40,0.06)";
    for (const it of items) {
      if (it.mode === "pop" || it.mode === "hitPop") continue;
      const p = boardToCss(it.boardX, it.boardY);
      if (!p) continue;
      const rBoard = hitR(it.r);
      const dw = api.designW || 1440;
      const rCss = rBoard * (rect.width / dw);
      ctx.beginPath();
      ctx.arc(p.x, p.y, rCss, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  /**
   * hold/rise — 책·금붕어 실루엣에 닿으면 그 거품 터짐.
   * 유리 눈 제외. 자기 책(잔상)은 제외.
   */
  function tryRiseObstacleHit(it) {
    const pc = cfg();
    if (pc.riseHitPop === false) return false;
    const targets = pc.riseHitTargets || ["books", "fish"];
    const cr = hitR(it.r);
    const cache = _hitCache || refreshHitCache();
    const riseT = it.riseT || 0;
    const delay = pc.riseHitDelay ?? 0.22;
    const solidReady = riseT >= delay;

    if (solidReady && hitTargetsOn(targets, "books")) {
      for (const b of cache.books) {
        if (excludeHomeBook(it, b.id)) continue;
        if (circleHitsShape(it.boardX, it.boardY, cr, b)) {
          beginPop(it);
          return true;
        }
      }
    }
    if (hitTargetsOn(targets, "fish")) {
      for (const s of cache.fish) {
        if (circleHitsShape(it.boardX, it.boardY, cr, s)) {
          beginPop(it);
          return true;
        }
      }
    }
    return false;
  }

  /**
   * surface — 금붕어·책 실루엣에 닿으면 그 수면 거품 터짐.
   * rise 손오프는 tryHitSurfaceBubble에서 처리.
   */
  function trySurfaceObstacleHit(it) {
    const pc = cfg();
    if (pc.surfaceHitPop === false) return false;
    const targets = pc.surfaceHitTargets || ["rise", "fish", "books"];
    const cr = hitR(it.r);
    const cache = _hitCache || refreshHitCache();

    if (hitTargetsOn(targets, "fish")) {
      for (const s of cache.fish) {
        if (circleHitsShape(it.boardX, it.boardY, cr, s)) {
          beginPop(it);
          return true;
        }
      }
    }
    if (hitTargetsOn(targets, "books")) {
      const surfY = surfaceRestY(it.boardX, it.r);
      for (const b of cache.books) {
        if ((b.boardY ?? b.cy) > surfY + 70) continue;
        if (circleHitsShape(it.boardX, it.boardY, cr, b)) {
          beginPop(it);
          return true;
        }
      }
    }
    return false;
  }

  /**
   * hold/rise 속도 기반 분리 — 임계감쇠, 프레임 독립, 오버슈트 없음.
   * rise끼리: 겹침이 riseOverlapAllow(기본 30%) 넘을 때만.
   */
  function velSeparate(list, dt) {
    const pc = cfg();
    const k = pc.sepStiffness ?? 48;
    const damp = pc.sepDamping ?? 22;
    const maxRatio = pc.sepMaxStepRatio ?? 0.05;
    const allow = pc.riseOverlapAllow ?? 0.3;
    const dtClamped = Math.min(0.05, Math.max(1e-4, dt));

    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        let dx = b.boardX - a.boardX;
        let dy = b.boardY - a.boardY;
        const d = Math.hypot(dx, dy) || 1e-4;
        const sumR = meshR(a.r) + meshR(b.r);
        // 둘 다 rise면 30%까지 겹침 허용
        const bothRise = a.mode === "rise" && b.mode === "rise";
        const thresh = sumR * (bothRise ? 1 - allow : 0.98);
        if (d >= thresh) continue;
        const overlap = thresh - d;
        const force = overlap * k;
        const nx = dx / d;
        const ny = dy / d;
        a.velX = (a.velX || 0) - nx * force * dtClamped;
        a.velY = (a.velY || 0) - ny * force * dtClamped;
        b.velX = (b.velX || 0) + nx * force * dtClamped;
        b.velY = (b.velY || 0) + ny * force * dtClamped;
      }
    }

    const dampMul = Math.exp(-damp * dtClamped);
    for (const it of list) {
      it.velX = (it.velX || 0) * dampMul;
      it.velY = (it.velY || 0) * dampMul;
      let sx = it.velX * dtClamped;
      let sy = it.velY * dtClamped;
      const maxStep = meshR(it.r) * maxRatio;
      const sl = Math.hypot(sx, sy);
      if (sl > maxStep && sl > 1e-8) {
        sx = (sx / sl) * maxStep;
        sy = (sy / sl) * maxStep;
      }
      it.boardX += sx;
      it.boardY += sy;
    }
  }

  function easeOutCubic(t) {
    const u = clamp(t, 0, 1);
    return 1 - (1 - u) ** 3;
  }

  /** 군집 멤버 최종 자리 — 반지름 합 기준 비겹침, 한 번 계산 후 고정 */
  function layoutClusterSeats(cluster, animate) {
    const mems = items
      .filter((i) => i.mode === "surface" && i.clusterId === cluster.id)
      .sort((a, b) => (a.clusterSlot || 0) - (b.clusterSlot || 0));
    const placed = [];
    for (const it of mems) {
      let x;
      let yOff;
      if (!placed.length) {
        x = cluster.x;
        yOff = 0;
      } else {
        let found = false;
        x = cluster.x;
        yOff = 0;
        for (let ring = 0; ring < 14 && !found; ring++) {
          const rad = (placed[0].r + it.baseR) * 0.55 + ring * (6 + it.baseR * 0.08);
          const nAng = 5 + ring * 2;
          for (let k = 0; k < nAng; k++) {
            const ang =
              (it.rimPhase || 0) + (k / nAng) * Math.PI * 2 + ring * 0.35;
            const tx = cluster.x + Math.cos(ang) * rad;
            // 깊이 방향만 약하게 — 수면 위로 올리지 않음(양수=더 아래)
            const ty = Math.abs(Math.sin(ang)) * (3 + it.baseR * 0.06) * (ring > 0 ? 1 : 0.4);
            let ok = true;
            for (const p of placed) {
              const minD = (p.r + it.baseR) * 1.02;
              if (Math.hypot(tx - p.x, (ty - p.yOff) * 0.85) < minD) {
                ok = false;
                break;
              }
            }
            if (ok) {
              x = tx;
              yOff = ty;
              found = true;
              break;
            }
          }
        }
        if (!found) {
          const last = placed[placed.length - 1];
          x = last.x + last.r + it.baseR + 4;
          yOff = last.yOff;
        }
      }

      if (animate) {
        it.seatFromX = it.seatX ?? it.boardX;
        it.seatFromYOff = it.seatYOff ?? 0;
        it.seatEaseT = 0;
        it.seatEaseDur = 0.4;
      } else {
        it.seatFromX = x;
        it.seatFromYOff = yOff;
        it.seatEaseT = 1;
        it.seatEaseDur = 0.4;
      }
      it.seatX = x;
      it.seatYOff = yOff;
      it.waveAmpY = it.waveAmpY ?? rand(1.0, 2.0);
      it.waveAmpX = it.waveAmpX ?? rand(0.35, 0.55);
      it.waveHz = it.waveHz ?? rand(0.32, 0.55);
      placed.push({ x, yOff, r: it.baseR });
    }
  }

  /**
   * 수면 중심 Y 단일 공식(메시 반경).
   * 윗면이 수면 바로 아래(+원근·스크린 수면 오차 포함 계수 2.1).
   * rise 목표·surface 자리·클램프 모두 이것만 사용.
   */
  function surfaceRestY(boardX, r, yOff = 0, waveY = 0) {
    const surf = surfaceY(boardX);
    const mR = meshR(r);
    return surf + mR * 2.1 + Math.max(0, yOff) + waveY;
  }

  function clampBelowSurface(boardX, boardY, r) {
    return Math.max(boardY, surfaceRestY(boardX, r, 0, 0));
  }

  /** 기존 멤버는 不动 — 빈자리만 새 거품에 할당 */
  function pickSeatInCluster(cluster, it) {
    const occupied = items.filter(
      (i) =>
        i !== it &&
        i.mode === "surface" &&
        i.clusterId === cluster.id &&
        i.seatX != null
    );
    if (!occupied.length) {
      return { x: cluster.x, yOff: 0 };
    }
    for (let ring = 0; ring < 14; ring++) {
      const rad =
        meshR(occupied[0].baseR) +
        meshR(it.baseR) +
        ring * (5 + meshR(it.baseR) * 0.15);
      const nAng = 5 + ring * 2;
      for (let k = 0; k < nAng; k++) {
        const ang = (it.rimPhase || 0) + (k / nAng) * Math.PI * 2 + ring * 0.35;
        const tx = cluster.x + Math.cos(ang) * rad;
        const ty =
          Math.abs(Math.sin(ang)) *
          (2 + meshR(it.baseR) * 0.08) *
          (ring > 0 ? 1 : 0.35);
        let ok = true;
        for (const p of occupied) {
          const minD = (meshR(p.baseR) + meshR(it.baseR)) * 1.02;
          if (
            Math.hypot(tx - p.seatX, (ty - (p.seatYOff || 0)) * 0.85) < minD
          ) {
            ok = false;
            break;
          }
        }
        if (ok) return { x: tx, yOff: ty };
      }
    }
    const last = occupied[occupied.length - 1];
    return {
      x: (last.seatX || cluster.x) + meshR(last.baseR) + meshR(it.baseR) + 4,
      yOff: last.seatYOff || 0,
    };
  }

  function assignSurfaceCluster(it, { handoffSeat = null, easeDur = null } = {}) {
    const pc = cfg();
    const handoff = pc.seatHandoffDur ?? 0.2;
    const dur = easeDur ?? handoff;

    if (handoffSeat) {
      it.clusterId = handoffSeat.clusterId;
      it.clusterSlot = handoffSeat.clusterSlot;
      it.seatFromX = it.boardX;
      it.seatFromYOff = Math.max(0, it.boardY - surfaceRestY(it.boardX, it.r));
      it.seatX = handoffSeat.seatX;
      it.seatYOff = handoffSeat.seatYOff || 0;
      it.seatEaseT = 0;
      it.seatEaseDur = dur;
      it.arriveFromY = it.boardY;
      it.velX = 0;
      it.velY = 0;
      it.homeX = handoffSeat.seatX;
      if (it.clusterId >= 0 && clusters[it.clusterId]) {
        // 멤버 수 유지(교체)
      }
      return;
    }

    const [c0, c1] = pc.surfaceClusterSize || [2, 4];
    const maxPer = Math.round(rand(c0, c1));
    const minGap = 260;
    const open = clusters
      .filter((c) => c.members < c.cap)
      .map((c) => ({ c, d: Math.abs(it.boardX - c.x) }))
      .sort((a, b) => a.d - b.d);

    let cluster;
    if (open.length && open[0].d < 280) {
      cluster = open[0].c;
      cluster.members += 1;
      it.clusterId = cluster.id;
      it.clusterSlot = cluster.members;
    } else {
      let x = it.boardX + rand(-55, 55);
      for (let k = 0; k < 14; k++) {
        let moved = false;
        for (const c of clusters) {
          const dx = x - c.x;
          const d = Math.abs(dx) || 1e-4;
          if (d < minGap) {
            x += Math.sign(dx || 1) * (minGap - d + rand(50, 110));
            moved = true;
          }
        }
        if (!moved) break;
      }
      const designW = api.designW || 1440;
      x = clamp(x, 60, designW - 60);
      const id = clusters.length;
      cluster = { id, x, y: it.boardY, members: 1, cap: maxPer };
      clusters.push(cluster);
      it.clusterId = id;
      it.clusterSlot = 1;
    }

    const seat = pickSeatInCluster(cluster, it);
    it.velX = 0;
    it.velY = 0;
    it.seatFromX = it.boardX;
    it.seatFromYOff = Math.max(0, it.boardY - surfaceRestY(it.boardX, it.r));
    it.seatX = seat.x;
    it.seatYOff = seat.yOff;
    it.seatEaseT = 0;
    it.seatEaseDur = dur;
    it.arriveFromY = it.boardY;
    it.waveAmpY = it.waveAmpY ?? rand(1.0, 2.0);
    it.waveAmpX = it.waveAmpX ?? rand(0.35, 0.55);
    it.waveHz = it.waveHz ?? rand(0.32, 0.55);
    it.homeX = cluster.x;
  }

  function spawnDroplets(from) {
    const pc = cfg();
    const [n0, n1] = pc.popDroplets || [3, 6];
    const [s0, s1] = pc.popDropletSize || [3, 6];
    // 생성 시 확정 개수 + 큰 거품은 상한 쪽으로
    let n =
      from.popDropletN != null
        ? from.popDropletN
        : Math.round(rand(n0, n1));
    if (from.big) n = Math.min(n1, Math.max(n, Math.round((n0 + n1) * 0.5 + 1)));
    const tear = from.tearAngle ?? Math.PI * 0.5;
    for (let i = 0; i < n; i++) {
      if (droplets.length >= DROPLET_CAP) break;
      const spread = rand(-0.7, 0.7);
      const ang = tear + spread;
      const spd = rand(55, 140) * (from.big ? 1.15 : 1);
      droplets.push({
        boardX: from.boardX + Math.cos(ang) * meshR(from.baseR) * 0.85,
        boardY: from.boardY - Math.sin(ang) * meshR(from.baseR) * 0.5,
        z: from.z + rand(-2, 2),
        r: rand(s0, s1),
        baseR: 0,
        vx: Math.cos(ang) * spd * rand(0.7, 1.2),
        // boardY↓ = 위 → 음수 velY가 상승. 바깥·위로 튐
        vy: -Math.abs(Math.sin(ang)) * spd * rand(0.85, 1.35) - rand(20, 50),
        age: 0,
        life: rand(0.4, 0.7),
        opacity: rand(0.7, 1),
        aspectX: rand(0.9, 1.05),
        aspectY: 1,
        tilt: rand(0, Math.PI * 2),
        lensMag: rand(1.04, 1.1),
        rimStrength: 0.45,
        rimBand0: 0.86,
        rimBottom: 0.3,
        hl0x: -0.25,
        hl0y: 0.35,
        hl0Size: 0.14,
        hl0Aspect: 0.85,
        hl0Angle: 0,
        hl1x: 0,
        hl1y: 0,
        hl1Size: 0,
        hl1Intensity: 0,
        baseAlpha: 1,
      });
      droplets[droplets.length - 1].baseR = droplets[droplets.length - 1].r;
    }
  }

  function spawnRipple(from) {
    if (ripples.length >= RIPPLE_CAP) return;
    const pc = cfg();
    ripples.push({
      boardX: from.boardX,
      boardY: from.boardY,
      z: from.z - 1,
      baseR: from.baseR,
      age: 0,
      life: pc.popRippleDur ?? 0.3,
      scaleEnd: pc.popRippleScale ?? 1.8,
      opacity: 0.55,
    });
  }

  function beginPop(it, { hit = false } = {}) {
    const pc = cfg();
    it.mode = hit ? "hitPop" : "pop";
    it.popT = 0;
    it.popDur = pc.popDur ?? 0.22;
    it.popSwell = pc.popSwell ?? 1.06;
    it.popTearTime = pc.popTearTime ?? 0.08;
    it.popFlashDur = pc.popFlash ?? 0.06;
    // 찢어짐 각도는 생성 시 확정(없으면 폴백)
    if (it.tearAngle == null) it.tearAngle = rand(0.15, Math.PI - 0.15);
    it.tearProgress = 0;
    it.lensFade = 1;
    it.rimBoost = 0;
    it.flash = 0;
    it.hitPopping = !!hit;
    it.burstSpawned = false;
    it.opacity = it.baseAlpha ?? 1;
    it.r = it.baseR;
    if (it.clusterId >= 0) {
      const c = clusters[it.clusterId];
      if (c && !hit) c.members = Math.max(0, (c.members || 1) - 1);
      if (!hit) it.clusterId = -1;
    }
  }

  /** pop/hitPop 공통 터짐 타임라인 */
  function stepBurst(it, dt, pc) {
    // 큰 dt(탭 백그라운드 등)면 찢어짐이 한 프레임에 스킵됨
    it.popT += Math.min(0.05, Math.max(0, dt));
    const swellT = POP_SWELL_T;
    const tearT = Math.max(0.06, Math.min(0.12, it.popTearTime ?? 0.08));
    const flashDur = it.popFlashDur ?? 0.06;
    const swell = it.popSwell ?? 1.06;
    const t = it.popT;

    if (t <= swellT) {
      const u = t / swellT;
      it.r = it.baseR * lerp(1, swell, u);
      it.rimBoost = 0.35 * u;
      it.lensFade = 1;
      it.tearProgress = 0;
      it.flash = 0;
      it.opacity = it.baseAlpha ?? 1;
    } else {
      const te = t - swellT;
      if (!it.burstSpawned) {
        it.burstSpawned = true;
        spawnDroplets(it);
        spawnRipple(it);
      }
      const uTear = clamp(te / tearT, 0, 1);
      it.tearProgress = uTear;
      it.r = it.baseR * swell;
      it.rimBoost = 0.2 * (1 - uTear);
      it.lensFade = 1 - clamp(te / POP_LENS_FADE_T, 0, 1);
      it.flash =
        te < flashDur ? (1 - te / flashDur) * 1.0 : 0;
      // 링 조각이 옅어지며 끝 — 작아지며 사라지지 않음
      it.opacity = (it.baseAlpha ?? 1) * (1 - uTear * 0.92);
    }
    return t >= (it.popDur ?? 0.22);
  }

  /** 상승 거품이 수면 거품에 닿으면 위만 톡 터지고 자리 이어받음 */
  function tryHitSurfaceBubble(rising) {
    const pc = cfg();
    if (pc.surfaceHitPop === false) return false;
    const targets = pc.surfaceHitTargets || ["rise", "fish", "books"];
    if (!hitTargetsOn(targets, "rise")) return false;
    if (hitPopLockT > 0) return false;
    if (items.some((i) => i.mode === "hitPop")) return false;

    const ratio = pc.surfaceHitRatio ?? 0.95;
    let best = null;
    for (const s of items) {
      if (s.mode !== "surface") continue;
      const d = Math.hypot(rising.boardX - s.boardX, rising.boardY - s.boardY);
      const lim = (meshR(rising.r) + meshR(s.r)) * ratio;
      if (d >= lim) continue;
      if (!best || d < best.d) best = { s, d };
    }
    if (!best) return false;

    const seat = {
      clusterId: best.s.clusterId,
      clusterSlot: best.s.clusterSlot,
      seatX: best.s.seatX,
      seatYOff: best.s.seatYOff || 0,
    };
    beginPop(best.s, { hit: true });
    best.s.clusterId = -1;
    hitPopLockT = (pc.popDur ?? pc.surfaceHitPopDur ?? 0.22) + 0.05;

    rising.mode = "surface";
    rising.surfaceT = 0;
    assignSurfaceCluster(rising, {
      handoffSeat: seat,
      easeDur: pc.seatHandoffDur ?? 0.2,
    });
    return true;
  }

  function enforceSurfaceCap() {
    const max = cfg().surfaceMax ?? 24;
    const surf = items
      .filter((i) => i.mode === "surface")
      .sort((a, b) => a.age - b.age);
    while (surf.length > max) {
      const old = surf.shift();
      if (old) beginPop(old);
    }
  }

  function applySizeWobble(it) {
    if (it.big) {
      it.r = it.baseR * (1 + Math.sin(it.phase * 2.0) * 0.05);
    } else {
      it.r = it.baseR;
    }
  }

  function step(dt, { phase, fill01 = 1 } = {}) {
    const tSec = api.getTimeSec?.() || 0;
    const draining = phase === "drain";
    const pc = cfg();
    const [popLo, popHi] = pc.surfacePopEvery || [4, 6];
    const handoffDur = pc.seatHandoffDur ?? 0.2;
    if (hitPopLockT > 0) hitPopLockT = Math.max(0, hitPopLockT - dt);
    refreshHitCache();

    if (!items.length && !droplets.length && !ripples.length) {
      if (mesh) mesh.count = 0;
      if (dropletMesh) dropletMesh.count = 0;
      if (rippleMesh) rippleMesh.count = 0;
      return;
    }

    for (const it of items) {
      it.age += dt;
      it.phase += dt * it.wobble;

      if (it.mode === "hold") {
        it.holdT += dt;
        const wob = it.big ? 1.4 : 0.9;
        it.boardX = it.homeX + Math.sin(it.phase * 1.7) * wob;
        it.boardY = it.homeY + Math.cos(it.phase * 1.3) * wob * 0.7;
        applySizeWobble(it);
        const surf = surfaceY(it.homeX);
        it.boardY += Math.sin(tSec * 0.7 + it.homeX * 0.01) * 0.4;
        it.opacity = it.baseAlpha;
        it.flash = 0;
        it.tearProgress = 0;
        it.lensFade = 1;
        it.rimBoost = 0;
        if (it.holdT >= (it.releaseAt ?? it.holdDur)) {
          it.mode = "rise";
          it.riseT = 0;
          it.velX = 0;
          it.velY = 0;
        }
        const lim = surfaceRestY(it.homeX, it.r) + 6;
        if (it.boardY < lim) it.boardY = lim;
        // hold(잔상) 중에는 충돌 검사 안 함 — 책·눈 안에 있어 오폭됨
      } else if (it.mode === "rise") {
        it.riseT = (it.riseT || 0) + dt;
        const spd = it.riseSpeed * (draining ? 1.8 : 1);
        it.boardY -= spd * dt;
        applySizeWobble(it);
        it.opacity = it.baseAlpha;
        it.flash = 0;
        it.tearProgress = 0;
        it.lensFade = 1;
        it.rimBoost = 0;
        if (it.big) {
          it.boardX +=
            Math.sin(it.riseT * it.zigHz * Math.PI * 2 + it.phase) *
            it.zigAmp *
            dt *
            2.2;
        } else {
          it.boardX += Math.sin(it.phase) * 1.2 * dt;
        }
        // 수면 거품에 닿으면 위만 터지고 자리 이어받음
        if (!draining && tryHitSurfaceBubble(it)) {
          // mode already surface via handoff
        } else if (!draining && tryRiseObstacleHit(it)) {
          // popped on book/fish/eye
        } else {
          const target = surfaceRestY(it.boardX, it.r);
          if (it.boardY <= target || draining) {
            it.boardY = clampBelowSurface(it.boardX, it.boardY, it.r);
            it.mode = "surface";
            it.surfaceT = 0;
            it.velX = 0;
            it.velY = 0;
            assignSurfaceCluster(it, { easeDur: handoffDur });
          }
        }
      } else if (it.mode === "surface") {
        it.surfaceT = (it.surfaceT || 0) + dt;
        applySizeWobble(it);
        it.opacity = it.baseAlpha;
        it.flash = 0;
        it.tearProgress = 0;
        it.lensFade = 1;
        it.rimBoost = 0;
        it.seatEaseT = (it.seatEaseT || 0) + dt;
        const easeU = easeOutCubic(
          (it.seatEaseT || 0) / Math.max(0.05, it.seatEaseDur || handoffDur)
        );
        const seatX = lerp(it.seatFromX ?? it.seatX, it.seatX, easeU);
        const seatYOff = lerp(
          it.seatFromYOff ?? 0,
          it.seatYOff || 0,
          easeU
        );
        const waveY =
          Math.sin(tSec * (it.waveHz || 0.4) + it.phase) *
          (it.waveAmpY ?? 1.5);
        const waveX =
          Math.cos(tSec * (it.waveHz || 0.4) * 0.85 + it.phase * 1.3) *
          (it.waveAmpX ?? 0.45);
        it.boardX = seatX + waveX;
        // 고정 자리 + 느린 물결. 단일 깊이 공식
        it.boardY = clampBelowSurface(
          it.boardX,
          surfaceRestY(it.boardX, it.r, seatYOff, waveY),
          it.r
        );
        if (draining && Math.random() < dt * 2.5) beginPop(it);
        else if (!draining) trySurfaceObstacleHit(it);
      } else if (it.mode === "hitPop" || it.mode === "pop") {
        it._burstDone = stepBurst(it, dt, pc);
      }
    }

    // 수면 고정. 상승만 속도 기반 분리(잔상 hold는 출발 간격으로 처리)
    velSeparate(
      items.filter((i) => i.mode === "rise"),
      dt
    );

    // 미세 방울 — 바깥·위 튐 → 감속 → 천천히 상승하며 사라짐
    for (const d of droplets) {
      d.age += dt;
      d.vx *= Math.exp(-3.2 * dt);
      d.vy *= Math.exp(-2.4 * dt);
      // 감속 후 목표 상승 속도(~-22 boardY/s)로 수렴
      d.vy += (-22 - d.vy) * (1 - Math.exp(-1.8 * dt));
      d.boardX += d.vx * dt;
      d.boardY += d.vy * dt;
      const u = clamp(d.age / Math.max(0.05, d.life), 0, 1);
      d.opacity = (d.baseAlpha ?? 1) * (1 - u * u);
      d.r = d.baseR * (1 - u * 0.25);
    }
    droplets = droplets.filter((d) => d.age < d.life);

    for (const r of ripples) {
      r.age += dt;
    }
    ripples = ripples.filter((r) => r.age < r.life);

    if (!draining) {
      surfacePopT += dt;
      if (surfacePopT >= nextSurfacePop) {
        surfacePopT = 0;
        nextSurfacePop = rand(popLo, popHi);
        const surf = items.filter((i) => i.mode === "surface");
        const nPop = Math.min(surf.length, Math.round(rand(1, 2)));
        for (let i = 0; i < nPop; i++) {
          const idx = Math.floor(Math.random() * surf.length);
          const pick = surf.splice(idx, 1)[0];
          if (pick) beginPop(pick);
        }
      }
    }

    enforceSurfaceCap();
    items = items.filter((it) => {
      if (
        (it.mode === "pop" || it.mode === "hitPop") &&
        it._burstDone
      )
        return false;
      if (
        draining &&
        fill01 < 0.02 &&
        it.mode !== "pop" &&
        it.mode !== "hitPop"
      )
        beginPop(it);
      return true;
    });
    syncInstances();
    drawHitDebug();
  }

  function reset() {
    items = [];
    droplets = [];
    ripples = [];
    clusters = [];
    surfacePopT = 0;
    nextSurfacePop = 4.5;
    hitPopLockT = 0;
    if (mesh) {
      mesh.count = 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (dropletMesh) {
      dropletMesh.count = 0;
      dropletMesh.instanceMatrix.needsUpdate = true;
    }
    if (rippleMesh) {
      rippleMesh.count = 0;
      rippleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  function destroy() {
    reset();
    mesh?.parent?.remove(mesh);
    dropletMesh?.parent?.remove(dropletMesh);
    rippleMesh?.parent?.remove(rippleMesh);
    geo?.dispose?.();
    dropletGeo?.dispose?.();
    rippleGeo?.dispose?.();
    mat?.dispose?.();
    dropletMesh?.material?.dispose?.();
    rippleMat?.dispose?.();
    mesh = null;
    dropletMesh = null;
    rippleMesh = null;
    geo = null;
    dropletGeo = null;
    rippleGeo = null;
    mat = null;
    rippleMat = null;
    root = null;
  }

  function getState() {
    const by = { hold: 0, rise: 0, surface: 0, pop: 0, hitPop: 0 };
    for (const it of items) by[it.mode] = (by[it.mode] || 0) + 1;
    return {
      total: items.length,
      clusters: clusters.length,
      droplets: droplets.length,
      ripples: ripples.length,
      mode: "procedural",
      ...by,
    };
  }

  function getEdgeColor() {
    const pc = cfg();
    return Array.isArray(pc.brightBgEdge)
      ? pc.brightBgEdge
      : parseHexColor(pc.brightBgEdge || "#386bb8", [0.22, 0.42, 0.72]);
  }

  /** 검증용 — 수면 거품 n개 즉시 터짐(가능하면 화면 중앙 쪽) */
  function forcePopSurface(n = 1) {
    const designW = api.designW || 1440;
    const surf = items
      .filter((i) => i.mode === "surface")
      .sort(
        (a, b) =>
          Math.abs(a.boardX - designW * 0.5) -
          Math.abs(b.boardX - designW * 0.5)
      );
    const picks = surf.slice(0, Math.min(n, surf.length));
    for (const it of picks) beginPop(it);
    return picks.map((p) => ({
      boardX: p.boardX,
      boardY: p.boardY,
      r: p.baseR,
      tearAngle: p.tearAngle,
    }));
  }

  return {
    attach,
    getMesh,
    setFinalTexture,
    spawnGhostFromBook,
    step,
    reset,
    destroy,
    getState,
    getEdgeColor,
    forcePopSurface,
    get count() {
      return items.length;
    },
  };
}
