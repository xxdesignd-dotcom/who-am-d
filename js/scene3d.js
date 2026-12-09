/**
 * Three.js 씬 — 정면 직교 카메라, 정적 배치.
 * 유리 transmission에는 뒤 장면만 들어감(앞 오브젝트는 별도 패스로 위에 그림).
 */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clone as skeletonClone } from "three/addons/utils/SkeletonUtils.js";
import { ConvexGeometry } from "three/addons/geometries/ConvexGeometry.js";
import { SimplifyModifier } from "three/addons/modifiers/SimplifyModifier.js";
import {
  DESIGN,
  OBJECTS,
  PUPILS,
  GLASS_EYES,
  GLASS_BG,
  TITLE_3D,
  OBJECT_ENV,
  FLOAT,
  SPIN,
  SNOW,
  HAND_POP,
  CHUCHU_ANIM,
  DRAG,
  INSERT,
  WATER,
  DRAG_WAIT,
  NATORI_MUSIC,
  CHUCHU_BELLY,
  HAND_LINK,
  HTML_LAYOUT,
  INSERT_BADGE,
  SCROLL,
  loadReport,
} from "./layout.js?v=furGroove2";
import {
  ALIGN_PRESERVED_OBJECTS,
  ALIGN_PRESERVED_EYES,
  PNG_GUIDE_SLOTS,
} from "./alignPreserved.js?v=alignTune7e";
import { createWaterFx } from "./waterFx.js?v=furGroove2";
import { createNatoriHearts } from "./natoriHearts.js?v=furGroove2";
import { createChuchuBelly } from "./chuchuBelly.js?v=furGroove2";
import { createChuchuHandCursor } from "./chuchuHandCursor.js?v=furGroove2";
import { createBellyLabels } from "./bellyLabels.js?v=furGroove2";
import { createInsertBadge } from "./insertBadge.js?v=furGroove2";
import {
  sampleDragWaitCycle,
  getDragWaitCycleDuration,
  seekDragWaitCycleTime,
  createDragWaitCyclePlan,
  stepSpring,
  springSettled,
} from "./dragWaitHop.js?v=furGroove2";

const DEG = Math.PI / 180;
const PNG_ALPHA_TEST = 0.08;
/** Google Draco decoder (WASM) — three.js DRACOLoader CDN */
const DRACO_DECODER_PATH =
  "https://www.gstatic.com/draco/versioned/decoders/1.5.7/";
/** 유리보다 앞에 나오면 안 되는 뒤 오브젝트 max.z 여유 */
const BEHIND_GLASS_MARGIN = 80;

/**
 * 패스1 씬: 배경 → WHO AM D → 뒤 오브젝트 → 동공 → 유리(transmission)
 * (앞 오브젝트 제외 — transmission 캡처에 안 들어감)
 */
let sceneBehind;
/** 호환용 빈 씬 — 유리는 sceneBehind에 포함 */
let sceneGlass;
/** 패스2: 앞 오브젝트만 (depth clear 후) */
let sceneFront;
/** API 호환용 — sceneBehind와 동일 */
let scene;
let renderer;
let camera;
let canvas;
let sceneElRef;
let pupilsGroup;
let pupilLeftRoot;
let pupilRightRoot;
let glassEyesRoot = null;
/** applyGlassMaterial에 넘긴 GLB 루트·스케일 — grain 재적용용 */
let glassContentRoot = null;
let glassFinalScale = 1;
let glassBgMesh;
let glassBgTexture;
let glassBgBoardRect = null;
let titleMesh = null;
/** WHO AM D 글자별 보드 잉크 bounds — water O-mid 등 */
let titleLetterInk = null;
/** 타이틀이 작업판 y=0 위로 삐져나온 높이(보드 px) — 카메라·씬 높이에 반영 */
let titleOverflowBoard = 0;
/** 마지막 WHO AM D 텍스처 배율 — 리사이즈 시 변경되면 재생성 */
let titleTexScaleApplied = 0;
/**
 * CSS scale(--scene-scale) 보정용 픽셀비 상한.
 * Retina(dpr2)×scene-scale≈1.33 → 필요 pr≈2.67. cap 2.5면 버퍼 부족·전체 흐림.
 */
let pixelRatioCap = 3;
let animating = false;
/** 동공 시선 추종 — 움직일 때만 RAF 렌더 */
let pupilLook = null;
let renderLoopOn = false;
let renderLoopLastT = 0;
/** 성능 측정 중 프레임 시간 샘플 (ms) */
let frameTimeSamples = null;
/** idle float — 오브젝트 rest 스냅샷 + 타이밍 */
let objectFloat = null;
let screenRtMsSamples = null;
/** 호버 스핀 상태 */
let objectSpin = null;
/** 통합 호버 판정 (rAF 1회, 프록시 레이캐스트) */
let hoverPick = null;
/** bunnyCover 스핀 눈 입자 */
let bunnySnow = null;
/** hand 스핀 이미지 분수 */
let handPop = null;
/** 나토리 재생 💗 하트 */
let natoriHearts = null;
/** 재생 중 스티커 퐁·들썩 */
let natoriStickerMotion = null;
/** 츄츄 INSERT 배 쓰다듬기 */
let chuchuBelly = null;
/** 츄츄 배 장면의 손 커서 (손 오브젝트와 별개) */
let chuchuHandCursor = null;
/** 손 INSERT → 새 탭. pointerup 시각 기준 타이머 */
let handLink = null;
let handLinkHideTimer = 0;
/** 츄츄 장면 HTML 라벨 3D 스탬프 */
let bellyLabels = null;
let insertBadge = null;
/** 스탬프 모드 단일 상태: none | water | drag | belly */
let labelStampMode = "none";
/**
 * 츄츄 등장 시 눈·타이틀·INSERT 라벨 외 오브젝트 dissolve.
 * phase: idle | out | hold | in
 */
let bellySceneFade = null;
/** 츄츄 호버 스켈레톤 동작 */
let chuchuAnim = null;
/** 오브젝트 드래그 (우선 natori) */
let objectDrag = null;
/** INSERT — 눈 안에 놓아 빨려 들어감·띠용·리스폰 */
let objectInsert = null;
/** 드래그 중 눈 위일 때 유리 테두리 광 0~1 */
let insertRimHint = 0;
/** jelly: 유리+동공 공통 출렁 피벗 (눈 중심) */
let eyeJellyRoot = null;
/** 드래그 중 동공 기다림(제자리뛰기) */
let dragWait = null;
/** dragWait가 beginEyeJelly를 연 경우 — INSERT가 아니면 endEyeJelly */
let dragWaitOwnsJelly = false;
/** INSERT 완료 콜백: name → fn(name). '*' = 전체 */
const insertCompleteCallbacks = Object.create(null);
/** 드래그 시작 콜백: name → fn(name). '*' = 전체 (INSERT 연출과 무관) */
const dragBeginCallbacks = Object.create(null);
/** stoneBook INSERT → 물 차오름 */
let waterFx = null;
let dragListenersOn = false;
let preferReducedMotion = false;
let gltfLoader = null;
/** 오브젝트용 PMREM — behind·front.environment */
let objectEnv = null;
/** 유리 재질 envMap 전용 (scene.environment 에 넣지 않음) */
let glassEnv = null;

/** 주변 오브젝트 반사 — CubeCamera (중점 / 좌·우 봉우리) */
let glassCubeRT = null;
let glassCubeRT_L = null;
let glassCubeRT_R = null;
let glassCubeCam = null;
let glassCubeCamL = null;
let glassCubeCamR = null;
/** Cube → PMREM (MeshPhysical IBL용) */
let glassSceneEnv = null;
let glassSceneEnvL = null;
let glassSceneEnvR = null;
let glassScenePmrem = null;
/**
 * 대리 손 전용 Cube (기존 glassCubeRT* / PMREM env 와 분리).
 * 유리 envMap 교체 없음 — 셰이더 추가 샘플만.
 */
let proxyHandCubeRT = null;
let proxyHandCam = null;
let proxyHandPmremEnv = null;
let proxyHandClone = null;
let proxyHandMarker = null;
let proxyHandLastMeta = null;
let proxyHandMix = 0;
/** 화면/거울 반사 원본 — L이 호환 기본(dump·구 유니폼), R은 오른쪽 유리 */
let glassScreenReflRT = null;
let glassScreenReflRT_L = null;
let glassScreenReflRT_R = null;
/** 좌·우 유리 평면 거울 카메라 */
let glassMirrorCamL = null;
let glassMirrorCamR = null;
const glassMirrorViewProjL = new THREE.Matrix4();
const glassMirrorViewProjR = new THREE.Matrix4();
let glassMirrorUpdateTick = 0;
/** 캡처 전용 밝은 면(흰 호 시험) — 본 장면에는 안 남김 */
let glassReflectHighlight = null;
/** 마지막 캡처 메타 (진단) */
let glassReflectLastMeta = null;

function degToRad(d) {
  return (d || 0) * DEG;
}

/**
 * 작업판 좌표(CSS: 왼쪽 위 원점, Y 아래+) → Three 월드(+Y 위).
 * 가운데를 원점으로 두고 Y만 부호를 바꾼다.
 */
function boardToWorld(x, y, z = 0) {
  return {
    x: x - DESIGN.w / 2,
    y: -(y - DESIGN.h / 2),
    z,
  };
}

function worldToBoard(x, y, z = 0) {
  return {
    x: x + DESIGN.w / 2,
    y: DESIGN.h / 2 - y,
    z,
  };
}

function boxCenter(cfg) {
  return {
    cx: cfg.x + cfg.w / 2,
    cy: cfg.y + cfg.h / 2,
  };
}

function boxCenterWorld(cfg, z = 0) {
  const { cx, cy } = boxCenter(cfg);
  return boardToWorld(cx, cy, z);
}

function loadTexture(url) {
  return new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(url, resolve, undefined, reject);
  });
}

/** 색 맵=sRGB, 데이터 맵(메탈/거칠기/노멀/AO)=Linear */
function ensureTextureColorSpaces(m) {
  const srgbKeys = ["map", "emissiveMap"];
  const linearKeys = [
    "metalnessMap",
    "roughnessMap",
    "normalMap",
    "bumpMap",
    "aoMap",
    "displacementMap",
  ];
  for (const k of srgbKeys) {
    if (m[k]) {
      m[k].colorSpace = THREE.SRGBColorSpace;
      m[k].needsUpdate = true;
    }
  }
  for (const k of linearKeys) {
    if (m[k]) {
      m[k].colorSpace = THREE.NoColorSpace;
      m[k].needsUpdate = true;
    }
  }
}

/**
 * GLB/메시를 불투명 + depth 기록으로.
 * preserveGlbMaterials: 메탈/맵 값 건드리지 않음(커피 등 — 흰 실루엣은 조명·env로).
 */
function makeOpaqueDepth(
  root,
  { name = "", materialFix = null, preserveGlbMaterials = false } = {}
) {
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      m.transparent = false;
      m.opacity = 1;
      m.depthWrite = true;
      m.depthTest = true;
      m.alphaTest = 0;
      if ("transmission" in m) m.transmission = 0;
      if ("thickness" in m) m.thickness = 0;
      obj.castShadow = true;
      obj.receiveShadow = true;

      ensureTextureColorSpaces(m);

      if (!preserveGlbMaterials) {
        // metalness≈1 + 밝은 env → 흰 실루엣 (보존 모드에서는 스킵)
        if ("metalness" in m && m.metalness > 0.6 && m.map) {
          m.metalness = Math.min(m.metalness, 0.25);
        }
      }

      if (materialFix && !preserveGlbMaterials) {
        if (materialFix.color && m.color) {
          m.color.setRGB(
            materialFix.color[0],
            materialFix.color[1],
            materialFix.color[2]
          );
        }
        if (materialFix.clearMetalnessMap && m.metalnessMap) {
          m.metalnessMap = null;
        }
        if ("metalness" in m && materialFix.metalness != null) {
          m.metalness = materialFix.metalness;
        }
        if ("roughness" in m && materialFix.roughness != null) {
          m.roughness = materialFix.roughness;
        }
        if ("envMapIntensity" in m && materialFix.envMapIntensity != null) {
          m.envMapIntensity = materialFix.envMapIntensity;
        }
      }
      m.needsUpdate = true;
    }
    obj.renderOrder = 0;
  });
}

/** PNG 임시 폴백: transparent 끄고 alphaTest로 구멍만 자름 */
function createPngPlane(url, cfg) {
  return new Promise((resolve, reject) => {
    loadTexture(url)
      .then((tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.premultiplyAlpha = false;
        const mat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: false,
          alphaTest: PNG_ALPHA_TEST,
          depthWrite: true,
          depthTest: true,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(cfg.w, cfg.h), mat);
        const pos = boxCenterWorld(cfg, cfg.z);
        mesh.position.set(pos.x, pos.y, pos.z);
        mesh.rotation.z = -degToRad(cfg.rotate || 0);
        mesh.renderOrder = 0;
        resolve(mesh);
      })
      .catch(reject);
  });
}

const PNG_ALPHA_CUT = 16;

/** PNG alpha 잉크 경계 → 작업판 좌표 박스 */
function measurePngInkBoard(pngUrl, cfg) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      const c = document.createElement("canvas");
      const W = img.naturalWidth || img.width;
      const H = img.naturalHeight || img.height;
      c.width = W;
      c.height = H;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, W, H).data;
      let minx = W;
      let miny = H;
      let maxx = 0;
      let maxy = 0;
      let found = false;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (data[(y * W + x) * 4 + 3] > PNG_ALPHA_CUT) {
            found = true;
            if (x < minx) minx = x;
            if (y < miny) miny = y;
            if (x > maxx) maxx = x;
            if (y > maxy) maxy = y;
          }
        }
      }
      if (!found) {
        resolve({
          x: cfg.x,
          y: cfg.y,
          w: cfg.w,
          h: cfg.h,
          inkPxW: W,
          inkPxH: H,
        });
        return;
      }
      const iw = maxx - minx + 1;
      const ih = maxy - miny + 1;
      resolve({
        x: cfg.x + (minx / W) * cfg.w,
        y: cfg.y + (miny / H) * cfg.h,
        w: (iw / W) * cfg.w,
        h: (ih / H) * cfg.h,
        inkPxW: iw,
        inkPxH: ih,
      });
    };
    img.onerror = reject;
    img.src = pngUrl;
  });
}

/**
 * 기하 중심을 원점으로 — 저장 당시와 동일한 1회 정규화.
 */
function normalizeGlbRoot(root) {
  root.updateMatrixWorld(true);
  const box0 = new THREE.Box3().setFromObject(root);
  const center = new THREE.Vector3();
  box0.getCenter(center);
  root.position.sub(center);
}

/**
 * 수동 정렬 변환 적용 (잉크 fit 없음).
 * manualAlign: { cx, cy, z, rotX, rotY, rotZ, rotate, uniformScale, flattenZ }
 */
function placeFromManualAlign(
  root,
  manual,
  {
    opaque = true,
    materialFix = null,
    name = "",
    preserveGlbMaterials = false,
  } = {}
) {
  const wrap = new THREE.Group();
  wrap.add(root);
  normalizeGlbRoot(root);

  wrap.rotation.order = "XYZ";
  wrap.rotation.x = degToRad(manual.rotX || 0);
  wrap.rotation.y = degToRad(manual.rotY || 0);
  wrap.rotation.z = -degToRad((manual.rotate || 0) + (manual.rotZ || 0));
  const s = manual.uniformScale;
  const flat = manual.flattenZ ?? 1;
  wrap.scale.set(s, s, s * flat);

  const pos = boardToWorld(manual.cx, manual.cy, manual.z);
  wrap.position.set(pos.x, pos.y, manual.z);
  wrap.updateMatrixWorld(true);

  // AABB 중심을 (cx,cy)에 맞춤 — XY만, z·순서 유지
  const actual = worldAabbToBoardBox(wrap);
  const ax = actual.x + actual.w / 2;
  const ay = actual.y + actual.h / 2;
  wrap.position.x += manual.cx - ax;
  wrap.position.y -= manual.cy - ay;
  wrap.position.z = manual.z;

  if (opaque) {
    makeOpaqueDepth(wrap, { name, materialFix, preserveGlbMaterials });
  }
  wrap.userData.manualAlign = { ...manual };
  wrap.userData.skipAutoFit = true;
  return { wrap, finalScale: s, actual: worldAabbToBoardBox(wrap) };
}

/**
 * 보존 AABB + 회전/flatten 로 절대 uniformScale 유도.
 * 가로·세로 배율이 어긋나면 null (추측 금지).
 */
function deriveManualAlignFromPreserved(root, preserved, { aspectTol = 0.02 } = {}) {
  const corr = preserved.glbCorrection || {};
  const aabb = preserved.aabb;
  const rotate = preserved.rotate || 0;
  const flat = corr.flattenZ ?? 1;

  const wrap = new THREE.Group();
  const clone = root.clone(true);
  wrap.add(clone);
  normalizeGlbRoot(clone);

  wrap.rotation.order = "XYZ";
  wrap.rotation.x = degToRad(corr.rotX || 0);
  wrap.rotation.y = degToRad(corr.rotY || 0);
  wrap.rotation.z = -degToRad(rotate + (corr.rotZ || 0));
  wrap.scale.set(1, 1, flat);
  wrap.position.set(0, 0, 0);
  wrap.updateMatrixWorld(true);

  const size = new THREE.Vector3();
  new THREE.Box3().setFromObject(wrap).getSize(size);
  if (size.x < 1e-8 || size.y < 1e-8) {
    return { ok: false, reason: "투영 크기 0 — 메시/회전 측정 실패" };
  }

  const sw = aabb.w / size.x;
  const sh = aabb.h / size.y;
  const avg = (sw + sh) / 2;
  const rel = Math.abs(sw - sh) / avg;
  if (rel > aspectTol) {
    return {
      ok: false,
      reason: `균일 배율로 AABB 설명 불가 (Sw=${sw.toFixed(4)} Sh=${sh.toFixed(4)} relΔ=${(rel * 100).toFixed(2)}%)`,
      sw,
      sh,
      sizeX: size.x,
      sizeY: size.y,
    };
  }

  // flattenZ는 scale.z 비율로 들어가므로 uniformScale은 XY 기준
  // 위에서 scale=(1,1,flat)로 측정했으므로 sw≈sh 가 곧 uniformScale
  const uniformScale = avg;
  return {
    ok: true,
    manualAlign: {
      cx: aabb.x + aabb.w / 2,
      cy: aabb.y + aabb.h / 2,
      z: preserved.z,
      rotX: corr.rotX || 0,
      rotY: corr.rotY || 0,
      rotZ: corr.rotZ || 0,
      rotate,
      uniformScale: Number(uniformScale.toFixed(6)),
      flattenZ: flat,
    },
    relAspect: rel,
    sw,
    sh,
  };
}

/**
 * 회전 적용 후 정면(XY) 투영 윤곽을 잉크 상자에 맞춤.
 * fit: "contain"(기본, 상자 안) | "cover"(잉크를 덮도록 — 작아 보일 때).
 * scale은 그 위 미세 배율. place=false면 스케일만(동공 그룹용).
 * ※ manualAlign 있는 오브젝트에는 쓰지 않음.
 */
function fitGlbIntoBox(root, cfg, { opaque = true, place = true } = {}) {
  const wrap = new THREE.Group();
  wrap.add(root);

  normalizeGlbRoot(root);

  const corr = cfg.glbCorrection || {};
  wrap.rotation.order = "XYZ";
  wrap.rotation.x = degToRad(corr.rotX || 0);
  wrap.rotation.y = degToRad(corr.rotY || 0);
  wrap.rotation.z = -degToRad((cfg.rotate || 0) + (corr.rotZ || 0));
  wrap.scale.set(1, 1, 1);
  wrap.position.set(0, 0, 0);
  wrap.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(wrap);
  const size = new THREE.Vector3();
  box.getSize(size);

  const sx = size.x > 1e-6 ? cfg.w / size.x : 1;
  const sy = size.y > 1e-6 ? cfg.h / size.y : 1;
  const fitMode = corr.fit === "cover" ? "cover" : "contain";
  const base = fitMode === "cover" ? Math.max(sx, sy) : Math.min(sx, sy);
  const s = base * (corr.scale ?? 1);
  wrap.scale.set(s, s, s * (corr.flattenZ ?? 1));

  if (place) {
    const cx = cfg.x + cfg.w / 2;
    const cy = cfg.y + cfg.h / 2;
    const pos = boardToWorld(cx, cy, cfg.z);
    wrap.position.set(
      pos.x + (corr.offsetX || 0),
      pos.y - (corr.offsetY || 0),
      pos.z
    );
  }

  if (opaque) {
    makeOpaqueDepth(wrap, {
      name: cfg.name || "",
      materialFix: cfg.materialFix || null,
      preserveGlbMaterials: !!cfg.preserveGlbMaterials,
    });
  }
  return {
    wrap,
    autoScale: base,
    finalScale: s,
    projW: size.x * s,
    projH: size.y * s,
    boxW: cfg.w,
    boxH: cfg.h,
    fitAxis: fitMode === "cover" ? (sx > sy ? "w" : "h") : sx < sy ? "w" : "h",
    fitMode,
  };
}

/** Three 월드 AABB → 작업판 화면 박스(왼쪽 위 원점) */
function worldAabbToBoardBox(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) {
    return { x: 0, y: 0, w: 0, h: 0 };
  }
  return {
    x: box.min.x + DESIGN.w / 2,
    y: DESIGN.h / 2 - box.max.y,
    w: box.max.x - box.min.x,
    h: box.max.y - box.min.y,
  };
}

/**
 * 회전·비대칭 메시 때문에 AABB 중심이 슬롯 중심과 어긋나면
 * XY만 밀어 잉크/슬롯 중심에 맞춤 (비율·스케일 유지).
 */
function recenterProjectedAabb(wrap, targetBox) {
  wrap.updateMatrixWorld(true);
  const actual = worldAabbToBoardBox(wrap);
  if (actual.w < 1e-3 || actual.h < 1e-3) return actual;
  const ax = actual.x + actual.w / 2;
  const ay = actual.y + actual.h / 2;
  const tx = targetBox.x + targetBox.w / 2;
  const ty = targetBox.y + targetBox.h / 2;
  wrap.position.x += tx - ax;
  wrap.position.y -= ty - ay; // 보드 Y↓ = 월드 Y↑
  wrap.updateMatrixWorld(true);
  return worldAabbToBoardBox(wrap);
}

/**
 * 뒤 오브젝트가 유리(z) 앞으로 튀어나오면 Z 위치만 밀어 넣음.
 * allowNonUniformZ=false 이면 원본 비율 유지(scale.z 납작 보정 안 함).
 */
function constrainBehindGlass(wrap, { allowNonUniformZ = true } = {}) {
  const limit = GLASS_EYES.z - BEHIND_GLASS_MARGIN;
  wrap.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(wrap);
  if (box.max.z <= limit) return { clamped: false, maxZ: box.max.z };

  const depth = box.max.z - box.min.z;
  const overflow = box.max.z - limit;
  wrap.position.z -= overflow;
  wrap.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(wrap);

  if (allowNonUniformZ && box.max.z > limit + 0.5) {
    const allowed = Math.max(24, limit - box.min.z);
    if (depth > 1e-6 && allowed < depth) {
      wrap.scale.z *= allowed / depth;
      wrap.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(wrap);
      wrap.position.z -= box.max.z - limit;
      wrap.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(wrap);
    }
  }

  return { clamped: true, maxZ: box.max.z, limit };
}

function getGltfLoader() {
  if (gltfLoader) return gltfLoader;
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath(DRACO_DECODER_PATH);
  loader.setDRACOLoader(draco);
  gltfLoader = loader;
  return loader;
}

function tryLoadGlb(url) {
  const loader = getGltfLoader();
  return new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });
}

async function addObject(name, cfg, targetScene, { behindGlass = false } = {}) {
  const dest = targetScene || sceneBehind;
  const t0 = performance.now();
  const corr = cfg.glbCorrection || {};
  const manual = cfg.manualAlign || null;
  // ?chuchuGlb=stretch|opt|src 비교용
  let glbUrl = cfg.glb;
  if (name === "chuchu" && typeof location !== "undefined") {
    const q = new URLSearchParams(location.search).get("chuchuGlb");
    if (q === "src" || q === "original") glbUrl = cfg.glbSrc || cfg.glb;
    else if (q === "opt") glbUrl = "assets/models/chuchumove-opt.glb";
    else if (q === "stretch") glbUrl = "assets/models/chuchu-stretch.glb";
  }

  try {
    if (!glbUrl) throw new Error("no-glb");
    const gltf = await tryLoadGlb(glbUrl);
    const loadMs = performance.now() - t0;

    // 수동 정렬값 있으면 잉크 fit·자동 맞춤·유리 뒤 재보정 전부 생략
    if (manual && Number.isFinite(manual.uniformScale)) {
      // 츄츄 스킨: SkeletonUtils.clone으로 메시↔skeleton 연결 유지
      const sceneRoot =
        name === "chuchu" ? skeletonClone(gltf.scene) : gltf.scene;
      const placed = placeFromManualAlign(sceneRoot, manual, {
        opaque: true,
        materialFix: cfg.materialFix || null,
        preserveGlbMaterials: !!cfg.preserveGlbMaterials,
        name,
      });
      placed.wrap.name = name;
      placed.wrap.userData.layoutSlot = {
        x: cfg.x,
        y: cfg.y,
        w: cfg.w,
        h: cfg.h,
      };
      placed.wrap.userData.alignTarget = { ...manual };
      dest.add(placed.wrap);
      placed.wrap.userData.actualBoard = placed.actual;
      loadReport.usedGlb.push(glbUrl);
      loadReport.notes.push(
        `${name} manualAlign cx=${manual.cx.toFixed(1)} cy=${manual.cy.toFixed(1)} s=${manual.uniformScale.toFixed(4)} → AABB ${placed.actual.w.toFixed(1)}×${placed.actual.h.toFixed(1)} @ (${placed.actual.x.toFixed(1)},${placed.actual.y.toFixed(1)})`
      );
      if (loadMs > 800) {
        loadReport.notes.push(`${name} GLB 로드 ${loadMs.toFixed(0)}ms (${glbUrl})`);
      }
      if (name === "chuchu" && gltf.animations?.length) {
        setupChuchuHoverAnim(placed.wrap, gltf, sceneRoot);
      }
      return placed.wrap;
    }

    /** PNG 투명 여백 제외한 잉크 박스에 GLB 투영 맞춤 (수동값 없을 때만) */
    let fitCfg = { ...cfg, name };
    let inkBox = null;
    try {
      inkBox = await measurePngInkBoard(cfg.png, cfg);
      if (inkBox && inkBox.w > 2 && inkBox.h > 2) {
        const pad = cfg.glbCorrection?.inkPad ?? 0.08;
        const pw = inkBox.w * (1 + pad);
        const ph = inkBox.h * (1 + pad);
        fitCfg = {
          ...cfg,
          name,
          x: inkBox.x + inkBox.w / 2 - pw / 2,
          y: inkBox.y + inkBox.h / 2 - ph / 2,
          w: pw,
          h: ph,
        };
      }
    } catch (inkErr) {
      loadReport.notes.push(`${name}: PNG 잉크 측정 실패 → 슬롯 박스 사용`);
    }

    const fitted = fitGlbIntoBox(gltf.scene, fitCfg, { opaque: true });
    fitted.wrap.name = name;
    fitted.wrap.userData.layoutSlot = {
      x: cfg.x,
      y: cfg.y,
      w: cfg.w,
      h: cfg.h,
    };
    const inkTarget = inkBox
      ? { x: inkBox.x, y: inkBox.y, w: inkBox.w, h: inkBox.h }
      : { x: cfg.x, y: cfg.y, w: cfg.w, h: cfg.h };
    fitted.wrap.userData.inkTarget = inkTarget;
    recenterProjectedAabb(fitted.wrap, inkTarget);
    if (behindGlass) {
      // flattenZ===1 이면 원본 비율 유지 — scale.z 비균일 납작 금지
      const preserveProps = (corr.flattenZ ?? 1) === 1;
      const c = constrainBehindGlass(fitted.wrap, {
        allowNonUniformZ: !preserveProps,
      });
      if (c.clamped) {
        loadReport.notes.push(
          `${name} 유리 앞 돌출 보정 → maxZ ${c.maxZ.toFixed(1)} (limit ${c.limit})${preserveProps ? " (비율유지)" : ""}`
        );
      }
      recenterProjectedAabb(fitted.wrap, inkTarget);
    }
    dest.add(fitted.wrap);
    const actual = worldAabbToBoardBox(fitted.wrap);
    fitted.wrap.userData.actualBoard = actual;
    loadReport.usedGlb.push(cfg.glb);
    const tgt = fitted.wrap.userData.inkTarget;
    loadReport.notes.push(
      `${name} 목표잉크 ${tgt.w.toFixed(1)}×${tgt.h.toFixed(1)} @ (${tgt.x.toFixed(1)},${tgt.y.toFixed(1)}) → 실제 ${actual.w.toFixed(1)}×${actual.h.toFixed(1)} @ (${actual.x.toFixed(1)},${actual.y.toFixed(1)}) (fit=${fitted.fitAxis}, rot ${corr.rotX ?? 0}/${corr.rotY ?? 0}/${corr.rotZ ?? 0})`
    );
    if (loadMs > 800) {
      loadReport.notes.push(`${name} GLB 로드 ${loadMs.toFixed(0)}ms`);
    }
    return fitted.wrap;
  } catch (err) {
    loadReport.failed.push(cfg.glb);
    loadReport.usedPngFallback.push(cfg.png);
    try {
      // 보존 AABB가 있으면 PNG 평면을 그 박스에 고정 (잉크 fit 없음)
      const box = cfg.manualBoardBox || null;
      const planeCfg = box
        ? { ...cfg, x: box.x, y: box.y, w: box.w, h: box.h }
        : cfg;
      const plane = await createPngPlane(cfg.png, planeCfg);
      plane.name = name;
      plane.userData.layoutSlot = { x: cfg.x, y: cfg.y, w: cfg.w, h: cfg.h };
      if (box) plane.userData.manualBoardBox = { ...box };
      // manualBoardBox면 추가 constrain/잉크 보정 없음
      if (behindGlass && !box) {
        const preserveProps = (cfg.glbCorrection?.flattenZ ?? 1) === 1;
        constrainBehindGlass(plane, { allowNonUniformZ: !preserveProps });
      }
      dest.add(plane);
      plane.userData.actualBoard = worldAabbToBoardBox(plane);
      loadReport.notes.push(
        box
          ? `${name} PNG manualBoardBox ${box.w.toFixed(1)}×${box.h.toFixed(1)}`
          : `${name} PNG 폴백 슬롯 배치`
      );
      return plane;
    } catch (pngErr) {
      loadReport.failed.push(cfg.png);
      loadReport.notes.push(`${name}: PNG도 로드 실패`);
      return null;
    }
  }
}

/** 배치 비교용: 슬롯·잉크 목표·실제 투영 박스 */
function collectLayoutCompare() {
  const names = [
    "coffee",
    "cucumberNo",
    "laptop",
    "laugh",
    "beer",
    "mountain",
    "bunnyCover",
    "hand",
    "natori",
    "stoneBook",
    "chuchu",
  ];
  const rows = [];
  const scenes = [sceneBehind, sceneFront];
  for (const name of names) {
    let obj = null;
    for (const sc of scenes) {
      if (!sc) continue;
      obj = sc.getObjectByName(name);
      if (obj) break;
    }
    if (!obj) {
      rows.push({ name, missing: true });
      continue;
    }
    const actual = worldAabbToBoardBox(obj);
    obj.userData.actualBoard = actual;
    rows.push({
      name,
      slot: obj.userData.layoutSlot || null,
      target: obj.userData.inkTarget || null,
      actual,
      dx: actual.x - (obj.userData.inkTarget?.x ?? 0),
      dy: actual.y - (obj.userData.inkTarget?.y ?? 0),
      dw: actual.w - (obj.userData.inkTarget?.w ?? 0),
      dh: actual.h - (obj.userData.inkTarget?.h ?? 0),
    });
  }
  if (glassEyesRoot) {
    const actual = worldAabbToBoardBox(glassEyesRoot);
    const slot = {
      x: GLASS_EYES.x,
      y: GLASS_EYES.y,
      w: GLASS_EYES.w,
      h: GLASS_EYES.h,
    };
    rows.push({
      name: "glassEyes",
      slot,
      target: slot,
      actual,
      dx: actual.x - slot.x,
      dy: actual.y - slot.y,
      dw: actual.w - slot.w,
      dh: actual.h - slot.h,
    });
  }
  return rows;
}

/** 동공 전용 키광 (레이어 1만 — 공통 Key/Fill과 분리) */
let pupilKeyLight = null;

/**
 * 동공 무광 셰이더: 왼쪽 위 음영 + 윤곽광 + (오른쪽만) 겹침 그림자.
 * lights:false — Ambient/키광 중복 없음. 스펙큘러·env·흰 점 없음.
 *
 * 색공간: sRGB hex → 선형(THREE.Color)로 유니폼에 넣고,
 * 끝에서 colorspace_fragment로 출력. 직접 그리기·투과 버퍼 경로 밝기 일치.
 */
/** #RRGGBB(sRGB) → 작업 공간 선형 THREE.Color */
function hexToLinearColor(hex) {
  return new THREE.Color().setStyle(hex || "#000000", THREE.SRGBColorSpace);
}

/**
 * @param {{ receiveOverlapShadow?: boolean }} opts
 * receiveOverlapShadow: 오른쪽 동공만 true — 왼쪽 캐스터 아래를 어둡게.
 */
function createPupilVolumeShadeMaterial(opts = {}) {
  const M = PUPILS.material || {};
  const shadow = hexToLinearColor(M.colorHex || "#000000");
  const lit = hexToLinearColor(M.shadeLitHex || M.shadeGrayHex || "#2A2A2A");
  const rim = hexToLinearColor(M.rimHex || "#3A3A3A");
  const dir = M.shadeDir || M.lightDir || [-0.75, 0.65, 0.2];
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const receive = !!opts.receiveOverlapShadow;

  return new THREE.ShaderMaterial({
    lights: false,
    fog: false,
    // colorspace_fragment가 선형→출력 sRGB 담당. 톤매핑은 끄고 의도 밝기 유지.
    toneMapped: false,
    depthWrite: true,
    depthTest: true,
    uniforms: {
      uShadow: { value: shadow },
      uLit: { value: lit },
      uRim: { value: rim },
      uDir: {
        value: new THREE.Vector3(dir[0] / len, dir[1] / len, dir[2] / len),
      },
      uShadeAmt: { value: M.shadeAmt ?? 1 },
      uShadePow: { value: M.shadePow ?? 1.35 },
      uWrap: { value: M.shadeWidth ?? 0.55 },
      uRimAmt: { value: M.rimAmt ?? 0.55 },
      uRimPow: { value: M.rimPow ?? 3.2 },
      uRimStart: { value: M.rimStart ?? 0.55 },
      uOverlapOn: { value: receive ? 1 : 0 },
      uOverlapAmt: { value: M.overlapShadowAmt ?? 0.55 },
      uOverlapSoft: { value: M.overlapShadowSoft ?? 0.14 },
      /** 왼쪽 동공 월드 중심·반지름 — updatePupilOverlapUniforms에서 채움 */
      uCasterCenter: { value: new THREE.Vector3() },
      uCasterRadius: { value: 1 },
      uCasterRadX: { value: 1 },
      uCasterRadY: { value: 1 },
      uCasterAngle: { value: 0 },
      /** 인트로 테두리 물결 (루프=0). 겹침 그림자도 동일 오프셋 */
      uWaveAmp: { value: 0 },
      uWaveK: { value: 6 },
      uWavePhase: { value: 0 },
      uCasterWaveAmp: { value: 0 },
      uCasterWaveK: { value: 6 },
      uCasterWavePhase: { value: 0 },
    },
    vertexShader: `
      uniform float uWaveAmp;
      uniform float uWaveK;
      uniform float uWavePhase;
      varying vec3 vViewN;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      void main() {
        vec3 p = position;
        vec3 n = normal;
        float rxy = length(p.xy);
        if (uWaveAmp > 1e-6 && rxy > 1e-5) {
          float theta = atan(p.y, p.x);
          float wave = sin(uWaveK * theta + uWavePhase);
          float s = 1.0 + uWaveAmp * wave;
          float dsdth = uWaveAmp * uWaveK * cos(uWaveK * theta + uWavePhase);
          vec3 eTheta = normalize(vec3(-sin(theta), cos(theta), 0.0));
          p = vec3(p.xy * s, p.z);
          // 테두리 접선 보정 → 음영 끊김 방지
          n = normalize(n - eTheta * (dsdth * 0.85));
        }
        vViewN = normalize(normalMatrix * n);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vViewPos = mv.xyz;
        vWorldPos = (modelMatrix * vec4(p, 1.0)).xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uShadow;
      uniform vec3 uLit;
      uniform vec3 uRim;
      uniform vec3 uDir;
      uniform float uShadeAmt;
      uniform float uShadePow;
      uniform float uWrap;
      uniform float uRimAmt;
      uniform float uRimPow;
      uniform float uRimStart;
      uniform float uOverlapOn;
      uniform float uOverlapAmt;
      uniform float uOverlapSoft;
      uniform vec3 uCasterCenter;
      uniform float uCasterRadius;
      uniform float uCasterRadX;
      uniform float uCasterRadY;
      uniform float uCasterAngle;
      uniform float uCasterWaveAmp;
      uniform float uCasterWaveK;
      uniform float uCasterWavePhase;
      varying vec3 vViewN;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      void main() {
        vec3 n = normalize(vViewN);
        vec3 v = normalize(-vViewPos);
        vec3 l = normalize((viewMatrix * vec4(uDir, 0.0)).xyz);

        // 1) 왼쪽 위 음영: 밝은 쪽 uLit(#2A2A2A) → 그늘 순검정 (선형 공간)
        float wrap = clamp(uWrap, 0.05, 1.0);
        float ndl = dot(n, l);
        float shade = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
        shade = pow(shade, max(uShadePow, 0.5));
        vec3 col = mix(uShadow, uLit, shade * clamp(uShadeAmt, 0.0, 1.0));

        // 2) 윤곽광: 면이 옆을 향할수록(Fresnel) 얇은 회색 테두리
        float fres = 1.0 - abs(dot(n, v));
        float rim = smoothstep(uRimStart, 1.0, fres);
        rim = pow(clamp(rim, 0.0, 1.0), max(uRimPow, 0.5));
        col = mix(col, uRim, rim * clamp(uRimAmt, 0.0, 1.0));

        // 3) 겹침 그림자: 왼쪽 동공 타원 + 동일 물결 오프셋
        if (uOverlapOn > 0.5 && uCasterRadius > 1e-4) {
          vec2 dxy = vWorldPos.xy - uCasterCenter.xy;
          float ca = cos(-uCasterAngle);
          float sa = sin(-uCasterAngle);
          vec2 local = vec2(ca * dxy.x - sa * dxy.y, sa * dxy.x + ca * dxy.y);
          float rx = max(uCasterRadX, 1e-4);
          float ry = max(uCasterRadY, 1e-4);
          vec2 unit = local / vec2(rx, ry);
          float dist = length(unit);
          float edge = 1.0;
          if (uCasterWaveAmp > 1e-6 && dist > 1e-5) {
            float th = atan(unit.y, unit.x);
            edge = 1.0 + uCasterWaveAmp * sin(uCasterWaveK * th + uCasterWavePhase);
          }
          float soft = max(uOverlapSoft, 0.02);
          float sh = 1.0 - smoothstep(edge - soft, edge + soft * 0.35, dist);
          col *= 1.0 - sh * clamp(uOverlapAmt, 0.0, 1.0);
        }

        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 동공: 원본 GLB 재질·맵 폐기.
 * 무광 음영+윤곽광(+겹침그림자). 스펙큘러·env 없음.
 */
function createPupilMatteMaterial(opts = {}) {
  const M = PUPILS.material || {};
  if (M.useVolumeShade !== false) {
    return createPupilVolumeShadeMaterial(opts);
  }

  const color = new THREE.Color(M.colorHex || "#000000");
  const useLambert = M.useLambert !== false;
  if (useLambert) {
    return new THREE.MeshLambertMaterial({
      color,
      emissive: new THREE.Color(0, 0, 0),
      depthWrite: true,
      depthTest: true,
    });
  }
  return new THREE.MeshStandardMaterial({
    color,
    metalness: M.metalness ?? 0,
    roughness: M.roughness ?? 1,
    envMap: null,
    envMapIntensity: M.envMapIntensity ?? 0,
    depthWrite: true,
    depthTest: true,
  });
}

function applyPupilMaterial(root, opts = {}) {
  const receive = !!opts.receiveOverlapShadow;
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const old = obj.material;
    if (Array.isArray(old)) {
      old.forEach((m) => {
        if (m && m.map) m.map = null;
      });
    } else if (old && old.map) {
      old.map = null;
    }

    obj.material = createPupilMatteMaterial({ receiveOverlapShadow: receive });
    // 동공만 레이어 1. 왼쪽(앞)을 더 늦게 그려 겹침 명확히.
    obj.renderOrder = receive ? 0 : 1;
    obj.layers.set(1);
    obj.polygonOffset = true;
    obj.polygonOffsetFactor = -2;
    obj.polygonOffsetUnits = -2;
  });
}

/** 동공 인트로 물결 유니폼 — amp=0이면 원형 */
function setPupilIntroWave(opts = {}) {
  const amp = Math.max(0, Number(opts.amp) || 0);
  const k = Math.max(1, Number(opts.k) || 6);
  const phaseL = Number(opts.phaseL) || 0;
  const phaseR = Number(opts.phaseR) || 0;
  const apply = (root, phase) => {
    if (!root) return;
    root.traverse((o) => {
      const u = o.isMesh && o.material?.uniforms;
      if (!u?.uWaveAmp) return;
      u.uWaveAmp.value = amp;
      u.uWaveK.value = k;
      u.uWavePhase.value = phase;
    });
  };
  apply(pupilLeftRoot, phaseL);
  apply(pupilRightRoot, phaseR);
  if (dragWait) {
    dragWait.introWave = { amp, k, phaseL, phaseR };
  }
  return { amp, k, phaseL, phaseR };
}

function clearPupilIntroWave() {
  return setPupilIntroWave({ amp: 0, k: 6, phaseL: 0, phaseR: 0 });
}

/** 부르르 구간 물결 진폭·위상 */
function sampleIntroWave(modeT, cfg) {
  const dur = Math.max(0.08, cfg.introTrembleDuration ?? 0.375);
  const attack = Math.max(0.01, cfg.introWaveAttack ?? 0.08);
  const ampMax = Math.max(0, cfg.introWaveAmp ?? 0.035);
  const k = Math.max(1, cfg.introWaveCount ?? 6);
  const turns = Math.max(0, cfg.introWaveSpeed ?? 1.5);
  const omega = (turns * Math.PI * 2) / dur;
  let env = 0;
  if (modeT > 0 && modeT < attack) {
    const a = modeT / attack;
    env = a * a * (3 - 2 * a); // smoothstep in
  } else if (modeT >= attack && modeT < dur) {
    const u = (modeT - attack) / Math.max(1e-6, dur - attack);
    const d = 1 - u;
    env = d * d; // 끝날 때 0
  }
  const amp = ampMax * env;
  const phase = omega * modeT;
  return { amp, k, phaseL: phase, phaseR: -phase, env, omega };
}

/**
 * 인트로 1.2 + 물결이 유리 밖으로 안 나가게 amp 상한.
 * 렌더 실루엣 ≈ scale × (1+amp).
 */
function clampIntroWaveAmpInsideGlass(amp, sx, sy) {
  if (!(amp > 0) || !dragWait) return 0;
  const sxi = Math.max(0.05, sx || 1);
  const syi = Math.max(0.05, sy || 1);
  const topOf = (a) => {
    const ax = sxi * (1 + a);
    const ay = syi * (1 + a);
    const mL = measurePupilGlassOverflow("L", ax, ay, 0, 0, 0, false);
    const mR = measurePupilGlassOverflow("R", ax, ay, 0, 0, 0, false);
    return Math.max(mL.topOverflow || 0, mR.topOverflow || 0);
  };
  if (topOf(amp) <= 0.02) return amp;
  let lo = 0;
  let hi = amp;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) * 0.5;
    if (topOf(mid) <= 0.02) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** 왼쪽 동공 월드 중심·반지름을 오른쪽 재질 유니폼에 전달 */
function updatePupilOverlapUniforms(poseL = null, poseR = null) {
  if (!pupilLeftRoot || !pupilRightRoot) return null;
  pupilLeftRoot.updateMatrixWorld(true);
  pupilRightRoot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(pupilLeftRoot);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);
  // 타원 근사: 포즈 있으면 a/b·회전, 없으면 AABB
  const rL = dragWaitPupilRadius("L");
  let radX = Math.max(size.x, size.y) * 0.5;
  let radY = radX;
  let angle = 0;
  if (poseL?.ellipse) {
    radX = poseL.ellipse.a;
    radY = poseL.ellipse.b;
    angle = poseL.rotZ || 0;
  } else if (poseL) {
    radX = rL * Math.max(0.05, poseL.sx || 1);
    radY = rL * Math.max(0.05, poseL.sy || 1);
    angle = poseL.rotZ || 0;
  }
  const wave = dragWait?.introWave || { amp: 0, k: 6, phaseL: 0 };
  // 물결 최외곽을 그림자 타원에도 반영
  const wavePad = 1 + Math.max(0, wave.amp || 0);
  radX *= wavePad;
  radY *= wavePad;
  const radius = Math.max(radX, radY);

  let updated = 0;
  pupilRightRoot.traverse((o) => {
    const u = o.isMesh && o.material?.uniforms;
    if (!u?.uCasterCenter) return;
    u.uCasterCenter.value.copy(center);
    u.uCasterRadius.value = radius;
    if (u.uCasterRadX) u.uCasterRadX.value = radX;
    if (u.uCasterRadY) u.uCasterRadY.value = radY;
    if (u.uCasterAngle) u.uCasterAngle.value = angle;
    if (u.uCasterWaveAmp) u.uCasterWaveAmp.value = wave.amp || 0;
    if (u.uCasterWaveK) u.uCasterWaveK.value = wave.k || 6;
    if (u.uCasterWavePhase) u.uCasterWavePhase.value = wave.phaseL || 0;
    u.uOverlapOn.value = 1;
    u.uOverlapAmt.value = PUPILS.material?.overlapShadowAmt ?? 0.55;
    u.uOverlapSoft.value = PUPILS.material?.overlapShadowSoft ?? 0.14;
    updated++;
  });
  return { center: center.toArray(), radius, radX, radY, angle, updated };
}

/** 동공 전용 DirectionalLight — layers=1만. 공통 조명 불변. */
function ensurePupilKeyLight() {
  const M = PUPILS.material || {};
  // 볼륨 명암 셰이더는 lights:false — 키광을 끄지 않으면 Ambient만으로도 안 뜨지만
  // Lambert 폴백과 섞일 때 중복 방지를 위해 useVolumeShade면 intensity 강제 0.
  const volumeOn = M.useVolumeShade !== false;
  const inten = volumeOn ? 0 : M.lightIntensity ?? 0.7;
  const dir = M.shadeDir || M.lightDir || [-0.85, 0.55, 0.35];
  const col = M.lightColor || [1, 0.98, 0.95];
  if (!pupilKeyLight) {
    pupilKeyLight = new THREE.DirectionalLight(
      new THREE.Color(col[0], col[1], col[2]),
      inten
    );
    pupilKeyLight.name = "pupilKeyLight";
    pupilKeyLight.layers.set(1);
    pupilKeyLight.castShadow = false;
    sceneBehind?.add(pupilKeyLight);
  } else {
    pupilKeyLight.color.setRGB(col[0], col[1], col[2]);
    pupilKeyLight.intensity = inten;
  }
  pupilKeyLight.visible = inten > 1e-6;
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  pupilKeyLight.position.set(
    (dir[0] / len) * 2000,
    (dir[1] / len) * 2000,
    (dir[2] / len) * 2000
  );
  return pupilKeyLight;
}

/** PUPILS.material 수치로 동공 재질·키광 재적용 */
function reapplyPupilMaterials() {
  if (pupilLeftRoot) applyPupilMaterial(pupilLeftRoot, { receiveOverlapShadow: false });
  if (pupilRightRoot) applyPupilMaterial(pupilRightRoot, { receiveOverlapShadow: true });
  ensurePupilKeyLight();
  const overlap = updatePupilOverlapUniforms();
  renderOnce();
  const M = PUPILS.material || {};
  return {
    shadeDir: M.shadeDir,
    shadeLitHex: M.shadeLitHex,
    shadeWidth: M.shadeWidth,
    shadeAmt: M.shadeAmt,
    shadePow: M.shadePow,
    rimHex: M.rimHex,
    rimAmt: M.rimAmt,
    rimPow: M.rimPow,
    rimStart: M.rimStart,
    overlapShadowAmt: M.overlapShadowAmt,
    overlapShadowSoft: M.overlapShadowSoft,
    overlap,
    lightIntensity: pupilKeyLight?.intensity ?? null,
    keyVisible: pupilKeyLight?.visible ?? null,
    flattenZ: PUPILS.glbCorrection?.flattenZ,
  };
}

/**
 * flattenZ만 변경 — XY fit·위치 유지 (자동 fit/정규화 없음).
 * scale.z = scale.x × flattenZ
 */
function setPupilFlattenZ(flattenZ) {
  const flat = Number(flattenZ);
  if (!Number.isFinite(flat) || flat <= 0) return null;
  if (PUPILS.glbCorrection) PUPILS.glbCorrection.flattenZ = flat;
  for (const wrap of [pupilLeftRoot, pupilRightRoot]) {
    if (!wrap) continue;
    const sx = wrap.scale.x;
    wrap.scale.z = sx * flat;
    wrap.updateMatrixWorld(true);
  }
  updatePupilOverlapUniforms();
  renderOnce();
  return getPupilDepthReport(flat);
}

function worldBoxOf(obj) {
  if (!obj) return null;
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  return {
    min: box.min.toArray(),
    max: box.max.toArray(),
    size: size.toArray(),
    center: center.toArray(),
  };
}

/** 동공 깊이·화면 AABB·유리 교차 여부 */
function getPupilDepthReport(flattenZ = PUPILS.glbCorrection?.flattenZ) {
  const left = worldBoxOf(pupilLeftRoot);
  const right = worldBoxOf(pupilRightRoot);
  const glass = worldBoxOf(glassEyesRoot);
  const boardL = pupilLeftRoot ? worldAabbToBoardBox(pupilLeftRoot) : null;
  const boardR = pupilRightRoot ? worldAabbToBoardBox(pupilRightRoot) : null;

  const overlapZ = (a, b) => {
    if (!a || !b) return null;
    const lo = Math.max(a.min[2], b.min[2]);
    const hi = Math.min(a.max[2], b.max[2]);
    return { overlap: hi - lo, pupilZ: [a.min[2], a.max[2]], glassZ: [b.min[2], b.max[2]] };
  };

  const scales = [pupilLeftRoot, pupilRightRoot].map((w) =>
    w
      ? {
          name: w.name,
          scale: [w.scale.x, w.scale.y, w.scale.z],
          flattenApplied: w.scale.x > 1e-8 ? w.scale.z / w.scale.x : null,
        }
      : null
  );

  const olL = overlapZ(left, glass);
  const olR = overlapZ(right, glass);
  // 월드 Z↑ = 카메라 쪽. 동공 maxZ가 유리 minZ를 넘으면 유리 공동 안으로 침범 가능.
  const intersectsGlass =
    (olL && olL.overlap > 0) || (olR && olR.overlap > 0);

  return {
    flattenZ,
    scales,
    boardLeft: boardL,
    boardRight: boardR,
    worldLeft: left,
    worldRight: right,
    worldGlass: glass,
    overlapLeft: olL,
    overlapRight: olR,
    intersectsGlass,
    material: (() => {
      let m = null;
      pupilLeftRoot?.traverse((o) => {
        if (o.isMesh && o.material && !m) {
          m = {
            type: o.material.type,
            color: o.material.color?.getHexString?.() ?? null,
            metalness: o.material.metalness ?? null,
            roughness: o.material.roughness ?? null,
            envMapIntensity: o.material.envMapIntensity ?? null,
            lights: o.material.lights !== false && !o.material.isShaderMaterial,
          };
        }
      });
      return m;
    })(),
    pupilKeyLight: pupilKeyLight
      ? {
          intensity: pupilKeyLight.intensity,
          layerMask: pupilKeyLight.layers.mask,
        }
      : null,
  };
}

/** 사선 카메라 — 깊이·교차 육안 확인용. false면 정면 복귀. */
function setPupilObliqueView(on = true) {
  if (!camera) return false;
  if (on) {
    camera.position.set(720, 180, 5000);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 1400);
  } else {
    camera.position.set(0, 0, 5000);
    camera.up.set(0, 1, 0);
    camera.rotation.set(0, 0, 0);
    camera.lookAt(0, 0, 0);
  }
  camera.updateProjectionMatrix();
  renderOnce();
  return !!on;
}

/**
 * 캡처용 동공 재질 전환.
 * mode "unlit" | "lit" — lit는 현재 PUPILS 볼륨 명암(또는 폴백) 재적용.
 */
function setPupilMaterialMode(mode = "lit", colorHex = null) {
  const unlit = mode === "unlit";
  if (colorHex && PUPILS.material && !unlit) {
    // 일시 알베도만 바꾸고 재적용 (PUPILS 저장값은 호출측이 복구)
    PUPILS.material.colorHex = colorHex;
  }
  if (unlit) {
    const make = () =>
      new THREE.ShaderMaterial({
        lights: false,
        fog: false,
        toneMapped: false,
        depthWrite: true,
        depthTest: true,
        uniforms: { uBlack: { value: new THREE.Color(0, 0, 0) } },
        vertexShader: `
          void main() {
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uBlack;
          void main() { gl_FragColor = vec4(uBlack, 1.0); }
        `,
      });
    for (const root of [pupilLeftRoot, pupilRightRoot]) {
      root?.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.material = make();
        obj.layers.set(1);
      });
    }
    if (pupilKeyLight) {
      pupilKeyLight.visible = false;
      pupilKeyLight.intensity = 0;
    }
    renderOnce();
  } else {
    reapplyPupilMaterials();
  }
  return {
    mode,
    colorHex: unlit ? null : PUPILS.material?.colorHex,
    flattenZ: PUPILS.glbCorrection?.flattenZ,
    pupilKey: pupilKeyLight
      ? {
          intensity: pupilKeyLight.intensity,
          visible: pupilKeyLight.visible,
          mask: pupilKeyLight.layers.mask,
        }
      : null,
  };
}

/**
 * 동공 전용 키광 세기만 변경 (공통 조명 불변).
 * 캡처·대비 실험용.
 */
function setPupilLightIntensity(intensity) {
  const v = Number(intensity);
  if (!Number.isFinite(v) || v < 0) return null;
  if (PUPILS.material) PUPILS.material.lightIntensity = v;
  ensurePupilKeyLight();
  if (pupilKeyLight) pupilKeyLight.intensity = v;
  renderOnce();
  return { lightIntensity: v };
}

/** 유리 메시 visible만 토글 — 재질·배치·크기 불변 */
function setGlassVisible(visible = true) {
  const v = !!visible;
  glassEyesRoot?.traverse((obj) => {
    if (obj.isMesh) obj.visible = v;
  });
  if (glassEyesRoot) glassEyesRoot.visible = v;
  renderOnce();
  return { glassVisible: v };
}

/**
 * pupil.glb 하나 → 좌·우 복제.
 * layout 박스로 크기·겹침 유지. 그룹 + 개별 자식으로 따로 이동 가능.
 */
async function addPupils() {
  pupilsGroup = new THREE.Group();
  pupilsGroup.name = "pupilsGroup";

  const origin = boardToWorld(
    PUPILS.groupOriginX,
    PUPILS.groupOriginY,
    PUPILS.z
  );
  pupilsGroup.position.set(origin.x, origin.y, origin.z);

  let sourceScene;
  try {
    const t0 = performance.now();
    const gltf = await tryLoadGlb(PUPILS.glb);
    loadReport.notes.push(
      `pupil.glb 로드 ${(performance.now() - t0).toFixed(0)}ms`
    );
    loadReport.usedGlb.push(PUPILS.glb);
    sourceScene = gltf.scene;
  } catch (err) {
    loadReport.failed.push(PUPILS.glb);
    loadReport.notes.push("pupil.glb 로드 실패 — 동공 없음");
    scene.add(pupilsGroup);
    return;
  }

  for (const [side, cfg] of [
    ["left", PUPILS.left],
    ["right", PUPILS.right],
  ]) {
    const clone = sourceScene.clone(true);
    applyPupilMaterial(clone, { receiveOverlapShadow: side === "right" });

    const fitCfg = {
      x: cfg.x,
      y: cfg.y,
      w: cfg.w,
      h: cfg.h,
      z: 0,
      rotate: 0,
      glbCorrection: { ...(PUPILS.glbCorrection || {}) },
    };
    const wrap = fitGlbIntoBox(clone, fitCfg, { opaque: false, place: false }).wrap;
    wrap.name = side === "left" ? "pupilLeft" : "pupilRight";

    // 그룹 원점 대비 로컬 위치(작업판 → 월드 Y 반전)
    const cx = cfg.x + cfg.w / 2 + (cfg.offsetX || 0);
    const cy = cfg.y + cfg.h / 2 + (cfg.offsetY || 0);
    const world = boardToWorld(cx, cy, 0);
    // 왼쪽을 앞으로 — 겹침 세로 이음선(z-fight) 방지. 화면 크기·겹침은 layout 박스 유지.
    const localZ = side === "left" ? 40 : 0;
    wrap.position.set(world.x - origin.x, world.y - origin.y, localZ);

    // glbCorrection 오프셋(작업판 기준). flattenZ는 fitGlbIntoBox에서 이미 적용.
    const corr = PUPILS.glbCorrection || {};
    wrap.position.x += corr.offsetX || 0;
    wrap.position.y -= corr.offsetY || 0;

    pupilsGroup.add(wrap);
    if (side === "left") pupilLeftRoot = wrap;
    else pupilRightRoot = wrap;

    const flat = PUPILS.glbCorrection?.flattenZ ?? 1;
    loadReport.notes.push(
      `pupil ${side}: fitScaleXY=${wrap.scale.x.toFixed(4)}, scaleZ=${wrap.scale.z.toFixed(4)} (flattenZ=${flat}), mat=${wrap.children[0]?.material?.type || wrap.children[0]?.children?.[0]?.material?.type || "?"}`
    );
  }

  ensurePupilKeyLight();
  updatePupilOverlapUniforms();
  sceneBehind.add(pupilsGroup);
  const report = getPupilDepthReport();
  const gap =
    report.overlapLeft && report.worldGlass
      ? {
          pupilMaxZ: report.worldLeft?.max?.[2],
          glassMinZ: report.worldGlass?.min?.[2],
          gapZ:
            report.worldGlass && report.worldLeft
              ? report.worldGlass.min[2] - report.worldLeft.max[2]
              : null,
          intersectsGlass: report.intersectsGlass,
        }
      : null;
  loadReport.notes.push(
    `pupil material: volumeShade lit=${PUPILS.material?.shadeLitHex} rim=${PUPILS.material?.rimAmt} overlapSh=${PUPILS.material?.overlapShadowAmt}; flattenZ=${report.flattenZ}; gapZ=${gap?.gapZ?.toFixed?.(1) ?? "?"}; intersectsGlass=${report.intersectsGlass}`
  );
}

/** 배경판 영역 — fullBoard면 작업판+타이틀오버플로 전체 */
function computeGlassBgBoardRect() {
  if (GLASS_BG.fullBoard) {
    const b = GLASS_BG.bleed ?? 0;
    const o = titleOverflowBoard || 0;
    return {
      x: -b,
      y: -o - b,
      w: DESIGN.w + b * 2,
      h: DESIGN.h + o + b * 2,
      rotate: 0,
      z: GLASS_BG.z,
    };
  }
  const g = GLASS_EYES;
  const top = Math.max(g.y - GLASS_BG.padTop, GLASS_BG.topMinY);
  const left = g.x - GLASS_BG.padX;
  const right = g.x + g.w + GLASS_BG.padX;
  const bottom = g.y + g.h + GLASS_BG.padBottom;
  return {
    x: left,
    y: top,
    w: right - left,
    h: bottom - top,
    rotate: 0,
    z: GLASS_BG.z,
  };
}

/** CSS --scene-scale (작업판→화면 확대). transform 기준 선명도 계산용 */
function getSceneCssScale() {
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue("--scene-scale")
    .trim();
  const fromCss = parseFloat(raw);
  if (Number.isFinite(fromCss) && fromCss > 1e-6) return fromCss;
  if (sceneElRef) {
    const rect = sceneElRef.getBoundingClientRect();
    const cw = sceneElRef.clientWidth || DESIGN.w;
    if (cw > 1e-6) return Math.max(rect.width / cw, 1e-6);
  }
  return 1;
}

/**
 * 렌더러 픽셀비 = devicePixelRatio × scene-scale (CSS 확대 보정).
 * 상한 pixelRatioCap (기본 3 — Retina에서 1:1 버퍼).
 */
function computeSharpPixelRatio() {
  const dpr = window.devicePixelRatio || 1;
  const sceneScale = getSceneCssScale();
  return Math.min(dpr * sceneScale, pixelRatioCap);
}

/** WHO AM D 캔버스 텍스처 배율 — 화면 픽셀 기준으로 최소 1:1 */
function computeTitleTexScale(cfg = TITLE_3D) {
  const base = cfg.texScale || 2;
  const sharp = computeSharpPixelRatio();
  return Math.max(2, base, sharp);
}

/**
 * WHO AM D 텍스처 생성 (투명 배경).
 * texScale은 화면 선명도(dpr×scene-scale)에 맞춤. 리사이즈 시 재생성.
 * HTML h1과 동일한 폰트·자간·박스. 잉크 하단 = glyphBottomY 정렬.
 */
function buildTitleTexture(cfg, texScaleOverride = null) {
  const texScale = Math.max(
    2,
    texScaleOverride != null ? texScaleOverride : computeTitleTexScale(cfg)
  );
  const fontSize = cfg.fontSize;
  const letterPx = (cfg.letterSpacing || 0) * fontSize;
  const text = cfg.text || "WHO AM D";
  const family = cfg.fontFamily || '"Archivo Black", sans-serif';

  const measure = document.createElement("canvas").getContext("2d");
  measure.font = `400 ${fontSize}px ${family}`;
  let textW = 0;
  for (let i = 0; i < text.length; i++) {
    textW += measure.measureText(text[i]).width;
    if (i < text.length - 1) textW += letterPx;
  }
  const pad = Math.ceil(fontSize * 0.25);
  const boxW = Math.max(cfg.w, textW + pad * 2);
  const boxH = Math.ceil(fontSize * 1.35);

  const cw = Math.ceil(boxW * texScale);
  const ch = Math.ceil(boxH * texScale);
  const c = document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext("2d");
  ctx.setTransform(texScale, 0, 0, texScale, 0, 0);
  ctx.clearRect(0, 0, boxW, boxH);
  ctx.font = `400 ${fontSize}px ${family}`;
  ctx.fillStyle = cfg.color || "#ffffff";
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  // HTML과 같이 박스 왼쪽부터. baseline은 박스 안에서 잉크가 들어가게.
  const baseline = fontSize * 0.92;
  const charSpans = [];
  let x = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const cwCh = measure.measureText(ch).width;
    charSpans.push({ ch, x0: x, x1: x + cwCh, i });
    ctx.fillText(ch, x, baseline);
    x += cwCh + letterPx;
  }

  // 잉크 bounds (텍스처 px → 보드 px)
  const data = ctx.getImageData(0, 0, cw, ch).data;
  let topPx = ch;
  let bottomPx = 0;
  let leftPx = cw;
  let rightPx = 0;
  for (let y = 0; y < ch; y++) {
    for (let px = 0; px < cw; px++) {
      if (data[(y * cw + px) * 4 + 3] > 12) {
        if (y < topPx) topPx = y;
        if (y > bottomPx) bottomPx = y;
        if (px < leftPx) leftPx = px;
        if (px > rightPx) rightPx = px;
      }
    }
  }
  if (bottomPx < topPx) {
    topPx = 0;
    bottomPx = ch - 1;
    leftPx = 0;
    rightPx = cw - 1;
  }

  const inkTop = topPx / texScale;
  const inkBottom = (bottomPx + 1) / texScale;
  const inkLeft = leftPx / texScale;
  // 박스 top을 옮겨 잉크 하단 = glyphBottomY
  const boxTop = cfg.glyphBottomY - inkBottom;
  const overflow = Math.max(0, -(boxTop + inkTop));

  // 글자별 보이는 잉크(알파) 위·아래 — 보드 Y
  const letters = {};
  for (const span of charSpans) {
    if (span.ch === " ") continue;
    const x0 = Math.max(0, Math.floor(span.x0 * texScale) - 2);
    const x1 = Math.min(cw - 1, Math.ceil(span.x1 * texScale) + 2);
    let t = ch;
    let b = -1;
    let l = cw;
    let r = -1;
    for (let y = 0; y < ch; y++) {
      for (let px = x0; px <= x1; px++) {
        if (data[(y * cw + px) * 4 + 3] > 12) {
          if (y < t) t = y;
          if (y > b) b = y;
          if (px < l) l = px;
          if (px > r) r = px;
        }
      }
    }
    if (b < t) continue;
    const top = boxTop + t / texScale;
    const bottom = boxTop + (b + 1) / texScale;
    const key = span.ch;
    // 같은 글자 여러 개면 첫 번째만(WHO의 O)
    if (letters[key]) continue;
    letters[key] = {
      ch: key,
      top,
      bottom,
      mid: (top + bottom) * 0.5,
      left: cfg.x + l / texScale,
      right: cfg.x + (r + 1) / texScale,
      index: span.i,
    };
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;

  return {
    texture: tex,
    boxW,
    boxH,
    boxTop,
    overflow,
    inkTop,
    inkBottom,
    inkLeft,
    letters,
  };
}

async function addTitlePlane() {
  const cfg = TITLE_3D || {};
  try {
    if (document.fonts?.load) {
      await document.fonts.load(`400 ${cfg.fontSize}px Archivo Black`);
      await document.fonts.ready;
    }
  } catch {
    /* continue with fallback */
  }

  const texScale = computeTitleTexScale(cfg);
  const built = buildTitleTexture(cfg, texScale);
  titleOverflowBoard = built.overflow;
  titleTexScaleApplied = texScale;
  titleLetterInk = built.letters || null;
  if (titleLetterInk?.O) {
    loadReport.notes.push(
      `WHO AM D O ink boardY top=${titleLetterInk.O.top.toFixed(1)} mid=${titleLetterInk.O.mid.toFixed(1)} bottom=${titleLetterInk.O.bottom.toFixed(1)}`
    );
  }

  const mat = new THREE.MeshBasicMaterial({
    map: built.texture,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(built.boxW, built.boxH),
    mat
  );
  const cx = cfg.x + built.boxW / 2;
  const cy = built.boxTop + built.boxH / 2;
  const pos = boardToWorld(cx, cy, cfg.z ?? -200);
  mesh.position.set(pos.x, pos.y, cfg.z ?? -200);
  mesh.name = "titleWhoAmD";
  mesh.renderOrder = 1;
  mesh.layers.set(0);
  titleMesh = mesh;
  sceneBehind.add(mesh);

  // 씬 CSS 높이를 overflow에 맞추고(리플로우) 이후 resize가 올바른 clientHeight를 쓰게.
  document.documentElement.style.setProperty(
    "--title-overflow",
    String(titleOverflowBoard)
  );
  document.documentElement.classList.add("canvas-unify");
  if (sceneElRef) void sceneElRef.offsetHeight;

  loadReport.notes.push(
    `WHO AM D 텍스처 ${built.boxW.toFixed(0)}×${built.boxH.toFixed(0)} @ top=${built.boxTop.toFixed(1)}, overflow=${built.overflow.toFixed(1)}px, texScale=${texScale.toFixed(2)}`
  );
  return built;
}

/**
 * 리사이즈 시 scene-scale/dpr이 바뀌면 WHO AM D 텍스처만 더 선명하게 교체.
 * 메시 보드 크기·위치는 유지 (배치 불변).
 */
function refreshTitleTextureIfNeeded() {
  if (!titleMesh || !titleMesh.material) return false;
  const cfg = TITLE_3D || {};
  const next = computeTitleTexScale(cfg);
  if (Math.abs(next - titleTexScaleApplied) < 0.05) return false;

  const built = buildTitleTexture(cfg, next);
  const oldMap = titleMesh.material.map;
  titleMesh.material.map = built.texture;
  titleMesh.material.needsUpdate = true;
  if (oldMap && oldMap !== built.texture) {
    oldMap.dispose?.();
  }
  titleTexScaleApplied = next;
  titleOverflowBoard = built.overflow;
  titleLetterInk = built.letters || titleLetterInk;
  loadReport.notes.push(
    `WHO AM D 텍스처 갱신 texScale=${next.toFixed(2)} (dpr×scene-scale)`
  );
  return true;
}

/**
 * 배경판 UV.
 * cover 박스는 뷰포트∪배경판(타이틀 오버플로·bleed 포함).
 * 뷰포트만 기준으로 맞추면 판 상단(y<0)이 v<0 → ClampToEdge로
 * 이미지 윗줄 색이 ~오버플로 높이의 평평한 가로 띠+경계선으로 보임.
 *
 * GLASS_BG.scaleY:
 * - 1: cover + 중앙
 * - >1: 이미지 윗변=판/화면 윗변 고정, 세로만 늘림. 좌우 cover 유지.
 */
function updateGlassBackgroundUVs() {
  if (!glassBgMesh || !glassBgTexture || !sceneElRef || !glassBgBoardRect) return;

  const img = glassBgTexture.image;
  if (!img || !img.width) return;

  const sceneRect = sceneElRef.getBoundingClientRect();
  const scale = sceneRect.width / DESIGN.w;
  const r = glassBgBoardRect;
  const plateLeft = sceneRect.left + r.x * scale;
  const plateTop = sceneRect.top + r.y * scale;
  const plateW = r.w * scale;
  const plateH = r.h * scale;

  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  const viewLeft = -1;
  const viewTop = -1;
  const viewRight = vw + 1;
  const viewBottom = vh + 1;

  // 스크롤 바운스·타이틀 오버플로까지 끊김 없이 덮도록 합집합
  const boxLeft = Math.min(viewLeft, plateLeft);
  const boxTop = Math.min(viewTop, plateTop);
  const boxRight = Math.max(viewRight, plateLeft + plateW);
  const boxBottom = Math.max(viewBottom, plateTop + plateH);
  const boxW = Math.max(boxRight - boxLeft, 1);
  const boxH = Math.max(boxBottom - boxTop, 1);

  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  const cover = Math.max(boxW / imgW, boxH / imgH);
  const scaleY = Math.max(Number(GLASS_BG.scaleY) || 1, 1e-6);
  const dispW = imgW * cover;
  const dispH = imgH * cover * scaleY;
  const offX = boxLeft + (boxW - dispW) / 2;
  // scaleY>1: 윗변 고정(판 상단=이미지 상단). scaleY=1: 중앙.
  const offY =
    scaleY > 1 + 1e-6 ? boxTop : boxTop + (boxH - dispH) / 2;

  const u0 = (plateLeft - offX) / dispW;
  const u1 = (plateLeft + plateW - offX) / dispW;
  const v0 = (plateTop - offY) / dispH;
  const v1 = (plateTop + plateH - offY) / dispH;

  glassBgTexture.offset.set(u0, 1 - v1);
  glassBgTexture.repeat.set(u1 - u0, v1 - v0);
  glassBgTexture.needsUpdate = true;
}

async function addGlassBackgroundPlate() {
  if (GLASS_BG.enabled === false) {
    loadReport.notes.push(
      "유리 뒤 배경 판 OFF — HTML .page-bg가 비침(테두리 선 없음)"
    );
    return;
  }
  try {
    const bgTex = await loadTexture(GLASS_BG.src);
    // 페이지 <img>와 동일 — sRGB, 톤매핑/조명 없음
    bgTex.colorSpace = THREE.SRGBColorSpace;
    bgTex.wrapS = THREE.ClampToEdgeWrapping;
    bgTex.wrapT = THREE.ClampToEdgeWrapping;
    bgTex.flipY = true;
    bgTex.generateMipmaps = false;
    bgTex.minFilter = THREE.LinearFilter;
    bgTex.magFilter = THREE.LinearFilter;
    glassBgTexture = bgTex;

    glassBgBoardRect = computeGlassBgBoardRect();

    const mat = new THREE.MeshBasicMaterial({
      map: bgTex,
      transparent: false,
      depthWrite: true,
      depthTest: true,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    });

    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(glassBgBoardRect.w, glassBgBoardRect.h),
      mat
    );
    const pos = boxCenterWorld(glassBgBoardRect, GLASS_BG.z);
    mesh.position.set(pos.x, pos.y, pos.z);
    mesh.name = "glassBackground";
    // 조명 레이어와 무관 — Basic + toneMapped false
    mesh.layers.set(0);
    glassBgMesh = mesh;
    sceneBehind.add(mesh);

    updateGlassBackgroundUVs();
    loadReport.notes.push(
      `유리 뒤 배경 판: ${glassBgBoardRect.w.toFixed(0)}×${glassBgBoardRect.h.toFixed(0)} @ (${glassBgBoardRect.x},${glassBgBoardRect.y}), sRGB·toneMapped=false${GLASS_BG.fullBoard ? ", fullBoard" : ""}`
    );
  } catch (err) {
    loadReport.failed.push(GLASS_BG.src);
    loadReport.notes.push(`유리 배경 판 실패: ${err && err.message}`);
  }
}

/**
 * 유리 재질.
 * - Tripo map 제거, 흰·무틴트.
 * - UV 없음 → thicknessMap 불가. onBeforeCompile로 법선 기울기 두께.
 * - 유리는 sceneBehind (transmission이 뒤·동공 샘플).
 */
/** 좌·우 유리공 월드 중심 + 시임 X (배치 후 wrap 기준) */
function getGlassSeamParams(wrap, finalScale) {
  const leftC = new THREE.Vector3();
  const rightC = new THREE.Vector3();
  let foundL = false;
  let foundR = false;
  if (wrap) {
    wrap.updateMatrixWorld(true);
    wrap.traverse((obj) => {
      const n = obj.name || "";
      if (/sphere left/i.test(n)) {
        obj.getWorldPosition(leftC);
        foundL = true;
      } else if (/sphere right/i.test(n)) {
        obj.getWorldPosition(rightC);
        foundR = true;
      }
    });
  }
  if (!foundL || !foundR) {
    // 폴백: manualAlign 중심 + GLB 노드 로컬 오프셋
    const m = GLASS_EYES.manualAlign || {};
    const cx = m.cx ?? GLASS_EYES.x + GLASS_EYES.w / 2;
    const cy = m.cy ?? GLASS_EYES.y + GLASS_EYES.h / 2;
    const z = m.z ?? GLASS_EYES.z;
    const origin = boardToWorld(cx, cy, z);
    const s = finalScale > 1e-6 ? finalScale : 1;
    const flat = m.flattenZ ?? 1;
    leftC.set(origin.x - 0.82 * s, origin.y, z - 0.08 * s * flat);
    rightC.set(origin.x + 0.82 * s, origin.y, z + 0.08 * s * flat);
  }
  const seamX = (leftC.x + rightC.x) * 0.5;
  const seamBlendPx = GLASS_EYES.seamBlendPx ?? 24;
  const seamHalf = seamBlendPx * 0.5;
  const seamThickMul = GLASS_EYES.seamThickMul ?? 0.04;
  return { leftC, rightC, seamX, seamHalf, seamThickMul, seamBlendPx };
}

function makeGlassCubeTarget(size) {
  // mipmap 없이 직접 textureCube 샘플 — generateMipmaps만 켜고 생성 안 하면 검정으로 나옴
  return new THREE.WebGLCubeRenderTarget(size, {
    format: THREE.RGBAFormat,
    type: THREE.HalfFloatType,
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
}

/** CubeCamera RT·카메라 준비 (해상도 변경 시 재생성) */
function ensureGlassSceneCubes() {
  const R = GLASS_EYES.reflection || {};
  const size = Math.max(64, R.cubeSize ?? 256);
  const near = R.cubeNear ?? 8;
  const far = R.cubeFar ?? 9000;
  const needNew =
    !glassCubeRT ||
    glassCubeRT.width !== size ||
    !glassCubeCam ||
    glassCubeCam.near !== near ||
    glassCubeCam.far !== far;
  if (!needNew) return;

  glassCubeRT?.dispose();
  glassCubeRT_L?.dispose();
  glassCubeRT_R?.dispose();

  glassCubeRT = makeGlassCubeTarget(size);
  glassCubeRT_L = makeGlassCubeTarget(size);
  glassCubeRT_R = makeGlassCubeTarget(size);
  glassCubeCam = new THREE.CubeCamera(near, far, glassCubeRT);
  glassCubeCamL = new THREE.CubeCamera(near, far, glassCubeRT_L);
  glassCubeCamR = new THREE.CubeCamera(near, far, glassCubeRT_R);
  // 오브젝트(layer0)만 — 유리·동공은 캡처 전 hide
  for (const cam of [glassCubeCam, glassCubeCamL, glassCubeCamR]) {
    cam.layers.set(0);
  }
}

/** 대리 손 전용 Cube RT (기존 유리광 Cube와 완전 분리) */
function ensureProxyHandCube() {
  const R = GLASS_EYES.reflection || {};
  const size = Math.max(64, R.cubeSize ?? 256);
  const near = R.cubeNear ?? 8;
  const far = R.cubeFar ?? 9000;
  const needNew =
    !proxyHandCubeRT ||
    proxyHandCubeRT.width !== size ||
    !proxyHandCam ||
    proxyHandCam.near !== near ||
    proxyHandCam.far !== far;
  if (!needNew) return;
  proxyHandCubeRT?.dispose();
  proxyHandCubeRT = makeGlassCubeTarget(size);
  proxyHandCam = new THREE.CubeCamera(near, far, proxyHandCubeRT);
  proxyHandCam.layers.set(0);
}

/**
 * 왼공 반지름(월드). sphere left 메시 바운딩 우선, 없으면 0.95×finalScale.
 */
function estimateLeftBallRadius() {
  const seam = glassEyesRoot
    ? getGlassSeamParams(glassEyesRoot, glassFinalScale)
    : null;
  if (!seam || !glassEyesRoot) {
    return Math.max(80, (glassFinalScale || 200) * 0.95);
  }
  let radius = 0;
  glassEyesRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    const n = obj.name || "";
    if (!/sphere left/i.test(n)) return;
    const box = new THREE.Box3().setFromObject(obj);
    const size = new THREE.Vector3();
    box.getSize(size);
    radius = Math.max(radius, 0.5 * Math.max(size.x, size.y, size.z));
  });
  if (radius < 1e-3) {
    radius = Math.max(80, (glassFinalScale || 200) * 0.95);
  }
  return radius;
}

/**
 * 목표 맺힘 지점: 왼공에서 실제 손 아래쪽 인접 유리면.
 * 직교 시선 I=(0,0,-1) 고정 → R = reflect(I, N).
 * 배치 방향 = Cube(왼공) 중심 기준 normalize(R).
 */
function computeProxyHandTarget() {
  if (!glassEyesRoot) return { ok: false, reason: "no glass" };
  const hand =
    sceneFront?.getObjectByName("hand") ||
    sceneBehind?.getObjectByName("hand") ||
    null;
  if (!hand) return { ok: false, reason: "no hand" };

  hand.updateMatrixWorld(true);
  glassEyesRoot.updateMatrixWorld(true);
  const seam = getGlassSeamParams(glassEyesRoot, glassFinalScale);
  const C = seam.leftC.clone();
  const radius = estimateLeftBallRadius();

  const box = new THREE.Box3().setFromObject(hand);
  const handCenter = new THREE.Vector3();
  box.getCenter(handCenter);
  // 손 하단(월드 Y 최소 = 화면에서 손 아래쪽)
  const handBelow = new THREE.Vector3(
    (box.min.x + box.max.x) * 0.5,
    box.min.y,
    (box.min.z + box.max.z) * 0.5
  );

  // 손 아래 인접 → 손 하단을 겨냥하되 공 중심에서 약간 아래로 보정
  const aim = handBelow.clone();
  aim.y -= radius * 0.08;
  const N = aim.clone().sub(C).normalize();
  const P = C.clone().add(N.clone().multiplyScalar(radius));

  // 직교 카메라: 시선 방향 화면 전체 (0,0,-1) — 원근식 viewDir 금지
  const I = new THREE.Vector3(0, 0, -1);
  const R = I.clone().reflect(N).normalize();
  const placeDir = R.clone();

  const Pboard = worldToBoard(P.x, P.y, P.z);
  const Cboard = worldToBoard(C.x, C.y, C.z);

  return {
    ok: true,
    leftC: C.toArray(),
    leftCBoard: [Cboard.x, Cboard.y, Cboard.z],
    radius,
    targetPoint: P.toArray(),
    targetBoard: [Pboard.x, Pboard.y, Pboard.z],
    normal: N.toArray(),
    viewDir: I.toArray(),
    reflectDir: R.toArray(),
    placeDir: placeDir.toArray(),
    handCenter: handCenter.toArray(),
    handBelow: handBelow.toArray(),
    handSize: (() => {
      const s = new THREE.Vector3();
      box.getSize(s);
      return s.toArray();
    })(),
    cubeNear: (GLASS_EYES.reflection || {}).cubeNear ?? 8,
  };
}

/** 실제 손과 동일 회전·스케일의 숨김 복제본 (캡처에만 등장) */
function ensureProxyHandClone() {
  const hand =
    sceneFront?.getObjectByName("hand") ||
    sceneBehind?.getObjectByName("hand") ||
    null;
  if (!hand) return null;
  if (proxyHandClone && proxyHandClone.userData?.srcUuid === hand.uuid) {
    return proxyHandClone;
  }
  if (proxyHandClone) {
    proxyHandClone.parent?.remove(proxyHandClone);
    proxyHandClone.traverse((o) => {
      if (o.isMesh) {
        o.geometry?.dispose?.();
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose?.());
        else o.material?.dispose?.();
      }
    });
  }
  proxyHandClone = hand.clone(true);
  proxyHandClone.name = "__proxyHand";
  proxyHandClone.userData.srcUuid = hand.uuid;
  proxyHandClone.visible = false;
  proxyHandClone.traverse((o) => {
    o.layers.set(0);
    if (o.isMesh && o.material) {
      // 캡처에서 손 색 유지, 환경맵 반사는 끔(대리 손 자체 반사 노이즈 방지)
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const cloned = mats.map((m) => {
        const cm = m.clone();
        if ("envMap" in cm) cm.envMap = null;
        if ("envMapIntensity" in cm) cm.envMapIntensity = 0;
        cm.needsUpdate = true;
        return cm;
      });
      o.material = Array.isArray(o.material) ? cloned : cloned[0];
    }
  });
  sceneBehind.add(proxyHandClone);
  return proxyHandClone;
}

function disposeProxyHandMarker() {
  if (!proxyHandMarker) return;
  proxyHandMarker.parent?.remove(proxyHandMarker);
  proxyHandMarker.traverse((o) => {
    o.geometry?.dispose?.();
    o.material?.dispose?.();
  });
  proxyHandMarker = null;
}

/** 목표 맺힘 지점 표시(화면용). 캡처 후 dispose. */
function showProxyHandTargetMarker(target = null) {
  const info = target?.ok ? target : computeProxyHandTarget();
  if (!info?.ok) return info;
  disposeProxyHandMarker();
  const g = new THREE.Group();
  g.name = "__proxyHandTargetMark";
  const P = new THREE.Vector3().fromArray(info.targetPoint);
  const N = new THREE.Vector3().fromArray(info.normal);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(8, 14, 48),
    new THREE.MeshBasicMaterial({
      color: 0x00ffcc,
      side: THREE.DoubleSide,
      depthTest: false,
      transparent: true,
      opacity: 0.95,
    })
  );
  ring.position.copy(P).addScaledVector(N, 2);
  ring.lookAt(P.clone().add(N));
  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(5, 16, 16),
    new THREE.MeshBasicMaterial({
      color: 0xff2299,
      depthTest: false,
    })
  );
  dot.position.copy(P).addScaledVector(N, 4);
  // 법선·반사 방향 짧은 축
  const nArrow = new THREE.ArrowHelper(N, P, 60, 0x00ffcc, 12, 8);
  const rArrow = new THREE.ArrowHelper(
    new THREE.Vector3().fromArray(info.reflectDir),
    P,
    90,
    0xffaa00,
    14,
    10
  );
  g.add(ring, dot, nArrow, rArrow);
  g.renderOrder = 999;
  sceneFront.add(g);
  proxyHandMarker = g;
  renderOnce();
  return info;
}

/**
 * Cube 한 면 버퍼에서 손(비검정) 바운딩 px.
 * clear #000 기준 luma 임계.
 */
function measureCubeFaceHandPx(cubeTex, faceIndex, size = 256, lumaThr = 12) {
  if (!renderer || !cubeTex) return null;
  const sc = new THREE.Scene();
  sc.background = cubeTex;
  const cam = new THREE.PerspectiveCamera(90, 1, 0.05, 20);
  cam.position.set(0, 0, 0);
  const d = CUBE_FACE_LOOK[faceIndex];
  if (faceIndex === 2) cam.up.set(0, 0, -1);
  else if (faceIndex === 3) cam.up.set(0, 0, 1);
  else cam.up.set(0, 1, 0);
  cam.lookAt(d[0], d[1], d[2]);
  cam.updateProjectionMatrix();
  const rt = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
  });
  const prevRT = renderer.getRenderTarget();
  const prevTone = renderer.toneMapping;
  const prevOut = renderer.outputColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setRenderTarget(rt);
  renderer.clear();
  renderer.render(sc, cam);
  const buf = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
  renderer.setRenderTarget(prevRT);
  renderer.toneMapping = prevTone;
  renderer.outputColorSpace = prevOut;
  rt.dispose();

  let minX = size;
  let minY = size;
  let maxX = -1;
  let maxY = -1;
  let count = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const luma = 0.299 * buf[i] + 0.587 * buf[i + 1] + 0.114 * buf[i + 2];
      if (luma < lumaThr) continue;
      count++;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (count < 4) {
    return { face: CUBE_FACE_IDS[faceIndex], pxW: 0, pxH: 0, count: 0 };
  }
  // WebGL y-flip 감안 — 크기는 동일
  return {
    face: CUBE_FACE_IDS[faceIndex],
    pxW: maxX - minX + 1,
    pxH: maxY - minY + 1,
    count,
    bbox: [minX, minY, maxX, maxY],
  };
}

function measureProxyHandOnAllFaces(size = 256) {
  if (!proxyHandCubeRT?.texture) return null;
  const faces = {};
  let best = null;
  for (let i = 0; i < 6; i++) {
    const m = measureCubeFaceHandPx(proxyHandCubeRT.texture, i, size);
    faces[CUBE_FACE_IDS[i]] = m;
    if (m && (!best || m.pxW * m.pxH > best.pxW * best.pxH)) best = m;
  }
  return { size, faces, best };
}

/**
 * 대리 손만 왼공 Cube 캡처 (기존 glassCubeRT* · envMap 불변).
 * 배경 #000. 실제 손·다른 오브젝트 제외.
 * distance: Cube 중심→대리 손 (placeDir 방향).
 */
function captureProxyHandReflection(opts = {}) {
  if (!renderer || !sceneBehind || !glassEyesRoot) {
    return { ok: false, reason: "not ready" };
  }
  const target = computeProxyHandTarget();
  if (!target.ok) return target;

  const distance = Number(opts.distance ?? 720);
  const near = (GLASS_EYES.reflection || {}).cubeNear ?? 8;
  const radius = target.radius;
  // near clip · 유리 교차 거리 제외
  if (distance <= near + 2) {
    return {
      ok: false,
      reason: "near_clip",
      distance,
      near,
      target,
    };
  }
  if (distance <= radius + 8) {
    return {
      ok: false,
      reason: "glass_intersect",
      distance,
      radius,
      target,
    };
  }

  ensureProxyHandCube();
  const clone = ensureProxyHandClone();
  if (!clone) return { ok: false, reason: "no clone", target };

  const hand =
    sceneFront?.getObjectByName("hand") ||
    sceneBehind?.getObjectByName("hand") ||
    null;

  // 실제 손 월드 회전·스케일 유지, 위치만 placeDir×distance
  hand.updateMatrixWorld(true);
  const handPos = new THREE.Vector3();
  const handQuat = new THREE.Quaternion();
  const handScale = new THREE.Vector3();
  hand.matrixWorld.decompose(handPos, handQuat, handScale);

  const C = new THREE.Vector3().fromArray(target.leftC);
  const placeDir = new THREE.Vector3().fromArray(target.placeDir);
  const proxyPos = C.clone().addScaledVector(placeDir, distance);

  const prevParent = clone.parent;
  const prevVis = [];
  const seenVis = new Set();
  const pushVis = (obj) => {
    if (!obj || seenVis.has(obj)) return;
    seenVis.add(obj);
    prevVis.push([obj, obj.visible]);
  };
  // 캡처 중 전부 숨기고 대리 손만 (같은 오브젝트 중복 백업 금지 → 복원 시 최종 false 오염 방지)
  const hideRoots = [sceneBehind, sceneFront, sceneGlass].filter(Boolean);
  for (const root of hideRoots) {
    for (const c of root.children) {
      if (c.isLight || c.isCamera) continue;
      pushVis(c);
      c.visible = false;
    }
  }
  // 유리는 캡처 제외(교차·림 오염 방지) — 이미 children 루프에 있으면 pushVis가 스킵
  pushVis(glassEyesRoot);
  if (glassEyesRoot) glassEyesRoot.visible = false;
  pushVis(pupilsGroup);
  if (pupilsGroup) pupilsGroup.visible = false;
  pushVis(glassBgMesh);
  if (glassBgMesh) glassBgMesh.visible = false;
  pushVis(hand);
  if (hand) hand.visible = false;

  if (clone.parent !== sceneBehind) {
    sceneBehind.add(clone);
    moved.push(clone);
  }
  clone.visible = true;
  clone.position.copy(proxyPos);
  clone.quaternion.copy(handQuat);
  clone.scale.copy(handScale);
  clone.updateMatrixWorld(true);

  const prevRT = renderer.getRenderTarget();
  const prevAutoClear = renderer.autoClear;
  const prevTone = renderer.toneMapping;
  const prevOutput = renderer.outputColorSpace;
  const prevClear = new THREE.Color();
  renderer.getClearColor(prevClear);
  const prevClearAlpha = renderer.getClearAlpha();

  try {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.autoClear = true;
    renderer.setClearColor(new THREE.Color(0x000000), 0);

    proxyHandCam.position.copy(C);
    proxyHandCam.updateMatrixWorld(true);
    proxyHandCam.update(renderer, sceneBehind);
  } finally {
    clone.visible = false;
    for (const [c, v] of prevVis) c.visible = v;
    if (prevParent && clone.parent !== prevParent) {
      prevParent.add(clone);
    }
    renderer.setRenderTarget(prevRT);
    renderer.autoClear = prevAutoClear;
    renderer.toneMapping = prevTone;
    renderer.outputColorSpace = prevOutput;
    renderer.setClearColor(prevClear, prevClearAlpha);
  }

  // PMREM (진단·비교용). 유리 envMap에는 넣지 않음.
  if (!glassScenePmrem) glassScenePmrem = new THREE.PMREMGenerator(renderer);
  const prevProxyEnv = proxyHandPmremEnv;
  proxyHandPmremEnv = glassScenePmrem.fromCubemap(
    proxyHandCubeRT.texture
  ).texture;
  requestAnimationFrame(() => {
    if (prevProxyEnv && prevProxyEnv !== proxyHandPmremEnv) {
      prevProxyEnv.dispose?.();
    }
  });

  const facePx = measureProxyHandOnAllFaces(proxyHandCubeRT.width || 256);
  const dominantFace = facePx?.best?.face || null;
  // 배치 방향이 가리키는 주 면
  const ax = Math.abs(placeDir.x);
  const ay = Math.abs(placeDir.y);
  const az = Math.abs(placeDir.z);
  let dirFace = "pz";
  if (ax >= ay && ax >= az) dirFace = placeDir.x >= 0 ? "px" : "nx";
  else if (ay >= ax && ay >= az) dirFace = placeDir.y >= 0 ? "py" : "ny";
  else dirFace = placeDir.z >= 0 ? "pz" : "nz";

  proxyHandLastMeta = {
    ok: true,
    distance,
    target,
    proxyPos: proxyPos.toArray(),
    placeDir: placeDir.toArray(),
    dirFace,
    facePx,
    dominantFace,
    cubeSize: proxyHandCubeRT.width,
    clear: "#000000",
    note: "existing glassCubeRT/envMap untouched; proxy-only capture",
  };
  return proxyHandLastMeta;
}

/** 대리 손 추가 샘플 세기 (screenMix 0.2 기준). 0=끔. 기존 Cube 림 불변. */
function setProxyHandReflectionMix(mix = 0) {
  proxyHandMix = Math.max(0, Math.min(1, Number(mix) || 0));
  syncGlassSceneReflectUniforms();
  renderOnce();
  return { mix: proxyHandMix };
}

function dumpProxyHandCubeFaces(size = 256) {
  if (!proxyHandCubeRT?.texture) return null;
  const faces = {};
  for (let i = 0; i < 6; i++) {
    faces[CUBE_FACE_IDS[i]] = renderCubeFaceDataURL(
      proxyHandCubeRT.texture,
      i,
      size
    );
  }
  return { size, faces, meta: proxyHandLastMeta };
}

/** 대리 손 PMREM → 크롬구 미리보기 (얼룩 진단) */
function dumpProxyHandPmremChromeBallDataURL(size = 256) {
  if (!renderer || !proxyHandPmremEnv) return null;
  const sc = new THREE.Scene();
  sc.background = new THREE.Color(0x000000);
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 64),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 1,
      roughness: 0.05,
      envMap: proxyHandPmremEnv,
      envMapIntensity: 1,
    })
  );
  sc.add(ball);
  const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 20);
  cam.position.set(0, 0.15, 2.6);
  cam.lookAt(0, 0, 0);
  const rt = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
  });
  const prevRT = renderer.getRenderTarget();
  const prevTone = renderer.toneMapping;
  const prevOut = renderer.outputColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setRenderTarget(rt);
  renderer.clear();
  renderer.render(sc, cam);
  const buf = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
  renderer.setRenderTarget(prevRT);
  renderer.toneMapping = prevTone;
  renderer.outputColorSpace = prevOut;
  ball.geometry.dispose();
  ball.material.dispose();
  rt.dispose();
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const src = (size - 1 - y) * size * 4;
    const dst = y * size * 4;
    img.data.set(buf.subarray(src, src + size * 4), dst);
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

function _makeGlassScreenReflTarget(tw, th) {
  const depthTexture = new THREE.DepthTexture(tw, th);
  depthTexture.format = THREE.DepthFormat;
  depthTexture.type = THREE.UnsignedIntType;
  const rt = new THREE.WebGLRenderTarget(tw, th, {
    format: THREE.RGBAFormat,
    type: THREE.HalfFloatType,
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    depthTexture,
  });
  rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
  return rt;
}

/** 화면/거울 반사 RT L·R (drawingBuffer × screenScale) — 색 + 깊이 */
function ensureGlassScreenReflRT() {
  if (!renderer) return null;
  const R = GLASS_EYES.reflection || {};
  const scale = Math.max(0.1, Math.min(1, R.screenScale ?? 0.5));
  const tw = Math.max(64, Math.floor(renderer.domElement.width * scale));
  const th = Math.max(64, Math.floor(renderer.domElement.height * scale));
  const ok =
    glassScreenReflRT_L &&
    glassScreenReflRT_R &&
    glassScreenReflRT_L.width === tw &&
    glassScreenReflRT_L.height === th &&
    glassScreenReflRT_L.depthTexture;
  if (ok) {
    glassScreenReflRT = glassScreenReflRT_L;
    return glassScreenReflRT_L;
  }
  glassScreenReflRT_L?.depthTexture?.dispose();
  glassScreenReflRT_L?.dispose();
  glassScreenReflRT_R?.depthTexture?.dispose();
  glassScreenReflRT_R?.dispose();
  glassScreenReflRT_L = _makeGlassScreenReflTarget(tw, th);
  glassScreenReflRT_R = _makeGlassScreenReflTarget(tw, th);
  glassScreenReflRT = glassScreenReflRT_L;
  return glassScreenReflRT_L;
}

function ensureGlassMirrorCams() {
  if (!camera) return null;
  const sync = (dst) => {
    if (!dst) return null;
    if (camera.isOrthographicCamera && dst.isOrthographicCamera) {
      dst.left = camera.left;
      dst.right = camera.right;
      dst.top = camera.top;
      dst.bottom = camera.bottom;
      dst.near = camera.near;
      dst.far = camera.far;
      dst.zoom = camera.zoom;
      dst.updateProjectionMatrix();
    }
    return dst;
  };
  if (!glassMirrorCamL || glassMirrorCamL.type !== camera.type) {
    glassMirrorCamL = camera.clone();
    glassMirrorCamR = camera.clone();
  }
  sync(glassMirrorCamL);
  sync(glassMirrorCamR);
  return glassMirrorCamL;
}

/** 메인 카메라를 planePoint·planeNormal 기준으로 반사 배치 */
function placeGlassMirrorCamera(mirrorCam, planePoint, planeNormal) {
  if (!mirrorCam || !camera || !planePoint) return;
  const n = planeNormal.clone().normalize();
  const d = camera.position.clone().sub(planePoint).dot(n);
  mirrorCam.position.copy(camera.position).addScaledVector(n, -2 * d);

  camera.updateMatrixWorld(true);
  const e = camera.matrixWorld.elements;
  const x = new THREE.Vector3(e[0], e[1], e[2]);
  const y = new THREE.Vector3(e[4], e[5], e[6]);
  const z = new THREE.Vector3(e[8], e[9], e[10]);
  const refl = (v) => {
    const o = v.clone();
    o.addScaledVector(n, -2 * v.dot(n));
    return o;
  };
  let rx = refl(x);
  const ry = refl(y);
  const rz = refl(z);
  // 세 축 반사 → 왼손계 — X 뒤집어 복구 (샘플 UV도 x 반전)
  rx.multiplyScalar(-1);
  const m = new THREE.Matrix4().makeBasis(rx, ry, rz);
  mirrorCam.quaternion.setFromRotationMatrix(m);
  mirrorCam.up.copy(ry).normalize();
  mirrorCam.updateMatrixWorld(true);
}

/**
 * 유리 반사 캡처 공통 화이트리스트.
 * layout.screenCaptureNames (= captureObjectNames 별칭) — 화면 RT·Cube 동일.
 */
function getReflectionCaptureNames(opts = {}, R = GLASS_EYES.reflection || {}) {
  if (Array.isArray(opts.captureOnlyNames)) return opts.captureOnlyNames;
  if (Array.isArray(opts.screenCaptureNames)) return opts.screenCaptureNames;
  if (Array.isArray(opts.captureObjectNames)) return opts.captureObjectNames;
  if (Array.isArray(R.captureOnlyNames)) return R.captureOnlyNames;
  if (Array.isArray(R.captureObjectNames)) return R.captureObjectNames;
  if (Array.isArray(R.screenCaptureNames)) return R.screenCaptureNames;
  return null;
}

/**
 * 반사 원본(화면 RT·Cube)에서 항상 제외 (화이트리스트와 무관 블랙리스트).
 * 켈리(beer)·글씨·배지 등. natori는 화이트리스트로 비침(여기 넣지 않음).
 */
function isScreenReflExcludedName(name) {
  return (
    name === "glassEyes" ||
    name === "glassEyesPng" ||
    name === "pupilsGroup" ||
    name === "pupilLeft" ||
    name === "pupilRight" ||
    name === "glassBackground" ||
    name === "titleWhoAmD" ||
    name === "glassReflectHighlight" ||
    name === "bunnySnow" ||
    name === "handPop" ||
    name === "natoriHearts" ||
    name === "natoriHeart" ||
    name === "chuchuBelly" ||
    name === "bellyHtmlLabels" ||
    name === "insertBadge" ||
    name === "dragLabelStamp" ||
    name === "coffee" ||
    name === "laugh" ||
    name === "laptop" ||
    name === "beer"
  );
}

/**
 * 캡처용 가시성: 블랙리스트 숨김 + 화이트리스트만 표시.
 * sceneBehind 직계 자식 기준(플로트/드래그 루트 이름).
 * @returns {Array<[object,boolean]>} 복원용 백업
 */
function applyReflectionCaptureVisibility(onlyNames) {
  const backup = [];
  if (!sceneBehind) return backup;
  const allow =
    Array.isArray(onlyNames) && onlyNames.length ? new Set(onlyNames) : null;
  for (const c of sceneBehind.children) {
    if (c.isLight || c.isCamera) continue;
    if (
      c === glassEyesRoot ||
      c === pupilsGroup ||
      c === glassBgMesh ||
      c === titleMesh ||
      c === glassReflectHighlight
    ) {
      continue;
    }
    if (isScreenReflExcludedName(c.name)) {
      backup.push([c, c.visible]);
      c.visible = false;
      continue;
    }
    if (allow) {
      backup.push([c, c.visible]);
      c.visible = allow.has(c.name);
    }
  }
  return backup;
}

function ensureGlassReflectHighlight(cfg) {
  if (!glassReflectHighlight) {
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      toneMapped: false,
      depthTest: true,
      depthWrite: false,
    });
    glassReflectHighlight = new THREE.Mesh(geo, mat);
    glassReflectHighlight.name = "glassReflectHighlight";
    glassReflectHighlight.frustumCulled = false;
  }
  const w = cfg.w ?? 240;
  const h = cfg.h ?? 160;
  const luma = cfg.luma ?? 10;
  glassReflectHighlight.scale.set(w, h, 1);
  glassReflectHighlight.material.color.setRGB(luma, luma, luma);
  return glassReflectHighlight;
}

/** 동공 월드 중심·반지름 — 반사 페이드용 */
function getPupilFadeParams() {
  const out = {
    left: new THREE.Vector3(),
    right: new THREE.Vector3(),
    radiusL: 40,
    radiusR: 40,
  };
  for (const [root, key, rKey] of [
    [pupilLeftRoot, "left", "radiusL"],
    [pupilRightRoot, "right", "radiusR"],
  ]) {
    if (!root) continue;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    box.getCenter(out[key]);
    const sz = new THREE.Vector3();
    box.getSize(sz);
    out[rKey] = Math.max(sz.x, sz.y) * 0.5;
  }
  return out;
}

/** 캡처 z압축 대상인지 — 유리·동공·배경·라이트 제외 */
function isCaptureZCompressTarget(obj) {
  if (!obj || obj.isLight || obj.isCamera) return false;
  const n = obj.name || "";
  if (
    n === "glassEyes" ||
    n === "glassEyesPng" ||
    n === "pupilsGroup" ||
    n === "pupilLeft" ||
    n === "pupilRight" ||
    n === "glassBackground" ||
    n === "glassReflectHighlight"
  ) {
    return false;
  }
  return true;
}

/** 본 장면 오브젝트 위치·회전·크기 스냅샷 (검증용) */
function snapshotSceneXforms() {
  const out = [];
  const scenes = [sceneBehind, sceneFront].filter(Boolean);
  for (const sc of scenes) {
    for (const obj of sc.children) {
      if (!isCaptureZCompressTarget(obj)) continue;
      out.push({
        name: obj.name || "(unnamed)",
        uuid: obj.uuid,
        scene: sc === sceneBehind ? "behind" : "front",
        pos: obj.position.toArray(),
        rot: obj.rotation.toArray().slice(0, 3),
        scl: obj.scale.toArray(),
      });
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name) || a.uuid.localeCompare(b.uuid));
  return out;
}

function compareSceneXforms(before, after, eps = 1e-5) {
  const mismatches = [];
  const byKey = (list) => {
    const m = new Map();
    for (const e of list) m.set(e.uuid, e);
    return m;
  };
  const A = byKey(before);
  const B = byKey(after);
  for (const [uuid, a] of A) {
    const b = B.get(uuid);
    if (!b) {
      mismatches.push({ name: a.name, reason: "missing after" });
      continue;
    }
    const diffs = [];
    for (let i = 0; i < 3; i++) {
      if (Math.abs(a.pos[i] - b.pos[i]) > eps) diffs.push(`pos[${i}]`);
      if (Math.abs(a.rot[i] - b.rot[i]) > eps) diffs.push(`rot[${i}]`);
      if (Math.abs(a.scl[i] - b.scl[i]) > eps) diffs.push(`scl[${i}]`);
    }
    if (a.scene !== b.scene) diffs.push("scene");
    if (diffs.length) {
      mismatches.push({
        name: a.name,
        diffs,
        before: { pos: a.pos, rot: a.rot, scl: a.scl, scene: a.scene },
        after: { pos: b.pos, rot: b.rot, scl: b.scl, scene: b.scene },
      });
    }
  }
  for (const [uuid, b] of B) {
    if (!A.has(uuid)) mismatches.push({ name: b.name, reason: "extra after" });
  }
  return {
    ok: mismatches.length === 0,
    checked: before.length,
    mismatches,
  };
}

/**
 * 캡처용 z 클램프 — 중심 position.z만. 스케일·회전 불변.
 * halfRange<=0 이면 변경 없음. 반환: 복원용 백업.
 */
function applyCaptureZCompress(glassZ, halfRange) {
  const backups = [];
  if (!(halfRange > 0) || !sceneBehind) return backups;
  const zLo = glassZ - halfRange;
  const zHi = glassZ + halfRange;
  for (const obj of sceneBehind.children) {
    if (!isCaptureZCompressTarget(obj)) continue;
    const z0 = obj.position.z;
    backups.push({ obj, z: z0 });
    const z1 = THREE.MathUtils.clamp(z0, zLo, zHi);
    if (z1 !== z0) obj.position.z = z1;
  }
  return backups;
}

function restoreCaptureZCompress(backups) {
  for (const b of backups) {
    if (b?.obj) b.obj.position.z = b.z;
  }
}

/**
 * 화면/거울 반사 원본 캡처 (유리·동공·배경·글자 제외).
 * mirrorCameras: 좌·우 유리 평면으로 메인 카메라 반사 → 유리를 향한 면이 비침.
 * 격프레임(mirrorUpdateEvery)로 L/R 번갈아 갱신 가능.
 */
function updateGlassScreenSpaceReflection(opts = {}, R = {}) {
  if (!renderer || !sceneBehind || !camera || !glassEyesRoot) {
    return { ok: false, reason: "not ready" };
  }
  R = { ...(GLASS_EYES.reflection || {}), ...R, ...opts };
  const rtL = ensureGlassScreenReflRT();
  if (!rtL || !glassScreenReflRT_R) return { ok: false, reason: "no rt" };
  const rt = rtL;

  const beforeXforms = snapshotSceneXforms();
  const glassVis = glassEyesRoot.visible;
  const pupilsVis = pupilsGroup ? pupilsGroup.visible : true;
  const titleVis = titleMesh ? titleMesh.visible : true;
  const bgVis = glassBgMesh ? glassBgMesh.visible : true;
  const meshVis = [];
  glassEyesRoot.traverse((o) => {
    if (o.isMesh) meshVis.push([o, o.visible]);
  });
  pupilsGroup?.traverse((o) => {
    if (o.isMesh) meshVis.push([o, o.visible]);
  });
  const movedFront = [];
  const captureVisBackup = [];
  const prevRT = renderer.getRenderTarget();
  const prevAutoClear = renderer.autoClear;
  const prevTone = renderer.toneMapping;
  const prevOutput = renderer.outputColorSpace;
  const prevClear = new THREE.Color();
  renderer.getClearColor(prevClear);
  const prevClearAlpha = renderer.getClearAlpha();

  const onlyNames = getReflectionCaptureNames(opts, R);
  const clearHex = R.captureClearHex || "#1A1A1A";
  const solidDiag =
    opts.ssrDiagObjectColors === true || R.ssrDiagObjectColors === true;
  /** 손빨·토끼노랑·산초록·오이청록·고양이파랑·책보라 */
  const SOLID_DIAG = {
    hand: 0xff0000,
    bunnyCover: 0xffff00,
    mountain: 0x00ff00,
    cucumberNo: 0x00ffff,
    chuchu: 0x0000ff,
    stoneBook: 0xaa00ff,
  };
  const matBackup = [];

  try {
    glassEyesRoot.visible = false;
    if (pupilsGroup) pupilsGroup.visible = false;
    for (const [o] of meshVis) o.visible = false;
    if (glassBgMesh) glassBgMesh.visible = false;
    if (titleMesh) titleMesh.visible = false;

    if (sceneFront) {
      for (const c of [...sceneFront.children]) {
        if (c.isLight) continue;
        if (c.name === "bellyHtmlLabels" || c.name === "insertBadge") continue; // 글자 판이 유리에 비치지 않게
        sceneBehind.add(c);
        movedFront.push(c);
      }
    }

    // 화면·Cube 공통 화이트리스트/블랙리스트 (natori 등 sceneFront도 위에서 합류)
    captureVisBackup.push(...applyReflectionCaptureVisibility(onlyNames));

    if (solidDiag) {
      for (const c of sceneBehind.children) {
        if (!c.visible || c.isLight || c.isCamera) continue;
        const hex = SOLID_DIAG[c.name];
        if (hex == null) continue;
        c.traverse((o) => {
          if (!o.isMesh || !o.material) return;
          matBackup.push([o, o.material]);
          o.material = new THREE.MeshBasicMaterial({
            color: hex,
            toneMapped: false,
            side: THREE.DoubleSide,
          });
        });
      }
    }

    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.autoClear = true;
    renderer.setClearColor(new THREE.Color(clearHex), 0);

    const useMirror = R.mirrorCameras !== false && opts.mirrorCameras !== false;
    const seam = getGlassSeamParams(glassEyesRoot, glassFinalScale);
    // 유리 → 카메라 법선. 좌·우는 같은 규칙, 평면점은 leftC/rightC.
    const planeN = new THREE.Vector3();
    camera.getWorldDirection(planeN);
    planeN.negate();
    if (planeN.lengthSq() < 1e-8) planeN.set(0, 0, 1);

    if (useMirror) {
      ensureGlassMirrorCams();
      const every = Math.max(1, Math.round(R.mirrorUpdateEvery ?? 2));
      const forceBoth = opts.forceBoth === true || glassMirrorUpdateTick === 0;
      glassMirrorUpdateTick += 1;
      const tick = glassMirrorUpdateTick;
      const doL = forceBoth || every <= 1 || tick % every === 1;
      const doR = forceBoth || every <= 1 || tick % every === 0;

      if (doL && glassMirrorCamL) {
        placeGlassMirrorCamera(glassMirrorCamL, seam.leftC, planeN);
        glassMirrorViewProjL.multiplyMatrices(
          glassMirrorCamL.projectionMatrix,
          glassMirrorCamL.matrixWorldInverse
        );
        renderer.setRenderTarget(glassScreenReflRT_L);
        renderer.clear(true, true, true);
        renderer.render(sceneBehind, glassMirrorCamL);
      }
      if (doR && glassMirrorCamR) {
        placeGlassMirrorCamera(glassMirrorCamR, seam.rightC, planeN);
        glassMirrorViewProjR.multiplyMatrices(
          glassMirrorCamR.projectionMatrix,
          glassMirrorCamR.matrixWorldInverse
        );
        renderer.setRenderTarget(glassScreenReflRT_R);
        renderer.clear(true, true, true);
        renderer.render(sceneBehind, glassMirrorCamR);
      }
      // 호환: dump/구 경로용 기본 RT = L
      glassScreenReflRT = glassScreenReflRT_L;
    } else {
      // 예전: 메인 카메라 한 장 → L·R 동일
      renderer.setRenderTarget(glassScreenReflRT_L);
      renderer.clear(true, true, true);
      renderer.render(sceneBehind, camera);
      renderer.setRenderTarget(glassScreenReflRT_R);
      renderer.clear(true, true, true);
      renderer.render(sceneBehind, camera);
      glassMirrorViewProjL.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse
      );
      glassMirrorViewProjR.copy(glassMirrorViewProjL);
      glassScreenReflRT = glassScreenReflRT_L;
    }
  } finally {
    for (const [o, m] of matBackup) {
      if (o.material && o.material !== m) o.material.dispose?.();
      o.material = m;
    }
    for (const [c, v] of captureVisBackup) c.visible = v;
    for (const c of movedFront) sceneFront.add(c);
    glassEyesRoot.visible = glassVis;
    if (pupilsGroup) pupilsGroup.visible = pupilsVis;
    for (const [o, v] of meshVis) o.visible = v;
    if (glassBgMesh) glassBgMesh.visible = bgVis;
    if (titleMesh) titleMesh.visible = titleVis;
    renderer.setRenderTarget(prevRT);
    renderer.autoClear = prevAutoClear;
    renderer.toneMapping = prevTone;
    renderer.outputColorSpace = prevOutput;
    renderer.setClearColor(prevClear, prevClearAlpha);
  }

  const afterXforms = snapshotSceneXforms();
  const xformVerify = compareSceneXforms(beforeXforms, afterXforms);

  if (GLASS_EYES.reflection) {
    if (opts.method != null) GLASS_EYES.reflection.method = opts.method;
    if (opts.intensity != null) GLASS_EYES.reflection.intensity = opts.intensity;
    if (opts.screenMix != null) GLASS_EYES.reflection.screenMix = opts.screenMix;
    if (opts.screenMixR !== undefined)
      GLASS_EYES.reflection.screenMixR = opts.screenMixR;
    if (opts.screenComposite != null)
      GLASS_EYES.reflection.screenComposite = opts.screenComposite;
    if (opts.screenSat != null) GLASS_EYES.reflection.screenSat = opts.screenSat;
    if (opts.screenGain != null)
      GLASS_EYES.reflection.screenGain = opts.screenGain;
    if (opts.screenGainR != null)
      GLASS_EYES.reflection.screenGainR = opts.screenGainR;
    if (opts.screenDistance != null)
      GLASS_EYES.reflection.screenDistance = opts.screenDistance;
    if (opts.screenDistanceL != null)
      GLASS_EYES.reflection.screenDistanceL = opts.screenDistanceL;
    if (opts.screenDistanceR != null)
      GLASS_EYES.reflection.screenDistanceR = opts.screenDistanceR;
    if (opts.screenInward != null)
      GLASS_EYES.reflection.screenInward = opts.screenInward;
    if (opts.screenSample != null)
      GLASS_EYES.reflection.screenSample = opts.screenSample;
    if (opts.ssrSteps != null) GLASS_EYES.reflection.ssrSteps = opts.ssrSteps;
    if (opts.ssrStep != null) GLASS_EYES.reflection.ssrStep = opts.ssrStep;
    if (opts.ssrThickness != null)
      GLASS_EYES.reflection.ssrThickness = opts.ssrThickness;
    if (opts.ssrStartBias != null)
      GLASS_EYES.reflection.ssrStartBias = opts.ssrStartBias;
    if (opts.ssrBandScale != null)
      GLASS_EYES.reflection.ssrBandScale = opts.ssrBandScale;
    if (opts.ssrDepthScale != null)
      GLASS_EYES.reflection.ssrDepthScale = opts.ssrDepthScale;
    if (opts.ssrBracketRefine != null)
      GLASS_EYES.reflection.ssrBracketRefine = opts.ssrBracketRefine ? 1 : 0;
    if (opts.ssrFresnelMin != null)
      GLASS_EYES.reflection.ssrFresnelMin = opts.ssrFresnelMin;
    if (opts.ssrTiltY != null) GLASS_EYES.reflection.ssrTiltY = opts.ssrTiltY;
    if (opts.ssrDiagRaw != null)
      GLASS_EYES.reflection.ssrDiagRaw = opts.ssrDiagRaw;
    if (opts.ssrDiagObjectColors != null)
      GLASS_EYES.reflection.ssrDiagObjectColors = !!opts.ssrDiagObjectColors;
    if (opts.screenPower != null)
      GLASS_EYES.reflection.screenPower = opts.screenPower;
    if (opts.screenScale != null)
      GLASS_EYES.reflection.screenScale = opts.screenScale;
    if (opts.screenCaptureNames != null)
      GLASS_EYES.reflection.screenCaptureNames = opts.screenCaptureNames;
    if (opts.showReflection != null)
      GLASS_EYES.reflection.showReflection = opts.showReflection;
    if (opts.showRefraction != null)
      GLASS_EYES.reflection.showRefraction = opts.showRefraction;
    if (opts.keepStagedEnv != null)
      GLASS_EYES.reflection.keepStagedEnv = opts.keepStagedEnv;
  }

  // screen만: Cube env 끔. both는 호출측에서 cube 적용 후 이 함수를 RT만으로 쓸 수 있음.
  if (!opts._skipEnvApply) applyGlassSceneEnvToMaterials();

  const savedBand = {
    bandStart: GLASS_EYES.reflection?.bandStart,
    bandEnd: GLASS_EYES.reflection?.bandEnd,
    pupilFadeInner: GLASS_EYES.reflection?.pupilFadeInner,
    pupilFadeOuter: GLASS_EYES.reflection?.pupilFadeOuter,
  };
  if (opts.diagUnlockRestrictions && GLASS_EYES.reflection) {
    GLASS_EYES.reflection.bandStart = 0;
    GLASS_EYES.reflection.bandEnd = 1;
    GLASS_EYES.reflection.pupilFadeInner = 0;
    GLASS_EYES.reflection.pupilFadeOuter = 0.001;
  }
  if (!opts._skipSync) syncGlassSceneReflectUniforms();
  if (opts.diagUnlockRestrictions && GLASS_EYES.reflection) {
    GLASS_EYES.reflection.bandStart = savedBand.bandStart;
    GLASS_EYES.reflection.bandEnd = savedBand.bandEnd;
    GLASS_EYES.reflection.pupilFadeInner = savedBand.pupilFadeInner;
    GLASS_EYES.reflection.pupilFadeOuter = savedBand.pupilFadeOuter;
  }
  if (!opts._skipRender) renderOnce();

  const screenMeta = {
    ok: true,
    method: opts.method ?? R.method ?? "screen",
    intensity: R.intensity ?? 0,
    screenMix: R.screenMix ?? 0,
    screenSat: R.screenSat ?? 0.6,
    screenGain: R.screenGain ?? 1,
    screenDistance: R.screenDistance ?? 0.18,
    screenPower: R.screenPower ?? 2,
    screenScale: R.screenScale ?? 0.5,
    mirrorCameras: R.mirrorCameras !== false,
    mirrorUpdateEvery: R.mirrorUpdateEvery ?? 2,
    screenCaptureNames: onlyNames,
    rt: {
      w: rt.width,
      h: rt.height,
      l: glassScreenReflRT_L
        ? { w: glassScreenReflRT_L.width, h: glassScreenReflRT_L.height }
        : null,
      r: glassScreenReflRT_R
        ? { w: glassScreenReflRT_R.width, h: glassScreenReflRT_R.height }
        : null,
    },
    xformVerify,
    diagUnlockRestrictions: !!opts.diagUnlockRestrictions,
    showReflection: R.showReflection !== false,
    showRefraction: R.showRefraction !== false,
    keepStagedEnv: R.keepStagedEnv !== false,
  };
  if (!opts._skipMetaAssign) glassReflectLastMeta = screenMeta;
  return screenMeta;
}

/**
 * 유리 주변 씬 반사 캡처 → 셰이더 유니폼 갱신.
 * method "screen" | "cube" | "both". 로드·정렬·리사이즈 후 호출. 매 프레임 X.
 */
function updateGlassSceneReflection(opts = {}) {
  const R = { ...(GLASS_EYES.reflection || {}), ...opts };
  if (opts.highlightPlane && GLASS_EYES.reflection?.highlightPlane) {
    R.highlightPlane = {
      ...GLASS_EYES.reflection.highlightPlane,
      ...opts.highlightPlane,
    };
  }
  if (R.enabled === false) {
    syncGlassSceneReflectUniforms();
    renderOnce();
    return { ok: false, reason: "disabled" };
  }
  if (!renderer || !sceneBehind || !glassEyesRoot) {
    return { ok: false, reason: "not ready" };
  }

  const method = opts.method ?? R.method ?? "cube";
  if (method === "screen") {
    return updateGlassScreenSpaceReflection(opts, R);
  }

  // both: Cube 유리광 캡처 후 화면 오브젝트 RT도 갱신
  const wantScreen = method === "both";

  ensureGlassSceneCubes();

  const beforeXforms = snapshotSceneXforms();
  const glassVis = glassEyesRoot.visible;
  const pupilsVis = pupilsGroup ? pupilsGroup.visible : true;
  const meshVis = [];
  glassEyesRoot.traverse((o) => {
    if (o.isMesh) meshVis.push([o, o.visible]);
  });
  pupilsGroup?.traverse((o) => {
    if (o.isMesh) meshVis.push([o, o.visible]);
  });
  const bgVis = glassBgMesh ? glassBgMesh.visible : true;
  const movedFront = [];
  let highlightAdded = false;
  let zBackups = [];
  /** 캡처 전용 가시성 백업 (손만 등) */
  const captureVisBackup = [];
  const prevRT = renderer.getRenderTarget();
  const prevAutoClear = renderer.autoClear;
  const prevTone = renderer.toneMapping;
  const prevOutput = renderer.outputColorSpace;
  const prevClear = new THREE.Color();
  renderer.getClearColor(prevClear);
  const prevClearAlpha = renderer.getClearAlpha();

  const seam = getGlassSeamParams(glassEyesRoot, glassFinalScale);
  const mid = seam.leftC.clone().add(seam.rightC).multiplyScalar(0.5);
  const glassZ = mid.z;
  const halfRange =
    opts.captureZHalfRange != null
      ? Number(opts.captureZHalfRange)
      : Number(R.captureZHalfRange ?? 0);
  const mode = R.mode === "dual" ? "dual" : "single";
  const captureAll = opts.captureAll === true || mode === "dual";
  const zMoves = [];
  /**
   * Cube도 화면과 같은 화이트리스트 (getReflectionCaptureNames).
   * opts.captureOnlyNames가 명시되면 그걸 우선.
   */
  const onlyNames = getReflectionCaptureNames(opts, R);

  try {
    // —— 캡처용 가시성 (본 장면 복원 전제) ——
    glassEyesRoot.visible = false;
    if (pupilsGroup) pupilsGroup.visible = false;
    for (const [o] of meshVis) o.visible = false;
    // 배경 판 제외 — 빈 방향 #1A1A1A
    if (glassBgMesh) glassBgMesh.visible = false;
    if (titleMesh) {
      captureVisBackup.push([titleMesh, titleMesh.visible]);
      titleMesh.visible = false;
    }

    if (sceneFront) {
      for (const c of [...sceneFront.children]) {
        if (c.isLight) continue;
        if (c.name === "bellyHtmlLabels" || c.name === "insertBadge") continue; // 글자 판이 유리에 비치지 않게
        sceneBehind.add(c);
        movedFront.push(c);
      }
    }

    // 화면 RT와 동일 규칙 — 화이트리스트 밖(켈리·스티커 등) 제외
    captureVisBackup.push(...applyReflectionCaptureVisibility(onlyNames));

    // z 압축 — 복사본 없이 원본 position.z만 (기본 0=끔)
    zBackups = applyCaptureZCompress(glassZ, halfRange);
    for (const b of zBackups) {
      if (Math.abs(b.z - b.obj.position.z) > 1e-6) {
        zMoves.push({
          name: b.obj.name || "(unnamed)",
          from: b.z,
          to: b.obj.position.z,
        });
      }
    }

    const hp = R.highlightPlane || {};
    if (hp.enabled) {
      const hi = ensureGlassReflectHighlight(hp);
      hi.position.set(
        mid.x + (hp.offsetX ?? -260),
        mid.y - (hp.offsetY ?? -200),
        mid.z + (hp.offsetZ ?? 520)
      );
      hi.lookAt(mid);
      sceneBehind.add(hi);
      highlightAdded = true;
    }

    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.autoClear = true;
    const clearHex = R.captureClearHex || "#1A1A1A";
    renderer.setClearColor(new THREE.Color(clearHex), 1);

    glassCubeCam.position.copy(mid);
    glassCubeCam.updateMatrixWorld(true);
    glassCubeCam.update(renderer, sceneBehind);

    if (captureAll) {
      glassCubeCamL.position.copy(seam.leftC);
      glassCubeCamL.updateMatrixWorld(true);
      glassCubeCamL.update(renderer, sceneBehind);
      glassCubeCamR.position.copy(seam.rightC);
      glassCubeCamR.updateMatrixWorld(true);
      glassCubeCamR.update(renderer, sceneBehind);
    }
  } finally {
    // —— 오류여도 반드시 복원 ——
    restoreCaptureZCompress(zBackups);
    for (const [c, v] of captureVisBackup) c.visible = v;
    if (highlightAdded && glassReflectHighlight) {
      sceneBehind.remove(glassReflectHighlight);
    }
    for (const c of movedFront) sceneFront.add(c);
    glassEyesRoot.visible = glassVis;
    if (pupilsGroup) pupilsGroup.visible = pupilsVis;
    for (const [o, v] of meshVis) o.visible = v;
    if (glassBgMesh) glassBgMesh.visible = bgVis;
    renderer.setRenderTarget(prevRT);
    renderer.autoClear = prevAutoClear;
    renderer.toneMapping = prevTone;
    renderer.outputColorSpace = prevOutput;
    renderer.setClearColor(prevClear, prevClearAlpha);
  }

  const afterXforms = snapshotSceneXforms();
  const xformVerify = compareSceneXforms(beforeXforms, afterXforms);

  // Cube → PMREM
  if (!glassScenePmrem) glassScenePmrem = new THREE.PMREMGenerator(renderer);
  const prevEnv = glassSceneEnv;
  const prevEnvL = glassSceneEnvL;
  const prevEnvR = glassSceneEnvR;
  glassSceneEnv = glassScenePmrem.fromCubemap(glassCubeRT.texture).texture;
  if (captureAll) {
    glassSceneEnvL = glassScenePmrem.fromCubemap(glassCubeRT_L.texture).texture;
    glassSceneEnvR = glassScenePmrem.fromCubemap(glassCubeRT_R.texture).texture;
  }
  requestAnimationFrame(() => {
    if (prevEnv && prevEnv !== glassSceneEnv) prevEnv.dispose?.();
    if (prevEnvL && prevEnvL !== glassSceneEnvL) prevEnvL.dispose?.();
    if (prevEnvR && prevEnvR !== glassSceneEnvR) prevEnvR.dispose?.();
  });

  // layout 숫자 동기화 (진단 unlock은 layout에 안 씀)
  if (GLASS_EYES.reflection) {
    if (opts.mode != null) GLASS_EYES.reflection.mode = mode;
    if (opts.intensity != null) GLASS_EYES.reflection.intensity = opts.intensity;
    if (opts.captureZHalfRange != null)
      GLASS_EYES.reflection.captureZHalfRange = halfRange;
    if (opts.showReflection != null)
      GLASS_EYES.reflection.showReflection = opts.showReflection;
    if (opts.showRefraction != null)
      GLASS_EYES.reflection.showRefraction = opts.showRefraction;
    if (opts.keepStagedEnv != null)
      GLASS_EYES.reflection.keepStagedEnv = opts.keepStagedEnv;
    if (opts.highlightPlane && GLASS_EYES.reflection.highlightPlane) {
      Object.assign(GLASS_EYES.reflection.highlightPlane, opts.highlightPlane);
    }
  }

  applyGlassSceneEnvToMaterials();
  // sync에 진단 값 임시 반영
  const savedBand = {
    bandStart: GLASS_EYES.reflection?.bandStart,
    bandEnd: GLASS_EYES.reflection?.bandEnd,
    pupilFadeInner: GLASS_EYES.reflection?.pupilFadeInner,
    pupilFadeOuter: GLASS_EYES.reflection?.pupilFadeOuter,
  };
  if (opts.diagUnlockRestrictions && GLASS_EYES.reflection) {
    GLASS_EYES.reflection.bandStart = 0;
    GLASS_EYES.reflection.bandEnd = 1;
    GLASS_EYES.reflection.pupilFadeInner = 0;
    GLASS_EYES.reflection.pupilFadeOuter = 0.001;
  }
  syncGlassSceneReflectUniforms();
  if (opts.diagUnlockRestrictions && GLASS_EYES.reflection) {
    GLASS_EYES.reflection.bandStart = savedBand.bandStart;
    GLASS_EYES.reflection.bandEnd = savedBand.bandEnd;
    GLASS_EYES.reflection.pupilFadeInner = savedBand.pupilFadeInner;
    GLASS_EYES.reflection.pupilFadeOuter = savedBand.pupilFadeOuter;
  }
  renderOnce();

  if (GLASS_EYES.reflection) {
    if (opts.method != null) GLASS_EYES.reflection.method = opts.method;
    if (opts.screenMix != null) GLASS_EYES.reflection.screenMix = opts.screenMix;
    if (opts.screenMixR !== undefined)
      GLASS_EYES.reflection.screenMixR = opts.screenMixR;
    if (opts.screenComposite != null)
      GLASS_EYES.reflection.screenComposite = opts.screenComposite;
    if (opts.screenSat != null) GLASS_EYES.reflection.screenSat = opts.screenSat;
    if (opts.screenGain != null)
      GLASS_EYES.reflection.screenGain = opts.screenGain;
    if (opts.screenGainR != null)
      GLASS_EYES.reflection.screenGainR = opts.screenGainR;
    if (opts.screenDistanceL != null)
      GLASS_EYES.reflection.screenDistanceL = opts.screenDistanceL;
    if (opts.screenDistanceR != null)
      GLASS_EYES.reflection.screenDistanceR = opts.screenDistanceR;
    if (opts.screenInward != null)
      GLASS_EYES.reflection.screenInward = opts.screenInward;
    if (opts.screenSample != null)
      GLASS_EYES.reflection.screenSample = opts.screenSample;
    if (opts.ssrSteps != null) GLASS_EYES.reflection.ssrSteps = opts.ssrSteps;
    if (opts.ssrStep != null) GLASS_EYES.reflection.ssrStep = opts.ssrStep;
    if (opts.ssrThickness != null)
      GLASS_EYES.reflection.ssrThickness = opts.ssrThickness;
    if (opts.ssrStartBias != null)
      GLASS_EYES.reflection.ssrStartBias = opts.ssrStartBias;
    if (opts.ssrBandScale != null)
      GLASS_EYES.reflection.ssrBandScale = opts.ssrBandScale;
    if (opts.ssrDepthScale != null)
      GLASS_EYES.reflection.ssrDepthScale = opts.ssrDepthScale;
    if (opts.ssrBracketRefine != null)
      GLASS_EYES.reflection.ssrBracketRefine = opts.ssrBracketRefine ? 1 : 0;
    if (opts.ssrFresnelMin != null)
      GLASS_EYES.reflection.ssrFresnelMin = opts.ssrFresnelMin;
    if (opts.ssrTiltY != null) GLASS_EYES.reflection.ssrTiltY = opts.ssrTiltY;
    if (opts.ssrDiagRaw != null)
      GLASS_EYES.reflection.ssrDiagRaw = opts.ssrDiagRaw;
    if (opts.ssrDiagObjectColors != null)
      GLASS_EYES.reflection.ssrDiagObjectColors = !!opts.ssrDiagObjectColors;
  }

  let screenPart = null;
  if (wantScreen) {
    screenPart = updateGlassScreenSpaceReflection(
      {
        ...opts,
        method: "both",
        _skipEnvApply: true,
        _skipSync: true,
        _skipRender: true,
        _skipMetaAssign: true,
      },
      { ...R, method: "both" }
    );
    syncGlassSceneReflectUniforms();
    renderOnce();
  }

  glassReflectLastMeta = {
    ok: true,
    method: wantScreen ? "both" : "cube",
    mode,
    intensity: R.intensity ?? 0,
    screenMix: R.screenMix ?? 0,
    screenSat: R.screenSat ?? 0.6,
    screenGain: R.screenGain ?? 1,
    screen: screenPart,
    captureClearHex: R.captureClearHex || "#1A1A1A",
    captureZHalfRange: halfRange,
    captureOnlyNames: onlyNames,
    glassZ,
    zMoves,
    xformVerify,
    diagUnlockRestrictions: !!opts.diagUnlockRestrictions,
    center: mid.toArray(),
    leftC: seam.leftC.toArray(),
    rightC: seam.rightC.toArray(),
    highlight: !!(R.highlightPlane && R.highlightPlane.enabled),
    showReflection: R.showReflection !== false,
    showRefraction: R.showRefraction !== false,
    keepStagedEnv: R.keepStagedEnv !== false,
  };
  return glassReflectLastMeta;
}

const CUBE_FACE_IDS = ["px", "nx", "py", "ny", "pz", "nz"];
const CUBE_FACE_LOOK = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/** CubeTexture 한 면 → PNG dataURL (진단용) */
function renderCubeFaceDataURL(cubeTex, faceIndex, size = 256) {
  if (!renderer || !cubeTex) return null;
  const sc = new THREE.Scene();
  sc.background = cubeTex;
  const cam = new THREE.PerspectiveCamera(90, 1, 0.05, 20);
  cam.position.set(0, 0, 0);
  const d = CUBE_FACE_LOOK[faceIndex];
  cam.up.set(0, faceIndex === 2 ? 0 : 1, faceIndex === 2 ? -1 : faceIndex === 3 ? 1 : 0);
  if (faceIndex === 2) cam.up.set(0, 0, -1);
  if (faceIndex === 3) cam.up.set(0, 0, 1);
  cam.lookAt(d[0], d[1], d[2]);
  cam.updateProjectionMatrix();

  const rt = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
  });
  const prevRT = renderer.getRenderTarget();
  const prevTone = renderer.toneMapping;
  const prevOut = renderer.outputColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setRenderTarget(rt);
  renderer.clear();
  renderer.render(sc, cam);
  const buf = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
  renderer.setRenderTarget(prevRT);
  renderer.toneMapping = prevTone;
  renderer.outputColorSpace = prevOut;
  rt.dispose();

  // WebGL 원점은 아래 → 캔버스용으로 Y플립
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const src = (size - 1 - y) * size * 4;
    const dst = y * size * 4;
    img.data.set(buf.subarray(src, src + size * 4), dst);
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

/**
 * 화면 반사 RT 깊이 → depth01 바이트 맵 (0–255).
 * ortho viewZ = mix(-near, -far, depth01).
 */
function readGlassScreenReflDepthViewZ() {
  if (!renderer || !glassScreenReflRT?.depthTexture || !camera) return null;
  const rt = glassScreenReflRT;
  const w = rt.width;
  const h = rt.height;
  const near = camera.near;
  const far = camera.far;
  // Float RT 읽기 불안정 → depth01을 RGBA8로 패킹
  const tmp = new THREE.WebGLRenderTarget(w, h, {
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: false,
  });
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      tDepth: { value: rt.depthTexture },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDepth;
      varying vec2 vUv;
      void main() {
        float d = texture2D(tDepth, vUv).x;
        // 16bit 고정소수 패킹 (r=hi, g=lo)
        float d16 = clamp(d, 0.0, 1.0) * 65535.0;
        float hi = floor(d16 / 256.0);
        float lo = mod(d16, 256.0);
        gl_FragColor = vec4(hi / 255.0, lo / 255.0, 0.0, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
  const sc = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  sc.add(quad);
  const prevRT = renderer.getRenderTarget();
  renderer.setRenderTarget(tmp);
  renderer.clear();
  renderer.render(sc, cam);
  const buf = new Uint8Array(w * h * 4);
  renderer.readRenderTargetPixels(tmp, 0, 0, w, h, buf);
  renderer.setRenderTarget(prevRT);
  tmp.dispose();
  mat.dispose();
  quad.geometry.dispose();
  return { width: w, height: h, near, far, rgba8: buf };
}

function sampleDepthViewZ(depthMap, uvx, uvy) {
  if (!depthMap?.rgba8) return { viewZ: 0, d: 1, ok: false };
  const { width: w, height: h, rgba8, near, far } = depthMap;
  const x = Math.min(w - 1, Math.max(0, Math.floor(uvx * w)));
  // WebGL readPixels origin = bottom-left; uv.y 0 = bottom
  const y = Math.min(h - 1, Math.max(0, Math.floor(uvy * h)));
  const i = (y * w + x) * 4;
  const hi = rgba8[i] ?? 255;
  const lo = rgba8[i + 1] ?? 255;
  const d = (hi * 256 + lo) / 65535;
  const viewZ = -near + d * (-far - -near);
  return { viewZ, d, ok: true, px: x, py: y };
}

function projectViewToUV(viewPos, cam) {
  // Vector3.applyMatrix4 는 w=1로 곱한 뒤 이미 perspective divide 함
  const v = viewPos.clone().applyMatrix4(cam.projectionMatrix);
  return {
    u: v.x * 0.5 + 0.5,
    v: v.y * 0.5 + 0.5,
  };
}

function marchSSRCpu({
  viewPos,
  viewR,
  depthMap,
  cam,
  steps,
  stepLen,
  thickness,
  startBias,
}) {
  const rayPos = viewPos.clone().addScaledVector(viewR, Math.max(startBias, 1));
  let prevZ = rayPos.z;
  const path = [];
  path.push({
    i: 0,
    view: [rayPos.x, rayPos.y, rayPos.z],
    note: "start",
  });
  for (let si = 1; si <= steps; si++) {
    rayPos.addScaledVector(viewR, stepLen);
    const uv = projectViewToUV(rayPos, cam);
    if (!uv) {
      path.push({ i: si, broke: "clipW" });
      break;
    }
    if (uv.u < 0 || uv.u > 1 || uv.v < 0 || uv.v > 1) {
      path.push({
        i: si,
        uv: [uv.u, uv.v],
        view: [rayPos.x, rayPos.y, rayPos.z],
        broke: "oob",
      });
      break;
    }
    const samp = sampleDepthViewZ(depthMap, uv.u, uv.v);
    const sceneZ = samp.viewZ ?? 0;
    const d01 = samp.d ?? 1;
    const dz = rayPos.z - sceneZ;
    const pdz = prevZ - sceneZ;
    const row = {
      i: si,
      uv: [+uv.u.toFixed(4), +uv.v.toFixed(4)],
      // board-ish pixel in full drawing buffer (uv bottom-left → screenshot y-down later)
      view: [+rayPos.x.toFixed(2), +rayPos.y.toFixed(2), +rayPos.z.toFixed(2)],
      depth01: +d01.toFixed(5),
      sceneZ: +sceneZ.toFixed(2),
      dz: +dz.toFixed(2),
      pdz: +pdz.toFixed(2),
      skipSky: d01 >= 0.999,
    };
    if (d01 >= 0.999) {
      row.note = "sky";
      path.push(row);
      prevZ = rayPos.z;
      continue;
    }
    // 쉐이더와 동일: 전경 반사 대비 pdz 전방교차 게이트 제거
    if (dz < 0 && dz > -thickness) {
      row.hit = true;
      path.push(row);
      return { hit: true, hitUV: uv, path, hitStep: si };
    }
    path.push(row);
    prevZ = rayPos.z;
  }
  return { hit: false, hitUV: null, path, hitStep: -1 };
}

/**
 * 보드(화면) 픽셀에서 유리 적중 → 법선·시선·반사·SSR 스텝 기록.
 * variants: current(쉐이더와 동일) / orthoParallel / analyticToTarget
 */
function traceSSRProbes(opts = {}) {
  if (!renderer || !camera || !glassEyesRoot) {
    return { ok: false, reason: "not ready" };
  }
  const probes = opts.probes || [];
  const targetName = opts.targetName || "mountain";
  const R = GLASS_EYES.reflection || {};
  const steps = R.ssrSteps ?? 24;
  const stepLen = R.ssrStep ?? 56;
  const thickness = R.ssrThickness ?? 140;
  const startBias = R.ssrStartBias ?? 12;

  // 최신 화면 반사 RT 확보
  updateGlassScreenSpaceReflection(
    {
      screenCaptureNames: R.screenCaptureNames,
      captureClearHex: R.captureClearHex,
    },
    R
  );
  const depthMap = readGlassScreenReflDepthViewZ();
  if (!depthMap) return { ok: false, reason: "no depth" };

  const targetObj =
    sceneBehind?.getObjectByName(targetName) ||
    sceneFront?.getObjectByName(targetName) ||
    scene?.getObjectByName(targetName);
  let targetWorld = null;
  if (targetObj) {
    targetWorld = new THREE.Vector3();
    targetObj.getWorldPosition(targetWorld);
  } else if (OBJECTS[targetName]?.manualAlign) {
    const m = OBJECTS[targetName].manualAlign;
    const bw = boardToWorld(m.cx, m.cy, m.z);
    targetWorld = new THREE.Vector3(bw.x, bw.y, bw.z);
  }

  const meshes = [];
  glassEyesRoot.traverse((o) => {
    if (o.isMesh) meshes.push(o);
  });
  const raycaster = new THREE.Raycaster();
  // 유리는 layers 2 — 기본 레이어 0만이면 미적중
  raycaster.layers.enable(0);
  raycaster.layers.enable(1);
  raycaster.layers.enable(2);
  const viewMatrix = camera.matrixWorldInverse;

  const dbW = renderer.domElement.width;
  const dbH = renderer.domElement.height;
  const cssW = DESIGN.w;
  const cssH = DESIGN.h;

  const out = [];
  for (const p of probes) {
    const bx = p.x;
    const by = p.y;
    // 보드 → NDC (Y 위+)
    const ndcX = (bx / cssW) * 2 - 1;
    const ndcY = -((by / cssH) * 2 - 1);
    raycaster.setFromCamera({ x: ndcX, y: ndcY }, camera);
    const hits = raycaster.intersectObjects(meshes, true);
    if (!hits.length) {
      out.push({ board: [bx, by], ok: false, reason: "no glass hit" });
      continue;
    }
    const hit = hits[0];
    const worldP = hit.point.clone();
    let worldN = hit.face?.normal
      ? hit.face.normal.clone()
      : new THREE.Vector3(0, 0, 1);
    if (hit.face) {
      const nMat = new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld);
      worldN.applyMatrix3(nMat).normalize();
    }
    // 카메라 쪽을 향하게
    const toCam = camera.position.clone().sub(worldP).normalize();
    if (worldN.dot(toCam) < 0) worldN.negate();

    const viewPos = worldP.clone().applyMatrix4(viewMatrix);
    const viewN = worldN
      .clone()
      .transformDirection(viewMatrix)
      .normalize();

    // A) 현재 쉐이더: V = normalize(vViewPosition) = normalize(-viewPos)
    //    R = reflect(-V, N). 직교인데도 투시처럼 원점 향 시선 사용 중.
    const viewV_cur = viewPos.clone().negate().normalize();
    const I_cur = viewV_cur.clone().negate();
    const R_cur = I_cur.clone().reflect(viewN).normalize();

    // B) 직교 평행 시선: V = (0,0,1) view-space (카메라 쪽)
    const viewV_ortho = new THREE.Vector3(0, 0, 1);
    const I_ortho = new THREE.Vector3(0, 0, -1);
    const R_ortho = I_ortho.clone().reflect(viewN).normalize();

    // C) 해석: 산(타깃)을 향하는 방향
    let R_analytic = null;
    let analyticDotOrtho = null;
    let analyticDotCur = null;
    if (targetWorld) {
      const toT = targetWorld.clone().sub(worldP).normalize();
      R_analytic = toT.clone().transformDirection(viewMatrix).normalize();
      analyticDotOrtho = R_ortho.dot(R_analytic);
      analyticDotCur = R_cur.dot(R_analytic);
    }

    const marchCur = marchSSRCpu({
      viewPos,
      viewR: R_cur,
      depthMap,
      cam: camera,
      steps,
      stepLen,
      thickness,
      startBias,
    });
    const marchOrtho = marchSSRCpu({
      viewPos,
      viewR: R_ortho,
      depthMap,
      cam: camera,
      steps,
      stepLen,
      thickness,
      startBias,
    });
    let marchAnalytic = null;
    if (R_analytic) {
      marchAnalytic = marchSSRCpu({
        viewPos,
        viewR: R_analytic,
        depthMap,
        cam: camera,
        steps,
        stepLen,
        thickness,
        startBias,
      });
    }

    // 레이 경로 → 보드 픽셀 (스크린샷 Y-down)
    const pathToBoard = (path) =>
      path
        .filter((s) => s.uv)
        .map((s) => ({
          i: s.i,
          x: +(s.uv[0] * cssW).toFixed(1),
          y: +((1 - s.uv[1]) * cssH).toFixed(1),
          viewZ: s.view?.[2],
          sceneZ: s.sceneZ,
          dz: s.dz,
          hit: !!s.hit,
          skipSky: !!s.skipSky,
        }));

    out.push({
      ok: true,
      board: [bx, by],
      label: p.label || "",
      worldP: [+worldP.x.toFixed(2), +worldP.y.toFixed(2), +worldP.z.toFixed(2)],
      worldN: [+worldN.x.toFixed(4), +worldN.y.toFixed(4), +worldN.z.toFixed(4)],
      viewPos: [+viewPos.x.toFixed(2), +viewPos.y.toFixed(2), +viewPos.z.toFixed(2)],
      viewN: [+viewN.x.toFixed(4), +viewN.y.toFixed(4), +viewN.z.toFixed(4)],
      viewV_cur: [
        +viewV_cur.x.toFixed(4),
        +viewV_cur.y.toFixed(4),
        +viewV_cur.z.toFixed(4),
      ],
      viewV_ortho: [0, 0, 1],
      R_cur: [+R_cur.x.toFixed(4), +R_cur.y.toFixed(4), +R_cur.z.toFixed(4)],
      R_ortho: [
        +R_ortho.x.toFixed(4),
        +R_ortho.y.toFixed(4),
        +R_ortho.z.toFixed(4),
      ],
      R_analytic: R_analytic
        ? [
            +R_analytic.x.toFixed(4),
            +R_analytic.y.toFixed(4),
            +R_analytic.z.toFixed(4),
          ]
        : null,
      analyticDotCur,
      analyticDotOrtho,
      targetWorld: targetWorld
        ? [
            +targetWorld.x.toFixed(2),
            +targetWorld.y.toFixed(2),
            +targetWorld.z.toFixed(2),
          ]
        : null,
      params: { steps, stepLen, thickness, startBias },
      camera: {
        near: camera.near,
        far: camera.far,
        isOrtho: camera.isOrthographicCamera,
        pos: [
          +camera.position.x.toFixed(1),
          +camera.position.y.toFixed(1),
          +camera.position.z.toFixed(1),
        ],
      },
      depthRT: { w: depthMap.width, h: depthMap.height },
      drawingBuffer: { w: dbW, h: dbH },
      marchCur: {
        hit: marchCur.hit,
        hitStep: marchCur.hitStep,
        hitUV: marchCur.hitUV,
        boardPath: pathToBoard(marchCur.path),
        path: marchCur.path.slice(0, 12),
      },
      marchOrtho: {
        hit: marchOrtho.hit,
        hitStep: marchOrtho.hitStep,
        hitUV: marchOrtho.hitUV,
        boardPath: pathToBoard(marchOrtho.path),
        path: marchOrtho.path.slice(0, 12),
      },
      marchAnalytic: marchAnalytic
        ? {
            hit: marchAnalytic.hit,
            hitStep: marchAnalytic.hitStep,
            hitUV: marchAnalytic.hitUV,
            boardPath: pathToBoard(marchAnalytic.path),
            path: marchAnalytic.path.slice(0, 12),
          }
        : null,
    });
  }

  return {
    ok: true,
    targetName,
    probeCount: out.length,
    probes: out,
  };
}

/**
 * 오른공 rim 샘플 위치 프로브 (수정 없이 진단용).
 * 유리 표면점 → 법선 오프셋 outUV → RT 색 분류.
 * screenDistanceL·왼공은 건드리지 않음.
 */
function probeRightRimSamples(opts = {}) {
  if (!renderer || !glassEyesRoot || !camera) {
    return { ok: false, reason: "not ready" };
  }
  const R = { ...(GLASS_EYES.reflection || {}), ...opts };
  const seam = getGlassSeamParams(glassEyesRoot, glassFinalScale);
  const C = seam.rightC.clone();
  let radius = 0;
  glassEyesRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    if (!/sphere right/i.test(obj.name || "")) return;
    const box = new THREE.Box3().setFromObject(obj);
    const size = new THREE.Vector3();
    box.getSize(size);
    radius = Math.max(radius, 0.5 * Math.max(size.x, size.y, size.z));
  });
  if (radius < 1e-3) radius = estimateLeftBallRadius();

  const distR = Number(R.screenDistanceR ?? 0.18);
  const distL = Number(R.screenDistanceL ?? 0.36);
  const pow = Number(R.screenPower ?? 2);
  const dbW = renderer.domElement.width || DESIGN.w;
  const dbH = renderer.domElement.height || DESIGN.h;
  const count = Math.max(8, Math.min(64, opts.count ?? 32));

  // RT 픽셀 (있으면 샘플 UV 색 분류)
  let rtBuf = null;
  let rtW = 0;
  let rtH = 0;
  if (glassScreenReflRT?.texture) {
    const rt = glassScreenReflRT;
    rtW = rt.width;
    rtH = rt.height;
    rtBuf = new Uint8Array(rtW * rtH * 4);
    const prevRT = renderer.getRenderTarget();
    const tmp = new THREE.WebGLRenderTarget(rtW, rtH, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
    });
    const sc = new THREE.Scene();
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({ map: rt.texture, toneMapped: false })
    );
    sc.add(quad);
    const prevTone = renderer.toneMapping;
    const prevOut = renderer.outputColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setRenderTarget(tmp);
    renderer.clear();
    renderer.render(sc, cam);
    renderer.readRenderTargetPixels(tmp, 0, 0, rtW, rtH, rtBuf);
    renderer.setRenderTarget(prevRT);
    renderer.toneMapping = prevTone;
    renderer.outputColorSpace = prevOut;
    tmp.dispose();
    quad.geometry.dispose();
    quad.material.dispose();
  }

  const classify = (r, g, b, a) => {
    if (a < 8) return "empty";
    const max = Math.max(r, g, b);
    if (max < 40) return "dark";
    if (r > g + 25 && r > b + 25 && r > 80) return "hand";
    if (r > 100 && g > 100 && b < 80 && Math.abs(r - g) < 50) return "bunnyCover";
    if (g > r + 25 && g > b + 25 && g > 80) return "mountain";
    if (g > 80 && b > 80 && r < 80 && Math.abs(g - b) < 60) return "cucumberNo";
    if (b > r + 25 && b > g + 25 && b > 80) return "chuchu";
    if (r > 60 && b > 100 && g < 80) return "stoneBook";
    return "other";
  };

  const hitCounts = {
    bunnyCover: 0,
    chuchu: 0,
    stoneBook: 0,
    hand: 0,
    mountain: 0,
    cucumberNo: 0,
    empty: 0,
    dark: 0,
    other: 0,
  };
  const probes = [];

  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    // 실루엣 쪽 amp↑ : N.z 작게 (가장자리)
    const N = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.28).normalize();
    const P = C.clone().addScaledVector(N, radius * 0.98);
    const board = worldToBoard(P.x, P.y, P.z);
    // gl_FragCoord UV (y: 아래→위)
    const scrX = board.x / DESIGN.w;
    const scrY = 1 - board.y / DESIGN.h;
    const nz = Math.max(0, Math.min(1, N.z));
    const amp = Math.pow(Math.max(0, 1 - nz), pow);
    // 오른공: distR (왼 distL 미사용)
    const outU = scrX + N.x * distR * amp;
    const outV = scrY + N.y * distR * amp;
    const inBounds =
      outU >= 0 && outU <= 1 && outV >= 0 && outV <= 1;
    let sample = null;
    if (rtBuf && inBounds) {
      const sx = Math.min(rtW - 1, Math.max(0, Math.floor(outU * rtW)));
      // RT 버퍼는 readPixels 원점 아래 — dump와 같이 flip
      const syGL = Math.min(rtH - 1, Math.max(0, Math.floor(outV * rtH)));
      const sy = rtH - 1 - syGL;
      const idx = (sy * rtW + sx) * 4;
      const r = rtBuf[idx];
      const g = rtBuf[idx + 1];
      const b = rtBuf[idx + 2];
      const al = rtBuf[idx + 3];
      const id = classify(r, g, b, al);
      hitCounts[id] = (hitCounts[id] || 0) + 1;
      sample = { r, g, b, a: al, id, rtUV: [sx / rtW, sy / rtH] };
    } else if (!inBounds) {
      hitCounts.empty++;
    }
    probes.push({
      i,
      angle: a,
      glassBoard: [board.x, board.y],
      glassUV: [scrX, scrY],
      normal: N.toArray(),
      amp,
      outUV: [outU, outV],
      sampleBoard: [outU * DESIGN.w, (1 - outV) * DESIGN.h],
      inBounds,
      sample,
    });
  }

  const Cboard = worldToBoard(C.x, C.y, C.z);
  return {
    ok: true,
    side: "R",
    rightC: C.toArray(),
    rightCBoard: [Cboard.x, Cboard.y, Cboard.z],
    radius,
    screenDistanceR: distR,
    screenDistanceL: distL,
    screenPower: pow,
    drawingBuffer: [dbW, dbH],
    hitCounts,
    probeCount: probes.length,
    probes,
  };
}

/**
 * 화면 곡면 반사 RT → PNG/버퍼 (진단).
 * opts.matchMainDisplay=true → 메인과 동일: LinearToneMapping + sRGB
 * opts.linearByte=true → 톤맵·sRGB 없이 linear≈byte/255 (경로 검증용)
 * 기본(false/false) → NoToneMapping + sRGB (linear→sRGB만, 구 덤프 호환)
 */
function blitGlassScreenReflRT(opts = {}) {
  const side = opts.side === "R" || opts.side === "r" ? "R" : "L";
  const rtPick =
    side === "R"
      ? glassScreenReflRT_R || glassScreenReflRT
      : glassScreenReflRT_L || glassScreenReflRT;
  if (!renderer || !rtPick) return null;
  const rt = rtPick;
  const w = rt.width;
  const h = rt.height;
  const buf = new Uint8Array(w * h * 4);
  const prevRT = renderer.getRenderTarget();
  const tmp = new THREE.WebGLRenderTarget(w, h, {
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
  });
  // RT 대상 colorSpace가 Linear이면 renderer.outputColorSpace=sRGB여도 바이트가 선형으로 남음
  if (opts.linearByte) {
    tmp.texture.colorSpace = THREE.LinearSRGBColorSpace;
  } else {
    tmp.texture.colorSpace = THREE.SRGBColorSpace;
  }
  const prevTone = renderer.toneMapping;
  const prevOut = renderer.outputColorSpace;
  const prevExp = renderer.toneMappingExposure;
  const sc = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({
      map: rt.texture,
      toneMapped: opts.matchMainDisplay === true,
    })
  );
  sc.add(quad);
  if (opts.linearByte) {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  } else if (opts.matchMainDisplay) {
    renderer.toneMapping = THREE.LinearToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  } else {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  renderer.setRenderTarget(tmp);
  renderer.clear();
  renderer.render(sc, cam);
  renderer.readRenderTargetPixels(tmp, 0, 0, w, h, buf);
  renderer.setRenderTarget(prevRT);
  renderer.toneMapping = prevTone;
  renderer.toneMappingExposure = prevExp;
  renderer.outputColorSpace = prevOut;
  tmp.dispose();
  quad.geometry.dispose();
  quad.material.dispose();
  return { width: w, height: h, buf, glOriginBottomLeft: true };
}

/** 화면 곡면 반사 원본 RT → PNG dataURL (진단) */
function dumpGlassScreenReflDataURL(opts = {}) {
  const blit = blitGlassScreenReflRT(opts);
  if (!blit) return null;
  const { width: w, height: h, buf } = blit;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const src = (h - 1 - y) * w * 4;
    const dst = y * w * 4;
    img.data.set(buf.subarray(src, src + w * 4), dst);
  }
  ctx.putImageData(img, 0, 0);
  return {
    dataURL: canvas.toDataURL("image/png"),
    width: w,
    height: h,
    display:
      opts.linearByte
        ? "linearByte"
        : opts.matchMainDisplay
          ? "LinearToneMapping+sRGB"
          : "NoToneMapping+sRGB",
  };
}

function _srgbToLin(c) {
  const x = Math.min(1, Math.max(0, c));
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}
function _linToSrgb(c) {
  const x = Math.min(1, Math.max(0, c));
  return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
}
function _sampleGLBuf(buf, w, h, u, v) {
  const x = Math.max(0, Math.min(w - 1, Math.round(u * (w - 1))));
  const y = Math.max(0, Math.min(h - 1, Math.round(v * (h - 1))));
  const i = (y * w + x) * 4;
  return {
    r: buf[i],
    g: buf[i + 1],
    b: buf[i + 2],
    a: buf[i + 3],
    x,
    y,
  };
}
function _readCanvasDisplayUV(u, v) {
  if (!renderer) return null;
  const gl = renderer.getContext();
  const dbW = renderer.domElement.width;
  const dbH = renderer.domElement.height;
  const x = Math.max(0, Math.min(dbW - 1, Math.round(u * (dbW - 1))));
  const y = Math.max(0, Math.min(dbH - 1, Math.round(v * (dbH - 1))));
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(null);
  const px = new Uint8Array(4);
  gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  renderer.setRenderTarget(prev);
  return { r: px[0], g: px[1], b: px[2], a: px[3], x, y, dbW, dbH };
}
function _worldToUV(world) {
  const v = world.clone().project(camera);
  return {
    u: v.x * 0.5 + 0.5,
    v: v.y * 0.5 + 0.5,
    ndc: [+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)],
  };
}
function _findNamedObject(name) {
  return (
    sceneFront?.getObjectByName(name) ||
    sceneBehind?.getObjectByName(name) ||
    scene?.getObjectByName(name) ||
    null
  );
}

/**
 * 산·책 반사 원본 색 진단 (기본값·mix·마스크·위치 불변).
 * 표면 중앙 점 비교(동일 표시 변환) · 캡처 조건 감사 · 가림 표시 · 경로 검증.
 */
function diagnoseMountainBookReflSource(opts = {}) {
  if (!renderer || !camera || !glassEyesRoot) {
    return { ok: false, reason: "not ready" };
  }
  const R = GLASS_EYES.reflection || {};
  const names = opts.names || ["mountain", "stoneBook"];
  const sat = R.screenSat ?? 0.6;
  const gain = R.screenGain ?? 1;
  const mix = R.screenMix ?? 0.2;
  const savedCaptureNames = Array.isArray(R.screenCaptureNames)
    ? [...R.screenCaptureNames]
    : R.screenCaptureNames;

  // —— 1) 색공간·톤매핑 파이프라인 ——
  const pipeline = {
    main: {
      toneMapping: "LinearToneMapping",
      toneMappingExposure: renderer.toneMappingExposure,
      outputColorSpace: "SRGBColorSpace",
      note: "canvas readPixels = 이미 LinearTone+sRGB 적용 후 표시값",
    },
    rtCapture: {
      toneMapping: "NoToneMapping",
      outputColorSpace: "LinearSRGBColorSpace",
      screenScale: R.screenScale ?? 0.5,
      captureClearHex: R.captureClearHex || "#1A1A1A",
      clearAlpha: 0,
      note: "쉐이더 mix 전 선형 유지. 표시 비교 시 LinearTone+sRGB로 맞춤",
    },
    compareDisplay: "LinearToneMapping+sRGB (메인과 동일)",
  };

  // —— 2) 캡처 조건 감사 (조명·env·노출·재질) ——
  const countLights = (sc) => {
    let ambient = 0,
      key = 0,
      fill = 0,
      other = 0;
    const detail = [];
    sc?.traverse((o) => {
      if (!o.isLight) return;
      const info = {
        type: o.type,
        intensity: o.intensity,
        color: o.color?.getHexString?.(),
      };
      detail.push(info);
      if (o.isAmbientLight) ambient++;
      else if (o.isDirectionalLight && o.intensity > 1) key++;
      else if (o.isDirectionalLight) fill++;
      else other++;
    });
    return { ambient, key, fill, other, detail };
  };
  const behindLights = countLights(sceneBehind);
  const frontLights = countLights(sceneFront);
  const captureAudit = {
    objectEnvShared:
      sceneBehind?.environment === objectEnv &&
      sceneFront?.environment === objectEnv,
    objectEnvIntensity: OBJECT_ENV?.intensity ?? null,
    behindLights,
    frontLights,
    rtMovesFrontObjectsToBehind: true,
    rtSkipsFrontLights: true,
    lightRecipeSame:
      behindLights.ambient === frontLights.ambient &&
      behindLights.key === frontLights.key &&
      Math.abs(
        (behindLights.detail.find((d) => d.type === "AmbientLight")?.intensity ??
          -1) -
          (frontLights.detail.find((d) => d.type === "AmbientLight")?.intensity ??
            -2)
      ) < 1e-6,
    materials: "동일 메시 재질 이동 (교체 없음, solidDiag 아닐 때)",
    exposureDiff:
      "캡처 NoToneMapping vs 메인 LinearTone — 의도적(선형 mix). 임의 밝히기 없음",
    confirmedCaptureBugs: [],
  };
  if (!captureAudit.objectEnvShared) {
    captureAudit.confirmedCaptureBugs.push("OBJECT_ENV not shared behind/front");
  }
  if (!captureAudit.lightRecipeSame) {
    captureAudit.confirmedCaptureBugs.push(
      "behind vs front light recipe mismatch"
    );
  }

  // —— RT 갱신 후 표시 변환 버퍼 ——
  updateGlassScreenSpaceReflection({
    ssrDiagObjectColors: false,
  });
  const rtDisplay = blitGlassScreenReflRT({ matchMainDisplay: true });
  const rtLinear = blitGlassScreenReflRT({ linearByte: true });
  if (!rtDisplay || !rtLinear) {
    return { ok: false, reason: "no RT" };
  }

  const probesByName = {};
  const raycaster = new THREE.Raycaster();

  for (const name of names) {
    const obj = _findNamedObject(name);
    if (!obj) {
      probesByName[name] = { ok: false, reason: "missing" };
      continue;
    }
    const box = new THREE.Box3().setFromObject(obj);
    const c = new THREE.Vector3();
    const s = new THREE.Vector3();
    box.getCenter(c);
    box.getSize(s);
    const boardC = worldToBoard(c.x, c.y, c.z);
    // 앞면(카메라 +Z) 중앙 ± 약간 — 가장자리 제외
    const offsets = [
      ["frontCenter", 0, 0],
      ["frontL", -0.12, 0],
      ["frontR", 0.12, 0],
      ["frontU", 0, 0.1],
      ["frontD", 0, -0.08],
    ];
    const probes = [];
    for (const [label, ox, oy] of offsets) {
      const aim = new THREE.Vector3(
        c.x + s.x * ox,
        c.y + s.y * oy,
        box.max.z + 40
      );
      const dir = new THREE.Vector3(0, 0, -1);
      raycaster.set(aim, dir);
      const hits = raycaster.intersectObject(obj, true);
      const hit = hits[0];
      const world = hit
        ? hit.point.clone()
        : new THREE.Vector3(c.x + s.x * ox, c.y + s.y * oy, box.max.z - 2);
      const uv = _worldToUV(world);
      const inRt =
        uv.u >= 0 && uv.u <= 1 && uv.v >= 0 && uv.v <= 1;
      const rtD = inRt
        ? _sampleGLBuf(rtDisplay.buf, rtDisplay.width, rtDisplay.height, uv.u, uv.v)
        : null;
      const rtL = inRt
        ? _sampleGLBuf(rtLinear.buf, rtLinear.width, rtLinear.height, uv.u, uv.v)
        : null;
      probes.push({
        label,
        world: [+world.x.toFixed(1), +world.y.toFixed(1), +world.z.toFixed(1)],
        board: [
          +worldToBoard(world.x, world.y, world.z).x.toFixed(1),
          +worldToBoard(world.x, world.y, world.z).y.toFixed(1),
        ],
        uv: [+uv.u.toFixed(4), +uv.v.toFixed(4)],
        hitMesh: !!hit,
        rtDisplay: rtD
          ? { r: rtD.r, g: rtD.g, b: rtD.b, a: rtD.a }
          : null,
        rtLinearByte: rtL
          ? { r: rtL.r, g: rtL.g, b: rtL.b, a: rtL.a }
          : null,
      });
    }

    // 메인 화면: 해당 오브젝트만 단독 표시 후 같은 UV에서 읽기
    const visBackup = [];
    const allNamed = [
      "coffee",
      "cucumberNo",
      "laptop",
      "laugh",
      "beer",
      "mountain",
      "bunnyCover",
      "hand",
      "natori",
      "stoneBook",
      "chuchu",
    ];
    for (const n of allNamed) {
      const o = _findNamedObject(n);
      if (!o) continue;
      visBackup.push([o, o.visible]);
      o.visible = n === name;
    }
    if (glassEyesRoot) {
      visBackup.push([glassEyesRoot, glassEyesRoot.visible]);
      glassEyesRoot.visible = false;
    }
    if (pupilsGroup) {
      visBackup.push([pupilsGroup, pupilsGroup.visible]);
      pupilsGroup.visible = false;
    }
    if (titleMesh) {
      visBackup.push([titleMesh, titleMesh.visible]);
      titleMesh.visible = false;
    }
    if (glassBgMesh) {
      visBackup.push([glassBgMesh, glassBgMesh.visible]);
      glassBgMesh.visible = false;
    }
    renderOnce();
    for (const p of probes) {
      const [u, v] = p.uv;
      p.mainSoloDisplay = _readCanvasDisplayUV(u, v);
      // 동일 표시 조건 델타
      if (p.rtDisplay && p.mainSoloDisplay) {
        p.deltaDisplay = {
          r: p.rtDisplay.r - p.mainSoloDisplay.r,
          g: p.rtDisplay.g - p.mainSoloDisplay.g,
          b: p.rtDisplay.b - p.mainSoloDisplay.b,
        };
        p.deltaAbsMax = Math.max(
          Math.abs(p.deltaDisplay.r),
          Math.abs(p.deltaDisplay.g),
          Math.abs(p.deltaDisplay.b)
        );
      }
    }
    for (const [o, v] of visBackup) o.visible = v;

    // RT 단독 캡처(해당 이름만) — 다른 오브젝트 그림자·겹침 제외한 원본
    updateGlassScreenSpaceReflection({
      screenCaptureNames: [name],
      ssrDiagObjectColors: false,
    });
    const soloDisp = blitGlassScreenReflRT({ matchMainDisplay: true });
    const soloLin = blitGlassScreenReflRT({ linearByte: true });
    for (const p of probes) {
      const [u, v] = p.uv;
      if (!soloDisp) continue;
      p.rtSoloDisplay = _sampleGLBuf(
        soloDisp.buf,
        soloDisp.width,
        soloDisp.height,
        u,
        v
      );
      if (soloLin) {
        p.rtSoloLinearByte = _sampleGLBuf(
          soloLin.buf,
          soloLin.width,
          soloLin.height,
          u,
          v
        );
      }
      if (p.rtSoloDisplay && p.mainSoloDisplay) {
        p.deltaSoloVsMain = {
          r: p.rtSoloDisplay.r - p.mainSoloDisplay.r,
          g: p.rtSoloDisplay.g - p.mainSoloDisplay.g,
          b: p.rtSoloDisplay.b - p.mainSoloDisplay.b,
        };
        p.deltaSoloAbsMax = Math.max(
          Math.abs(p.deltaSoloVsMain.r),
          Math.abs(p.deltaSoloVsMain.g),
          Math.abs(p.deltaSoloVsMain.b)
        );
      }
    }

    probesByName[name] = {
      ok: true,
      aabbCenterBoard: [+boardC.x.toFixed(1), +boardC.y.toFixed(1)],
      aabbSize: [+s.x.toFixed(1), +s.y.toFixed(1), +s.z.toFixed(1)],
      probes,
    };
  }

  // 전체 목록 RT 복원 (solo 캡처가 reflection.screenCaptureNames를 덮어쓰지 않게 저장본 사용)
  updateGlassScreenSpaceReflection({
    screenCaptureNames: savedCaptureNames,
    ssrDiagObjectColors: false,
  });

  // —— 3) 가림 진단: 유리 마스크 ∩ 산·책 단색 반사 ∩ 실물 가림 ——
  updateGlassScreenSpaceReflection({
    ssrDiagObjectColors: true,
    screenCaptureNames: savedCaptureNames,
  });
  const saved = {
    mix: R.screenMix,
    mixR: R.screenMixR,
    sat: R.screenSat,
    gain: R.screenGain,
    gainR: R.screenGainR,
    sample: R.screenSample,
    raw: R.ssrDiagRaw,
    refr: R.showRefraction,
    composite: R.screenComposite,
  };

  const dbW = renderer.domElement.width;
  const dbH = renderer.domElement.height;
  const readDB = () => {
    const buf = new Uint8Array(dbW * dbH * 4);
    const gl = renderer.getContext();
    renderer.setRenderTarget(null);
    gl.readPixels(0, 0, dbW, dbH, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    return buf;
  };

  // 유리 마스크: 유리만 (오브젝트·동공·배경 숨김)
  const glassMaskVis = [];
  const hideForGlassMask = [
    "coffee",
    "cucumberNo",
    "laptop",
    "laugh",
    "beer",
    "mountain",
    "bunnyCover",
    "hand",
    "natori",
    "stoneBook",
    "chuchu",
  ];
  for (const n of hideForGlassMask) {
    const o = _findNamedObject(n);
    if (!o) continue;
    glassMaskVis.push([o, o.visible]);
    o.visible = false;
  }
  if (pupilsGroup) {
    glassMaskVis.push([pupilsGroup, pupilsGroup.visible]);
    pupilsGroup.visible = false;
  }
  if (titleMesh) {
    glassMaskVis.push([titleMesh, titleMesh.visible]);
    titleMesh.visible = false;
  }
  if (glassBgMesh) {
    glassMaskVis.push([glassBgMesh, glassBgMesh.visible]);
    glassBgMesh.visible = false;
  }
  if (glassEyesRoot) {
    glassMaskVis.push([glassEyesRoot, glassEyesRoot.visible]);
    glassEyesRoot.visible = true;
  }
  // 반사 off — 유리 몸통만
  setGlassSceneReflection({
    screenMix: 0,
    screenMixR: 0,
    ssrDiagRaw: 0,
    showRefraction: true,
  });
  renderOnce();
  const glassMaskBuf = readDB();
  for (const [o, v] of glassMaskVis) o.visible = v;

  // 굴절 OFF — 투과로 비치는 실물 초록/보라를 반사로 오인하지 않음
  // raw+mix1: 유리에 RT 단색만
  setGlassSceneReflection({
    screenMix: 0,
    screenMixR: 0,
    ssrDiagRaw: 0,
    showRefraction: false,
    screenComposite: "final",
  });
  renderOnce();
  const glassNoReflBuf = readDB();
  setGlassSceneReflection({
    screenMix: 1,
    screenMixR: 1,
    screenSat: 1,
    screenGain: 1,
    screenGainR: 1,
    ssrDiagRaw: 1,
    showRefraction: false,
    screenComposite: "final",
  });
  renderOnce();
  const glassReflBuf = readDB();

  // 앞쪽 실물 마스크 — 유리·동공 숨김
  const maskVis = [];
  if (glassEyesRoot) {
    maskVis.push([glassEyesRoot, glassEyesRoot.visible]);
    glassEyesRoot.visible = false;
  }
  if (pupilsGroup) {
    maskVis.push([pupilsGroup, pupilsGroup.visible]);
    pupilsGroup.visible = false;
  }
  renderOnce();
  const frontMaskBuf = readDB();
  for (const [o, v] of maskVis) o.visible = v;

  // 진단 오버레이: 노출=산 라임/책 마젠타, 가림=산 어두운올리브/책 어두운보라
  const overlay = document.createElement("canvas");
  overlay.width = dbW;
  overlay.height = dbH;
  const octx = overlay.getContext("2d");
  const oimg = octx.createImageData(dbW, dbH);
  let cnt = {
    mountainExposed: 0,
    mountainOccluded: 0,
    bookExposed: 0,
    bookOccluded: 0,
  };
  for (let y = 0; y < dbH; y++) {
    for (let x = 0; x < dbW; x++) {
      const glY = dbH - 1 - y;
      const i = (glY * dbW + x) * 4;
      const gr = glassMaskBuf[i];
      const gg = glassMaskBuf[i + 1];
      const gb = glassMaskBuf[i + 2];
      const ga = glassMaskBuf[i + 3];
      // 유리 몸통만 (실물 픽셀 제외)
      const onGlass = ga > 8 && gr + gg + gb > 40;
      const di = (y * dbW + x) * 4;
      if (!onGlass) {
        oimg.data[di + 3] = 0;
        continue;
      }
      const r0 = glassNoReflBuf[i];
      const g0 = glassNoReflBuf[i + 1];
      const b0 = glassNoReflBuf[i + 2];
      const r = glassReflBuf[i];
      const g = glassReflBuf[i + 1];
      const b = glassReflBuf[i + 2];
      const a = glassReflBuf[i + 3];
      // mix0↔1 차분 — 반사로 바뀐 픽셀만
      const dR = r - r0;
      const dG = g - g0;
      const dB = b - b0;
      const changed = Math.abs(dR) + Math.abs(dG) + Math.abs(dB) > 40;
      const fr = frontMaskBuf[i];
      const fg = frontMaskBuf[i + 1];
      const fb = frontMaskBuf[i + 2];
      const fa = frontMaskBuf[i + 3];
      const frontHit = fa > 20 && fr + fg + fb > 30;
      const isMountain =
        changed && a > 8 && g > r + 40 && g > b + 40 && g > 60;
      const isBook =
        changed && a > 8 && r > 80 && b > 80 && g < r - 20 && g < b - 20;
      if (isMountain) {
        if (frontHit) {
          oimg.data[di] = 40;
          oimg.data[di + 1] = 80;
          oimg.data[di + 2] = 20;
          oimg.data[di + 3] = 220;
          cnt.mountainOccluded++;
        } else {
          oimg.data[di] = 0;
          oimg.data[di + 1] = 255;
          oimg.data[di + 2] = 80;
          oimg.data[di + 3] = 220;
          cnt.mountainExposed++;
        }
      } else if (isBook) {
        if (frontHit) {
          oimg.data[di] = 80;
          oimg.data[di + 1] = 0;
          oimg.data[di + 2] = 100;
          oimg.data[di + 3] = 220;
          cnt.bookOccluded++;
        } else {
          oimg.data[di] = 255;
          oimg.data[di + 2] = 255;
          oimg.data[di + 1] = 0;
          oimg.data[di + 3] = 220;
          cnt.bookExposed++;
        }
      } else {
        oimg.data[di + 3] = 0;
      }
    }
  }
  octx.putImageData(oimg, 0, 0);
  const occlusionOverlayDataURL = overlay.toDataURL("image/png");

  // 진단 설정 복원 + 정상 RT
  if (GLASS_EYES.reflection) {
    GLASS_EYES.reflection.ssrDiagObjectColors = false;
  }
  setGlassSceneReflection({
    screenMix: saved.mix,
    screenMixR: saved.mixR,
    screenSat: saved.sat,
    screenGain: saved.gain,
    screenGainR: saved.gainR,
    ssrDiagRaw: saved.raw ?? 0,
    showRefraction: saved.refr !== false,
    screenComposite: saved.composite || "final",
  });
  updateGlassScreenSpaceReflection({
    ssrDiagObjectColors: false,
    screenCaptureNames: savedCaptureNames,
  });
  renderOnce();

  // —— 4) 경로 검증: rim 공식으로 산/책 RT를 치는 유리점 1개 ——
  let pathVerify = { ok: false, reason: "no rim hit on mountain/book" };
  {
    const seam = getGlassSeamParams(glassEyesRoot, glassFinalScale);
    let radius = 0;
    glassEyesRoot.traverse((obj) => {
      if (!obj.isMesh) return;
      if (!/sphere (left|right)/i.test(obj.name || "")) return;
      const box = new THREE.Box3().setFromObject(obj);
      const size = new THREE.Vector3();
      box.getSize(size);
      radius = Math.max(radius, 0.5 * Math.max(size.x, size.y, size.z));
    });
    if (radius < 1e-3) radius = estimateLeftBallRadius();
    const distL = Number(R.screenDistanceL ?? 0.36);
    const distR = Number(R.screenDistanceR ?? 0.3);
    const pow = Number(R.screenPower ?? 2);
    const rtNow = blitGlassScreenReflRT({ linearByte: true });
    const rtDispNow = blitGlassScreenReflRT({ matchMainDisplay: true });
    const candidates = [];
    for (const side of ["L", "R"]) {
      const C = side === "R" ? seam.rightC : seam.leftC;
      const dist = side === "R" ? distR : distL;
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const N = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.28).normalize();
        const P = C.clone().addScaledVector(N, radius * 0.98);
        const board = worldToBoard(P.x, P.y, P.z);
        const scrX = board.x / DESIGN.w;
        const scrY = 1 - board.y / DESIGN.h;
        const nz = Math.max(0, Math.min(1, N.z));
        const amp = Math.pow(Math.max(0, 1 - nz), pow);
        const outU = scrX + N.x * dist * amp;
        const outV = scrY + N.y * dist * amp;
        if (outU < 0 || outU > 1 || outV < 0 || outV > 1) continue;
        const rtD = _sampleGLBuf(
          rtDispNow.buf,
          rtDispNow.width,
          rtDispNow.height,
          outU,
          outV
        );
        const rtL = _sampleGLBuf(
          rtNow.buf,
          rtNow.width,
          rtNow.height,
          outU,
          outV
        );
        if (rtL.a < 8) continue;
        const isM = rtD.g > rtD.r + 25 && rtD.g > rtD.b + 25 && rtD.g > 60;
        const isB =
          rtD.r > 40 &&
          rtD.g > 30 &&
          rtD.b > 25 &&
          rtD.r + rtD.g + rtD.b < 220 &&
          Math.abs(rtD.r - rtD.g) < 25 &&
          rtD.r > rtD.b;
        // 책은 갈색·회색 — 단색 보라 아님. 표시색으로 책 영역 UV 근처도 허용
        const bookBox = probesByName.stoneBook?.aabbCenterBoard;
        const mtBox = probesByName.mountain?.aabbCenterBoard;
        const sbx = outU * DESIGN.w;
        const sby = (1 - outV) * DESIGN.h;
        const nearBook =
          bookBox &&
          Math.hypot(sbx - bookBox[0], sby - bookBox[1]) < 160;
        const nearMt =
          mtBox && Math.hypot(sbx - mtBox[0], sby - mtBox[1]) < 160;
        let target = null;
        if (isM || nearMt) target = "mountain";
        else if (isB || nearBook) target = "stoneBook";
        if (!target) continue;
        const gx = Math.round(scrX * (dbW - 1));
        const gyGL = Math.round(scrY * (dbH - 1));
        const mi = (gyGL * dbW + gx) * 4;
        const fr = frontMaskBuf[mi];
        const fg = frontMaskBuf[mi + 1];
        const fb = frontMaskBuf[mi + 2];
        const fa = frontMaskBuf[mi + 3];
        const frontHit = fa > 20 && fr + fg + fb > 30;
        candidates.push({
          target,
          side,
          exposed: !frontHit,
          glassUV: [scrX, scrY],
          outUV: [outU, outV],
          amp,
          rtD,
          rtL,
          score:
            (target === "mountain" && isM ? 100 : 0) +
            (target === "stoneBook" && isB ? 80 : 0) +
            (nearMt || nearBook ? 20 : 0) +
            (!frontHit ? 50 : 0) +
            rtD.g * 0.1,
        });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    // 노출 우선, 없으면 최고점
    const pick =
      candidates.find((c) => c.exposed) || candidates[0] || null;
    if (pick) {
      const [gu, gv] = pick.glassUV;
      setGlassSceneReflection({
        screenMix: 0,
        screenMixR: 0,
        showRefraction: true,
        ssrDiagRaw: 0,
      });
      renderOnce();
      const glassOnly = _readCanvasDisplayUV(gu, gv);
      setGlassSceneReflection({
        screenMix: mix,
        screenMixR: R.screenMixR,
        screenSat: sat,
        screenGain: gain,
        screenGainR: R.screenGainR ?? gain,
        screenComposite: "final",
        ssrDiagRaw: 0,
        showRefraction: true,
      });
      renderOnce();
      const actual = _readCanvasDisplayUV(gu, gv);
      const maskA = (pick.rtL.a ?? 0) / 255;
      const rl = pick.rtL.r / 255;
      const gl_ = pick.rtL.g / 255;
      const bl = pick.rtL.b / 255;
      const lum = 0.299 * rl + 0.587 * gl_ + 0.114 * bl;
      const toneR = (lum + (rl - lum) * sat) * gain;
      const toneG = (lum + (gl_ - lum) * sat) * gain;
      const toneB = (lum + (bl - lum) * sat) * gain;
      const gR = _srgbToLin(glassOnly.r / 255);
      const gG = _srgbToLin(glassOnly.g / 255);
      const gB = _srgbToLin(glassOnly.b / 255);
      const wUser = mix * maskA;
      const expUser = {
        r: gR * (1 - mix) + toneR * wUser,
        g: gG * (1 - mix) + toneG * wUser,
        b: gB * (1 - mix) + toneB * wUser,
      };
      const wSh = Math.min(1, Math.max(0, mix * maskA));
      const expShader = {
        r: gR * (1 - wSh) + toneR * wSh,
        g: gG * (1 - wSh) + toneG * wSh,
        b: gB * (1 - wSh) + toneB * wSh,
      };
      const toDisp8 = (lin) => ({
        r: Math.round(_linToSrgb(lin.r) * 255),
        g: Math.round(_linToSrgb(lin.g) * 255),
        b: Math.round(_linToSrgb(lin.b) * 255),
      });
      const deltaActual = {
        r: actual.r - glassOnly.r,
        g: actual.g - glassOnly.g,
        b: actual.b - glassOnly.b,
      };
      pathVerify = {
        ok: true,
        target: pick.target,
        side: pick.side,
        exposed: pick.exposed,
        candidateCount: candidates.length,
        glassUV: pick.glassUV.map((v) => +v.toFixed(4)),
        sampleUV: pick.outUV.map((v) => +v.toFixed(4)),
        maskApprox: +maskA.toFixed(3),
        mix,
        sat,
        gain,
        glassOnlyDisplay: {
          r: glassOnly.r,
          g: glassOnly.g,
          b: glassOnly.b,
        },
        rtLinearByte: {
          r: pick.rtL.r,
          g: pick.rtL.g,
          b: pick.rtL.b,
          a: pick.rtL.a,
        },
        rtDisplay: {
          r: pick.rtD.r,
          g: pick.rtD.g,
          b: pick.rtD.b,
        },
        expectedUserFormulaDisplay: toDisp8(expUser),
        expectedShaderMixDisplay: toDisp8(expShader),
        actualDisplay: { r: actual.r, g: actual.g, b: actual.b },
        deltaActualMinusGlass: deltaActual,
        note:
          "rim outUV=scr+n.xy*dist*amp. 표시공간 동일. mask≈RT.a (maskScr·softRim 미포함). 사용자식 glass×0.8+RT×0.2×mask",
      };
    }
  }

  renderOnce();

  // 요약 통계
  const summarize = (name) => {
    const block = probesByName[name];
    if (!block?.ok) return null;
    const deltas = block.probes
      .map((p) => p.deltaSoloAbsMax)
      .filter((d) => d != null);
    const means = block.probes
      .filter((p) => p.rtSoloDisplay && p.mainSoloDisplay)
      .map((p) => ({
        label: p.label,
        main: p.mainSoloDisplay,
        rt: p.rtSoloDisplay,
        dMax: p.deltaSoloAbsMax,
        rtLin: p.rtSoloLinearByte,
      }));
    return {
      probeCount: means.length,
      maxDeltaSoloVsMain: deltas.length ? Math.max(...deltas) : null,
      meanDeltaSoloVsMain: deltas.length
        ? +(deltas.reduce((a, b) => a + b, 0) / deltas.length).toFixed(1)
        : null,
      samples: means,
    };
  };

  return {
    ok: true,
    pipeline,
    captureAudit,
    probes: probesByName,
    summary: {
      mountain: summarize("mountain"),
      stoneBook: summarize("stoneBook"),
    },
    occlusion: {
      counts: cnt,
      legend: {
        mountainExposed: "lime #00FF50",
        mountainOccluded: "dark olive",
        bookExposed: "magenta #FF00FF",
        bookOccluded: "dark purple",
      },
      overlayDataURL: occlusionOverlayDataURL,
    },
    pathVerify,
    reflectionDefaultsKept: {
      screenMix: mix,
      screenComposite: R.screenComposite,
      screenDistanceL: R.screenDistanceL,
      screenDistanceR: R.screenDistanceR,
      screenGainR: R.screenGainR,
    },
  };
}

/** 좌·우 CubeCamera 6면 dataURL */
function dumpGlassCubeFaces(size = 256) {
  const pack = (rt) => {
    if (!rt?.texture) return null;
    const faces = {};
    for (let i = 0; i < 6; i++) {
      faces[CUBE_FACE_IDS[i]] = renderCubeFaceDataURL(rt.texture, i, size);
    }
    return faces;
  };
  return {
    size,
    L: pack(glassCubeRT_L),
    R: pack(glassCubeRT_R),
    mid: pack(glassCubeRT),
  };
}

/** PMREM env를 크롬 구로 미리보기 (손 형태 유지 여부) */
function dumpPmremChromeBallDataURL(side = "L", size = 256) {
  const env =
    side === "R" ? glassSceneEnvR : side === "mid" ? glassSceneEnv : glassSceneEnvL;
  if (!renderer || !env) return null;
  const sc = new THREE.Scene();
  sc.background = new THREE.Color(0x1a1a1a);
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 64),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 1,
      roughness: 0.05,
      envMap: env,
      envMapIntensity: 1,
    })
  );
  sc.add(ball);
  const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 20);
  cam.position.set(0, 0.15, 2.6);
  cam.lookAt(0, 0, 0);
  const rt = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
  });
  const prevRT = renderer.getRenderTarget();
  const prevTone = renderer.toneMapping;
  const prevOut = renderer.outputColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setRenderTarget(rt);
  renderer.clear();
  renderer.render(sc, cam);
  const buf = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
  renderer.setRenderTarget(prevRT);
  renderer.toneMapping = prevTone;
  renderer.outputColorSpace = prevOut;
  ball.geometry.dispose();
  ball.material.dispose();
  rt.dispose();

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const src = (size - 1 - y) * size * 4;
    const dst = y * size * 4;
    img.data.set(buf.subarray(src, src + size * 4), dst);
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

/**
 * 씬 반사 ON → Cube PMREM을 envMap으로 (Physical IBL).
 * method "screen"만이면 Cube env 끔. cube|both는 이전 세기 유지.
 */
function applyGlassSceneEnvToMaterials() {
  const R = GLASS_EYES.reflection || {};
  const method = R.method || "cube";
  const useCube = method === "cube" || method === "both";
  const showRefl =
    R.enabled !== false &&
    R.showReflection !== false &&
    (R.intensity ?? 0) > 1e-6;
  const dual = R.mode === "dual";
  const baseStaged = GLASS_EYES.material?.envMapIntensity ?? 0.45;
  const keep = R.keepStagedEnv !== false;

  let envTex = glassEnv;
  let inten = keep ? baseStaged : 0;
  // cube|both: mid PMREM (dual이면 intensity×0.2 — 기존 유리광 세기)
  if (useCube && showRefl && glassSceneEnv) {
    envTex = glassSceneEnv;
    inten = dual
      ? (R.intensity ?? 0.9) * 0.2
      : R.intensity ?? 0.9;
  }

  glassEyesRoot?.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m || !("envMap" in m)) continue;
      m.envMap = envTex;
      m.envMapIntensity = inten;
      m.needsUpdate = true;
    }
  });
}

/** @deprecated 이름 호환 — applyGlassSceneEnvToMaterials */
function applyStagedEnvForReflection() {
  applyGlassSceneEnvToMaterials();
}

/** 씬 큐브·화면곡면·Fresnel·동공 페이드 유니폼 동기화 */
function syncGlassSceneReflectUniforms() {
  const R = GLASS_EYES.reflection || {};
  const method = R.method || "cube";
  const pupils = getPupilFadeParams();
  const seam = glassEyesRoot
    ? getGlassSeamParams(glassEyesRoot, glassFinalScale)
    : null;
  const spanX =
    seam?.leftC && seam?.rightC
      ? Math.abs(seam.rightC.x - seam.leftC.x)
      : 200;
  const blendHalf = Math.max(20, spanX * 0.22);

  const showRefl =
    R.enabled !== false &&
    R.showReflection !== false &&
    (R.intensity ?? 0) > 1e-6;
  const useCube = method === "cube" || method === "both";
  const dual = useCube && R.mode === "dual";
  const screenOn = method === "screen" || method === "both" ? 1 : 0;
  const screenMix =
    R.enabled !== false && R.showReflection !== false
      ? R.screenMix ?? 0
      : 0;
  const dbW = renderer?.domElement?.width || 1;
  const dbH = renderer?.domElement?.height || 1;

  const roots = [glassEyesRoot, glassContentRoot].filter(Boolean);
  for (const root of roots) {
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        const u = m?.userData?.sceneReflectUniforms;
        if (!u) continue;
        if (u.uSceneCube && glassCubeRT)
          u.uSceneCube.value = glassCubeRT.texture;
        if (u.uSceneCubeL && glassCubeRT_L)
          u.uSceneCubeL.value = glassCubeRT_L.texture;
        if (u.uSceneCubeR && glassCubeRT_R)
          u.uSceneCubeR.value = glassCubeRT_R.texture;
        if (u.uScreenReflMap && glassScreenReflRT)
          u.uScreenReflMap.value = glassScreenReflRT.texture;
        if (u.uScreenReflDepth && glassScreenReflRT?.depthTexture)
          u.uScreenReflDepth.value = glassScreenReflRT.depthTexture;
        if (u.uScreenReflMapL && glassScreenReflRT_L)
          u.uScreenReflMapL.value = glassScreenReflRT_L.texture;
        if (u.uScreenReflMapR && glassScreenReflRT_R)
          u.uScreenReflMapR.value = glassScreenReflRT_R.texture;
        if (u.uScreenReflDepthL && glassScreenReflRT_L?.depthTexture)
          u.uScreenReflDepthL.value = glassScreenReflRT_L.depthTexture;
        if (u.uScreenReflDepthR && glassScreenReflRT_R?.depthTexture)
          u.uScreenReflDepthR.value = glassScreenReflRT_R.depthTexture;
        if (u.uMirrorViewProjL) u.uMirrorViewProjL.value.copy(glassMirrorViewProjL);
        if (u.uMirrorViewProjR) u.uMirrorViewProjR.value.copy(glassMirrorViewProjR);
        if (u.uMirrorSample) {
          u.uMirrorSample.value =
            screenOn > 0 && R.mirrorCameras !== false ? 1 : 0;
        }
        if (u.uScreenReflOn) u.uScreenReflOn.value = screenOn;
        if (u.uScreenReflMix) u.uScreenReflMix.value = screenMix;
        if (u.uScreenReflMixR) {
          u.uScreenReflMixR.value =
            R.screenMixR != null ? R.screenMixR : screenMix;
        }
        if (u.uScreenReflFinal)
          u.uScreenReflFinal.value = R.screenComposite === "final" ? 1 : 0;
        if (u.uScreenReflSat) u.uScreenReflSat.value = R.screenSat ?? 0.6;
        if (u.uScreenReflGain) u.uScreenReflGain.value = R.screenGain ?? 1;
        if (u.uScreenReflGainR)
          u.uScreenReflGainR.value = R.screenGainR ?? R.screenGain ?? 1;
        const distFallback = R.screenDistance ?? 0.18;
        if (u.uScreenReflDist) u.uScreenReflDist.value = distFallback;
        if (u.uScreenReflDistL)
          u.uScreenReflDistL.value = R.screenDistanceL ?? distFallback;
        if (u.uScreenReflDistR)
          u.uScreenReflDistR.value = R.screenDistanceR ?? distFallback;
        if (u.uScreenInward)
          u.uScreenInward.value = Math.max(0, Math.min(1, R.screenInward ?? 0));
        if (u.uScreenSampleSSR)
          u.uScreenSampleSSR.value = R.screenSample === "ssr" ? 1 : 0;
        if (u.uSSRSteps) u.uSSRSteps.value = R.ssrSteps ?? 24;
        if (u.uSSRStep) u.uSSRStep.value = R.ssrStep ?? 56;
        if (u.uSSRThickness) u.uSSRThickness.value = R.ssrThickness ?? 140;
        if (u.uSSRStartBias) u.uSSRStartBias.value = R.ssrStartBias ?? 12;
        if (u.uSSRBandScale)
          u.uSSRBandScale.value = Math.max(0, Math.min(1, R.ssrBandScale ?? 1));
        if (u.uSSRDepthScale)
          u.uSSRDepthScale.value = Math.max(0.05, Math.min(2, R.ssrDepthScale ?? 1));
        if (u.uSSRBracketRefine != null)
          u.uSSRBracketRefine.value = R.ssrBracketRefine ? 1 : 0;
        if (u.uSSRFresnelMin != null)
          u.uSSRFresnelMin.value = Math.max(0, Math.min(1, R.ssrFresnelMin ?? 0.2));
        if (u.uSSRTiltY != null) u.uSSRTiltY.value = R.ssrTiltY ?? 0;
        if (u.uSSRDiagRaw) u.uSSRDiagRaw.value = R.ssrDiagRaw ? 1 : 0;
        if (u.uCameraNear) u.uCameraNear.value = camera?.near ?? 0.1;
        if (u.uCameraFar) u.uCameraFar.value = camera?.far ?? 20000;
        if (u.uScreenReflPow) u.uScreenReflPow.value = R.screenPower ?? 2;
        if (u.uScreenReflRes) u.uScreenReflRes.value.set(dbW, dbH);
        if (u.uScreenBandWiden)
          u.uScreenBandWiden.value = Math.max(1, R.screenBandWiden ?? 1);
        if (u.uSceneReflIntensity) {
          const base = showRefl && useCube ? R.intensity ?? 0 : 0;
          u.uSceneReflIntensity.value = base * getInsertRimIntensityMul();
        }
        if (u.uSceneReflFresnelPow)
          u.uSceneReflFresnelPow.value = R.fresnelPow ?? 1.15;
        if (u.uSceneReflFresnelBias)
          u.uSceneReflFresnelBias.value = R.fresnelBias ?? 0.05;
        if (u.uSceneReflFresnelScale)
          u.uSceneReflFresnelScale.value = R.fresnelScale ?? 1.2;
        if (u.uSceneReflBandStart)
          u.uSceneReflBandStart.value = R.bandStart ?? 0.08;
        if (u.uSceneReflBandEnd)
          u.uSceneReflBandEnd.value = R.bandEnd ?? 0.52;
        if (u.uSceneReflDual) u.uSceneReflDual.value = dual ? 1 : 0;
        if (u.uSceneReflSeamX && seam) u.uSceneReflSeamX.value = seam.seamX;
        if (u.uSceneReflBlendHalf)
          u.uSceneReflBlendHalf.value = blendHalf;
        if (u.uShowRefraction)
          u.uShowRefraction.value = R.showRefraction === false ? 0 : 1;
        if (u.uPupilL) u.uPupilL.value.copy(pupils.left);
        if (u.uPupilR) u.uPupilR.value.copy(pupils.right);
        if (u.uPupilRadL) {
          u.uPupilRadL.value = pupils.radiusL * (R.pupilFadeOuter ?? 1.35);
        }
        if (u.uPupilRadLIn) {
          u.uPupilRadLIn.value = pupils.radiusL * (R.pupilFadeInner ?? 0.42);
        }
        if (u.uPupilRadR) {
          u.uPupilRadR.value = pupils.radiusR * (R.pupilFadeOuter ?? 1.35);
        }
        if (u.uPupilRadRIn) {
          u.uPupilRadRIn.value = pupils.radiusR * (R.pupilFadeInner ?? 0.42);
        }
        if (u.uProxyHandCube)
          u.uProxyHandCube.value = proxyHandCubeRT?.texture || null;
        if (u.uProxyHandMix) u.uProxyHandMix.value = proxyHandMix;
      }
    });
  }
}

/**
 * 런타임 반사 숫자만 바꾸기 (재캡처 없음).
 * intensity/mode/show* 변경. mode를 dual로 처음 켤 땐 updateGlassSceneReflection 권장.
 */
function setGlassSceneReflection(patch = {}) {
  if (!GLASS_EYES.reflection) GLASS_EYES.reflection = {};
  const { highlightPlane, ...rest } = patch;
  Object.assign(GLASS_EYES.reflection, rest);
  if (highlightPlane && GLASS_EYES.reflection.highlightPlane) {
    Object.assign(GLASS_EYES.reflection.highlightPlane, highlightPlane);
  }
  applyStagedEnvForReflection();
  syncGlassSceneReflectUniforms();
  renderOnce();
  return { ...GLASS_EYES.reflection };
}

function applyGlassMaterial(root, finalScale, wrap = null) {
  const M = GLASS_EYES.material;
  const col = M.color || [1, 1, 1];
  const thicknessPx = M.thicknessPx ?? 2;
  const thicknessEdgePx = M.thicknessEdgePx ?? thicknessPx;
  const scale = finalScale > 1e-6 ? finalScale : 1;
  const thicknessLocal = thicknessPx / scale;
  const thicknessEdgeLocal = thicknessEdgePx / scale;
  const thickPow = M.thicknessEdgePow ?? 4;
  const useTransmission = M.useTransmission === true;
  const centerAlpha = M.centerAlpha ?? 0.1;
  const debugSolid = M.debugSolid === true;
  const solidCol = M.debugSolidColor || [1, 0.15, 0.85];
  const specCol = M.specularColor || [1, 1, 1];
  const seam = getGlassSeamParams(wrap, finalScale);

  let hasUV = false;
  root.traverse((obj) => {
    if (obj.isMesh && obj.geometry?.attributes?.uv) hasUV = true;
  });

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const next = mats.map(() => {
      if (debugSolid) {
        return new THREE.MeshBasicMaterial({
          color: new THREE.Color(solidCol[0], solidCol[1], solidCol[2]),
          transparent: false,
          depthWrite: true,
          depthTest: true,
          side: THREE.DoubleSide,
          toneMapped: false,
        });
      }

      const mat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(col[0], col[1], col[2]),
        metalness: M.metalness ?? 0,
        roughness: M.roughness ?? 0,
        ior: M.ior ?? 1.5,
        envMap: glassEnv,
        envMapIntensity: M.envMapIntensity ?? 1,
        specularIntensity: M.specularIntensity ?? 1,
        specularColor: new THREE.Color(specCol[0], specCol[1], specCol[2]),
        clearcoat: M.clearcoat ?? 0,
        clearcoatRoughness: M.clearcoatRoughness ?? 1,
        // thick GLB(바깥+안쪽 면): DoubleSide로 안쪽 면(공동 향 와인딩)도 그림.
        // depthTest+depthWrite로 정면에서는 가까운 바깥만, 외곽에서는 두 실루엣.
        depthWrite: true,
        depthTest: true,
        side: THREE.DoubleSide,
      });

      if (useTransmission) {
        mat.transmission = M.transmission ?? 1;
        // 균일 두께 (법선 변조 OFF — glass-iso 기본 경로)
        mat.thickness = thicknessLocal;
        const attCol = M.attenuationColor || [1, 1, 1];
        const attDistPx = M.attenuationDistancePx ?? 1e6;
        mat.attenuationColor = new THREE.Color(attCol[0], attCol[1], attCol[2]);
        mat.attenuationDistance = attDistPx;
        mat.transparent = true;
        mat.opacity = 1;

        const useNormalThickness = M.useNormalThickness === true;
        const wallBandRefract = M.wallBandRefract ?? 1;
        const wallBandDark = M.wallBandDark ?? 0;
        const useSeam = useNormalThickness && seam.seamHalf > 0;

        const G = M.grain || {};
        const grainKey = `rmicro_${G.reflectMicroScale ?? 0.42}`;
        const Refl = GLASS_EYES.reflection || {};
        const reflKey = `ssrefl_${Refl.method || "both"}_scrFinalDef1`;
        const useCubeInit =
          (Refl.method || "both") === "cube" ||
          (Refl.method || "both") === "both";
        const useScreenInit =
          (Refl.method || "both") === "screen" ||
          (Refl.method || "both") === "both";

        mat.onBeforeCompile = (shader) => {
          // SSR 적중 지도(diag)용 — 투과에 묻히지 않게 최종 합성
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <common>",
            `#include <common>
vec3 ssrHitDiagColor = vec3( 0.0 );
float ssrHitDiagAmt = 0.0;
vec3 screenReflFinalTone = vec3( 0.0 );
float screenReflFinalW = 0.0;
vec3 cubeReflFinalAdd = vec3( 0.0 );
`
          );
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <opaque_fragment>",
            `
// 화면 반사 final 경로: 톤맵 전, 투과 포함 outgoingLight와 선형 보간.
// Cube 테두리 광은 보간 후 가산 → mix로 약해지지 않음.
if ( screenReflFinalW > 1e-6 ) {
	outgoingLight = mix( outgoingLight, screenReflFinalTone, clamp( screenReflFinalW, 0.0, 1.0 ) );
}
outgoingLight += cubeReflFinalAdd;
if ( ssrHitDiagAmt > 0.5 ) {
	outgoingLight = mix( outgoingLight, ssrHitDiagColor, 0.92 );
}
#include <opaque_fragment>
`
          );
          shader.uniforms.uReflectMicroScale = {
            value: G.reflectMicroScale ?? 0.42,
          };
          shader.uniforms.uReflectMicroAmt = {
            value: G.reflectMicroAmt ?? 0,
          };
          // 주변 오브젝트 반사 (cube / screen / both)
          const emptyCube = glassCubeRT?.texture || null;
          shader.uniforms.uSceneCube = { value: emptyCube };
          shader.uniforms.uSceneCubeL = { value: glassCubeRT_L?.texture || null };
          shader.uniforms.uSceneCubeR = { value: glassCubeRT_R?.texture || null };
          shader.uniforms.uProxyHandCube = {
            value: proxyHandCubeRT?.texture || null,
          };
          shader.uniforms.uProxyHandMix = { value: proxyHandMix };
          shader.uniforms.uScreenReflMap = {
            value: glassScreenReflRT?.texture || null,
          };
          shader.uniforms.uScreenReflDepth = {
            value: glassScreenReflRT?.depthTexture || null,
          };
          shader.uniforms.uScreenReflMapL = {
            value: glassScreenReflRT_L?.texture || null,
          };
          shader.uniforms.uScreenReflMapR = {
            value: glassScreenReflRT_R?.texture || null,
          };
          shader.uniforms.uScreenReflDepthL = {
            value: glassScreenReflRT_L?.depthTexture || null,
          };
          shader.uniforms.uScreenReflDepthR = {
            value: glassScreenReflRT_R?.depthTexture || null,
          };
          shader.uniforms.uMirrorViewProjL = {
            value: glassMirrorViewProjL.clone(),
          };
          shader.uniforms.uMirrorViewProjR = {
            value: glassMirrorViewProjR.clone(),
          };
          shader.uniforms.uMirrorSample = {
            value:
              useScreenInit && Refl.mirrorCameras !== false ? 1 : 0,
          };
          shader.uniforms.uScreenReflOn = {
            value: useScreenInit ? 1 : 0,
          };
          shader.uniforms.uScreenReflMix = {
            value: Refl.screenMix ?? 0.3,
          };
          shader.uniforms.uScreenReflMixR = {
            value:
              Refl.screenMixR != null
                ? Refl.screenMixR
                : Refl.screenMix ?? 0.3,
          };
          shader.uniforms.uScreenReflFinal = {
            value: Refl.screenComposite === "final" ? 1 : 0,
          };
          shader.uniforms.uScreenReflSat = {
            value: Refl.screenSat ?? 0.6,
          };
          shader.uniforms.uScreenReflGain = {
            value: Refl.screenGain ?? 1,
          };
          shader.uniforms.uScreenReflGainR = {
            value: Refl.screenGainR ?? Refl.screenGain ?? 1,
          };
          shader.uniforms.uScreenReflDist = {
            value: Refl.screenDistance ?? 0.18,
          };
          shader.uniforms.uScreenReflDistL = {
            value: Refl.screenDistanceL ?? Refl.screenDistance ?? 0.18,
          };
          shader.uniforms.uScreenReflDistR = {
            value: Refl.screenDistanceR ?? Refl.screenDistance ?? 0.18,
          };
          shader.uniforms.uScreenInward = {
            value: Math.max(0, Math.min(1, Refl.screenInward ?? 0)),
          };
          shader.uniforms.uScreenSampleSSR = {
            value: Refl.screenSample === "ssr" ? 1 : 0,
          };
          shader.uniforms.uSSRSteps = { value: Refl.ssrSteps ?? 24 };
          shader.uniforms.uSSRStep = { value: Refl.ssrStep ?? 56 };
          shader.uniforms.uSSRThickness = { value: Refl.ssrThickness ?? 140 };
          shader.uniforms.uSSRStartBias = { value: Refl.ssrStartBias ?? 12 };
          shader.uniforms.uSSRBandScale = {
            value: Math.max(0, Math.min(1, Refl.ssrBandScale ?? 1)),
          };
          shader.uniforms.uSSRDepthScale = {
            value: Math.max(0.05, Math.min(2, Refl.ssrDepthScale ?? 1)),
          };
          shader.uniforms.uSSRBracketRefine = {
            value: Refl.ssrBracketRefine ? 1 : 0,
          };
          shader.uniforms.uSSRFresnelMin = {
            value: Math.max(0, Math.min(1, Refl.ssrFresnelMin ?? 0.2)),
          };
          shader.uniforms.uSSRTiltY = { value: Refl.ssrTiltY ?? 0 };
          shader.uniforms.uSSRDiagRaw = { value: Refl.ssrDiagRaw ? 1 : 0 };
          shader.uniforms.uCameraNear = { value: camera?.near ?? 0.1 };
          shader.uniforms.uCameraFar = { value: camera?.far ?? 20000 };
          shader.uniforms.uScreenReflPow = {
            value: Refl.screenPower ?? 2,
          };
          shader.uniforms.uScreenReflRes = {
            value: new THREE.Vector2(
              renderer?.domElement?.width || 1,
              renderer?.domElement?.height || 1
            ),
          };
          shader.uniforms.uScreenBandWiden = {
            value: Math.max(1, Refl.screenBandWiden ?? 1),
          };
          shader.uniforms.uSceneReflIntensity = {
            value:
              Refl.enabled !== false &&
              Refl.showReflection !== false &&
              useCubeInit
                ? Refl.intensity ?? 0
                : 0,
          };
          shader.uniforms.uSceneReflFresnelPow = {
            value: Refl.fresnelPow ?? 1.15,
          };
          shader.uniforms.uSceneReflFresnelBias = {
            value: Refl.fresnelBias ?? 0.05,
          };
          shader.uniforms.uSceneReflFresnelScale = {
            value: Refl.fresnelScale ?? 1.2,
          };
          shader.uniforms.uSceneReflBandStart = {
            value: Refl.bandStart ?? 0.08,
          };
          shader.uniforms.uSceneReflBandEnd = {
            value: Refl.bandEnd ?? 0.52,
          };
          shader.uniforms.uSceneReflDual = {
            value: useCubeInit && Refl.mode === "dual" ? 1 : 0,
          };
          shader.uniforms.uSceneReflSeamX = {
            value: seam.seamX ?? 0,
          };
          shader.uniforms.uSceneReflBlendHalf = { value: 80 };
          shader.uniforms.uShowRefraction = {
            value: Refl.showRefraction === false ? 0 : 1,
          };
          shader.uniforms.uPupilL = { value: new THREE.Vector3() };
          shader.uniforms.uPupilR = { value: new THREE.Vector3() };
          shader.uniforms.uPupilRadL = { value: 80 };
          shader.uniforms.uPupilRadLIn = { value: 30 };
          shader.uniforms.uPupilRadR = { value: 80 };
          shader.uniforms.uPupilRadRIn = { value: 30 };
          mat.userData.grainUniforms = shader.uniforms;
          mat.userData.sceneReflectUniforms = shader.uniforms;

          // 연속 값 노이즈(원·셀·점 패턴 없음).
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <common>",
            `#include <common>
uniform float uReflectMicroScale;
uniform float uReflectMicroAmt;
uniform samplerCube uSceneCube;
uniform samplerCube uSceneCubeL;
uniform samplerCube uSceneCubeR;
uniform samplerCube uProxyHandCube;
uniform float uProxyHandMix;
uniform sampler2D uScreenReflMap;
uniform sampler2D uScreenReflDepth;
uniform sampler2D uScreenReflMapL;
uniform sampler2D uScreenReflMapR;
uniform sampler2D uScreenReflDepthL;
uniform sampler2D uScreenReflDepthR;
uniform mat4 uMirrorViewProjL;
uniform mat4 uMirrorViewProjR;
uniform float uMirrorSample;
uniform float uScreenReflOn;
uniform float uScreenReflMix;
uniform float uScreenReflMixR;
uniform float uScreenReflFinal;
uniform float uScreenReflSat;
uniform float uScreenReflGain;
uniform float uScreenReflGainR;
uniform float uScreenReflDist;
uniform float uScreenReflDistL;
uniform float uScreenReflDistR;
uniform float uScreenInward;
uniform float uScreenSampleSSR;
uniform float uSSRSteps;
uniform float uSSRStep;
uniform float uSSRThickness;
uniform float uSSRStartBias;
uniform float uSSRBandScale;
uniform float uSSRDepthScale;
uniform float uSSRBracketRefine;
uniform float uSSRFresnelMin;
uniform float uSSRTiltY;
uniform float uSSRDiagRaw;
uniform float uCameraNear;
uniform float uCameraFar;
uniform float uScreenReflPow;
uniform vec2 uScreenReflRes;
uniform float uScreenBandWiden;
uniform float uSceneReflIntensity;
uniform float uSceneReflFresnelPow;
uniform float uSceneReflFresnelBias;
uniform float uSceneReflFresnelScale;
uniform float uSceneReflBandStart;
uniform float uSceneReflBandEnd;
uniform float uSceneReflDual;
uniform float uSceneReflSeamX;
uniform float uSceneReflBlendHalf;
uniform float uShowRefraction;
uniform vec3 uPupilL;
uniform vec3 uPupilR;
uniform float uPupilRadL;
uniform float uPupilRadLIn;
uniform float uPupilRadR;
uniform float uPupilRadRIn;
float _rmHash( vec3 p ) {
	p = fract( p * 0.1031 );
	p += dot( p, p.yzx + 33.33 );
	return fract( ( p.x + p.y ) * p.z );
}
float _rmNoise( vec3 p ) {
	vec3 i = floor( p );
	vec3 f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix(
		mix(
			mix( _rmHash( i ), _rmHash( i + vec3( 1.0, 0.0, 0.0 ) ), f.x ),
			mix( _rmHash( i + vec3( 0.0, 1.0, 0.0 ) ), _rmHash( i + vec3( 1.0, 1.0, 0.0 ) ), f.x ),
			f.y ),
		mix(
			mix( _rmHash( i + vec3( 0.0, 0.0, 1.0 ) ), _rmHash( i + vec3( 1.0, 0.0, 1.0 ) ), f.x ),
			mix( _rmHash( i + vec3( 0.0, 1.0, 1.0 ) ), _rmHash( i + vec3( 1.0, 1.0, 1.0 ) ), f.x ),
			f.y ),
		f.z );
}
`
          );

          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <normal_fragment_maps>",
            `#include <normal_fragment_maps>
#if defined( USE_TRANSMISSION )
	// 투과·굴절용 원본 법선 보관 (뷰 공간)
	vec3 normalTx = normal;
	if ( uReflectMicroAmt > 1e-6 ) {
		// normal은 뷰 공간 — Fresnel도 뷰 공간으로 계산
		vec3 _viewDirVS = normalize( -vViewPosition );
		float _rmFre = pow( clamp( 1.0 - abs( dot( normalTx, _viewDirVS ) ), 0.0, 1.0 ), 1.35 );
		// 가장자리 반사에서 더 크게 — 정면은 약하게
		float _w = uReflectMicroAmt * ( 0.25 + _rmFre * 3.2 );
		vec3 _gp = vWorldPosition * max( uReflectMicroScale, 1e-4 );
		float _e = 0.55;
		vec3 _grad = vec3(
			_rmNoise( _gp + vec3( _e, 0.0, 0.0 ) ) - _rmNoise( _gp - vec3( _e, 0.0, 0.0 ) ),
			_rmNoise( _gp + vec3( 0.0, _e, 0.0 ) ) - _rmNoise( _gp - vec3( 0.0, _e, 0.0 ) ),
			_rmNoise( _gp + vec3( 0.0, 0.0, _e ) ) - _rmNoise( _gp - vec3( 0.0, 0.0, _e ) )
		);
		_grad -= normal * dot( _grad, normal );
		normal = normalize( normal + _grad * _w );
	}
#endif
`
          );

          // 직접광 핫스팟 제거 + 씬 CubeCamera 곡면 반사 + 극미세 노이즈
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <lights_fragment_end>",
            `#include <lights_fragment_end>
	reflectedLight.directSpecular *= 0.0;
#if defined( USE_TRANSMISSION )
	if ( uReflectMicroAmt > 1e-6 ) {
		vec3 _vd = normalize( -vViewPosition );
		float _fre2 = pow( clamp( 1.0 - abs( dot( normalTx, _vd ) ), 0.0, 1.0 ), 1.35 );
		float _sn = _rmNoise( vWorldPosition * max( uReflectMicroScale, 1e-4 ) * 1.65 );
		reflectedLight.indirectSpecular *= 1.0 + ( _sn - 0.5 ) * uReflectMicroAmt * 2.4 * ( 0.2 + _fre2 );
	}
	// 반사만: 확산 끄고 스펙큘러만 (흰 유리 몸통 방지)
	if ( uShowRefraction < 0.5 ) {
		reflectedLight.directDiffuse *= 0.0;
		reflectedLight.indirectDiffuse *= 0.0;
	}
	// 동공 페이드 + Fresnel 띠. screen 곡면 샘플 또는 dual 큐브.
	{
		float _fL = smoothstep( uPupilRadLIn, max( uPupilRadL, uPupilRadLIn + 1e-3 ), distance( vWorldPosition.xy, uPupilL.xy ) );
		float _fR = smoothstep( uPupilRadRIn, max( uPupilRadR, uPupilRadRIn + 1e-3 ), distance( vWorldPosition.xy, uPupilR.xy ) );
		float _pupilFade = min( _fL, _fR );
		vec3 _nW = inverseTransformDirection( normalTx, viewMatrix );
		vec3 _vW = normalize( cameraPosition - vWorldPosition );
		float _edge = clamp( 1.0 - abs( dot( _nW, _vW ) ), 0.0, 1.0 );
		float _band = smoothstep( uSceneReflBandStart, max( uSceneReflBandEnd, uSceneReflBandStart + 1e-3 ), _edge );
		float _fre = uSceneReflFresnelBias + uSceneReflFresnelScale
			* pow( _edge, uSceneReflFresnelPow );
		float _mask = _fre * _band * _pupilFade;
		if ( uSceneReflIntensity > 1e-6 ) {
			// Cube/PMREM 유리광 띠 감쇠 (세기 intensity 유지) — screenBandWiden 영향 없음
			reflectedLight.indirectSpecular *= _pupilFade * mix( 0.12, 1.0, _band );
		}
		// 화면 오브젝트 반사: rim 또는 깊이 SSR. gain 좌/우 분리
		float _side = smoothstep(
			uSceneReflSeamX - max( uSceneReflBlendHalf, 1.0 ),
			uSceneReflSeamX + max( uSceneReflBlendHalf, 1.0 ),
			vWorldPosition.x );
		float _mixLR = mix( uScreenReflMix, uScreenReflMixR, _side );
		if ( uScreenReflOn > 0.5 && _mixLR > 1e-6 ) {
			float _gain = mix( uScreenReflGain, uScreenReflGainR, _side );
			vec4 _ss = vec4( 0.0 );
			float _maskScr = _fre * _band * _pupilFade;
			if ( uScreenSampleSSR > 0.5 ) {
				// 깊이 SSR: 뷰공간 반사 레이로 진행 → 깊이 교차 색
				vec3 _viewPos = -vViewPosition;
				vec3 _viewN = normalize( normalTx );
				// 직교 카메라: 시선은 평행 (0,0,+1). normalize(vViewPosition)은
				// 투시처럼 원점 쪽으로 기울어 반사 방향이 바깥 림으로 편향됨.
				vec3 _viewV = projectionMatrix[2][3] == 0.0
					? vec3( 0.0, 0.0, 1.0 )
					: normalize( vViewPosition );
				vec3 _viewR = normalize( reflect( -_viewV, _viewN ) );
				// ssrTiltY: 반사 레이를 위(+Y)로 기울여 공 아래쪽 면에 맺히게 (테스트)
				if ( abs( uSSRTiltY ) > 1e-5 ) {
					_viewR.y += uSSRTiltY;
					_viewR = normalize( _viewR );
				}
				vec3 _rayPos = _viewPos + _viewR * max( uSSRStartBias, 1.0 );
				float _hit = 0.0;
				vec2 _hitUV = vec2( 0.0 );
				float _prevZ = _rayPos.z;
				vec3 _prevPos = _rayPos;
				float _step = max( uSSRStep, 1.0 );
				float _thick = max( uSSRThickness, 1.0 );
				float _zScale = max( uSSRDepthScale, 0.05 );
				int _maxS = int( clamp( uSSRSteps, 1.0, 48.0 ) );
				for ( int _si = 1; _si <= 48; _si++ ) {
					if ( _si > _maxS ) break;
					_prevPos = _rayPos;
					_rayPos += _viewR * _step;
					vec4 _clip = projectionMatrix * vec4( _rayPos, 1.0 );
					if ( abs( _clip.w ) < 1e-5 ) break;
					vec2 _uv = _clip.xy / _clip.w * 0.5 + 0.5;
					if ( _uv.x < 0.0 || _uv.x > 1.0 || _uv.y < 0.0 || _uv.y > 1.0 ) break;
					float _d = texture2D( uScreenReflDepth, _uv ).x;
					if ( _d >= 0.999 ) { _prevZ = _rayPos.z; _prevPos = _rayPos; continue; }
					float _rawZ = mix( -uCameraNear, -uCameraFar, _d );
					// 깊이 차 배율: 유리 viewZ 기준으로 씬 Z 간격을 scale
					float _sceneZ = _viewPos.z + ( _rawZ - _viewPos.z ) * _zScale;
					float _dz = _rayPos.z - _sceneZ;
					float _pdz = _prevZ - _sceneZ;
					bool _inWin = ( _dz < 0.0 && _dz > -_thick );
					// ②: 창 진입·한 스텝 오버슈트 구간을 잡아 이분 (step/thickness 숫자 유지)
					bool _bracket = uSSRBracketRefine > 0.5 && (
						( _pdz <= -_thick && _inWin ) ||
						( _pdz <= -_thick && _dz >= 0.0 )
					);
					if ( _inWin || _bracket ) {
						vec3 _a = _prevPos;
						vec3 _b = _rayPos;
						int _bins = uSSRBracketRefine > 0.5 ? 6 : 4;
						for ( int _bi = 0; _bi < 6; _bi++ ) {
							if ( _bi >= _bins ) break;
							vec3 _m = mix( _a, _b, 0.5 );
							vec4 _c2 = projectionMatrix * vec4( _m, 1.0 );
							vec2 _uv2 = _c2.xy / max( _c2.w, 1e-5 ) * 0.5 + 0.5;
							float _d2 = texture2D( uScreenReflDepth, _uv2 ).x;
							float _raw2 = mix( -uCameraNear, -uCameraFar, _d2 );
							float _sz2 = _viewPos.z + ( _raw2 - _viewPos.z ) * _zScale;
							if ( _m.z < _sz2 ) _b = _m; else _a = _m;
							_hitUV = _uv2;
						}
						_hit = 1.0;
						break;
					}
					_prevZ = _rayPos.z;
				}
				if ( _hit > 0.5 ) {
					_ss = texture2D( uScreenReflMap, _hitUV );
				}
				if ( uSSRDiagRaw > 0.5 ) {
					// 적중 지도: 마스크 전부 끔 (band/amp/프레넬/동공)
					_maskScr = 1.0;
					if ( _hit > 0.5 ) {
						ssrHitDiagColor = _ss.rgb;
						ssrHitDiagAmt = 1.0;
					}
				} else {
					// SSR: band/amp는 ssrBandScale로 완화(0=해제).
					// 프레넬은 최소값 유지(정면 약·가장자리 강, 중앙 0 아님). 동공 페이드 유지.
					vec3 _nV2 = normalize( normalTx );
					float _amp2 = pow( clamp( 1.0 - clamp( _nV2.z, 0.0, 1.0 ), 0.0, 1.0 ), max( uScreenReflPow, 1e-3 ) );
					float _bandG = smoothstep( uSceneReflBandStart, max( uSceneReflBandEnd, uSceneReflBandStart + 1e-3 ), _edge );
					float _ampG = smoothstep( 0.02, 0.28, _amp2 );
					float _bs = clamp( uSSRBandScale, 0.0, 1.0 );
					float _edgeGate = mix( 1.0, _bandG * _ampG, _bs );
					float _freMin = clamp( uSSRFresnelMin, 0.0, 1.0 );
					_maskScr = _pupilFade * mix( _freMin, 1.0, _fre ) * _edgeGate;
				}
			} else {
				// rim: 거울 카메라면 월드→mirrorViewProj UV, 아니면 화면 UV+법선 오프셋
				vec3 _nV = normalize( normalTx );
				float _nz = clamp( _nV.z, 0.0, 1.0 );
				float _amp = pow( clamp( 1.0 - _nz, 0.0, 1.0 ), max( uScreenReflPow, 1e-3 ) );
				float _dist = mix( uScreenReflDistL, uScreenReflDistR, _side );
				float _kIn = clamp( uScreenInward, 0.0, 1.0 );
				{
					// rim: gl_FragCoord 오프셋. 거울 RT는 X반전되어 있어 UV.x 뒤집기.
					vec2 _scr = gl_FragCoord.xy / max( uScreenReflRes, vec2( 1.0 ) );
					vec2 _nOff = _nV.xy;
					if ( uMirrorSample > 0.5 ) {
						_scr.x = 1.0 - _scr.x;
						_nOff.x = -_nOff.x;
					}
					vec2 _outUV = _scr + _nOff * _dist * _amp;
					vec2 _inUV = _scr - _nOff * _dist * _amp * max( _kIn, 1e-4 );
					float _inOut = step( 0.0, _outUV.x ) * step( _outUV.x, 1.0 )
						* step( 0.0, _outUV.y ) * step( _outUV.y, 1.0 );
					float _inIn = step( 0.0, _inUV.x ) * step( _inUV.x, 1.0 )
						* step( 0.0, _inUV.y ) * step( _inUV.y, 1.0 );
					vec4 _outS;
					vec4 _inS;
					if ( uMirrorSample > 0.5 ) {
						vec4 _outL = texture2D( uScreenReflMapL, _outUV );
						vec4 _outR = texture2D( uScreenReflMapR, _outUV );
						vec4 _inL = texture2D( uScreenReflMapL, _inUV );
						vec4 _inR = texture2D( uScreenReflMapR, _inUV );
						_outS = mix( _outL, _outR, _side ) * _inOut;
						_inS = mix( _inL, _inR, _side ) * _inIn;
					} else {
						_outS = texture2D( uScreenReflMap, _outUV ) * _inOut;
						_inS = texture2D( uScreenReflMap, _inUV ) * _inIn;
					}
					float _wOut = _outS.a * ( 1.0 - 0.7 * _kIn );
					float _wIn = _inS.a * _kIn;
					float _wSum = max( _wOut + _wIn, 1e-5 );
					_ss = ( _outS * _wOut + _inS * _wIn ) / _wSum;
				}
				float _bw = max( uScreenBandWiden, 1.0 );
				float _b0 = max( 0.0, uSceneReflBandEnd - _bw * ( uSceneReflBandEnd - uSceneReflBandStart ) );
				float _bandScr = smoothstep( _b0, max( uSceneReflBandEnd, _b0 + 1e-3 ), _edge );
				float _ampLo = mix( 0.02, 0.01, _kIn ) / _bw;
				float _ampHi = mix( 0.28, 0.14, _kIn ) / _bw;
				float _softRim = smoothstep( 0.0, 0.4, _ss.a )
					* smoothstep( _ampLo, _ampHi, _amp );
				// ssrDiagRaw: rim에서도 마스크·softRim 우회 → 샘플 색만 (끊김 단계 진단)
				if ( uSSRDiagRaw > 0.5 ) {
					_maskScr = 1.0;
				} else {
					_maskScr = _fre * _bandScr * _pupilFade;
					_ss.a *= _softRim;
				}
			}
			float _lum = dot( _ss.rgb, vec3( 0.299, 0.587, 0.114 ) );
			vec3 _tone = mix( vec3( _lum ), _ss.rgb, clamp( uScreenReflSat, 0.0, 1.0 ) );
			_tone *= max( _gain, 0.0 );
			float _w = clamp( _mixLR * _ss.a * _maskScr, 0.0, 1.0 );
			if ( uScreenReflFinal > 0.5 ) {
				// 테스트: specular 합성 제거 → 최종색 보간용으로만 보관
				screenReflFinalTone = _tone;
				screenReflFinalW = _w;
			} else {
				reflectedLight.indirectSpecular = mix( reflectedLight.indirectSpecular, _tone, _w );
			}
		}
		// Cube dual — 보간과 분리, 가산 유지 (유리광 세기 그대로)
		if ( uSceneReflDual > 0.5 && uSceneReflIntensity > 1e-6 ) {
			vec3 _R = reflect( -_vW, _nW );
			float _bw = smoothstep(
				uSceneReflSeamX - max( uSceneReflBlendHalf, 1.0 ),
				uSceneReflSeamX + max( uSceneReflBlendHalf, 1.0 ),
				vWorldPosition.x );
			vec3 _cubeCol = mix(
				textureCube( uSceneCubeL, _R ).rgb,
				textureCube( uSceneCubeR, _R ).rgb,
				_bw );
			vec3 _cubeAdd = _cubeCol * ( uSceneReflIntensity * 2.4 * _mask );
			if ( uScreenReflFinal > 0.5 ) {
				// 화면 최종색 보간 뒤에 더해 Cube 광이 mix로 깎이지 않게
				cubeReflFinalAdd = _cubeAdd;
			} else {
				reflectedLight.indirectSpecular += _cubeAdd;
			}
		}
		// 대리 손 테스트 캡처 — 기존 Cube/envMap 불변. 같은 반사 방향 추가 샘플.
		// 배경 #000 → luma를 알파 마스크로 (손이 찍힌 부분만). mix≈screenMix 0.2
		// 왼공만. 화면 반사와 같이 sat·gain으로 유리 투과 후 주황이 읽히게.
		if ( uProxyHandMix > 1e-6 && vWorldPosition.x < uSceneReflSeamX ) {
			vec3 _Rph = reflect( -_vW, _nW );
			vec4 _ph = textureCube( uProxyHandCube, _Rph );
			float _phLum = dot( _ph.rgb, vec3( 0.299, 0.587, 0.114 ) );
			float _phA = max( _ph.a, smoothstep( 0.02, 0.10, max( max( _ph.r, _ph.g ), _ph.b ) ) );
			vec3 _phTone = mix( vec3( _phLum ), _ph.rgb, clamp( uScreenReflSat, 0.0, 1.0 ) );
			_phTone *= max( uScreenReflGain, 0.0 );
			// 동공 위 복사 방지, 가장자리는 완전 0으로 죽이지 않음
			float _phW = clamp(
				uProxyHandMix * _phA * mix( 0.45, 1.0, _pupilFade ),
				0.0, 1.0 );
			reflectedLight.indirectSpecular = mix(
				reflectedLight.indirectSpecular,
				_phTone,
				_phW );
		}
	}
#endif
`
          );

          if (!useNormalThickness) {
            mat.userData.thickPatchOk = false;
            mat.userData.seamPatchOk = false;
            // 투과는 normalTx(원본) — 동공·배경 윤곽 울렁임 방지
            shader.fragmentShader = shader.fragmentShader.replace(
              "#include <transmission_fragment>",
              `
#ifdef USE_TRANSMISSION
	material.transmission = transmission;
	material.transmissionAlpha = 1.0;
	material.thickness = thickness;
	material.attenuationDistance = attenuationDistance;
	material.attenuationColor = attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		material.transmission *= texture2D( transmissionMap, vTransmissionMapUv ).r;
	#endif
	#ifdef USE_THICKNESSMAP
		material.thickness *= texture2D( thicknessMap, vThicknessMapUv ).g;
	#endif
	vec3 pos = vWorldPosition;
	vec3 v = normalize( cameraPosition - pos );
	vec3 n = inverseTransformDirection( normalTx, viewMatrix );
	vec4 transmitted = getIBLVolumeRefraction(
		n, v, material.roughness, material.diffuseColor, material.specularColor, material.specularF90,
		pos, modelMatrix, viewMatrix, projectionMatrix, material.dispersion, material.ior, material.thickness,
		material.attenuationColor, material.attenuationDistance );
	material.transmissionAlpha = mix( material.transmissionAlpha, transmitted.a, material.transmission );
	// showRefraction=false → 반사만 (굴절·확산 몸통 차단 → 어두운 바탕+오브젝트 반사)
	float _txW = material.transmission * uShowRefraction;
	totalDiffuse = mix( totalDiffuse, transmitted.rgb, _txW );
	if ( uShowRefraction < 0.5 ) totalDiffuse *= 0.0;
#endif
`
            );
            return;
          }

          // 레거시: 법선 두께 + wallBand (기본 OFF)
          shader.uniforms.uThickCenter = { value: thicknessLocal };
          shader.uniforms.uThickEdge = {
            value: thicknessEdgeLocal * wallBandRefract,
          };
          shader.uniforms.uThickPow = { value: thickPow };
          shader.uniforms.uWallDark = { value: wallBandDark };
          if (useSeam) {
            shader.uniforms.uSeamX = { value: seam.seamX };
            shader.uniforms.uSeamHalf = { value: seam.seamHalf };
            shader.uniforms.uSeamThickMul = { value: seam.seamThickMul };
            shader.uniforms.uLeftC = { value: seam.leftC.clone() };
            shader.uniforms.uRightC = { value: seam.rightC.clone() };
          }
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <transmission_pars_fragment>",
            `#include <transmission_pars_fragment>
uniform float uThickCenter;
uniform float uThickEdge;
uniform float uThickPow;
uniform float uWallDark;` +
              (useSeam
                ? `
uniform float uSeamX;
uniform float uSeamHalf;
uniform float uSeamThickMul;
uniform vec3 uLeftC;
uniform vec3 uRightC;`
                : "")
          );
          if (useSeam) {
            shader.fragmentShader = shader.fragmentShader.replace(
              "#include <normal_fragment_maps>",
              `#include <normal_fragment_maps>
#if defined( USE_TRANSMISSION )
	{
		float _sd = abs( vWorldPosition.x - uSeamX );
		float _sm = 1.0 - smoothstep( 0.0, max( uSeamHalf, 1e-4 ), _sd );
		_sm = pow( clamp( _sm, 0.0, 1.0 ), 0.65 );
		if ( _sm > 0.001 ) {
			vec3 nL = normalize( vWorldPosition - uLeftC );
			vec3 nR = normalize( vWorldPosition - uRightC );
			if ( dot( nL, normal ) < 0.0 ) nL = -nL;
			if ( dot( nR, normal ) < 0.0 ) nR = -nR;
			float _t = smoothstep( uSeamX - uSeamHalf, uSeamX + uSeamHalf, vWorldPosition.x );
			vec3 nS = normalize( mix( nL, nR, _t ) );
			vec3 nView = normalize( cameraPosition - vWorldPosition );
			nS = normalize( mix( nS, nView, _sm * 0.55 ) );
			normal = normalize( mix( normal, nS, _sm ) );
		}
	}
#endif
`
            );
            shader.fragmentShader = shader.fragmentShader.replace(
              "#include <roughnessmap_fragment>",
              `#include <roughnessmap_fragment>
#if defined( USE_TRANSMISSION )
	{
		float _sd = abs( vWorldPosition.x - uSeamX );
		float _sm = 1.0 - smoothstep( 0.0, max( uSeamHalf, 1e-4 ), _sd );
		roughnessFactor = mix( roughnessFactor, max( roughnessFactor, 0.22 ), _sm );
	}
#endif
`
            );
          }
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <transmission_fragment>",
            `
#ifdef USE_TRANSMISSION
	material.transmission = transmission;
	material.transmissionAlpha = 1.0;
	material.thickness = thickness;
	material.attenuationDistance = attenuationDistance;
	material.attenuationColor = attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		material.transmission *= texture2D( transmissionMap, vTransmissionMapUv ).r;
	#endif
	#ifdef USE_THICKNESSMAP
		material.thickness *= texture2D( thicknessMap, vThicknessMapUv ).g;
	#endif
	vec3 pos = vWorldPosition;
	vec3 v = normalize( cameraPosition - pos );
	vec3 n = inverseTransformDirection( normalTx, viewMatrix );
	float _gv = 1.0 - abs( dot( n, v ) );
	float _gCurve = pow( clamp( _gv, 0.0, 1.0 ), uThickPow );
	material.thickness = mix( uThickCenter, uThickEdge, _gCurve );
` +
              (useSeam
                ? `	{
		float _sd = abs( pos.x - uSeamX );
		float _sm = 1.0 - smoothstep( 0.0, max( uSeamHalf, 1e-4 ), _sd );
		material.thickness *= mix( 1.0, uSeamThickMul, _sm );
	}
`
                : "") +
              `	vec4 transmitted = getIBLVolumeRefraction(
		n, v, material.roughness, material.diffuseColor, material.specularColor, material.specularF90,
		pos, modelMatrix, viewMatrix, projectionMatrix, material.dispersion, material.ior, material.thickness,
		material.attenuationColor, material.attenuationDistance );
	transmitted.rgb *= 1.0 - _gCurve * uWallDark;
	material.transmissionAlpha = mix( material.transmissionAlpha, transmitted.a, material.transmission );
	float _txW = material.transmission * uShowRefraction;
	totalDiffuse = mix( totalDiffuse, transmitted.rgb, _txW );
#endif
`
          );
          mat.userData.thickPatchOk = shader.fragmentShader.includes(
            "mix( uThickCenter, uThickEdge"
          );
          mat.userData.seamPatchOk = useSeam && shader.fragmentShader.includes("uSeamX");
        };
        mat.customProgramCacheKey = () =>
          useNormalThickness
            ? `glassFused_thick_${thicknessPx}_${thicknessEdgePx}_${thickPow}_${wallBandRefract}_${wallBandDark}_${seam.seamBlendPx}_g${grainKey}_${reflKey}`
            : `glassClear_uniform_${thicknessPx}_noDirectSpec_g${grainKey}_${reflKey}`;
      } else {
        mat.transmission = 0;
        mat.thickness = 0;
        mat.transparent = true;
        mat.opacity = centerAlpha;
      }

      mat.envMap = glassEnv;
      mat.envMapIntensity = M.envMapIntensity;
      mat.needsUpdate = true;
      return mat;
    });
    obj.material = next.length === 1 ? next[0] : next;
    if (debugSolid) {
      obj.layers.enable(0);
      obj.layers.enable(2);
    } else {
      obj.layers.set(2);
    }
    obj.renderOrder = 10;
    obj.visible = true;
    obj.frustumCulled = false;
    if (debugSolid) {
      delete obj.onBeforeRender;
      delete obj.onAfterRender;
      return;
    }
    obj.onBeforeRender = function (_renderer, scene) {
      this.userData._prevSceneEnv = scene.environment;
      this.userData._prevEnvIntensity = scene.environmentIntensity;
      // 재질 intensity=0(off)이면 scene env도 막아 objectEnv(Room) 누수 방지
      const mats = Array.isArray(this.material) ? this.material : [this.material];
      const inten = mats.find((m) => m && "envMapIntensity" in m)?.envMapIntensity ?? 1;
      const useGlassEnv = inten > 1e-6 && glassEnv;
      scene.environment = useGlassEnv ? glassEnv : null;
      if ("environmentIntensity" in scene) {
        scene.environmentIntensity = useGlassEnv ? 1 : 0;
      }
    };
    obj.onAfterRender = function (_renderer, scene) {
      scene.environment = this.userData._prevSceneEnv ?? null;
      if (
        "environmentIntensity" in scene &&
        this.userData._prevEnvIntensity != null
      ) {
        scene.environmentIntensity = this.userData._prevEnvIntensity;
      }
    };
  });

  return {
    thicknessPx,
    thicknessEdgePx,
    thicknessLocal,
    thicknessEdgeLocal,
    thickPow,
    scale,
    useTransmission,
    centerAlpha,
    debugSolid,
    hasUV,
  };
}

/**
 * A. 유리 안쪽 면 — 법선 안쪽 오프셋 복사본.
 * transmission=0 (바깥 유리가 샘플할 수 있게). 정면 α≈0, 외곽 Fresnel로만 안쪽 선.
 * three.js 투과는 다른 투과 메시를 안 비추므로 안쪽은 비투과 셰이더.
 */
function addInnerGlassWall(wrap, finalScale) {
  const M = GLASS_EYES.material || {};
  const wallPx = M.wallThicknessPx ?? 0;
  if (!(wallPx > 0) || M.debugSolid) return null;

  const scale = finalScale > 1e-6 ? finalScale : 1;
  const wallLocal = wallPx / scale;
  const innerLineDark = M.innerLineDark ?? 0.62;
  const innerLinePow = M.innerLinePow ?? 4.2;

  const pending = [];
  wrap.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    if (obj.userData.isGlassInner) return;
    pending.push(obj);
  });
  if (!pending.length) return null;

  let count = 0;
  for (const src of pending) {
    const geo = src.geometry.clone();
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const pos = geo.attributes.position;
    const nrm = geo.attributes.normal;
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      n.fromBufferAttribute(nrm, i).normalize();
      v.addScaledVector(n, -wallLocal);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.FrontSide,
      toneMapped: false,
      uniforms: {
        uDark: { value: innerLineDark },
        uPow: { value: innerLinePow },
      },
      vertexShader: `
        varying vec3 vWorldN;
        varying vec3 vWorldPos;
        void main() {
          vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
          vWorldN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uDark;
        uniform float uPow;
        varying vec3 vWorldN;
        varying vec3 vWorldPos;
        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 N = normalize(vWorldN);
          float ndv = abs(dot(N, V));
          float g = clamp(1.0 - ndv, 0.0, 1.0);
          // 안쪽 실루엣 스트로크: 최외곽 직전에 띠로 보이게 (정면은 0)
          float stroke = smoothstep(0.55, 0.82, g) * (1.0 - smoothstep(0.90, 0.995, g));
          stroke = pow(stroke, max(uPow * 0.35, 0.8));
          float a = stroke * uDark;
          if (a < 0.03) discard;
          gl_FragColor = vec4(vec3(0.05), a);
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = (src.name || "glass") + "_inner";
    mesh.userData.isGlassInner = true;
    mesh.renderOrder = 9;
    mesh.frustumCulled = false;
    mesh.layers.mask = src.layers.mask;
    mesh.position.copy(src.position);
    mesh.quaternion.copy(src.quaternion);
    mesh.scale.copy(src.scale);
    src.parent.add(mesh);
    count += 1;
  }

  loadReport.notes.push(
    `glass inner wall A: ${count} meshes, wallPx=${wallPx} (local ${wallLocal.toFixed(5)}), lineDark=${innerLineDark}, linePow=${innerLinePow}`
  );
  return count;
}

/**
 * thick GLB 안쪽 면만 얇게.
 * 메시 로컬 원점 기준 r<1 → 안쪽, r≥1 → 바깥(1.04).
 * 안쪽을 r = 1.04 − wallPx/finalScale 로 스케일. 법선은 그대로.
 * 공유 geometry는 한 번만 clone·수정 (좌·우 노드 공유).
 */
function shrinkGlassInnerShell(root, finalScale) {
  // fused GLB 등: 허리 바깥도 r<1 → 수축하면 형태 붕괴
  if (GLASS_EYES.applyWallPxShrink === false) {
    loadReport.notes.push("glass wallPx shrink OFF (fused / baked wall)");
    return null;
  }
  const wallPx = GLASS_EYES.wallPx ?? 4;
  const scale = finalScale > 1e-6 ? finalScale : 1;
  const wallLocal = wallPx / scale;
  const OUTER_R = 1.04;
  const innerR = Math.max(OUTER_R - wallLocal, 1e-3);

  const rewritten = new Map(); // oldGeometry.uuid → newGeometry
  let nInner = 0;
  let nOuter = 0;

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    let geo = rewritten.get(obj.geometry.uuid);
    if (!geo) {
      geo = obj.geometry.clone();
      const pos = geo.attributes.position;
      if (pos) {
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const z = pos.getZ(i);
          const r = Math.hypot(x, y, z);
          if (r < 1.0) {
            const s = innerR / (r > 1e-8 ? r : 1);
            pos.setXYZ(i, x * s, y * s, z * s);
            nInner += 1;
          } else {
            nOuter += 1;
          }
        }
        pos.needsUpdate = true;
      }
      // 법선은 안쪽 방향 유지 — 재계산하지 않음
      rewritten.set(obj.geometry.uuid, geo);
    }
    obj.geometry = geo;
  });

  loadReport.notes.push(
    `glass wallPx=${wallPx} → innerR=${innerR.toFixed(5)} (wallLocal=${wallLocal.toFixed(5)}), verts inner/outer=${nInner}/${nOuter}`
  );
  return { wallPx, wallLocal, innerR, nInner, nOuter };
}

async function addGlassEyes() {
  try {
    const gltf = await tryLoadGlb(GLASS_EYES.glb);

    gltf.scene.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(gltf.scene);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);

    const manual = GLASS_EYES.manualAlign || null;
    let wrap;
    let finalScale;

    if (manual && Number.isFinite(manual.uniformScale)) {
      const placed = placeFromManualAlign(gltf.scene, manual, {
        opaque: false,
        name: "glassEyes",
      });
      wrap = placed.wrap;
      finalScale = placed.finalScale;
      loadReport.notes.push(
        `glass manualAlign s=${manual.uniformScale.toFixed(4)} → AABB ${placed.actual.w.toFixed(1)}×${placed.actual.h.toFixed(1)}`
      );
    } else {
      const fitted = fitGlbIntoBox(gltf.scene, GLASS_EYES, { opaque: false });
      wrap = fitted.wrap;
      finalScale = fitted.finalScale;
    }

    // GLB 파일은 그대로 두고, 로드된 안쪽 면만 wallPx로 얇게
    shrinkGlassInnerShell(gltf.scene, finalScale);

    const thick = applyGlassMaterial(gltf.scene, finalScale, wrap);
    // A: 안쪽 면(비투과 Fresnel) — thick GLB에 이미 안쪽 있으면 wallThicknessPx=0
    const innerCount = addInnerGlassWall(gltf.scene, finalScale);
    wrap.name = "glassEyes";
    glassEyesRoot = wrap;
    glassContentRoot = gltf.scene;
    glassFinalScale = finalScale;
    // transmission이 동공·뒤 오브젝트를 샘플하려면 같은 sceneBehind에 있어야 함.
    // front는 별도 패스로 유리 위에 그림 → 겹침 순서 유지.
    sceneBehind.add(wrap);
    loadReport.usedGlb.push(GLASS_EYES.glb);

    const flatZ = (GLASS_EYES.glbCorrection && GLASS_EYES.glbCorrection.flattenZ) ?? 1;
    const geomDepthPx = rawSize.z * finalScale * flatZ;
    const aabb = worldAabbToBoardBox(wrap);
    loadReport.notes.push(
      thick.debugSolid
        ? `glass DEBUG SOLID (위치·크기 확인) AABB ${aabb.w.toFixed(1)}×${aabb.h.toFixed(1)}`
        : thick.useTransmission
          ? `glass tx ON: UV=${thick.hasUV ? "yes" : "no→법선두께"}, centerPx=${thick.thicknessPx} edgePx=${thick.thicknessEdgePx} (local ${thick.thicknessLocal.toFixed(5)}~${thick.thicknessEdgeLocal.toFixed(5)}, pow=${thick.thickPow}), wallRefract=${GLASS_EYES.material.wallBandRefract ?? 1}, AABB ${aabb.w.toFixed(1)}×${aabb.h.toFixed(1)}, method=${innerCount ? "A-inner" : "outer-only"}`
          : `glass alpha: centerAlpha=${thick.centerAlpha}, thicknessPx=${thick.thicknessPx}(예비용 ÷scale=${thick.thicknessLocal.toFixed(5)}), geomDepth≈${geomDepthPx.toFixed(1)}px, env=${GLASS_EYES.material.envMapIntensity}`
    );
    loadReport.notes.push(
      `glass thicknessMap: UV=${thick.hasUV ? "있음" : "없음"} → ${thick.hasUV ? "맵 가능하나 법선 두께 사용" : "법선(기울기) 두께 변조"}`
    );
    loadReport.notes.push(
      `glass-eyes 기하 ≈ ${rawSize.x.toFixed(2)} × ${rawSize.y.toFixed(2)} × ${rawSize.z.toFixed(2)}, flattenZ=${flatZ}`
    );
  } catch (err) {
    loadReport.failed.push(GLASS_EYES.glb);
    loadReport.usedPngFallback.push(GLASS_EYES.pngFallback);
    loadReport.notes.push("유리 GLB 로드 실패 → PNG 폴백(투과 없음)");
    const plane = await createPngPlane(GLASS_EYES.pngFallback, GLASS_EYES);
    plane.name = "glassEyesPng";
    sceneBehind.add(plane);
  }
}

function setupCamera() {
  const halfW = DESIGN.w / 2;
  const halfH = DESIGN.h / 2;
  const o = titleOverflowBoard || 0;
  // 타이틀 오버플로만큼 camera.top 확장 (보드 y<0)
  camera = new THREE.OrthographicCamera(
    -halfW,
    halfW,
    halfH + o,
    -halfH,
    0.1,
    20000
  );
  camera.position.set(0, 0, 5000);
  camera.lookAt(0, 0, 0);
  camera.layers.enable(0);
  camera.layers.enable(1); // 동공
  camera.layers.enable(2); // 유리(키라이트 제외)
  camera.updateProjectionMatrix();
}

function syncCameraToOverflow() {
  if (!camera) return;
  const halfW = DESIGN.w / 2;
  const halfH = DESIGN.h / 2;
  const o = titleOverflowBoard || 0;
  camera.left = -halfW;
  camera.right = halfW;
  camera.top = halfH + o;
  camera.bottom = -halfH;
  camera.updateProjectionMatrix();
}

function setupRenderer(el) {
  canvas = el;
  renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    premultipliedAlpha: false,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  /** Linear — 세라믹 하이라이트가 회백(~230)에 머물고 255로 안 날아가게 */
  renderer.toneMapping = THREE.LinearToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.sortObjects = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
}

function addLightsToScene(target, { withKey = true } = {}) {
  /** 채움·환경 약하게 + 왼쪽 위 주광 강하게 → 컵 명암·오클루전 */
  const ambient = new THREE.AmbientLight(0xfff8f2, 0.16);
  ambient.layers.enable(0);
  ambient.layers.enable(1);
  ambient.layers.enable(2);
  target.add(ambient);
  if (withKey) {
    const key = new THREE.DirectionalLight(0xfff2e6, 1.95);
    /** 화면 왼쪽 위 → 월드 −X, +Y */
    key.position.set(-0.95, 0.85, 1.15);
    key.layers.set(0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.6;
    const sc = key.shadow.camera;
    sc.left = -900;
    sc.right = 900;
    sc.top = 700;
    sc.bottom = -700;
    sc.near = 1;
    sc.far = 5000;
    sc.updateProjectionMatrix();
    target.add(key);
    const fill = new THREE.DirectionalLight(0xdde6f5, 0.06);
    fill.position.set(0.7, -0.15, 0.9);
    fill.layers.set(0);
    target.add(fill);
  }
}

/** PMREM 그라데이션 환경맵 하나 생성 (오브젝트용 폴백) */
function createGradientEnvMap({ top, bot, rim, blur }) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const hemi = new THREE.Mesh(
    new THREE.SphereGeometry(20, 64, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Vector3(top[0], top[1], top[2]) },
        uBot: { value: new THREE.Vector3(bot[0], bot[1], bot[2]) },
        uRim: { value: rim },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uBot;
        uniform float uRim;
        varying vec3 vPos;
        void main() {
          vec3 n = normalize(vPos);
          float h = n.y * 0.5 + 0.5;
          vec3 col = mix(uBot, uTop, smoothstep(0.0, 1.0, h));
          float band = pow(1.0 - abs(n.y), 1.6);
          col += vec3(1.0) * uRim * band;
          float frontFace = pow(max(n.z, 0.0), 4.0);
          col = mix(col, (uTop + uBot) * 0.5, frontFace * 0.65);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  envScene.add(hemi);
  const tex = pmrem.fromScene(envScene, blur).texture;
  pmrem.dispose();
  return tex;
}

/**
 * 유리 전용 커스텀 env (Room 없음).
 * 기본=검정(중앙 맑음). a 외곽 띠 / b 가운데 세로 광 / c 위·아래 극점만.
 * 넓은 정면 반사·전면 그라데이션 돔 없음.
 */
function createGlassSoftboxEnvMap(G = {}) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const dome = createGlassStagedEnvDome(G);
  if (dome) envScene.add(dome);
  const tex = pmrem.fromScene(envScene, G.blur ?? 0.012).texture;
  pmrem.dispose();
  return tex;
}

/** 유리 재질에 glassEnv 다시 연결 */
function applyGlassEnvToMaterials(tex) {
  if (!glassEyesRoot) return;
  glassEyesRoot.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m || !("envMap" in m)) continue;
      m.envMap = tex;
      m.needsUpdate = true;
    }
  });
}

/**
 * 런타임 env 단계 재생성 (진단·조립용).
 * stage: "off" | "a" | "ab" | "abc"
 * off는 텍스처를 버리지 않고 intensity=0만 (PMREM 재생성 깜빡임·소실 방지).
 */
function setGlassEnvStage(stage = "abc") {
  const base = { ...(GLASS_EYES.env || {}) };
  const G = {
    ...base,
    enableSideRim: stage === "a" || stage === "ab" || stage === "abc",
    enableSeam: stage === "ab" || stage === "abc",
    enablePoleGrad: stage === "abc",
  };
  if (stage === "off") {
    G.enableSideRim = false;
    G.enableSeam = false;
    G.enablePoleGrad = false;
  }
  const inten = stage === "off" ? 0 : GLASS_EYES.material?.envMapIntensity ?? 1;
  if (stage === "off") {
    // env 맵 유지, 반사만 끔 → 중앙 투과 기준 화면
    glassEyesRoot?.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && "envMapIntensity" in m) {
          m.envMapIntensity = 0;
          m.needsUpdate = true;
        }
      }
    });
    renderOnce();
    return { stage, enableSideRim: false, enableSeam: false, enablePoleGrad: false, inten: 0 };
  }

  const old = glassEnv;
  glassEnv = createGlassSoftboxEnvMap(G);
  applyGlassEnvToMaterials(glassEnv);
  glassEyesRoot?.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m && "envMapIntensity" in m) {
        m.envMapIntensity = inten;
        m.needsUpdate = true;
      }
    }
  });
  renderOnce();
  // 한 프레임 뒤 이전 텍스처 해제 (바인딩 중 dispose 방지)
  if (old && old !== glassEnv) {
    requestAnimationFrame(() => old.dispose?.());
  }
  return {
    stage,
    enableSideRim: G.enableSideRim,
    enableSeam: G.enableSeam,
    enablePoleGrad: G.enablePoleGrad,
    inten,
  };
}

/** GLASS_EYES.material.grain 유니폼만 동기화 (재컴파일 없음) */
function syncGlassGrainUniforms() {
  const G = GLASS_EYES.material?.grain || {};
  const roots = [glassEyesRoot, glassContentRoot].filter(Boolean);
  for (const root of roots) {
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        const u = m?.userData?.grainUniforms;
        if (!u) continue;
        if (u.uReflectMicroScale)
          u.uReflectMicroScale.value = G.reflectMicroScale ?? 0.42;
        if (u.uReflectMicroAmt)
          u.uReflectMicroAmt.value = G.reflectMicroAmt ?? 0;
      }
    });
  }
}

/**
 * 유리 극미세 반사 불균일 — grain 숫자 갱신.
 * patch 예: { reflectMicroAmt: 0.055 }
 */
function setGlassGrain(patch = {}) {
  if (!GLASS_EYES.material.grain) GLASS_EYES.material.grain = {};
  Object.assign(GLASS_EYES.material.grain, patch);
  syncGlassGrainUniforms();
  renderOnce();
  return { ...GLASS_EYES.material.grain };
}

/** grain 포함 유리 재질 전체 재적용 (셰이더 키 변경 시) */
function reapplyGlassMaterials() {
  if (!glassContentRoot || !glassEyesRoot) return null;
  const thick = applyGlassMaterial(
    glassContentRoot,
    glassFinalScale,
    glassEyesRoot
  );
  applyStagedEnvForReflection();
  syncGlassSceneReflectUniforms();
  renderOnce();
  return thick;
}

function setGlassIor(ior) {
  const v = Number(ior);
  if (!Number.isFinite(v) || !glassEyesRoot) return null;
  glassEyesRoot.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m && "ior" in m) {
        m.ior = v;
        m.needsUpdate = true;
      }
    }
  });
  return v;
}

/**
 * RoomEnvironment 사각 면광(MeshBasic·고강도) 밝기 조절.
 * ±X 벽 패널 = 동공 바깥 네모 창문. +Z 정면 = 가운데 세로·정면 광 유지.
 */
function tuneRoomAreaLights(room, G = {}) {
  const sideMul = G.roomSideLightMul ?? 0;
  const frontMul = G.roomFrontLightMul ?? 1;
  const backMul = G.roomBackLightMul ?? 1;
  const ceilMul = G.roomCeilLightMul ?? 1;
  const remove = [];

  room.traverse((obj) => {
    if (!obj.isMesh || !obj.material || !obj.material.isMeshBasicMaterial) return;
    // Room createAreaLightMaterial: color.setScalar(intensity) — 벽·천장만 큼
    const intensity = obj.material.color.r;
    if (!(intensity > 5)) return;

    const p = obj.position;
    const s = obj.scale;
    let mul = 1;
    if (Math.abs(p.x) > 10 && s.x < 1) {
      // light1·2 (−X), light3 (+X) — 네모 창문
      mul = sideMul;
    } else if (p.z > 10) {
      // light4 (+Z 정면 큰 패널)
      mul = frontMul;
    } else if (p.z < -10) {
      // light5 (−Z)
      mul = backMul;
    } else if (p.y > 15 && s.y < 1) {
      // light6 (+Y 천장)
      mul = ceilMul;
    } else {
      return;
    }

    if (mul <= 1e-6) {
      remove.push(obj);
    } else if (mul !== 1) {
      obj.material.color.setScalar(intensity * mul);
    }
  });

  for (const obj of remove) {
    obj.parent?.remove(obj);
    obj.geometry?.dispose?.();
    obj.material?.dispose?.();
  }
}

/** 좌우 세로 소프트박스 — 옆·뒤(+ softboxZ)에 두어 동공 정면 반사 회피 */
function createGlassSoftboxMesh(G, side) {
  const luma = G.softboxLuma ?? 11;
  const soft = G.softboxSoft ?? 0.82;
  const x = (G.softboxX ?? 18.5) * side;
  const y = G.softboxY ?? 4;
  const z = G.softboxZ ?? -6.5;
  const h = G.softboxH ?? 18;
  const w = G.softboxW ?? 0.1;
  const d = G.softboxD ?? 3.2;

  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: {
      uLuma: { value: luma },
      uSoft: { value: soft },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uLuma;
      uniform float uSoft;
      varying vec2 vUv;
      void main() {
        float u = abs(vUv.x - 0.5) * 2.0;
        float v = abs(vUv.y - 0.5) * 2.0;
        float edge = max(uSoft, 1e-3);
        float softU = 1.0 - smoothstep(1.0 - edge, 1.0, u);
        softU = pow(max(softU, 0.0), 1.55);
        float softV = 1.0 - smoothstep(0.72, 1.0, v);
        float m = softU * softV;
        gl_FragColor = vec4(vec3(uLuma * m), 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(d, h), mat);
  mesh.position.set(x + side * w * 0.5, y, z);
  mesh.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  return mesh;
}

/**
 * 두 동공 사이 가느다란 세로 광.
 * 정면(+Z) 근처에 아주 좁은 소프트 스트립 — V자·점 없음.
 */
function createGlassSeamStrip(G) {
  const luma = G.seamLuma ?? 1.15;
  if (luma <= 1e-6) return null;
  const width = G.seamWidth ?? 0.028;
  const minZ = G.seamMinZ ?? 0.35;
  const radius = (G.gradRadius ?? 24) * 0.92;

  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 128, 64),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      transparent: true,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uLuma: { value: luma },
        uWidth: { value: width },
        uMinZ: { value: minZ },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uLuma;
        uniform float uWidth;
        uniform float uMinZ;
        varying vec3 vPos;
        void main() {
          vec3 n = normalize(vPos);
          // 가로로 극히 좁은 가우시안 — 세로로만 길게
          float sx = exp(-(n.x * n.x) / max(uWidth * uWidth, 1e-6));
          float front = smoothstep(uMinZ, uMinZ + 0.25, n.z);
          // 위·아래 끝 페이드 (굵은 V·천장 점 방지)
          float yFade = 1.0 - smoothstep(0.72, 0.98, abs(n.y));
          float m = sx * front * yFade;
          gl_FragColor = vec4(vec3(uLuma * m), m);
        }
      `,
    })
  );
}

/**
 * 단계형 유리 env 돔.
 * 기본 검정 → a 외곽 띠 / b 가운데 세로 광 / c 위·아래 극점만.
 */
function createGlassStagedEnvDome(G = {}) {
  const radius = G.gradRadius ?? 24;
  const enableSide = G.enableSideRim !== false;
  const enableSeam = G.enableSeam !== false;
  const enablePole = G.enablePoleGrad !== false;
  if (!enableSide && !enableSeam && !enablePole) {
    // off: 완전 검정 구 (반사 없음)
    return new THREE.Mesh(
      new THREE.SphereGeometry(radius, 32, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide })
    );
  }

  const poleBot = G.poleBot || [0.812, 0.902, 0.961];
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 128, 64),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uSideOn: { value: enableSide ? 1 : 0 },
        uSideLuma: { value: G.sideRimLuma ?? 5.5 },
        uSideMinX: { value: G.sideRimMinAbsX ?? 0.9 },
        uSideWidth: { value: G.sideRimWidth ?? 0.07 },
        uSideZBias: { value: G.sideRimZBias ?? -0.4 },
        uSeamOn: { value: enableSeam ? 1 : 0 },
        uSeamLuma: { value: G.seamLuma ?? 0.65 },
        uSeamWidth: { value: G.seamWidth ?? 0.011 },
        uSeamMinZ: { value: G.seamMinZ ?? 0.5 },
        uSeamMaxY: { value: G.seamMaxAbsY ?? 0.42 },
        uPoleOn: { value: enablePole ? 1 : 0 },
        uPoleTop: { value: G.poleTopLuma ?? 0.85 },
        uPoleBot: {
          value: new THREE.Vector3(poleBot[0], poleBot[1], poleBot[2]),
        },
        uPoleBotLuma: { value: G.poleBotLuma ?? 0.65 },
        uPoleWidth: { value: G.poleWidth ?? 0.14 },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uSideOn, uSideLuma, uSideMinX, uSideWidth, uSideZBias;
        uniform float uSeamOn, uSeamLuma, uSeamWidth, uSeamMinZ, uSeamMaxY;
        uniform float uPoleOn, uPoleTop, uPoleBotLuma, uPoleWidth;
        uniform vec3 uPoleBot;
        varying vec3 vPos;
        void main() {
          vec3 n = normalize(vPos);
          vec3 col = vec3(0.0);

          // a. 좌우 외곽 좁은 흰 띠 (정면·동공 안쪽 제외)
          // 뒤쪽 반구(±X, n.z 낮음)만 → 정면에서 동공 안쪽 세로 띠로 안 맺힘.
          if (uSideOn > 0.5) {
            float side = smoothstep(uSideMinX, min(uSideMinX + 0.04, 0.999), abs(n.x));
            float zGate = 1.0 - smoothstep(uSideZBias, uSideZBias + 0.45, n.z);
            float yFade = 1.0 - smoothstep(0.5, 0.85, abs(n.y));
            float core = exp(-pow((abs(n.x) - (uSideMinX + uSideWidth * 0.5)) / max(uSideWidth, 1e-4), 2.0));
            col += vec3(uSideLuma) * core * side * zGate * yFade;
          }

          // b. 두 동공 사이 가는 세로 광 (x≈0, |y| 제한 → 동공 위 띠와 분리)
          if (uSeamOn > 0.5) {
            float sx = exp(-(n.x * n.x) / max(uSeamWidth * uSeamWidth, 1e-6));
            float front = smoothstep(uSeamMinZ, uSeamMinZ + 0.2, n.z);
            float yOk = 1.0 - smoothstep(uSeamMaxY, uSeamMaxY + 0.12, abs(n.y));
            col += vec3(uSeamLuma) * sx * front * yOk;
          }

          // c. 위·아래 외곽만 — 중앙·동공 위로 번지지 않음
          if (uPoleOn > 0.5) {
            float pole = smoothstep(1.0 - uPoleWidth, 1.0, abs(n.y));
            vec3 poleCol = n.y > 0.0
              ? vec3(uPoleTop)
              : uPoleBot * uPoleBotLuma;
            // 정면(+Z)일수록 강하게 죽여 동공 덮개·회색 막 방지
            float frontKill = 1.0 - smoothstep(0.15, 0.55, n.z);
            col += poleCol * pole * frontKill;
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
}

/** Room 경로용 폴백(구 이름 유지) */
function createGlassGradDome(G) {
  return createGlassStagedEnvDome(G);
}

/**
 * 유리 전용 RoomEnvironment.
 * Room 기본 유지 + ±X 사각 면광 제거 + 좌우 소프트박스 + 세로 그라데이션.
 * 어두운 바닥면 유지. 유리 재질 색은 건드리지 않음(반사만).
 */
function createGlassRoomEnvMap(pmrem, G = {}) {
  const room = new RoomEnvironment();
  tuneRoomAreaLights(room, G);

  const floorLuma = G.floorLuma ?? 0.78;
  const floorY = G.floorY ?? -0.9;
  const floorSize = G.floorSize ?? 40;
  // 아래쪽 반사 = 연하늘(#CFE6F5 근처). 유리 알베도는 그대로 무색.
  const floorBot = G.gradBot || [0.812, 0.902, 0.961];
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(floorSize, floorSize),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(floorBot[0], floorBot[1], floorBot[2]).multiplyScalar(
        floorLuma
      ),
      side: THREE.DoubleSide,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = floorY;
  room.add(floor);

  // 좌·우 세로 소프트박스 (부드러운 흰 띠)
  if ((G.softboxLuma ?? 14) > 1e-6) {
    room.add(createGlassSoftboxMesh(G, -1));
    room.add(createGlassSoftboxMesh(G, 1));
  }

  const dome = createGlassGradDome(G);
  if (dome) room.add(dome);

  const tex = pmrem.fromScene(room, G.blur ?? 0.07).texture;
  room.dispose?.();
  return tex;
}

/**
 * 환경광 2종:
 * - objectEnv → sceneBehind + sceneFront (손·산·커피 동일)
 * - glassEnv → 유리 재질 envMap 만 (scene.environment 에 넣지 않음)
 */
function setupEnvironments() {
  const O = OBJECT_ENV || {};
  /**
   * 스튜디오 IBL(RoomEnvironment) — 메탈릭 컵이 밝은 그라데이션 env에
   * 거울처럼 흰 실루엣이 되는 걸 막고, Tripo류 뷰어에 가깝게.
   * OBJECT_ENV.useRoom === false 이면 기존 그라데이션.
   */
  const pmrem = new THREE.PMREMGenerator(renderer);
  if (O.useRoom !== false) {
    const room = new RoomEnvironment();
    objectEnv = pmrem.fromScene(room, O.blur ?? 0.04).texture;
    room.dispose?.();
  } else {
    objectEnv = createGradientEnvMap({
      top: O.top || [0.82, 0.8, 0.76],
      bot: O.bot || [0.48, 0.46, 0.44],
      rim: O.rim ?? 0.18,
      blur: O.blur ?? 0.45,
    });
  }

  // 유리 전용: 기본=커스텀(그라데이션+소프트박스). useRoom이면 예전 Room 경로.
  const G = GLASS_EYES.env || {};
  if (G.useRoom === true) {
    glassEnv = createGlassRoomEnvMap(pmrem, G);
  } else {
    glassEnv = createGlassSoftboxEnvMap(G);
  }
  pmrem.dispose();

  sceneBehind.environment = objectEnv;
  sceneFront.environment = objectEnv;
  // 유리 env는 재질 envMap + draw 순간 scene.environment 스왑만
  if (sceneGlass) sceneGlass.environment = null;
  if ("environmentIntensity" in sceneBehind) {
    sceneBehind.environmentIntensity = O.intensity ?? 0.55;
    sceneFront.environmentIntensity = O.intensity ?? 0.55;
  }

  loadReport.notes.push(
    G.useRoom === true
      ? `env 분리: objectEnv→behind+front, glassEnv(Room)→유리만`
      : `env 분리: objectEnv→behind+front, glassEnv(staged a=${G.enableSideRim !== false} b=${G.enableSeam !== false} c=${G.enablePoleGrad !== false})→유리만`
  );
}

function resizeToScene(sceneEl) {
  if (!renderer || !camera || !sceneEl) return;
  sceneElRef = sceneEl;
  const w = sceneEl.clientWidth;
  const h = sceneEl.clientHeight;
  // CSS transform scale(--scene-scale)로 확대되므로
  // 버퍼 = 작업판 × (dpr × scene-scale). transmission RT도 drawingBuffer 따라감.
  const pr = computeSharpPixelRatio();
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  syncCameraToOverflow();
  refreshTitleTextureIfNeeded();
  // 배경 판 크기·UV (오버플로 반영)
  if (glassBgMesh && GLASS_BG.fullBoard) {
    glassBgBoardRect = computeGlassBgBoardRect();
    glassBgMesh.geometry.dispose();
    glassBgMesh.geometry = new THREE.PlaneGeometry(
      glassBgBoardRect.w,
      glassBgBoardRect.h
    );
    const pos = boxCenterWorld(glassBgBoardRect, GLASS_BG.z);
    glassBgMesh.position.set(pos.x, pos.y, pos.z);
  }
  updateGlassBackgroundUVs();
  waterFx?.resize?.();
  // 리사이즈 후 주변 반사 큐브 갱신 (매 프레임 X)
  if (glassEyesRoot && GLASS_EYES.reflection?.enabled !== false) {
    updateGlassSceneReflection({ captureAll: true });
  } else {
    renderOnce();
  }
  if (pupilLook?.restLocalL) refreshPupilLookLimits();
}

/**
 * 캔버스 하나 · 패스 두 번
 * 1) sceneBehind: 배경 → WHO AM D → 뒤 오브젝트 → 동공 → 유리(transmission)
 *    — 앞 오브젝트는 이 씬에 없음 → transmission 캡처에서 제외
 * 2) depth만 지우고 sceneFront: 앞 오브젝트 (색상 버퍼 유지)
 */
/** 호버 재생 중 지정 시각(ms)에 canvas 스냅샷 수집 (seek 없음). */
let chuchuLiveCapture = null;

function renderScenesPasses() {
  renderer.autoClear = true;
  renderer.clear(true, true, true);
  renderer.render(sceneBehind, camera);

  renderer.autoClear = false;
  renderer.clearDepth();
  if (sceneFront) renderer.render(sceneFront, camera);
  renderer.autoClear = true;
}

function renderOnce() {
  if (!renderer || !camera || !sceneBehind) return;
  const t0 = frameTimeSamples ? performance.now() : 0;
  if (waterFx?.isActive()) {
    waterFx.renderWithWater(renderScenesPasses);
  } else {
    renderScenesPasses();
  }
  if (frameTimeSamples) {
    frameTimeSamples.push(performance.now() - t0);
  }
  // 같은 프레임에서 버퍼 읽기 (preserveDrawingBuffer 없이도 직후 toDataURL 가능)
  if (chuchuLiveCapture?.pending?.length && chuchuAnim?.startedAt) {
    const elapsed = performance.now() - chuchuAnim.startedAt;
    const next = chuchuLiveCapture.pending[0];
    if (next && elapsed >= next.ms) {
      chuchuLiveCapture.pending.shift();
      let dataUrl = null;
      try {
        dataUrl = canvas.toDataURL("image/png");
      } catch (_) {
        dataUrl = null;
      }
      chuchuLiveCapture.shots.push({
        tag: next.tag,
        ms: next.ms,
        elapsed: +elapsed.toFixed(0),
        state: chuchuAnim.state,
        actionTime: chuchuAnim.action?.time ?? null,
        weight: chuchuAnim.action?.getEffectiveWeight?.() ?? null,
        orientBlend: chuchuAnim.orientBlend,
        box: (() => {
          try {
            return window.__sceneApi?.getChuchuScreenBox?.() || null;
          } catch {
            return null;
          }
        })(),
        dataUrl,
      });
      if (!chuchuLiveCapture.pending.length) chuchuLiveCapture.done = true;
    }
  }
}

/** 화면 클라이언트 → 아트보드(DESIGN) 좌표 */
function clientToBoardCoords(clientX, clientY) {
  if (!sceneElRef) {
    return { x: DESIGN.w * 0.5, y: DESIGN.h * 0.5 };
  }
  const rect = sceneElRef.getBoundingClientRect();
  const scale = rect.width / DESIGN.w || 1;
  return {
    x: (clientX - rect.left) / scale,
    y: (clientY - rect.top) / scale,
  };
}

/** 좌·우 유리공 월드 XY 중심·반지름 */
function getGlassBallXYRadii() {
  const seam = glassEyesRoot
    ? getGlassSeamParams(glassEyesRoot, glassFinalScale)
    : null;
  const out = {
    left: { c: new THREE.Vector3(), r: 0 },
    right: { c: new THREE.Vector3(), r: 0 },
  };
  if (!glassEyesRoot || !seam) {
    const fallback = Math.max(80, (glassFinalScale || 200) * 0.95);
    out.left.r = fallback;
    out.right.r = fallback;
    return out;
  }
  out.left.c.copy(seam.leftC);
  out.right.c.copy(seam.rightC);
  glassEyesRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    const n = obj.name || "";
    const box = new THREE.Box3().setFromObject(obj);
    const size = new THREE.Vector3();
    box.getSize(size);
    const r = 0.5 * Math.max(size.x, size.y);
    if (/sphere left/i.test(n)) out.left.r = Math.max(out.left.r, r);
    if (/sphere right/i.test(n)) out.right.r = Math.max(out.right.r, r);
  });
  if (out.left.r < 1e-3) out.left.r = estimateLeftBallRadius();
  if (out.right.r < 1e-3) out.right.r = out.left.r;
  return out;
}

function getPupilRootRadius(root) {
  if (!root) return 40;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  // AABB 긴 변 대신 짧은 변의 내접에 가깝게 — 메시 여백으로 허용치가 0이 되지 않게
  return Math.min(size.x, size.y) * 0.45;
}

function ensurePupilLookState() {
  if (pupilLook) return pupilLook;
  pupilLook = {
    pointerActive: false,
    boardX: DESIGN.w * 0.5,
    boardY: DESIGN.h * 0.5,
    restLocalL: null,
    restLocalR: null,
    restScaleL: null,
    restScaleR: null,
    curOffL: new THREE.Vector2(0, 0),
    curOffR: new THREE.Vector2(0, 0),
    tgtOffL: new THREE.Vector2(0, 0),
    tgtOffR: new THREE.Vector2(0, 0),
    maxAllowL: 0,
    maxAllowR: 0,
    pointerHistory: [],
    listenersOn: false,
  };
  return pupilLook;
}

/**
 * 동공 중심이 머물 수 있는 유리 원 반지름.
 * |center−glassC| ≤ glassR − pupilR − wallInset
 * wallInset = 가장자리가 벽에 닿아 잘려 보이지 않을 최소 간격.
 */
function pupilCenterInsetRadius(glassR, pupilR) {
  const cfg = PUPILS.look || {};
  const wall = Math.max(0, Number(cfg.wallInset ?? 3));
  return Math.max(0, glassR - pupilR - wall);
}

/**
 * 단위 방향 d로 동공 중심을 옮길 때 유리 inset 원까지 남은 거리.
 * |v + t d|² ≤ R² → t = −(v·d) + sqrt((v·d)² − |v|² + R²)
 * (두 동공 겹침은 조건에 넣지 않음)
 */
function directionalTravelMax(restWorld, glassC, insetR, dirX, dirY) {
  const len = Math.hypot(dirX, dirY) || 1e-6;
  const dx = dirX / len;
  const dy = dirY / len;
  if (!(insetR > 1e-6) || !glassC) return 0;
  const vx = restWorld.x - glassC.x;
  const vy = restWorld.y - glassC.y;
  const vd = vx * dx + vy * dy;
  const v2 = vx * vx + vy * vy;
  const disc = vd * vd - v2 + insetR * insetR;
  if (disc < 0) return 0;
  return Math.max(0, -vd + Math.sqrt(disc));
}

function applyLookMaxOffset(travelMax) {
  const cfg = PUPILS.look || {};
  const mo = cfg.maxOffset ?? 1;
  if (mo > 1) return Math.min(travelMax, mo);
  return travelMax * Math.max(0, mo);
}

/** true: erode(∞) 클램프. false: 동공별 자기 공(02f560f). 코드는 보존. */
function useUnionPupilClamp() {
  return PUPILS.look?.unionClamp === true;
}

/**
 * ∞ 유리 = 두 공 합집합 SDF. 동공 중심 허용 = 침식(shrink=pupilR+wall).
 * union(erode)가 아니라 erode(union) — 목 통로가 유지됨.
 * (unionClamp=false면 호출되지 않음 — 코드 보존)
 */
function sdfGlassUnionXY(px, py, cL, gL, cR, gR) {
  const dL = Math.hypot(px - cL.x, py - cL.y) - gL;
  const dR = Math.hypot(px - cR.x, py - cR.y) - gR;
  return Math.min(dL, dR);
}

function gradSdfGlassUnionXY(px, py, cL, gL, cR, gR) {
  const dxL = px - cL.x;
  const dyL = py - cL.y;
  const lenL = Math.hypot(dxL, dyL) || 1e-8;
  const dxR = px - cR.x;
  const dyR = py - cR.y;
  const lenR = Math.hypot(dxR, dyR) || 1e-8;
  const sL = lenL - gL;
  const sR = lenR - gR;
  if (sL <= sR) return { x: dxL / lenL, y: dyL / lenL };
  return { x: dxR / lenR, y: dyR / lenR };
}

function sdfPupilAllowedXY(px, py, cL, gL, cR, gR, shrink) {
  return sdfGlassUnionXY(px, py, cL, gL, cR, gR) + shrink;
}

function pointInPupilAllowedXY(px, py, cL, gL, cR, gR, shrink) {
  return sdfPupilAllowedXY(px, py, cL, gL, cR, gR, shrink) <= 1e-3;
}

/**
 * rest→d 방향, 침식 ∞ 안에 남는 최대 t (이분 탐색).
 * 목 통과 포함.
 */
function directionalTravelMaxUnion(restWorld, cL, gL, cR, gR, shrink, dirX, dirY) {
  const len = Math.hypot(dirX, dirY) || 1e-6;
  const dx = dirX / len;
  const dy = dirY / len;
  if (
    !pointInPupilAllowedXY(
      restWorld.x,
      restWorld.y,
      cL,
      gL,
      cR,
      gR,
      shrink
    )
  ) {
    return 0;
  }
  const span =
    Math.hypot(cL.x - cR.x, cL.y - cR.y) + gL + gR + 8;
  let lo = 0;
  let hi = span;
  const sdfAt = (t) =>
    sdfPupilAllowedXY(
      restWorld.x + dx * t,
      restWorld.y + dy * t,
      cL,
      gL,
      cR,
      gR,
      shrink
    );
  if (sdfAt(hi) <= 0) return hi;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) * 0.5;
    if (sdfAt(mid) <= 0) lo = mid;
    else hi = mid;
  }
  return Math.max(0, lo);
}

/**
 * 허용 영역 경계( sdf+shrink=0 )로 투영.
 * 목 홈 밖이면 그라디언트·접선으로 윤곽을 따라 안쪽으로.
 */
function closestOnUnionBoundary(px, py, cL, gL, cR, gR, shrink) {
  let x = px;
  let y = py;
  let s = sdfPupilAllowedXY(x, y, cL, gL, cR, gR, shrink);
  if (s <= 1e-3) return { x, y };
  for (let i = 0; i < 16; i++) {
    s = sdfPupilAllowedXY(x, y, cL, gL, cR, gR, shrink);
    if (s <= 1e-3) break;
    const g = gradSdfGlassUnionXY(x, y, cL, gL, cR, gR);
    x -= g.x * s;
    y -= g.y * s;
  }
  // 경계로 미세 조정
  s = sdfPupilAllowedXY(x, y, cL, gL, cR, gR, shrink);
  if (Math.abs(s) > 1e-3) {
    const g = gradSdfGlassUnionXY(x, y, cL, gL, cR, gR);
    x -= g.x * s;
    y -= g.y * s;
  }
  return { x, y };
}

/** 동공별 ∞ 유리 + 침식량 */
function unionInsetSpecForPupil(st, side) {
  const balls = st.balls;
  const pupilR = side === "L" ? st.pupilRadiusL : st.pupilRadiusR;
  const cfg = PUPILS.look || {};
  const wall = Math.max(0, Number(cfg.wallInset ?? 3));
  return {
    cL: balls.left.c,
    gL: balls.left.r,
    cR: balls.right.c,
    gR: balls.right.r,
    shrink: pupilR + wall,
  };
}

/** 원위치·inset·8방향 허용 재계산 (로드·리사이즈 후) */
function refreshPupilLookLimits() {
  const st = ensurePupilLookState();
  if (!pupilLeftRoot || !pupilRightRoot || !pupilsGroup) return st;
  if (!st.restLocalL) {
    st.restLocalL = pupilLeftRoot.position.clone();
    st.restLocalR = pupilRightRoot.position.clone();
  }
  if (!st.restScaleL) {
    st.restScaleL = pupilLeftRoot.scale.clone();
    st.restScaleR = pupilRightRoot.scale.clone();
  }
  const balls = getGlassBallXYRadii();
  const rL = getPupilRootRadius(pupilLeftRoot);
  const rR = getPupilRootRadius(pupilRightRoot);
  pupilsGroup.updateMatrixWorld(true);
  const restWorldL = new THREE.Vector3(
    st.restLocalL.x,
    st.restLocalL.y,
    st.restLocalL.z
  );
  const restWorldR = new THREE.Vector3(
    st.restLocalR.x,
    st.restLocalR.y,
    st.restLocalR.z
  );
  pupilsGroup.localToWorld(restWorldL);
  pupilsGroup.localToWorld(restWorldR);

  const insetL = pupilCenterInsetRadius(balls.left.r, rL);
  const insetR = pupilCenterInsetRadius(balls.right.r, rR);
  const distL = Math.hypot(
    restWorldL.x - balls.left.c.x,
    restWorldL.y - balls.left.c.y
  );
  const distR = Math.hypot(
    restWorldR.x - balls.right.c.x,
    restWorldR.y - balls.right.c.y
  );

  // 구방식(원형 일괄) 참고값 — 진단용. 실제 이동은 방향별.
  const legacyIsoL = Math.max(0, insetL - distL);
  const legacyIsoR = Math.max(0, insetR - distR);

  const dirs8 = [
    ["E", 1, 0],
    ["NE", 1, 1],
    ["N", 0, 1],
    ["NW", -1, 1],
    ["W", -1, 0],
    ["SW", -1, -1],
    ["S", 0, -1],
    ["SE", 1, -1],
  ];
  /** 동공별 자기 공 inset (02f560f) */
  const packDirsBall = (restW, glassC, inset) => {
    const out = {};
    let minT = Infinity;
    let minName = null;
    let maxT = 0;
    let maxName = null;
    for (const [name, dx, dy] of dirs8) {
      const raw = directionalTravelMax(restW, glassC, inset, dx, dy);
      const t = applyLookMaxOffset(raw);
      out[name] = +t.toFixed(2);
      if (t < minT) {
        minT = t;
        minName = name;
      }
      if (t > maxT) {
        maxT = t;
        maxName = name;
      }
    }
    return {
      byDir: out,
      minDir: minName,
      minPx: +minT.toFixed(2),
      maxDir: maxName,
      maxPx: +maxT.toFixed(2),
    };
  };
  /** erode(∞) 합집합 (724a24e) — unionClamp=true일 때만 */
  const packDirsUnion = (restW, pupilR) => {
    const cfg = PUPILS.look || {};
    const wall = Math.max(0, Number(cfg.wallInset ?? 3));
    const shrink = pupilR + wall;
    const out = {};
    let minT = Infinity;
    let minName = null;
    let maxT = 0;
    let maxName = null;
    for (const [name, dx, dy] of dirs8) {
      const raw = directionalTravelMaxUnion(
        restW,
        balls.left.c,
        balls.left.r,
        balls.right.c,
        balls.right.r,
        shrink,
        dx,
        dy
      );
      const t = applyLookMaxOffset(raw);
      out[name] = +t.toFixed(2);
      if (t < minT) {
        minT = t;
        minName = name;
      }
      if (t > maxT) {
        maxT = t;
        maxName = name;
      }
    }
    return {
      byDir: out,
      minDir: minName,
      minPx: +minT.toFixed(2),
      maxDir: maxName,
      maxPx: +maxT.toFixed(2),
      shrink: +shrink.toFixed(2),
    };
  };

  st.balls = balls;
  st.pupilRadiusL = rL;
  st.pupilRadiusR = rR;
  st.insetL = insetL;
  st.insetR = insetR;
  st.restWorldL = restWorldL.clone();
  st.restWorldR = restWorldR.clone();
  st.distRestL = distL;
  st.distRestR = distR;
  st.restSep = Math.hypot(
    restWorldL.x - restWorldR.x,
    restWorldL.y - restWorldR.y
  );
  st.legacyIsoAllowL = legacyIsoL;
  st.legacyIsoAllowR = legacyIsoR;
  // 하위 호환: maxAllow ≈ 8방향 최소 (구 원형과 유사 의미)
  st.maxAllowL = legacyIsoL;
  st.maxAllowR = legacyIsoR;
  const unionOn = useUnionPupilClamp();
  st.dirAllowL = unionOn
    ? packDirsUnion(restWorldL, rL)
    : packDirsBall(restWorldL, balls.left.c, insetL);
  st.dirAllowR = unionOn
    ? packDirsUnion(restWorldR, rR)
    : packDirsBall(restWorldR, balls.right.c, insetR);
  st.limitReport = unionOn
    ? {
        mode: "erode(infinityGlassUnion)+neckSlide",
        formula:
          "sdf=min(|p−cL|−gL,|p−cR|−gR)+pupilR+wall; ray bisect through neck; outside→grad project (slide at groove)",
        wallInset: PUPILS.look?.wallInset ?? 3,
        maxOffset: PUPILS.look?.maxOffset ?? 1,
        unionClamp: true,
        antiStack: PUPILS.look?.antiStack ?? 0,
        left: {
          glassR: +balls.left.r.toFixed(2),
          pupilR: +rL.toFixed(2),
          insetR: +insetL.toFixed(2),
          restOffsetFromGlass: +distL.toFixed(2),
          legacyIsoAllow: +legacyIsoL.toFixed(2),
          directional: st.dirAllowL,
        },
        right: {
          glassR: +balls.right.r.toFixed(2),
          pupilR: +rR.toFixed(2),
          insetR: +insetR.toFixed(2),
          restOffsetFromGlass: +distR.toFixed(2),
          legacyIsoAllow: +legacyIsoR.toFixed(2),
          directional: st.dirAllowR,
        },
      }
    : {
        mode: "perBallDirectional(02f560f)",
        formula:
          "insetR = glassR − pupilR − wallInset; t(d)=−v·d+√((v·d)²−|v|²+insetR²); travel=t×maxOffset",
        wallInset: PUPILS.look?.wallInset ?? 3,
        maxOffset: PUPILS.look?.maxOffset ?? 1,
        unionClamp: false,
        antiStack: PUPILS.look?.antiStack ?? 0,
        left: {
          glassR: +balls.left.r.toFixed(2),
          pupilR: +rL.toFixed(2),
          insetR: +insetL.toFixed(2),
          restOffsetFromGlass: +distL.toFixed(2),
          restOffsetDir: [
            +(restWorldL.x - balls.left.c.x).toFixed(2),
            +(restWorldL.y - balls.left.c.y).toFixed(2),
          ],
          legacyIsoAllow: +legacyIsoL.toFixed(2),
          legacyLimitedBy:
            distL > 1e-3
              ? "rest가 유리 중심에서 어긋난 쪽(원형 최소=inset−|v|)"
              : "균등",
          directional: st.dirAllowL,
        },
        right: {
          glassR: +balls.right.r.toFixed(2),
          pupilR: +rR.toFixed(2),
          insetR: +insetR.toFixed(2),
          restOffsetFromGlass: +distR.toFixed(2),
          restOffsetDir: [
            +(restWorldR.x - balls.right.c.x).toFixed(2),
            +(restWorldR.y - balls.right.c.y).toFixed(2),
          ],
          legacyIsoAllow: +legacyIsoR.toFixed(2),
          legacyLimitedBy:
            distR > 1e-3
              ? "rest가 유리 중심에서 어긋난 쪽(원형 최소=inset−|v|)"
              : "균등",
          directional: st.dirAllowR,
        },
      };

  applyPupilLookOffsets();
  return st;
}

/**
 * 동공별 자기 공 inset 클램프 (02f560f).
 */
function computeLookTargetOffsetBall(restWorld, glassC, insetR, boardX, boardY) {
  const cfg = PUPILS.look || {};
  const cursorW = boardToWorld(boardX, boardY, restWorld.z);
  const dx = cursorW.x - restWorld.x;
  const dy = cursorW.y - restWorld.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return { x: 0, y: 0, travelMax: 0 };
  let travelMax = directionalTravelMax(restWorld, glassC, insetR, dx, dy);
  const nearBoost = cfg.nearBoost ?? 0;
  if (nearBoost > 0) {
    const boostR = Math.max(travelMax * 3, 120);
    if (len < boostR) {
      travelMax *= 1 + nearBoost * (1 - len / boostR);
      travelMax = Math.min(
        travelMax,
        directionalTravelMax(restWorld, glassC, insetR, dx, dy)
      );
    }
  }
  const travel = applyLookMaxOffset(travelMax);
  const scale = Math.min(1, travel / len);
  return {
    x: dx * scale,
    y: dy * scale,
    travelMax: travel,
  };
}

/**
 * 방향·거리 비율은 기존과 동일(동공→커서).
 * 클램프만 erode(∞ 유리) + 목 윤곽 미끄러짐. (unionClamp=true)
 */
function computeLookTargetOffsetUnion(restWorld, unionSpec, boardX, boardY) {
  const cfg = PUPILS.look || {};
  const { cL, gL, cR, gR, shrink } = unionSpec;
  const cursorW = boardToWorld(boardX, boardY, restWorld.z);
  const dx = cursorW.x - restWorld.x;
  const dy = cursorW.y - restWorld.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return { x: 0, y: 0, travelMax: 0 };
  const ux = dx / len;
  const uy = dy / len;

  let travelRay = directionalTravelMaxUnion(
    restWorld,
    cL,
    gL,
    cR,
    gR,
    shrink,
    ux,
    uy
  );
  const nearBoost = cfg.nearBoost ?? 0;
  if (nearBoost > 0) {
    const boostR = Math.max(travelRay * 3, 120);
    if (len < boostR) {
      travelRay *= 1 + nearBoost * (1 - len / boostR);
      travelRay = Math.min(
        travelRay,
        directionalTravelMaxUnion(
          restWorld,
          cL,
          gL,
          cR,
          gR,
          shrink,
          ux,
          uy
        )
      );
    }
  }
  const travel = applyLookMaxOffset(travelRay);
  const rayMag = Math.min(len, travel);

  // 목 홈에서 레이가 짧으면 → 커서 쪽 점으로 윤곽 투영(미끄러짐)
  const span = Math.hypot(cL.x - cR.x, cL.y - cR.y) + gL + gR;
  const wantMag = Math.min(len, applyLookMaxOffset(Math.max(travelRay, span)));
  const slide = closestOnUnionBoundary(
    restWorld.x + ux * wantMag,
    restWorld.y + uy * wantMag,
    cL,
    gL,
    cR,
    gR,
    shrink
  );
  const slideOx = slide.x - restWorld.x;
  const slideOy = slide.y - restWorld.y;
  const slideMag = Math.hypot(slideOx, slideOy);
  const slideDot = slideOx * ux + slideOy * uy;

  let ox = ux * rayMag;
  let oy = uy * rayMag;
  if (slideDot > 1e-4 && slideMag > rayMag + 0.5) {
    ox = slideOx;
    oy = slideOy;
  }
  const px = restWorld.x + ox;
  const py = restWorld.y + oy;
  if (!pointInPupilAllowedXY(px, py, cL, gL, cR, gR, shrink)) {
    const c = closestOnUnionBoundary(px, py, cL, gL, cR, gR, shrink);
    ox = c.x - restWorld.x;
    oy = c.y - restWorld.y;
  }
  return {
    x: ox,
    y: oy,
    travelMax: Math.max(travel, Math.hypot(ox, oy)),
  };
}

function computeLookTargetOffsetForSide(st, side, restWorld, boardX, boardY) {
  if (useUnionPupilClamp()) {
    return computeLookTargetOffsetUnion(
      restWorld,
      unionInsetSpecForPupil(st, side),
      boardX,
      boardY
    );
  }
  const glassC = side === "L" ? st.balls?.left?.c : st.balls?.right?.c;
  const inset = side === "L" ? st.insetL : st.insetR;
  return computeLookTargetOffsetBall(restWorld, glassC, inset, boardX, boardY);
}

/** 보간 중 유리 밖으로 새지 않게 침식 ∞ 안으로 오프셋 보정 */
function clampCurOffToUnion(st, side) {
  if (!st?.balls || !st.restWorldL) return;
  const u = unionInsetSpecForPupil(st, side);
  const rest = side === "L" ? st.restWorldL : st.restWorldR;
  const off = side === "L" ? st.curOffL : st.curOffR;
  const px = rest.x + off.x;
  const py = rest.y + off.y;
  if (pointInPupilAllowedXY(px, py, u.cL, u.gL, u.cR, u.gR, u.shrink)) return;
  const c = closestOnUnionBoundary(
    px,
    py,
    u.cL,
    u.gL,
    u.cR,
    u.gR,
    u.shrink
  );
  off.set(c.x - rest.x, c.y - rest.y);
}

function currentPupilSepXY(st) {
  if (!st?.restWorldL) return 0;
  const lx = st.restWorldL.x + st.curOffL.x;
  const ly = st.restWorldL.y + st.curOffL.y;
  const rx = st.restWorldR.x + st.curOffR.x;
  const ry = st.restWorldR.y + st.curOffR.y;
  return Math.hypot(rx - lx, ry - ly);
}

/**
 * 포개짐 방지(최소): 중심 거리 < restSep×antiStack 일 때만.
 * 커서에 가까운 동공은 고정, 먼 쪽만 선분 방향으로 밀어 간격 유지 후 ∞ 클램프.
 */
function enforceAntiStack(st) {
  const cfg = PUPILS.look || {};
  const ratio = Number(cfg.antiStack ?? 0.45);
  if (!(ratio > 1e-6) || !st?.balls || !st.restWorldL) return;
  if (st.antiStackEnforce === false) return;

  const restSep =
    st.restSep ||
    Math.hypot(
      st.restWorldL.x - st.restWorldR.x,
      st.restWorldL.y - st.restWorldR.y
    );
  if (!(restSep > 1e-3)) return;
  const minSep = restSep * ratio;

  let lx = st.restWorldL.x + st.curOffL.x;
  let ly = st.restWorldL.y + st.curOffL.y;
  let rx = st.restWorldR.x + st.curOffR.x;
  let ry = st.restWorldR.y + st.curOffR.y;
  let dx = rx - lx;
  let dy = ry - ly;
  let dist = Math.hypot(dx, dy);
  if (dist >= minSep - 0.25) return; // 개입 금지

  const restUx = (st.restWorldR.x - st.restWorldL.x) / restSep;
  const restUy = (st.restWorldR.y - st.restWorldL.y) / restSep;
  if (dist < 1e-4) {
    dx = restUx;
    dy = restUy;
    dist = 1;
  }
  let ux = dx / dist;
  let uy = dy / dist;

  const midZ = (st.restWorldL.z + st.restWorldR.z) * 0.5;
  const cursor = boardToWorld(
    st.boardX ?? 0,
    st.boardY ?? 0,
    midZ
  );
  const dL = Math.hypot(cursor.x - lx, cursor.y - ly);
  const dR = Math.hypot(cursor.x - rx, cursor.y - ry);

  // 1~2회: 먼 쪽만 밀고 그 쪽만 클램프 (가까운 쪽 고정)
  for (let iter = 0; iter < 2; iter++) {
    lx = st.restWorldL.x + st.curOffL.x;
    ly = st.restWorldL.y + st.curOffL.y;
    rx = st.restWorldR.x + st.curOffR.x;
    ry = st.restWorldR.y + st.curOffR.y;
    dx = rx - lx;
    dy = ry - ly;
    dist = Math.hypot(dx, dy);
    if (dist >= minSep - 0.25) return;
    if (dist < 1e-4) {
      ux = restUx;
      uy = restUy;
    } else {
      ux = dx / dist;
      uy = dy / dist;
    }

    if (dL <= dR) {
      // L 고정. R 후보는 L±u·minSep 중 restR에 가까운 쪽(바깥으로 나가 다시 붙는 것 방지)
      const aRx = lx + ux * minSep;
      const aRy = ly + uy * minSep;
      const bRx = lx - ux * minSep;
      const bRy = ly - uy * minSep;
      const dA = Math.hypot(aRx - st.restWorldR.x, aRy - st.restWorldR.y);
      const dB = Math.hypot(bRx - st.restWorldR.x, bRy - st.restWorldR.y);
      const nRx = dA <= dB ? aRx : bRx;
      const nRy = dA <= dB ? aRy : bRy;
      st.curOffR.x += (nRx - st.restWorldR.x - st.curOffR.x) * 0.9;
      st.curOffR.y += (nRy - st.restWorldR.y - st.curOffR.y) * 0.9;
      clampCurOffToUnion(st, "R");
    } else {
      const aLx = rx + ux * minSep;
      const aLy = ry + uy * minSep;
      const bLx = rx - ux * minSep;
      const bLy = ry - uy * minSep;
      const dA = Math.hypot(aLx - st.restWorldL.x, aLy - st.restWorldL.y);
      const dB = Math.hypot(bLx - st.restWorldL.x, bLy - st.restWorldL.y);
      const nLx = dA <= dB ? aLx : bLx;
      const nLy = dA <= dB ? aLy : bLy;
      st.curOffL.x += (nLx - st.restWorldL.x - st.curOffL.x) * 0.9;
      st.curOffL.y += (nLy - st.restWorldL.y - st.curOffL.y) * 0.9;
      clampCurOffToUnion(st, "L");
    }
  }
}

function applyPupilLookOffsets() {
  const st = pupilLook;
  if (!st?.restLocalL || !pupilLeftRoot || !pupilRightRoot) return;
  if (st.balls) {
    if (useUnionPupilClamp()) {
      clampCurOffToUnion(st, "L");
      clampCurOffToUnion(st, "R");
    }
    enforceAntiStack(st); // antiStack=0이면 즉시 return (코드 보존)
  }
  pupilLeftRoot.position.set(
    st.restLocalL.x + st.curOffL.x,
    st.restLocalL.y + st.curOffL.y,
    st.restLocalL.z
  );
  pupilRightRoot.position.set(
    st.restLocalR.x + st.curOffR.x,
    st.restLocalR.y + st.curOffR.y,
    st.restLocalR.z
  );
  applyPupilLookSquash(pupilLeftRoot, st.restScaleL, st.curOffL, "L");
  applyPupilLookSquash(pupilRightRoot, st.restScaleR, st.curOffR, "R");
  applyPupilCeilingContainmentLook();
  applyBellyPupilSquish();
  // INSERT 꿀꺽(한쪽) / 띠용(양안) — 겹침·볼륨은 AABB 갱신으로 따라감
  const mulL = getPupilBounceMulSide("L");
  const mulR = getPupilBounceMulSide("R");
  if (Math.abs(mulL - 1) > 1e-4) pupilLeftRoot.scale.multiplyScalar(mulL);
  if (Math.abs(mulR - 1) > 1e-4) pupilRightRoot.scale.multiplyScalar(mulR);
}

/** 시선 포즈 후 — 유리 천장(오목부 포함) 밖이면 내려 붙이고 찌부 */
function applyPupilCeilingContainmentLook() {
  if (SCROLL?.landHop?.ceilingLookClamp !== true) return;
  if (scrollLandHop) return;
  if (dragWait?.active || dragWait?.stopping || dragWait?.seekOverride) return;
  if (chuchuBelly?.isLive?.()) return;
  const st = pupilLook;
  if (!st?.restLocalL || !st.restScaleL || !pupilLeftRoot || !pupilRightRoot) {
    return;
  }
  const sxL = pupilLeftRoot.scale.x / Math.max(1e-6, st.restScaleL.x);
  const syL = pupilLeftRoot.scale.y / Math.max(1e-6, st.restScaleL.y);
  const sxR = pupilRightRoot.scale.x / Math.max(1e-6, st.restScaleR.x);
  const syR = pupilRightRoot.scale.y / Math.max(1e-6, st.restScaleR.y);
  const poseL = resolvePupilCeilingContactPose(
    "L",
    sxL,
    syL,
    0,
    st.curOffL.x,
    st.curOffL.y,
    { centerPivot: false }
  );
  const poseR = resolvePupilCeilingContactPose(
    "R",
    sxR,
    syR,
    0,
    st.curOffR.x,
    st.curOffR.y,
    { centerPivot: false }
  );
  if (!poseL.ceiling && !poseR.ceiling) return;
  const applyOne = (root, restLocal, restScale, pose, curOff) => {
    if (!pose.ceiling || !root) return;
    // 렌더 위치만 깎음 — 시선 스무딩 상태(curOff)는 건드리지 않음
    // (curOff를 덮으면 다음 프레임 스무딩이 다시 위로 끌어올려 매 프레임 떨림)
    root.position.set(
      restLocal.x + pose.offX,
      restLocal.y + pose.offY + pose.lift,
      restLocal.z
    );
    root.scale.set(
      restScale.x * pose.sx,
      restScale.y * pose.sy,
      restScale.z
    );
  };
  applyOne(pupilLeftRoot, st.restLocalL, st.restScaleL, poseL, st.curOffL);
  applyOne(pupilRightRoot, st.restLocalR, st.restScaleR, poseR, st.curOffR);
}

/**
 * 유리 접촉 찌부 배율 — 배(바닥)·천장 공통.
 * amount↑ → 세로 눌림·가로 퍼짐 (CHUCHU_BELLY.pupilWiden 등).
 */
function pupilGlassContactSquishScales(amount, c = CHUCHU_BELLY || {}) {
  const a = Math.max(0, Math.min(0.6, Number(amount) || 0));
  return {
    a,
    sxMul: 1 + a * (c.pupilWiden ?? 0.55),
    syMul: 1 - a,
  };
}

/** 츄츄 배 장면 — 동공 찌부(가로로 퍼지고 세로로 눌림) + 숨쉬기·발차기에 맞춰 꿀렁 */
let bellyPupilSquishAmt = 0;
function applyBellyPupilSquish() {
  const live = !!chuchuBelly?.isLive?.();
  const c = CHUCHU_BELLY || {};
  const target = live ? (c.pupilSquish ?? 0.32) : 0;
  bellyPupilSquishAmt += (target - bellyPupilSquishAmt) * 0.15;
  if (pupilLeftRoot && bellyPupilRestRotL == null) bellyPupilRestRotL = pupilLeftRoot.rotation.z;
  if (pupilRightRoot && bellyPupilRestRotR == null) bellyPupilRestRotR = pupilRightRoot.rotation.z;
  if (bellyPupilSquishAmt < 0.002) {
    if (pupilLeftRoot) pupilLeftRoot.rotation.z = bellyPupilRestRotL;
    if (pupilRightRoot) pupilRightRoot.rotation.z = bellyPupilRestRotR;
    return;
  }
  const st = chuchuBelly?.getState?.() || {};
  const t = performance.now() / 1000;
  const wob =
    Math.sin(t * 2.2) * 0.04 +
    (st.kicking ? Math.sin(t * 30) * 0.08 : 0) +
    (st.pressAmt || 0) * 0.08;
  const a = Math.max(
    0,
    Math.min(
      0.6,
      bellyPupilSquishAmt +
        wob * (bellyPupilSquishAmt / Math.max(0.01, c.pupilSquish ?? 0.42))
    )
  );
  const sc = pupilGlassContactSquishScales(a, c);
  if (!bellyPupilHalfH && pupilLeftRoot && pupilsGroup) {
    // 동공 반높이(그룹 로컬) — 한 번만 측정
    const bx = new THREE.Box3().setFromObject(pupilLeftRoot);
    const gs = new THREE.Vector3();
    pupilsGroup.getWorldScale(gs);
    bellyPupilHalfH = ((bx.max.y - bx.min.y) * 0.5) / Math.max(1e-6, gs.y);
  }
  const reach = c.pupilSquishReach ?? 0.35;
  for (const root of [pupilLeftRoot, pupilRightRoot]) {
    if (!root) continue;
    root.scale.x *= sc.sxMul;
    root.scale.y *= sc.syMul;
    // 눌린 만큼만 내려 밑면이 원래 한계선(유리 안쪽)에 그대로 닿게
    root.position.y -= bellyPupilHalfH * sc.a * 0.85 + bellyPupilHalfH * reach;
    const isL = root === pupilLeftRoot;
    const tilt =
      (c.pupilTiltDeg ?? 12) *
      (Math.PI / 180) *
      (bellyPupilSquishAmt / Math.max(0.01, c.pupilSquish ?? 0.42));
    root.rotation.z =
      (isL ? bellyPupilRestRotL : bellyPupilRestRotR) + (isL ? tilt : -tilt);
    root.position.x +=
      (isL ? -1 : 1) *
      bellyPupilHalfH *
      (c.pupilSpread ?? 0.35) *
      (bellyPupilSquishAmt / Math.max(0.01, c.pupilSquish ?? 0.42));
  }
}
let bellyPupilHalfH = 0;
let bellyPupilRestRotL = null;
let bellyPupilRestRotR = null;

/**
 * 튐·시선 포즈가 유리 천장(합집합 외곽, 가운데 오목부 포함)을 뚫으면
 * lift를 막고 배 장면과 같은 찌부 배율로 납작·가로 퍼짐.
 * 윤곽 샘플(measurePupilGlassOverflow)로 넘침을 깎아 V자 오목도 맞춤.
 */
function resolvePupilCeilingContactPose(
  side,
  sx,
  sy,
  lift,
  offX = 0,
  offY = 0,
  opts = {}
) {
  const cfg = dragWaitCfg();
  const belly = CHUCHU_BELLY || {};
  const land = SCROLL?.landHop || {};
  const look = PUPILS?.look || {};
  // hop(wallHit)=center pivot, look=하단 피벗 없음과 동일하게 false
  const centerPivot = opts.centerPivot === true;
  const ox = Number(offX) || 0;
  const oy = Number(offY) || 0;
  let yOff = oy + (Number(lift) || 0);
  let sxOut = sx;
  let syOut = sy;
  const ceilInset =
    Math.max(0, Number(look.wallInset ?? 3)) +
    Math.max(0, Number(land.ceilingPad ?? 6));
  let m = measurePupilGlassOverflow(
    side,
    sxOut,
    syOut,
    yOff,
    ox,
    0,
    centerPivot,
    ceilInset
  );
  let topOv = m.topOverflow != null ? m.topOverflow : m.overflow || 0;
  if (!(topOv > 0.02)) {
    return {
      sx: sxOut,
      sy: syOut,
      lift,
      offX: ox,
      offY: oy,
      wallHit: false,
      rotZ: 0,
      ceiling: false,
      topOverflow: topOv,
    };
  }

  const st = ensurePupilLookState();
  const lookR = side === "L" ? st.pupilRadiusL : st.pupilRadiusR;
  const r = Math.max(dragWaitPupilRadius(side), lookR || 0);
  const sxFloor = cfg.simpleLoopWallSquashSx ?? 1.12;
  const syCeil = cfg.simpleLoopWallSquashSy ?? 0.82;
  let hitAmt = 0;

  // 넘침만큼 y를 깎고, 찌부를 키움 — 합집합 SDF라 가운데 오목도 반영
  for (let iter = 0; iter < 10; iter++) {
    m = measurePupilGlassOverflow(
      side,
      sxOut,
      syOut,
      yOff,
      ox,
      0,
      centerPivot,
      ceilInset
    );
    topOv = m.topOverflow != null ? m.topOverflow : m.overflow || 0;
    if (!(topOv > 0.02)) break;
    yOff -= topOv;
    hitAmt = Math.max(
      hitAmt,
      Math.min(
        0.55,
        topOv / Math.max(8, r * (land.ceilingSquishRef ?? 0.45))
      )
    );
    const sc = pupilGlassContactSquishScales(hitAmt, {
      pupilWiden: land.ceilingWiden ?? belly.pupilWiden ?? 0.55,
    });
    sxOut = Math.max(sx * sc.sxMul, 1 + (sxFloor - 1) * hitAmt);
    syOut = Math.min(sy * sc.syMul, 1 - (1 - syCeil) * hitAmt);
    sxOut = Math.max(0.2, Math.min(2.2, sxOut));
    syOut = Math.max(0.2, Math.min(1.6, syOut));
  }

  // 최종 한 번 더 — 잔여 넘침 제거
  m = measurePupilGlassOverflow(
    side,
    sxOut,
    syOut,
    yOff,
    ox,
    0,
    centerPivot,
    ceilInset
  );
  topOv = m.topOverflow != null ? m.topOverflow : m.overflow || 0;
  if (topOv > 0.02) yOff -= topOv;

  return {
    sx: sxOut,
    sy: syOut,
    lift: yOff - oy,
    offX: ox,
    offY: oy,
    wallHit: true,
    rotZ: 0,
    ceiling: true,
    topOverflow: Math.max(0, topOv),
  };
}

/** 이동 방향 축으로 살짝 납작 (squash=0이면 원본 스케일) */
function applyPupilLookSquash(root, restScale, off, side) {
  if (!root || !restScale) return;
  const cfg = PUPILS.look || {};
  const squash = cfg.squash ?? 0.12;
  const len = Math.hypot(off.x, off.y);
  if (!(squash > 1e-6) || len < 1e-6) {
    root.scale.copy(restScale);
    return;
  }
  const st = pupilLook;
  const restW = side === "L" ? st.restWorldL : st.restWorldR;
  let rawMax = len;
  if (restW && st.balls) {
    if (useUnionPupilClamp()) {
      const u = unionInsetSpecForPupil(st, side);
      rawMax = directionalTravelMaxUnion(
        restW,
        u.cL,
        u.gL,
        u.cR,
        u.gR,
        u.shrink,
        off.x,
        off.y
      );
    } else {
      const glassC = side === "L" ? st.balls.left?.c : st.balls.right?.c;
      const inset = side === "L" ? st.insetL : st.insetR;
      rawMax = directionalTravelMax(restW, glassC, inset, off.x, off.y);
    }
  }
  const cap = Math.max(applyLookMaxOffset(rawMax), 1e-3);
  const amt = squash * Math.min(1, len / cap);
  const ux = off.x / len;
  const uy = off.y / len;
  // 이동 축 성분만 축소: S = I − amt (u⊗u)
  root.scale.set(
    restScale.x * (1 - amt * ux * ux),
    restScale.y * (1 - amt * uy * uy),
    restScale.z
  );
}

/** @returns {boolean} 아직 움직이는 중이면 true */
/** 스크롤 맨 위 착지 직후 — 동공만 통통 (유리·화면 고정) */
let scrollLandHop = null;

function startScrollLandHop() {
  const cfg = SCROLL?.landHop;
  if (!cfg || cfg.enabled === false) return false;
  // 드래그 대기·츄츄 배 중에는 건드리지 않음
  if (dragWait?.active || dragWait?.stopping || dragWait?.seekOverride) {
    return false;
  }
  if (chuchuBelly?.isLive?.()) return false;
  const hops = Math.max(1, Math.min(8, Math.round(cfg.hops ?? 3)));
  const scales = Array.isArray(cfg.scales) && cfg.scales.length
    ? cfg.scales.map((n) => Math.max(0, Number(n) || 0))
    : [1, 0.55, 0.28];
  const hopDur = Math.max(0.18, getDragWaitCycleDuration(DRAG_WAIT));
  const st = ensurePupilLookState();
  scrollLandHop = {
    t: 0,
    hopDur,
    hops,
    scales,
    liftMul: Math.max(0, cfg.liftMul ?? 0.9),
    total: hopDur * hops,
    baseOffL: { x: st.curOffL.x, y: st.curOffL.y },
    baseOffR: { x: st.curOffR.x, y: st.curOffR.y },
  };
  return true;
}

function stopScrollLandHop(restore = true) {
  if (!scrollLandHop) return;
  const base = scrollLandHop;
  scrollLandHop = null;
  if (restore && pupilLook) {
    pupilLook.curOffL.set(base.baseOffL.x, base.baseOffL.y);
    pupilLook.curOffR.set(base.baseOffR.x, base.baseOffR.y);
    applyPupilLookOffsets();
  }
}

function stepScrollLandHop(dt) {
  if (!scrollLandHop) return false;
  if (dragWait?.active || dragWait?.stopping || dragWait?.seekOverride) {
    stopScrollLandHop(true);
    return false;
  }
  if (chuchuBelly?.isLive?.()) {
    stopScrollLandHop(true);
    return false;
  }
  scrollLandHop.t += Math.max(0, dt);
  const { t, hopDur, hops, scales, liftMul, total, baseOffL, baseOffR } =
    scrollLandHop;
  if (t >= total) {
    stopScrollLandHop(true);
    return false;
  }
  const hopIdx = Math.min(hops - 1, Math.floor(t / hopDur));
  const localT = t - hopIdx * hopDur;
  const hs =
    scales[Math.min(hopIdx, scales.length - 1)] ??
    scales[scales.length - 1] ??
    1;
  const h = sampleDragWaitCycle(localT, 1, DRAG_WAIT);
  // 낮은 튐은 찌부도 덜 (insertBadge hopScales와 동일 감각)
  const k = 0.5 + 0.5 * hs;
  const sx = 1 + ((h.sx ?? 1) - 1) * k;
  const sy = 1 + ((h.sy ?? 1) - 1) * k;
  const lift = (h.lift || 0) * liftMul * hs;
  // 천장(합집합 외곽·가운데 오목)에 닿으면 lift 막고 찌부 — DRAG_WAIT 벽과 동일 SDF
  const poseL = resolvePupilCeilingContactPose(
    "L",
    sx,
    sy,
    lift,
    baseOffL.x,
    baseOffL.y,
    { centerPivot: true }
  );
  const poseR = resolvePupilCeilingContactPose(
    "R",
    sx,
    sy,
    lift,
    baseOffR.x,
    baseOffR.y,
    { centerPivot: true }
  );
  applyDragWaitPoseDual(poseL, poseR);
  return true;
}

function stepPupilLook(dt) {
  // 드래그 잠금·기다림 점프 / 스크롤 착지 튐이 포즈를 담당 — 시선 보간이 덮어쓰지 않음
  if (dragWait?.active || dragWait?.stopping || dragWait?.seekOverride) {
    return false;
  }
  if (scrollLandHop) {
    return false;
  }
  if (
    objectDrag?.pupilMode === "centering" ||
    objectDrag?.pupilMode === "locked" ||
    objectDrag?.pupilMode === "gazeHold"
  ) {
    return false;
  }
  const cfg = PUPILS.look || {};
  if (cfg.enabled === false || !pupilLook?.restLocalL) return false;
  const st = pupilLook;
  const follow = Math.max(0.001, Math.min(1, cfg.follow ?? 0.12));
  // 프레임 독립에 가깝게: 1 - (1-f)^(dt*60)
  const k = 1 - Math.pow(1 - follow, Math.max(dt, 1 / 240) * 60);

  let boardX = st.boardX;
  let boardY = st.boardY;
  const delay = cfg.delay ?? 0;
  if (st.pointerActive && delay > 0) {
    const needT = performance.now() - delay * 1000;
    const hist = st.pointerHistory;
    let found = null;
    for (let i = hist.length - 1; i >= 0; i--) {
      if (hist[i].t <= needT) {
        found = hist[i];
        break;
      }
    }
    if (found) {
      // 오른만 지연 — 왼은 현재
    } else if (hist.length) {
      found = hist[0];
    }
    // left uses current; right uses found below
  }

  const restWL = new THREE.Vector3();
  const restWR = new THREE.Vector3();
  // rest world from group + rest local
  pupilsGroup.updateMatrixWorld(true);
  restWL.set(st.restLocalL.x, st.restLocalL.y, st.restLocalL.z);
  restWR.set(st.restLocalR.x, st.restLocalR.y, st.restLocalR.z);
  pupilsGroup.localToWorld(restWL);
  pupilsGroup.localToWorld(restWR);

  if (!st.pointerActive) {
    st.tgtOffL.set(0, 0);
    st.tgtOffR.set(0, 0);
  } else {
    const tL = computeLookTargetOffsetForSide(st, "L", restWL, boardX, boardY);
    st.tgtOffL.set(tL.x, tL.y);
    let bx = boardX;
    let by = boardY;
    if (delay > 0 && st.pointerHistory.length) {
      const needT = performance.now() - delay * 1000;
      let found = st.pointerHistory[0];
      for (let i = st.pointerHistory.length - 1; i >= 0; i--) {
        if (st.pointerHistory[i].t <= needT) {
          found = st.pointerHistory[i];
          break;
        }
      }
      bx = found.x;
      by = found.y;
    }
    const tR = computeLookTargetOffsetForSide(st, "R", restWR, bx, by);
    st.tgtOffR.set(tR.x, tR.y);
  }

  // 츄츄 배 장면: 동공이 고양이 무게에 눌려 유리 아래쪽에 닿아 찌부
  if (chuchuBelly?.isLive?.()) {
    const bl = worldToBoard(restWL.x, restWL.y, restWL.z);
    const br = worldToBoard(restWR.x, restWR.y, restWR.z);
    const farY = DESIGN.h * 4;
    if (bl) {
      const t = computeLookTargetOffsetForSide(st, "L", restWL, bl.x, farY);
      st.tgtOffL.set(t.x, t.y);
    }
    if (br) {
      const t = computeLookTargetOffsetForSide(st, "R", restWR, br.x, farY);
      st.tgtOffR.set(t.x, t.y);
    }
  }

  st.curOffL.x += (st.tgtOffL.x - st.curOffL.x) * k;
  st.curOffL.y += (st.tgtOffL.y - st.curOffL.y) * k;
  st.curOffR.x += (st.tgtOffR.x - st.curOffR.x) * k;
  st.curOffR.y += (st.tgtOffR.y - st.curOffR.y) * k;

  // 수렴
  const eps = 0.02;
  if (Math.abs(st.curOffL.x - st.tgtOffL.x) < eps) st.curOffL.x = st.tgtOffL.x;
  if (Math.abs(st.curOffL.y - st.tgtOffL.y) < eps) st.curOffL.y = st.tgtOffL.y;
  if (Math.abs(st.curOffR.x - st.tgtOffR.x) < eps) st.curOffR.x = st.tgtOffR.x;
  if (Math.abs(st.curOffR.y - st.tgtOffR.y) < eps) st.curOffR.y = st.tgtOffR.y;

  applyPupilLookOffsets();
  updatePupilOverlapUniforms();
  // 유리 동공 페이드 위치만 갱신 (RT·Cube 재캡처 없음)
  syncGlassSceneReflectUniforms();

  // 목표에 수렴하면 루프 정지. 커서 이동 시 onPupilLookPointer가 다시 kick.
  return (
    Math.hypot(st.curOffL.x - st.tgtOffL.x, st.curOffL.y - st.tgtOffL.y) >
      eps ||
    Math.hypot(st.curOffR.x - st.tgtOffR.x, st.curOffR.y - st.tgtOffR.y) > eps
  );
}

/** 연속 메인 루프가 돌면 포인터만 갱신 — 별도 RAF 체인 금지 */
function kickRenderLoop() {
  if (animating) return;
  // float 루프 시작 전 폴백
  renderLoopOn = true;
  renderLoopLastT = performance.now();
  const tick = (now) => {
    const dt = Math.min(0.05, (now - renderLoopLastT) / 1000);
    renderLoopLastT = now;
    const moving = stepPupilLook(dt);
    renderOnce();
    if (moving) requestAnimationFrame(tick);
    else renderLoopOn = false;
  };
  requestAnimationFrame(tick);
}

function hash01(str, salt = 0) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function isFloatReducedMotion() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function findSceneObject(name) {
  return (
    sceneFront?.getObjectByName(name) ||
    sceneBehind?.getObjectByName(name) ||
    null
  );
}

/** 오브젝트 월드 AABB 중심 → 클라이언트 좌표 (벤치·디버그) */
function projectObjectClient(name) {
  if (!camera || !canvas) return null;
  let root =
    name === "glassEyes"
      ? glassEyesRoot
      : name === "pupilsGroup"
        ? pupilsGroup
        : findSceneObject(name);
  if (!root) return null;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return null;
  const c = new THREE.Vector3();
  box.getCenter(c);
  c.project(camera);
  const rect = canvas.getBoundingClientRect();
  return {
    x: rect.left + (c.x * 0.5 + 0.5) * rect.width,
    y: rect.top + (-c.y * 0.5 + 0.5) * rect.height,
  };
}

/** 오브젝트 시각 AABB → 화면 박스 (device px + css) */
function getObjectScreenBox(name) {
  if (!camera || !canvas) return null;
  let root =
    name === "glassEyes"
      ? glassEyesRoot
      : name === "pupilsGroup"
        ? pupilsGroup
        : name === "chuchu"
          ? chuchuAnim?.modelRoot || findSceneObject("chuchu")
          : findSceneObject(name);
  if (!root) return null;
  root.updateMatrixWorld(true);
  const precise = name === "chuchu";
  const wb = new THREE.Box3().setFromObject(root, precise);
  if (wb.isEmpty()) return null;
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const corners = [
    new THREE.Vector3(wb.min.x, wb.min.y, wb.min.z),
    new THREE.Vector3(wb.min.x, wb.min.y, wb.max.z),
    new THREE.Vector3(wb.min.x, wb.max.y, wb.min.z),
    new THREE.Vector3(wb.min.x, wb.max.y, wb.max.z),
    new THREE.Vector3(wb.max.x, wb.min.y, wb.min.z),
    new THREE.Vector3(wb.max.x, wb.min.y, wb.max.z),
    new THREE.Vector3(wb.max.x, wb.max.y, wb.min.z),
    new THREE.Vector3(wb.max.x, wb.max.y, wb.max.z),
  ];
  const v = new THREE.Vector3();
  for (const c of corners) {
    v.copy(c).project(camera);
    const sx = (v.x * 0.5 + 0.5) * rect.width;
    const sy = (-v.y * 0.5 + 0.5) * rect.height;
    minX = Math.min(minX, sx);
    maxX = Math.max(maxX, sx);
    minY = Math.min(minY, sy);
    maxY = Math.max(maxY, sy);
  }
  return {
    left: Math.floor(minX * dpr),
    top: Math.floor(minY * dpr),
    width: Math.max(1, Math.ceil((maxX - minX) * dpr)),
    height: Math.max(1, Math.ceil((maxY - minY) * dpr)),
    css: { minX, minY, maxX, maxY, rect },
  };
}

/** float 대상 rest 스냅샷 (유리·텍스트·동공 제외) */
function initObjectFloat() {
  preferReducedMotion = isFloatReducedMotion();
  const names = Object.keys(FLOAT.objects || {
    coffee: 1,
    cucumberNo: 1,
    laptop: 1,
    laugh: 1,
    beer: 1,
    mountain: 1,
    bunnyCover: 1,
    hand: 1,
    natori: 1,
    stoneBook: 1,
    chuchu: 1,
  }).filter((n) => n !== "insertBadge"); // 배지는 mesh 직접 등록
  const items = [];
  let zMin = Infinity;
  let zMax = -Infinity;
  for (const name of names) {
    const obj = findSceneObject(name);
    if (!obj) continue;
    const z = OBJECTS[name]?.z ?? obj.position.z;
    zMin = Math.min(zMin, z);
    zMax = Math.max(zMax, z);
    const ocfg = FLOAT.objects?.[name] || {};
    const d = FLOAT.defaults || {};
    items.push({
      name,
      obj,
      restPos: obj.position.clone(),
      restRotZ: obj.rotation.z,
      z,
      ampY: ocfg.ampY ?? d.ampY ?? 7,
      ampX: ocfg.ampX ?? d.ampX ?? 2.5,
      ampRot: ((ocfg.ampRot ?? d.ampRot ?? 1.5) * Math.PI) / 180,
      period1: ocfg.period1 ?? d.period1 ?? 5,
      period2: ocfg.period2 ?? d.period2 ?? 7.2,
      phase: ocfg.phase ?? hash01(name, 1) * Math.PI * 2,
      phase2: ocfg.phase2 ?? hash01(name, 2) * Math.PI * 2,
      phaseX: ocfg.phaseX ?? hash01(name, 3) * Math.PI * 2,
      phaseX2: ocfg.phaseX2 ?? hash01(name, 4) * Math.PI * 2,
      phaseRot: ocfg.phaseRot ?? hash01(name, 5) * Math.PI * 2,
      phaseRot2: ocfg.phaseRot2 ?? hash01(name, 6) * Math.PI * 2,
    });
  }
  if (!(zMax > zMin)) {
    zMin = 0;
    zMax = 1;
  }
  for (const it of items) {
    const t = (it.z - zMin) / (zMax - zMin);
    it.zScale = 1 + (FLOAT.zAmpBoost ?? 0.35) * t;
  }
  objectFloat = {
    items,
    t0: performance.now(),
    zMin,
    zMax,
    lastScreenRtMs: 0,
  };
  // insertBadge float 재등록 (init이 items를 갈아끼워도 유지)
  if (insertBadge?.getFloatItem) {
    const bit = insertBadge.getFloatItem();
    if (bit?.obj) objectFloat.items.push(bit);
  }
  return objectFloat;
}

function dualSin(t, period1, period2, ph1, ph2, speed) {
  const w1 = (Math.PI * 2 * speed) / Math.max(period1, 0.2);
  const w2 = (Math.PI * 2 * speed) / Math.max(period2, 0.2);
  return Math.sin(t * w1 + ph1) * 0.62 + Math.sin(t * w2 + ph2) * 0.38;
}

function stepObjectFloat(tSec) {
  if (!objectFloat?.items?.length) return;
  const enabled =
    FLOAT.enabled !== false && !preferReducedMotion && !isFloatReducedMotion();
  const ampG = FLOAT.amp ?? 1;
  const speed = FLOAT.speed ?? 1;
  const parallax = FLOAT.parallax ?? 0;

  // B안 시차 스텁 — parallax=0이면 영향 없음
  let parX = 0;
  let parY = 0;
  if (parallax > 1e-6 && pupilLook?.pointerActive) {
    const nx = (pupilLook.boardX / DESIGN.w) * 2 - 1;
    const ny = (pupilLook.boardY / DESIGN.h) * 2 - 1;
    parX = nx * parallax;
    parY = -ny * parallax;
  }

  for (const it of objectFloat.items) {
    const { obj, restPos, restRotZ } = it;
    // 드래그·복귀·INSERT 중이면 해당 오브젝트 float 정지
    if (
      objectDrag &&
      objectDrag.name === it.name &&
      (objectDrag.active || objectDrag.returning)
    ) {
      continue;
    }
    if (objectInsert && objectInsert.name === it.name) {
      continue;
    }
    if (!enabled) {
      obj.position.copy(restPos);
      obj.rotation.z = restRotZ;
      continue;
    }
    const zs = it.zScale * ampG;
    const dy =
      it.ampY *
      zs *
      dualSin(tSec, it.period1, it.period2, it.phase, it.phase2, speed);
    const dx =
      it.ampX *
      zs *
      dualSin(
        tSec,
        it.period1 * 1.17,
        it.period2 * 0.91,
        it.phaseX,
        it.phaseX2,
        speed
      );
    const dRot =
      it.ampRot *
      ampG *
      dualSin(
        tSec,
        it.period1 * 1.3,
        it.period2 * 0.85,
        it.phaseRot,
        it.phaseRot2,
        speed
      );
    // 보드 px ≈ 월드 XY. Y+ = 월드 +Y(위)
    const depthPar = parallax > 0 ? (it.z - objectFloat.zMin) / (objectFloat.zMax - objectFloat.zMin || 1) : 0;
    obj.position.set(
      restPos.x + dx + parX * depthPar,
      restPos.y + dy + parY * depthPar,
      restPos.z
    );
    obj.rotation.z = restRotZ + dRot;
  }
}

function easeOutCubic(t) {
  const u = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - u, 3);
}

function spinAngleAt(progress, overshoot) {
  const e = easeOutCubic(progress);
  const os = Math.max(0, Number(overshoot) || 0);
  if (os < 1e-6) return Math.PI * 2 * e;
  // 1+os까지 갔다가 1로 복귀 (끝은 정확히 2π)
  const peak = 1 + os;
  if (e < 0.72) {
    const te = e / 0.72;
    return Math.PI * 2 * peak * easeOutCubic(te);
  }
  const tb = (e - 0.72) / 0.28;
  return Math.PI * 2 * (peak + (1 - peak) * easeOutCubic(tb));
}

function findBoneByName(root, name) {
  let found = null;
  const want = String(name || "");
  const wantNorm = want.replace(/\./g, "").toLowerCase();
  root.traverse((o) => {
    if (found || !o.isBone) return;
    if (o.name === want) {
      found = o;
      return;
    }
    // frontToe.L ↔ frontToeL 등
    if (o.name.replace(/\./g, "").toLowerCase() === wantNorm) found = o;
  });
  return found;
}

function cacheSkeletonBindPose(root) {
  const binds = [];
  root.traverse((o) => {
    if (!o.isBone) return;
    binds.push({
      bone: o,
      position: o.position.clone(),
      quaternion: o.quaternion.clone(),
      scale: o.scale.clone(),
    });
  });
  return binds;
}

function restoreSkeletonBindPose(binds) {
  if (!binds) return;
  for (const b of binds) {
    b.bone.position.copy(b.position);
    b.bone.quaternion.copy(b.quaternion);
    b.bone.scale.copy(b.scale);
  }
}

function torsoAxisWorld(hips, head, out = new THREE.Vector3()) {
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  hips.getWorldPosition(a);
  head.getWorldPosition(b);
  return out.copy(b).sub(a).normalize();
}

function isRootQuatTrack(name) {
  return (
    name === "root.quaternion" ||
    name.endsWith("/root.quaternion") ||
    /(^|\.)root\.quaternion$/.test(name)
  );
}

/**
 * 기본 자세 vs 클립 0초 몸통 축(hips→head) 차이를 root 쿼터니언 트랙에 상수 보정.
 * 다리·꼬리·머리 트랙은 수정하지 않음.
 */
function applyChuchuTiltCorrection(clip, modelRoot, binds) {
  const hips = findBoneByName(modelRoot, "hips");
  const head = findBoneByName(modelRoot, "head");
  const rootBone = findBoneByName(modelRoot, "root");
  if (!hips || !head || !rootBone) {
    return { ok: false, reason: "missing bones", angleDeg: null };
  }

  restoreSkeletonBindPose(binds);
  modelRoot.updateMatrixWorld(true);
  const dBind = torsoAxisWorld(hips, head, new THREE.Vector3());

  const mixer = new THREE.AnimationMixer(modelRoot);
  const action = mixer.clipAction(clip);
  action.play();
  mixer.setTime(0);
  modelRoot.updateMatrixWorld(true);
  const dAnim = torsoAxisWorld(hips, head, new THREE.Vector3());

  const dot = THREE.MathUtils.clamp(dBind.dot(dAnim), -1, 1);
  const angleDeg = THREE.MathUtils.radToDeg(Math.acos(dot));
  const qDelta = new THREE.Quaternion().setFromUnitVectors(dAnim, dBind);

  const parent = rootBone.parent;
  const qParent = new THREE.Quaternion();
  if (parent) parent.getWorldQuaternion(qParent);
  else qParent.identity();
  const qParentInv = qParent.clone().invert();
  // local dq: parent⁻¹ · Δ · parent
  const dq = qParentInv.multiply(qDelta).multiply(qParent);

  let trackCount = 0;
  const q = new THREE.Quaternion();
  for (const track of clip.tracks) {
    if (!isRootQuatTrack(track.name)) continue;
    if (!(track instanceof THREE.QuaternionKeyframeTrack)) continue;
    const v = track.values;
    for (let i = 0; i < v.length; i += 4) {
      q.set(v[i], v[i + 1], v[i + 2], v[i + 3]).normalize();
      q.premultiply(dq);
      v[i] = q.x;
      v[i + 1] = q.y;
      v[i + 2] = q.z;
      v[i + 3] = q.w;
    }
    trackCount++;
  }

  mixer.stopAllAction();
  restoreSkeletonBindPose(binds);
  modelRoot.updateMatrixWorld(true);

  // 보정 후 0초 재측정
  const mixer2 = new THREE.AnimationMixer(modelRoot);
  const a2 = mixer2.clipAction(clip);
  a2.play();
  mixer2.setTime(0);
  modelRoot.updateMatrixWorld(true);
  const dAfter = torsoAxisWorld(hips, head, new THREE.Vector3());
  const afterDeg = THREE.MathUtils.radToDeg(
    Math.acos(THREE.MathUtils.clamp(dBind.dot(dAfter), -1, 1))
  );
  mixer2.stopAllAction();
  restoreSkeletonBindPose(binds);
  modelRoot.updateMatrixWorld(true);

  return {
    ok: trackCount > 0,
    trackCount,
    angleDegBefore: +angleDeg.toFixed(2),
    angleDegAfter: +afterDeg.toFixed(2),
    dBind: dBind.toArray().map((n) => +n.toFixed(4)),
    dAnim0: dAnim.toArray().map((n) => +n.toFixed(4)),
  };
}

function pickChuchuClip(animations) {
  const want = (CHUCHU_ANIM.clipName || "").toLowerCase();
  if (want) {
    const hit = animations.find((c) => c.name.toLowerCase().includes(want));
    if (hit) return hit;
  }
  return animations[0] || null;
}

/** 평면 Newell용 시계/반시계 링 순서 (교차 없는 사각). GLB 실제 이름. */
const CHUCHU_TOE_NAMES = [
  "frontToeL",
  "frontToeR",
  "rearToeR",
  "rearToeL",
];

function getChuchuToeWorldPositions(modelRoot, out = []) {
  out.length = 0;
  for (const name of CHUCHU_TOE_NAMES) {
    const b = findBoneByName(modelRoot, name);
    if (!b) continue;
    const p = new THREE.Vector3();
    b.getWorldPosition(p);
    out.push(p);
  }
  return out;
}

/** 발끝 점들로 평면 법선 (등이 위 → n.y≥0). */
function planeNormalFromPoints(pts) {
  if (pts.length < 3) return new THREE.Vector3(0, 1, 0);
  const n = new THREE.Vector3();
  // Newell: 볼록 사각 경계 외적 합
  for (let i = 0; i < pts.length; i++) {
    const cur = pts[i];
    const next = pts[(i + 1) % pts.length];
    n.x += (cur.y - next.y) * (cur.z + next.z);
    n.y += (cur.z - next.z) * (cur.x + next.x);
    n.z += (cur.x - next.x) * (cur.y + next.y);
  }
  if (n.lengthSq() < 1e-12) {
    // fallback: 삼각형 외적 평균
    const c = new THREE.Vector3();
    for (const p of pts) c.add(p);
    c.multiplyScalar(1 / pts.length);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i].clone().sub(c);
      const b = pts[(i + 1) % pts.length].clone().sub(c);
      n.add(a.cross(b));
    }
  }
  n.normalize();
  if (n.y < 0) n.negate();
  return n;
}

/**
 * 발끝 평면 → 수평 + 바인드 바닥 높이. animOrient 로컬 quat/offset.
 * tiltCorrect와 별개(비활성 유지).
 */
function computeChuchuFloorAlign(wrap, animOrient, modelRoot, binds, clip) {
  const up = new THREE.Vector3(0, 1, 0);
  animOrient.quaternion.identity();
  animOrient.position.set(0, 0, 0);
  restoreSkeletonBindPose(binds);
  wrap.updateMatrixWorld(true);
  const bindToes = getChuchuToeWorldPositions(modelRoot);
  let bindFloorY = 0;
  if (bindToes.length) {
    // 바인드 시 가장 낮은 발끝 = 원래 바닥 높이
    bindFloorY = bindToes.reduce((m, p) => Math.min(m, p.y), Infinity);
  }

  const sampleT = CHUCHU_ANIM.floorAlignSampleT ?? 0.05;
  const mixer = new THREE.AnimationMixer(modelRoot);
  const act = mixer.clipAction(clip);
  act.play();
  mixer.setTime(sampleT);
  wrap.updateMatrixWorld(true);
  const toes = getChuchuToeWorldPositions(modelRoot);
  const nBefore = planeNormalFromPoints(toes);
  const angleBefore = THREE.MathUtils.radToDeg(
    Math.acos(THREE.MathUtils.clamp(nBefore.dot(up), -1, 1))
  );

  // 월드: qYaw * qDelta 후 → animOrient 로컬 (수평 유지한 채 Yaw)
  const qDelta = new THREE.Quaternion().setFromUnitVectors(nBefore, up);
  const yaw = degToRad(CHUCHU_ANIM.viewYaw ?? 0);
  const qYaw = new THREE.Quaternion().setFromAxisAngle(up, yaw);
  const qWrap = new THREE.Quaternion();
  wrap.getWorldQuaternion(qWrap);
  const qWrapInv = qWrap.clone().invert();
  // Qw * Qa = qYaw * qDelta * Qw  ⇒  Qa = Qw^{-1} * qYaw * qDelta * Qw
  const qTarget = qWrapInv
    .clone()
    .multiply(qYaw)
    .multiply(qDelta)
    .multiply(qWrap);

  animOrient.quaternion.copy(qTarget);
  animOrient.position.set(0, 0, 0);
  wrap.updateMatrixWorld(true);
  const toesAfterRot = getChuchuToeWorldPositions(modelRoot);
  let minY = Infinity;
  for (const p of toesAfterRot) minY = Math.min(minY, p.y);
  const offsetWorldY = Number.isFinite(minY) ? bindFloorY - minY : 0;
  // wrap.scale≈150 — world Y 오프셋을 parent-local로 변환
  const wPos = new THREE.Vector3();
  animOrient.getWorldPosition(wPos);
  wPos.y += offsetWorldY;
  const localPos = wrap.worldToLocal(wPos.clone());
  animOrient.position.copy(localPos);
  wrap.updateMatrixWorld(true);
  const toesFinal = getChuchuToeWorldPositions(modelRoot);
  let minYAfter = Infinity;
  for (const p of toesFinal) minYAfter = Math.min(minYAfter, p.y);
  const nAfter = planeNormalFromPoints(toesFinal);
  const angleAfter = THREE.MathUtils.radToDeg(
    Math.acos(THREE.MathUtils.clamp(nAfter.dot(up), -1, 1))
  );

  const savedPos = animOrient.position.clone();
  mixer.stopAllAction();
  animOrient.quaternion.identity();
  animOrient.position.set(0, 0, 0);
  restoreSkeletonBindPose(binds);
  wrap.updateMatrixWorld(true);

  return {
    ok: toes.length >= 3,
    quat: qTarget.clone(),
    offsetY: savedPos.y,
    offsetLocal: savedPos.toArray().map((n) => +n.toFixed(4)),
    offsetWorldY: +offsetWorldY.toFixed(2),
    toeMinYAfter: +minYAfter.toFixed(2),
    bindFloorY: +bindFloorY.toFixed(2),
    angleDegBefore: +angleBefore.toFixed(2),
    angleDegAfter: +angleAfter.toFixed(2),
    sampleT,
    viewYaw: CHUCHU_ANIM.viewYaw ?? 0,
    toeCount: toes.length,
  };
}

function applyChuchuOrientBlend(st, t01) {
  const t = Math.max(0, Math.min(1, t01));
  const q = new THREE.Quaternion();
  q.slerpQuaternions(st.orientIdentity, st.orientTargetQuat, t);
  st.animOrient.quaternion.copy(q);
  const p = st.orientTargetPos || new THREE.Vector3(0, st.orientTargetOffsetY || 0, 0);
  st.animOrient.position.set(p.x * t, p.y * t, p.z * t);
}

/**
 * 츄츄 바인드 자세 정점 → 볼록 껍질 히트 프록시 (wrap 로컬).
 * AABB는 엔트리 localBox로만 1차 거르기.
 */
function buildChuchuHitProxy(wrap, modelRoot, binds, animOrient, inflate = 0.92) {
  const old = wrap.getObjectByName("chuchuHitProxy");
  if (old) {
    old.geometry?.dispose?.();
    wrap.remove(old);
  }

  if (binds) restoreSkeletonBindPose(binds);
  if (animOrient) {
    animOrient.quaternion.identity();
    animOrient.position.set(0, 0, 0);
  }
  wrap.updateMatrixWorld(true);
  modelRoot?.traverse((o) => {
    if (o.isSkinnedMesh && o.skeleton) o.skeleton.update();
  });

  const mode = getHoverProxyMode();
  let geometry = null;
  let proxyKind = "box";
  if (mode === "shape") {
    const built = buildShapeProxyGeometry(wrap, "chuchu", {
      forceConvex: true,
      sampleRoot: modelRoot || wrap,
    });
    geometry = built?.geometry || null;
    proxyKind = built?.kind || "convex";
  }
  if (!geometry) {
    // fallback: wrap-local AABB 박스
    const boxWorld = new THREE.Box3().setFromObject(modelRoot || wrap, true);
    if (boxWorld.isEmpty()) boxWorld.setFromObject(modelRoot || wrap, false);
    const inv = wrap.matrixWorld.clone().invert();
    const boxLocal = boxWorld.clone().applyMatrix4(inv);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    boxLocal.getSize(size);
    boxLocal.getCenter(center);
    size.multiplyScalar(inflate);
    geometry = new THREE.BoxGeometry(
      Math.max(1e-3, size.x),
      Math.max(1e-3, size.y),
      Math.max(1e-3, size.z)
    );
    geometry.translate(center.x, center.y, center.z);
    proxyKind = "box";
  }

  geometry.computeBoundingBox();
  const hitProxy = new THREE.Mesh(geometry, makeHitProxyMaterial());
  hitProxy.name = "chuchuHitProxy";
  hitProxy.userData.hitProxy = true;
  hitProxy.userData.hoverName = "chuchu";
  hitProxy.userData.hoverRole = "chuchu";
  hitProxy.userData.proxyKind = proxyKind;
  hitProxy.frustumCulled = false;
  wrap.add(hitProxy);
  return hitProxy;
}

/** hoverPick 엔트리의 츄츄 프록시·localBox를 현재 hitProxy에 맞게 갱신 */
function syncChuchuHoverPickEntry() {
  if (!hoverPick?.entries || !chuchuAnim?.hitProxy || !chuchuAnim?.wrap) return;
  const wrap = chuchuAnim.wrap;
  const hp = chuchuAnim.hitProxy;
  wrap.updateMatrixWorld(true);
  const inv = wrap.matrixWorld.clone().invert();
  const worldBox = new THREE.Box3().setFromObject(hp);
  const lb = worldBox.clone().applyMatrix4(inv);
  const idx = hoverPick.entries.findIndex((e) => e.name === "chuchu");
  const entry = { proxy: hp, localBox: lb, root: wrap, name: "chuchu", role: "chuchu" };
  if (idx >= 0) hoverPick.entries[idx] = entry;
  else hoverPick.entries.push(entry);
}

function setupChuchuHoverAnim(wrap, gltf, clonedRoot = null) {
  if (CHUCHU_ANIM.enabled === false) return null;
  // wrap → animOrient → modelRoot (skeleton 연결 유지용 SkeletonUtils 클론)
  let modelRoot = clonedRoot || wrap.children[0] || gltf.scene;
  if (modelRoot.parent === wrap) {
    wrap.remove(modelRoot);
  }
  const animOrient = new THREE.Group();
  animOrient.name = "chuchuAnimOrient";
  animOrient.add(modelRoot);
  wrap.add(animOrient);

  const raw = pickChuchuClip(gltf.animations || []);
  if (!raw) {
    loadReport.notes.push("chuchu: 애니메이션 클립 없음");
    return null;
  }

  const binds = cacheSkeletonBindPose(modelRoot);
  const clipRaw = raw.clone();
  const clipPlay = raw.clone();
  // 길이·트랙은 clip 데이터 그대로 (하드코딩 금지). Bone_000 translation 포함 여부 기록
  const hasPelvisTrans = (clipPlay.tracks || []).some(
    (t) =>
      /\.position$/.test(t.name) &&
      (/Bone_000/i.test(t.name) || /(^|\.)Bone_000\./i.test(t.name))
  );
  loadReport.notes.push(
    `chuchu clip="${clipPlay.name}" duration=${clipPlay.duration.toFixed(3)}s tracks=${clipPlay.tracks?.length ?? 0} Bone_000.translation=${hasPelvisTrans ? 1 : 0}`
  );
  // tiltCorrect 보존 경로 (기본 off)
  let tiltReport = { ok: false, skipped: true, enabled: false };
  if (CHUCHU_ANIM.tiltCorrect === true) {
    tiltReport = applyChuchuTiltCorrection(clipPlay, modelRoot, binds);
    tiltReport.enabled = true;
    loadReport.notes.push(
      `chuchu tiltCorrect(legacy) before=${tiltReport.angleDegBefore}° after=${tiltReport.angleDegAfter}°`
    );
  }

  let floorReport = { ok: false, skipped: true };
  if (CHUCHU_ANIM.floorAlign !== false) {
    floorReport = computeChuchuFloorAlign(
      wrap,
      animOrient,
      modelRoot,
      binds,
      clipRaw
    );
    loadReport.notes.push(
      `chuchu floorAlign before=${floorReport.angleDegBefore}° after=${floorReport.angleDegAfter}° offsetY=${floorReport.offsetY?.toFixed?.(2)} viewYaw=${floorReport.viewYaw}`
    );
  }

  // SkinnedMesh ↔ skeleton 검증
  let skinOk = true;
  modelRoot.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    if (!o.skeleton || !o.skeleton.bones?.length) skinOk = false;
  });

  const mixer = new THREE.AnimationMixer(modelRoot);
  const action = mixer.clipAction(clipPlay);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.enabled = true;
  action.setEffectiveWeight(0);
  action.timeScale = CHUCHU_ANIM.timeScale ?? 1;

  const meshes = [];
  wrap.traverse((o) => {
    if (o.isSkinnedMesh || (o.isMesh && o.name !== "chuchuHitProxy")) {
      meshes.push(o);
      o.geometry?.computeBoundingSphere?.();
      o.geometry?.computeBoundingBox?.();
    }
  });

  let hitProxy = null;
  if (CHUCHU_ANIM.useBindHitProxy !== false) {
    hitProxy = buildChuchuHitProxy(wrap, modelRoot, binds, animOrient);
  }

  chuchuAnim = {
    wrap,
    animOrient,
    modelRoot,
    mixer,
    action,
    clipPlay,
    clipRaw,
    clipFixed: clipPlay, // API 호환
    binds,
    meshes,
    hitProxy,
    hitTargets: hitProxy ? [hitProxy] : meshes,
    tiltReport,
    floorReport,
    orientIdentity: new THREE.Quaternion(),
    orientTargetQuat: floorReport.quat || new THREE.Quaternion(),
    orientTargetOffsetY: floorReport.offsetY || 0,
    orientTargetPos: floorReport.offsetLocal
      ? new THREE.Vector3().fromArray(floorReport.offsetLocal)
      : new THREE.Vector3(0, floorReport.offsetY || 0, 0),
    orientBlend: 0, // 0=바인드, 1=동작+바닥정렬
    orientFadeDir: 0, // +1 in, -1 out
    state: "idle",
    cooldownUntil: 0,
    fadeOutLeft: 0,
    playing: false,
    pointerOn: false,
    lastHoverLogMs: 0,
    skinOk,
    startedAt: 0,
  };

  mixer.addEventListener("finished", () => {
    if (!chuchuAnim || chuchuAnim.state !== "playing") return;
    beginChuchuFadeOut();
  });

  restoreSkeletonBindPose(binds);
  applyChuchuOrientBlend(chuchuAnim, 0);
  wrap.updateMatrixWorld(true);
  // hoverPick이 이미 빌드됐으면 프록시 엔트리 동기화
  syncChuchuHoverPickEntry();
  loadReport.notes.push(
    `chuchu hover: meshes=${meshes.length} hitProxy=${!!hitProxy} skinOk=${skinOk} skeletonClone=1 mixer.update=startLoop duration=${clipPlay.duration.toFixed(3)}`
  );
  return chuchuAnim;
}

function rebuildChuchuFloorTarget() {
  const st = chuchuAnim;
  if (!st || CHUCHU_ANIM.floorAlign === false) return null;
  const report = computeChuchuFloorAlign(
    st.wrap,
    st.animOrient,
    st.modelRoot,
    st.binds,
    st.clipRaw
  );
  st.floorReport = report;
  st.orientTargetQuat = report.quat || new THREE.Quaternion();
  st.orientTargetOffsetY = report.offsetY || 0;
  st.orientTargetPos = report.offsetLocal
    ? new THREE.Vector3().fromArray(report.offsetLocal)
    : new THREE.Vector3(0, report.offsetY || 0, 0);
  applyChuchuOrientBlend(st, st.orientBlend || 0);
  return report;
}

function beginChuchuFadeOut() {
  const st = chuchuAnim;
  if (!st) return;
  st.state = "fadeOut";
  st.orientFadeDir = -1;
  st.fadeOutLeft = CHUCHU_ANIM.fadeOut ?? 0.3;
  // weight는 stepChuchuAnim이 orientBlend로 동기
}

function tryStartChuchuAnim() {
  if (CHUCHU_ANIM.enabled === false || !chuchuAnim) return false;
  if (preferReducedMotion || isFloatReducedMotion()) return false;
  if (hoverReactionsFrozen()) return false;
  const st = chuchuAnim;
  if (st.state === "playing" || st.state === "fadeOut") return false;
  if (performance.now() < st.cooldownUntil) return false;

  // 바인드 복원 후 재생 — 재생 중에는 restore 호출 안 함(Bone_000 translation 유지)
  restoreSkeletonBindPose(st.binds);
  applyChuchuOrientBlend(st, 0);
  st.mixer.stopAllAction();
  st.action.reset();
  st.action.paused = false;
  st.action.enabled = true;
  st.action.setLoop(THREE.LoopOnce, 1);
  st.action.clampWhenFinished = true;
  st.action.timeScale = CHUCHU_ANIM.timeScale ?? 1;
  // weight는 step에서 orientBlend와 동기 (fadeIn만 쓰면 weight=0에 고정되는 경우 있음)
  st.action.setEffectiveWeight(0);
  st.action.play();
  st.orientBlend = 0;
  st.orientFadeDir = 1;
  st.state = "playing";
  st.playing = true;
  st.startedAt = performance.now();
  st.clipDuration = st.clipPlay?.duration ?? st.action.getClip()?.duration ?? null;
  return true;
}

function stepChuchuAnim(dt) {
  const st = chuchuAnim;
  if (!st?.mixer) return false;
  // 캡처/디버그 수동 드라이브 중엔 루프가 mixer를 두 번 돌리지 않음
  if (st.manualDrive) return st.state === "playing" || st.state === "fadeOut";

  // 바닥 정렬·스킨 가중치 보간 (페이드인/아웃 동기) — mixer.update 전에 weight 설정
  const fadeDur =
    st.orientFadeDir >= 0
      ? CHUCHU_ANIM.fadeIn ?? 0.3
      : CHUCHU_ANIM.fadeOut ?? 0.3;
  if (st.orientFadeDir !== 0 && fadeDur > 1e-6) {
    st.orientBlend += st.orientFadeDir * (dt / fadeDur);
    if (st.orientBlend >= 1) {
      st.orientBlend = 1;
      if (st.orientFadeDir > 0) st.orientFadeDir = 0;
    }
    if (st.orientBlend <= 0) {
      st.orientBlend = 0;
      if (st.orientFadeDir < 0) st.orientFadeDir = 0;
    }
    applyChuchuOrientBlend(st, st.orientBlend);
  }
  if (st.state === "playing" || st.state === "fadeOut") {
    st.action.enabled = true;
    st.action.setEffectiveWeight(st.orientBlend);
  }

  st.mixer.update(dt);

  if (st.state === "fadeOut") {
    st.fadeOutLeft -= dt;
    if (st.fadeOutLeft <= 0 || st.orientBlend <= 0.02) {
      st.action.stop();
      st.action.setEffectiveWeight(0);
      restoreSkeletonBindPose(st.binds);
      st.orientBlend = 0;
      st.orientFadeDir = 0;
      applyChuchuOrientBlend(st, 0);
      st.modelRoot.updateMatrixWorld(true);
      st.state = "cooldown";
      st.playing = false;
      st.cooldownUntil =
        performance.now() + (CHUCHU_ANIM.cooldown ?? 0.6) * 1000;
    }
    return true;
  }
  if (st.state === "cooldown") {
    if (performance.now() >= st.cooldownUntil) st.state = "idle";
    return false;
  }
  return st.state === "playing";
}

/** 진단: 통합 판정 + 프록시 히트 (원본 SkinnedMesh 레이캐스트 안 함) */
function debugChuchuHoverAt(clientX, clientY) {
  const st = chuchuAnim;
  if (!st || !camera || !canvas) return { ok: false, reason: "not ready" };
  ensureHoverPick();
  const unified = pickHoverUnified(clientX, clientY);
  const hp = hoverPick;
  const rect = canvas.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * 2 - 1;
  const y = -((clientY - rect.top) / rect.height) * 2 + 1;
  hp.ndc.set(x, y);
  hp.raycaster.setFromCamera(hp.ndc, camera);
  const proxyHits = st.hitProxy
    ? hp.raycaster.intersectObjects([st.hitProxy], false)
    : [];
  return {
    ok: true,
    skinHits: 0,
    proxyHits: proxyHits.length,
    skinName: null,
    proxyName: proxyHits[0]?.object?.name || null,
    unified,
    listeners: "pointermove → queue → rAF/flushHoverPick → pickHoverUnified",
    hitTargets: (st.hitTargets || []).map((m) => m.name || m.type),
    meshCount: st.meshes?.length ?? 0,
    hasHitProxy: !!st.hitProxy,
  };
}

/**
 * 캡처용 포즈 고정(라이브 호버 검증에는 쓰지 말 것).
 * mode: "bind" | "raw"(바닥정렬 없음) | "floor"(바닥정렬 적용)
 */
function seekChuchuAnim(tSec = 0, opts = {}) {
  if (!chuchuAnim) return { ok: false, reason: "no chuchuAnim" };
  if (!objectFloat) initObjectFloat();
  stepObjectFloat(opts.tFloat != null ? Number(opts.tFloat) : 0);

  const st = chuchuAnim;
  st.action.stop();
  st.mixer.stopAllAction();
  restoreSkeletonBindPose(st.binds);
  st.orientFadeDir = 0;

  const mode = opts.mode || "floor";
  let floorAngle = null;
  if (mode === "bind") {
    applyChuchuOrientBlend(st, 0);
    st.orientBlend = 0;
    st.wrap.updateMatrixWorld(true);
    st.state = "idle";
    st.playing = false;
  } else {
    const useFloor = mode !== "raw" && CHUCHU_ANIM.floorAlign !== false;
    applyChuchuOrientBlend(st, useFloor ? 1 : 0);
    st.orientBlend = useFloor ? 1 : 0;
    const clip = st.clipRaw;
    const act = st.mixer.clipAction(clip);
    act.reset();
    act.setLoop(THREE.LoopOnce, 1);
    act.clampWhenFinished = true;
    act.setEffectiveWeight(1);
    act.play();
    const t = Math.max(0, Number(tSec) || 0);
    st.mixer.setTime(t);
    st.wrap.updateMatrixWorld(true);
    const toes = getChuchuToeWorldPositions(st.modelRoot);
    const n = planeNormalFromPoints(toes);
    floorAngle = +THREE.MathUtils.radToDeg(
      Math.acos(THREE.MathUtils.clamp(n.dot(new THREE.Vector3(0, 1, 0)), -1, 1))
    ).toFixed(2);
    st.state = "seek";
    st.playing = false;
  }

  refreshScreenReflForFloat();
  syncGlassSceneReflectUniforms();
  renderOnce();
  return {
    ok: true,
    mode,
    tSec: +Number(tSec || 0).toFixed(3),
    floorAngleDeg: floorAngle,
    floorReport: st.floorReport,
    tiltReport: st.tiltReport,
  };
}

function setChuchuViewYaw(deg = 0) {
  CHUCHU_ANIM.viewYaw = Number(deg) || 0;
  const report = rebuildChuchuFloorTarget();
  if (chuchuAnim && chuchuAnim.state === "idle") {
    applyChuchuOrientBlend(chuchuAnim, 0);
  }
  renderOnce();
  return { viewYaw: CHUCHU_ANIM.viewYaw, floorReport: report || chuchuAnim?.floorReport };
}

function sampleChuchuBones() {
  const st = chuchuAnim;
  if (!st) return null;
  const names = ["root", "hips", "head", ...CHUCHU_TOE_NAMES];
  const out = {};
  for (const n of names) {
    const b = findBoneByName(st.modelRoot, n);
    if (!b) continue;
    out[n] = {
      qx: +b.quaternion.x.toFixed(4),
      qy: +b.quaternion.y.toFixed(4),
      qz: +b.quaternion.z.toFixed(4),
      qw: +b.quaternion.w.toFixed(4),
      wy: +(() => {
        const p = new THREE.Vector3();
        b.getWorldPosition(p);
        return p.y;
      })().toFixed(2),
    };
  }
  // Meshy Stretch 등: hips 이름 없음 → 앞쪽 스키닝 본 샘플
  if (!Object.keys(out).length && st.modelRoot) {
    const bones = [];
    st.modelRoot.traverse((o) => {
      if (o.isBone) bones.push(o);
    });
    for (const b of bones.slice(0, 6)) {
      const p = new THREE.Vector3();
      b.getWorldPosition(p);
      out[b.name || "bone"] = {
        qx: +b.quaternion.x.toFixed(4),
        qy: +b.quaternion.y.toFixed(4),
        qz: +b.quaternion.z.toFixed(4),
        qw: +b.quaternion.w.toFixed(4),
        wy: +p.y.toFixed(2),
      };
    }
  }
  return {
    actionTime: st.action?.time ?? null,
    weight: st.action?.getEffectiveWeight?.() ?? null,
    orientBlend: st.orientBlend,
    bones: out,
  };
}

function initObjectSpin() {
  const targets = SPIN.targets || [
    "hand",
    "natori",
    "mountain",
    "stoneBook",
    "bunnyCover",
  ];
  const byName = {};
  for (const name of targets) {
    const obj = findSceneObject(name);
    if (!obj) continue;
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    byName[name] = {
      name,
      obj,
      restRot: obj.rotation.clone(),
      restScale: obj.scale.clone(),
      bbox: box.clone(),
      spinning: false,
      locked: false,
      lockAngle: 0,
      progress: 0,
      cooldownUntil: 0,
      axis: null,
      duration: null,
      meshes: null,
    };
  }
  objectSpin = {
    byName,
    lastHover: null,
    raycaster: new THREE.Raycaster(),
    ndc: new THREE.Vector2(),
    frameMs: [],
    pointerOnTarget: false,
  };
  // mesh 목록 캐시
  for (const it of Object.values(byName)) {
    const meshes = [];
    it.obj.traverse((o) => {
      if (o.isMesh) meshes.push(o);
    });
    it.meshes = meshes;
  }
  return objectSpin;
}

function spinCfgFor(name) {
  const o = SPIN.objects?.[name] || {};
  return {
    duration: o.duration ?? SPIN.duration ?? 0.9,
    cooldown: o.cooldown ?? SPIN.cooldown ?? 0.6,
    overshoot: o.overshoot ?? SPIN.overshoot ?? 0,
    squash: o.squash ?? SPIN.squash ?? 0,
    axis: o.axis || SPIN.axis || [0, 1, 0],
  };
}

function applySpinVisual(it, angleRad, squashAmt) {
  const { obj, restRot, restScale } = it;
  const cfg = spinCfgFor(it.name);
  const ax = cfg.axis;
  // float가 이미 적용한 rot.z 유지 — 배치 X/Y + 스핀 오프셋만
  const zKeep = obj.rotation.z;
  obj.rotation.x = restRot.x;
  obj.rotation.y = restRot.y;
  obj.rotation.z = zKeep;
  if (Math.abs(ax[1]) >= Math.abs(ax[0]) && Math.abs(ax[1]) >= Math.abs(ax[2])) {
    obj.rotation.y = restRot.y + angleRad * Math.sign(ax[1] || 1);
  } else if (Math.abs(ax[0]) >= Math.abs(ax[2])) {
    obj.rotation.x = restRot.x + angleRad * Math.sign(ax[0] || 1);
  } else {
    obj.rotation.z = zKeep + angleRad * Math.sign(ax[2] || 1);
  }
  const sq = Math.max(0, Number(squashAmt) || 0);
  if (sq > 1e-6 && angleRad > 1e-6) {
    const turn = ((angleRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const k = Math.sin((turn / (Math.PI * 2)) * Math.PI) * sq;
    obj.scale.set(
      restScale.x * (1 - k * 0.08),
      restScale.y,
      restScale.z * (1 - k * 0.08)
    );
  } else {
    obj.scale.copy(restScale);
  }
}

function finishSpin(it) {
  it.spinning = false;
  it.locked = false;
  it.lockAngle = 0;
  it.progress = 0;
  it.cooldownUntil = performance.now() + spinCfgFor(it.name).cooldown * 1000;
  // Y/X·스케일만 배치값으로 — Z는 float가 계속 담당
  it.obj.rotation.x = it.restRot.x;
  it.obj.rotation.y = it.restRot.y;
  it.obj.scale.copy(it.restScale);
}

function startObjectSpin(name) {
  if (SPIN.enabled === false || !objectSpin?.byName?.[name]) return false;
  if (hoverReactionsFrozen()) return false;
  const it = objectSpin.byName[name];
  if (it.spinning) return false;
  if (performance.now() < it.cooldownUntil) return false;
  // float가 rot Z를 바꾸므로 시작 시 현재 z는 float 결과 — Y만 rest 기준 오프셋
  // restRot.y/x는 배치값 유지. restRot.z는 float rest (init 시 스냅샷)
  it.spinning = true;
  it.progress = 0;
  if (name === (SNOW.target || "bunnyCover")) {
    beginBunnySnowBurst(it);
  }
  if (name === (HAND_POP.target || "hand")) {
    beginHandPopBurst(it);
  }
  return true;
}

function handPopReducedOff() {
  return (
    preferReducedMotion ||
    isFloatReducedMotion() ||
    HAND_POP.enabled === false
  );
}

function roundedRectPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** 카드 텍스처. cornerRadius·borderPx는 HAND_POP 설정(0이면 네모·테두리 없음) */
function makeHandPopStickerTexture(image) {
  const maxW = 512;
  const aspect = image.naturalHeight / Math.max(1, image.naturalWidth);
  const tw = maxW;
  const th = Math.max(64, Math.round(maxW * aspect));
  const c = document.createElement("canvas");
  c.width = tw;
  c.height = th;
  const ctx = c.getContext("2d");
  const border = Math.max(0, Number(HAND_POP.borderPx) || 0);
  const radius =
    Math.min(tw, th) * Math.max(0, Number(HAND_POP.cornerRadius) || 0);
  ctx.clearRect(0, 0, tw, th);
  if (border > 0 || radius > 0) {
    if (border > 0) {
      const fill = HAND_POP.borderColor || "#ffffff";
      roundedRectPath(ctx, 0, 0, tw, th, radius);
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.save();
    if (radius > 0 || border > 0) {
      roundedRectPath(
        ctx,
        border,
        border,
        tw - border * 2,
        th - border * 2,
        Math.max(0, radius - border * 0.6)
      );
      ctx.clip();
    }
    ctx.drawImage(image, border, border, tw - border * 2, th - border * 2);
    ctx.restore();
  } else {
    ctx.drawImage(image, 0, 0, tw, th);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  tex.anisotropy = 4;
  return tex;
}

function loadHandPopTexture() {
  return new Promise((resolve, reject) => {
    const url = HAND_POP.image || "assets/fx/hand-pop.jpg";
    const loader = new THREE.TextureLoader();
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        // 원본을 스티커 캔버스로 재가공
        const img = tex.image;
        if (!img) {
          resolve(tex);
          return;
        }
        const sticker = makeHandPopStickerTexture(img);
        tex.dispose?.();
        resolve(sticker);
      },
      undefined,
      (err) => reject(err)
    );
  });
}

function ensureHandPop() {
  if (handPop) return handPop;
  const group = new THREE.Group();
  group.name = "handPop";
  group.frustumCulled = false;
  sceneFront?.add(group);
  handPop = {
    group,
    particles: [],
    texture: null,
    material: null,
    loading: null,
    emitLeft: 0,
    emitAcc: 0,
    emitInterval: HAND_POP.emitInterval ?? 0.12,
    path: null,
    active: false,
    startedAt: 0,
    frameMs: [],
    samplingPerf: false,
    liveCapture: null,
  };
  handPop.loading = loadHandPopTexture()
    .then((tex) => {
      handPop.texture = tex;
      handPop.material = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.NormalBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      return tex;
    })
    .catch((err) => {
      console.warn("handPop texture failed", err);
      loadReport.failed.push(HAND_POP.image || "hand-pop");
      handPop.material = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.NormalBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      return null;
    });
  return handPop;
}

function clearHandPopParticles() {
  if (!handPop) return;
  for (const p of handPop.particles) {
    p.mesh?.parent?.remove(p.mesh);
    p.mesh?.geometry?.dispose?.();
    if (p.mesh?.material && p.mesh.material !== handPop.material) {
      p.mesh.material.dispose?.();
    }
    p.mesh = null;
  }
  handPop.particles.length = 0;
  handPop.emitLeft = 0;
  handPop.emitAcc = 0;
  handPop._emitAge = 0;
  handPop.path = null;
  handPop.active = false;
}

function disposeHandPop() {
  if (!handPop) return;
  clearHandPopParticles();
  handPop.material?.dispose?.();
  handPop.texture?.dispose?.();
  handPop.group?.parent?.remove(handPop.group);
  handPop = null;
}

function isNatoriMusicPlaying() {
  const m =
    typeof window !== "undefined" ? window.__natoriMusic : null;
  if (!m?.isPlaying) {
    const st = m?.getState?.();
    // PLAYING=1, BUFFERING=3
    return (
      !!st?.visible &&
      (st.lastPlayerState === 1 || st.lastPlayerState === 3)
    );
  }
  return !!m.isPlaying();
}

function isNatoriRespawnDone() {
  // INSERT·숨김·리스폰 중이면 아직
  if (isInsertObjectUnavailable("natori")) return false;
  if (objectInsert?.name === "natori") return false;
  const obj =
    sceneFront?.getObjectByName("natori") ||
    sceneBehind?.getObjectByName("natori");
  return !!(obj && obj.visible);
}

function ensureNatoriStickerMotion() {
  if (natoriStickerMotion) return natoriStickerMotion;
  natoriStickerMotion = {
    t: 0,
    popT: -1,
    popLeanTarget: 0,
    stopBlend: 0,
    wasActive: false,
  };
  return natoriStickerMotion;
}

function triggerNatoriStickerPop(spawnBoardX) {
  const cfg = NATORI_MUSIC?.stickerMotion;
  if (cfg?.enabled === false) return;
  const st = ensureNatoriStickerMotion();
  st.popT = 0;
  const obj =
    sceneFront?.getObjectByName("natori") ||
    sceneBehind?.getObjectByName("natori");
  let leanSign = Math.random() < 0.5 ? -1 : 1;
  if (obj && Number.isFinite(spawnBoardX) && worldToBoard) {
    const b = worldToBoard(obj.position.x, obj.position.y, obj.position.z);
    if (b && Math.abs(spawnBoardX - b.x) > 2) {
      leanSign = spawnBoardX >= b.x ? 1 : -1;
    }
  }
  const leanR = cfg?.popLeanDeg || [1, 2];
  const deg =
    leanR[0] + Math.random() * Math.max(0, (leanR[1] ?? leanR[0]) - leanR[0]);
  st.popLeanTarget = leanSign * deg * DEG;
}

function natoriPopFactors(popT, cfg) {
  const total = Math.max(0.08, cfg.popDur ?? 0.24);
  const press = Math.min(0.06, total * 0.25);
  const [sxT, syT] = cfg.popSquash || [1.05, 0.94];
  if (!(popT >= 0)) return { sx: 1, sy: 1, leanU: 0 };
  if (popT <= press) {
    const u = popT / Math.max(1e-4, press);
    const e = easeOutCubic(u);
    return { sx: 1 + (sxT - 1) * e, sy: 1 + (syT - 1) * e, leanU: e };
  }
  const u = (popT - press) / Math.max(1e-4, total - press);
  let sx;
  let sy;
  if (u < 0.55) {
    const t = easeOutCubic(u / 0.55);
    sx = sxT + (1 - sxT) * t;
    sy = syT + (1.04 - syT) * t;
  } else {
    const t = easeOutCubic((u - 0.55) / 0.45);
    sx = 1;
    sy = 1.04 + (1 - 1.04) * t;
  }
  return { sx, sy, leanU: 1 - easeOutCubic(u) };
}

/**
 * FLOAT·SPIN·드래그 적용 뒤 호출.
 * 들썩=가산 오프셋, 퐁=스케일·기울기. 드래그 중 들썩 OFF, 스핀 중 들썩 대기.
 */
function stepNatoriStickerMotion(dt) {
  const cfg = NATORI_MUSIC?.stickerMotion || {};
  if (cfg.enabled === false) return;
  if (preferReducedMotion || isFloatReducedMotion()) return;
  const st = ensureNatoriStickerMotion();
  const obj =
    sceneFront?.getObjectByName("natori") ||
    sceneBehind?.getObjectByName("natori");
  if (!obj?.visible) {
    st.popT = -1;
    st.stopBlend = 0;
    st.wasActive = false;
    return;
  }
  if (objectInsert?.name === "natori") return;

  const playing =
    isNatoriMusicPlaying() &&
    isNatoriRespawnDone() &&
    !waterFx?.getState?.()?.active;
  const stopDur = Math.max(0.05, cfg.stopDur ?? 0.4);
  if (playing) {
    st.stopBlend = 1;
    st.wasActive = true;
  } else if (st.wasActive || st.stopBlend > 0) {
    st.stopBlend = Math.max(0, st.stopBlend - dt / stopDur);
    if (st.stopBlend <= 1e-4) {
      st.stopBlend = 0;
      st.wasActive = false;
      st.popT = -1;
      st.t = 0;
    }
  } else {
    return;
  }

  const dragging =
    !!objectDrag &&
    objectDrag.name === "natori" &&
    (objectDrag.active || objectDrag.returning);
  const spinning = !!objectSpin?.byName?.natori?.spinning;

  // 위상은 재생·감쇠 중 계속(감쇠 시 진폭만 stopBlend)
  if (st.stopBlend > 0) st.t += dt;

  let sway = 0;
  let bob = 0;
  if (st.stopBlend > 0 && !dragging && !spinning) {
    const swayDeg = cfg.swayDeg ?? 4;
    const swayPeriod = Math.max(0.2, cfg.swayPeriod ?? 1.2);
    const bobPx = cfg.bobPx ?? 3;
    const bobPeriod = Math.max(0.15, cfg.bobPeriod ?? 0.6);
    sway =
      swayDeg *
      DEG *
      Math.sin((Math.PI * 2 * st.t) / swayPeriod) *
      st.stopBlend;
    bob =
      bobPx *
      Math.sin((Math.PI * 2 * st.t) / bobPeriod) *
      st.stopBlend;
  }

  let sx = 1;
  let sy = 1;
  let lean = 0;
  if (st.popT >= 0) {
    st.popT += dt;
    const pf = natoriPopFactors(st.popT, cfg);
    sx = pf.sx;
    sy = pf.sy;
    lean = st.popLeanTarget * pf.leanU * st.stopBlend;
    if (st.popT >= (cfg.popDur ?? 0.24)) st.popT = -1;
  }

  // float/spin/drag가 세팅한 현재값을 기준으로 가산
  obj.position.y += bob;
  obj.rotation.z += sway + lean;
  obj.scale.x *= sx;
  obj.scale.y *= sy;
}

function ensureNatoriHearts() {
  if (natoriHearts) return natoriHearts;
  if (!sceneFront) return null;
  natoriHearts = createNatoriHearts({
    getCfg: () => NATORI_MUSIC || {},
    parent: sceneFront,
    getSticker: () =>
      sceneFront?.getObjectByName("natori") ||
      sceneBehind?.getObjectByName("natori") ||
      null,
    isMusicPlaying: () => isNatoriMusicPlaying(),
    isRespawnDone: () => isNatoriRespawnDone(),
    isWaterActive: () => !!waterFx?.getState?.()?.active,
    getCamera: () => camera,
    boardToWorld,
    worldToBoard,
    designH: DESIGN.h,
    designW: DESIGN.w,
    onHeartSpawn: ({ boardX }) => triggerNatoriStickerPop(boardX),
  });
  return natoriHearts;
}

function resumeChuchuInsertAfterBelly() {
  if (
    objectInsert &&
    objectInsert.name === "chuchu" &&
    (objectInsert.phase === "hidden" ||
      objectInsert.phase === "respawn" ||
      objectInsert.deferredByBelly)
  ) {
    objectInsert.deferredByBelly = false;
    beginInsertRespawn();
    return;
  }
  // insert 객체 없으면 스티커만 복구
  const obj = findSceneObject("chuchu");
  if (!obj) return;
  const floatIt = objectFloat?.items?.find((i) => i.name === "chuchu");
  if (floatIt?.restPos) {
    obj.position.copy(floatIt.restPos);
    if (floatIt.restRot) obj.rotation.copy(floatIt.restRot);
    if (floatIt.restScale) obj.scale.copy(floatIt.restScale);
  }
  obj.visible = true;
}

function bellyFadeCfg() {
  return CHUCHU_BELLY || {};
}

function prepareBellyDissolveMats(obj) {
  const mats = [];
  const seen = new Set();
  obj.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (!m || seen.has(m.uuid)) continue;
      seen.add(m.uuid);
      const cloned = m.clone();
      if (Array.isArray(o.material)) o.material[i] = cloned;
      else o.material = cloned;
      mats.push({
        mat: cloned,
        opacity: cloned.opacity ?? 1,
        transparent: !!cloned.transparent,
        depthWrite: cloned.depthWrite !== false,
        color: cloned.color ? cloned.color.clone() : null,
      });
    }
  });
  return mats;
}

function applyBellyDissolveVisual(snap, u) {
  const obj = snap.obj;
  if (!obj) return;
  const sinkPx = bellyFadeCfg().sceneSinkPx ?? 28;
  const tint = [0.55, 0.72, 0.9];
  const tintMix = 0.55 * u;
  if (u >= 0.999) {
    obj.visible = false;
    return;
  }
  obj.visible = snap.savedVisible !== false;
  const op = 1 - u;
  if (!snap.mats) snap.mats = prepareBellyDissolveMats(obj);
  for (const entry of snap.mats) {
    const m = entry.mat;
    if (!m) continue;
    m.transparent = true;
    m.opacity = entry.opacity * op;
    m.depthWrite = op > 0.55 ? entry.depthWrite : false;
    m.needsUpdate = true;
    if (entry.color && m.color) {
      m.color.setRGB(
        entry.color.r * (1 - tintMix) + tint[0] * tintMix,
        entry.color.g * (1 - tintMix) + tint[1] * tintMix,
        entry.color.b * (1 - tintMix) + tint[2] * tintMix
      );
    }
  }
  if (sinkPx > 0 && u > 1e-4 && Number.isFinite(snap.boardX)) {
    const sinkBoardY = snap.boardY + sinkPx * u;
    const w = boardToWorld(snap.boardX, sinkBoardY, snap.restZ);
    if (w) obj.position.y = w.y;
  }
}

function restoreBellyDissolveVisual(snap) {
  const obj = snap?.obj;
  if (!obj) return;
  if (snap.mats) {
    for (const entry of snap.mats) {
      const m = entry.mat;
      if (!m) continue;
      m.opacity = entry.opacity;
      m.transparent = entry.transparent;
      m.depthWrite = entry.depthWrite;
      if (entry.color && m.color) m.color.copy(entry.color);
      m.needsUpdate = true;
    }
  }
  if (snap.restPos) {
    obj.position.copy(snap.restPos);
  } else {
    obj.position.set(snap.restX, snap.restY, snap.restZ);
  }
  if (snap.restRot) obj.rotation.copy(snap.restRot);
  if (snap.restScale) obj.scale.copy(snap.restScale);
  // INSERT 대기 츄츄 등은 원래 숨김 유지
  if (snap.deferHidden || isInsertHiddenOrWaiting(snap.name)) {
    obj.visible = false;
  } else {
    obj.visible = snap.savedVisible !== false;
  }
}

function captureBellySceneFade() {
  const snaps = new Map();
  const of = objectFloat;
  if (of?.items) {
    for (const it of of.items) {
      if (!it?.obj || !it.name) continue;
      // insertBadge는 opacity 페이드로만 숨김 (dissolve 금지)
      if (it.name === "insertBadge") continue;
      // 유리·동공·타이틀은 float에 없음 — 전부 dissolve 대상
      const restX = it.restPos?.x ?? it.obj.position.x;
      const restY = it.restPos?.y ?? it.obj.position.y;
      const restZ = it.restPos?.z ?? it.obj.position.z;
      const b = worldToBoard?.(restX, restY, restZ) || { x: 0, y: 0 };
      snaps.set(it.name, {
        name: it.name,
        obj: it.obj,
        restPos: it.restPos?.clone?.() || it.obj.position.clone(),
        restRot: it.restRot?.clone?.() || it.obj.rotation.clone(),
        restScale: it.restScale?.clone?.() || it.obj.scale.clone(),
        restX,
        restY,
        restZ,
        boardX: b.x,
        boardY: b.y,
        savedVisible: it.obj.visible !== false,
        deferHidden:
          !!isInsertHiddenOrWaiting(it.name) || it.obj.visible === false,
        mats: null,
      });
    }
  }
  return snaps;
}

function startBellySceneFadeOut() {
  if (CHUCHU_BELLY?.enabled === false) return;
  // 이미 hold면 유지, in 중이면 반전
  if (bellySceneFade?.phase === "hold") return;
  const prevU = bellySceneFade?.u ?? 0;
  const snaps =
    bellySceneFade?.snaps && bellySceneFade.snaps.size
      ? bellySceneFade.snaps
      : captureBellySceneFade();
  bellySceneFade = {
    phase: "out",
    t: prevU * (bellyFadeCfg().sceneFadeDur ?? 0.4),
    u: prevU,
    snaps,
    pendingResume: false,
  };
  // float 정지 — rest 위치 고정
  if (objectFloat?.items) {
    for (const it of objectFloat.items) {
      if (!it?.obj || !it.restPos) continue;
      it.obj.position.x = it.restPos.x;
      it.obj.position.z = it.restPos.z;
      if (typeof it.restRotZ === "number") it.obj.rotation.z = it.restRotZ;
    }
  }
  try {
    clearBunnySnow?.();
    clearHandPopParticles?.();
    natoriHearts?.hideAllImmediate?.();
  } catch (_) {
    /* optional */
  }
}

function startBellySceneFadeIn({ resumeInsert = true } = {}) {
  if (!bellySceneFade || bellySceneFade.phase === "idle") {
    if (resumeInsert) resumeChuchuInsertAfterBelly();
    return;
  }
  if (bellySceneFade.phase === "in") {
    bellySceneFade.pendingResume = resumeInsert || bellySceneFade.pendingResume;
    return;
  }
  const dur = bellyFadeCfg().sceneFadeDur ?? 0.4;
  const u = bellySceneFade.u ?? (bellySceneFade.phase === "hold" ? 1 : 0);
  bellySceneFade.phase = "in";
  bellySceneFade.t = (1 - u) * dur;
  bellySceneFade.pendingResume = resumeInsert;
  // 복귀 시작 시 다시 보이게
  for (const snap of bellySceneFade.snaps.values()) {
    if (snap.obj && !snap.deferHidden) snap.obj.visible = true;
  }
}

function stepBellySceneFade(dt) {
  if (!bellySceneFade || bellySceneFade.phase === "idle") return;
  const dur = Math.max(0.05, bellyFadeCfg().sceneFadeDur ?? 0.4);
  if (bellySceneFade.phase === "out") {
    bellySceneFade.t += dt;
    const u = Math.min(1, bellySceneFade.t / dur);
    bellySceneFade.u = u;
    for (const snap of bellySceneFade.snaps.values()) {
      applyBellyDissolveVisual(snap, u);
    }
    if (u >= 1) {
      bellySceneFade.phase = "hold";
      bellySceneFade.u = 1;
      for (const snap of bellySceneFade.snaps.values()) {
        if (snap.obj) snap.obj.visible = false;
      }
    }
    return;
  }
  if (bellySceneFade.phase === "hold") return;
  if (bellySceneFade.phase === "in") {
    bellySceneFade.t += dt;
    const u = Math.max(0, 1 - bellySceneFade.t / dur);
    bellySceneFade.u = u;
    for (const snap of bellySceneFade.snaps.values()) {
      if (snap.deferHidden) {
        if (snap.obj) snap.obj.visible = false;
        continue;
      }
      applyBellyDissolveVisual(snap, u);
    }
    if (u <= 0.001) {
      const resume = !!bellySceneFade.pendingResume;
      for (const snap of bellySceneFade.snaps.values()) {
        restoreBellyDissolveVisual(snap);
      }
      bellySceneFade = null;
      if (resume) resumeChuchuInsertAfterBelly();
    }
  }
}

function locksByBellyScene() {
  if (!bellySceneFade) return false;
  return (
    bellySceneFade.phase === "out" ||
    bellySceneFade.phase === "hold" ||
    bellySceneFade.phase === "in"
  );
}

function freezesByBellyScene() {
  return locksByBellyScene();
}

function getEarAlignBoardY() {
  const cfgY = CHUCHU_BELLY?.earAlignBoardY;
  if (Number.isFinite(cfgY)) return cfgY;
  try {
    const el = document.querySelector('[data-name="subtitle"]');
    if (el && typeof el.getBoundingClientRect === "function" && canvas) {
      const er = el.getBoundingClientRect();
      const cr = canvas.getBoundingClientRect();
      if (cr.height > 1) {
        // 화면 Y → 보드 Y (디자인 비율)
        const yCss = er.top - cr.top;
        const boardY = (yCss / cr.height) * DESIGN.h;
        if (Number.isFinite(boardY)) return boardY;
      }
    }
  } catch (_) {
    /* fallthrough */
  }
  return HTML_LAYOUT?.subtitle?.glyphY ?? 176;
}

function ensureBellyLabels() {
  if (bellyLabels) return bellyLabels;
  bellyLabels = createBellyLabels({
    getSceneEl: () => sceneElRef || document.getElementById("scene"),
    getCanvas: () => canvas,
    getFrontRoot: () => sceneFront,
    getCamera: () => camera,
    boardToWorld,
    designW: DESIGN.w,
    designH: DESIGN.h,
  });
  return bellyLabels;
}

async function ensureInsertBadge() {
  if (INSERT_BADGE?.enabled === false) return null;
  if (insertBadge) return insertBadge;
  insertBadge = createInsertBadge({
    getFrontRoot: () => sceneFront,
    boardToWorld,
    designW: DESIGN.w,
    designH: DESIGN.h,
  });
  await insertBadge.ensure();
  // objectFloat에 등록 — 같은 dualSin float 재사용
  if (!objectFloat) initObjectFloat();
  const item = insertBadge.getFloatItem();
  if (item && objectFloat?.items && !objectFloat.items.some((i) => i.name === "insertBadge")) {
    objectFloat.items.push(item);
  }
  return insertBadge;
}

/**
 * 스탬프 모드 하나: water > belly > drag > none
 * water는 waterFx RT 스탬프가 담당. drag/belly는 bellyLabels 판.
 */
function syncLabelStampMode() {
  const bellyOn = !!chuchuBelly?.isActive?.();
  const wst = waterFx?.getState?.() || {};
  const waterOn = !!wst.stampActive;
  // 물을 부르는 오브젝트(돌 책)의 INSERT는 물 장면이 글자를 맡음 → 드래그 스탬프 켜지 않음
  // (켜면 물 빠질 때 물 스탬프 → HTML → 드래그 스탬프 → HTML로 바뀌며 깜빡임)
  const waterTrigger = WATER?.trigger || "stoneBook";
  const insertingOther = !!objectInsert && objectInsert.name !== waterTrigger;
  // 돌 책: 놓은 뒤 물이 시작되기 전까지는 드래그 스탬프 유지(글씨가 책 앞으로 튀지 않게).
  // 물이 한 번 시작되면(waterSeen) 이후엔 다시 켜지 않음 → 물 빠질 때 깜빡임 방지 규칙 유지
  if (objectInsert && objectInsert.name === waterTrigger && wst.active) {
    objectInsert._waterSeen = true;
  }
  const insertingTriggerPreWater =
    !!objectInsert && objectInsert.name === waterTrigger && !objectInsert._waterSeen;
  const dragOn =
    (!!objectDrag || insertingOther || insertingTriggerPreWater) && !wst.active;

  let next = "none";
  if (waterOn) next = "water";
  else if (bellyOn) next = "belly";
  else if (dragOn) next = "drag";

  if (next !== labelStampMode) {
    const prev = labelStampMode;
    if (prev === "drag" || prev === "belly") {
      ensureBellyLabels()?.hide({ keepClass: next === "water" });
    }
    labelStampMode = next;
    if (next === "belly") {
      ensureBellyLabels()?.show({
        z: CHUCHU_BELLY?.labelZ ?? 3800,
        tri: false,
        colorMode: "html",
      });
    } else if (next === "drag") {
      ensureBellyLabels()?.show({
        z: CHUCHU_BELLY?.dragLabelZ ?? 1500,
        tri: false,
        colorMode: "html",
      });
    }
  }

  // 드래그/INSERT 중(보일 때) 글씨 판을 오브제보다 먼저 그려 앞으로 튀지 않게
  const insertVisible =
    !!objectInsert &&
    objectInsert.obj &&
    objectInsert.obj.visible !== false &&
    !objectInsert.vanished;
  syncInsertLabelDrawOrder(!!objectDrag || insertVisible);

  if (insertBadge) {
    insertBadge.setOpacityTarget(bellyOn ? 0 : 1);
    // 물: 수면이 배지 높이를 지나는 순간부터 틴트·블러 (전체 채움률 X) — 빠질 때도 같은 규칙으로 복귀
    const waterOnNow =
      document.documentElement.classList.contains("water-active") ||
      !!wst.active;
    if (waterOnNow) {
      let sub = 0;
      const bm = insertBadge.getMesh?.();
      if (bm && camera && canvas && waterFx?.submergeAtClient) {
        bm.updateMatrixWorld(true);
        const p = new THREE.Vector3();
        bm.getWorldPosition(p);
        p.project(camera);
        const r = canvas.getBoundingClientRect();
        sub = waterFx.submergeAtClient(
          r.left + ((p.x + 1) / 2) * r.width,
          r.top + ((1 - p.y) / 2) * r.height
        );
      }
      const tint = WATER?.htmlTextTint?.insert || [45, 65, 105];
      const mix = WATER?.htmlTextTint?.insertMix ?? 1;
      const blurMax = WATER?.pageBlurEnabled === false ? 0 : WATER?.blurMaxPx ?? 14;
      insertBadge.setWaterLook({
        tintRgb: tint,
        tintAmt: Math.min(1, mix * sub),
        blurPx: blurMax * sub,
      });
      // 잠기기 시작하면 알람 움직임 멈춤, 완전히 빠지면 다시
      insertBadge.setMotionPaused?.(sub > 0.001 || !!wst.active);
    } else {
      insertBadge.clearWaterLook();
      insertBadge.setMotionPaused?.(false);
    }
  }
}

function showBellyHtmlLabels() {
  // 하위 호환 — syncLabelStampMode가 실제 제어
  syncLabelStampMode();
}

function hideBellyHtmlLabels() {
  if (labelStampMode === "belly" || labelStampMode === "drag") {
    ensureBellyLabels()?.hide();
    labelStampMode = "none";
  }
  syncLabelStampMode();
}

/** @deprecated use syncLabelStampMode */
/**
 * DRAG & INSERT가 통통 튀어 EYE DARE YOU(HTML, 캔버스 위)와 겹칠 때 배지가 앞에 보이게:
 * 부제 HTML에 '배지 글자 모양 구멍' 마스크를 씌움(스탬프 전환 없음 → 깜빡임 없음).
 */
const _mk = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
let subMaskOn = false;
function syncSubtitleBadgeMask() {
  const sub = sceneElRef?.querySelector?.('[data-name="subtitle"]') || document.querySelector('[data-name="subtitle"]');
  if (!sub) return;
  const clear = () => {
    if (!subMaskOn) return;
    sub.style.removeProperty("-webkit-mask");
    sub.style.removeProperty("mask");
    sub.style.removeProperty("-webkit-mask-composite");
    sub.style.removeProperty("mask-composite");
    subMaskOn = false;
  };
  const tm = insertBadge?.getTextMesh?.();
  const url = insertBadge?.getMaskUrl?.();
  if (!tm || !url || !tm.visible || !camera || !canvas || labelStampMode !== "none") return clear();
  const g = tm.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  const bb = g.boundingBox;
  tm.updateMatrixWorld(true);
  const cr = canvas.getBoundingClientRect();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const pts = [[bb.min.x, bb.min.y], [bb.max.x, bb.min.y], [bb.min.x, bb.max.y], [bb.max.x, bb.max.y]];
  pts.forEach(([x, y], i) => {
    const v = _mk[i].set(x, y, 0).applyMatrix4(tm.matrixWorld).project(camera);
    const cx = cr.left + ((v.x + 1) / 2) * cr.width;
    const cy = cr.top + ((1 - v.y) / 2) * cr.height;
    x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy);
  });
  const sr = sub.getBoundingClientRect();
  if (x1 < sr.left || x0 > sr.right || y1 < sr.top || y0 > sr.bottom) return clear();
  // 클라이언트 px → 부제 로컬 CSS px
  const k = sub.offsetWidth > 0 ? sr.width / sub.offsetWidth : 1;
  const f = Math.max(0.05, insertBadge.getSplitFrac?.() ?? 0.6);
  const w = (x1 - x0) / k;
  const hText = (y1 - y0) / k;
  const hFull = hText / f;
  const left = (x0 - sr.left) / k;
  const top = (y0 - sr.top) / k;
  const m = `linear-gradient(#000,#000) 0 0 / 100% 100% no-repeat, url(${url}) ${left.toFixed(1)}px ${top.toFixed(1)}px / ${w.toFixed(1)}px ${hFull.toFixed(1)}px no-repeat`;
  sub.style.setProperty("-webkit-mask", m);
  sub.style.setProperty("mask", m);
  sub.style.setProperty("-webkit-mask-composite", "xor");
  sub.style.setProperty("mask-composite", "exclude");
  subMaskOn = true;
}

function stepDragLabelStamp() {
  syncLabelStampMode();
  syncSubtitleBadgeMask();
}

function ensureChuchuBelly() {
  if (chuchuBelly) return chuchuBelly;
  if (CHUCHU_BELLY?.enabled === false) return null;
  chuchuBelly = createChuchuBelly({
    getCfg: () => CHUCHU_BELLY || {},
    getCamera: () => camera,
    getCanvas: () => canvas,
    getFrontRoot: () => sceneFront,
    boardToWorld,
    worldToBoard,
    designH: DESIGN.h,
    designW: DESIGN.w,
    getEarAlignBoardY,
    getFingerBoardPx: () => chuchuHandCursor?.getFingerBoardPx?.() || 0,
    onBellyAppear: () => {
      ensureChuchuHandCursor()?.beginAppear?.();
      showBellyHtmlLabels();
      startBellySceneFadeOut();
    },
    onBellyExitStart: () => {
      chuchuHandCursor?.beginExit?.();
      hideBellyHtmlLabels();
      startBellySceneFadeIn({ resumeInsert: true });
    },
    onBellyExit: () => {
      chuchuHandCursor?.forceOff?.();
      hideBellyHtmlLabels();
      // 페이드인이 이미 끝났으면 여기서 스티커 복구, 아니면 step이 처리
      if (!bellySceneFade) resumeChuchuInsertAfterBelly();
    },
  });
  return chuchuBelly;
}

function ensureChuchuHandCursor() {
  if (chuchuHandCursor) return chuchuHandCursor;
  if (CHUCHU_BELLY?.handCursor?.enabled === false) return null;
  chuchuHandCursor = createChuchuHandCursor({
    getCfg: () => CHUCHU_BELLY?.handCursor || {},
    getHand: () => findSceneObject("hand"),
    getSceneFront: () => sceneFront,
    getCamera: () => camera,
    getCanvas: () => canvas,
    getPressAmt: () => {
      const s = chuchuBelly?.getState?.();
      if (!s?.active) return 0;
      return s.pressAmt || 0;
    },
    getAppearDur: () => CHUCHU_BELLY?.appearDur ?? 0.4,
    getExitDur: () => CHUCHU_BELLY?.exitDur ?? 0.35,
    isOnBody: (x, y) => !!chuchuBelly?.hitBellyAt?.(x, y),
  });
  return chuchuHandCursor;
}

/** 손 위쪽 고정 출발점(물줄기 공통). jitter=false면 버스트 공통 원점 */
function handTipSpawnWorld(handObj, jitterAmt = 0) {
  handObj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(handObj);
  const c = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(c);
  box.getSize(size);
  const j = () => (Math.random() - 0.5) * jitterAmt;
  return new THREE.Vector3(
    c.x - size.x * 0.12 + j(),
    box.max.y - size.y * 0.06 + j() * 0.5,
    c.z + j() * 0.4
  );
}

function handPopAppearScale(age) {
  const d = Math.max(0.02, HAND_POP.appearDuration ?? 0.1);
  const s0 = HAND_POP.appearStartScale ?? 0.92;
  if (age >= d) return 1;
  const t = age / d;
  const k = easeOutCubic(t);
  return s0 + (1 - s0) * k;
}

function handPopAppearAlpha(age) {
  const d = Math.max(0.02, HAND_POP.appearDuration ?? 0.1);
  if (age >= d) return 1;
  return easeOutCubic(age / d);
}

function handPopRandRange(lo, hi) {
  const a = Number(lo) || 0;
  const b = Number(hi) || 0;
  return a + Math.random() * Math.max(0, b - a);
}

/** fountain 경로: u∈[0,1] 일정·매끄러운 포물선 */
function handPopPathPose(path, u) {
  const uu = Math.max(0, Math.min(1, u));
  const x = path.origin.x + (path.endX - path.origin.x) * uu;
  const y = path.origin.y + path.H * Math.sin(Math.PI * uu);
  const z =
    path.origin.z + (path.zJitter || 0) * Math.sin(Math.PI * uu * 0.85);
  return { x, y, z };
}

function spawnHandPopTraveler() {
  const st = ensureHandPop();
  if (!st.material || !st.path) return;
  const aspect =
    (st.texture?.image?.height || 446) /
    Math.max(1, st.texture?.image?.width || 800);
  const w0 = HAND_POP.widthPx ?? 175;
  const h0 = w0 * aspect;
  const geo = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.Mesh(geo, st.material.clone());
  mesh.material.map = st.texture;
  mesh.material.transparent = true;
  mesh.material.depthWrite = false;
  mesh.material.blending = THREE.NormalBlending;
  mesh.material.opacity = 0;
  mesh.material.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.name = "handPopCard";
  mesh.renderOrder = 40;
  st.group.add(mesh);

  const life = Math.max(
    0.2,
    HAND_POP.travelDuration ?? HAND_POP.lifeMin ?? 1.2
  );
  const pose = handPopPathPose(st.path, 0);
  const s0 = HAND_POP.appearStartScale ?? 0.92;
  mesh.position.set(pose.x, pose.y, pose.z);
  mesh.scale.set(w0 * s0, h0 * s0, 1);

  st.particles.push({
    mesh,
    age: 0,
    life,
    x: pose.x,
    y: pose.y,
    z: pose.z,
    w0,
    h0,
  });
}

function beginHandPopBurst(it) {
  if (handPopReducedOff()) return;
  const st = ensureHandPop();
  const start = () => {
    clearHandPopParticles();
    st.active = true;
    st.startedAt = performance.now();
    st.emitInterval = HAND_POP.emitInterval ?? 0.12;
    const count = Math.max(1, Math.round(HAND_POP.count ?? 5));
    st.emitLeft = count;
    st.emitAcc = 0;
    st._emitAge = 0;
    const origin = handTipSpawnWorld(it.obj, 0);
    const fadeBoardX = HAND_POP.fadeAtBoardX ?? 378;
    const endX = boardToWorld(fadeBoardX, 0, origin.z).x;
    const H = handPopRandRange(
      HAND_POP.fountainHeightMin ?? 80,
      HAND_POP.fountainHeightMax ?? 120
    );
    st.path = {
      origin: origin.clone(),
      endX,
      H,
      zJitter: 0,
    };
    if (st.samplingPerf) st.frameMs = [];
    spawnHandPopTraveler();
    st.emitLeft = Math.max(0, st.emitLeft - 1);
  };
  if (st.material) start();
  else st.loading?.then?.(start);
}

function stepHandPop(dt) {
  if (!handPop || handPopReducedOff()) {
    if (handPop?.particles?.length) clearHandPopParticles();
    return false;
  }
  const st = handPop;
  const t0 = st.samplingPerf ? performance.now() : 0;
  const interval = Math.max(
    0.04,
    st.emitInterval || HAND_POP.emitInterval || 0.12
  );

  if (st.emitLeft > 0 && st.path) {
    st.emitAcc += dt;
    while (st.emitLeft > 0 && st.emitAcc >= interval) {
      st.emitAcc -= interval;
      spawnHandPopTraveler();
      st.emitLeft--;
    }
    const emitDur = HAND_POP.emitDuration ?? 0.6;
    // seek 호환: 시뮬레이션 시간 = 입자 중 최댓값 age + remaining emit*interval 근사
    // 벽시계 대신 emitLeft만 구간으로 제한하되 seek에서는 dt 누적만 씀
    if (st._emitAge == null) st._emitAge = 0;
    st._emitAge += dt;
    if (st._emitAge > emitDur) st.emitLeft = 0;
  }

  const fadePower = Math.max(0.5, HAND_POP.fadePower ?? 1.85);
  const alive = [];

  for (const p of st.particles) {
    p.age += dt;
    const u = p.age / Math.max(1e-4, p.life);
    if (u >= 1) {
      p.mesh?.parent?.remove(p.mesh);
      p.mesh?.geometry?.dispose?.();
      p.mesh?.material?.dispose?.();
      continue;
    }

    // 일정 속도 궤도 이동 (가속·멈칫 없음)
    if (st.path) {
      const pose = handPopPathPose(st.path, u);
      p.x = pose.x;
      p.y = pose.y;
      p.z = pose.z;
    }
    p.mesh.position.set(p.x, p.y, p.z);
    if (camera) p.mesh.quaternion.copy(camera.quaternion);

    // opacity = (1 − u^fadePower) × appear — 끝으로 갈수록 빨리 옅어짐
    const fade = Math.pow(u, fadePower);
    const appear = handPopAppearAlpha(p.age);
    const opacity = Math.max(0, (1 - fade) * appear);
    if (opacity < 0.01 && u > 0.85) {
      p.mesh?.parent?.remove(p.mesh);
      p.mesh?.geometry?.dispose?.();
      p.mesh?.material?.dispose?.();
      continue;
    }
    const shrink = 1 - 0.22 * fade;
    const sAppear = handPopAppearScale(p.age);
    const s = sAppear * shrink;
    p.mesh.scale.set(p.w0 * s, p.h0 * s, 1);
    if (p.mesh.material) {
      p.mesh.material.opacity = opacity;
      p.mesh.material.blending = THREE.NormalBlending;
      p.mesh.material.depthWrite = false;
      p.mesh.material.transparent = true;
    }
    p._u = u;
    alive.push(p);
  }

  // 새 장(뒤·진함)이 위
  alive.sort((a, b) => a.age - b.age);
  for (let i = 0; i < alive.length; i++) {
    alive[i].mesh.renderOrder = 60 - i;
  }
  st.particles = alive;
  if (!st.particles.length && st.emitLeft <= 0) st.active = false;

  if (st.liveCapture?.pending?.length && st.startedAt) {
    const elapsed = performance.now() - st.startedAt;
    const next = st.liveCapture.pending[0];
    if (next && elapsed >= next.ms) {
      st.liveCapture.pending.shift();
      let dataUrl = null;
      try {
        dataUrl = canvas.toDataURL("image/png");
      } catch (_) {
        dataUrl = null;
      }
      st.liveCapture.shots.push({
        tag: next.tag,
        ms: next.ms,
        elapsed: +elapsed.toFixed(0),
        particleCount: st.particles.length,
        dataUrl,
      });
      if (!st.liveCapture.pending.length) st.liveCapture.done = true;
    }
  }

  if (st.samplingPerf) {
    st.frameMs.push(performance.now() - t0);
    if (st.frameMs.length > 180) st.frameMs.shift();
  }
  return st.active || st.particles.length > 0 || st.emitLeft > 0;
}

function snowReducedOff() {
  return preferReducedMotion || isFloatReducedMotion() || SNOW.enabled === false;
}

/** dust 보존 — 부드러운 원 텍스처 */
function makeSoftDustTexture(size = 64) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    0,
    size * 0.5,
    size * 0.5,
    size * 0.5
  );
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.22, "rgba(245,250,255,1)");
  g.addColorStop(0.55, "rgba(230,242,255,0.75)");
  g.addColorStop(0.82, "rgba(210,230,255,0.22)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function snowHash01(seed, n) {
  const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * 육각 눈 결정 — 여섯 팔 + 잔가지. 얇은 판(완전 평면 스프라이트 아님).
 * seed마다 가지 길이·각도 약간 다름. 단위 직경 ≈ 1.
 */
function makeCrystalSnowflakeGeometry(seed = 1) {
  const h = (n) => snowHash01(seed, n);
  const thick = SNOW.plateThickness ?? 0.045;
  const parts = [];

  const hub = new THREE.CylinderGeometry(0.09, 0.09, thick, 6);
  hub.rotateX(Math.PI / 2);
  parts.push(hub);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const armLen = 0.4 + h(i) * 0.1;
    const armW = 0.058 + h(i + 3) * 0.022;
    const arm = new THREE.BoxGeometry(armLen, armW, thick);
    arm.translate(armLen * 0.5, 0, 0);
    arm.rotateZ(a);
    parts.push(arm);

    // 끝 소다이아몬드
    const tip = new THREE.BoxGeometry(0.07 + h(i + 4) * 0.025, armW * 1.25, thick);
    tip.translate(armLen + 0.01, 0, 0);
    tip.rotateZ(a);
    parts.push(tip);

    const nBr = 2 + Math.floor(h(i + 7) * 2); // 2~3
    for (let b = 0; b < nBr; b++) {
      const t = 0.26 + b * (0.2 + h(i * 11 + b) * 0.05);
      const bl = (0.16 + h(i * 5 + b) * 0.14) * armLen;
      const side = b % 2 === 0 ? 1 : -1;
      const ba =
        side * (0.38 + h(i * 3 + b) * 0.28); // rad from arm axis
      const bw = armW * (0.55 + h(i + b + 30) * 0.3);
      const br = new THREE.BoxGeometry(bl, bw, thick * 0.95);
      const along = armLen * Math.min(0.92, t);
      const ox = Math.cos(a) * along;
      const oy = Math.sin(a) * along;
      const ang = a + ba;
      br.rotateZ(ang);
      br.translate(
        ox + Math.cos(ang) * bl * 0.5,
        oy + Math.sin(ang) * bl * 0.5,
        0
      );
      parts.push(br);

      // 잔가지 위 작은 곁가지(가끔)
      if (h(i * 20 + b + 50) > 0.4) {
        const bl2 = bl * (0.35 + h(i + b + 60) * 0.2);
        const ba2 = ang + side * (0.4 + h(i + b + 70) * 0.25);
        const br2 = new THREE.BoxGeometry(bl2, bw * 0.7, thick * 0.88);
        const ox2 = ox + Math.cos(ang) * bl * 0.7;
        const oy2 = oy + Math.sin(ang) * bl * 0.7;
        br2.rotateZ(ba2);
        br2.translate(
          ox2 + Math.cos(ba2) * bl2 * 0.5,
          oy2 + Math.sin(ba2) * bl2 * 0.5,
          0
        );
        parts.push(br2);
      }
    }
  }

  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  if (!merged) {
    // fallback thin hex
    const g = new THREE.CylinderGeometry(0.5, 0.5, thick, 6);
    g.rotateX(Math.PI / 2);
    return g;
  }
  merged.computeVertexNormals();
  return merged;
}

/** 구형 단순 육각(레거시 dust 전환용 아님 — crystal 이전 flat hex 보존) */
function makeHexFlakeGeometry() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
    const x = Math.cos(a) * 0.5;
    const y = Math.sin(a) * 0.5;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const g = new THREE.ShapeGeometry(shape);
  g.computeBoundingBox();
  return g;
}

/** clumps — 노이즈로 울퉁불퉁한 로우폴리 구 (반지름≈0.5) */
function makeLumpySnowballGeometry(lump = 0.28, seed = 0) {
  const geo = new THREE.IcosahedronGeometry(0.5, 1);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const s0 = seed * 17.13;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n1 =
      Math.sin((v.x + s0) * 7.3) *
      Math.cos((v.y - s0) * 5.1) *
      Math.sin((v.z + s0 * 0.7) * 6.4);
    const n2 =
      0.55 *
      Math.sin(v.x * 14.2 + v.y * 9.7 + s0) *
      Math.cos(v.z * 11.3 - s0);
    const n3 = 0.3 * Math.sin((v.x + v.y + v.z) * 19 + s0 * 3);
    const s = 1 + lump * (n1 + n2 + n3);
    v.multiplyScalar(Math.max(0.55, s));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function makeCrystalMaterial(col) {
  return new THREE.MeshPhysicalMaterial({
    color: col,
    roughness: SNOW.roughness ?? 0.22,
    metalness: SNOW.metalness ?? 0.08,
    envMapIntensity: SNOW.envMapIntensity ?? 1.05,
    transparent: true,
    opacity: SNOW.opacity ?? 0.95,
    transmission: 0.06,
    thickness: 0.25,
    ior: 1.31,
    specularIntensity: 1.2,
    clearcoat: 0.55,
    clearcoatRoughness: 0.15,
    side: THREE.DoubleSide,
    depthWrite: false,
    emissive: col.clone().multiplyScalar(0.12),
  });
}

/** "dust" = d4d3631 접선 흩날림(기본). "burst" = 방사 폭발(보존). */
function snowMotionIsBurst() {
  return (SNOW.motion || "dust") === "burst";
}

function spawnOnBodyBBox(c, size, pad) {
  const u = Math.random();
  const v = Math.random();
  const face = Math.floor(Math.random() * 6);
  let x = c.x;
  let y = c.y;
  let z = c.z;
  const hx = size.x * 0.5 + pad;
  const hy = size.y * 0.5 + pad;
  const hz = size.z * 0.5 + pad;
  if (face === 0) {
    x = c.x + hx;
    y = c.y + (v * 2 - 1) * hy;
    z = c.z + (u * 2 - 1) * hz;
  } else if (face === 1) {
    x = c.x - hx;
    y = c.y + (v * 2 - 1) * hy;
    z = c.z + (u * 2 - 1) * hz;
  } else if (face === 2) {
    y = c.y + hy;
    x = c.x + (u * 2 - 1) * hx;
    z = c.z + (v * 2 - 1) * hz;
  } else if (face === 3) {
    y = c.y - hy;
    x = c.x + (u * 2 - 1) * hx;
    z = c.z + (v * 2 - 1) * hz;
  } else if (face === 4) {
    z = c.z + hz;
    x = c.x + (u * 2 - 1) * hx;
    y = c.y + (v * 2 - 1) * hy;
  } else {
    z = c.z - hz;
    x = c.x + (u * 2 - 1) * hx;
    y = c.y + (v * 2 - 1) * hy;
  }
  return { x, y, z };
}

function disposeBunnySnow() {
  if (!bunnySnow) return;
  if (bunnySnow.particles?.length) {
    for (const p of bunnySnow.particles) {
      if (p.mesh) {
        p.mesh.parent?.remove(p.mesh);
        p.mesh.geometry?.dispose?.();
        // shared mat for crystal — don't dispose per particle
      }
    }
  }
  const m = bunnySnow.mesh;
  if (m) {
    m.parent?.remove(m);
    m.geometry?.dispose?.();
    if (m.material && !bunnySnow.sharedMat) {
      m.material.map?.dispose?.();
      m.material.dispose?.();
    }
  }
  if (bunnySnow.group) {
    bunnySnow.group.parent?.remove(bunnySnow.group);
  }
  if (bunnySnow.sharedMat) {
    bunnySnow.sharedMat.dispose?.();
  }
  bunnySnow = null;
}

function ensureBunnySnow() {
  const style = SNOW.snowStyle || "crystal";
  if (bunnySnow && bunnySnow.style !== style) disposeBunnySnow();
  // crystal은 InstancedMesh 필수 — 예전 per-mesh group만 있으면 재생성
  if (bunnySnow && style === "crystal" && !bunnySnow.mesh) disposeBunnySnow();
  if (bunnySnow) return bunnySnow;

  const col = new THREE.Color(SNOW.color || "#f5faff");
  let mesh = null;
  let group = null;
  let sharedMat = null;
  let maxN;

  if (style === "crystal") {
    // 80+ 결정 — 공유 기하 InstancedMesh (개별 Mesh 생성 금지)
    maxN = (SNOW.count ?? 80) + (SNOW.burstExtra ?? 28) + 16;
    sharedMat = makeCrystalMaterial(col);
    const geo = makeCrystalSnowflakeGeometry(42);
    mesh = new THREE.InstancedMesh(geo, sharedMat, maxN);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(maxN * 3),
      3
    );
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.name = "bunnySnow";
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.renderOrder = 24;
    sceneFront?.add(mesh);
  } else if (style === "clumps") {
    maxN = Math.max(16, (SNOW.count ?? 9) + 4);
    const geo = makeLumpySnowballGeometry(SNOW.lump ?? 0.28, 1.7);
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.4,
      flatShading: true,
    });
    mesh = new THREE.InstancedMesh(geo, mat, maxN);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.name = "bunnySnow";
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.renderOrder = 24;
    sceneFront?.add(mesh);
  } else {
    // dust 보존
    maxN = (SNOW.count ?? 80) + (SNOW.burstExtra ?? 28) + 16;
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      map: makeSoftDustTexture(),
      color: col,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      toneMapped: false,
      alphaTest: 0.01,
    });
    mesh = new THREE.InstancedMesh(geo, mat, maxN);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(maxN * 3),
      3
    );
    mesh.name = "bunnySnow";
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.renderOrder = 24;
    sceneFront?.add(mesh);
  }

  bunnySnow = {
    mesh,
    group,
    sharedMat,
    style,
    particles: [],
    maxN,
    age: 0,
    burstLeft: 0,
    burstExtraLeft: 0,
    burstEmitAcc: 0,
    emitLeft: 0,
    emitDuration: 0,
    active: false,
    dummy: new THREE.Object3D(),
    color: col,
    frameMs: [],
    samplingPerf: false,
    euler: new THREE.Euler(),
    quat: new THREE.Quaternion(),
  };
  return bunnySnow;
}

function clearBunnySnow() {
  if (!bunnySnow) return;
  // legacy per-mesh crystal (burst 경로 잔여) 정리
  if (bunnySnow.group) {
    for (const p of bunnySnow.particles) {
      if (p.mesh) {
        p.mesh.parent?.remove(p.mesh);
        p.mesh.geometry?.dispose?.();
        if (p.mesh.material && p.mesh.material !== bunnySnow.sharedMat) {
          p.mesh.material.dispose?.();
        }
        p.mesh = null;
      }
    }
  }
  if (bunnySnow.mesh) bunnySnow.mesh.count = 0;
  bunnySnow.particles.length = 0;
  bunnySnow.active = false;
  bunnySnow.burstLeft = 0;
  bunnySnow.burstExtraLeft = 0;
  bunnySnow.burstEmitAcc = 0;
  bunnySnow.emitLeft = 0;
  bunnySnow.emitDuration = 0;
  bunnySnow.age = 0;
}

function bunnyCenterAndSpinOmega(it) {
  it.obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(it.obj);
  const c = new THREE.Vector3();
  box.getCenter(c);
  const size = new THREE.Vector3();
  box.getSize(size);
  // easeOutCubic 시작 기울기 ≈ 3 → ω ≈ 3·2π / duration
  const dur = Math.max(0.05, spinCfgFor(it.name).duration);
  const omega = (3 * Math.PI * 2) / dur;
  return { c, box, size, omega };
}

/**
 * crystal+motion dust / dust: 몸 bbox 주변.
 * crystal+motion burst / clumps: 머리·귀 (burst 보존).
 */
function spawnSnowParticle(it, omegaBoost = 1) {
  const st = ensureBunnySnow();
  if (st.particles.length >= st.maxN) return;
  const { c, box, size, omega } = bunnyCenterAndSpinOmega(it);
  const useDustMotion =
    st.style === "dust" || (st.style === "crystal" && !snowMotionIsBurst());
  const pad = SNOW.spawnPad ?? (useDustMotion ? 8 : 3);
  let x;
  let y;
  let z;

  if (useDustMotion) {
    ({ x, y, z } = spawnOnBodyBBox(c, size, pad));
  } else if (st.style === "crystal" || st.style === "clumps") {
    // burst/clumps: 머리·귀 (보존)
    const roll = Math.random();
    if (roll < 0.55) {
      y = box.max.y + pad * 0.5;
      x = c.x + (Math.random() - 0.5) * size.x * 0.42;
      z = c.z + (Math.random() - 0.5) * size.z * 0.38;
    } else {
      const side = Math.random() < 0.5 ? -1 : 1;
      y = box.max.y - size.y * (0.02 + Math.random() * 0.1) + pad * 0.35;
      x = c.x + side * size.x * (0.22 + Math.random() * 0.22);
      z = c.z + (Math.random() - 0.5) * size.z * 0.28;
    }
  } else {
    ({ x, y, z } = spawnOnBodyBBox(c, size, pad));
  }

  const rx = x - c.x;
  const rz = z - c.z;
  const w = omega * omegaBoost;
  let vx;
  let vy;
  let vz;
  let sizePx;
  let life;

  if (st.style === "crystal" && snowMotionIsBurst()) {
    // --- motion:"burst" 보존: 방사+접선 빠른 퍼짐 ---
    const ry = y - c.y;
    let ox = rx;
    let oy = ry * 0.35;
    let oz = rz;
    let oLen = Math.hypot(ox, oy, oz) || 1e-6;
    ox /= oLen;
    oy /= oLen;
    oz /= oLen;
    let tx = rz;
    let tz = -rx;
    let tLen = Math.hypot(tx, tz) || 1e-6;
    tx /= tLen;
    tz /= tLen;
    const tangSign = Math.random() < 0.5 ? 1 : -1;
    const mix =
      (SNOW.spreadMix ?? 0.42) + (Math.random() - 0.5) * 0.5;
    const m = Math.max(0.05, Math.min(0.95, mix));
    let dx = ox * (1 - m) + tx * m * tangSign;
    let dy = oy * (1 - m) + (Math.random() - 0.35) * 0.35;
    let dz = oz * (1 - m) + tz * m * tangSign;
    const jitter = SNOW.spreadJitter ?? 0.65;
    dx += (Math.random() - 0.5) * jitter;
    dy += (Math.random() - 0.5) * jitter * 0.55;
    dz += (Math.random() - 0.5) * jitter;
    const dLen = Math.hypot(dx, dy, dz) || 1e-6;
    dx /= dLen;
    dy /= dLen;
    dz /= dLen;
    const j = SNOW.speedJitter ?? 0.4;
    const speed0 =
      (SNOW.speed ?? 2000) * (1 + (Math.random() * 2 - 1) * j);
    vx = dx * speed0;
    vy = dy * speed0;
    vz = dz * speed0;
    if (Math.random() < 0.3) {
      sizePx =
        (SNOW.sizeMin ?? 8) +
        Math.random() *
          Math.max(2, ((SNOW.sizeMax ?? 22) - (SNOW.sizeMin ?? 8)) * 0.35);
    } else {
      sizePx =
        (SNOW.sizeMin ?? 8) +
        Math.random() * ((SNOW.sizeMax ?? 22) - (SNOW.sizeMin ?? 8));
    }
    life =
      (SNOW.lifeMin ?? 0.6) +
      Math.random() * ((SNOW.lifeMax ?? 1.0) - (SNOW.lifeMin ?? 0.6));
  } else if (st.style === "crystal" || st.style === "dust") {
    // d4d3631 dust 움직임 — 접선 방향 (crystal 크기·수명 값은 SNOW)
    const sScale = (SNOW.speed ?? 260) / 180;
    vx = w * rz * sScale + (Math.random() - 0.5) * 40;
    vy = (Math.random() - 0.2) * 50;
    vz = -w * rx * sScale + (Math.random() - 0.5) * 40;
    if (st.style === "crystal") {
      if (Math.random() < 0.3) {
        sizePx =
          (SNOW.sizeMin ?? 8) +
          Math.random() *
            Math.max(2, ((SNOW.sizeMax ?? 22) - (SNOW.sizeMin ?? 8)) * 0.35);
      } else {
        sizePx =
          (SNOW.sizeMin ?? 8) +
          Math.random() * ((SNOW.sizeMax ?? 22) - (SNOW.sizeMin ?? 8));
      }
    } else {
      sizePx =
        (SNOW.sizeMin ?? 5) +
        Math.random() * ((SNOW.sizeMax ?? 12) - (SNOW.sizeMin ?? 5));
    }
    life =
      (SNOW.lifeMin ?? 0.8) +
      Math.random() * ((SNOW.lifeMax ?? 1.3) - (SNOW.lifeMin ?? 0.8));
  } else if (st.style === "clumps") {
    const sScale = (SNOW.speed ?? 200) / 180;
    vx = w * rz * sScale + (Math.random() - 0.5) * 55;
    vy = 40 + Math.random() * 70;
    vz = -w * rx * sScale + (Math.random() - 0.5) * 55;
    sizePx =
      (SNOW.sizeMin ?? 10) +
      Math.random() * ((SNOW.sizeMax ?? 26) - (SNOW.sizeMin ?? 10));
    life =
      (SNOW.lifeMin ?? 0.8) +
      Math.random() * ((SNOW.lifeMax ?? 1.4) - (SNOW.lifeMin ?? 0.8));
  } else {
    const sScale = (SNOW.speed ?? 220) / 180;
    vx = w * rz * sScale + (Math.random() - 0.5) * 40;
    vy = (Math.random() - 0.2) * 50;
    vz = -w * rx * sScale + (Math.random() - 0.5) * 40;
    sizePx =
      (SNOW.sizeMin ?? 5) +
      Math.random() * ((SNOW.sizeMax ?? 12) - (SNOW.sizeMin ?? 5));
    life =
      (SNOW.lifeMin ?? 1.5) +
      Math.random() * ((SNOW.lifeMax ?? 2.5) - (SNOW.lifeMin ?? 1.5));
  }

  const tumble = SNOW.tumble ?? 1.2;
  const crystalTumble = st.style === "crystal";
  const p = {
    x,
    y,
    z,
    vx,
    vy,
    vz,
    size: sizePx,
    life,
    age: 0,
    swayPhase: Math.random() * Math.PI * 2,
    swayPhase2: Math.random() * Math.PI * 2,
    rot: Math.random() * Math.PI * 2,
    rotX: Math.random() * Math.PI * 2,
    rotY: Math.random() * Math.PI * 2,
    rotZ: Math.random() * Math.PI * 2,
    rotSpeed: (Math.random() - 0.5) * 6,
    wx: (Math.random() - 0.5) * (crystalTumble ? 1.6 * tumble : 14),
    wy: (Math.random() - 0.5) * (crystalTumble ? 1.2 * tumble : 10),
    wz: (Math.random() - 0.5) * (crystalTumble ? 1.6 * tumble : 14),
    alpha: 1,
    shrink: 1,
    mesh: null,
  };

  st.particles.push(p);
}

function beginBunnySnowBurst(it) {
  if (snowReducedOff()) {
    clearBunnySnow();
    return;
  }
  const st = ensureBunnySnow();
  clearBunnySnow();
  st.active = true;
  st.age = 0;
  if (st.samplingPerf) st.frameMs = [];
  if (st.style === "crystal" && snowMotionIsBurst()) {
    // --- motion:"burst" 보존: 0.3초 집중 방출 ---
    let n = SNOW.count ?? 17;
    n = Math.max(14, Math.min(20, n));
    st.emitLeft = n;
    st.emitDuration = SNOW.emitDuration ?? 0.3;
    st.burstEmitAcc = 0;
    st.burstLeft = 0;
    st.burstExtraLeft = 0;
  } else if (st.style === "clumps") {
    st.burstLeft = 0;
    st.burstExtraLeft = 0;
    st.emitLeft = 0;
    let n = SNOW.count ?? 9;
    n = Math.max(6, Math.min(12, n));
    for (let i = 0; i < n; i++) spawnSnowParticle(it, 1);
  } else {
    // crystal+dust motion 또는 dust: d4d3631 즉시 80 + burstExtra
    st.emitLeft = 0;
    st.burstLeft = SNOW.burstDuration ?? 0.4;
    st.burstExtraLeft = SNOW.burstExtra ?? 28;
    st.burstEmitAcc = 0;
    const n = SNOW.count ?? 80;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) spawnSnowParticle(it, 1);
    if (st.samplingPerf) {
      st.frameMs.push(performance.now() - t0);
      if (st.frameMs.length > 180) st.frameMs.shift();
    }
  }
}

function syncBunnySnowInstances() {
  const st = bunnySnow;
  if (!st) return;

  // legacy per-mesh crystal (burst 잔여)
  if (st.group && !st.mesh) {
    const baseOp = SNOW.opacity ?? 0.88;
    for (const p of st.particles) {
      if (!p.mesh) continue;
      const s = p.size * (p.shrink ?? 1);
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.scale.set(s, s, s);
      st.euler.set(p.rotX, p.rotY, p.rotZ, "XYZ");
      p.mesh.quaternion.setFromEuler(st.euler);
      p.mesh.material.opacity = baseOp * Math.max(0, p.alpha);
      p.mesh.visible = p.alpha > 0.02;
    }
    return;
  }

  const { mesh, dummy, particles } = st;
  if (!mesh) return;
  const n = Math.min(particles.length, st.maxN);
  mesh.count = n;
  const camQ = camera?.quaternion;
  const col = st.color;
  for (let i = 0; i < n; i++) {
    const p = particles[i];
    const a = Math.max(0, Math.min(1, p.alpha));
    const shrink = p.shrink != null ? p.shrink : 0.65 + 0.35 * a;
    const s = p.size * shrink;
    dummy.position.set(p.x, p.y, p.z);
    dummy.scale.set(s, s, s);
    if (st.style === "crystal" || st.style === "clumps") {
      st.euler.set(p.rotX, p.rotY, p.rotZ, "XYZ");
      dummy.quaternion.setFromEuler(st.euler);
    } else if (camQ) {
      dummy.quaternion.copy(camQ);
    } else {
      dummy.rotation.set(0, 0, 0);
    }
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (mesh.instanceColor) {
      const b = 0.55 + 0.45 * a;
      mesh.instanceColor.setXYZ(i, col.r * b, col.g * b, col.b * b);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

/** @returns {boolean} 입자 남음 */
function stepBunnySnow(dt) {
  if (snowReducedOff()) {
    if (bunnySnow?.particles?.length) clearBunnySnow();
    return false;
  }
  const st = bunnySnow;
  if (!st?.active && !(st?.particles?.length > 0)) return false;

  const t0 = performance.now();
  st.age += dt;
  const it = objectSpin?.byName?.[SNOW.target || "bunnyCover"];

  // crystal+burst 보존: emitDuration 안 집중 방출
  if (
    st.style === "crystal" &&
    snowMotionIsBurst() &&
    st.emitLeft > 0 &&
    it
  ) {
    const span = Math.max(1e-6, st.emitDuration || SNOW.emitDuration || 0.3);
    const nTarget = Math.max(14, Math.min(20, SNOW.count ?? 17));
    const steady = nTarget / span;
    st.burstEmitAcc = (st.burstEmitAcc || 0) + steady * dt;
    let emit = Math.floor(st.burstEmitAcc);
    st.burstEmitAcc -= emit;
    emit = Math.min(st.emitLeft, emit);
    if (st.age >= span - 1e-4) emit = st.emitLeft;
    for (let i = 0; i < emit; i++) {
      spawnSnowParticle(it, 1);
      st.emitLeft--;
    }
  }

  // dust 움직임(crystal 포함): burstDuration 동안 추가 생성
  const dustBurst =
    (st.style === "dust" ||
      (st.style === "crystal" && !snowMotionIsBurst())) &&
    st.burstLeft > 0 &&
    st.burstExtraLeft > 0 &&
    it;
  if (dustBurst) {
    const span = Math.max(1e-6, SNOW.burstDuration ?? 0.4);
    const rate = (SNOW.burstExtra ?? 28) / span;
    st.burstEmitAcc = (st.burstEmitAcc || 0) + rate * dt;
    let emit = Math.floor(st.burstEmitAcc);
    st.burstEmitAcc -= emit;
    emit = Math.min(st.burstExtraLeft, emit);
    for (let i = 0; i < emit; i++) {
      spawnSnowParticle(it, 0.85);
      st.burstExtraLeft--;
    }
  }
  st.burstLeft = Math.max(0, st.burstLeft - dt);

  const useDustPhys =
    st.style === "dust" ||
    (st.style === "crystal" && !snowMotionIsBurst());
  const drag =
    SNOW.drag ??
    (useDustPhys ? 2.8 : st.style === "clumps" ? 1.6 : 7.8);
  const grav =
    SNOW.gravity ??
    (useDustPhys ? 110 : st.style === "clumps" ? 320 : 16);
  const swayAmp =
    st.style === "clumps"
      ? 0
      : SNOW.sway ?? (useDustPhys ? 22 : 5);
  const swayFreq = SNOW.swayFreq ?? (useDustPhys ? 2.2 : 2.4);
  const damp = Math.exp(-drag * dt);
  const tumbleDamp = Math.exp(-(SNOW.tumbleDrag ?? 0.8) * dt);
  const fadeStart = SNOW.fadeStart ?? 0.6;

  for (let i = st.particles.length - 1; i >= 0; i--) {
    const p = st.particles[i];
    p.age += dt;
    p.vx *= damp;
    p.vz *= damp;
    p.vy = p.vy * damp - grav * dt;
    let sway = 0;
    if (swayAmp > 0) {
      const fade = 1 - Math.min(1, p.age / p.life);
      if (useDustPhys) {
        // d4d3631: 단일 사인 스웨이
        sway =
          Math.sin(p.age * swayFreq * Math.PI * 2 + p.swayPhase) *
          swayAmp *
          dt *
          fade;
      } else {
        sway =
          Math.sin(p.age * swayFreq * Math.PI * 2 + p.swayPhase) *
            swayAmp *
            dt *
            fade +
          Math.sin(p.age * swayFreq * 1.7 * Math.PI * 2 + p.swayPhase2) *
            swayAmp *
            0.45 *
            dt *
            fade;
      }
    }
    p.x += p.vx * dt + sway;
    p.y += p.vy * dt;
    p.z += p.vz * dt;

    if (st.style === "crystal" && snowMotionIsBurst()) {
      // --- burst 페이드 보존 ---
      p.rotX += p.wx * dt;
      p.rotY += p.wy * dt;
      p.rotZ += p.wz * dt;
      p.wx *= tumbleDamp;
      p.wy *= tumbleDamp;
      p.wz *= tumbleDamp;
      const u = p.age / p.life;
      if (u < fadeStart) {
        p.alpha = 1;
        p.shrink = 1;
      } else {
        const t = (u - fadeStart) / Math.max(1e-6, 1 - fadeStart);
        p.alpha = Math.max(0, 1 - t);
        p.shrink = Math.max(0.15, 1 - t * 0.55);
      }
      if (p.age >= p.life || p.alpha <= 0.02) {
        if (p.mesh) {
          p.mesh.parent?.remove(p.mesh);
          p.mesh.geometry?.dispose?.();
          if (p.mesh.material && p.mesh.material !== st.sharedMat) {
            p.mesh.material.dispose?.();
          }
          p.mesh = null;
        }
        st.particles.splice(i, 1);
      }
    } else if (st.style === "crystal") {
      // dust 움직임 + 느린 뒤집힘 — 후반 40%만 페이드+축소
      p.rotX += p.wx * dt;
      p.rotY += p.wy * dt;
      p.rotZ += p.wz * dt;
      p.wx *= tumbleDamp;
      p.wy *= tumbleDamp;
      p.wz *= tumbleDamp;
      const u = p.age / p.life;
      if (u < fadeStart) {
        p.alpha = 1;
        p.shrink = 1;
      } else {
        const t = (u - fadeStart) / Math.max(1e-6, 1 - fadeStart);
        p.alpha = Math.max(0, 1 - t);
        p.shrink = Math.max(0.2, 1 - t * 0.5);
      }
      if (p.age >= p.life || p.alpha <= 0.01) st.particles.splice(i, 1);
    } else if (st.style === "clumps") {
      p.rotX += p.wx * dt;
      p.rotY += p.wy * dt;
      p.rotZ += p.wz * dt;
      p.wx *= Math.exp(-0.8 * dt);
      p.wy *= Math.exp(-0.8 * dt);
      p.wz *= Math.exp(-0.8 * dt);
      const u = p.age / p.life;
      p.shrink = u < 0.45 ? 1 : Math.max(0, 1 - (u - 0.45) / 0.55);
      p.alpha = p.shrink;
      if (p.age >= p.life || p.shrink <= 0.02) st.particles.splice(i, 1);
    } else {
      p.rot += p.rotSpeed * dt;
      const u = p.age / p.life;
      p.alpha = u < 0.7 ? 1 : Math.max(0, 1 - (u - 0.7) / 0.3);
      p.shrink = 0.65 + 0.35 * p.alpha;
      if (p.age >= p.life || p.alpha <= 0.01) st.particles.splice(i, 1);
    }
  }

  if (!st.particles.length && st.emitLeft <= 0) {
    st.active = false;
    if (st.mesh) st.mesh.count = 0;
  } else {
    st.active = true;
    syncBunnySnowInstances();
  }

  if (st.samplingPerf) {
    st.frameMs.push(performance.now() - t0);
    if (st.frameMs.length > 180) st.frameMs.shift();
  }
  return st.particles.length > 0 || st.emitLeft > 0;
}

/**
 * 캡처용: bunnyCover 스핀+눈을 tSec까지 시뮬(고정 dt).
 */
function seekHandPopSpin(tSec = 0.2, opts = {}) {
  if (!objectSpin) initObjectSpin();
  if (!objectFloat) initObjectFloat();
  const st = ensureHandPop();
  if (!st.material) {
    return { ok: false, reason: "texture-loading", hasTexture: false };
  }
  stepObjectFloat(opts.tFloat != null ? Number(opts.tFloat) : 0);
  for (const other of Object.values(objectSpin.byName)) {
    if (other.spinning || other.locked) finishSpin(other);
  }
  clearHandPopParticles();
  const name = HAND_POP.target || "hand";
  const it = objectSpin.byName[name];
  if (!it) return { ok: false, reason: "no hand" };
  it.cooldownUntil = 0;
  it.spinning = true;
  it.progress = 0;
  it.locked = false;
  beginHandPopBurst(it);
  const dt = 1 / 60;
  let t = 0;
  const target = Math.max(0, Number(tSec) || 0);
  if (st.samplingPerf) st.frameMs = [];
  while (t < target - 1e-9) {
    const step = Math.min(dt, target - t);
    stepObjectSpin(step);
    stepHandPop(step);
    t += step;
  }
  refreshScreenReflForFloat();
  syncGlassSceneReflectUniforms();
  renderOnce();
  const ms = st.frameMs || [];
  const sorted = ms.slice().sort((a, b) => a - b);
  return {
    ok: true,
    tSec: +target.toFixed(3),
    spinProgress: +it.progress.toFixed(4),
    particleCount: handPop?.particles?.length ?? 0,
    emitLeft: handPop?.emitLeft ?? 0,
    config: { ...HAND_POP },
    frameMsMedian:
      sorted.length > 0
        ? +sorted[Math.floor(sorted.length / 2)].toFixed(3)
        : null,
    frameMsP90:
      sorted.length > 0
        ? +sorted[Math.floor(sorted.length * 0.9)].toFixed(3)
        : null,
  };
}

function seekBunnySpinSnow(tSec = 0.2, opts = {}) {
  if (!objectSpin) initObjectSpin();
  if (!objectFloat) initObjectFloat();
  stepObjectFloat(opts.tFloat != null ? Number(opts.tFloat) : 0);
  for (const other of Object.values(objectSpin.byName)) {
    if (other.spinning || other.locked) finishSpin(other);
  }
  clearBunnySnow();
  const name = SNOW.target || "bunnyCover";
  const it = objectSpin.byName[name];
  if (!it) return { ok: false, reason: "no bunny" };
  it.cooldownUntil = 0;
  it.spinning = true;
  it.progress = 0;
  it.locked = false;
  beginBunnySnowBurst(it);
  const dt = 1 / 60;
  let t = 0;
  const target = Math.max(0, Number(tSec) || 0);
  const samples = [];
  while (t < target - 1e-9) {
    const step = Math.min(dt, target - t);
    stepObjectSpin(step);
    stepBunnySnow(step);
    t += step;
    if (opts.sampleFrame) samples.push(step * 1000);
  }
  refreshScreenReflForFloat();
  syncGlassSceneReflectUniforms();
  renderOnce();
  return {
    ok: true,
    tSec: +target.toFixed(3),
    spinProgress: +it.progress.toFixed(4),
    particleCount: bunnySnow?.particles?.length ?? 0,
    snowStyle: SNOW.snowStyle || "crystal",
    emitLeft: bunnySnow?.emitLeft ?? 0,
    reducedMotion: snowReducedOff(),
  };
}

/* ------------------------------------------------------------------ */
/* 통합 호버 판정: AABB 1차 거르기 + 비가시 형상 프록시 + rAF 1회     */
/* shape: ConvexGeometry / SimplifyModifier·복셀 (three@0.170)         */
/* ?hoverProxy=box 로 예전 AABB 박스 프록시 비교 가능                  */
/* ------------------------------------------------------------------ */

const HOVER_OCCLUDER_NAMES = [
  "coffee",
  "cucumberNo",
  "laptop",
  "laugh",
  "beer",
];

/** 오목·분기 실루엣 — 볼록 껍질 대신 저폴리/복셀 */
const HOVER_CONCAVE_NAMES = new Set(["hand", "natori", "bunnyCover"]);
const HOVER_CONVEX_SAMPLE_MAX = 768;
const HOVER_VOXEL_SAMPLE_MAX = 12000;
const HOVER_SIMPLIFY_MAX_TRIS = 24000;
const HOVER_SIMPLIFY_TARGET_TRIS = 1600;
const HOVER_VOXEL_GRID = 14;

function getHoverProxyMode() {
  try {
    const q = new URLSearchParams(window.location.search).get("hoverProxy");
    if (q === "box") return "box";
  } catch (_) {
    /* ignore */
  }
  return "shape";
}

function makeHitProxyMaterial() {
  return new THREE.MeshBasicMaterial({
    visible: false,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

function forEachHoverSourceMesh(root, sampleRoot, fn) {
  const scope = sampleRoot || root;
  scope.traverse((o) => {
    if (o.userData?.hitProxy) return;
    if (!(o.isMesh || o.isSkinnedMesh)) return;
    if (!o.geometry?.attributes?.position) return;
    fn(o);
  });
}

/** 루트 로컬 정점 샘플 (스키닝 미적용 = 바인드/정적 지오메트리) */
function sampleRootLocalPoints(root, maxSamples, sampleRoot = null) {
  root.updateMatrixWorld(true);
  if (sampleRoot && sampleRoot !== root) sampleRoot.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const v = new THREE.Vector3();
  const all = [];
  forEachHoverSourceMesh(root, sampleRoot, (mesh) => {
    const pos = mesh.geometry.attributes.position;
    const mw = mesh.matrixWorld;
    const stride = Math.max(1, Math.floor(pos.count / Math.max(1, maxSamples)));
    for (let i = 0; i < pos.count; i += stride) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mw).applyMatrix4(inv);
      all.push(v.x, v.y, v.z);
    }
  });
  if (!all.length) return [];
  const pts = [];
  const total = all.length / 3;
  if (total <= maxSamples) {
    for (let i = 0; i < total; i++) {
      pts.push(new THREE.Vector3(all[i * 3], all[i * 3 + 1], all[i * 3 + 2]));
    }
    return pts;
  }
  const step = total / maxSamples;
  for (let i = 0; i < maxSamples; i++) {
    const idx = Math.min(total - 1, Math.floor(i * step));
    pts.push(
      new THREE.Vector3(all[idx * 3], all[idx * 3 + 1], all[idx * 3 + 2])
    );
  }
  return pts;
}

function countGeometryTris(geo) {
  if (!geo?.attributes?.position) return 0;
  const idx = geo.getIndex();
  return idx ? idx.count / 3 : geo.attributes.position.count / 3;
}

/** 소스 메시 → 루트 로컬 position-only 병합 */
function mergeMeshesToRootLocal(root, sampleRoot = null) {
  root.updateMatrixWorld(true);
  if (sampleRoot && sampleRoot !== root) sampleRoot.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const geos = [];
  forEachHoverSourceMesh(root, sampleRoot, (mesh) => {
    const src = mesh.geometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", src.attributes.position.clone());
    if (src.index) g.setIndex(src.index.clone());
    else g.setIndex(null);
    const m = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
    g.applyMatrix4(m);
    geos.push(g);
  });
  if (!geos.length) return null;
  let merged = null;
  try {
    merged = mergeGeometries(geos, false);
  } catch (_) {
    merged = geos[0];
    geos[0] = null;
  }
  for (const g of geos) g?.dispose?.();
  return merged;
}

function buildConvexProxyGeometry(points) {
  if (!points || points.length < 4) return null;
  // 중복·거의 동일 점 제거
  const uniq = [];
  const seen = new Set();
  const q = 1e4;
  for (const p of points) {
    const key =
      Math.round(p.x * q) + "," + Math.round(p.y * q) + "," + Math.round(p.z * q);
    if (seen.has(key)) continue;
    seen.add(key);
    uniq.push(p);
  }
  if (uniq.length < 4) return null;
  try {
    const geo = new ConvexGeometry(uniq);
    if (countGeometryTris(geo) < 1) {
      geo.dispose();
      return null;
    }
    return geo;
  } catch (err) {
    console.warn("ConvexGeometry failed", err);
    return null;
  }
}

/** 점 클라우드 → 점유 복셀 박스 병합 (고폴리 오목 실루엣용, 솔리드) */
function buildVoxelProxyGeometry(points, gridRes = HOVER_VOXEL_GRID) {
  if (!points?.length) return null;
  const box = new THREE.Box3().setFromPoints(points);
  if (box.isEmpty()) return null;
  const size = new THREE.Vector3();
  box.getSize(size);
  const pad = 1e-5;
  const nx = gridRes;
  const ny = gridRes;
  const nz = gridRes;
  const occupied = new Uint8Array(nx * ny * nz);
  const invX = nx / Math.max(size.x, pad);
  const invY = ny / Math.max(size.y, pad);
  const invZ = nz / Math.max(size.z, pad);
  for (const p of points) {
    const ix = THREE.MathUtils.clamp(
      Math.floor((p.x - box.min.x) * invX),
      0,
      nx - 1
    );
    const iy = THREE.MathUtils.clamp(
      Math.floor((p.y - box.min.y) * invY),
      0,
      ny - 1
    );
    const iz = THREE.MathUtils.clamp(
      Math.floor((p.z - box.min.z) * invZ),
      0,
      nz - 1
    );
    occupied[ix + iy * nx + iz * nx * ny] = 1;
  }
  const cellW = size.x / nx;
  const cellH = size.y / ny;
  const cellD = size.z / nz;
  const geos = [];
  for (let iz = 0; iz < nz; iz++) {
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        if (!occupied[ix + iy * nx + iz * nx * ny]) continue;
        const g = new THREE.BoxGeometry(
          Math.max(1e-4, cellW * 1.06),
          Math.max(1e-4, cellH * 1.06),
          Math.max(1e-4, cellD * 1.06)
        );
        g.translate(
          box.min.x + (ix + 0.5) * cellW,
          box.min.y + (iy + 0.5) * cellH,
          box.min.z + (iz + 0.5) * cellD
        );
        geos.push(g);
      }
    }
  }
  if (!geos.length) return null;
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  return merged;
}

function simplifyGeometryToTarget(geo, targetTris = HOVER_SIMPLIFY_TARGET_TRIS) {
  if (!geo) return null;
  const tris = countGeometryTris(geo);
  if (tris <= targetTris * 1.15) return geo;
  const posCount = geo.attributes.position.count;
  const targetVerts = Math.max(
    80,
    Math.min(posCount - 4, Math.floor(targetTris * 0.7))
  );
  const removeCount = posCount - targetVerts;
  if (removeCount < 4) return geo;
  try {
    const modifier = new SimplifyModifier();
    const out = modifier.modify(geo, removeCount);
    geo.dispose?.();
    return out;
  } catch (err) {
    console.warn("SimplifyModifier failed", err);
    return geo;
  }
}

/**
 * 형상 프록시 지오메트리 (루트 로컬, position at origin).
 * concave → Simplify(저폴리) 또는 복셀 / 그 외 → ConvexGeometry
 */
function buildShapeProxyGeometry(root, name, opts = {}) {
  const forceConvex = !!opts.forceConvex;
  const sampleRoot = opts.sampleRoot || null;
  const concave = !forceConvex && HOVER_CONCAVE_NAMES.has(name);

  if (concave) {
    const merged = mergeMeshesToRootLocal(root, sampleRoot);
    const tris = countGeometryTris(merged);
    // 이미 1~수천만 이하: 원본(또는 약한 단순화) 유지 — 복셀 구멍 방지
    if (merged && tris > 0 && tris <= HOVER_SIMPLIFY_MAX_TRIS) {
      if (tris <= HOVER_SIMPLIFY_TARGET_TRIS * 2.5) {
        return { geometry: merged, kind: "mesh" };
      }
      const simplified = simplifyGeometryToTarget(
        merged,
        HOVER_SIMPLIFY_TARGET_TRIS
      );
      if (simplified && countGeometryTris(simplified) > 0) {
        return { geometry: simplified, kind: "simplify" };
      }
      // 단순화 실패 시 원본이 허용 범위면 그대로
      if (tris <= HOVER_SIMPLIFY_MAX_TRIS) {
        return { geometry: merged, kind: "mesh" };
      }
    } else {
      merged?.dispose?.();
    }
    // 고폴리(손·토끼커버): 점유 복셀 솔리드 근사
    const pts = sampleRootLocalPoints(
      root,
      HOVER_VOXEL_SAMPLE_MAX,
      sampleRoot
    );
    const voxel = buildVoxelProxyGeometry(pts, HOVER_VOXEL_GRID);
    if (voxel) return { geometry: voxel, kind: "voxel" };
    const convexFallback = buildConvexProxyGeometry(
      sampleRootLocalPoints(root, HOVER_CONVEX_SAMPLE_MAX, sampleRoot)
    );
    if (convexFallback) return { geometry: convexFallback, kind: "convex" };
    return null;
  }

  const pts = sampleRootLocalPoints(
    root,
    HOVER_CONVEX_SAMPLE_MAX,
    sampleRoot
  );
  const convex = buildConvexProxyGeometry(pts);
  if (convex) return { geometry: convex, kind: "convex" };
  return null;
}

function buildBoxProxyGeometry(root, inflate = 1) {
  root.updateMatrixWorld(true);
  const hidden = [];
  root.traverse((o) => {
    if (o.userData?.hitProxy && o.visible) {
      hidden.push(o);
      o.visible = false;
    }
  });
  const worldBox = new THREE.Box3().setFromObject(root);
  for (const o of hidden) o.visible = true;
  if (worldBox.isEmpty()) return null;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  worldBox.getSize(size);
  worldBox.getCenter(center);
  const localCenter = root.worldToLocal(center.clone());
  const sx = Math.max(1e-3, Math.abs(root.scale.x) || 1);
  const sy = Math.max(1e-3, Math.abs(root.scale.y) || 1);
  const sz = Math.max(1e-3, Math.abs(root.scale.z) || 1);
  const localSize = new THREE.Vector3(
    (size.x / sx) * inflate,
    (size.y / sy) * inflate,
    (size.z / sz) * inflate
  );
  const geometry = new THREE.BoxGeometry(
    Math.max(1e-3, localSize.x),
    Math.max(1e-3, localSize.y),
    Math.max(1e-3, localSize.z)
  );
  geometry.translate(localCenter.x, localCenter.y, localCenter.z);
  return { geometry, localCenter, localSize, kind: "box" };
}

function localBoxFromProxyGeometry(geometry, inflate = 1.02) {
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox.clone();
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  bb.getSize(size);
  bb.getCenter(center);
  size.multiplyScalar(inflate);
  return new THREE.Box3().setFromCenterAndSize(center, size);
}

/**
 * 로드 시 1회: 형상 프록시 + 로컬 AABB(1차 거르기).
 * 이후 판정은 matrixWorld만 사용 (setFromObject 반복 금지).
 */
function attachLocalHitProxy(root, name, role, inflate = 1) {
  if (!root) return null;
  const existing = root.getObjectByName(`hitProxy_${name}`);
  if (existing) {
    existing.geometry?.dispose?.();
    root.remove(existing);
  }
  // 츄츄: 바인드 자세 볼록 껍질
  if (name === "chuchu" && chuchuAnim?.wrap && chuchuAnim?.modelRoot) {
    const hp = buildChuchuHitProxy(
      chuchuAnim.wrap,
      chuchuAnim.modelRoot,
      chuchuAnim.binds,
      chuchuAnim.animOrient,
      inflate
    );
    chuchuAnim.hitProxy = hp;
    chuchuAnim.hitTargets = hp ? [hp] : chuchuAnim.meshes;
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    const worldBox = new THREE.Box3().setFromObject(hp);
    const lb = worldBox.clone().applyMatrix4(inv);
    // 1차 거르기용으로 약간 팽창
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    lb.getSize(size);
    lb.getCenter(center);
    size.multiplyScalar(1.02);
    const localBox = new THREE.Box3().setFromCenterAndSize(center, size);
    return {
      proxy: hp,
      localBox,
      root,
      name,
      role,
      proxyKind: hp.userData.proxyKind || "convex",
    };
  }

  root.updateMatrixWorld(true);
  const mode = getHoverProxyMode();
  let geometry = null;
  let proxyKind = "box";
  if (mode === "shape") {
    const built = buildShapeProxyGeometry(root, name);
    geometry = built?.geometry || null;
    proxyKind = built?.kind || "shape";
  }
  if (!geometry) {
    const boxBuilt = buildBoxProxyGeometry(root, inflate);
    if (!boxBuilt) return null;
    geometry = boxBuilt.geometry;
    proxyKind = "box";
  }

  const proxy = new THREE.Mesh(geometry, makeHitProxyMaterial());
  proxy.name = `hitProxy_${name}`;
  proxy.userData.hitProxy = true;
  proxy.userData.hoverName = name;
  proxy.userData.hoverRole = role;
  proxy.userData.proxyKind = proxyKind;
  proxy.frustumCulled = false;
  root.add(proxy);

  const localBox = localBoxFromProxyGeometry(geometry, 1.02);
  return { proxy, localBox, root, name, role, proxyKind };
}

function attachSphereHitProxy(root, name, role) {
  if (!root) return null;
  const existing = root.getObjectByName(`hitProxy_${name}`);
  if (existing) root.remove(existing);
  root.updateMatrixWorld(true);
  const sphere = new THREE.Sphere();
  const box = new THREE.Box3().setFromObject(root);
  box.getBoundingSphere(sphere);
  const localCenter = root.worldToLocal(sphere.center.clone());
  const scale = Math.max(
    Math.abs(root.scale.x),
    Math.abs(root.scale.y),
    Math.abs(root.scale.z),
    1e-3
  );
  const localR = sphere.radius / scale;
  const proxy = new THREE.Mesh(
    new THREE.SphereGeometry(Math.max(1e-3, localR), 8, 6),
    makeHitProxyMaterial()
  );
  proxy.name = `hitProxy_${name}`;
  proxy.userData.hitProxy = true;
  proxy.userData.hoverName = name;
  proxy.userData.hoverRole = role;
  proxy.frustumCulled = false;
  proxy.position.copy(localCenter);
  root.add(proxy);
  const localBox = new THREE.Box3().setFromCenterAndSize(
    localCenter.clone(),
    new THREE.Vector3(localR * 2, localR * 2, localR * 2)
  );
  return { proxy, localBox, root, name, role };
}

function ensureHoverPick() {
  if (hoverPick?.built) return hoverPick;
  const entries = [];
  const spinNames = SPIN.targets || [];
  for (const name of spinNames) {
    const root = findSceneObject(name);
    const e = attachLocalHitProxy(root, name, "spin", 1.02);
    if (e) entries.push(e);
  }
  const chuRoot = findSceneObject("chuchu");
  const chu = attachLocalHitProxy(chuRoot, "chuchu", "chuchu", 0.92);
  if (chu) entries.push(chu);

  for (const name of HOVER_OCCLUDER_NAMES) {
    const root = findSceneObject(name);
    const e = attachLocalHitProxy(root, name, "occlude", 1.0);
    if (e) entries.push(e);
  }
  if (glassEyesRoot) {
    const e = attachSphereHitProxy(glassEyesRoot, "glassEyes", "occlude");
    if (e) entries.push(e);
  }
  if (pupilsGroup) {
    const e = attachSphereHitProxy(pupilsGroup, "pupilsGroup", "occlude");
    if (e) entries.push(e);
  }

  const mode = getHoverProxyMode() === "box" ? "box-proxy" : "shape-proxy";
  const kinds = entries.map((e) => `${e.name}:${e.proxyKind || "?"}`).join(",");
  hoverPick = {
    built: true,
    entries,
    raycaster: new THREE.Raycaster(),
    ndc: new THREE.Vector2(),
    worldBox: new THREE.Box3(),
    pending: null,
    lastX: -1e9,
    lastY: -1e9,
    rafScheduled: false,
    pickMs: [],
    frameMsWhileMove: [],
    movingUntil: 0,
    lastResult: null,
    mode,
  };
  loadReport.notes.push(
    `hoverPick: entries=${entries.length} mode=${mode} kinds=[${kinds}] rAF-throttle`
  );
  return hoverPick;
}

/**
 * 스핀·츄츄·가림을 한 번의 프록시 레이캐스트로.
 * 가장 가까운 히트 우선 (앞 오브젝트).
 */
function pickHoverUnified(clientX, clientY) {
  ensureHoverPick();
  const hp = hoverPick;
  if (!camera || !canvas || !hp?.entries?.length) {
    return { spin: null, chuchu: false, occluder: null, name: null };
  }
  const t0 = performance.now();
  const rect = canvas.getBoundingClientRect();
  if (!(rect.width > 1 && rect.height > 1)) {
    return { spin: null, chuchu: false, occluder: null, name: null };
  }
  const x = ((clientX - rect.left) / rect.width) * 2 - 1;
  const y = -((clientY - rect.top) / rect.height) * 2 + 1;
  hp.ndc.set(x, y);
  const raycaster = hp.raycaster;
  raycaster.setFromCamera(hp.ndc, camera);
  raycaster.layers.enable(0);
  raycaster.layers.enable(1);
  raycaster.layers.enable(2);

  const proxies = [];
  for (const e of hp.entries) {
    if (!e.root?.visible || !e.proxy) continue;
    // INSERT·숨김·respawn 대기 오브제는 호버·드래그 히트 제외
    if (e.name && isInsertObjectUnavailable(e.name)) continue;
    // matrixWorld는 렌더 루프가 갱신 — setFromObject 금지
    hp.worldBox.copy(e.localBox).applyMatrix4(e.root.matrixWorld);
    if (!raycaster.ray.intersectsBox(hp.worldBox)) continue;
    proxies.push(e.proxy);
  }

  let result = { spin: null, chuchu: false, occluder: null, name: null };
  if (proxies.length) {
    const hits = raycaster.intersectObjects(proxies, false);
    if (hits.length) {
      const obj = hits[0].object;
      const name = obj.userData.hoverName || null;
      const role = obj.userData.hoverRole || null;
      result.name = name;
      if (role === "spin" && SPIN.enabled !== false) {
        result.spin = name;
      } else if (role === "chuchu") {
        result.chuchu = true;
      } else if (role === "occlude") {
        result.occluder = name;
      }
    }
  }

  const dt = performance.now() - t0;
  hp.pickMs.push(dt);
  if (hp.pickMs.length > 120) hp.pickMs.shift();
  hp.lastResult = result;
  return result;
}

function pickSpinTarget(clientX, clientY) {
  return pickHoverUnified(clientX, clientY).spin;
}

function pickChuchuHover(clientX, clientY) {
  return pickHoverUnified(clientX, clientY).chuchu;
}

function applyHoverPickResult(clientX, clientY) {
  if (hoverReactionsFrozen()) {
    if (canvas && objectDrag?.active) canvas.style.cursor = "grabbing";
    return { spin: null, chuchu: false, occluder: null, name: null };
  }
  const hit = pickHoverUnified(clientX, clientY);
  if (objectSpin) {
    objectSpin.pointerOnTarget = !!hit.spin;
    if (hit.spin && hit.spin !== objectSpin.lastHover) {
      startObjectSpin(hit.spin);
    }
    objectSpin.lastHover = hit.spin;
  }
  if (hit.chuchu) {
    if (chuchuAnim && !chuchuAnim.pointerOn) {
      chuchuAnim.pointerOn = true;
      tryStartChuchuAnim();
    }
  } else if (chuchuAnim) {
    chuchuAnim.pointerOn = false;
  }
  if (canvas) {
    canvas.style.cursor = hit.spin || hit.chuchu ? "pointer" : "";
  }
  return hit;
}

function clearHoverPick() {
  if (objectSpin) {
    objectSpin.lastHover = null;
    objectSpin.pointerOnTarget = false;
  }
  if (chuchuAnim) chuchuAnim.pointerOn = false;
  if (canvas) canvas.style.cursor = "";
}

/** pointermove: 좌표만. 2px 미만 생략. 판정은 rAF/프레임당 1회. */
function queueHoverPointer(clientX, clientY, active) {
  ensureHoverPick();
  const hp = hoverPick;
  if (!active) {
    hp.pending = { active: false };
    scheduleHoverFlush();
    return;
  }
  const dx = clientX - hp.lastX;
  const dy = clientY - hp.lastY;
  if (hp.pending?.active && dx * dx + dy * dy < 4) return;
  hp.pending = { clientX, clientY, active: true };
  scheduleHoverFlush();
}

function scheduleHoverFlush() {
  const hp = hoverPick;
  if (!hp || hp.rafScheduled) return;
  hp.rafScheduled = true;
  requestAnimationFrame(() => {
    hp.rafScheduled = false;
    flushHoverPick();
  });
}

function flushHoverPick() {
  const hp = hoverPick;
  if (!hp) return;
  const p = hp.pending;
  if (!p) return;
  hp.pending = null;
  if (!p.active) {
    clearHoverPick();
    return;
  }
  hp.lastX = p.clientX;
  hp.lastY = p.clientY;
  hp.movingUntil = performance.now() + 120;
  applyHoverPickResult(p.clientX, p.clientY);
}

function onSpinPointer(clientX, clientY, active) {
  // 호환: 즉시 판정이 필요하면 직접, 기본은 queue
  if (!active) {
    queueHoverPointer(0, 0, false);
    return;
  }
  queueHoverPointer(clientX, clientY, true);
}

function initSpinPointerControls() {
  if (!objectSpin) initObjectSpin();
  ensureHoverPick();
  if (objectSpin.listenersOn) return;
  objectSpin.listenersOn = true;
  const onMove = (e) => queueHoverPointer(e.clientX, e.clientY, true);
  const onLeave = () => queueHoverPointer(0, 0, false);
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("blur", onLeave);
  document.addEventListener("mouseleave", onLeave);
  canvas?.addEventListener(
    "pointerdown",
    (e) => {
      const hit = pickHoverUnified(e.clientX, e.clientY);
      if (hit.spin || hit.chuchu) e.preventDefault();
    },
    { passive: false }
  );
}

/** @returns {boolean} 아직 도는 중이면 true */
function stepObjectSpin(dt) {
  if (!objectSpin?.byName) return false;
  let any = false;
  const now = performance.now();
  for (const it of Object.values(objectSpin.byName)) {
    // float가 rot Z를 매 프레임 덮어씀 — 스핀 Y/스케일은 float 이후에 적용
    if (it.locked) {
      any = true;
      applySpinVisual(it, it.lockAngle, spinCfgFor(it.name).squash);
      continue;
    }
    if (!it.spinning) {
      // 드래그 중이면 spin이 배율·회전을 덮지 않음
      if (
        objectDrag &&
        objectDrag.name === it.name &&
        (objectDrag.active || objectDrag.returning)
      ) {
        continue;
      }
      if (objectInsert && objectInsert.name === it.name) {
        continue;
      }
      if (it.obj && it.restRot) {
        it.obj.rotation.x = it.restRot.x;
        it.obj.rotation.y = it.restRot.y;
        it.obj.scale.copy(it.restScale);
      }
      continue;
    }
    any = true;
    const cfg = spinCfgFor(it.name);
    const dur = Math.max(0.05, cfg.duration);
    it.progress = Math.min(1, it.progress + dt / dur);
    const ang = spinAngleAt(it.progress, cfg.overshoot);
    applySpinVisual(it, ang, cfg.squash);
    if (it.progress >= 1 - 1e-6) {
      finishSpin(it);
    }
  }
  return any;
}

/**
 * 캡처용: progress 0..1 고정 (0.25=90°, 0.5=180°). spinning 종료 상태로 두지 않음.
 */
function setObjectSpinProgress(name, progress = 0, opts = {}) {
  if (!objectSpin) initObjectSpin();
  if (!objectFloat) initObjectFloat();
  const tSec = opts.tSec != null ? Number(opts.tSec) : 0;
  stepObjectFloat(tSec);
  for (const other of Object.values(objectSpin.byName)) {
    if (other.name !== name && other.spinning) finishSpin(other);
  }
  const it = objectSpin.byName[name];
  if (!it) return { ok: false, reason: "unknown " + name };
  const cfg = spinCfgFor(name);
  let ang;
  let p;
  if (opts.angleDeg != null) {
    ang = ((Number(opts.angleDeg) || 0) * Math.PI) / 180;
    p =
      (((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
  } else {
    p = Math.min(1, Math.max(0, Number(progress) || 0));
    ang = spinAngleAt(p, cfg.overshoot);
  }
  it.progress = p;
  const unlock = opts.unlock === true || Number(opts.angleDeg) === 0 || p <= 0;
  if (unlock && (opts.angleDeg == null || Number(opts.angleDeg) === 0)) {
    it.locked = false;
    it.lockAngle = 0;
    finishSpin(it);
    it.cooldownUntil = 0;
  } else {
    it.spinning = false;
    it.locked = true;
    it.lockAngle = ang;
    applySpinVisual(it, ang, cfg.squash);
  }
  refreshScreenReflForFloat();
  syncGlassSceneReflectUniforms();
  renderOnce();
  return {
    ok: true,
    name,
    progress: +p.toFixed(4),
    angleDeg: +((ang * 180) / Math.PI).toFixed(1),
    rot: [
      +it.obj.rotation.x.toFixed(4),
      +it.obj.rotation.y.toFixed(4),
      +it.obj.rotation.z.toFixed(4),
    ],
    restRot: [
      +it.restRot.x.toFixed(4),
      +it.restRot.y.toFixed(4),
      +it.restRot.z.toFixed(4),
    ],
  };
}

/** rim 화면 RT만 갱신 — Cube/PMREM 재캡처 금지 */
function refreshScreenReflForFloat() {
  if (FLOAT.refreshScreenRt === false) return 0;
  if (preferReducedMotion || isFloatReducedMotion()) return 0;
  if (FLOAT.enabled === false) return 0;
  const method = GLASS_EYES.reflection?.method || "both";
  if (method !== "screen" && method !== "both") return 0;
  const t0 = performance.now();
  updateGlassScreenSpaceReflection({
    _skipEnvApply: true,
    _skipSync: true,
    _skipRender: true,
    _skipMetaAssign: true,
  });
  const ms = performance.now() - t0;
  objectFloat && (objectFloat.lastScreenRtMs = ms);
  if (screenRtMsSamples) screenRtMsSamples.push(ms);
  return ms;
}

function onPupilLookPointer(clientX, clientY, active) {
  const st = ensurePupilLookState();
  const cfg = PUPILS.look || {};
  if (cfg.enabled === false) return;
  // 드래그·INSERT(빨려듦·띠용) 중 동공 시선 추종 정지
  if (
    objectDrag &&
    (objectDrag.active || objectDrag.returning) &&
    (objectDrag.pupilMode === "centering" ||
      objectDrag.pupilMode === "locked" ||
      objectDrag.pupilMode === "gazeHold")
  ) {
    st.pointerActive = false;
    return;
  }
  if (objectInsert && isInsertLookLockedPhase(objectInsert.phase)) {
    st.pointerActive = false;
    return;
  }
  st.pointerActive = !!active;
  if (active) {
    const b = clientToBoardCoords(clientX, clientY);
    st.boardX = b.x;
    st.boardY = b.y;
    st.pointerHistory.push({ t: performance.now(), x: b.x, y: b.y });
    if (st.pointerHistory.length > 120) st.pointerHistory.shift();
  } else {
    st.pointerHistory.length = 0;
  }
  kickRenderLoop();
}

function initPupilLookControls() {
  const st = ensurePupilLookState();
  if (st.listenersOn) return;
  st.listenersOn = true;
  refreshPupilLookLimits();

  const onMove = (e) => {
    // 마우스: 창 안에서만 추종. 터치는 touch*에서 처리.
    if (e.pointerType === "touch") return;
    onPupilLookPointer(e.clientX, e.clientY, true);
  };
  const onLeaveWindow = () => onPupilLookPointer(0, 0, false);
  window.addEventListener("pointermove", onMove, { passive: true });
  // 창 밖·포커스 상실 → 원위치 (버튼 up만으로는 복귀하지 않음)
  document.documentElement.addEventListener("mouseleave", onLeaveWindow, {
    passive: true,
  });
  window.addEventListener("blur", onLeaveWindow, { passive: true });
  window.addEventListener(
    "touchstart",
    (e) => {
      const t = e.touches[0];
      if (t) onPupilLookPointer(t.clientX, t.clientY, true);
    },
    { passive: true }
  );
  window.addEventListener(
    "touchmove",
    (e) => {
      const t = e.touches[0];
      if (t) onPupilLookPointer(t.clientX, t.clientY, true);
    },
    { passive: true }
  );
  const onTouchEnd = (e) => {
    if (e.touches && e.touches.length > 0) {
      const t = e.touches[0];
      onPupilLookPointer(t.clientX, t.clientY, true);
      return;
    }
    onPupilLookPointer(0, 0, false);
  };
  window.addEventListener("touchend", onTouchEnd, { passive: true });
  window.addEventListener("touchcancel", onTouchEnd, { passive: true });
}

/**
 * 프레임 시간 측정 (진단·테스트 모드 끔 전제).
 * mode: 'idle' = 강제 renderOnce만 / 'look' = 포인터 활성 루프 중 샘플
 */
async function measurePupilLookPerf(opts = {}) {
  const samples = Math.max(10, Math.min(180, opts.samples ?? 45));
  const mode = opts.mode || "idle";
  frameTimeSamples = [];
  if (mode === "idle") {
    // 동공 정지·포인터 없음
    if (pupilLook) {
      pupilLook.pointerActive = false;
      pupilLook.curOffL.set(0, 0);
      pupilLook.curOffR.set(0, 0);
      pupilLook.tgtOffL.set(0, 0);
      pupilLook.tgtOffR.set(0, 0);
      applyPupilLookOffsets();
      updatePupilOverlapUniforms();
      syncGlassSceneReflectUniforms();
    }
    for (let i = 0; i < samples; i++) {
      renderOnce();
      await new Promise((r) => requestAnimationFrame(r));
    }
  } else {
    // 커서가 아트보드 안을 움직이는 동안 샘플
    const st = ensurePupilLookState();
    st.pointerActive = true;
    kickRenderLoop();
    for (let i = 0; i < samples; i++) {
      const t = i / samples;
      const bx = DESIGN.w * (0.15 + 0.7 * t);
      const by = DESIGN.h * (0.2 + 0.5 * Math.sin(t * Math.PI * 2));
      st.boardX = bx;
      st.boardY = by;
      st.pointerHistory.push({ t: performance.now(), x: bx, y: by });
      if (st.pointerHistory.length > 120) st.pointerHistory.shift();
      await new Promise((r) => requestAnimationFrame(r));
    }
    st.pointerActive = false;
    // 정지할 때까지 잠시
    await new Promise((r) => setTimeout(r, 200));
  }
  const arr = frameTimeSamples.slice();
  frameTimeSamples = null;
  arr.sort((a, b) => a - b);
  const sum = arr.reduce((a, b) => a + b, 0);
  const sharp = typeof window !== "undefined" ? window.__sceneApi?.getSharpness?.() : null;
  return {
    mode,
    samples: arr.length,
    meanMs: +(sum / Math.max(1, arr.length)).toFixed(3),
    medianMs: +arr[Math.floor(arr.length / 2)]?.toFixed(3),
    p95Ms: +arr[Math.floor(arr.length * 0.95)]?.toFixed(3),
    minMs: +arr[0]?.toFixed(3),
    maxMs: +arr[arr.length - 1]?.toFixed(3),
    dpr: window.devicePixelRatio || 1,
    viewport: {
      w: window.innerWidth,
      h: window.innerHeight,
    },
    drawingBuffer: sharp?.drawingBuffer || {
      w: renderer?.domElement?.width,
      h: renderer?.domElement?.height,
    },
    pixelRatio: renderer?.getPixelRatio?.() ?? 0,
    sceneScale: getSceneCssScale(),
    ua: navigator.userAgent,
    look: {
      maxOffset: PUPILS.look?.maxOffset,
      follow: PUPILS.look?.follow,
      delay: PUPILS.look?.delay,
      nearBoost: PUPILS.look?.nearBoost,
      wallInset: PUPILS.look?.wallInset,
      squash: PUPILS.look?.squash,
      maxAllowL: pupilLook?.maxAllowL,
      maxAllowR: pupilLook?.maxAllowR,
      dirAllowL: pupilLook?.dirAllowL,
      dirAllowR: pupilLook?.dirAllowR,
    },
    limitReport: pupilLook?.limitReport || null,
  };
}

/** 진단용: 보드 좌표로 시선 고정 후 1회 렌더(캡처) */
function setPupilLookBoard(boardX, boardY, active = true) {
  const st = ensurePupilLookState();
  if (!st.restLocalL) refreshPupilLookLimits();
  st.pointerActive = !!active;
  if (active) {
    st.boardX = boardX;
    st.boardY = boardY;
    // 캡처용: 즉시 목표에 스냅
    const restWL = new THREE.Vector3();
    const restWR = new THREE.Vector3();
    pupilsGroup.updateMatrixWorld(true);
    restWL.set(st.restLocalL.x, st.restLocalL.y, st.restLocalL.z);
    restWR.set(st.restLocalR.x, st.restLocalR.y, st.restLocalR.z);
    pupilsGroup.localToWorld(restWL);
    pupilsGroup.localToWorld(restWR);
    const tL = computeLookTargetOffsetForSide(st, "L", restWL, boardX, boardY);
    const tR = computeLookTargetOffsetForSide(st, "R", restWR, boardX, boardY);
    st.tgtOffL.set(tL.x, tL.y);
    st.tgtOffR.set(tR.x, tR.y);
    st.curOffL.copy(st.tgtOffL);
    st.curOffR.copy(st.tgtOffR);
    applyPupilLookOffsets();
    updatePupilOverlapUniforms();
    syncGlassSceneReflectUniforms();
    renderOnce();
  } else {
    st.curOffL.set(0, 0);
    st.curOffR.set(0, 0);
    st.tgtOffL.set(0, 0);
    st.tgtOffR.set(0, 0);
    applyPupilLookOffsets();
    updatePupilOverlapUniforms();
    syncGlassSceneReflectUniforms();
    renderOnce();
  }
  const sep = currentPupilSepXY(st);
  const anti = Number(PUPILS.look?.antiStack ?? 0);
  return {
    board: [boardX, boardY],
    active: !!active,
    offL: [+st.curOffL.x.toFixed(2), +st.curOffL.y.toFixed(2)],
    offR: [+st.curOffR.x.toFixed(2), +st.curOffR.y.toFixed(2)],
    travelL: +Math.hypot(st.curOffL.x, st.curOffL.y).toFixed(2),
    travelR: +Math.hypot(st.curOffR.x, st.curOffR.y).toFixed(2),
    sep: +sep.toFixed(2),
    restSep: st.restSep != null ? +st.restSep.toFixed(2) : null,
    antiStack: anti,
    antiStackPx:
      st.restSep != null && anti > 0 ? +(st.restSep * anti).toFixed(2) : null,
    unionClamp: useUnionPupilClamp(),
    scaleL: pupilLeftRoot.scale.toArray(),
    scaleR: pupilRightRoot.scale.toArray(),
    maxAllowL: st.maxAllowL,
    maxAllowR: st.maxAllowR,
  };
}


/* ------------------------------------------------------------------ */
/* DRAG + INSERT — 잡기/끌기/놓기/복귀 + 눈 안 INSERT                   */
/* ------------------------------------------------------------------ */

function isDragTarget(name) {
  if (DRAG.enabled === false || !name) return false;
  return (DRAG.targets || []).includes(name);
}

function getPupilBounceMulSide(side) {
  const ins = objectInsert;
  if (!ins) return 1;
  if (ins.phase === "gulp") {
    if (ins.gulpSide === side) return ins.pupilGulpMul ?? 1;
    return 1;
  }
  return ins.pupilBounceMul ?? 1;
}

/** 유리 테두리 광 배수 (1 = 기본) */
function getInsertRimIntensityMul() {
  const boost = Math.max(0, INSERT?.rimGlowBoost ?? 1.1);
  return 1 + insertRimHint * boost;
}

function easeInCubic(t) {
  const u = Math.min(1, Math.max(0, t));
  return u * u * u;
}

function hoverReactionsFrozen() {
  if (
    objectDrag &&
    (objectDrag.active || objectDrag.returning || objectDrag.hoverFrozen)
  ) {
    return true;
  }
  // 이전 오브제 INSERT 잔여(jelly·bounce·hidden)는 전체 호버를 막지 않음
  // 물 페이지: 차오름 시작~배수 끝 호버·커서 동결
  if (waterFx?.locksInteraction?.()) return true;
  // 츄츄 배 쓰다듬기: 페이드·홀드 중 호버·드래그 차단
  if (locksByBellyScene()) return true;
  return false;
}

/** INSERT 중인(또는 숨김·respawn 대기) 오브제 — 드래그·호버 제외 */
function isInsertObjectUnavailable(name) {
  if (!name || !objectInsert || objectInsert.name !== name) return false;
  return true;
}

/** INSERT가 동공 띠용·유리 jelly를 직접 돌릴지 — 다른 오브제 드래그 중이면 양보 */
function insertDrivesEyeFx() {
  if (!objectInsert) return false;
  if (objectInsert.yieldEyesToDrag) return false;
  if (objectDrag?.active && objectDrag.name !== objectInsert.name) return false;
  return true;
}

function isInsertLookLockedPhase(phase) {
  return (
    phase === "suck" ||
    phase === "drop" ||
    phase === "jelly" ||
    phase === "gulp" ||
    phase === "bounce"
  );
}

function isObjectInsertBusy(name = null) {
  if (!objectInsert) return false;
  if (name && objectInsert.name !== name) return false;
  return true;
}

/** 새 드래그 시작 차단: 활성 끌기·물 차오름/배수 중.
 * 복귀 중·이전 INSERT 잔여는 다른 오브제 드래그를 막지 않음. */
function isDragInteractionLocked() {
  if (objectDrag?.active && !objectDrag.returning) return true;
  if (waterFx?.locksInteraction?.()) return true;
  if (locksByBellyScene()) return true;
  return false;
}

/** 물 셰이더용 동공 스크린 UV (v=0 하단, WebGL blit과 동일) */
function getPupilScreenUVs() {
  if (!camera || !canvas || !pupilLeftRoot || !pupilRightRoot) return null;
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;
  const toUv = (root) => {
    if (!root) return null;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const c = new THREE.Vector3();
    box.getCenter(c);
    const size = new THREE.Vector3();
    box.getSize(size);
    const v = c.clone().project(camera);
    const u = v.x * 0.5 + 0.5;
    // project: +y = top → blit UV +y = bottom 이므로 뒤집기
    const vv = v.y * 0.5 + 0.5;
    const rBoard = Math.min(size.x, size.y) * 0.45;
    // 대략 보드 px → UV (직교카메라: 세로 DESIGN.h ≈ NDC 2)
    const r = rBoard / Math.max(1, DESIGN.h);
    return { u, v: vv, r: Math.max(0.02, r) };
  };
  return { left: toUv(pupilLeftRoot), right: toUv(pupilRightRoot) };
}

/** 유리 눈(공) 화면 UV — 물 블러 제외 마스크 */
function getGlassEyeScreenUVs() {
  if (!camera || !canvas || !glassEyesRoot) return null;
  const balls = getGlassBallXYRadii();
  const toUv = (center, rWorld) => {
    if (!center || rWorld < 1e-3) return null;
    const v = center.clone().project(camera);
    const u = v.x * 0.5 + 0.5;
    const vv = v.y * 0.5 + 0.5;
    const r = rWorld / Math.max(1, DESIGN.h);
    // 유리 공만 — 주변 손·오이까지 덮지 않게 살짝 타이트
    return { u, v: vv, r: Math.max(0.05, r * 0.92) };
  };
  // seam centers가 비어 있으면 AABB 중앙으로 폴백
  if (balls.left.c.lengthSq() < 1e-6 || balls.right.c.lengthSq() < 1e-6) {
    glassEyesRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(glassEyesRoot);
    const size = new THREE.Vector3();
    box.getSize(size);
    const mid = new THREE.Vector3();
    box.getCenter(mid);
    const half = size.x * 0.28;
    if (balls.left.c.lengthSq() < 1e-6) {
      balls.left.c.set(mid.x - half, mid.y, mid.z);
      balls.left.r = Math.max(balls.left.r, size.y * 0.42);
    }
    if (balls.right.c.lengthSq() < 1e-6) {
      balls.right.c.set(mid.x + half, mid.y, mid.z);
      balls.right.r = Math.max(balls.right.r, size.y * 0.42);
    }
  }
  return {
    left: toUv(balls.left.c, balls.left.r),
    right: toUv(balls.right.c, balls.right.r),
  };
}

function isInsertHiddenOrWaiting(name) {
  if (!objectInsert || !name || objectInsert.name !== name) return false;
  const p = objectInsert.phase;
  return (
    p === "hidden" ||
    p === "respawn" ||
    p === "gulp" ||
    p === "bounce" ||
    p === "jelly" ||
    objectInsert.obj?.visible === false
  );
}

/** 물 종료 후 보류했던 INSERT respawn 재개 */
function onWaterFullyEnded(deferredNames = []) {
  const trigger = WATER?.trigger || "stoneBook";
  const names = new Set([...(deferredNames || []), trigger]);
  // 물속에서 몰래 respawn 되지 않게 보류된 INSERT
  if (
    objectInsert &&
    names.has(objectInsert.name) &&
    (objectInsert.phase === "hidden" ||
      objectInsert.phase === "respawn" ||
      objectInsert.deferredByWater)
  ) {
    objectInsert.deferredByWater = false;
    beginInsertRespawn();
    return;
  }
  // objectInsert 없으면 트리거만 제자리 표시
  for (const name of names) {
    const obj = findSceneObject(name);
    if (!obj) continue;
    if (objectInsert?.name === name) continue;
    const floatIt = objectFloat?.items?.find((i) => i.name === name);
    if (floatIt?.restPos) {
      obj.position.copy(floatIt.restPos);
      if (floatIt.restRot) obj.rotation.copy(floatIt.restRot);
      if (floatIt.restScale) obj.scale.copy(floatIt.restScale);
    }
    obj.visible = true;
  }
}

function ensureWaterFx() {
  if (waterFx) return waterFx;
  waterFx = createWaterFx({
    getRenderer: () => renderer,
    getCanvas: () => canvas || renderer?.domElement,
    getSceneEl: () => sceneElRef || document.getElementById("scene"),
    getCamera: () => camera,
    getPupilScreenUVs,
    getGlassEyeScreenUVs,
    getGlassEyeBoardBalls,
    findObject: findSceneObject,
    worldToBoard,
    boardToWorld,
    clientToBoard: clientToBoardCoords,
    getObjectFloat: () => objectFloat,
    pupilPointerActive: () => !!pupilLook?.pointerActive,
    getTitleOverflow: () => titleOverflowBoard || 0,
    getTitleLetterMidY: (ch = "O") => {
      const L = titleLetterInk?.[ch];
      return L && Number.isFinite(L.mid) ? L.mid : null;
    },
    getTitleLetterInk: () => titleLetterInk,
    isInsertHiddenOrWaiting,
    onWaterFullyEnded,
    designH: DESIGN.h,
    designW: DESIGN.w,
  });
  return waterFx;
}

function startWaterFx() {
  if (WATER?.enabled === false) return false;
  ensureWaterFx();
  return waterFx.start();
}

function exitWaterFx() {
  ensureWaterFx();
  return waterFx.requestExit?.() ?? false;
}

function seekWaterFx(opts) {
  ensureWaterFx();
  return waterFx.seek(opts || {});
}

function getWaterState() {
  return waterFx?.getState?.() || { active: false, phase: "idle" };
}

function getWaterUnderwaterRoot() {
  ensureWaterFx();
  return waterFx.getUnderwaterRoot?.() || null;
}

function getWaterDepthLayers() {
  ensureWaterFx();
  return waterFx.getDepthLayers?.() || null;
}

function dragReturnEase(t, overshoot) {
  const u = Math.min(1, Math.max(0, t));
  const peak = Math.max(1, Number(overshoot) || 1);
  if (peak <= 1 + 1e-6) return easeOutCubic(u);
  // 빠르게 출발 → peak까지 → 1로 안착
  if (u < 0.72) return peak * easeOutCubic(u / 0.72);
  return peak + (1 - peak) * easeOutCubic((u - 0.72) / 0.28);
}

function pointerWorldAtZ(clientX, clientY, z) {
  const b = clientToBoardCoords(clientX, clientY);
  const w = boardToWorld(b.x, b.y, z);
  return new THREE.Vector3(w.x, w.y, z);
}

function clampDragWorldXY(x, y, z, halfW, halfH) {
  const pad = DRAG.clampPad ?? 36;
  const b = worldToBoard(x, y, z);
  const minX = pad + halfW;
  const maxX = DESIGN.w - pad - halfW;
  const minY = pad + halfH;
  const maxY = DESIGN.h - pad - halfH;
  b.x = Math.min(maxX, Math.max(minX, b.x));
  b.y = Math.min(maxY, Math.max(minY, b.y));
  const w = boardToWorld(b.x, b.y, z);
  return { x: w.x, y: w.y, z };
}

function setDragMeshFront(obj, on) {
  if (!obj) return;
  obj.traverse((o) => {
    if (o.isMesh) {
      if (on) {
        if (o.userData._dragRO == null) o.userData._dragRO = o.renderOrder;
        o.renderOrder = 200;
      } else if (o.userData._dragRO != null) {
        o.renderOrder = o.userData._dragRO;
        delete o.userData._dragRO;
      }
    }
  });
}

function setDragSelectBlock(on) {
  const el = document.documentElement;
  if (on) {
    el.style.userSelect = "none";
    el.style.webkitUserSelect = "none";
  } else {
    el.style.userSelect = "";
    el.style.webkitUserSelect = "";
  }
}

/** layout.js 원본 z (manualAlign.z 우선) — 누적 없이 복원 기준 */
function getLayoutHomeZ(name) {
  const cfg = OBJECTS?.[name];
  if (!cfg) return null;
  if (cfg.manualAlign?.z != null) return Number(cfg.manualAlign.z);
  if (cfg.z != null) return Number(cfg.z);
  return null;
}

/** 앞쪽 오브제들의 layout/rest z 최댓값 (임시 lift 제외) */
function getFrontHomeMaxZ(excludeName = null) {
  const names = new Set(DRAG.targets || []);
  if (sceneFront) {
    for (const c of sceneFront.children) {
      if (c?.name && OBJECTS?.[c.name]) names.add(c.name);
    }
  }
  let maxZ = -Infinity;
  for (const n of names) {
    if (excludeName && n === excludeName) continue;
    const home = getLayoutHomeZ(n);
    if (home != null) {
      maxZ = Math.max(maxZ, home);
      continue;
    }
    const floatIt = objectFloat?.items?.find((i) => i.name === n);
    if (floatIt?.restPos) maxZ = Math.max(maxZ, floatIt.restPos.z);
  }
  if (!(maxZ > -Infinity)) maxZ = OBJECTS?.chuchu?.z ?? 3500;
  return maxZ;
}

/**
 * 잡기~복귀 동안만 맨 위(임시 z). restPos.z는 layout 원본 유지 → 도착 시 복원, 누적 없음.
 */
function liftDragObjectTemporarily(d) {
  if (!d?.obj || !d.restPos) return null;
  const homeZ =
    getLayoutHomeZ(d.name) ??
    d.homeZ ??
    d.restPos.z;
  d.homeZ = homeZ;
  d.restPos.z = homeZ;
  const gap = Math.max(1, DRAG.stackGap ?? 80);
  const liftZ = getFrontHomeMaxZ(d.name) + gap;
  d.liftZ = liftZ;
  d.obj.position.z = liftZ;
  d.obj.updateMatrixWorld(true);
  return liftZ;
}

/** 유리 눈 두 공 — 보드 공간 중심·반지름(거품 충돌용) */
function getGlassEyeBoardBalls() {
  if (!glassEyesRoot) return [];
  const balls = getGlassBallXYRadii();
  const out = [];
  for (const side of ["left", "right"]) {
    const b = balls[side];
    if (!b || !(b.r > 1) || !b.c) continue;
    const c = worldToBoard(b.c.x, b.c.y);
    const edge = worldToBoard(b.c.x + b.r, b.c.y);
    const r = Math.max(8, Math.hypot(edge.x - c.x, edge.y - c.y));
    out.push({ x: c.x, y: c.y, r, side });
  }
  return out;
}

/** 유리 ∞ 실루엣(두 공 합집합) 안에 커서 있는지 */
function isPointerInsideGlassEyes(clientX, clientY) {
  if (!glassEyesRoot) return false;
  const balls = getGlassBallXYRadii();
  if (!(balls.left.r > 1) || !(balls.right.r > 1)) return false;
  const pw = pointerWorldAtZ(clientX, clientY, GLASS_EYES.z ?? 1600);
  return (
    sdfGlassUnionXY(
      pw.x,
      pw.y,
      balls.left.c,
      balls.left.r,
      balls.right.c,
      balls.right.r
    ) <= 0
  );
}

/**
 * 드래그 INSERT 판정 — 커서 한 점만 보면 오브젝트가 눈을 덮어도 커서가 가장자리 밖이면 실패함.
 * ① 커서가 유리 안(가장자리 여유 tolPx 포함) ② 끌고 있는 오브젝트의 화면 중심이 유리 안
 * 둘 중 하나면 INSERT.
 */
const _insBox = new THREE.Box3();
const _insC = new THREE.Vector3();
function isDragOverGlassEyes(d, clientX, clientY) {
  // 커서는 보지 않고 끌고 있는 오브젝트로만 판단
  void clientX;
  void clientY;
  if (!glassEyesRoot) return false;
  const balls = getGlassBallXYRadii();
  if (!(balls.left.r > 1) || !(balls.right.r > 1)) return false;
  const obj = d?.obj;
  if (!obj) return false;
  obj.updateMatrixWorld(true);
  _insBox.setFromObject(obj);
  if (_insBox.isEmpty()) return false;
  // 오브젝트는 커서를 보간으로 늦게 따라옴 → 빠르게 끌고 바로 놓으면 아직 덜 온 위치로 판정돼 실패.
  // 마우스가 가리키는 '도착할 자리'(커서 + 잡은 지점 오프셋)로 박스를 옮겨서 판정.
  if (d.grabOffset && Number.isFinite(d.clientX)) {
    const z = d.liftZ ?? obj.position.z;
    const pw = pointerWorldAtZ(d.clientX, d.clientY, z);
    const cl = clampDragWorldXY(pw.x + d.grabOffset.x, pw.y + d.grabOffset.y, z, d.halfW, d.halfH);
    const dx = cl.x - obj.position.x;
    const dy = cl.y - obj.position.y;
    _insBox.min.x += dx; _insBox.max.x += dx;
    _insBox.min.y += dy; _insBox.max.y += dy;
    // 원래 자리에서 거의 안 움직였으면(클릭만·제자리 놓기) INSERT 안 함 — 원래부터 유리에 걸친 오브젝트 보호
    if (d.startPos) {
      const moved = Math.hypot(cl.x - d.startPos.x, cl.y - d.startPos.y);
      const minMove = Math.max(1, (balls.left.r + balls.right.r) * 0.5 * (INSERT?.minMoveR ?? 0.15));
      if (moved < minMove) return false;
    }
  }
  const sdf = (x, y) =>
    sdfGlassUnionXY(x, y, balls.left.c, balls.left.r, balls.right.c, balls.right.r);
  // ① 오브젝트 중심이 유리 안
  _insBox.getCenter(_insC);
  if (sdf(_insC.x, _insC.y) <= 0) return true;
  // ② 걸치기만 해도 INSERT — 오브젝트 화면 영역(9×9 샘플) 중 한 점이라도 유리 위면 들어감
  const N = 9;
  let inside = 0;
  for (let iy = 0; iy < N; iy++) {
    for (let ix = 0; ix < N; ix++) {
      const x = _insBox.min.x + ((ix + 0.5) / N) * (_insBox.max.x - _insBox.min.x);
      const y = _insBox.min.y + ((iy + 0.5) / N) * (_insBox.max.y - _insBox.min.y);
      if (sdf(x, y) <= 0) inside++;
    }
  }
  return inside / (N * N) >= (INSERT?.objectOverlap ?? 0.0001);
}

/** 두 동공 사이(눈 중심) 월드 XY — fade 스타일용 */
function getEyeCenterWorld() {
  const balls = getGlassBallXYRadii();
  if (balls?.left?.c && balls?.right?.c) {
    return new THREE.Vector3(
      (balls.left.c.x + balls.right.c.x) * 0.5,
      (balls.left.c.y + balls.right.c.y) * 0.5,
      GLASS_EYES.z ?? 1600
    );
  }
  const ma = GLASS_EYES.manualAlign;
  if (ma?.cx != null) {
    const w = boardToWorld(ma.cx, ma.cy, ma.z ?? GLASS_EYES.z ?? 1600);
    return new THREE.Vector3(w.x, w.y, w.z);
  }
  return new THREE.Vector3(0, 0, GLASS_EYES.z ?? 1600);
}

/** 동공 월드 중심·반지름 (시선 오프셋 반영) */
function getPupilWorldInfo(side) {
  const root = side === "L" ? pupilLeftRoot : pupilRightRoot;
  if (!root) return null;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const c = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(c);
  box.getSize(size);
  const r = Math.min(size.x, size.y) * 0.45;
  return { side, center: c, radius: Math.max(8, r), root };
}

/** 놓은 위치에서 가까운 쪽 동공 */
function getNearestPupilFromPos(pos) {
  const L = getPupilWorldInfo("L");
  const R = getPupilWorldInfo("R");
  if (!L && !R) return null;
  if (!L) return R;
  if (!R) return L;
  const dL = Math.hypot(pos.x - L.center.x, pos.y - L.center.y);
  const dR = Math.hypot(pos.x - R.center.x, pos.y - R.center.y);
  return dL <= dR ? L : R;
}

function getInsertStyle() {
  const s = INSERT?.insertStyle || "jelly";
  if (s === "fade" || s === "swallow" || s === "jelly") return s;
  return "jelly";
}

/** @deprecated use getInsertStyle */
function isInsertSwallowStyle() {
  return getInsertStyle() === "swallow";
}

function getEyeJellyCenterWorld() {
  if (glassEyesRoot) {
    glassEyesRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(glassEyesRoot);
    if (!box.isEmpty()) {
      const c = new THREE.Vector3();
      box.getCenter(c);
      return c;
    }
  }
  return getEyeCenterWorld();
}

function beginEyeJelly() {
  if (eyeJellyRoot || !sceneBehind || !glassEyesRoot) return null;
  const center = getEyeJellyCenterWorld();
  eyeJellyRoot = new THREE.Group();
  eyeJellyRoot.name = "eyeJellyRoot";
  eyeJellyRoot.position.copy(center);
  sceneBehind.add(eyeJellyRoot);
  // attach = 월드 변환 유지 → 유리·동공이 같이 출렁
  eyeJellyRoot.attach(glassEyesRoot);
  if (pupilsGroup) eyeJellyRoot.attach(pupilsGroup);
  eyeJellyRoot.scale.set(1, 1, 1);
  return eyeJellyRoot;
}

function applyEyeJellyScale(sx, sy) {
  if (!eyeJellyRoot) return;
  // 화면 XY만 출렁 — z=1 유지로 굴절·동공 깊이 깨짐 최소화
  eyeJellyRoot.scale.set(sx, sy, 1);
  eyeJellyRoot.updateMatrixWorld(true);
}

function endEyeJelly() {
  if (!eyeJellyRoot || !sceneBehind) return;
  eyeJellyRoot.scale.set(1, 1, 1);
  eyeJellyRoot.updateMatrixWorld(true);
  if (glassEyesRoot) sceneBehind.attach(glassEyesRoot);
  if (pupilsGroup) sceneBehind.attach(pupilsGroup);
  sceneBehind.remove(eyeJellyRoot);
  eyeJellyRoot = null;
  glassEyesRoot?.updateMatrixWorld(true);
  pupilsGroup?.updateMatrixWorld(true);
}

/** 감쇠 스프링 출렁 — 가로·세로 반대 위상(부피 유지) */
function sampleJellyXY(t, cfg) {
  const dur = Math.max(0.1, cfg.jellyDuration ?? 0.9);
  const ampX = cfg.jellyAmpX ?? 0.06;
  const ampY = cfg.jellyAmpY ?? 0.05;
  const damp = cfg.jellyDamp ?? 5.2;
  const period = Math.max(0.08, cfg.jellyPeriod ?? 0.26);
  if (t >= dur) return { sx: 1, sy: 1 };
  const decay = Math.exp(-damp * t);
  const env = Math.max(0, 1 - t / dur);
  const osc = Math.cos(((Math.PI * 2) / period) * t);
  const sx = 1 + ampX * decay * env * osc;
  const sy = 1 - ampY * decay * env * osc;
  return { sx, sy };
}

function setInsertRimHintTarget(on) {
  // 매 프레임 step에서 lerp — 여기서는 목표만
  if (!objectDrag) return;
  objectDrag.insertRimWant = on ? 1 : 0;
}

function stepInsertRimHint(dt) {
  const want =
    objectDrag?.active && objectDrag.insertRimWant
      ? 1
      : 0;
  const lerp = Math.max(0.05, Math.min(1, INSERT?.rimGlowLerp ?? 0.2));
  const k = 1 - Math.pow(1 - lerp, Math.max(dt, 1 / 240) * 60);
  const next = insertRimHint + (want - insertRimHint) * k;
  if (Math.abs(next - insertRimHint) > 1e-4 || want !== (insertRimHint > 0.5 ? 1 : 0)) {
    insertRimHint = next;
    if (insertRimHint < 0.002 && want === 0) insertRimHint = 0;
    applyInsertRimEnvBoost();
    syncGlassSceneReflectUniforms();
  }
}

function applyInsertRimEnvBoost() {
  if (!glassEyesRoot) return;
  const mul = getInsertRimIntensityMul();
  glassEyesRoot.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m.envMapIntensity == null) continue;
      if (m.userData._insEnvBase == null) {
        m.userData._insEnvBase = m.envMapIntensity;
      }
      m.envMapIntensity = m.userData._insEnvBase * mul;
    }
  });
}

function backupInsertOpacity(obj) {
  obj.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m.userData._insOp) continue;
      m.userData._insOp = {
        opacity: m.opacity ?? 1,
        transparent: !!m.transparent,
        depthWrite: m.depthWrite !== false,
      };
    }
  });
}

function applyInsertOpacity(obj, fade) {
  const f = Math.max(0, Math.min(1, fade));
  obj.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      const bak = m.userData._insOp;
      if (!bak) continue;
      m.transparent = true;
      m.opacity = bak.opacity * f;
      m.depthWrite = f > 0.92 ? bak.depthWrite : false;
      m.needsUpdate = true;
    }
  });
}

function restoreInsertOpacity(obj) {
  obj.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      const bak = m.userData._insOp;
      if (!bak) continue;
      m.opacity = bak.opacity;
      m.transparent = bak.transparent;
      m.depthWrite = bak.depthWrite;
      m.needsUpdate = true;
      delete m.userData._insOp;
    }
  });
}

/**
 * INSERT 중 글씨(스탬프 z·insertBadge z)보다 항상 앞에 두는 sceneFront z.
 * sceneFront는 유리 위에 그려지므로, 이 z는 "유리 표면 근처" 연출용이지
 * 유리 뒤로 넣는 z가 아님 — 뒤로 보내는 건 숨은 뒤 moveInsert* 한 번만.
 */
function insertLabelSafeFrontZ(preferred) {
  const badgeZ = INSERT_BADGE?.z ?? 1700;
  const stampZ = CHUCHU_BELLY?.dragLabelZ ?? 1500;
  // transmission 재질은 depth 기록이 약해 여유를 크게 (글씨가 오브제 앞으로 비치지 않게)
  const minZ = Math.max(badgeZ, stampZ) + 280;
  const glassSoft = (GLASS_EYES.z ?? 1600) + 28;
  return Math.max(preferred ?? glassSoft, minZ, glassSoft);
}

/** 드래그·INSERT 중 라벨 판을 먼저 그려 오브제가 덮게 */
function syncInsertLabelDrawOrder(labelsBehind) {
  const badgeMesh = insertBadge?.getMesh?.();
  if (badgeMesh) badgeMesh.renderOrder = labelsBehind ? 1 : 35;
  ensureBellyLabels()?.setRenderOrder?.(labelsBehind ? 1 : 40);
}

/** fade: 유리보다 뒤(완전 가림). 보이는 동안 호출 금지 — 점프·글씨 앞으로 튐. */
function moveInsertBehindGlass(ins) {
  if (!ins?.obj || ins.behindGlass || !sceneBehind) return;
  setDragMeshFront(ins.obj, false);
  if (!ins.homeParent) ins.homeParent = ins.obj.parent;
  sceneBehind.attach(ins.obj);
  ins.behindGlass = true;
  const glassZ = GLASS_EYES.z ?? 1600;
  ins.behindZ = glassZ - (BEHIND_GLASS_MARGIN ?? 80);
  ins.obj.position.z = Math.min(ins.obj.position.z, ins.behindZ);
  ins.obj.traverse((o) => {
    if (o.isMesh) {
      if (o.userData._insRO == null) o.userData._insRO = o.renderOrder;
      o.renderOrder = 0;
    }
  });
}

/**
 * swallow/jelly: 유리 뒤·동공 앞.
 * 보이는 동안 호출 금지 — 소멸(visible=false) 뒤에만.
 */
function moveInsertBetweenGlassAndPupils(ins) {
  if (!ins?.obj || ins.behindGlass || !sceneBehind) return;
  setDragMeshFront(ins.obj, false);
  if (!ins.homeParent) ins.homeParent = ins.obj.parent;
  sceneBehind.attach(ins.obj);
  ins.behindGlass = true;
  const pupilZ = PUPILS.z ?? 1200;
  const glassZ = GLASS_EYES.z ?? 1600;
  // 동공보다 앞(카메라 쪽)·유리보다 뒤
  ins.behindZ = pupilZ + (glassZ - pupilZ) * 0.55;
  ins.obj.position.z = ins.behindZ;
  ins.obj.traverse((o) => {
    if (o.isMesh) {
      if (o.userData._insRO == null) o.userData._insRO = o.renderOrder;
      // 동공(renderOrder 0/1)보다 앞, 유리 전에 그려지게
      o.renderOrder = 2;
    }
  });
}

/** 이미 숨긴 뒤 레이어만 정리(공통). 눈에 보이는 z/부모 점프 없음. */
function commitInsertBehindAfterHidden(ins) {
  if (!ins?.obj || ins.behindGlass) return;
  const swallow = ins.style === "swallow" || ins.style === "jelly";
  if (swallow) moveInsertBetweenGlassAndPupils(ins);
  else moveInsertBehindGlass(ins);
}

function restoreInsertParent(ins) {
  if (!ins?.obj) return;
  const targetParent = ins.homeParent || sceneFront;
  if (targetParent && ins.obj.parent !== targetParent) {
    targetParent.attach(ins.obj);
  }
  ins.behindGlass = false;
  ins.obj.traverse((o) => {
    if (o.isMesh && o.userData._insRO != null) {
      o.renderOrder = o.userData._insRO;
      delete o.userData._insRO;
    }
  });
}

function sampleKeyframes(t, keys, dur) {
  const ks = keys && keys.length >= 2 ? keys : [1, 1];
  const u = Math.min(1, Math.max(0, t / Math.max(1e-4, dur)));
  const n = ks.length - 1;
  const f = u * n;
  const i = Math.min(n - 1, Math.floor(f));
  const local = f - i;
  const s = local * local * (3 - 2 * local);
  return ks[i] + (ks[i + 1] - ks[i]) * s;
}

function onInsertComplete(nameOrStar, fn) {
  if (typeof fn !== "function") return;
  insertCompleteCallbacks[nameOrStar || "*"] = fn;
}

function fireInsertComplete(name) {
  try {
    insertCompleteCallbacks[name]?.(name);
  } catch (_) {
    /* ignore */
  }
  try {
    insertCompleteCallbacks["*"]?.(name);
  } catch (_) {
    /* ignore */
  }
}

function handLinkEnabled() {
  return HAND_LINK?.enabled !== false && (HAND_LINK?.openAt || "swallowed") === "swallowed";
}

/**
 * 손이 화면에서 사라지는 시각(pointerup 기준, 초).
 * jelly: 낙하(drop) 후 제자리 소멸. swallow/fade: suck이 끝나는 순간.
 * rAF가 늦어도 이 값과 openMaxDelaySec 중 빠른 쪽에 연다.
 */
function handSwallowedDelaySec() {
  const style = getInsertStyle();
  const cfg = INSERT || {};
  let sec;
  if (style === "jelly") {
    const drop = Math.max(0.05, cfg.jellyDropDuration ?? 0.18);
    const vanish = Math.max(0.05, cfg.jellyVanishDuration ?? 0.35);
    sec = drop + vanish;
  } else if (style === "swallow") {
    sec = Math.max(0.08, cfg.swallowDuration ?? 0.55);
  } else {
    sec = Math.max(0.08, cfg.suckDuration ?? 0.5);
  }
  const cap = Number(HAND_LINK?.openMaxDelaySec);
  const max = Number.isFinite(cap) ? Math.max(0, cap) : 0.9;
  return Math.min(sec, max);
}

function dismissHandLinkFallback() {
  if (handLinkHideTimer) {
    clearTimeout(handLinkHideTimer);
    handLinkHideTimer = 0;
  }
  const a = document.querySelector(".hand-link-fallback");
  if (a) a.classList.remove("is-on");
}

function showHandLinkFallback(url) {
  let a = document.querySelector(".hand-link-fallback");
  if (!a) {
    a = document.createElement("a");
    a.className = "hand-link-fallback";
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "designd.me 열기";
    document.body.appendChild(a);
    a.addEventListener("click", () => {
      a.classList.remove("is-on");
    });
  }
  a.href = url;
  a.classList.add("is-on");
  if (handLinkHideTimer) clearTimeout(handLinkHideTimer);
  const sec = Math.max(1.2, Number(HAND_LINK?.fallbackSec) || 3.2);
  handLinkHideTimer = window.setTimeout(() => {
    handLinkHideTimer = 0;
    a.classList.remove("is-on");
  }, sec * 1000);
}

function cancelHandLink() {
  const job = handLink;
  handLink = null;
  if (!job || job.opened) return;
  if (job.timer) {
    clearTimeout(job.timer);
    job.timer = 0;
  }
  dismissHandLinkFallback();
}

function openHandLinkNow() {
  const job = handLink;
  if (!job || job.opened) return;
  job.opened = true;
  if (job.timer) {
    clearTimeout(job.timer);
    job.timer = 0;
  }
  handLink = null;
  const url = HAND_LINK?.url || "https://designd.me";
  let w = null;
  try {
    w = window.open(url, "_blank");
  } catch (_) {
    w = null;
  }
  if (w) {
    try {
      w.opener = null;
    } catch (_) {
      /* 열린 뒤에는 연결만 끊는다 */
    }
    dismissHandLinkFallback();
    return;
  }
  showHandLinkFallback(url);
}

/** 유리에 들어간 손만. 사라지는 시각(상한 openMaxDelaySec)에 연다. */
function armHandLink() {
  if (handLink && !handLink.opened) {
    if (handLink.timer) clearTimeout(handLink.timer);
    handLink = null;
  }
  dismissHandLinkFallback();
  const delayMs = handSwallowedDelaySec() * 1000;
  const job = { timer: 0, opened: false, t0: performance.now(), delayMs };
  handLink = job;
  const fire = () => {
    if (handLink !== job || job.opened) return;
    const remain = job.delayMs - (performance.now() - job.t0);
    if (remain > 20) {
      job.timer = window.setTimeout(fire, remain);
      return;
    }
    job.timer = 0;
    const ins = objectInsert;
    if (!ins || ins.name !== "hand") {
      handLink = null;
      return;
    }
    openHandLinkNow();
  };
  job.timer = window.setTimeout(fire, delayMs);
}

function armHandLinkIfInserted() {
  const ins = objectInsert;
  if (!handLinkEnabled() || !ins || ins.name !== "hand") return;
  if (ins.phase !== "drop" && ins.phase !== "suck") return;
  if (ins.t > 0) return;
  armHandLink();
}

/**
 * 눈 출렁이 끝나 respawn 대기로 넘어가는 순간.
 * 새 탭은 여기서 열지 않는다.
 */
function notifyInsertShowEnded(ins) {
  if (!ins || ins.showEnded) return;
  ins.showEnded = true;
}

function onDragBegin(nameOrStar, fn) {
  if (typeof fn !== "function") return;
  dragBeginCallbacks[nameOrStar || "*"] = fn;
}

function fireDragBegin(name) {
  try {
    dragBeginCallbacks[name]?.(name);
  } catch (_) {
    /* ignore */
  }
  try {
    dragBeginCallbacks["*"]?.(name);
  } catch (_) {
    /* ignore */
  }
}

/** —— 드래그 기다림(동공 제자리뛰기) —— */
function lerp(a, b, t) {
  return a + (b - a) * t;
}

function dragWaitCfg() {
  return DRAG_WAIT || {};
}

function clearDragWaitJellyIfOwned() {
  if (!dragWaitOwnsJelly) return;
  // INSERT가 눈을 직접 돌리는 중이면 jelly 루트 유지(양보 전이)
  if (objectInsert && insertDrivesEyeFx()) {
    dragWaitOwnsJelly = false;
    return;
  }
  endEyeJelly();
  dragWaitOwnsJelly = false;
}

function ensureDragWaitJelly() {
  if (eyeJellyRoot) return eyeJellyRoot;
  const root = beginEyeJelly();
  if (root) dragWaitOwnsJelly = true;
  return root;
}

function getPupilRestHalfH(side) {
  const st = pupilLook;
  if (!st) return 36;
  if (side === "L" && st.halfHL > 1) return st.halfHL;
  if (side === "R" && st.halfHR > 1) return st.halfHR;
  const root = side === "L" ? pupilLeftRoot : pupilRightRoot;
  if (!root) return 36;
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  const half = Math.max(12, size.y * 0.5);
  if (side === "L") st.halfHL = half;
  else st.halfHR = half;
  return half;
}

function dragWaitNear01(d) {
  if (!d?.obj) return 0;
  const cfg = dragWaitCfg();
  const eye = getEyeCenterWorld();
  const dx = d.obj.position.x - eye.x;
  const dy = d.obj.position.y - eye.y;
  const dist = Math.hypot(dx, dy);
  const maxD = Math.max(80, cfg.nearDistPx ?? 420);
  return Math.max(0, Math.min(1, 1 - dist / maxD));
}

function makeSpring(x = 1) {
  return { x, v: 0 };
}

function readCurrentPupilScaleXY() {
  const st = ensurePupilLookState();
  if (!pupilLeftRoot || !st?.restScaleL) return { sx: 1, sy: 1 };
  // applyPupilLookOffsets가 bounce/gulp를 이미 scale에 넣었다면 그대로 이어받음
  return {
    sx: pupilLeftRoot.scale.x / Math.max(1e-6, st.restScaleL.x),
    sy: pupilLeftRoot.scale.y / Math.max(1e-6, st.restScaleL.y),
  };
}

function startDragWait() {
  if (dragWaitCfg().enabled === false) return;
  if (preferReducedMotion || isFloatReducedMotion()) return;
  const cfg = dragWaitCfg();
  const prev = dragWait;

  // 이전 INSERT/정지 스프링·현재 동공·유리 jelly를 이어받음
  let sx0 = 1;
  let sy0 = 1;
  let lift0 = 0;
  let gSx = 1;
  let gSy = 1;
  let vSx = 0;
  let vSy = 0;
  let vLift = 0;
  let vGSx = 0;
  let vGSy = 0;
  if (prev && (prev.active || prev.stopping || prev.sprSx)) {
    sx0 = prev.sprSx?.x ?? 1;
    sy0 = prev.sprSy?.x ?? 1;
    lift0 = prev.sprLift?.x ?? 0;
    gSx = prev.sprGlassSx?.x ?? 1;
    gSy = prev.sprGlassSy?.x ?? 1;
    vSx = prev.sprSx?.v ?? 0;
    vSy = prev.sprSy?.v ?? 0;
    vLift = prev.sprLift?.v ?? 0;
    vGSx = prev.sprGlassSx?.v ?? 0;
    vGSy = prev.sprGlassSy?.v ?? 0;
  } else {
    const p = readCurrentPupilScaleXY();
    sx0 = p.sx;
    sy0 = p.sy;
    if (eyeJellyRoot) {
      gSx = eyeJellyRoot.scale.x;
      gSy = eyeJellyRoot.scale.y;
    }
  }

  // 이전 INSERT 눈 FX → DRAG_WAIT에 양보 (오브제 respawn은 유지)
  if (objectInsert && objectInsert.name !== objectDrag?.name) {
    objectInsert.yieldEyesToDrag = true;
    objectInsert.pupilBounceMul = 1;
    objectInsert.pupilGulpMul = 1;
  }

  const plGaze = ensurePupilLookState();
  const atGaze = isIntroAtGaze(cfg);
  dragWait = {
    active: true,
    mode: cfg.introPulse !== false ? "introPulse" : "introGrow",
    // introPulse → loop | (구) introGrow → introTremble → loop
    modeT: 0,
    stopping: false,
    stopT: 0,
    cycleT: 0,
    lockedHeightMul: 1,
    lockedTimeMul: 1,
    nearLocked: false,
    pendingHover: false,
    lastPhase: "",
    tgt: {
      sx: 1,
      sy: 1,
      lift: 0,
    },
    /** 스프링 위에 가산하는 떨림(스케일·오프셋) — introTremble 플래그 ON일 때만 */
    addTremble: { dSx: 0, dSy: 0, offX: 0, offY: 0 },
    sprSx: { x: sx0, v: vSx },
    sprSy: { x: sy0, v: vSy },
    sprLift: { x: lift0, v: vLift },
    glassTgt: { sx: 1, sy: 1 },
    sprGlassSx: { x: gSx, v: vGSx },
    sprGlassSy: { x: gSy, v: vGSy },
    pose: { sx: sx0, sy: sy0, lift: lift0 },
    sprContactSx: { x: 1, v: 0 },
    sprContactSy: { x: 1, v: 0 },
    wasWallContact: false,
    contact: null,
    seekOverride: null,
    holdIntroPulse: null,
    // 시선 자리 인트로: 잡는 순간의 curOff 고정
    introAtGaze: atGaze,
    frozenOffL: {
      x: plGaze?.curOffL?.x || 0,
      y: plGaze?.curOffL?.y || 0,
    },
    frozenOffR: {
      x: plGaze?.curOffR?.x || 0,
      y: plGaze?.curOffR?.y || 0,
    },
    rCenterRemain: 0,
    rCenterU0: 1,
    cyclePlan: null,
    cycleIndex: 0,
    cycleLog: [],
    prevPattern: "normal",
    prevVariation: null,
    patternStreak: 0,
    sinceVariation: 99,
    speedMulLive: 1,
    speedMulTarget: 1,
    speedDecayT: 0,
    speedDecayFrom: null,
    debugHud: false,
    eyeL: null,
    eyeR: null,
    wallHitLog: [],
  };
  ensureDragWaitEyeSprings();
  // 인트로 유리 안 — atGaze면 오프셋 푸시, 아니면 restDrop
  if (cfg.introPulse !== false) ensureIntroPulseInsideGlass(cfg);
  else ensureDragWaitRestClearance(cfg);
  clearPupilIntroWave();
  if (Math.abs(gSx - 1) > 0.001 || Math.abs(gSy - 1) > 0.001) {
    ensureDragWaitJelly();
  }
}

function stopDragWait(immediate = false) {
  if (!dragWait) return;
  clearPupilIntroWave();
  if (immediate || !dragWait.active) {
    dragWait = null;
    clearDragWaitJellyIfOwned();
    return;
  }
  dragWait.mode = "stopping";
  dragWait.stopping = true;
  dragWait.stopT = 0;
  dragWait.pendingHover = false;
  dragWait.tgt.sx = 1;
  dragWait.tgt.sy = 1;
  dragWait.tgt.lift = 0;
  dragWait.glassTgt.sx = 1;
  dragWait.glassTgt.sy = 1;
}

/** DRAG_WAIT 벽 찌부 — 유리 SDF/곡률 헬퍼 */
function dragWaitGlassSpec() {
  const st = ensurePupilLookState();
  if (!st?.balls) return null;
  return {
    st,
    cL: st.balls.left.c,
    gL: st.balls.left.r,
    cR: st.balls.right.c,
    gR: st.balls.right.r,
  };
}

function dragWaitPupilRadius(side) {
  const st = ensurePupilLookState();
  const halfH = getPupilRestHalfH(side);
  // 보이는 실루엣 기준 — look용 작은 r이면 유리 밖으로 새어 보임
  return Math.max(12, halfH);
}

/**
 * 기하 중심(월드 XY): rest + off.
 * centerPivot=true(벽 찌부 렌더)면 halfH 하단피벗 보정 없음 — 검사·렌더 일치 필수.
 */
function dragWaitPupilCenter(side, lift, offX, sy = 1, centerPivot = false) {
  const st = ensurePupilLookState();
  const rest = side === "L" ? st.restWorldL : st.restWorldR;
  const halfH = getPupilRestHalfH(side);
  if (!rest) return { x: 0, y: 0, halfH };
  const drop = dragWait?.restDropY || 0;
  const pivot = centerPivot ? 0 : halfH * ((sy || 1) - 1);
  return {
    x: rest.x + (offX != null ? offX : 0),
    y: rest.y - drop + (lift || 0) + pivot,
    halfH,
    rest,
    centerPivot: !!centerPivot,
    restDropY: drop,
  };
}

/** 접점 유리 안쪽 윤곽 곡률 반지름 — 목(양공 경계)은 자동 축소 */
function glassCurvatureRadiusAt(px, py, cL, gL, cR, gR) {
  const dL = Math.hypot(px - cL.x, py - cL.y);
  const dR = Math.hypot(px - cR.x, py - cR.y);
  const sL = dL - gL;
  const sR = dR - gR;
  const activeR = sL <= sR ? gL : gR;
  const otherGap = Math.abs(sL - sR);
  const soft = Math.max(6, activeR * 0.12);
  const neck = Math.exp(-otherGap / soft);
  return Math.max(activeR * 0.18, activeR * (1 - 0.78 * neck));
}

/**
 * 타원 윤곽 샘플 vs 유리 외부 최대 돌출(px).
 * a=접선 반경, b=법선 반경, n=바깥 법선, rot는 n 각도.
 */
function ellipseOutsideMax(cx, cy, a, b, nx, ny, samples, inset = 0) {
  const g = dragWaitGlassSpec();
  if (!g) return 0;
  const nLen = Math.hypot(nx, ny) || 1;
  const nxx = nx / nLen;
  const nyy = ny / nLen;
  const tx = -nyy;
  const ty = nxx;
  let maxOut = 0;
  const n = Math.max(16, samples | 0);
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    // local: +Y = normal, +X = tangent
    const lx = a * ca;
    const ly = b * sa;
    const px = cx + tx * lx + nxx * ly;
    const py = cy + ty * lx + nyy * ly;
    const d =
      sdfGlassUnionXY(px, py, g.cL, g.gL, g.cR, g.gR) + inset;
    if (d > maxOut) maxOut = d;
  }
  return maxOut;
}

/**
 * 기준 위치 동공 윗면 → 유리 안쪽 윗면 거리(보드 px).
 * 렌더 실루엣(상승 스케일·하단 피벗)이 딱 닿는 lift. 넘침 예산 없음.
 */
function estimateDragWaitWallTapLift(side = "L") {
  const cfg = dragWaitCfg();
  const g = dragWaitGlassSpec();
  if (!g) return cfg.thudLiftPx ?? 22;
  const rest = side === "L" ? g.st.restWorldL : g.st.restWorldR;
  if (!rest) return cfg.thudLiftPx ?? 22;
  const air = cfg.airStretchMax || {};
  const sx = cfg.simpleLoop
    ? air.sx ?? cfg.simpleLoopRiseSx ?? 0.95
    : 1;
  const sy = cfg.simpleLoop
    ? air.sy ?? cfg.simpleLoopRiseSy ?? 1.06
    : 1;
  let lo = 0;
  let hi = Math.max(40, (g.gL + g.gR) * 0.65);
  const signedAt = (lift) => {
    const m = measurePupilGlassOverflow(side, sx, sy, lift, 0, 0, false);
    return m.signedTop != null ? m.signedTop : m.signedMax;
  };
  if (signedAt(0) > 0.02) return 0;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) * 0.5;
    if (signedAt(mid) <= 0) lo = mid;
    else hi = mid;
  }
  return Math.max(0, lo);
}

/** 기준 위치에서 유리까지 위쪽 여유(안쪽 +, 밖 −). 윗면 점만 (측면 침투 무시). */
function measureDragWaitTopClearance(side = "L") {
  const cfg = dragWaitCfg();
  const g = dragWaitGlassSpec();
  if (!g) return 0;
  const inset = Math.max(0, Math.min(1.5, Number(cfg.wallContactInset ?? 0.5)));
  const r = dragWaitPupilRadius(side);
  const c = dragWaitPupilCenter(side, 0, 0, 1, false);
  const topY = c.y + r;
  return -(sdfGlassUnionXY(c.x, topY, g.cL, g.gL, g.cR, g.gR) + inset);
}

/** 동공 x에서 유리 안쪽 윗면 월드 Y (딱 닿는 점). */
function glassInnerTopYAtX(side, x) {
  const cfg = dragWaitCfg();
  const g = dragWaitGlassSpec();
  if (!g) return 0;
  const inset = Math.max(0, Math.min(1.5, Number(cfg.wallContactInset ?? 0.5)));
  const rest = dragWaitPupilCenter(side, 0, 0, 1, false);
  const x0 = x != null ? x : rest.rest?.x ?? 0;
  let lo = rest.y;
  let hi = rest.y + Math.max(40, (g.gL + g.gR) * 0.8);
  const sdf = (y) => sdfGlassUnionXY(x0, y, g.cL, g.gL, g.cR, g.gR) + inset;
  if (sdf(lo) > 0) return lo;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) * 0.5;
    if (sdf(mid) <= 0) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * 벽까지 여유 < r×0.5 이면 기준 위치를 칸 아래로 (높이는 줄이지 않음).
 * restDrop 반영 후 여유·뚱 높이 재계산.
 */
function ensureDragWaitRestClearance(cfg = dragWaitCfg()) {
  if (!dragWait) return { restDropY: 0, clearance: 0, touchLift: 0 };
  dragWait.restDropY = 0;
  const r = Math.max(dragWaitPupilRadius("L"), dragWaitPupilRadius("R"));
  const need = r * 0.5;
  const clear0 = Math.min(
    measureDragWaitTopClearance("L"),
    measureDragWaitTopClearance("R")
  );
  let drop = 0;
  if (clear0 < need) drop = need - clear0;
  dragWait.restDropY = Math.max(0, drop);
  const clear1 = Math.min(
    measureDragWaitTopClearance("L"),
    measureDragWaitTopClearance("R")
  );
  const touchLift = Math.min(
    estimateDragWaitWallTapLift("L"),
    estimateDragWaitWallTapLift("R")
  );
  dragWait.topClearance = clear1;
  dragWait.touchLiftMax = touchLift;
  dragWait.loopPupilScale = cfg.simpleLoop
    ? cfg.simpleLoopBaseScale ?? 1
    : cfg.dragBaseScale ?? 1.12;
  return {
    restDropY: dragWait.restDropY,
    clearance: clear1,
    clearance0: clear0,
    touchLift,
    pupilR: r,
    need,
  };
}

/**
 * 경로(prev→next)에서 원형 동공이 유리에 처음 닿는 순간.
 * 미접촉이면 null.
 */
function sweepPupilWallHit(side, x0, y0, x1, y1, r, inset) {
  const g = dragWaitGlassSpec();
  if (!g) return null;
  const steps = 12;
  let prevPen = 0;
  for (let s = 0; s <= steps; s++) {
    const u = s / steps;
    const cx = x0 + (x1 - x0) * u;
    const cy = y0 + (y1 - y0) * u;
    // 원 윤곽 최대 외부 돌출
    let maxPen = 0;
    let hitX = cx;
    let hitY = cy + r;
    const nSamp = 20;
    for (let i = 0; i < nSamp; i++) {
      const ang = (i / nSamp) * Math.PI * 2;
      const px = cx + Math.cos(ang) * r;
      const py = cy + Math.sin(ang) * r;
      const d =
        sdfGlassUnionXY(px, py, g.cL, g.gL, g.cR, g.gR) + inset;
      if (d > maxPen) {
        maxPen = d;
        hitX = px;
        hitY = py;
      }
    }
    if (maxPen > 0.02) {
      // 접점 ≈ 최대 돌출 점, 법선 = SDF grad
      const grad = gradSdfGlassUnionXY(hitX, hitY, g.cL, g.gL, g.cR, g.gR);
      const nLen = Math.hypot(grad.x, grad.y) || 1;
      const nx = grad.x / nLen;
      const ny = grad.y / nLen;
      // 접촉면을 유리 안쪽에 붙임
      const contactX = hitX - nx * maxPen;
      const contactY = hitY - ny * maxPen;
      const Rlocal = glassCurvatureRadiusAt(
        contactX,
        contactY,
        g.cL,
        g.gL,
        g.cR,
        g.gR
      );
      return {
        u,
        cx,
        cy,
        contactX,
        contactY,
        nx,
        ny,
        Rlocal,
        pen: maxPen,
        prevPen,
      };
    }
    prevPen = maxPen;
  }
  return null;
}

/** 법선 타원 찌부 파라미터 산출 + 내부 유지 보정 */
function buildWallEllipsePose(side, hit, hopSx, hopSy, hopLift, offX) {
  const cfg = dragWaitCfg();
  const r = dragWaitPupilRadius(side);
  const inset = Math.max(0, Math.min(1.5, Number(cfg.wallContactInset ?? 0.5)));
  const bTarget = r * (cfg.wallSquashNormal ?? 0.62);
  const aTarget = r * (cfg.wallStretchTangentTarget ?? 1.4);
  const aCap = Math.sqrt(Math.max(1e-3, bTarget * hit.Rlocal));
  let b = bTarget;
  let a = Math.min(aTarget, aCap);
  const minFrac = cfg.wallMinTangentFrac ?? 0.95;
  // 목 등 곡률로 a가 너무 줄면 벽 충돌 포기 → 일반 착지
  if (a < r * minFrac) {
    return { skipWall: true, reason: "neckNarrow", a, aCap, Rlocal: hit.Rlocal };
  }

  const nx = hit.nx;
  const ny = hit.ny;
  // 중심 = 접점 − n·b (안쪽)
  let cx = hit.contactX - nx * b;
  let cy = hit.contactY - ny * b;
  const samples = Math.max(32, cfg.wallContourSamples ?? 32);

  // 삐져나오면 중심 안쪽 보정 → 그래도면 a 축소
  for (let iter = 0; iter < 10; iter++) {
    const out = ellipseOutsideMax(cx, cy, a, b, nx, ny, samples, inset);
    if (out <= 1e-3) break;
    cx -= nx * out;
    cy -= ny * out;
    const out2 = ellipseOutsideMax(cx, cy, a, b, nx, ny, samples, inset);
    if (out2 <= 1e-3) break;
    a = Math.max(r * 0.85, a * (1 - out2 / Math.max(a, 1)));
  }
  const outFinal = ellipseOutsideMax(cx, cy, a, b, nx, ny, samples, inset);
  // 접촉면 거리(접점 ↔ 유리): inset 목표
  const g = dragWaitGlassSpec();
  const contactDist =
    sdfGlassUnionXY(
      hit.contactX,
      hit.contactY,
      g.cL,
      g.gL,
      g.cR,
      g.gR
    ) + inset;

  const rest = dragWaitPupilCenter(side, 0, 0, 1, false);
  const liftOut = cy - rest.y;
  const offOut = cx - (rest.rest?.x ?? 0);
  // local Y=법선, X=접선 → sx=a/r, sy=b/r
  const sxWall = a / r;
  const syWall = b / r;
  // 일반 착지 스쿼시와 max 선택용 변형량
  const wallDef = Math.max(Math.abs(sxWall - 1), Math.abs(syWall - 1));
  const hopDef = Math.max(Math.abs(hopSx - 1), Math.abs(hopSy - 1));
  const useWall = wallDef >= hopDef;

  // 법선이 +Y에 가깝면 rot≈0. atan2(nx,ny): local +Y → world n
  const rotZ = Math.atan2(nx, ny);

  return {
    skipWall: false,
    hit: true,
    useWall,
    a,
    b,
    r,
    nx,
    ny,
    rotZ,
    sxOut: useWall ? sxWall : hopSx,
    syOut: useWall ? syWall : hopSy,
    liftOut: useWall ? liftOut : hopLift,
    offX: useWall ? offOut : offX,
    contactX: hit.contactX,
    contactY: hit.contactY,
    Rlocal: hit.Rlocal,
    aCap,
    contactDist,
    outFinal,
    inset,
  };
}

/**
 * 하위 호환 + seek용: 축정렬 침투량.
 */
function measureDragWaitWallPenetration(sx, sy, lift, offX = 0, side = "L") {
  const g = dragWaitGlassSpec();
  if (!g) return { top: 0, side: 0, max: 0 };
  const cfg = dragWaitCfg();
  const inset = Math.max(0, Number(cfg.wallContactInset ?? 0.5));
  const r = dragWaitPupilRadius(side);
  const c = dragWaitPupilCenter(side, lift, offX, sy);
  const rx = r * Math.max(0.05, sx);
  const ry = r * Math.max(0.05, sy);
  let top = 0;
  let sidePen = 0;
  for (let i = 0; i < 32; i++) {
    const ang = (i / 32) * Math.PI * 2;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const px = c.x + rx * cos;
    const py = c.y + ry * sin;
    const d = sdfGlassUnionXY(px, py, g.cL, g.gL, g.cR, g.gR) + inset;
    if (d <= 0) continue;
    if (sin > 0.35) top = Math.max(top, d);
    if (Math.abs(cos) > 0.5) sidePen = Math.max(sidePen, d);
  }
  return { top, side: sidePen, max: Math.max(top, sidePen) };
}

/**
 * seek/폴백용 축정렬 접촉 찌부 — 런타임 루프는 타원 FSM 사용.
 */
function computeDragWaitContactSquash(sx, sy, lift, offX = 0, side = "L") {
  const cfg = dragWaitCfg();
  const inset = Math.max(0, Number(cfg.wallContactInset ?? 0.5));
  const r = dragWaitPupilRadius(side);
  const c0 = dragWaitPupilCenter(side, lift, offX, sy);
  const hit = sweepPupilWallHit(
    side,
    c0.x,
    c0.y - Math.max(0, lift) - 2,
    c0.x,
    c0.y,
    r * Math.max(sx, sy),
    inset
  );
  if (!hit) {
    return {
      sxMul: 1,
      syMul: 1,
      hit: false,
      hitTop: false,
      hitSide: false,
      pen: { top: 0, side: 0, max: 0 },
      maxLift: null,
      liftOut: lift,
      sxOut: sx,
      syOut: sy,
      rotZ: 0,
    };
  }
  const built = buildWallEllipsePose(side, hit, sx, sy, lift, offX);
  if (built.skipWall) {
    // 목: lift만 경계에 정지
    const pen = measureDragWaitWallPenetration(sx, sy, lift, offX, side);
    let liftOut = lift;
    if (pen.max > 0.05) liftOut = Math.max(0, lift - pen.max);
    return {
      sxMul: 1,
      syMul: 1,
      hit: false,
      hitTop: false,
      hitSide: false,
      skipWall: true,
      pen,
      liftOut,
      sxOut: sx,
      syOut: sy,
      rotZ: 0,
    };
  }
  return {
    sxMul: built.sxOut / Math.max(1e-6, sx),
    syMul: built.syOut / Math.max(1e-6, sy),
    hit: true,
    hitTop: Math.abs(hit.ny) > 0.55,
    hitSide: Math.abs(hit.nx) > 0.55,
    pen: { top: hit.pen, side: hit.pen, max: hit.pen },
    penAfter: { max: built.outFinal, top: built.outFinal, side: built.outFinal },
    maxLift: built.liftOut,
    liftOut: built.liftOut,
    sxOut: built.sxOut,
    syOut: built.syOut,
    rotZ: built.rotZ,
    offX: built.offX,
    ellipse: built,
  };
}

/**
 * 일반 스쿼시 vs 벽 찌부 — 곱하지 않고 변형이 큰 쪽만.
 * Z·회전은 호출측 유지.
 */
function mergeHopAndWallSquash(hopSx, hopSy, hopLift, wall) {
  if (!wall?.hit) {
    return {
      sx: hopSx,
      sy: hopSy,
      lift: hopLift,
      wallHit: false,
      rotZ: 0,
      offX: wall?.offX,
    };
  }
  const pick = (hop, wallV) => {
    const dH = Math.abs(hop - 1);
    const dW = Math.abs(wallV - 1);
    return dW > dH ? wallV : hop;
  };
  const sx = pick(hopSx, wall.sxOut);
  const sy = pick(hopSy, wall.syOut);
  const useWallScales =
    Math.abs(sx - wall.sxOut) < 1e-6 && Math.abs(sy - wall.syOut) < 1e-6;
  return {
    sx,
    sy,
    lift: wall.liftOut < hopLift - 1e-3 ? wall.liftOut : hopLift,
    wallHit: true,
    rotZ: useWallScales ? wall.rotZ || 0 : 0,
    offX: wall.offX,
    ellipse: wall.ellipse || null,
  };
}

/** 양안 각각 포즈(높이·스쿼시·벽 회전). scale.z 불변. */
function applyDragWaitPoseDual(poseL, poseR) {
  const st = ensurePupilLookState();
  if (!pupilLeftRoot || !pupilRightRoot || !st.restLocalL) return;
  const restDrop = dragWait?.restDropY || 0;
  const applyOne = (root, restLocal, restScale, pose, curOff, side) => {
    const offX = pose.offX != null ? Number(pose.offX) : 0;
    const offY = pose.offY != null ? Number(pose.offY) : 0;
    const lift = pose.lift || 0;
    const rotZ = pose.rotZ || 0;
    const sx = pose.sx;
    const sy = pose.sy;
    // 벽 찌부(윗면 포함 rot≈0): 기하 중심 = rest+offset. 하단 피벗 금지
    const wallPose = !!pose.wallHit;
    // offY=시선/인트로 자리, lift=점프 높이(가산)
    curOff.set(offX, offY + lift);
    // 벽 접촉 중에는 평소 클램프로 떨어뜨리지 않음
    if (!wallPose && useUnionPupilClamp()) {
      clampCurOffToUnion(st, side);
    }
    const halfH = getPupilRestHalfH(side);
    const yBase = restLocal.y - restDrop + curOff.y;
    if (wallPose) {
      root.position.set(restLocal.x + curOff.x, yBase, restLocal.z);
      root.rotation.z = rotZ || 0;
    } else {
      root.position.set(
        restLocal.x + curOff.x,
        yBase + halfH * (sy - 1),
        restLocal.z
      );
      root.rotation.z = 0;
    }
    root.scale.set(restScale.x * sx, restScale.y * sy, restScale.z);
  };
  applyOne(
    pupilLeftRoot,
    st.restLocalL,
    st.restScaleL,
    poseL,
    st.curOffL,
    "L"
  );
  applyOne(
    pupilRightRoot,
    st.restLocalR,
    st.restScaleR,
    poseR,
    st.curOffR,
    "R"
  );
  updatePupilOverlapUniforms(poseL, poseR);
}

function applyDragWaitPose(sx, sy, liftY, offX = 0) {
  applyDragWaitPoseDual(
    { sx, sy, lift: liftY, offX },
    { sx, sy, lift: liftY, offX }
  );
}

function lockDragWaitNear(cfg) {
  if (!dragWait) return;
  if (cfg.nearReactEnabled === false) {
    dragWait.lockedHeightMul = 1;
    dragWait.lockedTimeMul = 1;
    dragWait.nearLocked = true;
    return;
  }
  const near = objectDrag?.active ? dragWaitNear01(objectDrag) : 0;
  dragWait.lockedHeightMul = lerp(1, cfg.nearHeightMul ?? 1.5, near);
  dragWait.lockedTimeMul = lerp(1, cfg.nearTimeMul ?? 0.7, near);
  dragWait.nearLocked = true;
}

/** 드래그 포인터 속도 샘플(클라 px) — updateObjectDragPointer가 채움 */
let dragPointerSpeedHist = [];

function pushDragPointerSpeedSample(clientX, clientY) {
  const now = performance.now();
  dragPointerSpeedHist.push({ t: now, x: clientX, y: clientY });
  if (dragPointerSpeedHist.length > 80) dragPointerSpeedHist.shift();
  // 1초 이상 오래된 샘플 제거
  while (
    dragPointerSpeedHist.length &&
    now - dragPointerSpeedHist[0].t > 1000
  ) {
    dragPointerSpeedHist.shift();
  }
}

/** 최근 speedWindowSec 커서 속도(px/s) → 0~1 */
function measureDragPointerSpeed01(cfg) {
  const win = Math.max(0.05, cfg.speedWindowSec ?? 0.2) * 1000;
  const now = performance.now();
  // 드래그 전용 히스토리 우선, 없으면 pupil look 보드 히스토리
  let hist = dragPointerSpeedHist;
  if (!hist || hist.length < 2) {
    const st = ensurePupilLookState();
    hist = st?.pointerHistory;
  }
  if (!hist || hist.length < 2) return 0;
  let dist = 0;
  let dtMs = 0;
  for (let i = 1; i < hist.length; i++) {
    const a = hist[i - 1];
    const b = hist[i];
    if (now - b.t > win) continue;
    dist += Math.hypot(b.x - a.x, b.y - a.y);
    dtMs += Math.max(0, b.t - a.t);
  }
  if (dtMs < 16) return 0;
  const pxPerSec = dist / (dtMs / 1000);
  const ref = Math.max(200, cfg.speedRefPxPerSec ?? 900);
  return Math.max(0, Math.min(1, pxPerSec / ref));
}

function setDragWaitGlassTarget(mul, cfg) {
  if (!dragWait) return;
  if (!(mul > 0)) {
    dragWait.glassTgt.sx = 1;
    dragWait.glassTgt.sy = 1;
    return;
  }
  ensureDragWaitJelly();
  const amp = (cfg.glassJellyMul ?? 0.25) * mul;
  dragWait.glassTgt.sx = 1 + (INSERT?.jellyAmpX ?? 0.06) * amp;
  dragWait.glassTgt.sy = 1 - (INSERT?.jellyAmpY ?? 0.05) * amp;
}

function ensureDragWaitEyeSprings() {
  if (!dragWait.eyeL) {
    dragWait.eyeL = {
      sprSx: { x: dragWait.sprSx?.x ?? 1, v: 0 },
      sprSy: { x: dragWait.sprSy?.x ?? 1, v: 0 },
      sprLift: { x: dragWait.sprLift?.x ?? 0, v: 0 },
      tgt: { sx: 1, sy: 1, lift: 0 },
      wasLand: false,
      wasWall: false,
      wallFsm: null,
      prevCx: null,
      prevCy: null,
      allowWallTap: false,
      wallTapArmed: true,
    };
  }
  if (!dragWait.eyeR) {
    dragWait.eyeR = {
      sprSx: { x: dragWait.sprSx?.x ?? 1, v: 0 },
      sprSy: { x: dragWait.sprSy?.x ?? 1, v: 0 },
      sprLift: { x: dragWait.sprLift?.x ?? 0, v: 0 },
      tgt: { sx: 1, sy: 1, lift: 0 },
      wasLand: false,
      wasWall: false,
      wallFsm: null,
      prevCx: null,
      prevCy: null,
      allowWallTap: false,
      wallTapArmed: true,
    };
  }
}

function logDragWaitWallHit(side, built, phase) {
  if (!dragWait) return;
  dragWait.wallHitLog = dragWait.wallHitLog || [];
  dragWait.wallHitLog.push({
    t: performance.now(),
    side,
    phase,
    contact: built.contactX != null
      ? [+built.contactX.toFixed(2), +built.contactY.toFixed(2)]
      : null,
    Rlocal: +(built.Rlocal ?? 0).toFixed(2),
    a: +(built.a ?? 0).toFixed(2),
    b: +(built.b ?? 0).toFixed(2),
    contactDist: +(built.contactDist ?? 0).toFixed(3),
    outMax: +(built.outFinal ?? 0).toFixed(3),
  });
  if (dragWait.wallHitLog.length > 40) dragWait.wallHitLog.shift();
}

/**
 * 원래 궤적 윤곽 vs 유리: 최대 돌출·접점·법선.
 * centerPivot은 렌더(wallHit)와 동일해야 outMax가 화면과 맞음.
 * 상승 중에는 호출해도 위치를 깎지 않음 — 넘침 측정만.
 */
function measurePupilGlassOverflow(
  side,
  sx,
  sy,
  lift,
  offX,
  rotZ = 0,
  centerPivot = false,
  insetOverride = null
) {
  const cfg = dragWaitCfg();
  const g = dragWaitGlassSpec();
  const r = dragWaitPupilRadius(side);
  const inset =
    insetOverride != null
      ? Math.max(0, Number(insetOverride) || 0)
      : Math.max(0, Math.min(1.5, Number(cfg.wallContactInset ?? 0.5)));
  const rest = dragWaitPupilCenter(side, 0, 0, 1, false);
  if (!g || !rest.rest) {
    return {
      outMax: 0,
      overflow: 0,
      signedMax: 0,
      nx: 0,
      ny: 1,
      contactX: 0,
      contactY: 0,
      Rlocal: r,
      r,
      inset,
      centerPivot: !!centerPivot,
    };
  }
  const c = dragWaitPupilCenter(side, lift, offX, sy, centerPivot);
  const cx = c.x;
  const cy = c.y;
  const rx = r * Math.max(0.05, sx);
  const ry = r * Math.max(0.05, sy);
  const ca = Math.cos(rotZ || 0);
  const sa = Math.sin(rotZ || 0);
  const samples = Math.max(24, cfg.wallContourSamples ?? 32);
  let signedMax = -1e9;
  let signedTop = -1e9;
  let hx = cx;
  let hy = cy + ry;
  for (let i = 0; i < samples; i++) {
    const ang = (i / samples) * Math.PI * 2;
    const lx = rx * Math.cos(ang);
    const ly = ry * Math.sin(ang);
    const px = cx + ca * lx - sa * ly;
    const py = cy + sa * lx + ca * ly;
    const d = sdfGlassUnionXY(px, py, g.cL, g.gL, g.cR, g.gR) + inset;
    if (d > signedMax) {
      signedMax = d;
      hx = px;
      hy = py;
    }
    // 윗곡선 쪽 샘플 (local +Y / 월드 위)
    if (ly > ry * 0.35 || py >= cy + ry * 0.35) {
      if (d > signedTop) signedTop = d;
    }
  }
  if (signedMax < -1e8) signedMax = 0;
  if (signedTop < -1e8) signedTop = signedMax;
  const outMax = Math.max(0, signedMax);
  const topOverflow = Math.max(0, signedTop);
  const gr = gradSdfGlassUnionXY(hx, hy, g.cL, g.gL, g.cR, g.gR);
  const nLen = Math.hypot(gr.x, gr.y) || 1;
  const nx = gr.x / nLen;
  const ny = gr.y / nLen;
  const contactX = hx - nx * Math.max(0, outMax);
  const contactY = hy - ny * Math.max(0, outMax);
  const Rlocal = glassCurvatureRadiusAt(
    contactX,
    contactY,
    g.cL,
    g.gL,
    g.cR,
    g.gR
  );
  return {
    outMax,
    overflow: outMax,
    topOverflow,
    signedMax,
    signedTop,
    nx,
    ny,
    contactX,
    contactY,
    Rlocal,
    r,
    inset,
    cx,
    cy,
    centerPivot: !!centerPivot,
  };
}

function wallSquishCfg(cfg = dragWaitCfg()) {
  const w = cfg.WALL_SQUISH || {};
  return {
    contourBend: !!(cfg.wallContourBend ?? w.contourBend ?? false),
    syMin: Math.max(
      0.35,
      Number(w.syMin ?? cfg.wallSquashNormalMin ?? 0.6)
    ),
    sxSpread: Math.max(
      0,
      Number(w.sxSpread ?? cfg.wallSquashSxSpread ?? 0.6)
    ),
    rebound: Number(w.rebound ?? cfg.wallReboundStretch ?? 1.12),
  };
}

/** 뛰기 스쿼시 vs 벽 납작 — 변형량 큰 쪽만 (곱하지 않음) */
function pickHopOrWallScale(hopS, wallS) {
  return Math.abs(wallS - 1) >= Math.abs(hopS - 1) ? wallS : hopS;
}

/**
 * 보존: 법선 회전 + 곡면 피팅 찌부 (wallContourBend=true 일 때만).
 */
function poseFromOverflowSquashOrientedBend(
  side,
  hopSx,
  hopSy,
  hopLift,
  hopOffX,
  m
) {
  const cfg = dragWaitCfg();
  const r = m.r || dragWaitPupilRadius(side);
  const overflow = Math.max(0, m.overflow || 0);
  const ref = Math.max(8, Number(cfg.wallOverflowRefPx ?? 28));
  const syMin = Math.max(0.35, Number(cfg.wallSquashNormalMin ?? 0.6));
  const u = Math.min(1, overflow / ref);
  let syWall = hopSy * (1 - u) + syMin * u;
  syWall = Math.max(syMin, Math.min(hopSy, syWall));
  let b = r * syWall;
  const aTarget = r * Math.max(hopSx, Number(cfg.wallStretchTangentTarget ?? 1.35));
  const aCap = Math.sqrt(Math.max(1e-3, b * Math.max(8, m.Rlocal || r)));
  let a = Math.min(aTarget, aCap);
  a = Math.max(r * 0.85, a);
  const nx = m.nx;
  const ny = m.ny;
  let cx = m.contactX - nx * b;
  let cy = m.contactY - ny * b;
  const samples = Math.max(24, cfg.wallContourSamples ?? 32);
  const inset = m.inset ?? 0.5;
  for (let iter = 0; iter < 10; iter++) {
    const out = ellipseOutsideMax(cx, cy, a, b, nx, ny, samples, inset);
    if (out <= 1e-3) break;
    cx -= nx * out;
    cy -= ny * out;
    const out2 = ellipseOutsideMax(cx, cy, a, b, nx, ny, samples, inset);
    if (out2 <= 1e-3) break;
    a = Math.max(r * 0.8, a * (1 - out2 / Math.max(a, 1)));
  }
  const outFinal = ellipseOutsideMax(cx, cy, a, b, nx, ny, samples, inset);
  const rest = dragWaitPupilCenter(side, 0, 0, 1, false);
  // rest.y already includes restDrop — wallHit center pivot matches
  const lift = cy - rest.y;
  const offX = cx - (rest.rest?.x ?? 0);
  const sxWall = a / r;
  const rotZ = Math.atan2(nx, ny);
  return {
    sx: sxWall,
    sy: b / r,
    lift,
    offX,
    rotZ,
    wallHit: true,
    overflow,
    trajLift: hopLift,
    ellipse: { a, b, nx, ny, Rlocal: m.Rlocal },
    wall: {
      hit: true,
      phase: "squashBend",
      sxOut: sxWall,
      syOut: b / r,
      liftOut: lift,
      rotZ,
      offX,
      overflow,
      trajLift: hopLift,
      ellipse: { a, b },
      penAfter: { max: outFinal },
      outFinal,
      Rlocal: m.Rlocal,
      a,
      b,
      contactX: m.contactX,
      contactY: m.contactY,
    },
  };
}

/**
 * 한 덩어리 축정렬 납작+가로 퍼짐. 피벗=접촉면 쪽 가장자리.
 * rotZ=0, 윤곽은 매끈한 타원만 (곡면 휨 없음).
 */
function poseFromOverflowFlatSquash(side, hopSx, hopSy, hopLift, hopOffX, m) {
  const cfg = dragWaitCfg();
  const sq = wallSquishCfg(cfg);
  const r = m.r || dragWaitPupilRadius(side);
  const overflow = Math.max(0, m.overflow || 0);
  const ref = Math.max(8, Number(cfg.wallOverflowRefPx ?? 28));
  const u = Math.min(1, overflow / ref);
  const rest = dragWaitPupilCenter(side, 0, 0, 1);
  const free = dragWaitPupilCenter(side, hopLift, hopOffX, hopSy);
  const nx = m.nx || 0;
  const ny = m.ny || 1;
  const topish = Math.abs(ny) >= Math.abs(nx);

  // 압축축 스케일 (넘침↑ → 납작, 최소 syMin)
  let squash = 1 * (1 - u) + sq.syMin * u;
  squash = Math.max(sq.syMin, Math.min(1, squash));
  let sxWall;
  let syWall;
  if (topish) {
    syWall = squash;
    sxWall = 1 + (1 - syWall) * sq.sxSpread;
  } else {
    sxWall = squash;
    syWall = 1 + (1 - sxWall) * sq.sxSpread;
  }
  // 뛰기 스쿼시와 겹치면 변형 큰 쪽만
  sxWall = pickHopOrWallScale(hopSx, sxWall);
  syWall = pickHopOrWallScale(hopSy, syWall);
  // pick 후에도 WALL_SQUISH 관계 유지(윗면): sx = 1+(1-sy)*spread if wall sy won
  if (topish && Math.abs(syWall - 1) >= Math.abs(hopSy - 1)) {
    sxWall = Math.max(sxWall, 1 + (1 - syWall) * sq.sxSpread);
  } else if (!topish && Math.abs(sxWall - 1) >= Math.abs(hopSx - 1)) {
    syWall = Math.max(syWall, 1 + (1 - sxWall) * sq.sxSpread);
  }

  // 접촉 가장자리 피벗: 윗면 → top 고정 / 옆면 → side 고정
  let cx = free.x;
  let cy = free.y;
  if (topish) {
    cy = m.contactY - Math.sign(ny || 1) * r * syWall;
    cx = free.x;
  } else {
    cx = m.contactX - Math.sign(nx || 1) * r * sxWall;
    cy = free.y;
  }

  const samples = Math.max(28, cfg.wallContourSamples ?? 32);
  const inset = m.inset ?? 0.5;
  const g = dragWaitGlassSpec();
  const sampleOut = (x, y, sx, sy) => {
    let maxOut = 0;
    let gx = 0;
    let gy = 0;
    if (!g) return { maxOut: 0, gx: 0, gy: 0 };
    for (let j = 0; j < samples; j++) {
      const ang = (j / samples) * Math.PI * 2;
      const px = x + Math.cos(ang) * r * sx;
      const py = y + Math.sin(ang) * r * sy;
      const d = sdfGlassUnionXY(px, py, g.cL, g.gL, g.cR, g.gR) + inset;
      if (d > maxOut) {
        maxOut = d;
        const gr = gradSdfGlassUnionXY(px, py, g.cL, g.gL, g.cR, g.gR);
        gx = gr.x;
        gy = gr.y;
      }
    }
    return { maxOut, gx, gy };
  };

  // 밖으로 남으면: ①안쪽 투영 ②더 납작 ③필요 시 가로도 줄임 (축정렬 유지)
  for (let iter = 0; iter < 16; iter++) {
    const s = sampleOut(cx, cy, sxWall, syWall);
    if (s.maxOut <= 0.02) break;
    const gl = Math.hypot(s.gx, s.gy) || 1;
    cx -= (s.gx / gl) * s.maxOut;
    cy -= (s.gy / gl) * s.maxOut;
    if (topish) {
      syWall = Math.max(sq.syMin, syWall * 0.9);
      sxWall = 1 + (1 - syWall) * sq.sxSpread;
      // 윗면 재부착 시도 — 더 밖으로 나가면 투영 위치 유지
      const cyStick = m.contactY - Math.sign(ny || 1) * r * syWall;
      const stick = sampleOut(cx, cyStick, sxWall, syWall);
      if (stick.maxOut <= s.maxOut) cy = cyStick;
      // 여전히 크면 가로 퍼짐도 축소
      if (iter > 6 && sampleOut(cx, cy, sxWall, syWall).maxOut > 0.05) {
        sxWall = Math.max(1, sxWall * 0.94);
      }
    } else {
      sxWall = Math.max(sq.syMin, sxWall * 0.9);
      syWall = 1 + (1 - sxWall) * sq.sxSpread;
      const cxStick = m.contactX - Math.sign(nx || 1) * r * sxWall;
      const stick = sampleOut(cxStick, cy, sxWall, syWall);
      if (stick.maxOut <= s.maxOut) cx = cxStick;
      if (iter > 6 && sampleOut(cx, cy, sxWall, syWall).maxOut > 0.05) {
        syWall = Math.max(1, syWall * 0.94);
      }
    }
  }

  const outFinal = sampleOut(cx, cy, sxWall, syWall).maxOut;

  const lift = cy - rest.y;
  const offX = cx - (rest.rest?.x ?? 0);
  return {
    sx: sxWall,
    sy: syWall,
    lift,
    offX,
    rotZ: 0,
    wallHit: true,
    overflow,
    trajLift: hopLift,
    ellipse: { a: r * sxWall, b: r * syWall, nx: 0, ny: 1, Rlocal: m.Rlocal },
    wall: {
      hit: true,
      phase: "squashFlat",
      sxOut: sxWall,
      syOut: syWall,
      liftOut: lift,
      rotZ: 0,
      offX,
      overflow,
      trajLift: hopLift,
      ellipse: { a: r * sxWall, b: r * syWall },
      penAfter: { max: outFinal },
      outFinal,
      Rlocal: m.Rlocal,
      a: r * sxWall,
      b: r * syWall,
      contactX: m.contactX,
      contactY: m.contactY,
    },
  };
}

function poseFromOverflowSquash(side, hopSx, hopSy, hopLift, hopOffX, m) {
  const sq = wallSquishCfg();
  if (sq.contourBend) {
    return poseFromOverflowSquashOrientedBend(
      side,
      hopSx,
      hopSy,
      hopLift,
      hopOffX,
      m
    );
  }
  return poseFromOverflowFlatSquash(side, hopSx, hopSy, hopLift, hopOffX, m);
}

function stepOneEyeSpring(eye, dt, k, c, tr, side) {
  const cfg = dragWaitCfg();

  const simple = !!cfg.simpleLoop;
  const maxShapeD = Math.max(0.02, cfg.simpleLoopMaxShapeDelta ?? 0.08);
  const clampShape = (sx, sy) => {
    const psx = eye.prevOutSx != null ? eye.prevOutSx : sx;
    const psy = eye.prevOutSy != null ? eye.prevOutSy : sy;
    const nsx = Math.max(psx - maxShapeD, Math.min(psx + maxShapeD, sx));
    const nsy = Math.max(psy - maxShapeD, Math.min(psy + maxShapeD, sy));
    eye.prevOutSx = nsx;
    eye.prevOutSy = nsy;
    eye.shapeDeltaPeak = Math.max(
      eye.shapeDeltaPeak || 0,
      Math.abs(nsx - psx),
      Math.abs(nsy - psy)
    );
    return { sx: nsx, sy: nsy };
  };

  // 벽 FSM 타이머
  if (eye.wallFsm?.phase === "rebound" || eye.wallFsm?.phase === "squashBrief") {
    eye.wallFsm.t += dt;
    const dur =
      eye.wallFsm.phase === "squashBrief"
        ? Math.max(
            cfg.thudHangSec ?? 0.14,
            cfg.simpleLoopWallSquashDur ?? 0.05
          )
        : cfg.wallReboundTime ?? 0.1;
    if (eye.wallFsm.t >= dur) {
      if (eye.wallFsm.phase === "squashBrief") {
        eye.wallFsm = null;
        // simpleLoop: 하강 전까지 재접촉 허용(스케일 오버슈트 재돌출 방지)
        if (!simple) eye.wallTapArmed = false;
        eye.wasWall = false;
      } else {
        eye.wallFsm = null;
        eye.wasWall = false;
      }
    }
  } else if (
    eye.wallFsm &&
    eye.wallFsm.phase !== "squash" &&
    eye.wallFsm.phase !== "squashBrief"
  ) {
    eye.wallFsm = null;
  }

  // 궤적 스프링 — 착지 시 감쇠↑로 덜렁 1회만
  let cShape = c;
  let cLift = c;
  if (
    simple &&
    eye.tgt.lift < 0.8 &&
    (eye.tgt.sy < 0.92 || eye._landPulse)
  ) {
    cShape = c * 2.4;
    cLift = c * 2.8;
    if (eye.sprLift.v > 0) eye.sprLift.v *= 0.25;
  }
  stepSpring(eye.sprSx, eye.tgt.sx, dt, k, cShape);
  stepSpring(eye.sprSy, eye.tgt.sy, dt, k, cShape);
  stepSpring(eye.sprLift, eye.tgt.lift, dt, k, cLift);
  let hopSx = eye.sprSx.x + (tr?.dSx || 0);
  let hopSy = eye.sprSy.x + (tr?.dSy || 0);
  const hopLift = eye.sprLift.x + (tr?.offY || 0);
  // simpleLoop: 좌우 위치 이동(offX) OFF
  const hopOffX =
    simple || cfg.simpleLoopEnableLrOffX === false
      ? 0
      : tr?.offX != null
        ? tr.offX
        : 0;
  // 인트로 펄스: 원형 스케일 유지 — 루프용 sy≤1.02 컷 금지
  const introPulseLive = dragWait?.mode === "introPulse";
  // 인트로 1.2 잔여 컷 + 착지 눌림(thud/dum land)은 허용
  if (simple && !introPulseLive) {
    const airCfg = cfg.airStretchMax || {};
    const riseSx = airCfg.sx ?? cfg.simpleLoopRiseSx ?? 0.95;
    const riseSy = airCfg.sy ?? cfg.simpleLoopRiseSy ?? 1.06;
    const thudLand = cfg.thudLandSxSy || {};
    const dumLand = cfg.dumLandSxSy || {};
    const landSx = thudLand.sx ?? cfg.simpleLoopLandSx ?? 1.28;
    const landSy = thudLand.sy ?? cfg.simpleLoopLandSy ?? 0.74;
    const dumLandSx = dumLand.sx ?? cfg.simpleLoopDumLandSx ?? 1.18;
    const dumLandSy = dumLand.sy ?? cfg.simpleLoopDumLandSy ?? 0.84;
    const sxCeil = Math.max(landSx, dumLandSx, 1);
    const syFloor = Math.min(landSy, dumLandSy, 0.7);
    const air = hopLift > 1.2 || !!eye.wallFsm;
    if (!air) {
      hopSx = Math.min(hopSx, sxCeil);
      hopSy = Math.max(Math.min(hopSy, 1.02), syFloor);
      if (eye.sprSx.x > sxCeil + 0.02) {
        eye.sprSx.x = sxCeil;
        eye.sprSx.v = Math.min(0, eye.sprSx.v);
      }
      if (eye.sprSy.x > 1.05) {
        eye.sprSy.x = 1;
        eye.sprSy.v = Math.min(0, eye.sprSy.v);
      }
    } else {
      const sxMax = Math.max(riseSx, landSx, dumLandSx, 1);
      const syMax = Math.max(riseSy, 1);
      hopSx = Math.max(
        Math.min(hopSx, sxMax),
        Math.min(riseSx, 1) * 0.85
      );
      hopSy = Math.max(Math.min(hopSy, syMax), syFloor);
    }
  }

  eye.trajPeakLift = Math.max(eye.trajPeakLift || 0, hopLift);
  eye.trajPeakOverflow = eye.trajPeakOverflow || 0;

  // —— simpleLoop: 뚱 꼭대기 머묾 — 납작 → 풀림, 위치 벽 고정·떨림 없음
  if (simple && eye.wallFsm?.phase === "squashBrief") {
    const hang = Math.max(0.05, cfg.thudHangSec ?? 0.14);
    const hold = Math.max(0.02, cfg.thudHangSquashHold ?? 0.05);
    const sx0 = cfg.simpleLoopWallSquashSx ?? 1.12;
    const sy0 = cfg.simpleLoopWallSquashSy ?? 0.82;
    const syRelax = cfg.thudHangRelaxSy ?? 0.92;
    const sxRelax = 1 + (1 - syRelax) * (cfg.wallSquashSxSpread ?? 0.6);
    const ht = eye.wallFsm.t || 0;
    let sxW;
    let syW;
    if (ht <= hold) {
      sxW = sx0;
      syW = sy0;
    } else {
      const u = Math.min(1, (ht - hold) / Math.max(1e-6, hang - hold));
      // 천천히 원형 쪽으로
      const e = u * u * (3 - 2 * u);
      sxW = sx0 + (sxRelax - sx0) * e;
      syW = sy0 + (syRelax - sy0) * e;
    }
    const r = dragWaitPupilRadius(side);
    const rest = dragWaitPupilCenter(side, 0, 0, 1, false);
    const topY =
      eye.wallFsm.glassTopY != null
        ? eye.wallFsm.glassTopY
        : glassInnerTopYAtX(side, rest.rest?.x);
    // 윗면 벽에 고정 (sy 변해도 천장 접촉 유지)
    const cy = topY - r * syW;
    const lift = cy - rest.y;
    eye.prevOutSx = sxW;
    eye.prevOutSy = syW;
    eye.prevCx = rest.rest?.x ?? 0;
    eye.prevCy = cy;
    // 머묾 중 스프링·떨림 잔여 제거
    eye.sprSx.x = sxW;
    eye.sprSy.x = syW;
    eye.sprSx.v = 0;
    eye.sprSy.v = 0;
    eye.sprLift.x = lift;
    eye.sprLift.v = 0;
    const mHit = measurePupilGlassOverflow(side, sxW, syW, lift, 0, 0, true);
    eye.trajPeakOverflow = Math.max(
      eye.trajPeakOverflow || 0,
      mHit.topOverflow || 0
    );
    return {
      side,
      sx: sxW,
      sy: syW,
      lift,
      offX: 0,
      rotZ: 0,
      wallHit: true,
      ellipse: null,
      wall: {
        hit: true,
        phase: "squashBrief",
        overflow: eye.wallFsm.overflow || 0,
        trajLift: hopLift,
        outFinal: mHit.topOverflow || 0,
        sxOut: sxW,
        syOut: syW,
      },
      pulseJelly: false,
      overflow: mHit.topOverflow || 0,
      trajLift: hopLift,
    };
  }

  // 반동 (구 continuous squash 경로)
  if (!simple && eye.wallFsm?.phase === "rebound") {
    const sq = wallSquishCfg(cfg);
    const stretch = sq.rebound;
    const u = Math.min(1, eye.wallFsm.t / Math.max(0.04, cfg.wallReboundTime ?? 0.1));
    const topish = Math.abs(eye.wallFsm.ny || 1) >= Math.abs(eye.wallFsm.nx || 0);
    let syR;
    let sxR;
    if (topish) {
      syR = stretch * (1 - u) + hopSy * u;
      const sxStretch = 1 + (1 - stretch) * sq.sxSpread;
      sxR = sxStretch * (1 - u) + hopSx * u;
    } else {
      sxR = stretch * (1 - u) + hopSx * u;
      const syStretch = 1 + (1 - stretch) * sq.sxSpread;
      syR = syStretch * (1 - u) + hopSy * u;
    }
    const rest = dragWaitPupilCenter(side, 0, 0, 1);
    const liftBlend = eye.wallFsm.lift0 * (1 - u) + hopLift * u;
    const offBlend = (eye.wallFsm.off0 || 0) * (1 - u) + hopOffX * u;
    eye.prevCx = (rest.rest?.x ?? 0) + offBlend;
    eye.prevCy = (rest.rest?.y ?? 0) + liftBlend;
    const shaped = clampShape(sxR, syR);
    return {
      side,
      sx: shaped.sx,
      sy: shaped.sy,
      lift: liftBlend,
      offX: hopOffX,
      rotZ: 0,
      wallHit: u < 0.85,
      ellipse: null,
      wall: {
        hit: true,
        phase: "rebound",
        overflow: 0,
        trajLift: hopLift,
        outFinal: 0,
      },
      pulseJelly: false,
      overflow: 0,
      trajLift: hopLift,
    };
  }

  // 자유 궤적 — 뚱 공중만 (띠용 금지). simple: 터치 천장 + 짧은 납작 / 구: continuous
  const loopAir =
    dragWait?.mode === "loop" &&
    !!eye.allowWallTap &&
    eye.wallTapArmed !== false &&
    (hopLift > 1.5 || eye.wallFsm?.phase === "squash");
  const touchCap =
    simple && dragWait?.touchLiftMax != null
      ? dragWait.touchLiftMax
      : null;
  // 스프링 오버슈트가 유리를 뚫지 않게 출력만 천장(상시 투영 클램프 아님)
  const liftFree =
    touchCap != null ? Math.min(hopLift, touchCap) : hopLift;
  const m = loopAir
    ? measurePupilGlassOverflow(
        side,
        hopSx,
        hopSy,
        liftFree,
        hopOffX,
        0,
        false
      )
    : { overflow: 0, signedMax: -1e3, outMax: 0 };
  const wasSquash = eye.wallFsm?.phase === "squash";
  const topOv = m.topOverflow != null ? m.topOverflow : m.overflow || 0;

  // 꼭대기(터치 천장)에서 0.05s 납작 — 넘침 전에 발동
  const atCeiling =
    touchCap != null ? liftFree >= touchCap - 0.5 : false;
  const nearTouch =
    (m.signedTop != null ? m.signedTop : m.signedMax || 0) > -1.25;
  const nearPeakLift =
    touchCap != null ? liftFree >= touchCap * 0.85 : hopLift > 8;
  if (
    simple &&
    loopAir &&
    !eye.didSquashThisHop &&
    (topOv > 0.02 || atCeiling || (nearTouch && nearPeakLift))
  ) {
    eye.didSquashThisHop = true;
    const sxW = cfg.simpleLoopWallSquashSx ?? 1.12;
    const syW = cfg.simpleLoopWallSquashSy ?? 0.82;
    const r = m.r || dragWaitPupilRadius(side);
    const rest = dragWaitPupilCenter(side, 0, 0, 1, false);
    // 유리 안쪽 윗면에 윗면을 고정 (잘못된 contactY로 lift 폭주 방지)
    const glassTopY = glassInnerTopYAtX(side, rest.rest?.x);
    const cy = glassTopY - r * syW;
    const lift = cy - rest.y;
    eye.wallFsm = {
      phase: "squashBrief",
      t: 0,
      nx: m.nx || 0,
      ny: m.ny || 1,
      contactX: rest.rest?.x ?? 0,
      contactY: glassTopY,
      glassTopY,
      overflow: topOv,
      r,
    };
    logDragWaitWallHit(
      side,
      {
        contactX: eye.wallFsm.contactX,
        contactY: glassTopY,
        Rlocal: m.Rlocal,
        a: r * sxW,
        b: r * syW,
        outFinal: 0,
      },
      "squashBrief"
    );
    eye.prevOutSx = sxW;
    eye.prevOutSy = syW;
    eye.prevCx = rest.rest?.x ?? 0;
    eye.prevCy = cy;
    const mHit = measurePupilGlassOverflow(side, sxW, syW, lift, 0, 0, true);
    eye.trajPeakOverflow = Math.max(
      eye.trajPeakOverflow || 0,
      mHit.topOverflow || 0
    );
    return {
      side,
      sx: sxW,
      sy: syW,
      lift,
      offX: 0,
      rotZ: 0,
      wallHit: true,
      ellipse: null,
      wall: {
        hit: true,
        phase: "squashBrief",
        overflow: topOv,
        trajLift: hopLift,
        outFinal: mHit.topOverflow || 0,
        sxOut: sxW,
        syOut: syW,
      },
      pulseJelly: true,
      overflow: mHit.topOverflow || 0,
      trajLift: hopLift,
    };
  }

  if (!simple && loopAir && m.overflow > 0.05) {
    const posed = poseFromOverflowSquash(
      side,
      hopSx,
      hopSy,
      hopLift,
      hopOffX,
      m
    );
    eye.trajPeakOverflow = Math.max(eye.trajPeakOverflow || 0, posed.overflow);
    const entered = !wasSquash;
    eye.wallFsm = {
      phase: "squash",
      t: (eye.wallFsm?.t || 0) + dt,
      nx: m.nx,
      ny: m.ny,
      contactX: m.contactX,
      contactY: m.contactY,
      Rlocal: m.Rlocal,
      a: posed.ellipse.a,
      b: posed.ellipse.b,
      r: m.r,
      cx: posed.offX + (dragWaitPupilCenter(side, 0, 0, 1).rest?.x || 0),
      cy: posed.lift + (dragWaitPupilCenter(side, 0, 0, 1).rest?.y || 0),
      lift0: posed.lift,
      off0: posed.offX,
      rotZ: posed.rotZ,
      outFinal: posed.wall.outFinal,
      overflow: posed.overflow,
    };
    if (entered) {
      logDragWaitWallHit(side, { ...posed.wall, outFinal: posed.wall.outFinal }, "squash");
    }
    eye.wasWall = true;
    eye.prevCx = eye.wallFsm.cx;
    eye.prevCy = eye.wallFsm.cy;
    const shaped = clampShape(posed.sx, posed.sy);
    return {
      side,
      sx: shaped.sx,
      sy: shaped.sy,
      lift: posed.lift,
      offX: simple ? 0 : posed.offX,
      rotZ: posed.rotZ,
      wallHit: true,
      ellipse: posed.ellipse,
      wall: posed.wall,
      pulseJelly: entered,
      overflow: posed.overflow,
      trajLift: hopLift,
    };
  }

  if (!simple && wasSquash) {
    eye.wallFsm = {
      phase: "rebound",
      t: 0,
      nx: eye.wallFsm.nx,
      ny: eye.wallFsm.ny,
      contactX: eye.wallFsm.contactX,
      contactY: eye.wallFsm.contactY,
      cx: eye.wallFsm.cx,
      cy: eye.wallFsm.cy,
      lift0: eye.wallFsm.lift0,
      off0: eye.wallFsm.off0,
      rotZ: eye.wallFsm.rotZ || 0,
      r: eye.wallFsm.r,
    };
    logDragWaitWallHit(
      side,
      {
        contactX: eye.wallFsm.contactX,
        contactY: eye.wallFsm.contactY,
        Rlocal: 0,
        a: 0,
        b: 0,
        outFinal: 0,
      },
      "rebound"
    );
  }

  const liftOut = simple ? liftFree : hopLift;
  eye.prevCx = dragWaitPupilCenter(side, liftOut, hopOffX, hopSy, false).x;
  eye.prevCy = dragWaitPupilCenter(side, liftOut, hopOffX, hopSy, false).y;
  const shaped = clampShape(hopSx, hopSy);
  let liftFinal = liftOut;
  let mFree = simple
    ? measurePupilGlassOverflow(
        side,
        shaped.sx,
        shaped.sy,
        liftFinal,
        hopOffX,
        0,
        false
      )
    : { outMax: 0, overflow: 0, topOverflow: 0 };
  let freeTop =
    mFree.topOverflow != null ? mFree.topOverflow : mFree.overflow || 0;
  // 천장 캡 후에도 윗면이 남으면 이번 프레임 lift만 깎음 (상시 투영 클램프 아님)
  if (simple && freeTop > 0.02) {
    liftFinal = Math.max(0, liftFinal - freeTop);
    mFree = measurePupilGlassOverflow(
      side,
      shaped.sx,
      shaped.sy,
      liftFinal,
      hopOffX,
      0,
      false
    );
    freeTop =
      mFree.topOverflow != null ? mFree.topOverflow : mFree.overflow || 0;
  }
  eye.trajPeakOverflow = Math.max(eye.trajPeakOverflow || 0, freeTop);
  return {
    side,
    sx: shaped.sx,
    sy: shaped.sy,
    lift: liftFinal,
    offX: hopOffX,
    rotZ: 0,
    wallHit: false,
    ellipse: null,
    wall: {
      hit: false,
      liftOut: liftFinal,
      offX: hopOffX,
      outFinal: freeTop,
    },
    pulseJelly: false,
    overflow: freeTop,
    trajLift: hopLift,
  };
}

function stepDragWaitSprings(dt, cfg, kMul = 1) {
  const k = (cfg.springStiffness ?? 320) * kMul;
  const c = cfg.springDamping ?? 22;
  ensureDragWaitEyeSprings();
  stepSpring(dragWait.sprGlassSx, dragWait.glassTgt.sx, dt, k, c);
  stepSpring(dragWait.sprGlassSy, dragWait.glassTgt.sy, dt, k, c);
  const tr = dragWait.addTremble || { dSx: 0, dSy: 0, offX: 0, offY: 0 };
  // introPulse: L/R 개별 tgt — same 동기화 안 함
  const same =
    dragWait.mode === "introGrow" ||
    dragWait.mode === "introTremble" ||
    dragWait.mode === "hover" ||
    dragWait.mode === "stopping";
  if (same) {
    dragWait.eyeL.tgt.sx = dragWait.tgt.sx;
    dragWait.eyeL.tgt.sy = dragWait.tgt.sy;
    dragWait.eyeL.tgt.lift = dragWait.tgt.lift;
    dragWait.eyeR.tgt.sx = dragWait.tgt.sx;
    dragWait.eyeR.tgt.sy = dragWait.tgt.sy;
    dragWait.eyeR.tgt.lift = dragWait.tgt.lift;
  }

  const outL = stepOneEyeSpring(dragWait.eyeL, dt, k, c, tr, "L");
  const outR = stepOneEyeSpring(dragWait.eyeR, dt, k, c, tr, "R");

  let jellyMul = 0;
  const landL = !!dragWait.eyeL._landPulse && !dragWait.eyeL.wasLand;
  const landR = !!dragWait.eyeR._landPulse && !dragWait.eyeR.wasLand;
  dragWait.eyeL.wasLand = !!dragWait.eyeL._landPulse;
  dragWait.eyeR.wasLand = !!dragWait.eyeR._landPulse;
  if (landL && landR) jellyMul = Math.max(jellyMul, 0.55);
  else if (landL || landR) jellyMul = Math.max(jellyMul, 0.35);

  // 벽 jelly: 충돌 순간 1회만 (FSM pulseJelly)
  if (outL.pulseJelly || outR.pulseJelly) {
    jellyMul = Math.max(jellyMul, cfg.wallContactJellyMul ?? 0.14);
  }
  if (jellyMul > 0) setDragWaitGlassTarget(jellyMul, cfg);

  dragWait.sprSx.x = (outL.sx + outR.sx) * 0.5;
  dragWait.sprSy.x = (outL.sy + outR.sy) * 0.5;
  dragWait.sprLift.x = (outL.lift + outR.lift) * 0.5;
  // R 시차 잔여 가운데 이동 — 루프 첫 구간과 겹침(도착 후 L 즉시 뜀)
  if (dragWait.rGazeOff) {
    outR.offX = (outR.offX != null ? outR.offX : 0) + dragWait.rGazeOff.x;
    outR.offY = (outR.offY != null ? outR.offY : 0) + dragWait.rGazeOff.y;
  }
  dragWait.pose = {
    L: {
      sx: outL.sx,
      sy: outL.sy,
      lift: outL.lift,
      rotZ: outL.rotZ || 0,
      wallHit: !!outL.wallHit,
      offX: outL.offX != null ? outL.offX : 0,
      offY: outL.offY != null ? outL.offY : 0,
      overflow: outL.overflow || 0,
      trajLift: outL.trajLift,
    },
    R: {
      sx: outR.sx,
      sy: outR.sy,
      lift: outR.lift,
      rotZ: outR.rotZ || 0,
      wallHit: !!outR.wallHit,
      offX: outR.offX != null ? outR.offX : 0,
      offY: outR.offY != null ? outR.offY : 0,
      overflow: outR.overflow || 0,
      trajLift: outR.trajLift,
    },
    sx: dragWait.sprSx.x,
    sy: dragWait.sprSy.x,
    lift: dragWait.sprLift.x,
  };
  dragWait.contact = {
    L: outL.wall
      ? {
          hit: !!outL.wall.hit || !!outL.wallHit,
          phase: outL.wall.phase || null,
          a: outL.wall.a,
          b: outL.wall.b,
          Rlocal: outL.wall.Rlocal,
          contactDist: outL.wall.contactDist,
          outMax: outL.wall.outFinal ?? outL.wall.penAfter?.max ?? 0,
          penAfter: outL.wall.penAfter?.max ?? outL.wall.outFinal ?? 0,
          overflow: outL.overflow || 0,
          trajLift: outL.trajLift,
          sy: outL.sy,
        }
      : null,
    R: outR.wall
      ? {
          hit: !!outR.wall.hit || !!outR.wallHit,
          phase: outR.wall.phase || null,
          a: outR.wall.a,
          b: outR.wall.b,
          Rlocal: outR.wall.Rlocal,
          contactDist: outR.wall.contactDist,
          outMax: outR.wall.outFinal ?? outR.wall.penAfter?.max ?? 0,
          penAfter: outR.wall.penAfter?.max ?? outR.wall.outFinal ?? 0,
          overflow: outR.overflow || 0,
          trajLift: outR.trajLift,
          sy: outR.sy,
        }
      : null,
  };
  applyDragWaitPoseDual(outL, outR);

  const gSx = dragWait.sprGlassSx.x;
  const gSy = dragWait.sprGlassSy.x;
  if (Math.abs(gSx - 1) > 0.001 || Math.abs(gSy - 1) > 0.001) {
    ensureDragWaitJelly();
    applyEyeJellyScale(gSx, gSy);
  } else if (
    dragWaitOwnsJelly &&
    (!objectInsert || objectInsert.yieldEyesToDrag)
  ) {
    applyEyeJellyScale(1, 1);
  }
}

function updateDragWaitDebugHud() {
  if (!dragWait?.debugHud) return;
  const el = document.getElementById("dragWaitDebugHud");
  if (!el) return;
  const plan = dragWait.cyclePlan;
  const sp = dragWait.speedMulLive ?? 1;
  const tgt = dragWait.speedMulTarget ?? 1;
  const st = ensurePupilLookState();
  const cx = objectDrag?.clientX ?? st.clientX ?? 0;
  const cy = objectDrag?.clientY ?? st.clientY ?? 0;
  const speed01 = measureDragPointerSpeed01(dragWaitCfg());
  el.textContent = [
    `cursor ${Math.round(cx)},${Math.round(cy)}  spd01 ${speed01.toFixed(2)}`,
    `speed× ${sp.toFixed(2)} (tgt ${tgt.toFixed(2)})`,
    plan
      ? `pat ${plan.pattern} h×${plan.heightMul.toFixed(2)} b${plan.bounceCount} late=${plan.lateSide}/${(plan.lrDelay || 0).toFixed(2)} tall=${plan.tallSide}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function ensureDragWaitDebugHud() {
  if (typeof document === "undefined") return;
  let el = document.getElementById("dragWaitDebugHud");
  if (!el) {
    el = document.createElement("div");
    el.id = "dragWaitDebugHud";
    el.style.cssText =
      "position:fixed;left:50%;top:12%;transform:translateX(-50%);z-index:99999;padding:8px 10px;background:rgba(0,0,0,.55);color:#fff;font:12px/1.35 ui-monospace,Menlo,monospace;white-space:pre;pointer-events:none;border-radius:6px;";
    document.body.appendChild(el);
  }
  if (dragWait) dragWait.debugHud = true;
  updateDragWaitDebugHud();
}

function beginDragWaitCycle(cfg) {
  ensureDragWaitEyeSprings();
  const near =
    cfg.nearReactEnabled === false
      ? 0
      : objectDrag?.active
        ? dragWaitNear01(objectDrag)
        : 0;
  const nearMul =
    cfg.nearReactEnabled === false
      ? 1
      : lerp(1, cfg.nearHeightMul ?? 1.5, near);
  const speed01 = measureDragPointerSpeed01(cfg);
  const boostMax = cfg.speedBoostMax ?? 1.4;
  const targetSpeedMul = lerp(1, boostMax, speed01);
  dragWait.speedMulTarget = targetSpeedMul;
  if (dragWait.speedMulLive == null) dragWait.speedMulLive = 1;
  if (targetSpeedMul >= (dragWait.speedMulLive || 1) - 0.02) {
    dragWait.speedMulLive = targetSpeedMul;
    dragWait.speedDecayFrom = null;
  }
  dragWait.speedDecayT = 0;

  const clearanceInfo = ensureDragWaitRestClearance(cfg);
  const wallTapLiftPx = clearanceInfo.touchLift;
  // 루프 바퀴마다 인트로 1.2 잔여 스케일 제거
  if (cfg.simpleLoop) {
    const s0 = cfg.simpleLoopBaseScale ?? 1;
    ensureDragWaitEyeSprings();
    for (const eye of [dragWait.eyeL, dragWait.eyeR]) {
      if (eye.sprSx.x > s0 + 0.001) {
        eye.sprSx.x = s0;
        eye.sprSx.v = 0;
      }
      if (eye.sprSy.x > s0 + 0.001) {
        eye.sprSy.x = s0;
        eye.sprSy.v = 0;
      }
      eye.prevOutSx = Math.min(eye.prevOutSx ?? s0, s0);
      eye.prevOutSy = Math.min(eye.prevOutSy ?? s0, s0);
      eye.wallTapArmed = true;
      eye.didSquashThisHop = false;
    }
    if (dragWait.sprSx?.x > s0 + 0.001) {
      dragWait.sprSx.x = s0;
      dragWait.sprSx.v = 0;
    }
    if (dragWait.sprSy?.x > s0 + 0.001) {
      dragWait.sprSy.x = s0;
      dragWait.sprSy.v = 0;
    }
  }

  const plan = createDragWaitCyclePlan(cfg, {
    cycleIndex: dragWait.cycleIndex || 0,
    prevPattern: dragWait.prevPattern || "normal",
    prevVariation: dragWait.prevVariation || null,
    patternStreak: dragWait.patternStreak || 0,
    sinceVariation: dragWait.sinceVariation ?? 99,
    nearMul: cfg.simpleLoop ? 1 : nearMul,
    speedMul:
      cfg.simpleLoop && cfg.simpleLoopEnableSpeedBoost === false
        ? 1
        : dragWait.speedMulLive || 1,
    wallTapLiftPx,
    pupilRadius: Math.max(
      dragWaitPupilRadius("L"),
      dragWaitPupilRadius("R")
    ),
  });
  dragWait.cyclePlan = plan;
  dragWait.touchLiftMax = plan.baseLiftPx;
  // 직전 바퀴 넘침·궤적 피크를 로그에 남긴 뒤 리셋
  const prevPeakL = dragWait.eyeL?.trajPeakLift || 0;
  const prevPeakR = dragWait.eyeR?.trajPeakLift || 0;
  const prevOvL = dragWait.eyeL?.trajPeakOverflow || 0;
  const prevOvR = dragWait.eyeR?.trajPeakOverflow || 0;
  const prevSyL = dragWait.pose?.L?.sy;
  const prevSyR = dragWait.pose?.R?.sy;
  dragWait.eyeL.allowWallTap = !!plan.allowWallTap;
  dragWait.eyeR.allowWallTap = !!plan.allowWallTap;
  const prevShapeD = Math.max(
    dragWait.eyeL?.shapeDeltaPeak || 0,
    dragWait.eyeR?.shapeDeltaPeak || 0
  );
  dragWait.eyeL.trajPeakLift = 0;
  dragWait.eyeR.trajPeakLift = 0;
  dragWait.eyeL.trajPeakOverflow = 0;
  dragWait.eyeR.trajPeakOverflow = 0;
  dragWait.eyeL.shapeDeltaPeak = 0;
  dragWait.eyeR.shapeDeltaPeak = 0;
  dragWait.prevPattern = plan.prevPattern;
  dragWait.prevVariation = plan.prevVariation;
  dragWait.patternStreak = plan.patternStreak;
  dragWait.sinceVariation = plan.sinceVariation;
  dragWait.lockedHeightMul =
    cfg.nearReactEnabled === false || cfg.simpleLoop
      ? plan.heightMul ?? 1
      : nearMul;
  dragWait.lockedTimeMul =
    cfg.nearReactEnabled === false || cfg.simpleLoop
      ? 1
      : lerp(1, cfg.nearTimeMul ?? 0.7, near);
  dragWait.nearLocked = true;
  dragWait.cycleLog = dragWait.cycleLog || [];
  dragWait.cycleLog.push({
    i: plan.cycleIndex,
    pattern: plan.pattern,
    heightMul: +plan.heightMul.toFixed(3),
    bounceCount: plan.bounceCount,
    pauseDur: +plan.pauseDur.toFixed(3),
    lateSide: plan.lateSide,
    lrDelay: +plan.lrDelay.toFixed(3),
    tallSide: plan.tallSide,
    lrHeightBoost: +plan.lrHeightBoost.toFixed(3),
    extraBounceSide: plan.extraBounceSide,
    speedMul: +plan.speedMul.toFixed(3),
    nearMul: +nearMul.toFixed(3),
    thudLift: +(plan.baseLiftPx ?? 0).toFixed(2),
    bounce1Lift: +(plan.bounce1LiftPx ?? 0).toFixed(2),
    bounce2Lift: +(plan.bounce2LiftPx ?? 0).toFixed(2),
    dum1Lift: +(plan.bounce1LiftPx ?? 0).toFixed(2),
    dum2Lift: +(plan.bounce2LiftPx ?? 0).toFixed(2),
    thudRise: +(plan.thudRise ?? 0).toFixed(3),
    thudFall: +(plan.thudFall ?? 0).toFixed(3),
    dumDur: +(plan.dumDur ?? 0).toFixed(3),
    restDur: +(plan.restDur ?? plan.pauseDur ?? 0).toFixed(3),
    trajPeakLift: +Math.max(prevPeakL, prevPeakR).toFixed(2),
    trajPeakLiftL: +prevPeakL.toFixed(2),
    trajPeakLiftR: +prevPeakR.toFixed(2),
    overflowPeak: +Math.max(prevOvL, prevOvR).toFixed(2),
    squashSy: +Math.min(prevSyL ?? 1, prevSyR ?? 1).toFixed(3),
    maxShapeDelta: +prevShapeD.toFixed(4),
    loopPupilScale: +(dragWait.loopPupilScale ?? 1).toFixed(3),
    topClearance: +(dragWait.topClearance ?? 0).toFixed(2),
    restDropY: +(dragWait.restDropY ?? 0).toFixed(2),
  });
  if (dragWait.cycleLog.length > 40) dragWait.cycleLog.shift();
  dragWait.cycleIndex = (dragWait.cycleIndex || 0) + 1;
  updateDragWaitDebugHud();
}

/** 인트로 부르르 — 스프링 출력 위에 직접 가산(고주파가 스프링에 안 걸러짐) */
function sampleIntroTrembleAdd(modeT, cfg) {
  // 코드 보존 — introTremble:false 면 호출측에서 스킵
  const dur = Math.max(0.08, cfg.introTrembleDuration ?? 0.175);
  const u = Math.min(1, Math.max(0, modeT / dur));
  const fade = 1 - u; // 시작 강 → 끝으로 줄어듦
  const hz = cfg.introTrembleHz ?? 18;
  const ang = performance.now() * 0.001 * hz * Math.PI * 2;
  const scaleAmp = (cfg.introTrembleScale ?? 0.025) * fade;
  const w = Math.sin(ang);
  return {
    dSx: w * scaleAmp,
    dSy: -w * scaleAmp,
    offX: Math.sin(ang * 1.17) * (cfg.introTremblePxX ?? 1.5) * fade,
    offY: Math.cos(ang * 0.93) * (cfg.introTremblePxY ?? 1) * fade,
    fade,
  };
}

function clamp01(t) {
  return Math.min(1, Math.max(0, t));
}

function easeInOutCubicLocal(t) {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

function isIntroAtGaze(cfg = dragWaitCfg()) {
  if (DRAG?.introAtGaze === false) return false;
  if (cfg.introAtGaze === false) return false;
  return DRAG?.introAtGaze !== false;
}

function getIntroPulseTiming(cfg = dragWaitCfg()) {
  const ant = cfg.introAnticipate || [0.93, 1.05, 0.08];
  const swell = cfg.introSwell || [1.24, 1.12, 0.22];
  const over = cfg.introSettleOvershoot || [0.97, 1.02];
  const antDur = Math.max(0.02, ant[2] ?? 0.08);
  const swellDur = Math.max(0.04, swell[2] ?? 0.22);
  const holdDur = Math.max(0, cfg.introHold ?? 0.16);
  const atGaze = isIntroAtGaze(cfg);
  const centerDur = atGaze
    ? Math.max(0.12, DRAG?.centerAfterIntroDur ?? cfg.centerAfterIntroDur ?? 0.3)
    : 0;
  // atGaze: ④⑤를 centerDur에 겹침. 아니면 구 settle+rest
  const settleDur = atGaze
    ? centerDur
    : Math.max(0.06, cfg.introSettleDur ?? 0.24);
  const restDur = atGaze ? 0 : Math.max(0.04, cfg.introRestDur ?? 0.1);
  const xLag = Math.max(0, cfg.introSwellXLag ?? 0.04);
  const gazeEnd = antDur + swellDur + holdDur;
  const total = gazeEnd + settleDur + restDur;
  const peakSy = swell[0] ?? 1.24;
  const peakSx = swell[1] ?? 1.12;
  return {
    atGaze,
    antSy: ant[0] ?? 0.93,
    antSx: ant[1] ?? 1.05,
    antDur,
    swellSy: peakSy,
    swellSx: peakSx,
    swellDur,
    xLag,
    holdDur,
    holdSyEnd: cfg.introHoldSyEnd ?? 1.21,
    settleSy: over[0] ?? 0.97,
    settleSx: over[1] ?? 1.02,
    settleDur,
    restDur,
    centerDur,
    gazeEnd,
    centerPathSag: Math.max(0, DRAG?.centerPathSag ?? cfg.centerPathSag ?? 10),
    total,
    lrDelay: Math.max(0, cfg.introLRDelay ?? 0.08),
    scales: [peakSy, 1.0],
    durs: [antDur + swellDur, settleDur + restDur],
    holds: [holdDur, 0],
    settleDip: over[0] ?? 0.97,
    tSwellPeak: antDur + swellDur,
  };
}

/**
 * 인트로 디즈니: 움츠림→부풂→머묾→돌아옴→정착. t≤0 → {1,1}.
 * 세로 먼저·가로 뒤(부풂 X lag). 단계 끝점 공유로 끊김 없음.
 */
function sampleIntroPulseScale(t, cfg = dragWaitCfg()) {
  const pose = sampleIntroDisney(t, cfg);
  return (pose.sx + pose.sy) * 0.5;
}

function sampleIntroDisney(t, cfg = dragWaitCfg()) {
  const tm = getIntroPulseTiming(cfg);
  const capMul =
    dragWait?.introPulseScaleCap != null
      ? dragWait.introPulseScaleCap /
        Math.max(tm.swellSy, tm.swellSx, 1.001)
      : 1;
  const capAxis = (sx, sy) => {
    if (!(capMul < 0.999)) return { sx, sy };
    // 피크만 압축 — 움츠림(≤1)은 유지
    const csx = sx > 1 ? 1 + (sx - 1) * capMul : sx;
    const csy = sy > 1 ? 1 + (sy - 1) * capMul : sy;
    return { sx: csx, sy: csy };
  };
  if (!(t > 0)) return { sx: 1, sy: 1, phase: "idle" };

  let t0 = 0;
  // ① 움츠림 — 세로 먼저, 가로 살짝 지연
  if (t <= t0 + tm.antDur) {
    const local = t - t0;
    const uy = clamp01(local / Math.max(1e-6, tm.antDur));
    const ux = clamp01((local - tm.antDur * 0.2) / Math.max(1e-6, tm.antDur * 0.8));
    const ey = easeOutCubic(uy);
    const ex = easeOutCubic(ux);
    return {
      ...capAxis(lerp(1, tm.antSx, ex), lerp(1, tm.antSy, ey)),
      phase: "introAnticipate",
    };
  }
  t0 += tm.antDur;

  // ② 부풂 ease-out — 가로는 xLag 늦게
  if (t <= t0 + tm.swellDur) {
    const local = t - t0;
    const uy = clamp01(local / Math.max(1e-6, tm.swellDur));
    const ux = clamp01((local - tm.xLag) / Math.max(1e-6, tm.swellDur));
    const ey = easeOutCubic(uy);
    const ex = easeOutCubic(ux);
    return {
      ...capAxis(
        lerp(tm.antSx, tm.swellSx, ex),
        lerp(tm.antSy, tm.swellSy, ey)
      ),
      phase: "introSwell",
    };
  }
  t0 += tm.swellDur;

  // ③ 머묾 — sy 1.24→1.21 천천히, sx 유지, 떨림 없음
  if (tm.holdDur > 0 && t <= t0 + tm.holdDur) {
    const u = clamp01((t - t0) / Math.max(1e-6, tm.holdDur));
    const sy = lerp(tm.swellSy, tm.holdSyEnd, u);
    return {
      ...capAxis(tm.swellSx, sy),
      phase: "introHold",
    };
  }
  t0 += tm.holdDur;

  // ④⑤ — atGaze면 centerDur에 돌아옴+정착 겹침, 아니면 구 분리
  if (tm.atGaze && tm.settleDur > 0) {
    if (t <= t0 + tm.settleDur) {
      const u = clamp01((t - t0) / Math.max(1e-6, tm.settleDur));
      const fromSy = tm.holdDur > 0 ? tm.holdSyEnd : tm.swellSy;
      // 앞 70%: 오버슈트, 뒤 30%: 1.0 — ease로 이어 붙임
      if (u < 0.7) {
        const v = easeInOutCubicLocal(u / 0.7);
        return {
          ...capAxis(
            lerp(tm.swellSx, tm.settleSx, v),
            lerp(fromSy, tm.settleSy, v)
          ),
          phase: "introSettle",
        };
      }
      const v = easeInOutCubicLocal((u - 0.7) / 0.3);
      return {
        sx: lerp(tm.settleSx, 1, v),
        sy: lerp(tm.settleSy, 1, v),
        phase: "introRest",
      };
    }
    return { sx: 1, sy: 1, phase: "introDone" };
  }

  // ④ 돌아옴 ease-in-out → 오버슈트
  if (t <= t0 + tm.settleDur) {
    const local = t - t0;
    const uy = clamp01(local / Math.max(1e-6, tm.settleDur));
    const ux = clamp01((local - 0.02) / Math.max(1e-6, tm.settleDur));
    const ey = easeInOutCubicLocal(uy);
    const ex = easeInOutCubicLocal(ux);
    const fromSy = tm.holdDur > 0 ? tm.holdSyEnd : tm.swellSy;
    return {
      ...capAxis(
        lerp(tm.swellSx, tm.settleSx, ex),
        lerp(fromSy, tm.settleSy, ey)
      ),
      phase: "introSettle",
    };
  }
  t0 += tm.settleDur;

  // ⑤ 정착 → 1.0
  if (t <= t0 + tm.restDur) {
    const u = clamp01((t - t0) / Math.max(1e-6, tm.restDur));
    const e = easeInOutCubicLocal(u);
    return {
      sx: lerp(tm.settleSx, 1, e),
      sy: lerp(tm.settleSy, 1, e),
      phase: "introRest",
    };
  }
  return { sx: 1, sy: 1, phase: "introDone" };
}

/**
 * 시선 자리에서 부풂 시 유리 밖이면 오프셋을 안쪽으로 민다(크기 유지).
 */
function pushGazeOffsetInsideGlass(side, sx, sy, offX, offY) {
  let x = offX;
  let y = offY;
  for (let i = 0; i < 20; i++) {
    const m = measurePupilGlassOverflow(side, sx, sy, y, x, 0, false);
    const out = Math.max(m.outMax || 0, m.topOverflow || 0);
    if (out <= 0.02) break;
    const pad = out + 1.2;
    x -= (m.nx || 0) * pad;
    y -= (m.ny || 0) * pad;
    // 윗면 돌출은 아래로 추가 보정
    if ((m.topOverflow || 0) > 0.02) {
      y -= (m.topOverflow || 0) + 1.0;
    }
  }
  return { x, y };
}

/** 눈별 인트로 자리(시선 고정 → 가운데 곡선 이동) */
function sampleIntroGazeOffset(side, tEye, sx, sy, cfg = dragWaitCfg()) {
  const tm = getIntroPulseTiming(cfg);
  if (!tm.atGaze || !dragWait) return { x: 0, y: 0 };
  const frozen =
    side === "L" ? dragWait.frozenOffL : dragWait.frozenOffR;
  const fx = frozen?.x || 0;
  const fy = frozen?.y || 0;
  let x;
  let y;
  if (!(tEye > 0) || tEye <= tm.gazeEnd) {
    x = fx;
    y = fy;
  } else {
    const u = clamp01((tEye - tm.gazeEnd) / Math.max(1e-6, tm.centerDur));
    const e = easeInOutCubicLocal(u);
    const sag = tm.centerPathSag || 0;
    x = lerp(fx, 0, e);
    y = lerp(fy, 0, e) - sag * Math.sin(Math.PI * u);
  }
  return pushGazeOffsetInsideGlass(side, sx, sy, x, y);
}

/** 부풂 실루엣이 유리 안 — atGaze면 오프셋 푸시(크기↓ 금지), 아니면 restDrop */
function ensureIntroPulseInsideGlass(cfg = dragWaitCfg()) {
  if (!dragWait) return 1;
  ensureDragWaitRestClearance(cfg);
  dragWait.introPulseScaleCap = null;
  const tm = getIntroPulseTiming(cfg);
  // 시선 자리 인트로: 스케일·restDrop으로 줄이지 않음(런타임 푸시)
  if (tm.atGaze) return tm.swellSy;
  const peakSx = tm.swellSx;
  const peakSy = tm.swellSy;
  const topOf = (sx, sy) => {
    const mL = measurePupilGlassOverflow("L", sx, sy, 0, 0, 0, false);
    const mR = measurePupilGlassOverflow("R", sx, sy, 0, 0, 0, false);
    return Math.max(mL.topOverflow || 0, mR.topOverflow || 0);
  };
  if (topOf(peakSx, peakSy) <= 0.02) return peakSy;
  const r = Math.max(dragWaitPupilRadius("L"), dragWaitPupilRadius("R"));
  for (let iter = 0; iter < 10 && topOf(peakSx, peakSy) > 0.02; iter++) {
    const over = topOf(peakSx, peakSy);
    dragWait.restDropY = (dragWait.restDropY || 0) + over + r * 0.015;
  }
  if (topOf(peakSx, peakSy) <= 0.02) return peakSy;
  let lo = 1;
  let hi = peakSy;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) * 0.5;
    const sx = 1 + (peakSx - 1) * ((mid - 1) / Math.max(1e-6, peakSy - 1));
    if (topOf(sx, mid) <= 0.02) lo = mid;
    else hi = mid;
  }
  dragWait.introPulseScaleCap = lo;
  return lo;
}

function applyIntroPulseEyeScale(eye, sxOrScale, syOpt) {
  const sx = Math.max(0.5, sxOrScale);
  const sy = Math.max(0.5, syOpt != null ? syOpt : sxOrScale);
  eye.tgt.sx = sx;
  eye.tgt.sy = sy;
  eye.tgt.lift = 0;
  // 타이밍 근접 추종 + 짧은 스프링 꼬리(단계 사이 곡선)
  eye.sprSx.x = lerp(eye.sprSx.x, sx, 0.82);
  eye.sprSy.x = lerp(eye.sprSy.x, sy, 0.82);
  eye.sprSx.v *= 0.22;
  eye.sprSy.v *= 0.22;
  eye.sprLift.x = 0;
  eye.sprLift.v = 0;
}

function enterDragWaitLoopFromIntro(cfg, base, keepR = null) {
  dragWait.mode = "loop";
  dragWait.modeT = 0;
  dragWait.cycleT = 0;
  dragWait.addTremble = { dSx: 0, dSy: 0, offX: 0, offY: 0 };
  clearPupilIntroWave();
  ensureDragWaitEyeSprings();
  const snap = base;
  dragWait.sprSx.x = snap;
  dragWait.sprSx.v = 0;
  dragWait.sprSy.x = snap;
  dragWait.sprSy.v = 0;
  dragWait.eyeL.sprSx.x = snap;
  dragWait.eyeL.sprSx.v = 0;
  dragWait.eyeL.sprSy.x = snap;
  dragWait.eyeL.sprSy.v = 0;
  dragWait.eyeL.prevOutSx = snap;
  dragWait.eyeL.prevOutSy = snap;
  beginDragWaitCycle(cfg);
  if (keepR) {
    // 오른쪽은 펄스 잔여 → 첫 뚱에 스프링으로 합류 (하드컷 금지)
    dragWait.eyeR.sprSx.x = keepR.sx;
    dragWait.eyeR.sprSy.x = keepR.sy;
    dragWait.eyeR.sprSx.v = keepR.vsx ?? 0;
    dragWait.eyeR.sprSy.v = keepR.vsy ?? 0;
    dragWait.eyeR.prevOutSx = keepR.sx;
    dragWait.eyeR.prevOutSy = keepR.sy;
  } else {
    dragWait.eyeR.sprSx.x = snap;
    dragWait.eyeR.sprSx.v = 0;
    dragWait.eyeR.sprSy.x = snap;
    dragWait.eyeR.sprSy.v = 0;
    dragWait.eyeR.prevOutSx = snap;
    dragWait.eyeR.prevOutSy = snap;
  }
  dragWait.tgt.sx = snap;
  dragWait.tgt.sy = snap;
  dragWait.tgt.lift = 0;
  dragWait.eyeL.tgt.sx = snap;
  dragWait.eyeL.tgt.sy = snap;
  dragWait.eyeL.tgt.lift = 0;
  dragWait.eyeR.tgt.sx = snap;
  dragWait.eyeR.tgt.sy = snap;
  dragWait.eyeR.tgt.lift = 0;
}

function stepDragWait(dt) {
  if (!dragWait) return false;
  const cfg = dragWaitCfg();
  if (cfg.enabled === false) {
    stopDragWait(true);
    return false;
  }

  // 지금 드래그 종료(놓기·복귀) 또는 이 드래그가 INSERT로 넘어간 경우만 정지.
  // 이전 오브제 INSERT 잔여(jelly·bounce·hidden·respawn)는 정지 사유 아님.
  if (
    !dragWait.seekOverride &&
    (!objectDrag?.active || objectDrag.returning)
  ) {
    if (!dragWait.stopping) stopDragWait(false);
  }

  // 인트로는 centering과 동시 진행(보류 금지). seek만 예외.
  if (dragWait.seekOverride) {
    const o = dragWait.seekOverride;
    const raw = computeDragWaitContactSquash(
      o.sx,
      o.sy,
      o.lift,
      o.offX || 0
    );
    const sx = raw.hit ? raw.sxOut : o.sx;
    const sy = raw.hit ? raw.syOut : o.sy;
    const lift = raw.hit ? raw.liftOut : o.lift;
    dragWait.contact = {
      hit: raw.hit,
      hitTop: !!raw.hitTop,
      hitSide: !!raw.hitSide,
      sxMul: raw.sxMul,
      syMul: raw.syMul,
      penTop: +(raw.pen?.top || 0).toFixed(2),
      penSide: +(raw.pen?.side || 0).toFixed(2),
      penAfter: raw.penAfter ? +(raw.penAfter.max || 0).toFixed(2) : 0,
    };
    dragWait.pose = { sx, sy, lift, offX: o.offX || 0 };
    applyDragWaitPose(sx, sy, lift, o.offX || 0);
    if (o.glass) {
      ensureDragWaitJelly();
      applyEyeJellyScale(o.glassSx ?? 1.02, o.glassSy ?? 0.985);
    } else if (raw.hit && !dragWait.wasWallContact) {
      setDragWaitGlassTarget(cfg.wallContactJellyMul ?? 0.18, cfg);
    }
    dragWait.wasWallContact = raw.hit;
    return true;
  }

  const base = cfg.simpleLoop
    ? cfg.simpleLoopBaseScale ?? 1
    : cfg.dragBaseScale ?? 1.12;
  dragWait.loopPupilScale = base;
  if (dragWait.addTremble) {
    dragWait.addTremble.dSx = 0;
    dragWait.addTremble.dSy = 0;
    dragWait.addTremble.offX = 0;
    dragWait.addTremble.offY = 0;
  }
  // seek 인트로 홀드 — 실시간 시계 진행 막음
  if (dragWait.holdIntroPulse) {
    ensureDragWaitEyeSprings();
    const h = dragWait.holdIntroPulse;
    const sxL = h.sxL ?? h.sL ?? 1;
    const syL = h.syL ?? h.sL ?? 1;
    const sxR = h.sxR ?? h.sR ?? 1;
    const syR = h.syR ?? h.sR ?? 1;
    applyIntroPulseEyeScale(dragWait.eyeL, sxL, syL);
    applyIntroPulseEyeScale(dragWait.eyeR, sxR, syR);
    dragWait.eyeL.sprSx.x = sxL;
    dragWait.eyeL.sprSy.x = syL;
    dragWait.eyeR.sprSx.x = sxR;
    dragWait.eyeR.sprSy.x = syR;
    const outL = {
      side: "L",
      sx: sxL,
      sy: syL,
      lift: 0,
      offX: h.offXL ?? 0,
      offY: h.offYL ?? 0,
      rotZ: 0,
      wallHit: false,
      overflow: 0,
    };
    const outR = {
      side: "R",
      sx: sxR,
      sy: syR,
      lift: 0,
      offX: h.offXR ?? 0,
      offY: h.offYR ?? 0,
      rotZ: 0,
      wallHit: false,
      overflow: 0,
    };
    dragWait.pose = {
      L: outL,
      R: outR,
      sx: (sxL + sxR) * 0.5,
      sy: (syL + syR) * 0.5,
      lift: 0,
    };
    applyDragWaitPoseDual(outL, outR);
    updatePupilOverlapUniforms(outL, outR);
    return true;
  }
  const overEye =
    objectDrag?.active &&
    isPointerInsideGlassEyes(objectDrag.clientX, objectDrag.clientY);

  // —— stopping: 1.0으로 출렁 복귀
  if (dragWait.mode === "stopping") {
    dragWait.stopT += dt;
    dragWait.tgt.sx = 1;
    dragWait.tgt.sy = 1;
    dragWait.tgt.lift = 0;
    dragWait.glassTgt.sx = 1;
    dragWait.glassTgt.sy = 1;
    ensureDragWaitEyeSprings();
    dragWait.eyeL.tgt = { sx: 1, sy: 1, lift: 0 };
    dragWait.eyeR.tgt = { sx: 1, sy: 1, lift: 0 };
    stepDragWaitSprings(dt, cfg);
    ensureDragWaitEyeSprings();
    const done =
      (springSettled(dragWait.eyeL.sprSx, 1) &&
        springSettled(dragWait.eyeL.sprSy, 1) &&
        springSettled(dragWait.eyeL.sprLift, 0) &&
        springSettled(dragWait.eyeR.sprSx, 1) &&
        springSettled(dragWait.eyeR.sprSy, 1) &&
        springSettled(dragWait.eyeR.sprLift, 0) &&
        springSettled(dragWait.sprGlassSx, 1) &&
        springSettled(dragWait.sprGlassSy, 1)) ||
      dragWait.stopT >= (cfg.stopTimeout ?? 0.55);
    if (done) {
      applyDragWaitPose(1, 1, 0);
      clearDragWaitJellyIfOwned();
      dragWait = null;
      if (pupilLook) {
        pupilLook.curOffL.set(0, 0);
        pupilLook.curOffR.set(0, 0);
        applyPupilLookOffsets();
      }
    }
    return true;
  }

  // —— introPulse: 시선 고정→움츠림/부풂/머묾→가운데 미끄러지며 정착. L 먼저
  if (dragWait.mode === "introPulse") {
    dragWait.holdIntroPulse = null;
    dragWait.modeT += dt;
    clearPupilIntroWave();
    dragWait.addTremble = { dSx: 0, dSy: 0, offX: 0, offY: 0 };
    const tm = getIntroPulseTiming(cfg);
    const { total, lrDelay } = tm;
    ensureDragWaitEyeSprings();
    const tL = dragWait.modeT;
    const tR = dragWait.modeT - lrDelay;
    const pL = sampleIntroDisney(tL, cfg);
    const pR = sampleIntroDisney(tR, cfg);
    applyIntroPulseEyeScale(dragWait.eyeL, pL.sx, pL.sy);
    applyIntroPulseEyeScale(dragWait.eyeR, pR.sx, pR.sy);
    dragWait.tgt.sx = (pL.sx + pR.sx) * 0.5;
    dragWait.tgt.sy = (pL.sy + pR.sy) * 0.5;
    dragWait.tgt.lift = 0;
    dragWait.glassTgt.sx = 1;
    dragWait.glassTgt.sy = 1;
    stepDragWaitSprings(dt, cfg, 1.35);
    ensureDragWaitEyeSprings();
    for (const eye of [dragWait.eyeL, dragWait.eyeR]) {
      eye.prevOutSx = eye.sprSx.x;
      eye.prevOutSy = eye.sprSy.x;
      eye.wallFsm = null;
      eye.wasWall = false;
    }
    const gL = sampleIntroGazeOffset(
      "L",
      tL,
      dragWait.eyeL.sprSx.x,
      dragWait.eyeL.sprSy.x,
      cfg
    );
    const gR = sampleIntroGazeOffset(
      "R",
      tR,
      dragWait.eyeR.sprSx.x,
      dragWait.eyeR.sprSy.x,
      cfg
    );
    const disneyPose = (eye, side, gaze) => ({
      side,
      sx: eye.sprSx.x,
      sy: eye.sprSy.x,
      lift: 0,
      offX: gaze.x,
      offY: gaze.y,
      rotZ: 0,
      wallHit: false,
      overflow: 0,
      trajLift: 0,
      phase: side === "L" ? pL.phase : pR.phase,
    });
    const outL = disneyPose(dragWait.eyeL, "L", gL);
    const outR = disneyPose(dragWait.eyeR, "R", gR);
    dragWait.pose = {
      L: outL,
      R: outR,
      sx: (outL.sx + outR.sx) * 0.5,
      sy: (outL.sy + outR.sy) * 0.5,
      lift: 0,
    };
    dragWait.lastPhase = pL.phase || pR.phase;
    applyDragWaitPoseDual(outL, outR);
    updatePupilOverlapUniforms(outL, outR);
    // L 도착(정착+가운데) 즉시 루프 — R은 시차 잔여를 루프에서 이어받음
    if (dragWait.modeT >= total) {
      ensureDragWaitEyeSprings();
      if (tm.atGaze && lrDelay > 0) {
        dragWait.rCenterRemain = lrDelay;
        const rProg = clamp01(
          (tR - tm.gazeEnd) / Math.max(1e-6, tm.centerDur)
        );
        dragWait.rCenterU0 = rProg;
      } else {
        dragWait.rCenterRemain = 0;
        dragWait.rCenterU0 = 1;
      }
      enterDragWaitLoopFromIntro(cfg, base, {
        sx: dragWait.eyeR.sprSx.x,
        sy: dragWait.eyeR.sprSy.x,
        vsx: dragWait.eyeR.sprSx.v,
        vsy: dragWait.eyeR.sprSy.v,
      });
      if (objectDrag?.pupilMode === "gazeHold") {
        objectDrag.pupilMode = "locked";
      }
    }
    return true;
  }

  // —— introGrow: (구) 오버슈트 커짐 — introPulse:false 폴백
  if (dragWait.mode === "introGrow") {
    dragWait.modeT += dt;
    clearPupilIntroWave();
    const sc = cfg.introScale ?? 1.2;
    const over = cfg.introOvershoot ?? 1.24;
    const growDur = cfg.introGrowDuration ?? 0.18;
    const peakT = growDur * 0.55;
    if (dragWait.modeT < peakT) {
      dragWait.tgt.sx = over;
      dragWait.tgt.sy = over;
    } else {
      dragWait.tgt.sx = sc;
      dragWait.tgt.sy = sc;
    }
    dragWait.tgt.lift = 0;
    dragWait.glassTgt.sx = 1;
    dragWait.glassTgt.sy = 1;
    stepDragWaitSprings(dt, cfg, 1.55);
    if (
      dragWait.modeT >= growDur &&
      springSettled(dragWait.sprSx, sc, 0.025, 0.2)
    ) {
      dragWait.mode = cfg.introTremble === false ? "loop" : "introTremble";
      dragWait.modeT = 0;
      dragWait.tgt.sx = sc;
      dragWait.tgt.sy = sc;
      if (dragWait.mode === "loop") enterDragWaitLoopFromIntro(cfg, base);
    } else if (dragWait.modeT >= growDur + 0.12) {
      dragWait.mode = cfg.introTremble === false ? "loop" : "introTremble";
      dragWait.modeT = 0;
      dragWait.tgt.sx = sc;
      dragWait.tgt.sy = sc;
      if (dragWait.mode === "loop") enterDragWaitLoopFromIntro(cfg, base);
    }
    return true;
  }

  // —— introTremble: (구) 떨림+테두리 물결 — 플래그 OFF면 스킵 경로
  if (dragWait.mode === "introTremble") {
    dragWait.modeT += dt;
    const sc = cfg.introScale ?? 1.2;
    dragWait.tgt.sx = sc;
    dragWait.tgt.sy = sc;
    dragWait.tgt.lift = 0;
    if (cfg.introTremble !== false) {
      dragWait.addTremble = sampleIntroTrembleAdd(dragWait.modeT, cfg);
    } else {
      dragWait.addTremble = { dSx: 0, dSy: 0, offX: 0, offY: 0 };
    }
    stepDragWaitSprings(dt, cfg);
    if (cfg.introWave !== false) {
      const wave = sampleIntroWave(dragWait.modeT, cfg);
      const sxNow = dragWait.pose?.L?.sx ?? dragWait.sprSx?.x ?? sc;
      const syNow = dragWait.pose?.L?.sy ?? dragWait.sprSy?.x ?? sc;
      const ampSafe = clampIntroWaveAmpInsideGlass(wave.amp, sxNow, syNow);
      setPupilIntroWave({
        amp: ampSafe,
        k: wave.k,
        phaseL: wave.phaseL,
        phaseR: wave.phaseR,
      });
    } else {
      clearPupilIntroWave();
    }
    updatePupilOverlapUniforms(dragWait.pose?.L, dragWait.pose?.R);
    if (dragWait.modeT >= (cfg.introTrembleDuration ?? 0.175)) {
      enterDragWaitLoopFromIntro(cfg, base);
    }
    return true;
  }

  // —— hover (눈 위 대기) — eyeHoverEnabled:false 면 즉시 루프 복귀
  if (dragWait.mode === "hover") {
    if (cfg.eyeHoverEnabled === false || !overEye) {
      dragWait.mode = "loop";
      dragWait.cycleT = 0;
      dragWait.pendingHover = false;
      dragWait.addTremble = { dSx: 0, dSy: 0, offX: 0, offY: 0 };
      beginDragWaitCycle(cfg);
      dragWait.tgt.sx = base;
      dragWait.tgt.sy = base;
      dragWait.tgt.lift = 0;
    } else {
      const hs = cfg.simpleLoop
        ? cfg.simpleLoopBaseScale ?? 1
        : cfg.eyeHoverScale ?? 1.12;
      dragWait.tgt.sx = hs;
      dragWait.tgt.sy = hs;
      dragWait.tgt.lift = 0;
      // 호버 떨림도 스프링 위에 직접 가산
      const hz = cfg.eyeHoverTrembleHz ?? 14;
      const amp = cfg.eyeHoverTremblePx ?? 0.6;
      const ang = performance.now() * 0.001 * hz * Math.PI * 2;
      dragWait.addTremble = {
        dSx: Math.sin(ang) * 0.012,
        dSy: -Math.sin(ang) * 0.012,
        offX: Math.cos(ang * 1.1) * amp,
        offY: Math.sin(ang) * amp,
      };
      dragWait.glassTgt.sx = 1;
      dragWait.glassTgt.sy = 1;
    }
    stepDragWaitSprings(dt, cfg);
    return true;
  }

  // —— loop
  if (cfg.eyeHoverEnabled !== false && overEye) dragWait.pendingHover = true;
  else dragWait.pendingHover = false;

  ensureDragWaitEyeSprings();
  if (!dragWait.cyclePlan) beginDragWaitCycle(cfg);

  // 속도 목표 — simpleLoop면 부스트 OFF
  if (cfg.simpleLoop && cfg.simpleLoopEnableSpeedBoost === false) {
    dragWait.speedMulLive = 1;
    dragWait.speedMulTarget = 1;
    dragWait.speedDecayT = 0;
    dragWait.speedDecayFrom = null;
  } else {
    const speed01 = measureDragPointerSpeed01(cfg);
    const boostMax = cfg.speedBoostMax ?? 1.4;
    const liveTarget = lerp(1, boostMax, speed01);
    dragWait.speedMulTarget = liveTarget;
    const decay = Math.max(0.15, cfg.speedDecay ?? 0.6);
    if (liveTarget < (dragWait.speedMulLive || 1) - 0.01) {
      if (dragWait.speedDecayFrom == null) {
        dragWait.speedDecayFrom = dragWait.speedMulLive || 1;
        dragWait.speedDecayT = 0;
      }
      dragWait.speedDecayT = (dragWait.speedDecayT || 0) + dt;
      const u = Math.min(1, dragWait.speedDecayT / decay);
      const e = 1 - (1 - u) * (1 - u);
      dragWait.speedMulLive = lerp(dragWait.speedDecayFrom, 1, e);
    } else {
      dragWait.speedDecayT = 0;
      dragWait.speedDecayFrom = null;
    }
  }
  updateDragWaitDebugHud();

  const plan = dragWait.cyclePlan;
  const cycleDur = getDragWaitCycleDuration(cfg, plan);
  const timeMul = Math.max(0.35, dragWait.lockedTimeMul || 1);
  const prevT = dragWait.cycleT;
  dragWait.cycleT += dt / timeMul;

  // 바퀴 종료 — 다음 바퀴를 미루지 않음
  if (dragWait.cycleT >= cycleDur) {
    dragWait.cycleT = 0;
    if (
      cfg.eyeHoverEnabled !== false &&
      dragWait.pendingHover &&
      overEye
    ) {
      dragWait.mode = "hover";
      dragWait.pendingHover = false;
      dragWait.tgt.sx = cfg.eyeHoverScale ?? 1.12;
      dragWait.tgt.sy = cfg.eyeHoverScale ?? 1.12;
      dragWait.tgt.lift = 0;
      setDragWaitGlassTarget(0, cfg);
      stepDragWaitSprings(dt, cfg);
      return true;
    }
    beginDragWaitCycle(cfg);
  }

  const hopL = sampleDragWaitCycle(dragWait.cycleT, plan, cfg, "L");
  const hopR = sampleDragWaitCycle(dragWait.cycleT, plan, cfg, "R");
  // 큰 뚱 rise(/apex)만 벽 탭 — 띠용·pause·simple fall은 끔
  const wallPhase = (ph) => {
    if (typeof ph !== "string") return false;
    if (cfg.simpleLoop) {
      // 꼭대기 머묾·하강까지 벽 탭 허용 (둥은 머묾 없음)
      return (
        ph === "thudRise" ||
        ph.startsWith("thudRise") ||
        ph === "thudHang" ||
        ph.startsWith("thudHang") ||
        ph === "thudFall" ||
        ph.startsWith("thudFall")
      );
    }
    return (
      ph.startsWith("thudRise") ||
      ph.startsWith("thudApex") ||
      ph.startsWith("thudFall")
    );
  };
  const rearm = (eye, ph) => {
    if (
      typeof ph === "string" &&
      (ph.startsWith("thudCrouch") ||
        ph.startsWith("bounce") ||
        ph.startsWith("dum") ||
        ph === "pause" ||
        ph === "thudGap" ||
        ph.startsWith("wait") ||
        ph === "thudLand")
    ) {
      eye.wallTapArmed = true;
      eye.didSquashThisHop = false;
    }
  };
  rearm(dragWait.eyeL, hopL.phase);
  rearm(dragWait.eyeR, hopR.phase);
  dragWait.eyeL.allowWallTap = !!plan.allowWallTap && wallPhase(hopL.phase);
  dragWait.eyeR.allowWallTap = !!plan.allowWallTap && wallPhase(hopR.phase);
  dragWait.eyeL.tgt.sx = hopL.sx * base;
  dragWait.eyeL.tgt.sy = hopL.sy * base;
  dragWait.eyeL.tgt.lift = hopL.lift;
  dragWait.eyeL._landPulse = !!hopL.landPulse;
  dragWait.eyeR.tgt.sx = hopR.sx * base;
  dragWait.eyeR.tgt.sy = hopR.sy * base;
  dragWait.eyeR.tgt.lift = hopR.lift;
  dragWait.eyeR._landPulse = !!hopR.landPulse;
  // 공유 tgt(평균) — 인트로/정지 경로 호환
  dragWait.tgt.sx = (dragWait.eyeL.tgt.sx + dragWait.eyeR.tgt.sx) * 0.5;
  dragWait.tgt.sy = (dragWait.eyeL.tgt.sy + dragWait.eyeR.tgt.sy) * 0.5;
  dragWait.tgt.lift = (dragWait.eyeL.tgt.lift + dragWait.eyeR.tgt.lift) * 0.5;

  const phase = hopL.phase || hopR.phase;
  if (
    (hopL.glassMul > 0 || hopR.glassMul > 0) &&
    phase !== dragWait.lastPhase
  ) {
    // 착지 jelly는 stepDragWaitSprings landPulse에서 처리
  }
  if (phase === "pause" || String(phase).includes("Crouch")) {
    if (!hopL.landPulse && !hopR.landPulse) {
      // keep recovering toward 1 via spring unless pulse just set
    }
  }

  dragWait.lastPhase = phase;

  // R 시차: L 루프 시작 후에도 가운데 이동 잔여를 이어 붙임
  if (dragWait.introAtGaze && dragWait.rCenterRemain > 0) {
    const tm = getIntroPulseTiming(cfg);
    const span = Math.max(1e-6, tm.lrDelay || 0.08);
    dragWait.rCenterRemain = Math.max(0, dragWait.rCenterRemain - dt);
    const done = 1 - dragWait.rCenterRemain / span;
    const u = lerp(dragWait.rCenterU0 ?? 0, 1, clamp01(done));
    const e = easeInOutCubicLocal(u);
    const fx = dragWait.frozenOffR?.x || 0;
    const fy = dragWait.frozenOffR?.y || 0;
    const sag = tm.centerPathSag || 0;
    const raw = {
      x: lerp(fx, 0, e),
      y: lerp(fy, 0, e) - sag * Math.sin(Math.PI * u),
    };
    dragWait.rGazeOff = pushGazeOffsetInsideGlass(
      "R",
      dragWait.eyeR?.sprSx?.x ?? 1,
      dragWait.eyeR?.sprSy?.x ?? 1,
      raw.x,
      raw.y
    );
  } else {
    dragWait.rGazeOff = null;
  }

  stepDragWaitSprings(dt, cfg);
  return true;
}

/** 캡처/진단: intro|introTremble|thudLand|bounce1|hover … */
function seekDragWait(opts = {}) {
  if (!dragWait) startDragWait();
  if (!dragWait) return null;
  if (objectDrag) {
    objectDrag.pupilMode = "locked";
    objectDrag.active = true;
  }
  const pl = ensurePupilLookState();
  pl.pointerActive = false;
  pl.tgtOffL.set(0, 0);
  pl.tgtOffR.set(0, 0);
  const cfg = dragWaitCfg();
  const kind = opts.phase || "thudLand";
  const hMul = opts.heightMul ?? 1;
  const base = cfg.simpleLoop
    ? cfg.simpleLoopBaseScale ?? 1
    : cfg.dragBaseScale ?? 1.12;

  const snap = (sx, sy, lift, glass = null) => {
    const raw = computeDragWaitContactSquash(sx, sy, lift, 0);
    const sxA = raw.hit ? raw.sxOut : sx;
    const syA = raw.hit ? raw.syOut : sy;
    const liftA = raw.hit ? raw.liftOut : lift;
    dragWait.sprSx.x = sx;
    dragWait.sprSx.v = 0;
    dragWait.sprSy.x = sy;
    dragWait.sprSy.v = 0;
    dragWait.sprLift.x = lift;
    dragWait.sprLift.v = 0;
    dragWait.sprContactSx = { x: raw.hit ? raw.sxMul : 1, v: 0 };
    dragWait.sprContactSy = { x: raw.hit ? raw.syMul : 1, v: 0 };
    dragWait.tgt.sx = sx;
    dragWait.tgt.sy = sy;
    dragWait.tgt.lift = lift;
    dragWait.contact = {
      hit: raw.hit,
      hitTop: !!raw.hitTop,
      hitSide: !!raw.hitSide,
      sxMul: raw.sxMul,
      syMul: raw.syMul,
      penTop: +(raw.pen?.top || 0).toFixed(2),
      penSide: +(raw.pen?.side || 0).toFixed(2),
      penAfter: raw.penAfter ? +(raw.penAfter.max || 0).toFixed(2) : 0,
    };
    dragWait.pose = { sx: sxA, sy: syA, lift: liftA };
    dragWait.seekOverride = { sx, sy, lift, ...(glass || {}) };
    applyDragWaitPose(sxA, syA, liftA);
    if (glass?.glass) {
      ensureDragWaitJelly();
      applyEyeJellyScale(glass.glassSx, glass.glassSy);
      dragWait.sprGlassSx.x = glass.glassSx;
      dragWait.sprGlassSy.x = glass.glassSy;
    } else if (raw.hit) {
      ensureDragWaitJelly();
      const pulse = Math.max(0.05, Number(cfg.wallContactJellyMul ?? 0.18));
      const amp = (cfg.glassJellyMul ?? 0.25) * pulse;
      applyEyeJellyScale(
        1 + (INSERT?.jellyAmpX ?? 0.06) * amp,
        1 - (INSERT?.jellyAmpY ?? 0.05) * amp
      );
    } else if (dragWaitOwnsJelly && !objectInsert) {
      applyEyeJellyScale(1, 1);
    }
    updatePupilOverlapUniforms();
    syncGlassSceneReflectUniforms();
    renderOnce();
    const penAfter =
      raw.penAfter || measureDragWaitWallPenetration(sxA, syA, liftA, 0);
    return {
      sx: sxA,
      sy: syA,
      lift: liftA,
      wantSx: sx,
      wantSy: sy,
      wantLift: lift,
      contact: dragWait.contact,
      penAfter,
      phase: kind,
      ...(glass || {}),
    };
  };

  if (
    kind === "intro" ||
    kind === "introPulse" ||
    kind === "introPulsePeak" ||
    kind === "introPulseAt"
  ) {
    ensureIntroPulseInsideGlass(cfg);
    const tm = getIntroPulseTiming(cfg);
    const { lrDelay, total, tSwellPeak, swellSy, swellSx } = tm;
    const peak = swellSy;
    const tPeak = tSwellPeak || 0.3;
    const t =
      kind === "introPulseAt" && opts.t != null
        ? Math.max(0, Number(opts.t) || 0)
        : kind === "introPulsePeak" || kind === "intro" || kind === "introPulse"
          ? tPeak
          : tPeak;
    clearPupilIntroWave();
    dragWait.seekOverride = null;
    dragWait.holdIntroPulse = null;
    dragWait.addTremble = { dSx: 0, dSy: 0, offX: 0, offY: 0 };
    ensureDragWaitEyeSprings();
    if (t >= total) {
      enterDragWaitLoopFromIntro(cfg, cfg.simpleLoopBaseScale ?? 1);
      renderOnce();
      return {
        mode: "loop",
        modeT: 0,
        phase: kind,
        t,
        total,
        lrDelay,
        peak,
        peakSx: swellSx,
        peakSy: swellSy,
        restDropY: dragWait.restDropY ?? 0,
      };
    }
    dragWait.mode = "introPulse";
    dragWait.modeT = t;
    dragWait.introAtGaze = tm.atGaze;
    if (opts.gazeL) {
      dragWait.frozenOffL = {
        x: opts.gazeL.x || 0,
        y: opts.gazeL.y || 0,
      };
    }
    if (opts.gazeR) {
      dragWait.frozenOffR = {
        x: opts.gazeR.x || 0,
        y: opts.gazeR.y || 0,
      };
    }
    const pL = sampleIntroDisney(t, cfg);
    const pR = sampleIntroDisney(t - lrDelay, cfg);
    const gL = sampleIntroGazeOffset("L", t, pL.sx, pL.sy, cfg);
    const gR = sampleIntroGazeOffset("R", t - lrDelay, pR.sx, pR.sy, cfg);
    dragWait.holdIntroPulse = {
      sxL: pL.sx,
      syL: pL.sy,
      sxR: pR.sx,
      syR: pR.sy,
      offXL: gL.x,
      offYL: gL.y,
      offXR: gR.x,
      offYR: gR.y,
      sL: (pL.sx + pL.sy) * 0.5,
      sR: (pR.sx + pR.sy) * 0.5,
      t,
      phaseL: pL.phase,
      phaseR: pR.phase,
    };
    applyIntroPulseEyeScale(dragWait.eyeL, pL.sx, pL.sy);
    applyIntroPulseEyeScale(dragWait.eyeR, pR.sx, pR.sy);
    dragWait.eyeL.sprSx.x = pL.sx;
    dragWait.eyeL.sprSy.x = pL.sy;
    dragWait.eyeL.sprSx.v = 0;
    dragWait.eyeL.sprSy.v = 0;
    dragWait.eyeL.prevOutSx = pL.sx;
    dragWait.eyeL.prevOutSy = pL.sy;
    dragWait.eyeR.sprSx.x = pR.sx;
    dragWait.eyeR.sprSy.x = pR.sy;
    dragWait.eyeR.sprSx.v = 0;
    dragWait.eyeR.sprSy.v = 0;
    dragWait.eyeR.prevOutSx = pR.sx;
    dragWait.eyeR.prevOutSy = pR.sy;
    dragWait.eyeL.wallFsm = null;
    dragWait.eyeR.wallFsm = null;
    dragWait.sprSx.x = (pL.sx + pR.sx) * 0.5;
    dragWait.sprSy.x = (pL.sy + pR.sy) * 0.5;
    dragWait.tgt.sx = dragWait.sprSx.x;
    dragWait.tgt.sy = dragWait.sprSy.x;
    dragWait.tgt.lift = 0;
    const outL = {
      side: "L",
      sx: pL.sx,
      sy: pL.sy,
      lift: 0,
      offX: gL.x,
      offY: gL.y,
      rotZ: 0,
      wallHit: false,
      overflow: 0,
    };
    const outR = {
      side: "R",
      sx: pR.sx,
      sy: pR.sy,
      lift: 0,
      offX: gR.x,
      offY: gR.y,
      rotZ: 0,
      wallHit: false,
      overflow: 0,
    };
    dragWait.pose = {
      L: outL,
      R: outR,
      sx: (pL.sx + pR.sx) * 0.5,
      sy: (pL.sy + pR.sy) * 0.5,
      lift: 0,
    };
    applyDragWaitPoseDual(outL, outR);
    updatePupilOverlapUniforms(outL, outR);
    renderOnce();
    return {
      sx: pL.sx,
      sy: pL.sy,
      sxR: pR.sx,
      syR: pR.sy,
      offXL: gL.x,
      offYL: gL.y,
      offXR: gR.x,
      offYR: gR.y,
      lift: 0,
      peak,
      peakSx: swellSx,
      peakSy: swellSy,
      lrDelay,
      total,
      modeT: t,
      phase: kind,
      phaseL: pL.phase,
      phaseR: pR.phase,
      restDropY: dragWait.restDropY ?? 0,
    };
  }
  if (kind === "introGrow") {
    const over = cfg.introOvershoot ?? 1.24;
    return snap(over, over, 0);
  }
  if (kind === "introTremble" || kind === "introWave") {
    const sc = cfg.introScale ?? 1.2;
    const amp =
      cfg.introTremble !== false ? cfg.introTrembleScale ?? 0.025 : 0;
    const attack = cfg.introWaveAttack ?? 0.08;
    ensureDragWaitRestClearance(cfg);
    if (cfg.introWave !== false) {
      const wave = sampleIntroWave(attack, cfg);
      const ampSafe = clampIntroWaveAmpInsideGlass(wave.amp, sc, sc);
      setPupilIntroWave({
        amp: ampSafe,
        k: wave.k,
        phaseL: wave.phaseL,
        phaseR: wave.phaseR,
      });
    } else {
      clearPupilIntroWave();
    }
    dragWait.mode = "introTremble";
    dragWait.modeT = attack;
    return snap(sc + amp, sc - amp, cfg.introTremblePxY ?? 1, null);
  }
  if (kind === "hover") {
    const hs = cfg.eyeHoverScale ?? 1.12;
    return snap(hs, hs, 0.25);
  }
  if (kind === "pause") {
    return snap(base, base, 0);
  }

  const plan = cfg.simpleLoop
    ? createDragWaitCyclePlan(cfg, {
        cycleIndex: 0,
        prevPattern: "simple",
        prevVariation: null,
        patternStreak: 1,
        nearMul: 1,
        speedMul: 1,
        rnd: () => 0.5,
      })
    : {
        pattern: "normal",
        heightMul: hMul,
        bounceCount: cfg.bounceCount ?? 3,
        pauseDur: cfg.pauseDuration ?? 0.15,
        apexHold: (cfg.thudApexHold ?? 0.06) * (cfg.loopTempo ?? 0.8),
        lateSide: null,
        tallSide: null,
        lrDelay: 0,
        lrHeightBoost: 1,
        extraBounceSide: null,
        extraBounceScale: 0,
        extraBounceDur: 0,
        doubleThudSecondMul: 1.18,
        baseLiftPx: cfg.thudLiftPx ?? 22,
      };
  if (cfg.simpleLoop) {
    plan.heightMul = hMul;
    plan.lateSide = null;
    plan.lrDelay = 0;
  }
  const t =
    kind === "loopAt" && opts.t != null
      ? Math.max(0, Number(opts.t) || 0)
      : Math.max(0, seekDragWaitCycleTime(kind, cfg, plan));
  const hop = sampleDragWaitCycle(t, plan, cfg, null);
  const sx = hop.sx * base;
  const sy = hop.sy * base;
  const glassMul =
    kind === "thudLand" || kind === "land"
      ? 1
      : kind === "bounce1Land" || kind === "bounceLand1"
        ? cfg.glassBounceMul ?? 0.35
        : hop.glassMul || 0;
  const glass =
    glassMul > 0
      ? {
          glass: true,
          glassSx:
            1 +
            (INSERT?.jellyAmpX ?? 0.06) *
              (cfg.glassJellyMul ?? 0.25) *
              glassMul,
          glassSy:
            1 -
            (INSERT?.jellyAmpY ?? 0.05) *
              (cfg.glassJellyMul ?? 0.25) *
              glassMul,
        }
      : null;
  dragWait.mode = "loop";
  dragWait.cycleT = t;
  dragWait.cyclePlan = plan;
  dragWait.lastPhase = hop.phase;
  ensureDragWaitEyeSprings();
  dragWait.eyeL.sprSx = { x: sx, v: 0 };
  dragWait.eyeL.sprSy = { x: sy, v: 0 };
  dragWait.eyeL.sprLift = { x: hop.lift, v: 0 };
  dragWait.eyeL.tgt = { sx, sy, lift: hop.lift };
  dragWait.eyeR.sprSx = { x: sx, v: 0 };
  dragWait.eyeR.sprSy = { x: sy, v: 0 };
  dragWait.eyeR.sprLift = { x: hop.lift, v: 0 };
  dragWait.eyeR.tgt = { sx, sy, lift: hop.lift };
  // simpleLoop 시크: contact squash로 웅크림/착지 실루엣이 뭉개지지 않게 raw 포즈
  if (cfg.simpleLoop || opts.rawPose) {
    const outL = {
      side: "L",
      sx,
      sy,
      lift: hop.lift,
      offX: 0,
      rotZ: 0,
      wallHit: false,
      overflow: 0,
    };
    const outR = {
      side: "R",
      sx,
      sy,
      lift: hop.lift,
      offX: 0,
      rotZ: 0,
      wallHit: false,
      overflow: 0,
    };
    dragWait.pose = { L: outL, R: outR, sx, sy, lift: hop.lift };
    dragWait.sprSx.x = sx;
    dragWait.sprSy.x = sy;
    dragWait.sprLift.x = hop.lift;
    dragWait.tgt.sx = sx;
    dragWait.tgt.sy = sy;
    dragWait.tgt.lift = hop.lift;
    dragWait.seekOverride = { sx, sy, lift: hop.lift };
    applyDragWaitPoseDual(outL, outR);
    if (glass?.glass) {
      ensureDragWaitJelly();
      applyEyeJellyScale(glass.glassSx, glass.glassSy);
    }
    updatePupilOverlapUniforms(outL, outR);
    renderOnce();
    return {
      sx,
      sy,
      lift: hop.lift,
      wantSx: sx,
      wantSy: sy,
      wantLift: hop.lift,
      phase: hop.phase || kind,
      cycleT: t,
    };
  }
  return snap(sx, sy, hop.lift, glass);
}

function clearDragWaitSeek() {
  if (dragWait) dragWait.seekOverride = null;
}

function beginInsertFromDrag(d) {
  stopDragWait(false);
  if (!d?.obj || INSERT?.enabled === false) return false;
  const style = getInsertStyle();
  const liftZ = d.liftZ ?? d.obj.position.z;
  const startPos = d.obj.position.clone();
  const glassZ = GLASS_EYES.z ?? 1600;
  const pupilZ = PUPILS.z ?? 1200;
  const betweenZ = pupilZ + (glassZ - pupilZ) * 0.55;

  let targetPos;
  let gulpSide = "L";
  let pupilRadius = 80;
  let phase = "suck";

  // 낙하/흡입 목표 z — 글씨·배지보다 앞(sceneFront). 유리 뒤 이동은 숨은 뒤.
  const frontZ = insertLabelSafeFrontZ(glassZ + 28);
  if (style === "jelly") {
    // XY 유지, 유리 쪽(여전히 글씨 앞)으로 툭 낙하
    targetPos = new THREE.Vector3(startPos.x, startPos.y, frontZ);
    phase = "drop";
  } else if (style === "swallow") {
    const near = getNearestPupilFromPos(startPos);
    if (near) {
      targetPos = new THREE.Vector3(near.center.x, near.center.y, frontZ);
      gulpSide = near.side;
      pupilRadius = near.radius;
    } else {
      const c = getEyeCenterWorld();
      targetPos = new THREE.Vector3(c.x, c.y, frontZ);
    }
  } else {
    const c = getEyeCenterWorld();
    targetPos = new THREE.Vector3(c.x, c.y, frontZ);
    backupInsertOpacity(d.obj);
  }

  const dx = targetPos.x - startPos.x;
  const dy = targetPos.y - startPos.y;
  const travelLen = Math.hypot(dx, dy) || 1;
  const spinAxis = new THREE.Vector3(dx / travelLen, dy / travelLen, 0);

  objectInsert = {
    phase,
    style,
    name: d.name,
    obj: d.obj,
    restPos: d.restPos.clone(),
    restRot: d.restRot.clone(),
    restScale: d.restScale.clone(),
    homeZ: d.homeZ ?? d.restPos.z,
    startPos,
    startRot: d.obj.rotation.clone(),
    startQuat: d.obj.quaternion.clone(),
    startScale: d.obj.scale.clone(),
    targetPos,
    spinAxis,
    gulpSide,
    pupilRadius,
    liftZ,
    behindGlass: false,
    homeParent: d.obj.parent,
    behindZ: style === "fade" ? glassZ - (BEHIND_GLASS_MARGIN ?? 80) : betweenZ,
    t: 0,
    vanishT: 0,
    vanished: false,
    impactScale: null,
    pupilBounceMul: 1,
    pupilGulpMul: 1,
    resumeGrace: d.resumeGrace ?? DRAG.resumeGrace ?? 0.3,
    clientX: d.clientX,
    clientY: d.clientY,
  };
  setInsertRimHintTarget(false);
  if (objectDrag) objectDrag.insertRimWant = 0;
  objectDrag = null;
  setDragSelectBlock(false);
  if (canvas) canvas.style.cursor = "";
  const pl = ensurePupilLookState();
  pl.pointerActive = false;
  pl.tgtOffL.set(0, 0);
  pl.tgtOffR.set(0, 0);
  pl.curOffL.set(0, 0);
  pl.curOffR.set(0, 0);
  applyPupilLookOffsets();
  return true;
}

function finishJellyDropImpact() {
  const ins = objectInsert;
  if (!ins?.obj) return;
  const cfg = INSERT || {};
  const { obj, restScale, restRot } = ins;
  const sqX = cfg.jellySquashX ?? 1.08;
  const sqY = cfg.jellySquashY ?? 0.9;
  // 닿는 순간 납작 — 불투명 유지. 레이어는 앞에서 유지(점프 금지).
  obj.rotation.set(restRot.x, restRot.y, restRot.z);
  obj.scale.set(restScale.x * sqX, restScale.y * sqY, restScale.z);
  ins.impactScale = obj.scale.clone();
  setDragMeshFront(obj, true);
  obj.position.x = ins.startPos.x;
  obj.position.y = ins.startPos.y;
  obj.position.z = insertLabelSafeFrontZ(
    ins.targetPos?.z ?? (GLASS_EYES.z ?? 1600) + 28
  );
  ins.frontKeepZ = obj.position.z;
  beginEyeJelly();
  ins.phase = "jelly";
  ins.t = 0;
  ins.vanishT = 0;
  ins.vanished = false;
  ins.pupilBounceMul = 1;
  // 출렁 + 띠용 동시 시작
  applyEyeJellyScale(1, 1);
}

function finishInsertSuck() {
  const ins = objectInsert;
  if (!ins) return;
  const { obj, name, style } = ins;
  // 소멸 위치가 동공 안인지 한 번 더 스냅 (아직 sceneFront)
  if (style === "swallow" && ins.targetPos) {
    obj.position.x = ins.targetPos.x;
    obj.position.y = ins.targetPos.y;
    obj.position.z = insertLabelSafeFrontZ(ins.targetPos.z);
  }
  obj.visible = false;
  if (style === "fade") applyInsertOpacity(obj, 0);
  // 숨긴 뒤에만 유리 뒤로 — 한 프레임 점프·글씨 앞으로 튀는 것 방지
  commitInsertBehindAfterHidden(ins);
  fireInsertComplete(name);
  // swallow: 꿀꺽 → 띠용 / fade: 바로 띠용
  if (style === "swallow") {
    ins.phase = "gulp";
    ins.t = 0;
    ins.pupilGulpMul = INSERT.gulpScale ?? 1.08;
    ins.pupilBounceMul = 1;
  } else {
    ins.phase = "bounce";
    ins.t = 0;
    ins.pupilBounceMul = 1;
    ins.pupilGulpMul = 1;
  }
  applyPupilLookOffsets();
  updatePupilOverlapUniforms();
}

function resumeLookAfterInsertBounce() {
  const ins = objectInsert;
  if (!ins) return;
  ins.pupilBounceMul = 1;
  ins.pupilGulpMul = 1;
  // 다른 오브제 드래그·DRAG_WAIT 중이면 시선 재개로 포즈를 덮지 않음
  if (objectDrag?.active || dragWait?.active) {
    const name = ins.name;
    const grace = ins.resumeGrace ?? 0.3;
    if (objectSpin?.byName?.[name]) {
      objectSpin.byName[name].cooldownUntil = performance.now() + grace * 1000;
      objectSpin.lastHover = null;
    }
    if (name === "chuchu" && chuchuAnim) {
      chuchuAnim.cooldownUntil = performance.now() + grace * 1000;
      chuchuAnim.pointerOn = false;
    }
    return;
  }
  applyPupilLookOffsets();
  updatePupilOverlapUniforms();
  const pl = ensurePupilLookState();
  pl.curOffL.set(0, 0);
  pl.curOffR.set(0, 0);
  pl.tgtOffL.set(0, 0);
  pl.tgtOffR.set(0, 0);
  if (ins.clientX != null) {
    onPupilLookPointer(ins.clientX, ins.clientY, true);
  }
  const name = ins.name;
  const grace = ins.resumeGrace ?? 0.3;
  if (objectSpin?.byName?.[name]) {
    objectSpin.byName[name].cooldownUntil = performance.now() + grace * 1000;
    objectSpin.lastHover = null;
  }
  if (name === "chuchu" && chuchuAnim) {
    chuchuAnim.cooldownUntil = performance.now() + grace * 1000;
    chuchuAnim.pointerOn = false;
  }
}

function beginInsertRespawn() {
  const ins = objectInsert;
  if (!ins?.obj) return;
  const { obj, restPos, restRot, restScale, homeZ } = ins;
  restoreInsertParent(ins);
  restoreInsertOpacity(obj);
  const zHome = homeZ ?? restPos.z;
  restPos.z = zHome;
  obj.visible = true;
  obj.position.set(restPos.x, restPos.y, zHome);
  obj.rotation.set(restRot.x, restRot.y, restRot.z);
  const startMul = INSERT.respawnStartScale ?? 0.2;
  obj.scale.set(
    restScale.x * startMul,
    restScale.y * startMul,
    restScale.z * startMul
  );
  const floatIt = objectFloat?.items?.find((i) => i.name === ins.name);
  if (floatIt?.restPos) {
    floatIt.restPos.z = zHome;
    floatIt.z = zHome;
  }
  setDragMeshFront(obj, false);
  obj.updateMatrixWorld(true);
  ins.phase = "respawn";
  ins.t = 0;
  ins.startScale = obj.scale.clone();
}

function finishInsertRespawn() {
  endEyeJelly();
  const ins = objectInsert;
  if (!ins?.obj) {
    objectInsert = null;
    return;
  }
  const { obj, restPos, restRot, restScale, homeZ, name } = ins;
  const zHome = homeZ ?? restPos.z;
  obj.position.set(restPos.x, restPos.y, zHome);
  obj.rotation.set(restRot.x, restRot.y, restRot.z);
  obj.scale.copy(restScale);
  obj.visible = true;
  restoreInsertOpacity(obj);
  restoreInsertParent(ins);
  const floatIt = objectFloat?.items?.find((i) => i.name === name);
  if (floatIt?.restPos) {
    floatIt.restPos.z = zHome;
    floatIt.z = zHome;
  }
  obj.updateMatrixWorld(true);
  refreshScreenReflForFloat();
  syncGlassSceneReflectUniforms();
  objectInsert = null;
}

function stepObjectInsert(dt) {
  stepInsertRimHint(dt);
  if (!objectInsert) return false;
  const ins = objectInsert;
  const cfg = INSERT || {};

  // --- jelly: 떨어짐 → 충격(레이어·출렁·띠용) → 제자리 소멸 ---
  if (ins.phase === "drop") {
    const dur = Math.max(0.05, cfg.jellyDropDuration ?? 0.18);
    ins.t += dt;
    const u = Math.min(1, ins.t / dur);
    const e = easeOutCubic(u);
    const { obj, startPos, startScale, targetPos, restRot } = ins;
    obj.position.set(
      startPos.x + (targetPos.x - startPos.x) * e,
      startPos.y + (targetPos.y - startPos.y) * e,
      startPos.z + (targetPos.z - startPos.z) * e
    );
    obj.rotation.set(restRot.x, restRot.y, restRot.z);
    // 낙하 중 배율 유지(잡은 배율) — 끝에서만 납작
    obj.scale.copy(startScale);
    if (insertDrivesEyeFx()) {
      const pl = ensurePupilLookState();
      pl.pointerActive = false;
      pl.curOffL.set(0, 0);
      pl.curOffR.set(0, 0);
      applyPupilLookOffsets();
    }
    if (u >= 1) {
      finishJellyDropImpact();
    }
    return true;
  }

  if (ins.phase === "jelly") {
    const jellyDur = Math.max(0.15, cfg.jellyDuration ?? 0.9);
    const bounceDur = Math.max(0.1, cfg.bounceDuration ?? 0.9);
    const vanishDur = Math.max(0.05, cfg.jellyVanishDuration ?? 0.35);
    ins.t += dt;
    ins.vanishT = (ins.vanishT || 0) + dt;

    const driveEyes = insertDrivesEyeFx();
    if (driveEyes) {
      const { sx, sy } = sampleJellyXY(ins.t, cfg);
      applyEyeJellyScale(sx, sy);
      const keys = cfg.bounceKeys || [1, 1.18, 0.9, 1.06, 0.98, 1];
      ins.pupilBounceMul = sampleKeyframes(ins.t, keys, bounceDur);
    } else {
      ins.pupilBounceMul = 1;
      ins.pupilGulpMul = 1;
    }

    // 유리 앞(sceneFront)에서 제자리 축소 → 0. 숨은 뒤 레이어 이동.
    if (!ins.vanished && ins.obj) {
      const vu = Math.min(1, ins.vanishT / vanishDur);
      const ve = easeInCubic(vu);
      const base = ins.impactScale || ins.restScale;
      const mul = Math.max(0, 1 - ve);
      ins.obj.scale.set(base.x * mul, base.y * mul, base.z * mul);
      ins.obj.position.x = ins.startPos.x;
      ins.obj.position.y = ins.startPos.y;
      ins.obj.position.z =
        ins.frontKeepZ ??
        insertLabelSafeFrontZ(ins.targetPos?.z ?? (GLASS_EYES.z ?? 1600) + 28);
      ins.obj.rotation.set(ins.restRot.x, ins.restRot.y, ins.restRot.z);
      if (vu >= 1) {
        ins.obj.visible = false;
        ins.vanished = true;
        commitInsertBehindAfterHidden(ins);
        fireInsertComplete(ins.name);
      }
    }

    if (driveEyes) {
      const pl = ensurePupilLookState();
      pl.pointerActive = false;
      pl.curOffL.set(0, 0);
      pl.curOffR.set(0, 0);
      applyPupilLookOffsets();
      updatePupilOverlapUniforms();
      syncGlassSceneReflectUniforms();
    }

    if (ins.t >= Math.max(jellyDur, bounceDur)) {
      if (driveEyes && !dragWaitOwnsJelly) {
        applyEyeJellyScale(1, 1);
        endEyeJelly();
      }
      ins.pupilBounceMul = 1;
      resumeLookAfterInsertBounce();
      notifyInsertShowEnded(ins);
      if (cfg.respawn === false) {
        if (ins.obj) {
          restoreInsertOpacity(ins.obj);
          restoreInsertParent(ins);
        }
        objectInsert = null;
      } else {
        ins.phase = "hidden";
        ins.t = 0;
      }
    }
    return true;
  }

  if (ins.phase === "suck") {
    const swallow = ins.style === "swallow";
    const dur = Math.max(
      0.08,
      swallow ? cfg.swallowDuration ?? 0.55 : cfg.suckDuration ?? 0.5
    );
    ins.t += dt;
    const u = Math.min(1, ins.t / dur);
    // 처음 천천히 → 끝에 확 (가속)
    const e = easeInCubic(u);
    const endScale = swallow
      ? cfg.swallowEndScale ?? 0.15
      : cfg.suckEndScale ?? 0.2;

    // 목표 동공 중심 갱신(시선 고정이지만 안전)
    if (swallow && ins.gulpSide) {
      const info = getPupilWorldInfo(ins.gulpSide);
      if (info) {
        ins.targetPos.x = info.center.x;
        ins.targetPos.y = info.center.y;
        ins.pupilRadius = info.radius;
      }
    }

    const tx = ins.targetPos.x;
    const ty = ins.targetPos.y;
    // 보이는 동안은 sceneFront + 글씨보다 앞 z만 보간. 레이어 이동은 finishInsertSuck.
    const tz = insertLabelSafeFrontZ(
      ins.targetPos.z ?? ins.liftZ ?? ins.startPos.z
    );
    ins.targetPos.z = tz;
    const { obj, startPos, startScale, restScale } = ins;
    if (!ins.behindGlass) setDragMeshFront(obj, true);
    obj.position.set(
      startPos.x + (tx - startPos.x) * e,
      startPos.y + (ty - startPos.y) * e,
      startPos.z + (tz - startPos.z) * e
    );

    const targetSx = restScale.x * endScale;
    const targetSy = restScale.y * endScale;
    const targetSz = restScale.z * endScale;
    obj.scale.set(
      startScale.x + (targetSx - startScale.x) * e,
      startScale.y + (targetSy - startScale.y) * e,
      startScale.z + (targetSz - startScale.z) * e
    );

    if (swallow) {
      // 불투명 유지 + 진행 방향 축으로 빙글
      const spins = cfg.swallowSpins ?? 1.25;
      const angle = e * spins * Math.PI * 2;
      const axis = ins.spinAxis || new THREE.Vector3(0, 0, 1);
      const qSpin = new THREE.Quaternion().setFromAxisAngle(axis, angle);
      if (ins.startQuat) {
        obj.quaternion.copy(ins.startQuat).multiply(qSpin);
      } else {
        obj.rotation.set(
          ins.startRot.x,
          ins.startRot.y,
          ins.startRot.z + angle
        );
      }
    } else {
      applyInsertOpacity(obj, 1 - e);
    }

    if (insertDrivesEyeFx()) {
      const pl = ensurePupilLookState();
      pl.pointerActive = false;
      pl.curOffL.set(0, 0);
      pl.curOffR.set(0, 0);
      applyPupilLookOffsets();
    }

    // 소멸: 끝 + (swallow면) 동공 검은 영역 안
    if (u >= 1) {
      if (swallow) {
        const dEnd = Math.hypot(obj.position.x - tx, obj.position.y - ty);
        if (dEnd > (ins.pupilRadius || 80) * 0.85) {
          // 강제 스냅 후 소멸 — 흰 유리 위 방지
          obj.position.x = tx;
          obj.position.y = ty;
        }
      }
      finishInsertSuck();
    }
    return true;
  }

  if (ins.phase === "gulp") {
    const dur = Math.max(0.04, cfg.gulpDuration ?? 0.12);
    const peak = cfg.gulpScale ?? 1.08;
    ins.t += dt;
    // 살짝 커졌다 유지하다 띠용으로 넘김
    const u = Math.min(1, ins.t / dur);
    const driveEyes = insertDrivesEyeFx();
    if (driveEyes) {
      ins.pupilGulpMul = peak;
      ins.pupilBounceMul = 1;
      const pl = ensurePupilLookState();
      pl.pointerActive = false;
      pl.curOffL.set(0, 0);
      pl.curOffR.set(0, 0);
      applyPupilLookOffsets();
      updatePupilOverlapUniforms();
      syncGlassSceneReflectUniforms();
    } else {
      ins.pupilGulpMul = 1;
      ins.pupilBounceMul = 1;
    }
    if (u >= 1) {
      ins.pupilGulpMul = 1;
      ins.phase = "bounce";
      ins.t = 0;
      ins.pupilBounceMul = 1;
    }
    return true;
  }

  if (ins.phase === "bounce") {
    const dur = Math.max(0.1, cfg.bounceDuration ?? 0.9);
    const keys = cfg.bounceKeys || [1, 1.18, 0.9, 1.06, 0.98, 1];
    ins.t += dt;
    const driveEyes = insertDrivesEyeFx();
    if (driveEyes) {
      ins.pupilBounceMul = sampleKeyframes(ins.t, keys, dur);
      const pl = ensurePupilLookState();
      pl.pointerActive = false;
      pl.curOffL.set(0, 0);
      pl.curOffR.set(0, 0);
      applyPupilLookOffsets();
      updatePupilOverlapUniforms();
      syncGlassSceneReflectUniforms();
    } else {
      ins.pupilBounceMul = 1;
    }
    if (ins.t >= dur) {
      ins.pupilBounceMul = 1;
      resumeLookAfterInsertBounce();
      notifyInsertShowEnded(ins);
      if (cfg.respawn === false) {
        // 숨긴 채 종료(리스폰 없음)
        restoreInsertOpacity(ins.obj);
        restoreInsertParent(ins);
        objectInsert = null;
      } else {
        ins.phase = "hidden";
        ins.t = 0;
      }
    }
    return true;
  }

  if (ins.phase === "hidden") {
    // 물 페이지 동안 respawn 보류 — 물속에서 몰래 나타나지 않게
    if (waterFx?.locksInteraction?.()) {
      ins.deferredByWater = true;
      if (ins.obj) ins.obj.visible = false;
      return true;
    }
    // 츄츄 배쓰다듬기 중이면 스티커 복구 보류
    if (ins.name === "chuchu" && chuchuBelly?.isActive?.()) {
      ins.deferredByBelly = true;
      if (ins.obj) ins.obj.visible = false;
      return true;
    }
    const delay = Math.max(0, cfg.respawnDelay ?? 1.2);
    ins.t += dt;
    if (ins.t >= delay) {
      beginInsertRespawn();
    }
    return true;
  }

  if (ins.phase === "respawn") {
    // 물 시작 직후 이미 respawn 중이면 숨기고 보류
    if (waterFx?.locksInteraction?.()) {
      ins.deferredByWater = true;
      ins.phase = "hidden";
      ins.t = 0;
      if (ins.obj) {
        ins.obj.visible = false;
        if (ins.restScale) ins.obj.scale.copy(ins.restScale);
      }
      return true;
    }
    if (ins.name === "chuchu" && chuchuBelly?.isActive?.()) {
      ins.deferredByBelly = true;
      ins.phase = "hidden";
      ins.t = 0;
      if (ins.obj) {
        ins.obj.visible = false;
        if (ins.restScale) ins.obj.scale.copy(ins.restScale);
      }
      return true;
    }
    const dur = Math.max(0.08, cfg.respawnDuration ?? 0.3);
    const over = cfg.respawnOvershoot ?? 1.05;
    const startMul = cfg.respawnStartScale ?? 0.2;
    ins.t += dt;
    const u = Math.min(1, ins.t / dur);
    // 0.2 → over → 1.0
    let mul;
    if (u < 0.7) {
      const t = u / 0.7;
      mul = startMul + (over - startMul) * easeOutCubic(t);
    } else {
      const t = (u - 0.7) / 0.3;
      mul = over + (1 - over) * easeOutCubic(t);
    }
    const { obj, restScale, restPos, restRot, homeZ } = ins;
    obj.position.set(restPos.x, restPos.y, homeZ ?? restPos.z);
    obj.rotation.set(restRot.x, restRot.y, restRot.z);
    obj.scale.set(restScale.x * mul, restScale.y * mul, restScale.z * mul);
    if (u >= 1) {
      finishInsertRespawn();
      return false;
    }
    return true;
  }

  return false;
}

/**
 * 캡처용: 드래그 INSERT를 progress까지 시뮬 (마우스 없이).
 * progress 0..1 = suck 비율. phaseHint: gulp | bounce | restored
 */
function seekInsertCapture(name, progress = 0.5, phaseHint = null) {
  // 진행 중이면 정리. 아직 안 연 손 링크는 열지 않는다.
  cancelHandLink();
  endEyeJelly();
  if (objectInsert) {
    if (objectInsert.obj) {
      objectInsert.obj.visible = true;
      restoreInsertOpacity(objectInsert.obj);
      restoreInsertParent(objectInsert);
      if (objectInsert.restPos) {
        objectInsert.obj.position.copy(objectInsert.restPos);
        objectInsert.obj.rotation.set(
          objectInsert.restRot.x,
          objectInsert.restRot.y,
          objectInsert.restRot.z
        );
        objectInsert.obj.scale.copy(objectInsert.restScale);
      }
    }
    objectInsert = null;
  }
  if (objectDrag) {
    objectDrag = null;
  }
  const obj = findSceneObject(name);
  if (!obj) return { ok: false, reason: "no object" };
  if (!objectFloat) initObjectFloat();
  const floatIt = objectFloat?.items?.find((i) => i.name === name);
  const spinIt = objectSpin?.byName?.[name];
  const homeZ = getLayoutHomeZ(name) ?? obj.position.z;
  const restPos = floatIt?.restPos?.clone?.() || obj.position.clone();
  restPos.z = homeZ;
  const restRot = new THREE.Euler(
    spinIt?.restRot?.x ?? obj.rotation.x,
    spinIt?.restRot?.y ?? obj.rotation.y,
    floatIt?.restRotZ ?? obj.rotation.z
  );
  const restScale = spinIt?.restScale?.clone?.() || obj.scale.clone();
  const near =
    getNearestPupilFromPos(obj.position) ||
    getNearestPupilFromPos({ x: 0, y: 0 });
  const start = obj.position.clone();
  if (near) {
    start.x =
      near.center.x + (near.side === "L" ? -near.radius * 1.6 : near.radius * 1.6);
    start.y = near.center.y + near.radius * 0.3;
  }
  obj.position.copy(start);
  const liftZ = getFrontHomeMaxZ(name) + (DRAG.stackGap ?? 80);
  obj.position.z = liftZ;
  setDragMeshFront(obj, true);
  const fakeDrag = {
    name,
    obj,
    restPos,
    restRot,
    restScale,
    homeZ,
    liftZ,
    resumeGrace: DRAG.resumeGrace ?? 0.3,
    clientX: 0,
    clientY: 0,
  };
  beginInsertFromDrag(fakeDrag);
  if (!objectInsert) return { ok: false, reason: "insert failed" };

  const want = phaseHint || "suck";
  const style = objectInsert.style;
  const steps = 48;

  const stepFor = (totalT, n = steps) => {
    const dt = totalT / n;
    for (let i = 0; i < n; i++) stepObjectInsert(dt);
  };

  if (style === "jelly") {
    const dropDur = INSERT.jellyDropDuration ?? 0.18;
    const vanishDur = INSERT.jellyVanishDuration ?? 0.35;
    const jellyDur = INSERT.jellyDuration ?? 0.9;
    if (want === "impact" || want === "drop") {
      stepFor(dropDur * 0.999);
      // finishJellyDropImpact on last frame
      if (objectInsert?.phase === "drop") stepObjectInsert(0.02);
    } else if (want === "jellyMax" || want === "bounce") {
      stepFor(dropDur + 0.02);
      // t≈0에서 가로 피크(1+ampX) — 한 프레임만
      if (objectInsert?.phase === "jelly") {
        objectInsert.t = 0;
        objectInsert.vanishT = 0;
        stepObjectInsert(0.002);
      }
    } else if (want === "vanish" || want === "suck") {
      stepFor(dropDur + 0.02);
      const p = Math.max(0.15, Math.min(0.85, progress || 0.55));
      stepFor(vanishDur * p, 24);
    } else if (want === "jellyEnd") {
      stepFor(dropDur + jellyDur + 0.02, 80);
    } else if (want === "restored") {
      for (let i = 0; i < 200; i++) {
        if (!objectInsert) break;
        stepObjectInsert(1 / 30);
      }
    } else {
      stepFor(dropDur * Math.max(0, Math.min(1, progress || 0.5)));
    }
  } else {
    const suckDur =
      style === "swallow"
        ? INSERT.swallowDuration ?? 0.55
        : INSERT.suckDuration ?? 0.5;
    if (want === "suck" || want === "vanish") {
      const p =
        want === "vanish" ? 0.97 : Math.max(0, Math.min(0.99, progress));
      stepFor(p * suckDur);
    } else if (want === "gulp") {
      stepFor(suckDur);
      const gDur = INSERT.gulpDuration ?? 0.12;
      if (objectInsert?.phase === "gulp") {
        objectInsert.t = 0;
        stepFor(gDur * 0.35, 6);
      }
    } else if (want === "bounce") {
      stepFor(suckDur);
      stepFor(INSERT.gulpDuration ?? 0.12, 12);
      stepFor((INSERT.bounceDuration ?? 0.9) * 0.15, 20);
    } else if (want === "hidden") {
      stepFor(suckDur);
      stepFor(INSERT.gulpDuration ?? 0.12, 12);
      stepFor((INSERT.bounceDuration ?? 0.9) + 0.05, 40);
      if (objectInsert) {
        objectInsert.phase = "hidden";
        objectInsert.t = 0;
        objectInsert.deferredByWater = false;
        if (objectInsert.obj) objectInsert.obj.visible = false;
      }
    } else if (want === "restored") {
      for (let i = 0; i < 160; i++) {
        if (!objectInsert) break;
        stepObjectInsert(1 / 30);
      }
    }
  }
  refreshScreenReflForFloat();
  syncGlassSceneReflectUniforms();
  renderOnce();
  return {
    ok: true,
    state: getInsertState(),
    jellyScale: eyeJellyRoot
      ? [+eyeJellyRoot.scale.x.toFixed(4), +eyeJellyRoot.scale.y.toFixed(4)]
      : null,
    pos: obj.position.toArray().map((n) => +n.toFixed(1)),
  };
}

function getInsertState() {
  if (!objectInsert) {
    return {
      enabled: INSERT?.enabled !== false,
      active: false,
      phase: null,
      rimHint: +insertRimHint.toFixed(3),
      style: getInsertStyle(),
    };
  }
  const ins = objectInsert;
  let progress = null;
  if (ins.phase === "suck") {
    const suckDur =
      ins.style === "swallow"
        ? INSERT?.swallowDuration ?? 0.55
        : INSERT?.suckDuration ?? 0.5;
    progress = Math.min(1, ins.t / Math.max(1e-4, suckDur));
  } else if (ins.phase === "drop") {
    progress = Math.min(
      1,
      ins.t / Math.max(1e-4, INSERT?.jellyDropDuration ?? 0.18)
    );
  } else if (ins.phase === "jelly") {
    progress = Math.min(
      1,
      ins.t / Math.max(1e-4, INSERT?.jellyDuration ?? 0.9)
    );
  }
  return {
    enabled: INSERT?.enabled !== false,
    active: true,
    phase: ins.phase,
    style: ins.style || getInsertStyle(),
    name: ins.name,
    t: +ins.t.toFixed(3),
    vanishT: +(ins.vanishT || 0).toFixed(3),
    progress: progress != null ? +progress.toFixed(3) : null,
    gulpSide: ins.gulpSide || null,
    pupilBounceMul: +ins.pupilBounceMul.toFixed(4),
    pupilGulpMul: +(ins.pupilGulpMul ?? 1).toFixed(4),
    behindGlass: !!ins.behindGlass,
    vanished: !!ins.vanished,
    visible: !!ins.obj?.visible,
    jellyScale: eyeJellyRoot
      ? [+eyeJellyRoot.scale.x.toFixed(4), +eyeJellyRoot.scale.y.toFixed(4)]
      : null,
    rimHint: +insertRimHint.toFixed(3),
  };
}

function beginObjectDrag(name, clientX, clientY, pointerId) {
  if (!isDragTarget(name)) return false;
  if (isDragInteractionLocked()) return false;
  if (isObjectInsertBusy(name) || isInsertObjectUnavailable(name)) return false;
  const obj = findSceneObject(name);
  if (!obj || obj.visible === false) return false;
  // 다른 오브제 복귀 중이면 즉시 원위치 확정 후 새 드래그
  if (objectDrag?.returning && objectDrag.name !== name) {
    finishObjectDragReturn();
  }
  if (!objectFloat) initObjectFloat();
  if (!objectSpin) initObjectSpin();

  const floatIt = objectFloat?.items?.find((i) => i.name === name);
  const spinIt = objectSpin?.byName?.[name];
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  box.getSize(size);

  const z = obj.position.z;
  const pw = pointerWorldAtZ(clientX, clientY, z);
  const grabOffset = new THREE.Vector2(
    obj.position.x - pw.x,
    obj.position.y - pw.y
  );

  const homeZ =
    getLayoutHomeZ(name) ??
    floatIt?.restPos?.z ??
    obj.position.z;
  // rest는 항상 layout 원본 z — 임시 lift가 누적되지 않게
  if (floatIt?.restPos) floatIt.restPos.z = homeZ;
  if (floatIt) floatIt.z = homeZ;
  const restPos = floatIt?.restPos?.clone?.() || obj.position.clone();
  restPos.z = homeZ;
  const restRot = new THREE.Euler(
    spinIt?.restRot?.x ?? obj.rotation.x,
    spinIt?.restRot?.y ?? obj.rotation.y,
    floatIt?.restRotZ ?? obj.rotation.z
  );
  const restScale = spinIt?.restScale?.clone?.() || obj.scale.clone();

  // 진행 중 spin은 자연 종료 허용 — 새로 시작만 막음
  clearHoverPick();
  if (canvas) canvas.style.cursor = "grabbing";
  setDragSelectBlock(true);
  setDragMeshFront(obj, true);

  objectDrag = {
    active: true,
    returning: false,
    hoverFrozen: true,
    name,
    obj,
    pointerId: pointerId ?? -1,
    grabOffset,
    halfW: size.x * 0.5,
    halfH: size.y * 0.5,
    restPos,
    restRot,
    restScale,
    homeZ,
    liftZ: homeZ,
    grabScale: DRAG.grabScale ?? 1.05,
    followLerp: DRAG.followLerp ?? 0.22,
    startPos: obj.position.clone(),
    startRot: obj.rotation.clone(),
    startScale: obj.scale.clone(),
    returnT: 0,
    pupilMode: DRAG.introAtGaze !== false ? "gazeHold" : "centering",
    pupilCenterT: 0,
    pupilCenterDur:
      DRAG.centerAfterIntroDur ?? DRAG.pupilCenterDuration ?? 0.3,
    resumeGrace: DRAG.resumeGrace ?? 0.3,
    clientX,
    clientY,
  };

  // 잡는 순간 맨 위로(임시 z) — 도착 시 homeZ로 복원
  liftDragObjectTemporarily(objectDrag);
  objectDrag.insertRimWant = 0;
  if (INSERT?.enabled !== false) {
    setInsertRimHintTarget(isPointerInsideGlassEyes(clientX, clientY));
  }

  // 동공: 시선 자리 고정(커서 추적 중지) 또는 구 centering
  const pl = ensurePupilLookState();
  pl.pointerActive = false;
  if (objectDrag.pupilMode === "gazeHold") {
    // 현재 시선 그대로 멈춤 — tgt도 현위치에 고정
    pl.tgtOffL.copy(pl.curOffL);
    pl.tgtOffR.copy(pl.curOffR);
  } else {
    pl.tgtOffL.set(0, 0);
    pl.tgtOffR.set(0, 0);
  }

  // 잡는 순간 배율
  const gs = objectDrag.grabScale;
  obj.scale.set(restScale.x * gs, restScale.y * gs, restScale.z * gs);
  startDragWait();
  fireDragBegin(name);
  return true;
}

function updateObjectDragPointer(clientX, clientY) {
  if (!objectDrag?.active || objectDrag.returning) return;
  objectDrag.clientX = clientX;
  objectDrag.clientY = clientY;
  pushDragPointerSpeedSample(clientX, clientY);
  // DRAG_WAIT 속도 반응용 — 드래그 중에도 포인터 히스토리 갱신
  const st = ensurePupilLookState();
  const b = clientToBoardCoords(clientX, clientY);
  st.boardX = b.x;
  st.boardY = b.y;
  st.clientX = clientX;
  st.clientY = clientY;
  st.pointerHistory.push({ t: performance.now(), x: b.x, y: b.y });
  if (st.pointerHistory.length > 120) st.pointerHistory.shift();
  // 눈 위면 테두리 광 힌트 — 놓았을 때 판정과 같은 규칙
  if (INSERT?.enabled !== false) {
    setInsertRimHintTarget(isDragOverGlassEyes(objectDrag, clientX, clientY));
  }
}

function endObjectDrag() {
  if (!objectDrag?.active || objectDrag.returning) return;
  const d = objectDrag;
  // INSERT: 커서가 유리 ∞ 안이면 빨려 들어감
  if (
    INSERT?.enabled !== false &&
    isDragOverGlassEyes(d, d.clientX, d.clientY)
  ) {
    beginInsertFromDrag(d);
    return;
  }
  stopDragWait(false);
  setInsertRimHintTarget(false);
  d.active = false;
  d.returning = true;
  d.returnT = 0;
  d.startPos = d.obj.position.clone();
  d.startRot = d.obj.rotation.clone();
  d.startScale = d.obj.scale.clone();
  // 복귀 중에도 맨 위 유지(파고들지 않게). restPos.z는 homeZ 그대로.
  const liftZ = d.liftZ ?? d.obj.position.z;
  d.liftZ = liftZ;
  d.startPos.z = liftZ;
  d.obj.position.z = liftZ;
  if (d.restPos) d.restPos.z = d.homeZ ?? d.restPos.z;
  if (canvas) canvas.style.cursor = "";
}

function finishObjectDragReturn() {
  const d = objectDrag;
  if (!d) return;
  const { obj, restPos, restRot, restScale, name, resumeGrace, homeZ } = d;
  const zHome = homeZ ?? getLayoutHomeZ(name) ?? restPos.z;
  restPos.z = zHome;
  obj.position.set(restPos.x, restPos.y, zHome);
  obj.rotation.set(restRot.x, restRot.y, restRot.z);
  obj.scale.copy(restScale);
  // float rest도 layout 원본 z로 복원(누적 금지)
  const floatIt = objectFloat?.items?.find((i) => i.name === name);
  if (floatIt?.restPos) {
    floatIt.restPos.z = zHome;
    floatIt.z = zHome;
  }
  obj.updateMatrixWorld(true);
  setDragMeshFront(obj, false);
  setDragSelectBlock(false);

  // spin / 츄츄 유예
  if (objectSpin?.byName?.[name]) {
    objectSpin.byName[name].cooldownUntil =
      performance.now() + resumeGrace * 1000;
    objectSpin.lastHover = null;
  }
  if (name === "chuchu" && chuchuAnim) {
    chuchuAnim.cooldownUntil = performance.now() + resumeGrace * 1000;
    chuchuAnim.pointerOn = false;
  }

  // 호버·시선 재개 — 가림 순서는 원본 z 기준
  d.hoverFrozen = false;
  d.returning = false;
  d.pupilMode = "follow";
  stopDragWait(true);
  const pl = ensurePupilLookState();
  pl.curOffL.set(0, 0);
  pl.curOffR.set(0, 0);
  pl.tgtOffL.set(0, 0);
  pl.tgtOffR.set(0, 0);
  if (d.clientX != null) {
    onPupilLookPointer(d.clientX, d.clientY, true);
  }
  refreshScreenReflForFloat();
  syncGlassSceneReflectUniforms();
  objectDrag = null;
  if (canvas) canvas.style.cursor = "";
}

function stepObjectDrag(dt) {
  if (!objectDrag) return false;
  const d = objectDrag;

  // 동공: gazeHold(시선 고정) / centering(구) / locked
  if (
    d.pupilMode === "centering" ||
    d.pupilMode === "locked" ||
    d.pupilMode === "gazeHold"
  ) {
    const pl = ensurePupilLookState();
    pl.pointerActive = false;
    if (d.pupilMode === "gazeHold") {
      // 시선 자리 유지 — DRAG_WAIT가 offX/offY로 포즈. 커서 추적만 끔
      pl.tgtOffL.copy(pl.curOffL);
      pl.tgtOffR.copy(pl.curOffR);
      if (!(dragWait?.active || dragWait?.stopping)) {
        applyPupilLookOffsets();
        updatePupilOverlapUniforms();
        syncGlassSceneReflectUniforms();
      }
    } else if (d.pupilMode === "centering") {
      pl.tgtOffL.set(0, 0);
      pl.tgtOffR.set(0, 0);
      d.pupilCenterT += dt;
      const dur = Math.max(0.05, d.pupilCenterDur);
      const k = Math.min(1, d.pupilCenterT / dur);
      const ease = easeOutCubic(k);
      pl.curOffL.x *= 1 - ease * 0.35;
      pl.curOffL.y *= 1 - ease * 0.35;
      pl.curOffR.x *= 1 - ease * 0.35;
      pl.curOffR.y *= 1 - ease * 0.35;
      if (
        k >= 1 ||
        (Math.hypot(pl.curOffL.x, pl.curOffL.y) < 0.15 &&
          Math.hypot(pl.curOffR.x, pl.curOffR.y) < 0.15)
      ) {
        pl.curOffL.set(0, 0);
        pl.curOffR.set(0, 0);
        d.pupilMode = "locked";
      }
      if (!(dragWait?.active || dragWait?.stopping)) {
        applyPupilLookOffsets();
        updatePupilOverlapUniforms();
        syncGlassSceneReflectUniforms();
      }
    } else if (!dragWait?.active && !dragWait?.stopping) {
      pl.curOffL.set(0, 0);
      pl.curOffR.set(0, 0);
      pl.tgtOffL.set(0, 0);
      pl.tgtOffR.set(0, 0);
      applyPupilLookOffsets();
    }
  }

  if (d.returning) {
    const dur = Math.max(0.08, DRAG.returnDuration ?? 0.45);
    d.returnT += dt;
    const u = Math.min(1, d.returnT / dur);
    const e = dragReturnEase(u, DRAG.returnOvershoot ?? 1.04);
    const { obj, startPos, startRot, startScale, restPos, restRot, restScale } = d;
    // XY만 복귀 — z는 liftZ 유지(복귀 중 뒤로 파고들지 않음). 도착 시 finish에서 homeZ.
    const liftZ = d.liftZ ?? startPos.z;
    obj.position.set(
      startPos.x + (restPos.x - startPos.x) * e,
      startPos.y + (restPos.y - startPos.y) * e,
      liftZ
    );
    obj.rotation.x = startRot.x + (restRot.x - startRot.x) * e;
    obj.rotation.y = startRot.y + (restRot.y - startRot.y) * e;
    obj.rotation.z = startRot.z + (restRot.z - startRot.z) * e;
    obj.scale.set(
      startScale.x + (restScale.x - startScale.x) * e,
      startScale.y + (restScale.y - startScale.y) * e,
      startScale.z + (restScale.z - startScale.z) * e
    );
    if (u >= 1) {
      finishObjectDragReturn();
      return false;
    }
    return true;
  }

  if (!d.active) return false;

  // 끌기: 잡는 지점 유지 + 약한 보간 — z는 임시 lift 고정
  const z = d.liftZ ?? d.obj.position.z;
  d.obj.position.z = z;
  const pw = pointerWorldAtZ(d.clientX, d.clientY, z);
  let tx = pw.x + d.grabOffset.x;
  let ty = pw.y + d.grabOffset.y;
  const clamped = clampDragWorldXY(tx, ty, z, d.halfW, d.halfH);
  tx = clamped.x;
  ty = clamped.y;
  const follow = Math.max(0.05, Math.min(1, d.followLerp));
  const k = 1 - Math.pow(1 - follow, Math.max(dt, 1 / 240) * 60);
  d.obj.position.x += (tx - d.obj.position.x) * k;
  d.obj.position.y += (ty - d.obj.position.y) * k;
  d.obj.position.z = z;
  // 각도·크기 유지(잡은 배율)
  d.obj.rotation.set(d.restRot.x, d.restRot.y, d.restRot.z);
  const gs = d.grabScale;
  d.obj.scale.set(
    d.restScale.x * gs,
    d.restScale.y * gs,
    d.restScale.z * gs
  );
  return true;
}

function initDragPointerControls() {
  if (dragListenersOn) return;
  dragListenersOn = true;

  // canvas는 CSS pointer-events:none — window capture로 실제 마우스 입력 수신
  const onDown = (e) => {
    if (DRAG.enabled === false) return;
    if (e.button != null && e.button !== 0) return;
    if (isDragInteractionLocked()) return;
    const hit = pickHoverUnified(e.clientX, e.clientY);
    const name =
      hit.spin || (hit.chuchu ? "chuchu" : null) || hit.name || null;
    if (!isDragTarget(name)) return; // 빈 곳·다른 대상: 기존 동작 유지
    e.preventDefault();
    e.stopPropagation();
    beginObjectDrag(name, e.clientX, e.clientY, e.pointerId);
  };
  const onMove = (e) => {
    if (!objectDrag?.active || objectDrag.returning) return;
    if (
      objectDrag.pointerId >= 0 &&
      e.pointerId != null &&
      e.pointerId !== objectDrag.pointerId
    ) {
      return;
    }
    updateObjectDragPointer(e.clientX, e.clientY);
  };
  const onUp = (e) => {
    if (!objectDrag?.active) return;
    if (
      objectDrag.pointerId >= 0 &&
      e.pointerId != null &&
      e.pointerId !== objectDrag.pointerId
    ) {
      return;
    }
    updateObjectDragPointer(e.clientX, e.clientY);
    const willInsert =
      objectDrag.name === "hand" &&
      handLinkEnabled() &&
      INSERT?.enabled !== false &&
      isDragOverGlassEyes(objectDrag, objectDrag.clientX, objectDrag.clientY);
    endObjectDrag();
    if (willInsert) armHandLinkIfInserted();
  };
  const onLost = () => {
    if (!objectDrag?.active) return;
    const willInsert =
      objectDrag.name === "hand" &&
      handLinkEnabled() &&
      INSERT?.enabled !== false &&
      isDragOverGlassEyes(objectDrag, objectDrag.clientX, objectDrag.clientY);
    endObjectDrag();
    if (willInsert) armHandLinkIfInserted();
  };

  window.addEventListener("pointerdown", onDown, {
    capture: true,
    passive: false,
  });
  window.addEventListener("pointermove", onMove, {
    capture: true,
    passive: true,
  });
  window.addEventListener("pointerup", onUp, {
    capture: true,
    passive: true,
  });
  window.addEventListener("pointercancel", onUp, {
    capture: true,
    passive: true,
  });
  window.addEventListener("blur", onLost);
  document.documentElement.addEventListener("mouseleave", onLost, {
    passive: true,
  });
}

/**
 * 캡처용: phase = before | dragging | released | restored
 * dragging: 보드 좌표로 살짝 이동, 동공 가운데 고정까지 시뮬
 */
function seekDragCapture(phase = "before", opts = {}) {
  if (!objectFloat) initObjectFloat();
  if (!objectSpin) initObjectSpin();
  ensurePupilLookState();
  const name = opts.name || DRAG.targets?.[0] || "natori";
  const obj = findSceneObject(name);
  if (!obj) return { ok: false, reason: "no object" };

  // 안정화: float t=0, 진행 중 드래그 취소
  if (objectDrag?.active || objectDrag?.returning) {
    if (objectDrag.obj) {
      objectDrag.obj.position.copy(objectDrag.restPos);
      objectDrag.obj.rotation.set(
        objectDrag.restRot.x,
        objectDrag.restRot.y,
        objectDrag.restRot.z
      );
      objectDrag.obj.scale.copy(objectDrag.restScale);
      setDragMeshFront(objectDrag.obj, false);
    }
    setDragSelectBlock(false);
    objectDrag = null;
  }
  stepObjectFloat(opts.tFloat != null ? Number(opts.tFloat) : 0);

  const center = projectObjectClient(name);
  if (!center) return { ok: false, reason: "no screen pos" };

  if (phase === "before") {
    const pl = ensurePupilLookState();
    pl.pointerActive = true;
    const b = clientToBoardCoords(center.x + 80, center.y);
    pl.boardX = b.x;
    pl.boardY = b.y;
    // 시선이 커서 쪽을 보도록 짧게 시뮬
    for (let i = 0; i < 30; i++) stepPupilLook(1 / 60);
    refreshScreenReflForFloat();
    syncGlassSceneReflectUniforms();
    renderOnce();
    return {
      ok: true,
      phase,
      name,
      pupil: {
        l: [+pupilLook.curOffL.x.toFixed(2), +pupilLook.curOffL.y.toFixed(2)],
        r: [+pupilLook.curOffR.x.toFixed(2), +pupilLook.curOffR.y.toFixed(2)],
      },
      pos: obj.position.toArray().map((n) => +n.toFixed(1)),
    };
  }

  // start drag at object center
  beginObjectDrag(name, center.x, center.y, -1);
  // move a bit while pupils center
  const dragTo = {
    x: center.x - 120,
    y: center.y + 40,
  };
  const steps = phase === "dragging" ? 36 : phase === "released" ? 20 : 90;
  for (let i = 0; i < steps; i++) {
    const t = Math.min(1, i / 24);
    updateObjectDragPointer(
      center.x + (dragTo.x - center.x) * t,
      center.y + (dragTo.y - center.y) * t
    );
    stepObjectDrag(1 / 60);
    stepObjectFloat(0); // others still float; dragged skipped
    stepPupilLook(1 / 60);
  }

  if (phase === "dragging") {
    refreshScreenReflForFloat();
    syncGlassSceneReflectUniforms();
    renderOnce();
    return {
      ok: true,
      phase,
      name,
      drag: {
        active: !!objectDrag?.active,
        pupilMode: objectDrag?.pupilMode,
      },
      pupil: {
        l: [+pupilLook.curOffL.x.toFixed(2), +pupilLook.curOffL.y.toFixed(2)],
        r: [+pupilLook.curOffR.x.toFixed(2), +pupilLook.curOffR.y.toFixed(2)],
      },
      pos: obj.position.toArray().map((n) => +n.toFixed(1)),
    };
  }

  endObjectDrag();
  if (phase === "released") {
    // 복귀 초입
    for (let i = 0; i < 4; i++) {
      stepObjectDrag(1 / 60);
      stepObjectFloat(0);
    }
    refreshScreenReflForFloat();
    syncGlassSceneReflectUniforms();
    renderOnce();
    return {
      ok: true,
      phase,
      name,
      drag: { returning: !!objectDrag?.returning },
      pos: obj.position.toArray().map((n) => +n.toFixed(1)),
    };
  }

  // restored: finish return
  for (let i = 0; i < 60; i++) {
    if (!objectDrag?.returning && !objectDrag?.active) break;
    stepObjectDrag(1 / 60);
    stepObjectFloat(0);
    stepPupilLook(1 / 60);
  }
  refreshScreenReflForFloat();
  syncGlassSceneReflectUniforms();
  renderOnce();
  return {
    ok: true,
    phase: "restored",
    name,
    drag: objectDrag,
    pupil: pupilLook
      ? {
          l: [+pupilLook.curOffL.x.toFixed(2), +pupilLook.curOffL.y.toFixed(2)],
          r: [+pupilLook.curOffR.x.toFixed(2), +pupilLook.curOffR.y.toFixed(2)],
        }
      : null,
    pos: obj.position.toArray().map((n) => +n.toFixed(1)),
  };
}

function getDragState() {
  if (!objectDrag || (!objectDrag.active && !objectDrag.returning && !objectDrag.name)) {
    return {
      enabled: DRAG.enabled !== false,
      active: false,
      returning: false,
      insert: getInsertState(),
      config: { ...DRAG },
    };
  }
  return {
    enabled: DRAG.enabled !== false,
    active: !!objectDrag.active,
    returning: !!objectDrag.returning,
    name: objectDrag.name,
    pupilMode: objectDrag.pupilMode,
    hoverFrozen: !!objectDrag.hoverFrozen,
    homeZ: objectDrag.homeZ,
    liftZ: objectDrag.liftZ,
    z: objectDrag.obj?.position?.z,
    insertRimWant: !!objectDrag.insertRimWant,
    insert: getInsertState(),
    config: { ...DRAG },
  };
}

function startLoop() {
  if (animating) return;
  animating = true;
  initPupilLookControls();
  initObjectFloat();
  initObjectSpin();
  initSpinPointerControls();
  initDragPointerControls();
  ensureBunnySnow();
  ensureHandPop();
  ensureNatoriHearts();
  ensureChuchuBelly();
  ensureChuchuHandCursor();
  ensureWaterFx();
  ensureInsertBadge()?.catch?.(() => {});
  // 츄츄 INSERT → 배 쓰다듬기
  onInsertComplete("chuchu", () => {
    ensureChuchuBelly()?.appear?.();
  });
  preferReducedMotion = isFloatReducedMotion();
  if (typeof window !== "undefined" && window.matchMedia) {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => {
      preferReducedMotion = mq.matches;
      if (preferReducedMotion) {
        stepObjectFloat(0);
        clearBunnySnow();
        clearHandPopParticles();
        natoriHearts?.hideAllImmediate?.();
      }
    };
    mq.addEventListener?.("change", onChange);
  }
  updateGlassBackgroundUVs();
  renderLoopLastT = performance.now();
  if (objectFloat) objectFloat.t0 = renderLoopLastT;
  const tick = (now) => {
    const dt = Math.min(0.05, (now - renderLoopLastT) / 1000);
    renderLoopLastT = now;
    const tSec = objectFloat ? (now - objectFloat.t0) * 0.001 : 0;
    const waterLock = !!waterFx?.locksInteraction?.();
    const bellyLock = locksByBellyScene();
    const freezePage =
      !!waterFx?.freezesPageMotion?.() || freezesByBellyScene();
    // 물 페이지 settle 이후: 이전 페이지 float 정지. 차오름 중에는 유지.
    // 츄츄 배 중에도 float 정지(페이드가 rest 기준).
    if (!freezePage) stepObjectFloat(tSec);
    if (!waterLock && !bellyLock) {
      stepObjectSpin(dt);
      stepChuchuAnim(dt);
      stepBunnySnow(dt);
      stepHandPop(dt);
      ensureNatoriHearts()?.step(dt);
    } else {
      // 진행 중 스핀/츄츄는 자연 종료만 — 신규 트리거는 잠금
      stepObjectSpin(dt);
      stepChuchuAnim(dt);
      // 물 중에도 하트 스텝(내부에서 숨김)
      ensureNatoriHearts()?.step(dt);
    }
    stepObjectDrag(dt);
    stepDragWait(dt);
    stepScrollLandHop(dt);
    stepObjectInsert(dt);
    // float·spin·drag 이후 — 나토리 퐁·들썩 가산
    stepNatoriStickerMotion(dt);
    ensureChuchuBelly()?.step?.(dt);
    chuchuHandCursor?.step?.(dt);
    stepBellySceneFade(dt);
    insertBadge?.step?.(dt);
    stepDragLabelStamp();
    // 물 중에도 동공 시선 유지(양안 클램프·겹침 방지 규칙 그대로)
    const pupilMoved = stepPupilLook(dt);
    if (pupilMoved || (waterLock && pupilLook?.pointerActive)) {
      waterFx?.invalidateSettledCache?.();
    }
    waterFx?.step?.(dt);
    // 호버 판정: pointermove는 좌표만 — 프레임당 최대 1회 flush
    if (!hoverReactionsFrozen()) flushHoverPick();
    else if (canvas && !objectDrag?.active) canvas.style.cursor = "";
    refreshScreenReflForFloat();
    if (objectSpin?.frameMs && objectSpin.samplingPerf) {
      objectSpin.frameMs.push(dt * 1000);
      if (objectSpin.frameMs.length > 240) objectSpin.frameMs.shift();
    }
    if (hoverPick && now < hoverPick.movingUntil) {
      hoverPick.frameMsWhileMove.push(dt * 1000);
      if (hoverPick.frameMsWhileMove.length > 240) {
        hoverPick.frameMsWhileMove.shift();
      }
    }
    if (bunnySnow?.samplingPerf) {
      bunnySnow.frameMs.push(dt * 1000);
      if (bunnySnow.frameMs.length > 240) bunnySnow.frameMs.shift();
    }
    renderOnce();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export async function initScene3d(canvasEl, sceneEl) {
  sceneElRef = sceneEl;
  setupRenderer(canvasEl);

  sceneBehind = new THREE.Scene();
  sceneGlass = new THREE.Scene();
  sceneFront = new THREE.Scene();
  scene = sceneBehind; // API 호환

  setupCamera();
  setupEnvironments();
  addLightsToScene(sceneBehind, { withKey: true });
  addLightsToScene(sceneGlass, { withKey: false });
  addLightsToScene(sceneFront, { withKey: true });

  // 타이틀 먼저 → overflow 확정 → 배경 판·카메라가 이를 반영
  await addTitlePlane();
  syncCameraToOverflow();

  await addGlassBackgroundPlate();
  await addPupils();
  if (pupilsGroup) pupilsGroup.layers.enable(1);

  const behind = ["coffee", "cucumberNo", "laptop", "laugh", "beer"];
  const front = ["mountain", "bunnyCover", "hand", "natori", "stoneBook", "chuchu"];
  await Promise.all(
    behind.map((name) =>
      addObject(name, OBJECTS[name], sceneBehind, { behindGlass: true })
    )
  );
  await addGlassEyes();
  await Promise.all(front.map((name) => addObject(name, OBJECTS[name], sceneFront)));

  loadReport.notes.push(
    "렌더 2패스: ①배경+WHOAMD+뒤+동공+유리(tx) → ②depth clear+앞. softbox env는 유리만"
  );

  // CSS 타이틀 오버플로·씬 높이 동기화는 main이 getTitleOverflow()로 처리
  resizeToScene(sceneEl);
  // 배치 완료 후 주변 오브젝트 반사 캡처 (resize 안에서도 호출되나 로드 직후 1회 보장)
  updateGlassSceneReflection({ captureAll: true });
  startLoop();
  // 금붕어 GLB·셰이더 미리 로드(물 시작 시 끊김 방지)
  ensureWaterFx()?.preloadFish?.().catch?.(() => {});
  await ensureInsertBadge().catch(() => {});

  function setSolo(name) {
    const all = [
      "coffee",
      "cucumberNo",
      "laptop",
      "laugh",
      "beer",
      "mountain",
      "bunnyCover",
      "hand",
      "natori",
      "stoneBook",
      "chuchu",
      "glassEyes",
      "pupilsGroup",
    ];
    const showAll = !name || name === "all";
    for (const n of all) {
      let obj = null;
      if (n === "glassEyes") obj = glassEyesRoot;
      else if (n === "pupilsGroup") obj = pupilsGroup;
      else {
        obj =
          sceneBehind?.getObjectByName(n) ||
          sceneFront?.getObjectByName(n) ||
          null;
      }
      if (!obj) continue;
      obj.visible = showAll || n === name;
    }
    // 가이드도 해당 PNG만
    document.querySelectorAll(".layout-guide, .align-guide").forEach((img) => {
      const guideName =
        img.dataset.guide === "eyes" ? "glassEyes" : img.dataset.guide;
      img.style.visibility =
        showAll || guideName === name || img.dataset.guide === name
          ? "visible"
          : "hidden";
    });
  }

  const soloQ = new URLSearchParams(location.search).get("solo");
  if (soloQ) setSolo(soloQ);

  /**
   * 정렬 당시와 같은 자동 fit 파이프라인으로 기준 wrap을 만들고,
   * 보존 AABB 중심·크기에 맞게 균일 배율·위치만 조정해 manualAlign을 만든다.
   * 회전/깊이는 보존·layout 값만 사용 (AABB로 추측하지 않음).
   */
  async function convertViaSamePipeline(name, preserved, { behindGlass = false } = {}) {
    const cfg = OBJECTS[name];
    const slot = PNG_GUIDE_SLOTS[name];
    if (!cfg || !slot) {
      return { ok: false, reason: "PNG 가이드 슬롯 또는 OBJECTS 없음" };
    }

    let gltf;
    try {
      gltf = await tryLoadGlb(cfg.glb);
    } catch (e) {
      return {
        ok: false,
        reason: `GLB 로드 실패 — ${e && e.message ? e.message : e}`,
        missing: ["절대 uniformScale(메시 측정 불가)", "GLB"],
      };
    }

    const slotCfg = {
      ...cfg,
      name,
      x: slot.x,
      y: slot.y,
      w: slot.w,
      h: slot.h,
      rotate: slot.rotate ?? cfg.rotate ?? 0,
    };

    let fitCfg = { ...slotCfg };
    let inkBox = null;
    try {
      inkBox = await measurePngInkBoard(cfg.png, slotCfg);
      if (inkBox && inkBox.w > 2 && inkBox.h > 2) {
        const pad = cfg.glbCorrection?.inkPad ?? 0.08;
        const pw = inkBox.w * (1 + pad);
        const ph = inkBox.h * (1 + pad);
        fitCfg = {
          ...slotCfg,
          x: inkBox.x + inkBox.w / 2 - pw / 2,
          y: inkBox.y + inkBox.h / 2 - ph / 2,
          w: pw,
          h: ph,
        };
      }
    } catch {
      /* slot 그대로 */
    }

    const fitted = fitGlbIntoBox(gltf.scene.clone(true), fitCfg, {
      opaque: false,
      place: true,
    });
    const inkTarget = inkBox
      ? { x: inkBox.x, y: inkBox.y, w: inkBox.w, h: inkBox.h }
      : { x: slot.x, y: slot.y, w: slot.w, h: slot.h };
    recenterProjectedAabb(fitted.wrap, inkTarget);
    if (behindGlass) {
      const preserveProps =
        (OBJECTS[name]?.glbCorrection?.flattenZ ?? 1) === 1;
      constrainBehindGlass(fitted.wrap, { allowNonUniformZ: !preserveProps });
      recenterProjectedAabb(fitted.wrap, inkTarget);
    }

    const baseBox = worldAabbToBoardBox(fitted.wrap);
    const t = preserved.aabb;
    if (baseBox.w < 1e-3 || baseBox.h < 1e-3) {
      return { ok: false, reason: "파이프라인 AABB 측정 실패" };
    }

    const fw = t.w / baseBox.w;
    const fh = t.h / baseBox.h;
    const fAvg = (fw + fh) / 2;
    const fRel = Math.abs(fw - fh) / fAvg;
    // 파이프라인 결과 비율과 보존 AABB 비율이 맞아야 균일 배율로 복원 가능
    if (fRel > 0.02) {
      return {
        ok: false,
        reason: `파이프라인 AABB와 보존 AABB 비율 불일치 (fw=${fw.toFixed(4)} fh=${fh.toFixed(4)} relΔ=${(fRel * 100).toFixed(2)}%)`,
        baseBox,
        preservedAabb: t,
        missing: [
          "정렬 직후 absolute uniformScale 기록",
          "비균일 scale.z(constrain) 이후 별도 기록",
        ],
        note: "AABB만으로는 회전·비균일 스케일을 재구성할 수 없음",
      };
    }

    const ux = fitted.wrap.scale.x * fAvg;
    const flat =
      Math.abs(fitted.wrap.scale.x) > 1e-8
        ? fitted.wrap.scale.z / fitted.wrap.scale.x
        : preserved.glbCorrection?.flattenZ ?? 1;
    const corr = preserved.glbCorrection || {};
    const manualAlign = {
      cx: t.x + t.w / 2,
      cy: t.y + t.h / 2,
      z: preserved.z,
      rotX: corr.rotX || 0,
      rotY: corr.rotY || 0,
      rotZ: corr.rotZ || 0,
      rotate: preserved.rotate || 0,
      uniformScale: Number(ux.toFixed(6)),
      flattenZ: Number(flat.toFixed(6)),
    };

    const placed = placeFromManualAlign(gltf.scene.clone(true), manualAlign, {
      opaque: false,
      name,
    });
    // placeFromManualAlign은 flattenZ를 scale 비율로만 적용.
    // 파이프라인 constrain이 scale.z를 비균일로 바꿨다면 flat에 이미 반영됨.
    const a = placed.actual;
    const err = {
      dx: a.x - t.x,
      dy: a.y - t.y,
      dw: a.w - t.w,
      dh: a.h - t.h,
    };
    const maxAbs = Math.max(
      Math.abs(err.dx),
      Math.abs(err.dy),
      Math.abs(err.dw),
      Math.abs(err.dh)
    );
    if (maxAbs > 1.0) {
      return {
        ok: false,
        reason: `복원 검증 AABB 불일치 max|Δ|=${maxAbs.toFixed(2)}`,
        err,
        manualAlign,
        baseBox,
      };
    }
    return {
      ok: true,
      manualAlign,
      err,
      method: "pipeline+uniformScale",
      scaleFactor: fAvg,
      baseBox,
    };
  }

  /**
   * 보존 AABB → manualAlign 변환.
   * 1) 원시 메시+회전으로 균일 배율 유도
   * 2) 실패 시 정렬 당시와 동일 ink-fit 파이프라인으로 재현 후 보정
   */
  async function convertPreservedToManualAlign() {
    const behind = new Set([
      "coffee",
      "cucumberNo",
      "laptop",
      "laugh",
      "beer",
    ]);
    const results = { ok: {}, fail: {}, glass: null };

    for (const [name, preserved] of Object.entries(ALIGN_PRESERVED_OBJECTS)) {
      const cfg = OBJECTS[name];
      if (!cfg) {
        results.fail[name] = { reason: "OBJECTS에 없음" };
        continue;
      }
      try {
        let done = null;
        try {
          const gltf = await tryLoadGlb(cfg.glb);
          const derived = deriveManualAlignFromPreserved(gltf.scene, preserved);
          if (derived.ok) {
            const placed = placeFromManualAlign(
              gltf.scene.clone(true),
              derived.manualAlign,
              { opaque: false, name }
            );
            const a = placed.actual;
            const t = preserved.aabb;
            const err = {
              dx: a.x - t.x,
              dy: a.y - t.y,
              dw: a.w - t.w,
              dh: a.h - t.h,
            };
            const maxAbs = Math.max(
              Math.abs(err.dx),
              Math.abs(err.dy),
              Math.abs(err.dw),
              Math.abs(err.dh)
            );
            if (maxAbs <= 0.75) {
              done = {
                manualAlign: derived.manualAlign,
                err,
                method: "direct-aspect",
                relAspect: derived.relAspect,
              };
            }
          }
        } catch {
          /* pipeline으로 */
        }

        if (!done) {
          const piped = await convertViaSamePipeline(name, preserved, {
            behindGlass: behind.has(name),
          });
          if (piped.ok) {
            done = piped;
          } else {
            results.fail[name] = piped;
            continue;
          }
        }
        results.ok[name] = done;
      } catch (e) {
        results.fail[name] = { reason: String(e && e.message ? e.message : e) };
      }
    }

    // glass — 슬롯 fit (잉크 없음)
    try {
      const gltf = await tryLoadGlb(GLASS_EYES.glb);
      const preserved = {
        aabb: ALIGN_PRESERVED_EYES.glassAabb,
        rotate: GLASS_EYES.rotate || 0,
        z: GLASS_EYES.z,
        glbCorrection: GLASS_EYES.glbCorrection || {},
      };
      const derived = deriveManualAlignFromPreserved(gltf.scene, preserved);
      if (derived.ok) {
        const placed = placeFromManualAlign(
          gltf.scene.clone(true),
          derived.manualAlign,
          { opaque: false, name: "glassEyes" }
        );
        const a = placed.actual;
        const t = ALIGN_PRESERVED_EYES.glassAabb;
        const err = {
          dx: a.x - t.x,
          dy: a.y - t.y,
          dw: a.w - t.w,
          dh: a.h - t.h,
        };
        const maxAbs = Math.max(
          Math.abs(err.dx),
          Math.abs(err.dy),
          Math.abs(err.dw),
          Math.abs(err.dh)
        );
        results.glass =
          maxAbs > 0.75
            ? {
                ok: false,
                reason: `glass AABB 불일치 max|Δ|=${maxAbs.toFixed(2)}`,
                err,
                manualAlign: derived.manualAlign,
              }
            : {
                ok: true,
                manualAlign: derived.manualAlign,
                err,
                method: "direct-aspect",
              };
      } else {
        results.glass = { ok: false, ...derived };
      }
    } catch (e) {
      results.glass = {
        ok: false,
        reason: String(e && e.message ? e.message : e),
      };
    }

    return results;
  }

  return {
    resize: () => resizeToScene(sceneEl),
    updateBackgroundPlate: updateGlassBackgroundUVs,
    getTitleOverflow: () => titleOverflowBoard || 0,
    getTitleLetterInk: () => titleLetterInk,
    getTitleInkBounds: () => {
      if (!titleLetterInk) {
        const cfg = TITLE_3D || {};
        return {
          top: null,
          bottom: cfg.glyphBottomY ?? 164,
          overflow: titleOverflowBoard || 0,
        };
      }
      let top = Infinity;
      let bottom = -Infinity;
      for (const k of Object.keys(titleLetterInk)) {
        const L = titleLetterInk[k];
        if (!L) continue;
        if (L.top < top) top = L.top;
        if (L.bottom > bottom) bottom = L.bottom;
      }
      return {
        top: Number.isFinite(top) ? top : null,
        bottom: Number.isFinite(bottom) ? bottom : null,
        overflow: titleOverflowBoard || 0,
      };
    },
    getTitleLetterMidY: (ch = "O") => {
      const L = titleLetterInk?.[ch];
      return L && Number.isFinite(L.mid) ? L.mid : null;
    },
    getTitleMesh: () => titleMesh,
    getPupilsGroup: () => pupilsGroup,
    getPupilLeft: () => pupilLeftRoot,
    getPupilRight: () => pupilRightRoot,
    /** 스크롤 맨 위 착지(snapEnd) — 동공만 통통 */
    startScrollLandHop,
    stopScrollLandHop,
    getScrollLandHopState: () =>
      scrollLandHop
        ? {
            active: true,
            t: scrollLandHop.t,
            hops: scrollLandHop.hops,
            hopDur: scrollLandHop.hopDur,
            total: scrollLandHop.total,
          }
        : { active: false },
    getGlassEyes: () => glassEyesRoot,
    getLayoutCompare: collectLayoutCompare,
    convertPreservedToManualAlign,
    setSolo,
    /** CSS 확대 보정 픽셀비 상한 (기본 3) */
    setPixelRatioCap: (cap) => {
      pixelRatioCap = Math.max(1, Number(cap) || 3);
      resizeToScene(sceneEl);
    },
    getSharpness: () => ({
      sceneScale: getSceneCssScale(),
      dpr: window.devicePixelRatio || 1,
      pixelRatio: renderer?.getPixelRatio?.() ?? 0,
      pixelRatioCap,
      titleTexScale: titleTexScaleApplied,
      drawingBuffer: renderer
        ? {
            w: renderer.domElement.width,
            h: renderer.domElement.height,
          }
        : null,
    }),
    /** 유리 env 단계: off | a | ab | abc */
    setGlassEnvStage,
    /** 유리 IOR 런타임 변경 (1.45 / 1.2 비교용) */
    setGlassIor,
    /** 유리 질감 grain 유니폼 (bump/frost/particle) */
    setGlassGrain,
    /** 유리 재질 재적용 */
    reapplyGlassMaterials,
    /**
     * 주변 오브젝트 반사 재캡처 (method screen|cube).
     * 로드·정렬·리사이즈 후 / 이후 드래그 종료 때 호출.
     */
    updateGlassSceneReflection,
    /** 반사 intensity·mode·screenDistance 등 숫자만 (재캡처 없음) */
    setGlassSceneReflection,
    /** 대리 손: 목표 맺힘 지점·법선·반사 방향 */
    computeProxyHandTarget,
    /** 목표 지점 화면 표시 */
    showProxyHandTargetMarker,
    disposeProxyHandMarker,
    /** 대리 손만 왼공 Cube 캡처 (기존 Cube/env 불변) */
    captureProxyHandReflection,
    setProxyHandReflectionMix,
    getProxyHandReflectionMeta: () => proxyHandLastMeta,
    dumpProxyHandCubeFaces,
    dumpProxyHandPmremChromeBallDataURL,
    /** 마지막 반사 캡처 메타 */
    getGlassSceneReflectionMeta: () => glassReflectLastMeta,
    /** 화면 곡면 반사 원본 RT PNG (진단) */
    dumpGlassScreenReflDataURL,
    /** 산·책 반사 원본 색 진단 (표시변환 정렬·가림·경로검증) */
    diagnoseMountainBookReflSource,
    /** 오른공 rim 샘플 UV·RT 색 프로브 (진단) */
    probeRightRimSamples,
    /** SSR 픽셀 추적(법선·시선·반사·스텝) — 진단 */
    traceSSRProbes,
    /** 좌·우 큐브 6면 PNG dataURL (진단) */
    dumpGlassCubeFaces,
    /** PMREM 크롬구 미리보기 dataURL (L|R|mid) */
    dumpPmremChromeBallDataURL,
    /** 동공 flattenZ만 변경 — XY fit·위치 유지 */
    setPupilFlattenZ,
    /** 동공 깊이·유리 교차 리포트 */
    getPupilDepthReport,
    /** 동공·유리 사선 뷰 (깊이 확인) */
    setPupilObliqueView,
    /** 동공 재질 lit / unlit(저장지점) 전환 — 캡처 비교용 */
    setPupilMaterialMode,
    /** 유리 visible만 (설정·배율 불변) */
    setGlassVisible,
    /** 동공 전용 키광 세기만 (볼륨 명암 ON이면 0 권장) */
    setPupilLightIntensity,
    /** PUPILS.material 수치로 동공 재적용 */
    reapplyPupilMaterials,
    /** 왼쪽→오른쪽 겹침 그림자 유니폼 갱신 */
    updatePupilOverlapUniforms,
    /** 동공 시선 추종: 보드 좌표 고정(캡처) / 성능 측정 / 한계 갱신 */
    setPupilLookBoard,
    measurePupilLookPerf,
    refreshPupilLookLimits,
    getPupilLookState: () =>
      pupilLook
        ? {
            pointerActive: pupilLook.pointerActive,
            board: [pupilLook.boardX, pupilLook.boardY],
            offL: pupilLook.curOffL.toArray(),
            offR: pupilLook.curOffR.toArray(),
            sep: currentPupilSepXY(pupilLook),
            restSep: pupilLook.restSep,
            antiStack: PUPILS.look?.antiStack ?? 0,
            unionClamp: useUnionPupilClamp(),
            maxAllowL: pupilLook.maxAllowL,
            maxAllowR: pupilLook.maxAllowR,
            dirAllowL: pupilLook.dirAllowL,
            dirAllowR: pupilLook.dirAllowR,
            limitReport: pupilLook.limitReport,
            squash: PUPILS.look?.squash,
            renderLoopOn,
          }
        : null,
    /** antiStack 비율 설정 (0=끔). 캡처 전/후 비교용 */
    setPupilLookAntiStack: (ratio = 0) => {
      if (!PUPILS.look) return null;
      PUPILS.look.antiStack = Math.max(0, Number(ratio) || 0);
      applyPupilLookOffsets();
      updatePupilOverlapUniforms();
      syncGlassSceneReflectUniforms();
      renderOnce();
      return {
        antiStack: PUPILS.look.antiStack,
        sep: pupilLook ? currentPupilSepXY(pupilLook) : null,
      };
    },
    /** unionClamp on/off (false=02f560f per-ball). 코드 보존용 토글 */
    setPupilLookUnionClamp: (on = false) => {
      if (!PUPILS.look) return null;
      PUPILS.look.unionClamp = !!on;
      refreshPupilLookLimits();
      return {
        unionClamp: useUnionPupilClamp(),
        mode: pupilLook?.limitReport?.mode || null,
      };
    },
    getPupilLookLimitReport: () => {
      refreshPupilLookLimits();
      return pupilLook?.limitReport || null;
    },
    /** idle float: 시각(초) 고정 후 1회 렌더(캡처) — Cube 재캡처 없음 */
    setObjectFloatTime: (tSec = 0) => {
      if (!objectFloat) initObjectFloat();
      stepObjectFloat(Number(tSec) || 0);
      const rtMs = refreshScreenReflForFloat();
      syncGlassSceneReflectUniforms();
      updatePupilOverlapUniforms();
      renderOnce();
      return {
        tSec: Number(tSec) || 0,
        screenRtMs: +rtMs.toFixed(3),
        reducedMotion: preferReducedMotion || isFloatReducedMotion(),
        enabled: FLOAT.enabled !== false,
        offsets: (objectFloat?.items || []).map((it) => ({
          name: it.name,
          dx: +(it.obj.position.x - it.restPos.x).toFixed(2),
          dy: +(it.obj.position.y - it.restPos.y).toFixed(2),
          dRotDeg: +(((it.obj.rotation.z - it.restRotZ) * 180) / Math.PI).toFixed(2),
        })),
      };
    },
    setObjectSpinProgress,
    startObjectSpin: (name) => startObjectSpin(name),
    seekChuchuAnim,
    tryStartChuchuAnim,
    setChuchuViewYaw,
    sampleChuchuBones,
    /** 다음 호버 재생에서 ms 시각마다 PNG dataURL 수집 (pointer 호버와 함께 사용). */
    armChuchuLiveCapture: (specs = []) => {
      chuchuLiveCapture = {
        pending: specs.map((s) => ({
          ms: Number(s.ms) || 0,
          tag: s.tag || `t${s.ms}`,
        })),
        shots: [],
        done: false,
      };
      return { armed: chuchuLiveCapture.pending.length };
    },
    getChuchuLiveCapture: () =>
      chuchuLiveCapture
        ? {
            done: !!chuchuLiveCapture.done,
            pending: chuchuLiveCapture.pending.length,
            shots: chuchuLiveCapture.shots.map((s) => ({
              tag: s.tag,
              ms: s.ms,
              elapsed: s.elapsed,
              state: s.state,
              actionTime: s.actionTime,
              weight: s.weight,
              orientBlend: s.orientBlend,
              box: s.box,
              dataUrlLen: s.dataUrl?.length || 0,
              dataUrl: s.dataUrl,
            })),
          }
        : null,
    debugChuchuHoverAt,
    getChuchuAnimState: () =>
      chuchuAnim
        ? {
            enabled: CHUCHU_ANIM.enabled !== false,
            state: chuchuAnim.state,
            playing: chuchuAnim.playing,
            actionTime: +(chuchuAnim.action?.time ?? 0).toFixed(3),
            weight: +(chuchuAnim.action?.getEffectiveWeight?.() ?? 0).toFixed(3),
            orientBlend: +chuchuAnim.orientBlend.toFixed(3),
            skinOk: chuchuAnim.skinOk,
            tiltReport: chuchuAnim.tiltReport,
            floorReport: chuchuAnim.floorReport,
            config: { ...CHUCHU_ANIM },
            clip: chuchuAnim.clipPlay?.name || chuchuAnim.clipRaw?.name || null,
            clipDuration: +(chuchuAnim.clipPlay?.duration ?? 0).toFixed(3),
            meshCount: chuchuAnim.meshes?.length ?? 0,
            hasHitProxy: !!chuchuAnim.hitProxy,
            hitTargetNames: (chuchuAnim.hitTargets || []).map(
              (m) => m.name || "(mesh)"
            ),
            spinTargetsIncludeChuchu: (SPIN.targets || []).includes("chuchu"),
            elapsedMs: chuchuAnim.startedAt
              ? +(performance.now() - chuchuAnim.startedAt).toFixed(0)
              : null,
          }
        : { enabled: CHUCHU_ANIM.enabled !== false, state: "missing" },
    getChuchuScreenBox: () => {
      const wrap =
        chuchuAnim?.wrap ||
        sceneFront?.getObjectByName("chuchu") ||
        sceneBehind?.getObjectByName("chuchu");
      if (!wrap || !camera || !canvas) return null;
      wrap.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(wrap);
      const corners = [
        new THREE.Vector3(box.min.x, box.min.y, box.min.z),
        new THREE.Vector3(box.min.x, box.min.y, box.max.z),
        new THREE.Vector3(box.min.x, box.max.y, box.min.z),
        new THREE.Vector3(box.min.x, box.max.y, box.max.z),
        new THREE.Vector3(box.max.x, box.min.y, box.min.z),
        new THREE.Vector3(box.max.x, box.min.y, box.max.z),
        new THREE.Vector3(box.max.x, box.max.y, box.min.z),
        new THREE.Vector3(box.max.x, box.max.y, box.max.z),
      ];
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      const v = new THREE.Vector3();
      for (const c of corners) {
        v.copy(c).project(camera);
        const sx = (v.x * 0.5 + 0.5) * rect.width;
        const sy = (-v.y * 0.5 + 0.5) * rect.height;
        minX = Math.min(minX, sx);
        maxX = Math.max(maxX, sx);
        minY = Math.min(minY, sy);
        maxY = Math.max(maxY, sy);
      }
      const pad = 24;
      const left = Math.max(0, Math.floor((minX - pad) * dpr));
      const top = Math.max(0, Math.floor((minY - pad) * dpr));
      const right = Math.min(Math.ceil(rect.width * dpr), Math.ceil((maxX + pad) * dpr));
      const bottom = Math.min(
        Math.ceil(rect.height * dpr),
        Math.ceil((maxY + pad) * dpr)
      );
      return {
        left,
        top,
        width: Math.max(1, right - left),
        height: Math.max(1, bottom - top),
      };
    },
    seekBunnySpinSnow,
    seekHandPopSpin,
    getNatoriHeartsState: () => {
      ensureNatoriHearts();
      const m = natoriStickerMotion;
      return {
        ...(natoriHearts?.getState?.() || { count: 0 }),
        stickerMotion: m
          ? {
              t: +m.t.toFixed(3),
              popT: m.popT,
              stopBlend: +m.stopBlend.toFixed(3),
              wasActive: m.wasActive,
            }
          : null,
      };
    },
    forceNatoriHeartsStep: (dt = 1 / 30) => {
      ensureNatoriHearts()?.step(dt);
      stepNatoriStickerMotion(dt);
      return natoriHearts?.getState?.();
    },
    triggerNatoriStickerPop: (boardX) => triggerNatoriStickerPop(boardX),
    getChuchuBellyState: () => ensureChuchuBelly()?.getState?.() || null,
    appearChuchuBelly: () => ensureChuchuBelly()?.appear?.() || Promise.resolve(),
    exitChuchuBelly: () => ensureChuchuBelly()?.beginExit?.(),
    preloadChuchuBelly: () => ensureChuchuBelly()?.ensureLoaded?.() || Promise.resolve(),
    debugChuchuBellyGauge: (g) => ensureChuchuBelly()?.debugSetGauge?.(g),
    debugChuchuBellyPose: (id, hold) =>
      ensureChuchuBelly()?.debugForcePose?.(id, hold),
    debugChuchuBellyOverlap: (on) =>
      ensureChuchuBelly()?.debugShowOverlap?.(!!on),
    debugChuchuBellyLid: (v) => ensureChuchuBelly()?.debugSetLid?.(v),
    debugChuchuBellyResetPeaks: () =>
      ensureChuchuBelly()?.debugResetPeaks?.(),
    debugChuchuBellySnapBoneZ: (name, deg) =>
      ensureChuchuBelly()?.debugSnapBoneZ?.(name, deg),
    getChuchuBellyBoneScreen: (name) =>
      ensureChuchuBelly()?.getBoneScreen?.(name) || null,
    hitChuchuBelly: (x, y) => !!ensureChuchuBelly()?.hitBellyAt?.(x, y),
    debugChuchuBellyHit: (x, y) =>
      ensureChuchuBelly()?.debugHitAt?.(x, y) || null,
    getBellySceneFade: () =>
      bellySceneFade
        ? {
            phase: bellySceneFade.phase,
            u: +(bellySceneFade.u ?? 0).toFixed(3),
            count: bellySceneFade.snaps?.size ?? 0,
          }
        : null,
    seekDragCapture,
    seekDragWait,
    clearDragWaitSeek,
    getDragWaitState: () => {
      if (!dragWait) return { active: false };
      const poseL = dragWait.pose?.L;
      const poseR = dragWait.pose?.R;
      const meas = (side, pose) => {
        if (!pose) return null;
        const piv = !!pose.wallHit;
        const oy = (pose.offY != null ? pose.offY : 0) + (pose.lift || 0);
        return measurePupilGlassOverflow(
          side,
          pose.sx,
          pose.sy,
          oy,
          pose.offX != null ? pose.offX : 0,
          pose.rotZ || 0,
          piv
        );
      };
      const mL = meas("L", poseL);
      const mR = meas("R", poseR);
      return {
        active: !!dragWait.active,
        stopping: !!dragWait.stopping,
        mode: dragWait.mode || null,
        modeT: dragWait.modeT ?? 0,
        phase: dragWait.lastPhase || null,
        pose: dragWait.pose || null,
        spring: {
          sx: dragWait.sprSx?.x,
          sy: dragWait.sprSy?.x,
          lift: dragWait.sprLift?.x,
        },
        tremble: dragWait.addTremble ? { ...dragWait.addTremble } : null,
        contact: dragWait.contact ? { ...dragWait.contact } : null,
        cycleT: dragWait.cycleT ?? 0,
        cycleDur: getDragWaitCycleDuration(
          dragWaitCfg(),
          dragWait.cyclePlan
        ),
        cyclePlan: dragWait.cyclePlan
          ? {
              pattern: dragWait.cyclePlan.pattern,
              heightMul: dragWait.cyclePlan.heightMul,
              bounceCount: dragWait.cyclePlan.bounceCount,
              pauseDur: dragWait.cyclePlan.pauseDur,
              lateSide: dragWait.cyclePlan.lateSide,
              lrDelay: dragWait.cyclePlan.lrDelay,
              tallSide: dragWait.cyclePlan.tallSide,
              extraBounceSide: dragWait.cyclePlan.extraBounceSide,
              speedMul: dragWait.cyclePlan.speedMul,
              baseLiftPx: dragWait.cyclePlan.baseLiftPx,
              bounce1LiftPx: dragWait.cyclePlan.bounce1LiftPx,
              bounce2LiftPx: dragWait.cyclePlan.bounce2LiftPx,
            }
          : null,
        cycleLog: Array.isArray(dragWait.cycleLog)
          ? dragWait.cycleLog.slice(-40)
          : [],
        wallHitLog: Array.isArray(dragWait.wallHitLog)
          ? dragWait.wallHitLog.slice(-20)
          : [],
        speedMulLive: dragWait.speedMulLive,
        speedMulTarget: dragWait.speedMulTarget,
        pendingHover: !!dragWait.pendingHover,
        lockedHeightMul: dragWait.lockedHeightMul,
        lockedTimeMul: dragWait.lockedTimeMul,
        loopPupilScale: dragWait.loopPupilScale ?? 1,
        topClearance: dragWait.topClearance ?? null,
        restDropY: dragWait.restDropY ?? 0,
        touchLiftMax: dragWait.touchLiftMax ?? null,
        introWave: dragWait.introWave
          ? { ...dragWait.introWave }
          : { amp: 0, k: 6, phaseL: 0, phaseR: 0 },
        measureOutMax: Math.max(mL?.outMax || 0, mR?.outMax || 0),
        measureTopOverflow: Math.max(
          mL?.topOverflow || 0,
          mR?.topOverflow || 0
        ),
        measureSignedMax: Math.max(
          mL?.signedMax ?? -1e3,
          mR?.signedMax ?? -1e3
        ),
        measureSignedTop: Math.max(
          mL?.signedTop ?? -1e3,
          mR?.signedTop ?? -1e3
        ),
        measureCenterPivot: {
          L: !!poseL?.wallHit,
          R: !!poseR?.wallHit,
        },
      };
    },
    setDragWaitDebug: (on = true) => {
      if (dragWait) dragWait.debugHud = !!on;
      if (on) ensureDragWaitDebugHud();
      else {
        const el = document.getElementById("dragWaitDebugHud");
        if (el) el.remove();
      }
    },
    /** 캡처/검증: 드래그 포인터를 직접 주입(속도 히스토리 포함) */
    injectDragPointer: (clientX, clientY) => {
      if (!objectDrag?.active) return false;
      updateObjectDragPointer(clientX, clientY);
      return true;
    },
    /**
     * 캡처용 흔들기 시뮬 — page rAF로 연속 샘플.
     * opts: { cx, cy, amp, hz, enabled }
     */
    setDragWaitShakeSim: (opts = null) => {
      if (typeof window === "undefined") return false;
      if (window.__dragWaitShakeRaf) {
        cancelAnimationFrame(window.__dragWaitShakeRaf);
        window.__dragWaitShakeRaf = 0;
      }
      if (!opts || opts.enabled === false) {
        window.__dragWaitShakeOpts = null;
        return false;
      }
      window.__dragWaitShakeOpts = {
        cx: opts.cx ?? 0,
        cy: opts.cy ?? 0,
        amp: opts.amp ?? 70,
        hz: opts.hz ?? 5.5,
        t0: performance.now(),
      };
      const tick = () => {
        const o = window.__dragWaitShakeOpts;
        if (!o || !objectDrag?.active) {
          window.__dragWaitShakeRaf = 0;
          return;
        }
        const t = (performance.now() - o.t0) / 1000;
        const ang = t * o.hz * Math.PI * 2;
        const r = o.amp * (0.85 + 0.15 * Math.sin(t * 7));
        updateObjectDragPointer(
          o.cx + Math.cos(ang) * r,
          o.cy + Math.sin(ang * 1.3) * r * 0.75
        );
        window.__dragWaitShakeRaf = requestAnimationFrame(tick);
      };
      window.__dragWaitShakeRaf = requestAnimationFrame(tick);
      return true;
    },
    getDragState,
    getInsertState,
    getHandCursorState: () => chuchuHandCursor?.getState?.() || null,
    seekInsertCapture,
    onInsertComplete,
    onDragBegin,
    startWaterFx,
    exitWaterFx,
    seekWaterFx,
    preloadWaterFish: () => {
      ensureWaterFx();
      return waterFx.preloadFish?.();
    },
    popWaterBook: (id, origin) => {
      ensureWaterFx();
      return waterFx.popBook?.(id, origin);
    },
    forcePopSurfaceBubbles: (n = 1) => {
      ensureWaterFx();
      return waterFx.forcePopSurface?.(n) || [];
    },
    setWaterFxFrozen: (on) => {
      ensureWaterFx();
      return waterFx.setFrozen?.(on);
    },
    tickWaterBooks: (dt = 1 / 24) => {
      ensureWaterFx();
      return waterFx.tickBooks?.(dt);
    },
    setBubbleDistort: (on) => {
      ensureWaterFx();
      return waterFx.setBubbleDistort?.(on);
    },
    getBubbleDistort: () => waterFx?.getBubbleDistort?.() ?? false,
    getWaterState,
    getWaterUnderwaterRoot,
    getWaterBubbleRoot: () => waterFx?.getBubbleRoot?.() || null,
    getWaterDepthLayers,
    getWaterBookBounds: () => waterFx?.getBookBoardBounds?.() || [],
    getWaterFrameReport: () => waterFx?.getFrameReport?.() || null,
    isPointerInsideGlassEyes,
    getGlassEyeBoardBalls,
    beginObjectDrag: (name, x, y) => beginObjectDrag(name, x, y, -1),
    debugDragGate: (name) => ({
      isDragTarget: isDragTarget(name),
      locked: isDragInteractionLocked(),
      busy: isObjectInsertBusy(name),
      unavailable: isInsertObjectUnavailable(name),
      hasObj: !!findSceneObject(name),
      visible: findSceneObject(name)?.visible !== false,
      objectDrag: objectDrag
        ? {
            active: !!objectDrag.active,
            returning: !!objectDrag.returning,
            name: objectDrag.name,
          }
        : null,
      insert: objectInsert
        ? {
            name: objectInsert.name,
            phase: objectInsert.phase,
            yieldEyes: !!objectInsert.yieldEyesToDrag,
          }
        : null,
      waterLock: !!waterFx?.locksInteraction?.(),
    }),
    endObjectDrag,
    awaitHandPopReady: () => {
      const st = ensureHandPop();
      return Promise.resolve(st.loading).then(() => ({
        ok: !!st.material,
        hasTexture: !!st.texture,
      }));
    },
    getHandPopState: () => {
      ensureHandPop();
      const ms = handPop?.frameMs || [];
      const sorted = ms.slice().sort((a, b) => a - b);
      return {
        enabled: HAND_POP.enabled !== false,
        active: !!handPop?.active,
        count: handPop?.particles?.length ?? 0,
        emitLeft: handPop?.emitLeft ?? 0,
        hasTexture: !!handPop?.texture,
        config: { ...HAND_POP },
        frameMsMedian:
          sorted.length > 0
            ? +sorted[Math.floor(sorted.length / 2)].toFixed(3)
            : null,
        frameMsP90:
          sorted.length > 0
            ? +sorted[Math.floor(sorted.length * 0.9)].toFixed(3)
            : null,
        frameMs: ms.slice(-60).map((n) => +n.toFixed(3)),
        samples: (handPop?.particles || []).slice(0, 8).map((p) => ({
          age: +p.age.toFixed(3),
          life: +p.life.toFixed(3),
          u: +(p._u ?? p.age / Math.max(1e-4, p.life)).toFixed(3),
          pos: p.mesh?.position.toArray?.()?.map((n) => +n.toFixed(1)),
          opacity: +(p.mesh?.material?.opacity ?? 1).toFixed(3),
        })),
      };
    },
    setHandPopPerfSampling: (on = true) => {
      ensureHandPop();
      handPop.samplingPerf = !!on;
      if (on) handPop.frameMs = [];
      return { samplingPerf: handPop.samplingPerf };
    },
    getHandScreenBox: () => getObjectScreenBox(HAND_POP.target || "hand"),
    getBunnySnowState: () =>
      bunnySnow
        ? {
            enabled: SNOW.enabled !== false,
            style: bunnySnow.style,
            motion: SNOW.motion || "dust",
            count: bunnySnow.particles.length,
            age: +bunnySnow.age.toFixed(3),
            burstLeft: +bunnySnow.burstLeft.toFixed(3),
            maxN: bunnySnow.maxN,
            instanced: !!bunnySnow.mesh,
            config: { ...SNOW },
            frameMs: bunnySnow.frameMs.slice(-60),
            samples: bunnySnow.particles.slice(0, 8).map((p) => ({
              x: +p.x.toFixed(1),
              y: +p.y.toFixed(1),
              z: +p.z.toFixed(1),
              speed: +Math.hypot(p.vx, p.vy, p.vz).toFixed(1),
              age: +p.age.toFixed(3),
              life: +p.life.toFixed(3),
              alpha: +p.alpha.toFixed(3),
              size: +p.size.toFixed(1),
            })),
          }
        : { enabled: SNOW.enabled !== false, config: { ...SNOW }, count: 0 },
    setBunnySnowPerfSampling: (on = true) => {
      ensureBunnySnow();
      bunnySnow.samplingPerf = !!on;
      if (on) bunnySnow.frameMs = [];
      return { samplingPerf: bunnySnow.samplingPerf };
    },
    getObjectSpinState: () =>
      objectSpin
        ? {
            enabled: SPIN.enabled !== false,
            targets: SPIN.targets,
            duration: SPIN.duration,
            cooldown: SPIN.cooldown,
            overshoot: SPIN.overshoot,
            squash: SPIN.squash,
            pointerOnTarget: objectSpin.pointerOnTarget,
            lastHover: objectSpin.lastHover,
            items: Object.values(objectSpin.byName).map((it) => ({
              name: it.name,
              spinning: it.spinning,
              progress: +it.progress.toFixed(3),
              cooldownLeftMs: Math.max(0, it.cooldownUntil - performance.now()),
              rotY: +it.obj.rotation.y.toFixed(4),
              restRotY: +it.restRot.y.toFixed(4),
            })),
            frameMs: objectSpin.frameMs.slice(-60),
          }
        : null,
    setSpinPerfSampling: (on = true) => {
      if (!objectSpin) initObjectSpin();
      objectSpin.samplingPerf = !!on;
      if (on) objectSpin.frameMs = [];
      return { samplingPerf: objectSpin.samplingPerf };
    },
    pickSpinTargetAt: (clientX, clientY) => pickSpinTarget(clientX, clientY),
    pickHoverAt: (clientX, clientY) => pickHoverUnified(clientX, clientY),
    rebuildHoverPick: () => {
      if (hoverPick?.entries) {
        for (const e of hoverPick.entries) {
          if (e.proxy?.parent) {
            e.proxy.geometry?.dispose?.();
            e.proxy.parent.remove(e.proxy);
          }
        }
      }
      hoverPick = null;
      return ensureHoverPick();
    },
    getObjectScreenBox: (name) => getObjectScreenBox(name),
    getInsertBadgeScreen: (opts = {}) => {
      const m = insertBadge?.getMesh?.();
      if (!m || !camera || !canvas) return null;
      const opacity = insertBadge.getOpacity?.() ?? 1;
      const hidden = opacity <= 0.001 || m.visible === false;
      const rect = canvas.getBoundingClientRect();
      const projectBox = (wb) => {
        const corners = [
          new THREE.Vector3(wb.min.x, wb.min.y, wb.min.z),
          new THREE.Vector3(wb.min.x, wb.min.y, wb.max.z),
          new THREE.Vector3(wb.min.x, wb.max.y, wb.min.z),
          new THREE.Vector3(wb.min.x, wb.max.y, wb.max.z),
          new THREE.Vector3(wb.max.x, wb.min.y, wb.min.z),
          new THREE.Vector3(wb.max.x, wb.min.y, wb.max.z),
          new THREE.Vector3(wb.max.x, wb.max.y, wb.min.z),
          new THREE.Vector3(wb.max.x, wb.max.y, wb.max.z),
        ];
        let minX = Infinity,
          minY = Infinity,
          maxX = -Infinity,
          maxY = -Infinity;
        const v = new THREE.Vector3();
        for (const c of corners) {
          v.copy(c).project(camera);
          const sx = (v.x * 0.5 + 0.5) * rect.width + rect.left;
          const sy = (-v.y * 0.5 + 0.5) * rect.height + rect.top;
          minX = Math.min(minX, sx);
          maxX = Math.max(maxX, sx);
          minY = Math.min(minY, sy);
          maxY = Math.max(maxY, sy);
        }
        return {
          x: minX,
          y: minY,
          w: maxX - minX,
          h: maxY - minY,
          cx: (minX + maxX) * 0.5,
          cy: (minY + maxY) * 0.5,
        };
      };
      // rest: float 오프셋 제외 — 장면 간 1px 비교용
      if (opts.rest) {
        const rest = insertBadge.getRestPos?.();
        if (!rest) return null;
        const saved = m.position.clone();
        const savedRotZ = m.rotation.z;
        m.position.copy(rest);
        m.rotation.z = 0;
        m.updateMatrixWorld(true);
        const wb = new THREE.Box3().setFromObject(m);
        const box = wb.isEmpty() ? null : projectBox(wb);
        m.position.copy(saved);
        m.rotation.z = savedRotZ;
        m.updateMatrixWorld(true);
        if (!box) return null;
        return { ...box, opacity, hidden, rest: true };
      }
      m.updateMatrixWorld(true);
      const wb = new THREE.Box3().setFromObject(m);
      if (wb.isEmpty()) return null;
      return { ...projectBox(wb), opacity, hidden, rest: false };
    },
    getLabelStampMode: () => labelStampMode,
    /**
     * 오브젝트 시각 AABB 격자에서 pickHoverAt — 실루엣 히트 여부.
     * expect: 'spin' | 'chuchu' | name string
     */
    probeHoverGrid: (name, opts = {}) => {
      ensureHoverPick();
      if (name === "chuchu") syncChuchuHoverPickEntry();
      const box = getObjectScreenBox(name);
      if (!box?.css) return { ok: false, reason: "no box", name };
      const rows = Math.max(2, Math.min(16, opts.rows ?? 10));
      const cols = Math.max(2, Math.min(16, opts.cols ?? 10));
      const expect =
        opts.expect ||
        (name === "chuchu" ? "chuchu" : "spin");
      const { minX, minY, maxX, maxY, rect } = box.css;
      const grid = [];
      const cells = [];
      let hitCount = 0;
      for (let r = 0; r < rows; r++) {
        const row = [];
        for (let c = 0; c < cols; c++) {
          const u = (c + 0.5) / cols;
          const v = (r + 0.5) / rows;
          const sx = minX + (maxX - minX) * u;
          const sy = minY + (maxY - minY) * v;
          const clientX = rect.left + sx;
          const clientY = rect.top + sy;
          const hit = pickHoverUnified(clientX, clientY);
          let ok = false;
          if (expect === "chuchu") ok = !!hit.chuchu;
          else if (expect === "spin") ok = hit.spin === name;
          else ok = hit.name === name;
          if (ok) hitCount++;
          row.push(ok ? "Y" : ".");
          cells.push({
            r,
            c,
            ok,
            name: hit.name,
            cssX: sx,
            cssY: sy,
          });
        }
        grid.push(row.join(""));
      }
      return {
        ok: true,
        name,
        mode: hoverPick?.mode,
        rows,
        cols,
        grid,
        cells,
        hitCount,
        cellCount: rows * cols,
        box,
      };
    },
    /**
     * 츄츄 화면 박스 격자 호버 검사 (proxy만, SkinnedMesh 레이캐스트 없음).
     * rows×cols, 각 셀 중심에서 pickHoverAt.
     */
    probeChuchuHoverGrid: (opts = {}) => {
      ensureHoverPick();
      syncChuchuHoverPickEntry();
      const box = (() => {
        // 격자 범위 = 스킨 메시(시각) AABB — hitProxy가 밀려 있어도 몸 기준으로 검사
        const wrap = chuchuAnim?.wrap || findSceneObject("chuchu");
        if (!wrap || !camera || !canvas) return null;
        wrap.updateMatrixWorld(true);
        const target = chuchuAnim?.modelRoot || wrap;
        const wb = new THREE.Box3().setFromObject(target, true);
        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        const corners = [
          new THREE.Vector3(wb.min.x, wb.min.y, wb.min.z),
          new THREE.Vector3(wb.min.x, wb.min.y, wb.max.z),
          new THREE.Vector3(wb.min.x, wb.max.y, wb.min.z),
          new THREE.Vector3(wb.min.x, wb.max.y, wb.max.z),
          new THREE.Vector3(wb.max.x, wb.min.y, wb.min.z),
          new THREE.Vector3(wb.max.x, wb.min.y, wb.max.z),
          new THREE.Vector3(wb.max.x, wb.max.y, wb.min.z),
          new THREE.Vector3(wb.max.x, wb.max.y, wb.max.z),
        ];
        const v = new THREE.Vector3();
        for (const c of corners) {
          v.copy(c).project(camera);
          const sx = (v.x * 0.5 + 0.5) * rect.width;
          const sy = (-v.y * 0.5 + 0.5) * rect.height;
          minX = Math.min(minX, sx);
          maxX = Math.max(maxX, sx);
          minY = Math.min(minY, sy);
          maxY = Math.max(maxY, sy);
        }
        return {
          left: minX * dpr,
          top: minY * dpr,
          width: (maxX - minX) * dpr,
          height: (maxY - minY) * dpr,
          css: { minX, minY, maxX, maxY, rect },
        };
      })();
      if (!box?.css) return { ok: false, reason: "no box" };
      const rows = Math.max(2, Math.min(12, opts.rows ?? 6));
      const cols = Math.max(2, Math.min(12, opts.cols ?? 5));
      const { minX, minY, maxX, maxY, rect } = box.css;
      const grid = [];
      let hitCount = 0;
      for (let r = 0; r < rows; r++) {
        const row = [];
        for (let c = 0; c < cols; c++) {
          const u = (c + 0.5) / cols;
          const v = (r + 0.5) / rows;
          const sx = minX + (maxX - minX) * u;
          const sy = minY + (maxY - minY) * v;
          const clientX = rect.left + sx;
          const clientY = rect.top + sy;
          const hit = pickHoverUnified(clientX, clientY);
          const ok = !!hit.chuchu;
          if (ok) hitCount++;
          row.push(ok ? "Y" : ".");
        }
        grid.push(row.join(""));
      }
      // 세로: row0=위(머리쪽 화면), rowLast=아래(발)
      const topHits = grid.slice(0, Math.ceil(rows * 0.4)).join("").split("Y").length - 1;
      const midHits = grid
        .slice(Math.ceil(rows * 0.4), Math.ceil(rows * 0.75))
        .join("")
        .split("Y").length - 1;
      const botHits = grid.slice(Math.ceil(rows * 0.75)).join("").split("Y").length - 1;
      return {
        ok: true,
        rows,
        cols,
        grid,
        hitCount,
        cellCount: rows * cols,
        bandHits: { top40: topHits, mid: midHits, bottom: botHits },
        proxyPos: chuchuAnim?.hitProxy?.position.toArray?.()?.map((n) => +n.toFixed(3)),
      };
    },
    sampleBone000: () => {
      if (!chuchuAnim?.modelRoot) return null;
      const b = findBoneByName(chuchuAnim.modelRoot, "Bone_000");
      if (!b) return null;
      const p = new THREE.Vector3();
      b.getWorldPosition(p);
      return {
        local: b.position.toArray().map((n) => +n.toFixed(5)),
        worldY: +p.y.toFixed(2),
        actionTime: chuchuAnim.action?.time ?? null,
        weight: chuchuAnim.action?.getEffectiveWeight?.() ?? null,
        clipDuration: chuchuAnim.clipPlay?.duration ?? null,
      };
    },
    rebuildChuchuHitProxy: () => {
      if (!chuchuAnim) return { ok: false };
      const hp = buildChuchuHitProxy(
        chuchuAnim.wrap,
        chuchuAnim.modelRoot,
        chuchuAnim.binds,
        chuchuAnim.animOrient,
        0.92
      );
      chuchuAnim.hitProxy = hp;
      chuchuAnim.hitTargets = hp ? [hp] : chuchuAnim.meshes;
      // hoverPick 강제 재빌드
      if (hoverPick) hoverPick.built = false;
      ensureHoverPick();
      syncChuchuHoverPickEntry();
      return {
        ok: !!hp,
        proxyPos: hp?.position.toArray?.()?.map((n) => +n.toFixed(3)),
      };
    },
    /** 진단: 예전 원점 버그처럼 프록시를 로컬 Y로 밀어 격자 before 재현 */
    shiftChuchuHitProxyY: (dy = 0) => {
      if (!chuchuAnim?.hitProxy) return { ok: false };
      chuchuAnim.hitProxy.position.y += Number(dy) || 0;
      syncChuchuHoverPickEntry();
      return {
        ok: true,
        proxyPos: chuchuAnim.hitProxy.position.toArray().map((n) => +n.toFixed(3)),
      };
    },
    /** 테스트용: rAF 스로틀과 무관하게 mixer·렌더 1스텝 (루프와 중복 방지) */
    debugTickChuchu: (dt = 1 / 60) => {
      if (!chuchuAnim) return { ok: false };
      chuchuAnim.manualDrive = true;
      const d = Math.max(0.001, Math.min(0.05, Number(dt) || 1 / 60));
      // stepChuchuAnim 본문과 동일 로직을 manualDrive 우회로 직접 수행
      const st = chuchuAnim;
      const fadeDur =
        st.orientFadeDir >= 0
          ? CHUCHU_ANIM.fadeIn ?? 0.3
          : CHUCHU_ANIM.fadeOut ?? 0.3;
      if (st.orientFadeDir !== 0 && fadeDur > 1e-6) {
        st.orientBlend += st.orientFadeDir * (d / fadeDur);
        if (st.orientBlend >= 1) {
          st.orientBlend = 1;
          if (st.orientFadeDir > 0) st.orientFadeDir = 0;
        }
        if (st.orientBlend <= 0) {
          st.orientBlend = 0;
          if (st.orientFadeDir < 0) st.orientFadeDir = 0;
        }
        applyChuchuOrientBlend(st, st.orientBlend);
      }
      if (st.state === "playing" || st.state === "fadeOut") {
        st.action.enabled = true;
        st.action.setEffectiveWeight(st.orientBlend);
      }
      st.mixer.update(d);
      if (st.state === "fadeOut") {
        st.fadeOutLeft -= d;
        if (st.fadeOutLeft <= 0 || st.orientBlend <= 0.02) {
          st.action.stop();
          st.action.setEffectiveWeight(0);
          restoreSkeletonBindPose(st.binds);
          st.orientBlend = 0;
          st.orientFadeDir = 0;
          applyChuchuOrientBlend(st, 0);
          st.modelRoot.updateMatrixWorld(true);
          st.state = "cooldown";
          st.playing = false;
          st.cooldownUntil =
            performance.now() + (CHUCHU_ANIM.cooldown ?? 0.6) * 1000;
        }
      } else if (st.state === "cooldown") {
        if (performance.now() >= st.cooldownUntil) st.state = "idle";
      }
      if (typeof renderOnce === "function") renderOnce();
      return {
        actionTime: st.action?.time ?? null,
        weight: st.action?.getEffectiveWeight?.() ?? null,
        state: st.state ?? null,
        bone000: (() => {
          const b = findBoneByName(st.modelRoot, "Bone_000");
          if (!b) return null;
          return b.position.toArray().map((n) => +n.toFixed(5));
        })(),
      };
    },
    endChuchuManualDrive: () => {
      if (chuchuAnim) chuchuAnim.manualDrive = false;
      return { manualDrive: !!chuchuAnim?.manualDrive };
    },
    getHoverPickState: () => {
      ensureHoverPick();
      const ms = hoverPick.pickMs || [];
      const sorted = ms.slice().sort((a, b) => a - b);
      const mid = sorted[Math.floor(sorted.length / 2)] ?? null;
      const frames = hoverPick.frameMsWhileMove || [];
      const fs = frames.slice().sort((a, b) => a - b);
      return {
        mode: hoverPick.mode,
        entryCount: hoverPick.entries?.length ?? 0,
        entries: (hoverPick.entries || []).map((e) => ({
          name: e.name,
          role: e.role,
        })),
        lastResult: hoverPick.lastResult,
        pickMsMedian: mid != null ? +mid.toFixed(3) : null,
        pickMsRecent: ms.slice(-20).map((n) => +n.toFixed(3)),
        frameMsWhileMoveMedian:
          fs.length > 0 ? +fs[Math.floor(fs.length / 2)].toFixed(2) : null,
        note: `${hoverPick.mode}; AABB cull + shape/box proxy raycast; rAF/frame throttle`,
        proxyKinds: (hoverPick.entries || []).map((e) => ({
          name: e.name,
          kind: e.proxyKind || e.proxy?.userData?.proxyKind || null,
          tris: e.proxy?.geometry
            ? Math.round(
                (e.proxy.geometry.index
                  ? e.proxy.geometry.index.count / 3
                  : e.proxy.geometry.attributes.position.count / 3) || 0
              )
            : null,
        })),
      };
    },
    measureHoverPickPerf: (opts = {}) => {
      ensureHoverPick();
      const n = Math.max(10, Math.min(80, opts.samples ?? 40));
      const pts = opts.points || null;
      const canvasEl = canvas;
      const rect = canvasEl.getBoundingClientRect();
      const samples = {};
      const defaultPts = {
        empty: { x: rect.left + 24, y: rect.top + 24 },
        natori: projectObjectClient("natori") || {
          x: rect.left + rect.width * 0.58,
          y: rect.top + rect.height * 0.36,
        },
        chuchu: projectObjectClient("chuchu") || {
          x: rect.left + rect.width * 0.72,
          y: rect.top + rect.height * 0.34,
        },
      };
      const use = pts || defaultPts;
      for (const [key, pt] of Object.entries(use)) {
        const times = [];
        let last = null;
        for (let i = 0; i < n; i++) {
          const a = performance.now();
          last = pickHoverUnified(pt.x, pt.y);
          times.push(performance.now() - a);
        }
        times.sort((a, b) => a - b);
        samples[key] = {
          median: +times[Math.floor(times.length / 2)].toFixed(3),
          p90: +times[Math.floor(times.length * 0.9)].toFixed(3),
          mean: +(times.reduce((s, v) => s + v, 0) / times.length).toFixed(3),
          last,
          pt,
        };
      }
      return { mode: hoverPick.mode, samples };
    },
    getObjectSpinConfig: () => ({ ...SPIN }),
    getSnowConfig: () => ({ ...SNOW }),
    getObjectFloatMeta: () => ({
      enabled: FLOAT.enabled !== false,
      amp: FLOAT.amp,
      speed: FLOAT.speed,
      parallax: FLOAT.parallax,
      refreshScreenRt: FLOAT.refreshScreenRt !== false,
      reducedMotion: preferReducedMotion || isFloatReducedMotion(),
      itemCount: objectFloat?.items?.length ?? 0,
      lastScreenRtMs: objectFloat?.lastScreenRtMs ?? null,
      zRange: objectFloat
        ? [objectFloat.zMin, objectFloat.zMax]
        : null,
    }),
    measureFloatPerf: async (opts = {}) => {
      const samples = Math.max(10, Math.min(180, opts.samples ?? 45));
      const wantOn = opts.floatOn !== false;
      const prev = FLOAT.enabled;
      FLOAT.enabled = wantOn;
      if (!wantOn && objectFloat) {
        for (const it of objectFloat.items) {
          it.obj.position.copy(it.restPos);
          it.obj.rotation.z = it.restRotZ;
        }
      }
      frameTimeSamples = [];
      screenRtMsSamples = [];
      await new Promise((resolve) => {
        const watch = () => {
          if (frameTimeSamples.length >= samples) resolve();
          else requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
      });
      FLOAT.enabled = prev;
      const arr = frameTimeSamples.slice(0, samples);
      const rtArr = screenRtMsSamples.slice(0, samples);
      frameTimeSamples = null;
      screenRtMsSamples = null;
      arr.sort((a, b) => a - b);
      rtArr.sort((a, b) => a - b);
      const mean = (a) =>
        a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0;
      return {
        floatOn: wantOn,
        samples: arr.length,
        meanMs: +mean(arr).toFixed(3),
        medianMs: +(arr[Math.floor(arr.length / 2)] || 0).toFixed(3),
        p95Ms: +(arr[Math.floor(arr.length * 0.95)] || 0).toFixed(3),
        screenRtMeanMs: +mean(rtArr).toFixed(3),
        screenRtMedianMs: +(rtArr[Math.floor(rtArr.length / 2)] || 0).toFixed(
          3
        ),
        dpr: window.devicePixelRatio || 1,
        drawingBuffer: {
          w: renderer?.domElement?.width,
          h: renderer?.domElement?.height,
        },
        pixelRatio: renderer?.getPixelRatio?.() ?? 0,
        ua: navigator.userAgent,
      };
    },
    renderer,
    scene,
    sceneBehind,
    sceneGlass,
    sceneFront,
    camera,
  };
}
