/**
 * 츄츄 INSERT → v2 리깅 배 쓰다듬기.
 * 뼈 회전 = 모델(wrap) 로컬 Z. base + wave. stretch 없음.
 */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { CHUCHU_BELLY, POSE_TRIGGERS } from "./layout.js?v=furGroove2";

const DEG = Math.PI / 180;

function lerp(a, b, t) {
  return a + (b - a) * t;
}
function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
function easeOutBack(t) {
  const c = 1.70158;
  const u = clamp(t, 0, 1) - 1;
  return 1 + u * u * ((c + 1) * u + c);
}
function easeOutQuad(u) {
  const t = clamp(u, 0, 1);
  return 1 - (1 - t) * (1 - t);
}
function easeInQuad(u) {
  const t = clamp(u, 0, 1);
  return t * t;
}
function easeInOutSmooth(u) {
  const t = clamp(u, 0, 1);
  return t * t * (3 - 2 * t);
}
function cfg() {
  return CHUCHU_BELLY || {};
}
function debugOn() {
  if (cfg().debug) return true;
  if (typeof location === "undefined") return false;
  return /(?:\?|&)chuchuBellyDebug=1(?:&|$)/.test(location.search || "");
}
function randRange(a, b) {
  return a + Math.random() * (b - a);
}

function springStepCritical(state, target, dt, opts = {}) {
  const stiffness = Math.max(1e-4, opts.stiffness ?? 450);
  const w = Math.sqrt(stiffness);
  if (dt > (opts.snapDt ?? 0.1)) {
    state.x = target;
    state.v = 0;
    return state.x;
  }
  const sub = Math.max(1e-4, opts.substep ?? 1 / 240);
  let left = Math.max(0, dt);
  while (left > 1e-8) {
    const h = Math.min(sub, left);
    const A = state.x - target;
    const B = state.v + w * A;
    const e = Math.exp(-w * h);
    state.x = target + e * (A + B * h);
    state.v = e * (B * (1 - w * h) - w * A);
    left -= h;
  }
  if (!Number.isFinite(state.x) || !Number.isFinite(state.v)) {
    state.x = target;
    state.v = 0;
  }
  return state.x;
}

/** 얼굴 작은 뼈 — 절대 회전 금지 */
const FACE_BANNED = new Set();
for (let i = 37; i <= 44; i++) FACE_BANNED.add("Bone_" + String(i).padStart(3, "0"));
for (let i = 48; i <= 58; i++) FACE_BANNED.add("Bone_" + String(i).padStart(3, "0"));
for (let i = 62; i <= 65; i++) FACE_BANNED.add("Bone_" + String(i).padStart(3, "0"));

const POSE_BONE_MAPS = {
  base: {
    hip: "Bone_001",
    hipUp: "Bone_002",
    chest: "Bone_015",
    chest2: "Bone_014",
    neck: "Bone_027",
    neckMid: "Bone_028",
    neckRoot: "Bone_030",
    earL: "Bone_061",
    earR: "Bone_047",
    earLTip: "Bone_059",
    earRTip: "Bone_045",
    pawShoulder: "Bone_026",
    pawFoldMid: "Bone_024",
    pawFoldLow: "Bone_023",
    pawFoldTip: "Bone_022",
    pawFoldTip2: "Bone_021",
    pawArmA: "Bone_036",
    pawArmB: "Bone_035",
    hindLift: "Bone_008",
    hindLiftKnee: "Bone_007",
    hindSide: "Bone_013",
    hindSideKnee: "Bone_012",
    tail0: "Tail_0",
    tail1: "Tail_1",
    tail2: "Tail_2",
    tail3: "Tail_3",
    tail4: "Tail_4",
    tail5: "Tail_5",
  },
  wave: {
    hip: "Bone_000",
    hipUp: "Bone_015",
    chest: "Bone_014",
    neck: "Bone_018",
    neckMid: "Bone_017",
    earL: "Ear_L",
    earR: "Ear_R",
    earLTip: "Ear_L",
    earRTip: "Ear_R",
    waveHandA: "Bone_026",
    waveHandB: "Bone_025",
    pawShoulder: "Bone_022",
    pawFoldMid: "Bone_021",
    pawFoldLow: "Bone_020",
    pawFoldTip: "Bone_019",
    pawFoldTip2: "Bone_019",
    hindLift: "Bone_011",
    hindLiftKnee: "Bone_010",
    hindSide: "Bone_006",
    hindSideKnee: "Bone_005",
    tail0: "Tail_0",
    tail1: "Tail_1",
    tail2: "Tail_2",
    tail3: "Tail_3",
    tail4: "Tail_4",
    tail5: "Tail_5",
  },
};

/** tail4(이전 츄츄, 하이파이브 모델과 같은 정면·부조형) 뼈 지도 — CHUCHU_BELLY.rig === "tail4" */
const TAIL4_BASE = {
  hip: "Bone_000",
  hipUp: "Bone_019",
  chest: "Bone_018",
  chest2: "Bone_016",
  neck: "Bone_028",
  neckMid: "Bone_027",
  neckRoot: "Bone_028",
  earL: "Bone_047",
  earR: "Bone_045",
  earLTip: "Bone_046",
  earRTip: "Bone_044",
  pawShoulder: "Bone_024",
  pawFoldMid: "Bone_023",
  pawFoldLow: "Bone_022",
  pawFoldTip: "Bone_021",
  pawFoldTip2: "Bone_020",
  pawArmA: "Bone_035",
  pawArmB: "Bone_033",
  hindLift: "Bone_015",
  hindLiftKnee: "Bone_014",
  hindSide: "Bone_010",
  hindSideKnee: "Bone_009",
  tail0: "Tail_0",
  tail1: "Tail_1",
  tail2: "Tail_2",
  tail3: "Tail_3",
};
const RIG_IS_TAIL4 = CHUCHU_BELLY?.rig === "tail4";
if (RIG_IS_TAIL4) POSE_BONE_MAPS.base = TAIL4_BASE;
const BONE_MAP = { ...POSE_BONE_MAPS.base };

const HEAD_BONES_BASE = [
  "Bone_027",
  "Bone_028",
  "Bone_029",
  "Bone_030",
  "Bone_061",
  "Bone_060",
  "Bone_059",
  "Bone_047",
  "Bone_046",
  "Bone_045",
];
const LEG_BONES_BASE = [
  "Bone_008",
  "Bone_007",
  "Bone_006",
  "Bone_005",
  "Bone_004",
  "Bone_013",
  "Bone_012",
  "Bone_011",
  "Bone_010",
  "Bone_009",
  "Bone_036",
  "Bone_035",
  "Bone_034",
  "Bone_033",
  "Bone_032",
  "Bone_031",
];

const ANGLE_TRACK = [
  "Bone_008",
  "Bone_007",
  "Bone_027",
  "Bone_024",
  "Bone_023",
  "Bone_036",
  "Bone_035",
  "Bone_061",
  "Bone_047",
  "Tail_0",
  "Tail_1",
  "Tail_2",
  "Tail_3",
  "Tail_4",
  "Tail_5",
];

/** 채찍 1회 곡선 — 시간(초) → 각도(도). Tail_0 기준 */
function whipCurveDeg(t) {
  if (t < 0) return 0;
  if (t < 0.08) return lerp(0, -12, t / 0.08);
  if (t < 0.14) return lerp(-12, 10, (t - 0.08) / 0.06);
  if (t < 0.26) return lerp(10, 0, (t - 0.14) / 0.12);
  return 0;
}
const WHIP_DUR = 0.26;

/**
 * @param {object} api
 */
export function createChuchuBelly(api) {
  const loader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();
  let wrap = null;
  let mesh = null;
  let skeleton = null;
  let bonesByName = new Map();
  let restLocal = new Map();
  let loadPromise = null;
  /** @type {Record<string, any>} */
  let rigs = {};
  let activePose = "base";
  let poseDissolve = null;
  let poseClock = 0;

  let active = false;
  let phase = "idle";
  let phaseT = 0;
  let baseY = 0;
  let appearFromY = 0;
  let scaleFit = 1;
  let yawRad = 0;
  let pitchRad = 0;
  let rollRad = 0;
  let appearResolve = null;

  let petGauge = 0;
  let petCooldown = 0;
  let kickT = -1;
  let kickCount = 6;
  let kickPhaseDur = 0;
  let kickSettleDur = 0.4;
  let kickStarted = false;
  let breathPhase = 0;
  let kneadPhase = 0;
  let wrapBobY = 0;
  let headBobY = 0;
  let peakAbsDeg = new Map();
  let peakArmAfter = -1;
  let maxTargetAbs = new Map();

  let springs = new Map();
  let targets = new Map();

  let pressLocal = new THREE.Vector3();
  let pressAmt = 0;
  let pointerDown = false;
  let downOutside = false;
  let lastBellyBoard = null;
  let lastPetMoveAge = 1e9;
  let uniforms = null;
  let debugGroup = null;
  let debugKeyDots = null;

  let headAmt = 0;
  let headFrom = 0;
  let headTo = 0;
  let headAnimT = 0;
  let headAnimating = false;
  let headIdleAge = 0;
  let headEverLifted = false;

  // 눈 — 텍스처 믹스
  let lidAmt = 0;
  let lidTarget = 0;
  let lidVel = 0;
  let blinkPhase = "idle";
  let blinkT = 0;
  let blinkNext = 2.5;
  let headPetAge = 1e9;
  let headRubAcc = 0;
  let headHoverAge = 1e9;
  let lastHeadBoard = null;
  let bellyLidT = 0;
  let bellyLidGap = 0;
  let debugLidHold = null;
  let closedMapTex = null;
  let closedMaskTex = null;

  // 꼬리 채찍
  /** @type {{t:number, amp:number}[]} */
  let whipQueue = [];
  let whipPetNext = 0.8;
  let whipIdleNext = 3;
  let idleTipHold = -1;
  let idleTipName = null;
  let idleTipAng = 0;
  let firstTouchDone = false;

  // 귀 까딱
  let earFlickT = -1;
  let earFlickNext = 3;
  let earFlickSide = "L"; // L | R | both
  let earPetBlend = 0;

  // 하이파이브 쑥
  // null | enter | toWave | extend | hold | retract | toBase | settle
  let hfPhase = null;
  let hfT = 0;
  let hfDone = false;
  let waveHandPhase = 0;
  let hfArmA = 0;
  let hfArmB = 0;
  let hfWaveA = 0;
  let hfWaveB = 0;

  let furCanvas = null;
  let furCtx = null;
  const furPts = Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 0, 0));
  const furPtsVec = furPts;
  const _furTmp = new THREE.Vector3();
  let furPtHead = 0;
  let furTex = null;
  let lastFurUv = null;
  let lastFurBoard = null;
  let debugHold = null;

  const _box = new THREE.Box3();
  const _size = new THREE.Vector3();
  const _v = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  const _v3 = new THREE.Vector3();
  const _n = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _qParent = new THREE.Quaternion();
  const _qRestW = new THREE.Quaternion();
  const _qTwist = new THREE.Quaternion();
  const _qTwistY = new THREE.Quaternion();
  const _qTwistX = new THREE.Quaternion();
  const _qNewW = new THREE.Quaternion();
  const _qWrap = new THREE.Quaternion();
  const _axisZ = new THREE.Vector3();
  const _axisY = new THREE.Vector3();
  const _axisX = new THREE.Vector3();
  const _hipL = new THREE.Vector3();
  const _chestL = new THREE.Vector3();
  const _axis = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function bm(key) {
    const map = POSE_BONE_MAPS[activePose] || POSE_BONE_MAPS.base;
    return map[key] || POSE_BONE_MAPS.base[key];
  }
  function triggers() {
    return cfg().poseTriggers || POSE_TRIGGERS || {};
  }
  function refreshBoneMapAlias() {
    const src = POSE_BONE_MAPS[activePose] || POSE_BONE_MAPS.base;
    for (const k of Object.keys(BONE_MAP)) delete BONE_MAP[k];
    Object.assign(BONE_MAP, src);
  }
  function headBonesForPose() {
    if (activePose === "wave") {
      return ["Bone_018", "Bone_017", "Bone_016", "Ear_L", "Ear_R"];
    }
    return HEAD_BONES_BASE;
  }
  function legBonesForPose() {
    if (activePose === "wave") {
      return [
        "Bone_011",
        "Bone_010",
        "Bone_009",
        "Bone_008",
        "Bone_006",
        "Bone_005",
        "Bone_004",
        "Bone_003",
        "Bone_019",
      ];
    }
    return LEG_BONES_BASE;
  }
  function bindActiveRigPointers() {
    const r = rigs[activePose];
    if (!r) return;
    mesh = r.mesh;
    skeleton = r.skeleton;
    bonesByName = r.bonesByName;
    restLocal = r.restLocal;
    springs = r.springs;
    targets = r.targets;
    uniforms = r.uniforms || null;
    refreshBoneMapAlias();
  }

  function setRigOpacity(rig, opacity, dissolving) {
    if (!rig?.mats) return;
    const o = clamp(opacity, 0, 1);
    for (const m of rig.mats) {
      if (!m) continue;
      m.transparent = dissolving || o < 0.999;
      m.opacity = o;
      m.depthWrite = !dissolving && o > 0.5;
      m.needsUpdate = true;
    }
    if (rig.group) rig.group.visible = o > 0.001;
  }

  function loadOneGltf(url) {
    return new Promise((resolve, reject) => {
      loader.load(url, resolve, undefined, reject);
    });
  }
  function loadTex(url, srgb) {
    return new Promise((resolve, reject) => {
      texLoader.load(
        url,
        (t) => {
          t.flipY = false;
          t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          t.needsUpdate = true;
          resolve(t);
        },
        undefined,
        reject
      );
    });
  }

  function buildRig(id, gltf, poseCfg, withEyes) {
    const scene = gltf.scene || gltf.scenes?.[0];
    if (!scene) throw new Error("empty " + id);
    scene.updateMatrixWorld(true);
    _box.setFromObject(scene);
    const center = _box.getCenter(new THREE.Vector3());
    const group = new THREE.Group();
    group.name = "chuchuPose_" + id;
    const inner = scene;
    inner.position.sub(center);
    group.add(inner);
    const alignScale = poseCfg?.scale ?? 1;
    const pos = poseCfg?.position || [0, 0, 0];
    group.scale.setScalar(alignScale);
    group.position.set(pos[0] || 0, pos[1] || 0, pos[2] || 0);
    group.rotation.y = (poseCfg?.rotationY || 0) * DEG;
    // 얇은(부조형) 포즈 모델은 wrap 회전을 상쇄 → 화면 정면 유지
    if (poseCfg?.counterRotate) {
      const e = new THREE.Euler(
        (cfg().pitchDeg ?? 0) * DEG,
        (cfg().yawDeg ?? 0) * DEG,
        0,
        "XYZ"
      );
      group.quaternion.setFromEuler(e).invert();
    }

    const bones = new Map();
    const rests = new Map();
    const spr = new Map();
    const tgt = new Map();
    let skinned = null;
    let skel = null;
    const mats = [];

    group.traverse((n) => {
      if (n.isBone || n.type === "Bone") bones.set(n.name, n);
      if (n.isSkinnedMesh && !skinned) {
        skinned = n;
        skel = n.skeleton;
        const arr = Array.isArray(n.material) ? n.material : [n.material];
        for (let i = 0; i < arr.length; i++) {
          const m = arr[i];
          if (!m) continue;
          m.metalness = 0;
          m.roughness = 0.85;
          if ("envMapIntensity" in m) m.envMapIntensity = 0.35;
          arr[i] = withEyes ? patchPressMaterial(m) : patchPressMaterialLite(m);
          mats.push(arr[i]);
        }
        n.material = Array.isArray(n.material) ? arr : arr[0];
        n.frustumCulled = false;
      }
    });
    for (const [name, bone] of bones) {
      rests.set(name, bone.quaternion.clone());
      spr.set(name, {
        z: { x: 0, v: 0 },
        y: { x: 0, v: 0 },
        x: { x: 0, v: 0 },
      });
      tgt.set(name, { z: 0, y: 0, x: 0 });
    }
    return {
      id,
      group,
      mesh: skinned,
      skeleton: skel,
      bonesByName: bones,
      restLocal: rests,
      springs: spr,
      targets: tgt,
      mats,
      uniforms: withEyes ? uniforms : null,
      alignScale,
    };
  }

  function patchPressMaterialLite(mat) {
    const m = mat.clone();
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uPressPos = { value: new THREE.Vector3() };
      shader.uniforms.uPressAmt = { value: 0 };
      shader.uniforms.uPressRadius = { value: 0.12 };
      shader.uniforms.uPressDepth = { value: 0.02 };
      shader.uniforms.uBreath = { value: 0 };
      shader.uniforms.uBellyMinX = { value: -0.7 };
      shader.uniforms.uBellyMaxX = { value: 0.2 };
      shader.uniforms.uBellyMinY = { value: 0.7 };
      shader.uniforms.uBellyMaxY = { value: 1.35 };
      shader.uniforms.uFurMap = { value: furTex };
      shader.uniforms.uFurShift = { value: 0.004 };
      shader.uniforms.uFurSheen = { value: 0.08 };
      shader.uniforms.uFurStripeDensity = { value: cfg().furGrooveStripeDensity ?? 180 };
      shader.uniforms.uFurStripeAmt = { value: cfg().furGrooveStripeAmt ?? 0.35 };
      shader.uniforms.uFurGrain = { value: new THREE.Vector2(1, -0.3) };
      shader.uniforms.uFurGrainContrast = { value: cfg().furGrainContrast ?? 0.25 };
      m.userData.shader = shader;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
uniform vec3 uPressPos;
uniform float uPressAmt;
uniform float uPressRadius;
uniform float uPressDepth;
uniform float uBreath;
uniform float uBellyMinX;
uniform float uBellyMaxX;
uniform float uBellyMinY;
uniform float uBellyMaxY;
float bellyW(vec3 p) {
  float wx = smoothstep(uBellyMinX - 0.08, uBellyMinX + 0.08, p.x)
           * (1.0 - smoothstep(uBellyMaxX - 0.08, uBellyMaxX + 0.08, p.x));
  float wy = smoothstep(uBellyMinY - 0.06, uBellyMinY + 0.06, p.y)
           * (1.0 - smoothstep(uBellyMaxY - 0.06, uBellyMaxY + 0.06, p.y));
  return clamp(wx * wy, 0.0, 1.0);
}
`
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
{
  float w = bellyW(transformed);
  transformed += objectNormal * (uBreath * w);
  float pd = distance(transformed, uPressPos);
  float pf = (1.0 - smoothstep(0.0, max(1e-4, uPressRadius), pd)) * uPressAmt * w;
  transformed -= objectNormal * (uPressDepth * pf);
}
`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform sampler2D uFurMap;
uniform float uFurShift;
uniform float uFurSheen;
uniform float uFurStripeDensity;
uniform float uFurStripeAmt;
uniform vec2 uFurGrain;
uniform float uFurGrainContrast;
float furHash(float p) {
  return fract(sin(p * 127.1) * 43758.5453);
}
`
        )
        .replace(
          "#include <map_fragment>",
          `
#ifdef USE_MAP
  vec4 furS = texture2D( uFurMap, vMapUv );
  vec2 fdir = furS.rg * 2.0 - 1.0;
  float famt = clamp(furS.b, 0.0, 1.0);
  vec2 furUv = vMapUv + fdir * (uFurShift * famt);
  vec4 sampledDiffuseColor = texture2D( map, furUv );
  vec2 perp = vec2(-fdir.y, fdir.x);
  float across = dot(vMapUv, perp) * uFurStripeDensity;
  float band = step(0.5, furHash(floor(across)));
  float align = dot(fdir, uFurGrain);
  float stripeK = clamp(1.0 - align * uFurGrainContrast, 0.0, 2.0);
  float sheenK = clamp(1.0 + align * uFurGrainContrast, 0.0, 2.0);
  sampledDiffuseColor.rgb *= 1.0 + (band * 2.0 - 1.0) * famt * uFurStripeAmt * stripeK;
  sampledDiffuseColor.rgb *= 1.0 + align * uFurGrainContrast * famt;
  #ifdef DECODE_VIDEO_TEXTURE
  sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
  #endif
  diffuseColor *= sampledDiffuseColor;
  diffuseColor.rgb += vec3( uFurSheen * famt * sheenK );
#endif
`
        );
    };
    m.customProgramCacheKey = () => "chuchuBellyLiteV4";
    return m;
  }

  function patchPressMaterial(mat) {
    const m = mat.clone();
    const c0 = cfg();
    const eL = c0.eyeL || {};
    const eR = c0.eyeR || {};
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uPressPos = { value: new THREE.Vector3() };
      shader.uniforms.uPressAmt = { value: 0 };
      shader.uniforms.uPressRadius = { value: 0.12 };
      shader.uniforms.uPressDepth = { value: 0.02 };
      shader.uniforms.uBreath = { value: 0 };
      shader.uniforms.uBellyMinX = { value: -0.7 };
      shader.uniforms.uBellyMaxX = { value: 0.2 };
      shader.uniforms.uBellyMinY = { value: 0.7 };
      shader.uniforms.uBellyMaxY = { value: 1.35 };
      shader.uniforms.uFurMap = { value: furTex };
      shader.uniforms.uFurShift = { value: 0.004 };
      shader.uniforms.uFurSheen = { value: 0.08 };
      shader.uniforms.uLidAmt = { value: 0 };
      shader.uniforms.uClosedMap = { value: closedMapTex };
      shader.uniforms.uClosedMask = { value: closedMaskTex };
      shader.uniforms.uEyeL = {
        value: new THREE.Vector4(
          eL.cx ?? 0.955,
          eL.cy ?? 1.24,
          eL.top ?? 1.28,
          eL.bot ?? 1.2
        ),
      };
      shader.uniforms.uEyeLX = {
        value: new THREE.Vector2(eL.x0 ?? 0.907, eL.x1 ?? 0.999),
      };
      shader.uniforms.uEyeR = {
        value: new THREE.Vector4(
          eR.cx ?? 1.181,
          eR.cy ?? 1.215,
          eR.top ?? 1.253,
          eR.bot ?? 1.177
        ),
      };
      shader.uniforms.uEyeRX = {
        value: new THREE.Vector2(eR.x0 ?? 1.125, eR.x1 ?? 1.237),
      };
      shader.uniforms.uLidEdge = { value: c0.lidEdge ?? 0.004 };
      shader.uniforms.uFurPts = { value: furPtsVec };
      shader.uniforms.uFurR = { value: c0.furR3d ?? 0.12 };
      shader.uniforms.uFurStripeDensity = { value: c0.furGrooveStripeDensity ?? 180 };
      shader.uniforms.uFurStripeAmt = { value: c0.furGrooveStripeAmt ?? 0.35 };
      shader.uniforms.uFurGrain = { value: new THREE.Vector2(1, -0.3) };
      shader.uniforms.uFurGrainContrast = { value: c0.furGrainContrast ?? 0.25 };
      uniforms = shader.uniforms;
      m.userData.shader = shader;

      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
uniform vec3 uPressPos;
uniform float uPressAmt;
uniform float uPressRadius;
uniform float uPressDepth;
uniform float uBreath;
uniform float uBellyMinX;
uniform float uBellyMaxX;
uniform float uBellyMinY;
uniform float uBellyMaxY;
varying vec3 vBindPos;
float bellyW(vec3 p) {
  float wx = smoothstep(uBellyMinX - 0.08, uBellyMinX + 0.08, p.x)
           * (1.0 - smoothstep(uBellyMaxX - 0.08, uBellyMaxX + 0.08, p.x));
  float wy = smoothstep(uBellyMinY - 0.06, uBellyMinY + 0.06, p.y)
           * (1.0 - smoothstep(uBellyMaxY - 0.06, uBellyMaxY + 0.06, p.y));
  return clamp(wx * wy, 0.0, 1.0);
}
`
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
vBindPos = position;
{
  float w = bellyW(transformed);
  transformed += objectNormal * (uBreath * w);
  float pd = distance(transformed, uPressPos);
  float pf = (1.0 - smoothstep(0.0, max(1e-4, uPressRadius), pd)) * uPressAmt * w;
  transformed -= objectNormal * (uPressDepth * pf);
}
`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform sampler2D uFurMap;
uniform float uFurShift;
uniform float uFurSheen;
uniform float uLidAmt;
uniform sampler2D uClosedMap;
uniform sampler2D uClosedMask;
uniform vec4 uEyeL;
uniform vec2 uEyeLX;
uniform vec4 uEyeR;
uniform vec2 uEyeRX;
uniform float uLidEdge;
uniform vec4 uFurPts[16];
uniform float uFurR;
uniform float uFurStripeDensity;
uniform float uFurStripeAmt;
uniform vec2 uFurGrain;
uniform float uFurGrainContrast;
varying vec3 vBindPos;
float furHash(float p) {
  return fract(sin(p * 127.1) * 43758.5453);
}
float eyeK(vec3 p, vec4 eye, vec2 xr, float lid) {
  float inX = step(xr.x, p.x) * step(p.x, xr.y);
  float inY = step(eye.w, p.y) * step(p.y, eye.z);
  float inEye = inX * inY;
  // 뜬 눈(lid=0)일 땐 눈꺼풀선이 눈 영역 위로 완전히 빠지게 → 위쪽 가는 선 방지
  float lidY = mix(eye.z + uLidEdge * 2.0, eye.w, lid);
  float cover = smoothstep(lidY - uLidEdge, lidY + uLidEdge, p.y);
  return inEye * cover * step(0.001, lid);
}
`
        )
        .replace(
          "#include <map_fragment>",
          `
#ifdef USE_MAP
  vec4 furS = texture2D( uFurMap, vMapUv );
  vec2 fdir = furS.rg * 2.0 - 1.0;
  // 만진 자리(3D) 근처만 — UV 아틀라스의 다른 조각이 같이 움찔하는 것 방지
  float near = 0.0;
  for (int i = 0; i < 16; i++) {
    vec4 fp = uFurPts[i];
    near = max(near, fp.w * (1.0 - smoothstep(uFurR * 0.5, uFurR, distance(vBindPos, fp.xyz))));
  }
  float famt = clamp(furS.b, 0.0, 1.0) * near;
  vec4 baseCol = texture2D( map, vMapUv );
  vec2 furUv = vMapUv + fdir * (uFurShift * famt);
  vec4 shCol = texture2D( map, furUv );
  // 다른 UV 조각(배경·흰 틈)을 끌어오면 구멍처럼 보임 → 색이 크게 다르면 원래 색 유지
  float same = 1.0 - smoothstep(0.08, 0.2, distance(shCol.rgb, baseCol.rgb));
  vec4 openCol = mix(baseCol, shCol, same);
  float lid = clamp(uLidAmt, 0.0, 1.0);
  float kEye = max(
    eyeK(vBindPos, uEyeL, uEyeLX, lid),
    eyeK(vBindPos, uEyeR, uEyeRX, lid)
  );
  float amt = famt * (1.0 - clamp(kEye, 0.0, 1.0));
  vec2 perp = vec2(-fdir.y, fdir.x);
  float across = dot(vMapUv, perp) * uFurStripeDensity;
  float band = step(0.5, furHash(floor(across)));
  float align = dot(fdir, uFurGrain);
  float stripeK = clamp(1.0 - align * uFurGrainContrast, 0.0, 2.0);
  float sheenK = clamp(1.0 + align * uFurGrainContrast, 0.0, 2.0);
  openCol.rgb *= 1.0 + (band * 2.0 - 1.0) * amt * uFurStripeAmt * stripeK;
  openCol.rgb *= 1.0 + align * uFurGrainContrast * amt;
  #ifdef DECODE_VIDEO_TEXTURE
  openCol = sRGBTransferEOTF( openCol );
  #endif
  vec4 closedCol = texture2D( uClosedMap, vMapUv );
  float mask = texture2D( uClosedMask, vMapUv ).r;
  // 주변 털은 거의 다 감았을 때만 바뀜 → 반쯤 감김에서 뜬 눈+감은 눈 이중상(잔상) 방지
  float k = max(kEye, smoothstep(0.8, 1.0, lid) * mask);
  vec4 sampledDiffuseColor = mix(openCol, closedCol, clamp(k, 0.0, 1.0));
  diffuseColor *= sampledDiffuseColor;
  diffuseColor.rgb += vec3( uFurSheen * amt * sheenK * (0.4 + 0.6 * band) );
#endif
`
        );
    };
    m.customProgramCacheKey = () => "chuchuBellyEyeV4";
    return m;
  }

  function syncRigPressUniforms(rig, breath) {
    if (!rig?.mats?.length) return;
    const c = cfg();
    const localR = (c.pressRadius ?? 60) / Math.max(1, scaleFit);
    const localD = (c.pressDepth ?? 6) / Math.max(1, scaleFit);
    for (const m of rig.mats) {
      const u = m?.userData?.shader?.uniforms;
      if (!u) continue;
      if (u.uPressPos) u.uPressPos.value.copy(pressLocal);
      if (u.uPressAmt) u.uPressAmt.value = pressAmt;
      if (u.uPressRadius) u.uPressRadius.value = localR;
      if (u.uPressDepth) u.uPressDepth.value = localD;
      if (u.uBreath) u.uBreath.value = breath;
      if (u.uFurMap) u.uFurMap.value = furTex;
      if (u.uFurShift) u.uFurShift.value = (c.furShiftPx ?? 14) / 512;
      if (u.uFurSheen) u.uFurSheen.value = c.furSheen ?? 0.08;
      if (u.uFurStripeDensity) u.uFurStripeDensity.value = c.furGrooveStripeDensity ?? 180;
      if (u.uFurStripeAmt) u.uFurStripeAmt.value = c.furGrooveStripeAmt ?? 0.35;
      if (u.uFurGrain) writeFurGrain(u.uFurGrain.value);
      if (u.uFurGrainContrast) u.uFurGrainContrast.value = c.furGrainContrast ?? 0.25;
      if (u.uLidAmt) u.uLidAmt.value = activePose === "base" ? lidAmt : 0;
      if (u.uClosedMap && closedMapTex) u.uClosedMap.value = closedMapTex;
      if (u.uClosedMask && closedMaskTex) u.uClosedMask.value = closedMaskTex;
    }
  }

  function ensureFurMap() {
    const n = cfg().furMapSize ?? 256;
    if (furCanvas && furCanvas.width === n) return;
    furCanvas = document.createElement("canvas");
    furCanvas.width = n;
    furCanvas.height = n;
    furCtx = furCanvas.getContext("2d", { willReadFrequently: true });
    furCtx.fillStyle = "rgb(128,128,0)";
    furCtx.fillRect(0, 0, n, n);
    if (furTex) furTex.dispose();
    furTex = new THREE.CanvasTexture(furCanvas);
    furTex.colorSpace = THREE.NoColorSpace;
    furTex.minFilter = THREE.LinearFilter;
    furTex.magFilter = THREE.LinearFilter;
    furTex.flipY = false;
    furTex.needsUpdate = true;
  }
  function clearFurMap() {
    ensureFurMap();
    furCtx.globalAlpha = 1;
    furCtx.globalCompositeOperation = "source-over";
    furCtx.fillStyle = "rgb(128,128,0)";
    furCtx.fillRect(0, 0, furCanvas.width, furCanvas.height);
    furTex.needsUpdate = true;
    lastFurUv = null;
    lastFurBoard = null;
  }
  function pushFurPt(p) {
    if (!p) return;
    const last = furPts[furPtHead === 0 ? 15 : furPtHead - 1];
    if (last.w > 0.6 && _furTmp.set(last.x, last.y, last.z).distanceTo(p) < 0.02) {
      last.w = 1;
      return;
    }
    furPts[furPtHead].set(p.x, p.y, p.z, 1);
    furPtHead = (furPtHead + 1) % 16;
  }
  function furFadeTau() {
    const c = cfg();
    // 작은 값일수록 자국이 오래 남음. 예전 1.6(시정수 1.6초)과 같은 체감이 되도록 맞춘다.
    const speed = c.furPersist ? 0.05 : Math.max(0.02, c.furRecover ?? 1.1);
    return (1.6 * 1.6) / speed;
  }
  function decayFurMap(dt) {
    const recover = furFadeTau();
    const k = Math.exp(-dt / recover);
    for (const v of furPts) v.w *= k;
    if (!furCtx || !furCanvas) return;
    const a = 1 - Math.exp(-dt / recover);
    if (a < 0.001) return;
    furCtx.globalCompositeOperation = "source-over";
    furCtx.globalAlpha = clamp(a, 0, 1);
    furCtx.fillStyle = "rgb(128,128,0)";
    furCtx.fillRect(0, 0, furCanvas.width, furCanvas.height);
    furCtx.globalAlpha = 1;
    furTex.needsUpdate = true;
  }
  function writeFurGrain(out) {
    const g = cfg().furGrainDir;
    const x = Array.isArray(g) ? Number(g[0]) : 1;
    const y = Array.isArray(g) ? Number(g[1]) : 0.3;
    const len = Math.hypot(x, y) || 1;
    // 보드 y는 아래. 털맵 fdir.y는 화면 위가 +.
    out.set(x / len, -y / len);
  }
  function toBoardPx(clientX, clientY) {
    const canvas = api.getCanvas?.();
    const dw = api.designW || 1440;
    if (!canvas) return { x: clientX, y: clientY };
    const rect = canvas.getBoundingClientRect();
    const scale = rect.width / dw || 1;
    return {
      x: (clientX - rect.left) / scale,
      y: (clientY - rect.top) / scale,
    };
  }
  function strokeFur(uv, pointerX, pointerY) {
    if (!furCtx || !uv) return;
    const board = toBoardPx(pointerX, pointerY);
    const boardX = board.x;
    const boardY = board.y;
    const c = cfg();
    const n = furCanvas.width;
    const x = uv.x * n;
    // furTex.flipY=false → 캔버스 y = uv.y (예전 1-uv.y는 위아래 뒤집힌 엉뚱한 자리에 그려서 다른 곳이 움찔했음)
    const y = uv.y * n;
    let boardDist = 0;
    if (lastFurBoard) {
      boardDist = Math.hypot(boardX - lastFurBoard.x, boardY - lastFurBoard.y);
    }
    if (!lastFurUv || boardDist < 0.5) {
      lastFurUv = { x: uv.x, y: uv.y };
      lastFurBoard = { x: boardX, y: boardY };
      return;
    }
    let du = boardX - lastFurBoard.x;
    let dv = -(boardY - lastFurBoard.y);
    const len = Math.hypot(du, dv) || 1;
    du /= len;
    dv /= len;
    let radius = c.furRadius ?? 70;
    if (c.furRadiusFromFinger !== false) {
      const finger = api.getFingerBoardPx?.() || 0;
      if (finger > 1) radius = finger * (Number(c.furRadiusMul) > 0 ? Number(c.furRadiusMul) : 1.2);
    }
    const diameter = (radius / Math.max(1, c.widthPx ?? 950)) * n;
    const dr = ((du * 0.5 + 0.5) * 255) | 0;
    const dg = ((dv * 0.5 + 0.5) * 255) | 0;
    const solid = `rgb(${dr},${dg},230)`;
    const x0 = lastFurUv.x * n;
    const y0 = lastFurUv.y * n;
    furCtx.save();
    furCtx.globalCompositeOperation = "source-over";
    furCtx.globalAlpha = 1;
    furCtx.lineCap = "round";
    furCtx.lineJoin = "round";
    furCtx.strokeStyle = solid;
    furCtx.lineWidth = Math.max(1, diameter);
    furCtx.shadowColor = solid;
    furCtx.shadowBlur = Math.max(1.5, diameter * 0.16);
    furCtx.shadowOffsetX = 0;
    furCtx.shadowOffsetY = 0;
    furCtx.beginPath();
    furCtx.moveTo(x0, y0);
    furCtx.lineTo(x, y);
    furCtx.stroke();
    furCtx.shadowBlur = 0;
    furCtx.stroke();
    furCtx.restore();
    furTex.needsUpdate = true;
    lastFurUv = { x: uv.x, y: uv.y };
    lastFurBoard = { x: boardX, y: boardY };
  }

  function ensureLoaded() {
    if (loadPromise && rigs.base && rigs.wave) return loadPromise;
    const poses = cfg().poses || {
      base: { model: cfg().model },
      wave: { model: "assets/models/chuchu-belly-pose-wave.glb" },
    };
    loadPromise = (async () => {
      ensureFurMap();
      const closedUrl = cfg().closedMap || "assets/models/chuchu-belly-v2-closed-basecolor.jpg";
      const maskUrl = cfg().closedMask || "assets/models/chuchu-belly-v2-closed-mask.png";
      const [gltfBase, gltfWave, closedTex, maskTex] = await Promise.all([
        loadOneGltf(poses.base?.model || cfg().model),
        loadOneGltf(poses.wave?.model || "assets/models/chuchu-belly-pose-wave.glb"),
        loadTex(closedUrl, true),
        loadTex(maskUrl, false),
      ]);
      closedMapTex = closedTex;
      closedMaskTex = maskTex;

      wrap = new THREE.Group();
      wrap.name = "chuchuBelly";
      yawRad = (cfg().yawDeg ?? 0) * DEG;
      pitchRad = (cfg().pitchDeg ?? 0) * DEG;
      rollRad = (cfg().rollDeg ?? 0) * DEG;
      wrap.rotation.set(pitchRad, yawRad, rollRad, "ZYX");

      const rigBase = buildRig("base", gltfBase, poses.base, true);
      rigBase.uniforms = uniforms;
      const rigWave = buildRig("wave", gltfWave, poses.wave, false);
      rigs.base = rigBase;
      rigs.wave = rigWave;
      wrap.add(rigBase.group);
      wrap.add(rigWave.group);
      setRigOpacity(rigBase, 1, false);
      setRigOpacity(rigWave, 0, false);
      rigWave.group.visible = false;

      // scaleFit: yaw 적용 후 화면(월드 X) 가로폭
      wrap.updateMatrixWorld(true);
      _box.setFromObject(wrap, true);
      const spanX = Math.max(1e-4, _box.max.x - _box.min.x);
      const targetW = cfg().widthPx ?? 950;
      // board≈world 스케일은 placeRest에서 보정; 여기선 모델 스팬→목표 px 비
      const ref = api.boardToWorld?.(0, 0, cfg().z ?? 4200);
      const ref2 = api.boardToWorld?.(targetW, 0, cfg().z ?? 4200);
      if (ref && ref2) {
        const worldPerPx = Math.abs(ref2.x - ref.x) / targetW;
        const wantWorld = targetW * worldPerPx;
        scaleFit = wantWorld / spanX;
      } else {
        scaleFit = targetW / (spanX * 60);
      }
      wrap.scale.setScalar(scaleFit);
      wrap.visible = false;
      activePose = "base";
      bindActiveRigPointers();
      return wrap;
    })();
    return loadPromise;
  }

  function beginPose(toId) {
    if (!rigs[toId] || toId === activePose) return false;
    if (poseDissolve) return false;
    const dur = triggers().dissolveSec ?? cfg().hfDissolveSec ?? 0.08;
    const from = activePose;
    poseDissolve = { from, to: toId, t: 0, dur };
    setRigOpacity(rigs[from], 1, true);
    setRigOpacity(rigs[toId], 0, true);
    rigs[toId].group.visible = true;
    for (const s of rigs[toId].springs.values()) {
      s.z.x = 0;
      s.z.v = 0;
      s.y.x = 0;
      s.y.v = 0;
      s.x.x = 0;
      s.x.v = 0;
    }
    for (const k of rigs[toId].targets.keys()) {
      rigs[toId].targets.set(k, { z: 0, y: 0, x: 0 });
    }
    return true;
  }
  function finishPoseSwap(toId) {
    const from = activePose;
    if (rigs[from]) {
      setRigOpacity(rigs[from], 0, false);
      rigs[from].group.visible = false;
    }
    activePose = toId;
    bindActiveRigPointers();
    setRigOpacity(rigs[toId], 1, false);
    poseDissolve = null;
    if (toId !== "base" && uniforms?.uLidAmt) uniforms.uLidAmt.value = 0;
  }
  function stepPoseDissolve(dt) {
    if (!poseDissolve) return;
    poseDissolve.t += dt;
    const u = clamp(poseDissolve.t / Math.max(0.01, poseDissolve.dur), 0, 1);
    setRigOpacity(rigs[poseDissolve.from], 1 - u, true);
    setRigOpacity(rigs[poseDissolve.to], u, true);
    if (u >= 1) finishPoseSwap(poseDissolve.to);
  }

  /**
   * 모델(wrap) 로컬 축 기준 회전 — 월드 Z 사용 금지.
   */
  function applyModelAxesOnRest(bone, restQ, zRad, yRad = 0, xRad = 0) {
    if (!bone?.parent || !wrap) return;
    bone.quaternion.copy(restQ);
    bone.updateMatrixWorld(true);
    bone.getWorldQuaternion(_qRestW);
    bone.parent.getWorldQuaternion(_qParent);
    wrap.getWorldQuaternion(_qWrap);
    _axisZ.set(0, 0, 1).applyQuaternion(_qWrap);
    _axisY.set(0, 1, 0).applyQuaternion(_qWrap);
    _axisX.set(1, 0, 0).applyQuaternion(_qWrap);
    _qTwistX.setFromAxisAngle(_axisX, xRad || 0);
    _qTwistY.setFromAxisAngle(_axisY, yRad || 0);
    _qTwist.setFromAxisAngle(_axisZ, zRad || 0);
    _qNewW.copy(_qTwist).multiply(_qTwistY).multiply(_qTwistX).multiply(_qRestW);
    _q.copy(_qParent).invert().multiply(_qNewW);
    bone.quaternion.copy(_q);
    bone.updateMatrixWorld(true);
  }

  function setTarget(name, zRad, yRad = 0, xRad = 0) {
    if (!name) return;
    if (name === "Bone_000") return;
    if (FACE_BANNED.has(name)) return;
    if (!targets.has(name)) return;
    if (!Number.isFinite(zRad)) zRad = 0;
    if (!Number.isFinite(yRad)) yRad = 0;
    if (!Number.isFinite(xRad)) xRad = 0;
    // 꼬리 상한 ±25°
    if (/^Tail_/.test(name)) {
      const cap = (cfg().tailSegMaxDeg ?? 25) * DEG;
      zRad = clamp(zRad, -cap, cap);
    }
    // wave 손 +방향 금지
    if (
      activePose === "wave" &&
      (name === bm("waveHandA") || name === bm("waveHandB"))
    ) {
      zRad = Math.min(0, zRad);
    }
    const t = targets.get(name) || { z: 0, y: 0, x: 0 };
    t.z = zRad;
    t.y = yRad;
    t.x = xRad;
    targets.set(name, t);
    const abs = Math.max(Math.abs(zRad), Math.abs(yRad), Math.abs(xRad));
    maxTargetAbs.set(name, Math.max(maxTargetAbs.get(name) || 0, abs));
  }
  function clearMotionTargets() {
    for (const k of targets.keys()) targets.set(k, { z: 0, y: 0, x: 0 });
  }
  function snapSpring(name, zRad, yRad = 0, xRad = 0) {
    setTarget(name, zRad, yRad, xRad);
    const spr = springs.get(name);
    if (!spr) return;
    spr.z.x = zRad;
    spr.z.v = 0;
    spr.y.x = yRad;
    spr.y.v = 0;
    spr.x.x = xRad;
    spr.x.v = 0;
  }
  function zeroSpring(spr) {
    if (!spr) return;
    spr.z.x = 0;
    spr.z.v = 0;
    spr.y.x = 0;
    spr.y.v = 0;
    spr.x.x = 0;
    spr.x.v = 0;
  }

  function enqueueWhip(count = 1, amp = 1) {
    let t0 = 0;
    if (whipQueue.length) {
      const last = whipQueue[whipQueue.length - 1];
      t0 = last.t - WHIP_DUR;
      if (t0 < 0) t0 = 0;
      t0 += cfg().tailTapGap ?? 0.2;
    }
    for (let i = 0; i < count; i++) {
      whipQueue.push({ t: -(t0 + i * (cfg().tailTapGap ?? 0.2)), amp });
    }
  }
  function driveWhipTail(dt) {
    if (cfg().tailEnabled === false) return;
    const names = [
      bm("tail0"),
      bm("tail1"),
      bm("tail2"),
      bm("tail3"),
      bm("tail4"),
      bm("tail5"),
    ].filter(Boolean);
    // 진행
    for (const w of whipQueue) w.t += dt;
    whipQueue = whipQueue.filter((w) => w.t < WHIP_DUR + 0.05);
    const ang = new Array(names.length).fill(0);
    for (const w of whipQueue) {
      for (let i = 0; i < names.length; i++) {
        const localT = w.t - i * 0.03;
        const deg = whipCurveDeg(localT) * Math.pow(1.15, i) * w.amp;
        ang[i] += deg * DEG;
      }
    }
    for (let i = 0; i < names.length; i++) {
      if (names[i]) setTarget(names[i], ang[i]);
    }
  }

  function updateLids(dt) {
    if (debugLidHold != null) {
      lidAmt = debugLidHold;
      return;
    }
    if (activePose !== "base" || hfPhase) {
      // wave / hf 중: 깜짝 눈 뜸
      if (hfPhase && activePose === "wave") {
        lidTarget = 0;
      }
    }
    // 깜빡임
    if (
      activePose === "base" &&
      !hfPhase &&
      headPetAge > 0.4 &&
      lidTarget < 0.5
    ) {
      blinkNext -= dt;
      if (blinkPhase === "idle" && blinkNext <= 0) {
        blinkPhase = "closing";
        blinkT = 0;
      }
    }
    if (blinkPhase === "closing") {
      blinkT += dt;
      const u = clamp(blinkT / (cfg().blinkClose ?? 0.07), 0, 1);
      lidAmt = Math.max(lidAmt, u);
      if (u >= 1) {
        blinkPhase = "opening";
        blinkT = 0;
      }
      return;
    }
    if (blinkPhase === "opening") {
      blinkT += dt;
      const u = clamp(blinkT / (cfg().blinkOpen ?? 0.11), 0, 1);
      lidAmt = lerp(1, lidTarget, u);
      if (u >= 1) {
        blinkPhase = "idle";
        lidAmt = lidTarget;
        const ev = cfg().blinkEvery || [2.5, 5];
        blinkNext = randRange(ev[0], ev[1]);
      }
      return;
    }
    // 목표로 보간
    const dur =
      lidTarget > lidAmt
        ? cfg().lidCloseDur ?? 0.5
        : cfg().lidOpenDur ?? 0.4;
    const step = dt / Math.max(0.05, dur);
    if (lidAmt < lidTarget) lidAmt = Math.min(lidTarget, lidAmt + step);
    else if (lidAmt > lidTarget) lidAmt = Math.max(lidTarget, lidAmt - step);
  }

  function applyHeadTargets(extrasZ = 0) {
    const idle = (cfg().idleTiltZ ?? -4) * DEG * (1 - headAmt);
    const lean =
      headPetAge < 0.35
        ? Math.sin(poseClock * 2.4) * (cfg().headLeanDeg ?? 8) * DEG
        : 0;
    const petTilt =
      lastPetMoveAge < 0.25 && activePose === "base" && !hfPhase
        ? Math.sin(poseClock * 1.6) * 4 * DEG
        : 0;
    setTarget(bm("neck"), idle + lean + petTilt + extrasZ);
    // 평소엔 고개를 화면 우하단으로 내려놓고, 만지면 듦 (Bone_030)
    if (bm("neckRoot") && bm("neckRoot") !== bm("neck")) {
      const down = 1 - headAmt;
      setTarget(
        bm("neckRoot"),
        (cfg().headDownZ ?? -22) * DEG * down,
        // 얼굴을 화면(사용자) 정면으로 — 이전 하이파이브 모델처럼 응시
        (cfg().headGazeY ?? 15) * DEG,
        (cfg().headDownX ?? 10) * DEG * down
      );
    }
    if (bm("neckMid") && bm("neckMid") !== bm("neck")) {
      setTarget(bm("neckMid"), (idle + lean + petTilt + extrasZ) * 0.45);
    }
  }

  function driveEar(dt) {
    const c = cfg();
    // 머리 쓰다듬 → 뒤로 젖힘
    if (headPetAge < 0.35) {
      earPetBlend = Math.min(1, earPetBlend + dt / (c.earPetDur ?? 0.25));
      lidTarget = c.headLid ?? 1;
    } else {
      earPetBlend = Math.max(0, earPetBlend - dt / 0.4);
    }
    if (earPetBlend > 0.01) {
      const a = (c.earPetDeg ?? 30) * DEG * earPetBlend;
      setTarget(bm("earL"), a);
      setTarget(bm("earR"), -a);
      return;
    }
    // 평소 까딱
    if (hfPhase || activePose !== "base") return;
    if (earFlickT < 0) {
      earFlickNext -= dt;
      if (earFlickNext <= 0) {
        earFlickT = 0;
        const r = Math.random();
        earFlickSide = r < 0.15 ? "both" : r < 0.55 ? "L" : "R";
        const iv = c.earFlickInterval || [2, 5];
        earFlickNext = randRange(iv[0], iv[1]);
      }
    }
    if (earFlickT >= 0) {
      earFlickT += dt;
      const u = earFlickT < 0.1 ? earFlickT / 0.1 : 1 - (earFlickT - 0.1) / 0.1;
      const a = clamp(u, 0, 1) * (c.earFlickDeg ?? 10) * DEG;
      if (earFlickSide === "L" || earFlickSide === "both") setTarget(bm("earL"), a);
      if (earFlickSide === "R" || earFlickSide === "both") setTarget(bm("earR"), -a);
      if (earFlickT >= 0.2) earFlickT = -1;
    }
  }

  function driveKnead(dt) {
    if (activePose !== "base" || hfPhase) return;
    const petting = lastPetMoveAge < 0.25 || (pointerDown && !!lastBellyBoard);
    if (!(petting || petGauge > 0.02)) return;
    const c = cfg();
    // 좌우 2번 살랑 → 앞으로 '까딱' 1번 (위트) 반복
    const sideT = c.kneadSideSec ?? 1.0;
    const tapT = c.kneadTapSec ?? 0.42;
    const cyc = sideT + tapT;
    kneadPhase = (kneadPhase + dt) % cyc;
    const a24 = (c.kneadDeg024 ?? 25) * DEG;
    const a23 = (c.kneadDeg023 ?? 15) * DEG;
    const ax = (c.kneadXDeg ?? 28) * DEG;
    let z = 0, x = 0, z23 = 0;
    if (kneadPhase < sideT) {
      const w = Math.sin((kneadPhase / sideT) * Math.PI * 4);
      z = w * a24;
      z23 = Math.sin((kneadPhase / sideT) * Math.PI * 4 - 0.5) * a23;
    } else {
      const u = (kneadPhase - sideT) / tapT;
      // 빠르게 앞으로 → 살짝 튕기며 복귀
      x = (u < 0.3 ? easeOutQuad(u / 0.3) : 1 - easeOutBack((u - 0.3) / 0.7) ) * ax;
    }
    setTarget(bm("pawFoldMid"), z, 0, x);
    setTarget(bm("pawFoldLow"), z23);
  }

  // —— 하이파이브 쑥 ——
  function startHighfive() {
    if (hfPhase || hfDone || activePose !== "base") return false;
    if (poseDissolve) return false;
    hfPhase = "enter";
    hfT = 0;
    hfArmA = 0;
    hfArmB = 0;
    hfWaveA = 0;
    hfWaveB = 0;
    return true;
  }

  /** v2: 모델 교체 없이 앞다리 중간(Bone_034·033)만 기지개처럼 쭉 뻗었다 돌아옴 */
  function stepHighfiveInPlace(dt) {
    const c = cfg();
    hfT += dt;
    const aDeg = (c.stretchMidDeg ?? 30) * DEG;
    const bDeg = (c.stretchLowDeg ?? 15) * DEG;
    const A = c.stretchBoneA || "Bone_034";
    const B = c.stretchBoneB || "Bone_033";
    const upDur = c.stretchUpDur ?? 0.4;
    const holdSec = c.stretchHoldSec ?? 0.6;
    const downDur = c.stretchDownDur ?? 0.45;
    if (hfPhase === "enter") {
      const u = easeOutQuad(clamp(hfT / upDur, 0, 1));
      snapSpring(A, aDeg * u);
      snapSpring(B, bDeg * u);
      if (hfT >= upDur) { hfPhase = "hold"; hfT = 0; }
      return;
    }
    if (hfPhase === "hold") {
      // 끝까지 한 번 더 밀어주는 미세 떨림
      const q = 1 + Math.sin(hfT * 18) * 0.04 * (1 - hfT / Math.max(0.01, holdSec));
      snapSpring(A, aDeg * q);
      snapSpring(B, bDeg * q);
      if (hfT >= holdSec) { hfPhase = "retract"; hfT = 0; }
      return;
    }
    if (hfPhase === "retract") {
      const u = easeOutQuad(clamp(hfT / downDur, 0, 1));
      snapSpring(A, aDeg * (1 - u));
      snapSpring(B, bDeg * (1 - u));
      if (hfT >= downDur) {
        hfPhase = null; hfT = 0; hfDone = true;
        snapSpring(A, 0);
        snapSpring(B, 0);
      }
    }
  }

  function stepHighfive(dt) {
    if (!hfPhase) return;
    if (cfg().hfInPlace) return stepHighfiveInPlace(dt);
    const c = cfg();
    hfT += dt;
    const enterDur = c.hfEnterDur ?? 0.2;
    const dissolve = c.hfDissolveSec ?? 0.08;
    const extendDur = c.hfExtendDur ?? 0.25;
    const holdSec = c.hfHoldSec ?? 1.2;
    const retractDur = c.hfRetractDur ?? 0.18;
    const settleDur = c.hfSettleDur ?? 0.3;
    const baseA = (c.hfBaseArmA ?? 25) * DEG;
    const baseB = (c.hfBaseArmB ?? 20) * DEG;
    const waveStartA = (c.hfWaveStartA ?? -20) * DEG;
    const waveStartB = (c.hfWaveStartB ?? -10) * DEG;

    if (hfPhase === "enter") {
      const u = easeInQuad(hfT / enterDur);
      hfArmA = baseA * u;
      hfArmB = baseB * u;
      snapSpring(bm("pawArmA"), hfArmA);
      snapSpring(bm("pawArmB"), hfArmB);
      if (hfT >= enterDur) {
        // 가장 빠른 순간 wave로
        hfPhase = "toWave";
        hfT = 0;
        beginPose("wave");
        // wave 손 시작각 예약 — finish 후 적용
        hfWaveA = waveStartA;
        hfWaveB = waveStartB;
      }
      return;
    }

    if (hfPhase === "toWave") {
      stepPoseDissolve(dt);
      // dissolve 중에도 wave 스프링에 시작각 심기
      if (rigs.wave) {
        const wa = POSE_BONE_MAPS.wave.waveHandA;
        const wb = POSE_BONE_MAPS.wave.waveHandB;
        const sprA = rigs.wave.springs.get(wa);
        const sprB = rigs.wave.springs.get(wb);
        if (sprA) {
          sprA.z.x = waveStartA;
          sprA.z.v = 0;
        }
        if (sprB) {
          sprB.z.x = waveStartB;
          sprB.z.v = 0;
        }
        rigs.wave.targets.set(wa, { z: waveStartA, y: 0, x: 0 });
        rigs.wave.targets.set(wb, { z: waveStartB, y: 0, x: 0 });
      }
      if (!poseDissolve && activePose === "wave") {
        hfPhase = "extend";
        hfT = 0;
        hfWaveA = waveStartA;
        hfWaveB = waveStartB;
        snapSpring(bm("waveHandA"), hfWaveA);
        snapSpring(bm("waveHandB"), hfWaveB);
        lidTarget = 0;
        lidAmt = 0;
      }
      return;
    }

    if (hfPhase === "extend") {
      const u = easeOutBack(hfT / extendDur);
      // easeOutBack 오버슈트는 +방향(얼굴 가림) 금지 → 0에서 컷
      hfWaveA = Math.min(0, lerp(waveStartA, 0, u));
      hfWaveB = Math.min(0, lerp(waveStartB, 0, u));
      snapSpring(bm("waveHandA"), hfWaveA);
      snapSpring(bm("waveHandB"), hfWaveB);
      if (hfT >= extendDur) {
        hfPhase = "hold";
        hfT = 0;
        waveHandPhase = 0;
        hfWaveA = 0;
        hfWaveB = 0;
      }
      return;
    }

    if (hfPhase === "hold") {
      waveHandPhase += dt * ((Math.PI * 2) / 0.45);
      const wh = Math.sin(waveHandPhase) * 0.5 + 0.5;
      setTarget(bm("waveHandA"), -12 * DEG * wh);
      setTarget(bm("waveHandB"), -15 * DEG * wh);
      // wave 중 귀 뒤로
      setTarget(bm("earL"), 30 * DEG);
      setTarget(bm("earR"), -30 * DEG);
      if (hfT >= holdSec) {
        hfPhase = "retract";
        hfT = 0;
      }
      return;
    }

    if (hfPhase === "retract") {
      const u = easeInQuad(hfT / retractDur);
      setTarget(bm("waveHandA"), lerp(0, waveStartA, u));
      setTarget(bm("waveHandB"), lerp(0, waveStartB, u));
      if (hfT >= retractDur) {
        hfPhase = "toBase";
        hfT = 0;
        beginPose("base");
        hfArmA = baseA;
        hfArmB = baseB;
      }
      return;
    }

    if (hfPhase === "toBase") {
      stepPoseDissolve(dt);
      if (rigs.base) {
        const a = POSE_BONE_MAPS.base.pawArmA;
        const b = POSE_BONE_MAPS.base.pawArmB;
        const sa = rigs.base.springs.get(a);
        const sb = rigs.base.springs.get(b);
        if (sa) {
          sa.z.x = baseA;
          sa.z.v = 0;
        }
        if (sb) {
          sb.z.x = baseB;
          sb.z.v = 0;
        }
        rigs.base.targets.set(a, { z: baseA, y: 0, x: 0 });
        rigs.base.targets.set(b, { z: baseB, y: 0, x: 0 });
      }
      if (!poseDissolve && activePose === "base") {
        hfPhase = "settle";
        hfT = 0;
        snapSpring(bm("pawArmA"), baseA);
        snapSpring(bm("pawArmB"), baseB);
        if (bellyLidGap <= 0) lidTarget = cfg().petLid ?? 0.85;
      }
      return;
    }

    if (hfPhase === "settle") {
      const u = easeOutQuad(hfT / settleDur);
      snapSpring(bm("pawArmA"), lerp(baseA, 0, u));
      snapSpring(bm("pawArmB"), lerp(baseB, 0, u));
      if (hfT >= settleDur) {
        hfPhase = null;
        hfT = 0;
        hfDone = true;
        hfArmA = 0;
        hfArmB = 0;
        snapSpring(bm("pawArmA"), 0);
        snapSpring(bm("pawArmB"), 0);
      }
    }
  }

  function updateHeadAmt(dt) {
    const petting = lastPetMoveAge < 0.2 || (pointerDown && !!lastBellyBoard);
    const awake =
      petGauge >= 0.05 || kickT >= 0 || petting || !!hfPhase ||
      (pointerDown && headPetAge < 0.5);
    if (awake) {
      headIdleAge = 0;
      headEverLifted = true;
      if (!headAnimating && headAmt < 1) {
        headFrom = headAmt;
        headTo = 1;
        headAnimT = 0;
        headAnimating = true;
      }
    } else {
      headIdleAge += dt;
      if (
        !headEverLifted &&
        headIdleAge > (cfg().headDropDelay ?? 3) &&
        !headAnimating &&
        headAmt > 0
      ) {
        headFrom = headAmt;
        headTo = 0;
        headAnimT = 0;
        headAnimating = true;
      }
    }
    if (headAnimating) {
      const dur =
        headTo > headFrom
          ? cfg().headLiftDur ?? 0.4
          : cfg().headDropDur ?? 1.2;
      headAnimT += dt;
      const u = easeInOutSmooth(clamp(headAnimT / dur, 0, 1));
      headAmt = lerp(headFrom, headTo, u);
      if (u >= 1) headAnimating = false;
    }
  }

  function driveKick(dt) {
    if (kickT < 0) return null;
    const c = cfg();
    kickT += dt;
    const interval = c.kickInterval ?? 0.22;
    const kickActiveDur = kickCount * interval;
    const settle = kickSettleDur;
    const total = kickActiveDur + settle;
    let kickHeadExtras = { x: 0, y: 0, z: 0 };

    const fold = c.kickFold ?? 0.09;
    const strike = c.kickStrike ?? 0.13;
    const kickDeg = (c.kickDeg ?? 40) * DEG;
    const kneeDeg = (c.kickKneeDeg ?? 25) * DEG;
    const earHold = (c.kickEarDeg ?? -20) * DEG;
    const tailAmp = (c.kickTailDeg ?? 20) * DEG;
    const body = (c.kickBodyDeg ?? 2) * DEG;

    if (kickT < kickActiveDur) {
      setTarget(bm("earL"), -earHold);
      setTarget(bm("earR"), earHold);
      const kickIdx = Math.floor(kickT / interval);
      const local = kickT - kickIdx * interval;
      let lift = 0;
      let knee = 0;
      if (local < fold) {
        const u = local / fold;
        lift = -kickDeg * 0.35 * u;
        knee = kneeDeg * u;
      } else if (local < fold + strike) {
        const u = (local - fold) / strike;
        lift = lerp(-kickDeg * 0.35, kickDeg, easeOutQuad(u));
        knee = lerp(kneeDeg, 0, u);
      } else {
        const u = (local - fold - strike) / Math.max(0.01, interval - fold - strike);
        lift = lerp(kickDeg, 0, easeInQuad(u));
      }
      setTarget(bm("hindLift"), lift);
      setTarget(bm("hindLiftKnee"), knee);
      // 반대쪽
      const side = kickIdx % 2 === 0 ? 1 : -1;
      setTarget(bm("hindSide"), side * kickDeg * 0.35);
      setTarget(bm("hipUp"), body * Math.sin((kickT / interval) * Math.PI));
      if (api.boardToWorld) {
        const bobPx = (c.kickWrapBobPx ?? 3) * Math.sin((kickT / interval) * Math.PI);
        const a = api.boardToWorld(0, 0, 0);
        const b = api.boardToWorld(0, bobPx, 0);
        wrapBobY = (b?.y ?? 0) - (a?.y ?? 0);
      }
      const pair = Math.floor(kickIdx / 1);
      const pairT = kickT - pair * interval;
      const pu = clamp(pairT / interval, 0, 1);
      const tw = Math.sin(pu * Math.PI);
      const tSign = pair % 2 === 0 ? 1 : -1;
      setTarget(bm("tail1"), tSign * tailAmp * tw);
      setTarget(bm("tail2"), -tSign * tailAmp * tw * 0.85);
      kickHeadExtras.z = (c.kickHeadDeg ?? 18) * DEG * 0.3;
    } else {
      wrapBobY = 0;
      const su = clamp((kickT - kickActiveDur) / Math.max(0.05, settle), 0, 1);
      if (su >= 1 || kickT >= total) {
        kickT = -1;
        petGauge = 0;
        petCooldown = c.cooldown ?? 2;
        clearMotionTargets();
        wrapBobY = 0;
        lidTarget = 0;
      }
    }
    return kickHeadExtras;
  }

  function driveReactions(dt) {
    const c = cfg();
    clearMotionTargets();
    updateHeadAmt(dt);
    updateLids(dt);

    const bp = c.breathPeriod || [3, 2];
    const period = lerp(bp[0], bp[1], clamp(petGauge / 0.4, 0, 1));
    breathPhase += dt * ((Math.PI * 2) / Math.max(0.2, period));
    const breathAmp =
      (c.breathAmp ?? 0.012) * (0.55 + 0.45 * clamp(petGauge / 0.4, 0, 1));
    const breath = Math.sin(breathPhase) * breathAmp;

    const petting = lastPetMoveAge < 0.25 || (pointerDown && !!lastBellyBoard);

    // 하이파이브 우선
    if (hfPhase) {
      stepHighfive(dt);
      if (activePose === "wave" && (hfPhase === "hold" || hfPhase === "extend" || hfPhase === "retract")) {
        // already set in stepHighfive
      }
      applyHeadTargets(0);
      driveWhipTail(dt);
      return breath;
    }

    // dissolve only (non-hf)
    stepPoseDissolve(dt);

    if (activePose === "wave") {
      // 혹시 남아있으면 기본 복귀
      if (!poseDissolve) beginPose("base");
      return breath;
    }

    // 꼬리
    if (petting || petGauge > 0.02) {
      whipPetNext -= dt;
      if (whipPetNext <= 0 && whipQueue.length === 0) {
        const amp = 1 + clamp(petGauge, 0, 1) * ((c.tailAmpScale ?? 1.5) - 1);
        const n = Math.random() < 0.45 ? 2 : 1;
        enqueueWhip(n, amp);
        const iv = c.tailPetInterval || [0.6, 1.4];
        const minG = c.tailPetIntervalMin ?? 0.5;
        const gap = lerp(iv[1], Math.max(minG, iv[0]), clamp(petGauge, 0, 1));
        whipPetNext = gap;
      }
    } else {
      whipIdleNext -= dt;
      if (whipIdleNext <= 0 && whipQueue.length === 0 && idleTipHold < 0) {
        const tip = bm("tail5") || bm("tail3");
        idleTipAng =
          (c.tailIdleTipDeg ?? 10) * DEG * (Math.random() < 0.5 ? 1 : -1);
        idleTipName = tip;
        idleTipHold = 0.1;
        const iv = c.tailIdleInterval || [2, 4];
        whipIdleNext = randRange(iv[0], iv[1]);
      }
    }
    driveWhipTail(dt);
    if (idleTipHold >= 0 && idleTipName) {
      idleTipHold -= dt;
      setTarget(idleTipName, idleTipHold > 0 ? idleTipAng : 0);
      if (idleTipHold <= 0) {
        idleTipHold = -1;
        idleTipName = null;
      }
    }

    driveKnead(dt);
    driveEar(dt);

    let kickExtras = null;
    if (kickT >= 0) kickExtras = driveKick(dt);

    applyHeadTargets(kickExtras?.z || 0);

    if (debugHold) {
      for (const [n, a] of debugHold) {
        setTarget(n, a.z || 0, a.y || 0, a.x || 0);
      }
    }
    return breath;
  }

  function angleCapRad(name) {
    if (name === "Bone_000") return 0;
    if (FACE_BANNED.has(name)) return 0;
    if (/^Tail_/.test(name)) return (cfg().tailSegMaxDeg ?? 25) * DEG;
    const mul = cfg().angleClampMul ?? 1.15;
    const fromTarget = Math.max(
      Math.abs(targets.get(name)?.z || 0),
      maxTargetAbs.get(name) || 0
    );
    return Math.max(fromTarget * mul, 8 * DEG);
  }

  function stepBones(dt) {
    const c = cfg();
    const dtMax = c.dtMax ?? 1 / 30;
    const rawDt = Math.max(0, dt);
    const snapped = rawDt > dtMax * 3;
    const useDt = snapped ? 0 : Math.min(rawDt, dtMax);
    const kicking = kickT >= 0 && kickT < kickCount * (c.kickInterval ?? 0.22);
    const stiff = kicking
      ? c.kickSpringStiffness ?? 800
      : c.springStiffness ?? 450;

    for (const [name, spr] of springs) {
      if (FACE_BANNED.has(name) || name === "Bone_000") {
        zeroSpring(spr);
        const bone = bonesByName.get(name);
        const rest = restLocal.get(name);
        if (bone && rest) bone.quaternion.copy(rest);
        continue;
      }
      const t = targets.get(name) || { z: 0, y: 0, x: 0 };
      if (snapped) {
        spr.z.x = t.z;
        spr.z.v = 0;
        spr.y.x = t.y || 0;
        spr.y.v = 0;
        spr.x.x = t.x || 0;
        spr.x.v = 0;
      } else {
        springStepCritical(spr.z, t.z, useDt, {
          stiffness: stiff,
          substep: c.substep,
        });
        springStepCritical(spr.y, t.y || 0, useDt, {
          stiffness: stiff,
          substep: c.substep,
        });
        springStepCritical(spr.x, t.x || 0, useDt, {
          stiffness: stiff,
          substep: c.substep,
        });
      }
      const bone = bonesByName.get(name);
      const rest = restLocal.get(name);
      if (!bone || !rest) continue;
      const cap = angleCapRad(name);
      spr.z.x = clamp(spr.z.x, -cap, cap);
      spr.y.x = clamp(spr.y.x, -cap, cap);
      spr.x.x = clamp(spr.x.x, -cap, cap);
      applyModelAxesOnRest(bone, rest, spr.z.x, spr.y.x, spr.x.x);
    }
    if (skeleton) skeleton.update();
    refreshSkinnedBounds();
  }

  function boneMeshLocal(name, out) {
    const bone = bonesByName.get(name);
    if (!bone || !mesh) return null;
    bone.getWorldPosition(out);
    mesh.worldToLocal(out);
    return out;
  }
  function refreshSkinnedBounds() {
    if (!mesh) return;
    if (skeleton) skeleton.update();
    mesh.updateMatrixWorld(true);
    if (typeof mesh.computeBoundingSphere === "function") mesh.computeBoundingSphere();
    if (typeof mesh.computeBoundingBox === "function") mesh.computeBoundingBox();
  }

  function placeRest() {
    if (!wrap || !api.boardToWorld) return;
    const designW = api.designW || 1440;
    const designH = api.designH || 1024;
    const boardX = cfg().boardX ?? designW * 0.5;
    const z = cfg().z ?? 4200;
    let boardY = cfg().boardY ?? designH * 0.42;
    const earAlignY =
      cfg().earAlignBoardY ?? api.getEarAlignBoardY?.() ?? 210;
    let w = api.boardToWorld(boardX, boardY, z);
    wrap.position.set(w.x, w.y, w.z);
    wrap.rotation.set(pitchRad, yawRad, rollRad, "ZYX");
    wrap.scale.setScalar(scaleFit);
    wrap.updateMatrixWorld(true);
    if (skeleton) skeleton.update();

    const tipNames = [BONE_MAP.earLTip, BONE_MAP.earRTip, BONE_MAP.earL, BONE_MAP.earR];
    let tipBoardY = null;
    for (const nm of tipNames) {
      const bone = bonesByName.get(nm);
      if (!bone || !api.worldToBoard) continue;
      bone.getWorldPosition(_v);
      const b = api.worldToBoard(_v.x, _v.y, _v.z);
      if (!b || !Number.isFinite(b.y)) continue;
      tipBoardY = tipBoardY == null ? b.y : Math.min(tipBoardY, b.y);
    }
    if (tipBoardY != null && Number.isFinite(earAlignY)) {
      boardY += earAlignY - tipBoardY;
      boardY -= cfg().liftBoardPx ?? 0;
      w = api.boardToWorld(boardX, boardY, z);
      wrap.position.set(w.x, w.y, w.z);
      wrap.updateMatrixWorld(true);
    }
    baseY = wrap.position.y;
    const wFrom = api.boardToWorld(boardX, designH + 80, z);
    appearFromY = wFrom?.y ?? baseY - 200;
  }

  function syncBellyUniformsFromBones() {
    if (!uniforms || !mesh) return;
    const a = boneMeshLocal(BONE_MAP.chest, _hipL);
    const b = boneMeshLocal(BONE_MAP.chest2 || BONE_MAP.chest, _chestL);
    if (!a || !b) return;
    const minX = Math.min(a.x, b.x) - 0.08;
    const maxX = Math.max(a.x, b.x) + 0.08;
    const midY = (a.y + b.y) * 0.5;
    const half = cfg().bellyHalfWidth ?? 0.42;
    uniforms.uBellyMinX.value = minX;
    uniforms.uBellyMaxX.value = maxX;
    uniforms.uBellyMinY.value = midY - half;
    uniforms.uBellyMaxY.value = midY + half;
  }

  function clientToNdc(clientX, clientY) {
    const canvas = api.getCanvas?.();
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!(rect.width > 1 && rect.height > 1)) return null;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    return ndc;
  }
  function hitMesh(clientX, clientY) {
    const cam = api.getCamera?.();
    if (!cam || !mesh || !clientToNdc(clientX, clientY)) return null;
    refreshSkinnedBounds();
    raycaster.setFromCamera(ndc, cam);
    const hits = raycaster.intersectObject(mesh, true);
    if (!hits.length) return null;
    const h = hits[0];
    mesh.worldToLocal(_v.copy(h.point));
    let normalWorld = null;
    if (h.face?.normal) {
      normalWorld = _n
        .copy(h.face.normal)
        .transformDirection(mesh.matrixWorld)
        .normalize()
        .clone();
    }
    return {
      point: _v.clone(),
      world: h.point.clone(),
      normalWorld,
      face: h.face,
      uv: h.uv ? { x: h.uv.x, y: h.uv.y } : null,
    };
  }
  /** 맞은 면의 지배 뼈 이름 — 스킨 가중치 기준(뼈 위치 거리 판정 대신) */
  const BELLY_DOM_TAIL4 = new Set(["Bone_002","Bone_003","Bone_004","Bone_005","Bone_016","Bone_018","Bone_019","Bone_020","Bone_021","Bone_022","Bone_023"]);
  const HEAD_TAIL4 = new Set(["Bone_025","Bone_026","Bone_027","Bone_028","Bone_036","Bone_038","Bone_042","Bone_043","Bone_044","Bone_045","Bone_046","Bone_047"]);
  const BELLY_DOM = {
    base: new Set(["Bone_000","Bone_001","Bone_002","Bone_003","Bone_008","Bone_013","Bone_025","Bone_014","Bone_015","Bone_016","Bone_017","Bone_018","Bone_019","Bone_020"]),
    wave: new Set(["Bone_000","Bone_001","Bone_002","Bone_012","Bone_013","Bone_014","Bone_015"]),
  };
  function isHeadBoneName(nm) {
    if (activePose === "wave") return ["Bone_018","Bone_017","Bone_016","Ear_L","Ear_R"].includes(nm);
    if (RIG_IS_TAIL4) return HEAD_TAIL4.has(nm);
    const n = parseInt(String(nm).slice(5), 10);
    return /^Bone_\d+$/.test(nm) && (n >= 27 && n <= 30 || n >= 37 && n <= 65);
  }
  function domBoneOfFace(face) {
    if (!face || !mesh?.geometry || !mesh.skeleton) return null;
    const si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight;
    if (!si || !sw) return null;
    const acc = new Map();
    for (const vi of [face.a, face.b, face.c]) {
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(vi, k);
        if (w <= 0) continue;
        const b = si.getComponent(vi, k);
        acc.set(b, (acc.get(b) || 0) + w);
      }
    }
    let best = -1, bw = -1;
    for (const [b, w] of acc) if (w > bw) { bw = w; best = b; }
    return mesh.skeleton.bones[best]?.name || null;
  }
  function isBellyHit(hit) {
    if (!hit || !mesh) return false;
    const nm = domBoneOfFace(hit.face);
    if (!nm) return false;
    if (activePose === "base" && RIG_IS_TAIL4) return BELLY_DOM_TAIL4.has(nm);
    return (BELLY_DOM[activePose] || BELLY_DOM.base).has(nm);
  }
  function isHeadHit(hit) {
    if (!hit || !mesh) return false;
    const nm = domBoneOfFace(hit.face);
    return !!nm && isHeadBoneName(nm);
  }
  function hitBelly(clientX, clientY) {
    const hit = hitMesh(clientX, clientY);
    if (!hit || !isBellyHit(hit)) return null;
    return hit;
  }
  function hitHead(clientX, clientY) {
    const hit = hitMesh(clientX, clientY);
    if (!hit || !isHeadHit(hit)) return null;
    return hit;
  }
  function debugHitAt(clientX, clientY) {
    const hit = hitMesh(clientX, clientY);
    if (!hit) return { mesh: false };
    return {
      mesh: true,
      belly: isBellyHit(hit),
      head: isHeadHit(hit),
      dom: domBoneOfFace(hit.face),
      local: [+hit.point.x.toFixed(3), +hit.point.y.toFixed(3), +hit.point.z.toFixed(3)],
    };
  }

  function onFirstBellyTouch() {
    if (firstTouchDone) return;
    firstTouchDone = true;
    if (bellyLidGap <= 0) lidTarget = cfg().petLid ?? 0.85;
    enqueueWhip(cfg().tailFirstTapCount ?? 3, 1);
  }

  function bindPointer(on) {
    const canvas = api.getCanvas?.();
    if (!canvas) return;
    const opts = { passive: false };
    if (on) {
      // 캔버스는 pointer-events:none → window에서 받음(v1과 동일)
      window.addEventListener("pointerdown", onPointer, opts);
      window.addEventListener("pointermove", onPointer, opts);
      window.addEventListener("pointerup", onPointer, opts);
      window.addEventListener("pointercancel", onPointer, opts);
    } else {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerup", onPointer);
      window.removeEventListener("pointercancel", onPointer);
    }
  }

  function onPointer(e) {
    if (!active || phase === "exit") return;
    const type = e.type;
    if (type === "pointerdown") {
      if (phase !== "live") return;
      const body = hitMesh(e.clientX, e.clientY);
      if (!body) {
        downOutside = true;
        pointerDown = false;
        lastBellyBoard = null;
        return;
      }
      downOutside = false;
      pointerDown = true;
      if (isBellyHit(body)) {
        pressLocal.copy(body.point);
        pressAmt = 1;
        lastBellyBoard = { x: e.clientX, y: e.clientY };
        onFirstBellyTouch();
        if (!hfPhase && activePose === "base") {
          if (bellyLidGap <= 0) lidTarget = cfg().petLid ?? 0.85;
        }
        if (body.uv) {
          lastFurUv = { x: body.uv.x, y: body.uv.y };
          const b = toBoardPx(e.clientX, e.clientY);
          lastFurBoard = { x: b.x, y: b.y };
        }
      } else if (isHeadHit(body)) {
        pressLocal.copy(body.point);
        pressAmt = 0.4;
        headPetAge = 0;
        lastBellyBoard = null;
      } else {
        lastBellyBoard = null;
      }
      e.preventDefault?.();
    } else if (type === "pointerup" || type === "pointercancel") {
      const wasOutside = downOutside;
      downOutside = false;
      pointerDown = false;
      lastBellyBoard = null;
      lastFurUv = null;
      lastFurBoard = null;
      // 머리 쓰다듬다 뗐을 때만 바로 뜸. 배는 손 뗀 뒤 1초 지나야 뜸(step에서)
      if (!hfPhase && activePose === "base" && headPetAge < 0.5) {
        lidTarget = 0;
      }
      if (wasOutside && phase === "live" && phaseT > 0.2) {
        const body = hitMesh(e.clientX, e.clientY);
        if (!body) beginExit();
      }
    } else if (type === "pointermove") {
      const hit = hitBelly(e.clientX, e.clientY);
      const head = !hit ? hitHead(e.clientX, e.clientY) : null;
      if (hit) {
        pressLocal.copy(hit.point);
        pressAmt = Math.max(pressAmt, pointerDown ? 1 : 0.55);
        if (lastBellyBoard && petCooldown <= 0 && kickT < 0 && !kickStarted && !hfPhase) {
          const dist = Math.hypot(
            e.clientX - lastBellyBoard.x,
            e.clientY - lastBellyBoard.y
          );
          if (dist > 0.5) {
            const prev = petGauge;
            petGauge = clamp(petGauge + dist * (cfg().petGainPerPx ?? 0.0024), 0, 1);
            lastPetMoveAge = 0;
            if (prev < 0.01 && petGauge >= 0.01) onFirstBellyTouch();
          }
        }
        if (hit.uv && (pointerDown || pressAmt > 0.4)) {
          pushFurPt(hit.point);
          strokeFur(hit.uv, e.clientX, e.clientY);
        }
        // 클릭 없이 문지르기만 해도 반응
        lastBellyBoard = { x: e.clientX, y: e.clientY };
      } else if (head) {
        pressLocal.copy(head.point);
        pressAmt = Math.max(pressAmt, 0.35);
        // 머리 위를 스치기만 해선 안 나옴 — 일정 거리 이상 문질러야 귀 젖힘·눈 감음
        if (lastHeadBoard) {
          headRubAcc += Math.hypot(e.clientX - lastHeadBoard.x, e.clientY - lastHeadBoard.y);
        }
        lastHeadBoard = { x: e.clientX, y: e.clientY };
        headHoverAge = 0;
        if (pointerDown || headRubAcc > (cfg().headRubPx ?? 600)) headPetAge = 0;
        lastBellyBoard = null;
      }
    }
  }

  async function appear() {
    if (cfg().enabled === false) return;
    if (active && phase === "exit") {
      phase = "appear";
      phaseT = 0;
      bindPointer(true);
      api.onBellyAppear?.();
      return new Promise((r) => {
        appearResolve = r;
      });
    }
    if (active && (phase === "live" || phase === "appear")) return;
    await ensureLoaded();
    const parent = api.getFrontRoot?.() || api.getSceneFront?.();
    if (!wrap || !parent) return;
    if (!wrap.parent) parent.add(wrap);
    for (const [name, bone] of bonesByName) {
      const r = restLocal.get(name);
      if (r) bone.quaternion.copy(r);
    }
    if (skeleton) skeleton.update();
    placeRest();
    active = true;
    phase = "appear";
    phaseT = 0;
    petGauge = 0;
    petCooldown = 0;
    headEverLifted = false;
    headAmt = 0;
    kickT = -1;
    kickStarted = false;
    hfPhase = null;
    hfDone = false;
    firstTouchDone = false;
    lidAmt = 0;
    lidTarget = 0;
    pressAmt = 0;
    downOutside = false;
    lastBellyBoard = null;
    clearFurMap();
    clearMotionTargets();
    wrap.visible = true;
    wrap.position.y = appearFromY;
    wrap.scale.setScalar(scaleFit * 0.92);
    bindPointer(true);
    syncBellyUniformsFromBones();
    api.onBellyAppear?.();
    return new Promise((r) => {
      appearResolve = r;
    });
  }
  function beginExit() {
    if (!active) return;
    if (phase === "exit" || phase === "idle") return;
    phase = "exit";
    phaseT = 0;
    bindPointer(false);
    pointerDown = false;
    downOutside = false;
    lastBellyBoard = null;
    api.onBellyExitStart?.();
  }
  function finishExit() {
    active = false;
    phase = "idle";
    if (wrap) wrap.visible = false;
    bindPointer(false);
    clearMotionTargets();
    if (appearResolve) {
      appearResolve();
      appearResolve = null;
    }
    clearFurMap();
    api.onBellyExit?.();
  }

  function step(dt) {
    if (!active || !wrap) return;
    phaseT += dt;
    poseClock += dt;
    headPetAge += dt;
    const c = cfg();

    if (phase === "appear") {
      const dur = c.appearDur ?? 0.4;
      const u = clamp(phaseT / dur, 0, 1);
      const e = easeOutBack(u);
      wrap.position.y = lerp(appearFromY, baseY, e);
      const squish =
        u < 0.7 ? lerp(0.92, 1.04, u / 0.7) : lerp(1.04, 1, (u - 0.7) / 0.3);
      wrap.scale.setScalar(scaleFit * squish);
      wrap.rotation.set(pitchRad, yawRad, rollRad, "ZYX");
      if (u >= 1) {
        phase = "live";
        phaseT = 0;
        wrap.scale.setScalar(scaleFit);
        wrap.position.y = baseY;
        if (appearResolve) {
          appearResolve();
          appearResolve = null;
        }
      }
    } else if (phase === "exit") {
      const dur = c.exitDur ?? 0.35;
      const u = clamp(phaseT / dur, 0, 1);
      const e = u * u;
      wrap.position.y = lerp(baseY, appearFromY, e);
      wrap.scale.setScalar(scaleFit * lerp(1, 0.9, e));
      if (u >= 1) finishExit();
      return;
    }
    if (phase !== "live" && phase !== "appear") return;

    lastPetMoveAge += dt;
    // 머리 문지름 누적은 머리에서 벗어나면 빠르게 식음
    headRubAcc = Math.max(0, headRubAcc - dt * (cfg().headRubDecay ?? 500));
    headHoverAge += dt;
    if (headHoverAge > 0.25) lastHeadBoard = null;
    if (
      !pointerDown && !hfPhase && activePose === "base" &&
      lastPetMoveAge > (cfg().lidReopenAfter ?? 0.3) && headPetAge > 0.5 && lidTarget > 0 && debugLidHold == null
    ) {
      lidTarget = 0;
    }
    // 배 쓰다듬는 중 눈 감김은 최대 lidBellyMaxSec까지만, 그 뒤엔 뜨고 lidBellyGapSec 지나야 다시 감음
    if (activePose === "base" && !hfPhase && headPetAge > 0.5 && debugLidHold == null) {
      if (lidTarget > 0.5) {
        bellyLidT += dt;
        if (bellyLidT > (cfg().lidBellyMaxSec ?? 1.2)) {
          lidTarget = 0;
          bellyLidT = 0;
          bellyLidGap = cfg().lidBellyGapSec ?? 2.5;
        }
      } else {
        bellyLidT = 0;
        if (bellyLidGap > 0) bellyLidGap -= dt;
      }
    }
    if (petCooldown > 0) {
      petCooldown = Math.max(0, petCooldown - dt);
      petGauge = 0;
      if (petCooldown <= 0) {
        kickStarted = false;
        hfDone = false;
        firstTouchDone = false;
      }
    } else if (kickT < 0 && !hfPhase && lastPetMoveAge > 0.12) {
      petGauge = Math.max(0, petGauge - (c.petDecay ?? 0.22) * dt);
    }

    // 하이파이브 @ 0.5
    const th = triggers().highfive?.gaugeMin ?? 0.5;
    if (
      !hfDone &&
      !hfPhase &&
      !poseDissolve &&
      kickT < 0 &&
      petCooldown <= 0 &&
      petGauge >= th &&
      activePose === "base"
    ) {
      startHighfive();
    }

    // 발차기 @ 1
    if (
      kickT < 0 &&
      !kickStarted &&
      !hfPhase &&
      petCooldown <= 0 &&
      petGauge >= 0.99 &&
      activePose === "base"
    ) {
      kickT = 0;
      kickStarted = true;
      const kc = c.kickCount || [4, 5];
      kickCount =
        kc[0] + Math.floor(Math.random() * (Math.max(kc[0], kc[1]) - kc[0] + 1));
      kickSettleDur = c.kickSettle ?? 0.5;
      kickPhaseDur = kickCount * (c.kickInterval ?? 0.22);
      for (const n of ANGLE_TRACK) zeroSpring(springs.get(n));
    }

    decayFurMap(dt);
    const breath = driveReactions(dt);
    stepBones(dt);

    if (phase === "live" && wrap) {
      wrap.position.y = baseY + wrapBobY + headBobY;
      wrap.rotation.set(pitchRad, yawRad, rollRad, "ZYX");
    }
    if (!pointerDown) pressAmt = Math.max(0, pressAmt - dt * 3.2);

    if (uniforms) {
      syncBellyUniformsFromBones();
      const localR = (c.pressRadius ?? 60) / Math.max(1, scaleFit);
      const localD = (c.pressDepth ?? 6) / Math.max(1, scaleFit);
      uniforms.uPressPos.value.copy(pressLocal);
      uniforms.uPressAmt.value = pressAmt;
      uniforms.uPressRadius.value = localR;
      uniforms.uPressDepth.value = localD;
      uniforms.uBreath.value = breath;
      if (uniforms.uFurMap) uniforms.uFurMap.value = furTex;
      if (uniforms.uFurShift) uniforms.uFurShift.value = (c.furShiftPx ?? 14) / 512;
      if (uniforms.uFurSheen) uniforms.uFurSheen.value = c.furSheen ?? 0.08;
      if (uniforms.uFurStripeDensity)
        uniforms.uFurStripeDensity.value = c.furGrooveStripeDensity ?? 180;
      if (uniforms.uFurStripeAmt)
        uniforms.uFurStripeAmt.value = c.furGrooveStripeAmt ?? 0.35;
      if (uniforms.uFurGrain) writeFurGrain(uniforms.uFurGrain.value);
      if (uniforms.uFurGrainContrast)
        uniforms.uFurGrainContrast.value = c.furGrainContrast ?? 0.25;
      if (uniforms.uLidAmt) {
        uniforms.uLidAmt.value = activePose === "base" ? lidAmt : 0;
      }
      if (uniforms.uClosedMap && closedMapTex) uniforms.uClosedMap.value = closedMapTex;
      if (uniforms.uClosedMask && closedMaskTex)
        uniforms.uClosedMask.value = closedMaskTex;
    }
    for (const id of Object.keys(rigs)) {
      const r = rigs[id];
      if (!r?.group?.visible) continue;
      if (id === "base" && uniforms) continue;
      syncRigPressUniforms(r, breath);
    }
  }

  function getScreenCenter() {
    const cam = api.getCamera?.();
    const canvas = api.getCanvas?.();
    if (!wrap || !cam || !canvas) return null;
    wrap.updateMatrixWorld(true);
    const hip = bonesByName.get(BONE_MAP.chest);
    const chest = bonesByName.get(BONE_MAP.chest2 || BONE_MAP.chest);
    if (hip && chest) {
      hip.getWorldPosition(_v);
      chest.getWorldPosition(_v2);
      _v.lerp(_v2, 0.5);
    } else {
      _v.set(0, 0, 0).applyMatrix4(wrap.matrixWorld);
    }
    _v.project(cam);
    const rect = canvas.getBoundingClientRect();
    return {
      x: _v.x * 0.5 * rect.width + rect.width * 0.5 + rect.left,
      y: -_v.y * 0.5 * rect.height + rect.height * 0.5 + rect.top,
    };
  }

  function getState() {
    refreshSkinnedBounds();
    const angles = {};
    for (const n of ANGLE_TRACK) {
      const spr = springs.get(n);
      angles[n] = spr ? +((Math.abs(spr.z.x) / DEG)).toFixed(2) : 0;
      if (spr?.z) {
        angles[n + "_z"] = +(spr.z.x / DEG).toFixed(2);
      }
    }
    return {
      active,
      phase,
      pose: activePose,
      hfPhase,
      hfDone,
      poseDissolving: !!poseDissolve,
      petGauge: +petGauge.toFixed(3),
      petCooldown: +petCooldown.toFixed(3),
      kicking: kickT >= 0,
      kickStarted,
      headAmt: +headAmt.toFixed(3),
      furPts: furPts.filter((v) => v.w > 0.05).map((v) => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2), +v.w.toFixed(2)]),
      lidAmt: +lidAmt.toFixed(3),
      lidTarget: +lidTarget.toFixed(3),
      pressAmt: +pressAmt.toFixed(3),
      model: cfg().model,
      yawDeg: cfg().yawDeg ?? 25,
      boneCount: bonesByName.size,
      hasTail: bonesByName.has("Tail_0"),
      hasTail5: bonesByName.has("Tail_5"),
      screen: getScreenCenter(),
      boneAnglesDeg: angles,
      hfArmA: +((hfArmA / DEG) || 0).toFixed(2),
      hfArmB: +((hfArmB / DEG) || 0).toFixed(2),
      hfWaveA: +((hfWaveA / DEG) || 0).toFixed(2),
      hfWaveB: +((hfWaveB / DEG) || 0).toFixed(2),
    };
  }

  function debugSnapBoneZ(name, deg) {
    if (deg == null || Number.isNaN(deg)) {
      debugHold = null;
      return true;
    }
    debugHold = new Map([[name, { z: deg * DEG, y: 0, x: 0 }]]);
    snapSpring(name, deg * DEG);
    const bone = bonesByName.get(name);
    const rest = restLocal.get(name);
    const spr = springs.get(name);
    if (bone && rest && spr) applyModelAxesOnRest(bone, rest, spr.z.x, 0, 0);
    if (skeleton) skeleton.update();
    return true;
  }

  function debugShowOverlap(on) {
    if (!wrap) return;
    for (const id of ["base", "wave"]) {
      const r = rigs[id];
      if (!r) continue;
      if (on) {
        r.group.visible = true;
        setRigOpacity(r, 0.45, true);
      } else {
        const show = id === activePose;
        setRigOpacity(r, show ? 1 : 0, false);
        r.group.visible = show;
      }
    }
  }

  function debugForcePose(id) {
    if (id === "wave") {
      hfDone = false;
      return startHighfive();
    }
    if (id === "base" && activePose !== "base") {
      hfPhase = null;
      return beginPose("base");
    }
    return false;
  }

  function onExitKey(e) {
    if (!active) return;
    const keys = cfg().exitKeys || ["Escape"];
    if (!keys.includes(e.key) && !keys.includes(e.code)) return;
    const tag = (e.target?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || e.target?.isContentEditable) return;
    e.preventDefault();
    e.stopPropagation();
    if (phase === "appear" || phase === "live") beginExit();
  }
  window.addEventListener("keydown", onExitKey, true);

  function destroy() {
    bindPointer(false);
    window.removeEventListener("keydown", onExitKey, true);
    if (wrap?.parent) wrap.parent.remove(wrap);
    active = false;
  }

  return {
    appear,
    beginExit,
    step,
    getState,
    isActive: () => active,
    isLive: () => active && phase === "live",
    ensureLoaded,
    debugSetGauge: (g) => {
      petGauge = clamp(g, 0, 1);
    },
    debugForcePose,
    debugShowOverlap,
    debugSetLid: (v) => {
      if (v == null || Number.isNaN(v)) {
        debugLidHold = null;
        return;
      }
      debugLidHold = clamp(v, 0, 1);
      lidAmt = debugLidHold;
      lidTarget = debugLidHold;
    },
    debugResetPeaks: () => peakAbsDeg.clear(),
    debugSnapBoneZ,
    getBoneScreen: (name) => {
      const cam = api.getCamera?.();
      const canvas = api.getCanvas?.();
      const bone = bonesByName.get(name);
      if (!bone || !cam || !canvas) return null;
      bone.getWorldPosition(_v);
      _v.project(cam);
      const rect = canvas.getBoundingClientRect();
      return {
        x: _v.x * 0.5 * rect.width + rect.width * 0.5 + rect.left,
        y: -_v.y * 0.5 * rect.height + rect.height * 0.5 + rect.top,
      };
    },
    hitBellyAt: (x, y) => !!hitBelly(x, y),
    debugHitAt,
    destroy,
  };
}
