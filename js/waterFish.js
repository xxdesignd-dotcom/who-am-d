/**
 * 물속 금붕어 — Golden-opt.glb.
 * rise 중 fill≥appearAtFill부터 등장. 3/4 추종 + 대기 정면(머리→카메라) + 책 충돌.
 */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import {
  sampleRootBoardPoints,
  convexHull2D,
  hullBounds,
} from "./hitGeom2d.js?v=chuchuBelly7";

const DRACO_DECODER_PATH =
  "https://www.gstatic.com/draco/versioned/decoders/1.5.7/";

/** SmartRig 등뼈·꼬리 체인 (머리→꼬리, 진폭 증가) */
const SPINE_BONES = [
  "Bone_002",
  "Bone_013",
  "Bone_012",
  "Bone_028",
  "Bone_027",
  "Bone_026",
  "Bone_036",
  "Bone_035",
  "Bone_034",
  "Bone_033",
];

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeInOut(t) {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

/** 최단 각도 보간 (꼬리·등이 카메라로 도는 긴 경로 회피) */
function lerpAngle(a, b, t) {
  return a + angDiff(a, b) * t;
}

function angDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * @param {object} api waterFx api + getCfg + getBooks
 */
export function createWaterFish(api) {
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath(DRACO_DECODER_PATH);
  loader.setDRACOLoader(draco);

  let root = null;
  let wrap = null;
  let spine = [];
  let spineRest = [];
  let loadPromise = null;
  let active = false;
  let enterT = 0;
  let bodyLen = 150;
  let boardX = 720;
  let boardY = 1100;
  let velX = 0;
  let velY = 0;
  let targetX = 720;
  let targetY = 512;
  let pointerIn = false;
  let swimPhase = 0;
  let speed01 = 0;
  let poppedIds = new Set();

  /** +1 오른쪽, -1 왼쪽 — Y축 180° 플립 */
  let faceSign = 1;
  let faceSignTarget = 1;
  let flipT = 1; // 1=완료
  let flipFrom = 1;
  let flipTo = 1;

  let pitch = 0;
  /** 0=헤엄 3/4, 1=카메라 정면 */
  let frontBlend = 0;
  let stillT = 0;
  let lastCursorX = 0;
  let lastCursorY = 0;
  let bobPhase = 0;
  let tiltT = 0;
  let tiltNext = 2.5;
  let tiltAmt = 0;
  let tiltTarget = 0;
  /** 실제 적용 중인 꼬리 축 'x'|'y'|'z' */
  let tailAxisUsed = "z";
  /** 등장 페이드 0→1 */
  let appearFade = 0;
  let appearFadeT = 0;
  let matOpacities = null;

  /* 혼잣말 자막 */
  let mutterEl = null;
  let mutterMode = "off"; // off|wait|fadeIn|hold|fadeOut
  let mutterT = 0;
  let mutterGap = 1.5;
  let mutterLast = "";
  let mutterSmoothX = null;
  let mutterSmoothY = null;
  let mutterFontReady = false;
  let mutterFontPromise = null;

  /** idle | delay | fadeIn | petrify | drainWait | sinking */
  let stonePhase = "idle";
  let stoneUsed = false;
  let stoneT = 0;
  let stoneDrainRequest = false;
  let stoneAmpMul = 1;
  let mutterLocked = false;
  let memeMesh = null;
  let memeMat = null;
  let memeBoardX = 0;
  let memeBoardY = 0;
  let sinkFromY = 0;
  let memeFromY = 0;
  let sinkSurf0 = null;
  const stonePetrify = { value: 0 };

  function cfg() {
    return api.getCfg?.()?.fish || {};
  }

  function ensureLoaded() {
    if (loadPromise) return loadPromise;
    const url = cfg().model || "assets/models/Golden-opt.glb";
    loadPromise = new Promise((resolve, reject) => {
      loader.load(
        url,
        (gltf) => {
          const scene = gltf.scene || gltf.scenes?.[0];
          if (!scene) {
            reject(new Error("empty fish"));
            return;
          }
          scene.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(scene);
          const size = new THREE.Vector3();
          box.getSize(size);
          const maxDim = Math.max(size.x, size.y, size.z, 1e-3);
          wrap = new THREE.Group();
          wrap.name = "waterFish";
          const inner = scene;
          inner.position.sub(box.getCenter(new THREE.Vector3()));
          // 모델 길이 ≈ Z → 머리를 +X(오른쪽)로
          inner.rotation.order = "YXZ";
          inner.rotation.y = Math.PI / 2;
          wrap.add(inner);
          const target = cfg().scale ?? 150;
          wrap.scale.setScalar(target / maxDim);
          bodyLen = target;

          const byName = new Map();
          wrap.traverse((n) => {
            if (n.isBone || n.type === "Bone") byName.set(n.name, n);
            if (n.isMesh) {
              n.frustumCulled = false;
              n.castShadow = false;
              const mats = Array.isArray(n.material) ? n.material : [n.material];
              for (const m of mats) {
                if (!m) continue;
                if ("emissive" in m && m.emissive) {
                  m.emissive.setRGB(0.18, 0.08, 0.02);
                  if ("emissiveIntensity" in m) m.emissiveIntensity = 0.45;
                }
                if ("roughness" in m)
                  m.roughness = Math.min(0.65, m.roughness ?? 0.5);
              }
            }
          });
          spine = [];
          spineRest = [];
          for (const name of SPINE_BONES) {
            const b = byName.get(name);
            if (!b) continue;
            spine.push(b);
            spineRest.push({
              x: b.rotation.x,
              y: b.rotation.y,
              z: b.rotation.z,
            });
          }
          pickTailAxis();
          wrap.visible = false;
          matOpacities = [];
          wrap.traverse((n) => {
            if (!n.isMesh || !n.material) return;
            const mats = Array.isArray(n.material) ? n.material : [n.material];
            for (const m of mats) {
              if (!m) continue;
              matOpacities.push({
                mat: m,
                opacity: m.opacity ?? 1,
                transparent: !!m.transparent,
              });
            }
          });
          resolve(wrap);
        },
        undefined,
        reject
      );
    }).catch((e) => {
      console.warn("[waterFish] load failed", e);
      loadPromise = null;
      throw e;
    });
    return loadPromise;
  }

  /** 페이지 로드 직후 — 모델+셰이더 미리 컴파일 */
  async function preload() {
    await ensureLoaded();
    const renderer = api.getRenderer?.();
    const cam = api.getCamera?.();
    if (!renderer || !cam || !wrap) return true;
    const tmp = new THREE.Scene();
    const prevVis = wrap.visible;
    wrap.visible = true;
    tmp.add(wrap);
    try {
      renderer.compile(tmp, cam);
    } catch (_) {
      /* ignore */
    }
    tmp.remove(wrap);
    wrap.visible = prevVis;
    return true;
  }

  function setFadeOpacity(u) {
    if (!matOpacities) return;
    const a = clamp(u, 0, 1);
    for (const e of matOpacities) {
      const m = e.mat;
      if (!m) continue;
      m.transparent = a < 0.999 ? true : e.transparent;
      m.opacity = e.opacity * a;
      m.depthWrite = a > 0.55;
      m.needsUpdate = true;
    }
  }

  /**
   * 3/4 옆모습에서 꼬리 좌우 살랑이 가장 큰 뼈 로컬 축 선택.
   * 뼈 rest에서 월드 변위 샘플 → lateral(+X 측방) 성분 비교.
   */
  function pickTailAxis() {
    const forced = (cfg().tailAxis || "").toLowerCase();
    if (forced === "x" || forced === "y" || forced === "z") {
      tailAxisUsed = forced;
      return;
    }
    if (!spine.length || !wrap) {
      tailAxisUsed = "z";
      return;
    }
    const tip = spine[spine.length - 1];
    const rest = spineRest[spine.length - 1];
    if (!tip || !rest) {
      tailAxisUsed = "z";
      return;
    }
    const amp = 0.35;
    const scores = { x: 0, y: 0, z: 0 };
    const world = new THREE.Vector3();
    const base = new THREE.Vector3();
    // wrap을 3/4 자세로 두고 측정
    wrap.rotation.set(0, THREE.MathUtils.degToRad(22), 0);
    wrap.updateMatrixWorld(true);
    tip.getWorldPosition(base);
    for (const axis of ["x", "y", "z"]) {
      tip.rotation.x = rest.x;
      tip.rotation.y = rest.y;
      tip.rotation.z = rest.z;
      tip.rotation[axis] = rest[axis] + amp;
      tip.updateMatrixWorld(true);
      tip.getWorldPosition(world);
      // 카메라 옆방향(월드 X) + 화면 좌우 흔들림
      const lateral = Math.abs(world.x - base.x) + Math.abs(world.y - base.y) * 0.35;
      const depth = Math.abs(world.z - base.z);
      scores[axis] = lateral - depth * 0.5;
      tip.rotation.x = rest.x;
      tip.rotation.y = rest.y;
      tip.rotation.z = rest.z;
    }
    let best = "z";
    let bestS = -Infinity;
    for (const k of ["x", "y", "z"]) {
      if (scores[k] > bestS) {
        bestS = scores[k];
        best = k;
      }
    }
    tailAxisUsed = best;
    wrap.rotation.set(0, 0, 0);
  }

  function onPointer(e) {
    if (!active) return;
    const b = api.clientToBoard?.(e.clientX, e.clientY);
    if (!b) {
      pointerIn = false;
      return;
    }
    const designW = api.designW || 1440;
    const designH = api.designH || 1024;
    if (b.x < 0 || b.x > designW || b.y < 0 || b.y > designH) {
      pointerIn = false;
      return;
    }
    pointerIn = true;
    targetX = b.x;
    targetY = b.y;
  }

  function onPointerLeave() {
    pointerIn = false;
  }

  function bindPointer(on) {
    if (typeof window === "undefined") return;
    if (on) {
      window.addEventListener("pointermove", onPointer, { passive: true });
      window.addEventListener("pointerdown", onPointer, { passive: true });
      window.addEventListener("blur", onPointerLeave);
      document.addEventListener("mouseleave", onPointerLeave);
    } else {
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("blur", onPointerLeave);
      document.removeEventListener("mouseleave", onPointerLeave);
    }
  }

  function resetPoseState() {
    faceSign = 1;
    faceSignTarget = 1;
    flipT = 1;
    flipFrom = 1;
    flipTo = 1;
    pitch = 0;
    frontBlend = 0;
    stillT = 0;
    bobPhase = 0;
    tiltT = 0;
    tiltNext = 2 + Math.random() * 2;
    tiltAmt = 0;
    tiltTarget = 0;
    swimPhase = 0;
    speed01 = 0;
  }

  /**
   * fill≥appearAtFill 또는 hold/캡처 시 등장.
   * 화면 아래쪽 안(spawnBottomOffset)에서 페이드인 후 추적.
   */
  async function appear(underRoot, opts = {}) {
    if (cfg().enabled === false) return;
    root = underRoot;
    await ensureLoaded();
    if (!wrap || !root) return;
    if (!wrap.parent) root.add(wrap);
    if (active && wrap.visible) {
      if (opts.snapIn) snapInView();
      bindPointer(true);
      return;
    }
    const designH = api.designH || 1024;
    const designW = api.designW || 1440;
    const bottomOff = cfg().spawnBottomOffset ?? 120;
    active = true;
    enterT = 0;
    appearFadeT = 0;
    appearFade = 0;
    boardX = designW * 0.5;
    boardY = designH - bottomOff;
    velX = 0;
    velY = 0;
    targetX = boardX;
    targetY = designH * 0.55;
    lastCursorX = targetX;
    lastCursorY = targetY;
    pointerIn = false;
    poppedIds = new Set();
    clearStoneEnding();
    resetPoseState();
    hideMutterImmediate();
    wrap.visible = true;
    setFadeOpacity(0);
    if (opts.snapIn) {
      snapInView();
      appearFade = 1;
      appearFadeT = cfg().appearFadeDur ?? 0.3;
      setFadeOpacity(1);
    }
    place();
    bindPointer(true);
  }

  /** @deprecated appear 사용 — hold 호환 */
  async function onEnterHold(underRoot, opts = {}) {
    return appear(underRoot, opts);
  }

  function snapInView() {
    const designH = api.designH || 1024;
    const designW = api.designW || 1440;
    const bottomOff = cfg().spawnBottomOffset ?? 120;
    if (boardY < designH - 40 && boardY > 40) {
      place();
      return;
    }
    boardX = designW * 0.5;
    boardY = designH - bottomOff;
    targetX = boardX;
    targetY = designH * 0.55;
    lastCursorX = targetX;
    lastCursorY = targetY;
    velX = 0;
    velY = 0;
    place();
  }


  function mutterLines() {
    const L = cfg().lines;
    return Array.isArray(L) && L.length ? L : [];
  }

  function ensureMutterEl() {
    if (mutterEl && mutterEl.isConnected) return mutterEl;
    const scene =
      api.getSceneEl?.() ||
      (typeof document !== "undefined"
        ? document.getElementById("scene")
        : null);
    if (!scene) return null;
    let el = scene.querySelector(".fish-mutter");
    if (!el) {
      el = document.createElement("div");
      el.className = "fish-mutter";
      el.setAttribute("hidden", "");
      el.setAttribute("aria-live", "polite");
      scene.appendChild(el);
    }
    const f = cfg();
    const font = f.subtitleFont || "Pretendard";
    const size = f.subtitleSize ?? 13;
    el.style.fontFamily = `"${font}", sans-serif`;
    el.style.fontSize = `${size}px`;
    el.style.fontWeight = "400";
    el.style.letterSpacing = "-0.01em";
    el.style.color = "#d4d4d6";
    el.style.whiteSpace = "nowrap";
    mutterEl = el;
    return el;
  }

  function hideMutterImmediate() {
    mutterMode = "off";
    mutterT = 0;
    mutterSmoothX = null;
    mutterSmoothY = null;
    if (mutterEl) {
      mutterEl.style.opacity = "0";
      mutterEl.setAttribute("hidden", "");
      mutterEl.textContent = "";
    }
  }

  function pickMutterLine() {
    const lines = mutterLines();
    if (!lines.length) return "";
    if (lines.length === 1) {
      mutterLast = lines[0];
      return lines[0];
    }
    let pick = lines[0];
    for (let n = 0; n < 12; n++) {
      pick = lines[Math.floor(Math.random() * lines.length)];
      if (pick !== mutterLast) break;
    }
    mutterLast = pick;
    return pick;
  }

  function ensureMutterFont() {
    if (mutterFontReady) return Promise.resolve(true);
    if (mutterFontPromise) return mutterFontPromise;
    const font = cfg().subtitleFont || "Pretendard";
    const size = cfg().subtitleSize ?? 13;
    mutterFontPromise = (async () => {
      try {
        if (typeof document !== "undefined" && document.fonts?.load) {
          await document.fonts.load(`400 ${size}px "${font}"`);
          await document.fonts.ready;
          mutterFontReady = document.fonts.check(`400 ${size}px "${font}"`);
        } else {
          mutterFontReady = true;
        }
      } catch (_) {
        mutterFontReady = false;
      }
      if (!mutterFontReady) {
        console.warn("[fish-mutter] Pretendard not loaded");
      }
      return mutterFontReady;
    })();
    return mutterFontPromise;
  }

  function mutterTargetBoard() {
    const head = headBoard();
    const off = cfg().subtitleOffset || [16, -24];
    const side = Math.abs(off[0] ?? 16);
    const up = off[1] ?? -24;
    // 보는 방향 위쪽(머리에서 옆·위). faceSign -1이면 왼쪽
    return {
      x: head.x + faceSign * side,
      y: head.y + up,
    };
  }

  function placeMutterBox(boardXPos, boardYPos, opacity) {
    const el = ensureMutterEl();
    if (!el) return;
    const designW = api.designW || 1440;
    const designH = api.designH || 1024;
    const o = api.getTitleOverflow?.() || 0;
    const sceneH = designH + o;
    // 앵커: 보는 쪽이면 상자 안쪽 가장자리를 머리에 가깝게
    const w = el.offsetWidth || 80;
    const h = el.offsetHeight || 22;
    let left = boardXPos;
    let top = boardYPos + o;
    if (faceSign < 0) left = boardXPos - w;
    // 화면 안 클램프
    const pad = 4;
    left = Math.min(designW - w - pad, Math.max(pad, left));
    top = Math.min(sceneH - h - pad, Math.max(pad, top));
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
    el.style.opacity = String(opacity);
    if (opacity > 0.01) el.removeAttribute("hidden");
    else el.setAttribute("hidden", "");
  }

  function beginMutterLine() {
    const el = ensureMutterEl();
    if (!el) return false;
    const line = pickMutterLine();
    if (!line) return false;
    el.textContent = line;
    el.style.whiteSpace = "nowrap";
    mutterMode = "fadeIn";
    mutterT = 0;
    ensureMutterFont();
    return true;
  }

  function stepMutter(dt, { phase } = {}) {
    if (mutterLocked) {
      hideMutterImmediate();
      return;
    }
    if (!active || phase === "drain" || phase === "bookSink" || phase === "idle") {
      hideMutterImmediate();
      return;
    }
    const f = cfg();
    const lines = mutterLines();
    if (!lines.length) {
      hideMutterImmediate();
      return;
    }
    ensureMutterEl();
    ensureMutterFont();

    const startDelay = f.subtitleStartDelay ?? 1;
    const fadeIn = f.subtitleFadeIn ?? 0.15;
    const hold = f.subtitleHold ?? 2.4;
    const fadeOut = f.subtitleFadeOut ?? 0.25;
    const lag = Math.max(0.02, f.subtitleLag ?? 0.12);
    const chaseLim = f.subtitleChaseSpeed ?? 0.4;
    const waterFull = phase === "hold";

    const tgt = mutterTargetBoard();
    if (mutterSmoothX == null) {
      mutterSmoothX = tgt.x;
      mutterSmoothY = tgt.y;
    } else {
      const k = 1 - Math.exp(-dt / lag);
      mutterSmoothX += (tgt.x - mutterSmoothX) * k;
      mutterSmoothY += (tgt.y - mutterSmoothY) * k;
    }

    let opacity = 0;
    if (mutterMode === "off") {
      if (waterFull && appearFade >= 0.999 && enterT >= startDelay) {
        mutterMode = "wait";
        mutterT = 0;
        const gap = f.subtitleGap || [1.2, 2];
        mutterGap = gap[0] + Math.random() * Math.max(0, (gap[1] ?? gap[0]) - gap[0]);
        // 첫 대사는 대기 없이(등장 지연만 이미 충족)
        mutterGap = 0;
      }
    }

    if (mutterMode === "wait") {
      mutterT += dt;
      if (mutterT >= mutterGap) {
        if (speed01 >= chaseLim) {
          // 쫓는 중 — 대기 유지, 갭 소진만 유지
          mutterT = mutterGap;
        } else if (waterFull && appearFade >= 0.999) {
          beginMutterLine();
        }
      }
    } else if (mutterMode === "fadeIn") {
      mutterT += dt;
      const u = Math.min(1, mutterT / Math.max(0.01, fadeIn));
      opacity = u;
      if (u >= 1) {
        mutterMode = "hold";
        mutterT = 0;
        opacity = 1;
      }
    } else if (mutterMode === "hold") {
      mutterT += dt;
      opacity = 1;
      if (mutterT >= hold) {
        mutterMode = "fadeOut";
        mutterT = 0;
      }
    } else if (mutterMode === "fadeOut") {
      mutterT += dt;
      const u = Math.min(1, mutterT / Math.max(0.01, fadeOut));
      opacity = 1 - u;
      if (u >= 1) {
        const gap = f.subtitleGap || [1.2, 2];
        mutterGap = gap[0] + Math.random() * Math.max(0, (gap[1] ?? gap[0]) - gap[0]);
        mutterMode = "wait";
        mutterT = 0;
        opacity = 0;
        if (mutterEl) mutterEl.textContent = "";
      }
    }

    if (mutterMode === "fadeIn" || mutterMode === "hold" || mutterMode === "fadeOut") {
      placeMutterBox(mutterSmoothX, mutterSmoothY, opacity);
    } else if (mutterEl) {
      mutterEl.style.opacity = "0";
      mutterEl.setAttribute("hidden", "");
    }
  }


  function deactivate() {
    active = false;
    bindPointer(false);
    if (wrap) wrap.visible = false;
    if (memeMesh) memeMesh.visible = false;
    velX = 0;
    velY = 0;
    hideMutterImmediate();
  }

  function reset() {
    clearStoneEnding();
    deactivate();
    poppedIds = new Set();
    if (wrap?.parent) wrap.parent.remove(wrap);
  }

  /**
   * 배 아래 유지: roll=0.
   * 좌우: Y만 viewYaw ↔ π-viewYaw. 위아래: pitch만.
   * 헤엄: 3/4. 대기 정면: yaw→−π/2(머리→카메라 +Z).
   */
  function place() {
    if (!wrap || !api.boardToWorld) return;
    const f = cfg();
    const z = f.z ?? 1520;
    const viewYaw = THREE.MathUtils.degToRad(f.viewYaw ?? 22);
    const flipDur = Math.max(0.05, f.turnFlipDur ?? 0.25);
    const yawRight = viewYaw;
    const yawLeft = Math.PI - viewYaw;
    let yawSwim = faceSign > 0 ? yawRight : yawLeft;
    if (flipFrom !== flipTo && flipT < flipDur) {
      const a = flipFrom > 0 ? yawRight : yawLeft;
      const b = flipTo > 0 ? yawRight : yawLeft;
      yawSwim = lerpAngle(a, b, easeInOut(clamp(flipT / flipDur, 0, 1)));
    }
    // inner.y=+π/2 후 wrap.y=−π/2 → 머리 +Z(카메라). +π/2는 꼬리.
    const yawFront = -Math.PI / 2;
    const yaw = lerpAngle(yawSwim, yawFront, easeInOut(frontBlend));
    const tilt = THREE.MathUtils.degToRad(tiltAmt) * frontBlend;

    const bob =
      frontBlend > 0.2 ? Math.sin(bobPhase) * 4 * frontBlend : 0;

    const w = api.boardToWorld(boardX, boardY + bob, z);
    wrap.position.set(w.x, w.y, w.z);
    wrap.rotation.order = "YXZ";
    wrap.rotation.x = pitch;
    wrap.rotation.y = yaw + tilt;
    wrap.rotation.z = 0;
  }

  function applySwim(dt, idleFront) {
    const f = cfg();
    const amp0 = f.tailAmp ?? 0.38;
    const hz0 = f.tailHz ?? 2.4;
    let amp;
    let hz;
    if (idleFront) {
      amp = amp0 * 0.22;
      hz = hz0 * 0.35;
    } else {
      amp = amp0 * (0.4 + speed01 * 0.75);
      hz = hz0 * (0.55 + speed01 * 1.15);
    }
    amp *= stoneAmpMul;
    swimPhase += dt * hz * Math.PI * 2;
    const axis = tailAxisUsed;
    const n = Math.max(1, spine.length);
    for (let i = 0; i < spine.length; i++) {
      const b = spine[i];
      const rest = spineRest[i];
      if (!b || !rest) continue;
      const t = (i + 1) / n;
      const lag = i * 0.55;
      const a = amp * (0.2 + t * t * 1.05);
      const wave = Math.sin(swimPhase - lag) * a;
      b.rotation.x = rest.x;
      b.rotation.y = rest.y;
      b.rotation.z = rest.z;
      b.rotation[axis] = rest[axis] + wave;
    }
  }

  function headBoard() {
    const r = (cfg().headRadius ?? 0.25) * bodyLen;
    const spd = Math.hypot(velX, velY);
    let hx = faceSign;
    let hy = 0;
    if (spd > 8) {
      hx = velX / spd;
      hy = velY / spd;
    }
    return {
      x: boardX + hx * bodyLen * 0.35,
      y: boardY + hy * bodyLen * 0.35,
      r,
    };
  }

  function hitBook(head, b) {
    if (!b || b.popped) return false;
    const cx = clamp(head.x, b.minX, b.maxX);
    const cy = clamp(head.y, b.minY, b.maxY);
    const dx = head.x - cx;
    const dy = head.y - cy;
    return dx * dx + dy * dy <= head.r * head.r;
  }

  function beginFlip(toSign) {
    if (toSign === faceSignTarget && flipT >= (cfg().turnFlipDur ?? 0.25)) return;
    flipFrom = faceSign;
    flipTo = toSign;
    faceSignTarget = toSign;
    flipT = 0;
  }

  function stoneCfg() {
    return api.getCfg?.()?.stoneEnding || {};
  }

  function clearStoneEnding() {
    stonePhase = "idle";
    stoneUsed = false;
    stoneT = 0;
    stoneDrainRequest = false;
    stoneAmpMul = 1;
    mutterLocked = false;
    sinkSurf0 = null;
    stonePetrify.value = 0;
    if (memeMesh) memeMesh.visible = false;
    if (memeMat) memeMat.opacity = 0;
  }

  function placeMeme() {
    if (!memeMesh || !api.boardToWorld) return;
    const z = (cfg().z ?? 1520) - 24;
    const w = api.boardToWorld(memeBoardX, memeBoardY, z);
    if (!w) return;
    memeMesh.position.set(w.x, w.y, w.z);
    memeMesh.rotation.set(0, 0, 0);
  }

  function ensureMeme() {
    if (memeMesh) {
      const parent = wrap?.parent;
      if (parent && memeMesh.parent !== parent) parent.add(memeMesh);
      return;
    }
    const se = stoneCfg();
    const tex = new THREE.TextureLoader().load(se.image || "assets/fx/stonehead.jpg");
    tex.colorSpace = THREE.SRGBColorSpace;
    memeMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      depthWrite: true,
      toneMapped: false,
    });
    const height = (cfg().scale ?? 150) * (se.sizeMul ?? 2.5);
    const width = height * (320 / 461);
    memeMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), memeMat);
    memeMesh.name = "stonehead";
    memeMesh.visible = false;
    memeMesh.frustumCulled = false;
    const parent = wrap?.parent;
    if (parent) parent.add(memeMesh);
  }

  function bindStoneMaterials() {
    const map = api.getBooks?.()?.getStoneMap?.();
    if (!map || !wrap) return;
    wrap.traverse((n) => {
      if (!n.isMesh || !n.geometry || n.userData.stoneBound) return;
      const pos = n.geometry.attributes?.position;
      if (!pos) return;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const z = pos.getZ(i);
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      const span = Math.max(1e-3, maxZ - minZ);
      const headZ = maxZ;
      const tailZ = minZ;
      const stoneScale = 1.6 / span;
      const mats = Array.isArray(n.material) ? n.material : [n.material];
      let bound = false;
      for (const m of mats) {
        if (!m || m.userData.stoneBound) continue;
        m.userData.stoneBound = true;
        bound = true;
        m.onBeforeCompile = (shader) => {
          shader.uniforms.uStoneMap = { value: map };
          shader.uniforms.uPetrify = stonePetrify;
          shader.uniforms.uHeadZ = { value: headZ };
          shader.uniforms.uTailZ = { value: tailZ };
          shader.uniforms.uStoneScale = { value: stoneScale };
          shader.vertexShader = shader.vertexShader
            .replace(
              "#include <common>",
              `#include <common>
varying vec3 vStonePos;
varying vec3 vStoneN;
varying vec3 vStoneBind;
`
            )
            .replace(
              "#include <skinning_vertex>",
              `#include <skinning_vertex>
vStonePos = transformed;
vStoneN = objectNormal;
vStoneBind = position;
`
            );
          shader.fragmentShader = shader.fragmentShader
            .replace(
              "#include <common>",
              `#include <common>
uniform sampler2D uStoneMap;
uniform float uPetrify;
uniform float uHeadZ;
uniform float uTailZ;
uniform float uStoneScale;
varying vec3 vStonePos;
varying vec3 vStoneN;
varying vec3 vStoneBind;
float gStoneCover;
`
            )
            .replace(
              "#include <color_fragment>",
              `#include <color_fragment>
{
  vec3 sn = vStoneN;
  float sl = length(sn);
  sn = sl > 1e-4 ? sn / sl : vec3(0.0, 0.0, 1.0);
  vec3 bn = abs(sn);
  bn /= max(1e-4, bn.x + bn.y + bn.z);
  vec3 sp = vStonePos * uStoneScale;
  vec3 stoneCol = texture2D(uStoneMap, sp.yz).rgb * bn.x
    + texture2D(uStoneMap, sp.xz).rgb * bn.y
    + texture2D(uStoneMap, sp.xy).rgb * bn.z;
  float along = clamp((vStoneBind.z - uTailZ) / max(1e-4, uHeadZ - uTailZ), 0.0, 1.0);
  float front = mix(1.22, -0.22, clamp(uPetrify, 0.0, 1.0));
  gStoneCover = smoothstep(front - 0.16, front + 0.16, along);
  diffuseColor.rgb = mix(diffuseColor.rgb, stoneCol, gStoneCover);
}
`
            )
            .replace(
              "#include <emissive_fragment>",
              `#include <emissive_fragment>
totalEmissiveRadiance *= 1.0 - gStoneCover;
`
            );
        };
        m.customProgramCacheKey = () => "waterFishStone1";
        m.needsUpdate = true;
      }
      if (bound) n.userData.stoneBound = true;
    });
  }

  function beginPetrify() {
    stonePhase = "petrify";
    stoneT = 0;
    velX = 0;
    velY = 0;
    speed01 = 0;
    stoneAmpMul = 0;
    mutterLocked = true;
    hideMutterImmediate();
    bindStoneMaterials();
  }

  function advanceStone(dt, phase) {
    const se = stoneCfg();
    if (se.enabled === false) return;
    if (stonePhase === "idle") {
      if (phase !== "hold" || stoneUsed) return;
      const st = api.getBooks?.()?.getState?.();
      if (!st || !(st.count > 0) || st.popped < st.count) return;
      stoneUsed = true;
      stonePhase = "delay";
      stoneT = 0;
      ensureMeme();
      return;
    }
    stoneT += dt;
    if (stonePhase === "delay") {
      if (stoneT >= (se.delay ?? 0.3)) {
        ensureMeme();
        memeBoardX = boardX;
        memeBoardY = boardY;
        if (memeMat) memeMat.opacity = 0;
        if (memeMesh) memeMesh.visible = true;
        placeMeme();
        stonePhase = "fadeIn";
        stoneT = 0;
      }
      return;
    }
    if (stonePhase === "fadeIn") {
      const dur = Math.max(0.05, se.fadeIn ?? 0.6);
      const u = clamp(stoneT / dur, 0, 1);
      if (memeMat) memeMat.opacity = u;
      if (u >= 1) beginPetrify();
      return;
    }
    if (stonePhase === "petrify") {
      const dur = Math.max(0.05, se.petrifyDur ?? 1.0);
      const u = clamp(stoneT / dur, 0, 1);
      stonePetrify.value = u;
      stoneAmpMul = 0;
      if (u >= 1) {
        stonePetrify.value = 1;
        stonePhase = "drainWait";
        stoneT = 0;
      }
      return;
    }
    if (stonePhase === "drainWait") {
      stoneAmpMul = 0;
      stonePetrify.value = 1;
      if (stoneT >= (se.drainDelay ?? 0.4)) stoneDrainRequest = true;
    }
  }

  function stepStoneSink(dt, fill01) {
    const surf = api.getSurfaceBoardY?.(boardX);
    if (sinkSurf0 == null) sinkSurf0 = surf ?? boardY;
    const drop = (surf ?? sinkSurf0) - sinkSurf0;
    boardY = sinkFromY + drop;
    memeBoardY = memeFromY + drop;
    velX = 0;
    velY = 0;
    stoneAmpMul = 0;
    applySwim(dt, false);
    place();
    placeMeme();
    const t = clamp((fill01 - 0) / 0.28, 0, 1);
    const fade = t * t * (3 - 2 * t);
    setFadeOpacity(fade);
    if (memeMat) memeMat.opacity = fade;
    if (memeMesh) memeMesh.visible = fade > 0.02;
  }

  function onWaterDrain() {
    if (!stoneDrainRequest) {
      deactivate();
      return;
    }
    stoneDrainRequest = false;
    stonePhase = "sinking";
    stoneAmpMul = 0;
    sinkFromY = boardY;
    memeFromY = memeBoardY;
    sinkSurf0 = api.getSurfaceBoardY?.(boardX) ?? null;
    velX = 0;
    velY = 0;
    mutterLocked = true;
    hideMutterImmediate();
  }

  function step(dt, { phase, fill01 = 1 } = {}) {
    if (!active || !wrap) return;
    if (stonePhase === "sinking") {
      if (phase === "drain") stepStoneSink(dt, fill01);
      return;
    }
    if (phase === "drain" || phase === "bookSink" || phase === "idle") {
      deactivate();
      return;
    }
    advanceStone(dt, phase);
    if (stonePhase === "petrify" || stonePhase === "drainWait") {
      applySwim(dt, false);
      place();
      return;
    }
    const f = cfg();
    const designH = api.designH || 1024;
    const designW = api.designW || 1440;
    const maxSpeed = f.maxSpeed ?? 1100;
    const accel = f.accel ?? 2600;
    const arriveR = f.arriveRadius ?? 120;
    const idleR = f.idleRadius ?? 20;
    const pitchMax = THREE.MathUtils.degToRad(f.pitchMax ?? 25);
    const flipDur = Math.max(0.05, f.turnFlipDur ?? 0.25);
    const frontDelay = f.faceFrontDelay ?? 0.6;
    const frontDur = Math.max(0.05, f.faceFrontDur ?? 0.35);
    const fadeDur = Math.max(0.05, f.appearFadeDur ?? 0.3);
    const [tiltLo, tiltHi] = f.tiltEvery || [2, 4];
    const tiltDeg = f.tiltDeg ?? 12;

    enterT += dt;
    if (appearFade < 1) {
      appearFadeT += dt;
      appearFade = clamp(appearFadeT / fadeDur, 0, 1);
      setFadeOpacity(appearFade);
    }

    // 커서 목표(지연 없음). 화면 밖이면 현재 위치 유지 → 대기
    let goalX = pointerIn ? targetX : boardX;
    let goalY = pointerIn ? targetY : boardY;

    // 수면 아래만 (rise 중 위로 못 나감)
    const surf =
      api.getSurfaceBoardY?.(boardX) ??
      designH * (1 - Math.min(1, Math.max(0, fill01)) * 0.9);
    const belowSurf = surf + 28;
    goalY = Math.max(goalY, belowSurf);

    // 커서 정지 판정
    const cursorMoved =
      Math.hypot(targetX - lastCursorX, targetY - lastCursorY) > 3;
    if (pointerIn && cursorMoved) {
      stillT = 0;
      lastCursorX = targetX;
      lastCursorY = targetY;
    } else if (pointerIn) {
      stillT += dt;
    } else {
      stillT += dt;
    }

    const dx = goalX - boardX;
    const dy = goalY - boardY;
    const dist = Math.hypot(dx, dy);

    // 속도: 거리 기준 (120px 안에서만 감속, 20px 대기)
    let wantSpeed = maxSpeed;
    if (dist <= idleR) wantSpeed = 0;
    else if (dist < arriveR)
      wantSpeed = maxSpeed * ((dist - idleR) / Math.max(1, arriveR - idleR));

    // 목표 방향으로 속도 조향(회전 완료 전에도 이동)
    let desX = 0;
    let desY = 0;
    if (dist > 0.5 && wantSpeed > 0) {
      desX = (dx / dist) * wantSpeed;
      desY = (dy / dist) * wantSpeed;
    }
    // 가속·감속
    const dvx = desX - velX;
    const dvy = desY - velY;
    const dv = Math.hypot(dvx, dvy);
    if (dv > 1e-4) {
      const stepA = accel * dt;
      if (stepA >= dv) {
        velX = desX;
        velY = desY;
      } else {
        velX += (dvx / dv) * stepA;
        velY += (dvy / dv) * stepA;
      }
    } else {
      velX = desX;
      velY = desY;
    }
    // 최고속 클램프
    const spd = Math.hypot(velX, velY);
    if (spd > maxSpeed) {
      velX = (velX / spd) * maxSpeed;
      velY = (velY / spd) * maxSpeed;
    }

    boardX += velX * dt;
    boardY += velY * dt;
    boardX = clamp(boardX, 40, designW - 40);
    boardY = clamp(boardY, Math.max(60, belowSurf), designH - 40);

    const curSpd = Math.hypot(velX, velY);
    speed01 = clamp(curSpd / Math.max(1, maxSpeed), 0, 1);
    const swimming = curSpd > 22 || dist > idleR + 12;

    // 좌우 플립 (배 아래 유지, Y만) — 유의미한 횡속도일 때만
    if (Math.abs(velX) > 55 && curSpd > 30) {
      const want = velX >= 0 ? 1 : -1;
      if (want !== faceSignTarget) beginFlip(want);
    }
    if (flipT < flipDur) {
      flipT += dt;
      if (flipT >= flipDur) {
        flipT = flipDur;
        faceSign = flipTo;
        flipFrom = flipTo;
      }
    } else {
      faceSign = faceSignTarget;
      flipFrom = faceSign;
    }

    // pitch: 위아래 성분만 (보드 Y↓ = 아래)
    const wantPitch =
      curSpd > 12
        ? clamp(Math.atan2(-velY, Math.abs(velX) + 40), -pitchMax, pitchMax)
        : 0;
    pitch = lerp(pitch, wantPitch, 1 - Math.pow(0.001, dt));

    // 정면 보기: 대기 반경 안 + 커서 정지(약간 여유)
    const nearIdle = dist <= idleR + 4;
    // 페이드인 끝난 뒤부터 정면 대기 가능
    const canFace =
      !swimming &&
      nearIdle &&
      stillT >= frontDelay &&
      appearFade >= 0.999;
    if (canFace) {
      frontBlend = Math.min(1, frontBlend + dt / frontDur);
    } else if (swimming || cursorMoved || dist > idleR + 10) {
      // 0.2초 안에 3/4로 복귀 — 도는 동시에 이미 이동 중
      frontBlend = Math.max(0, frontBlend - dt / 0.2);
    } else if (!canFace && frontBlend > 0 && stillT < frontDelay) {
      // 아직 대기 시간 부족 — 유지/미세 감소 없음
    } else if (!canFace) {
      frontBlend = Math.max(0, frontBlend - dt / frontDur);
    }

    // 정면 부유·갸웃
    const idleFront = frontBlend > 0.55 && !swimming;
    if (idleFront) {
      bobPhase += dt * 1.6;
      tiltT += dt;
      if (tiltT >= tiltNext) {
        tiltT = 0;
        tiltNext = tiltLo + Math.random() * Math.max(0.1, tiltHi - tiltLo);
        tiltTarget = (Math.random() < 0.5 ? -1 : 1) * tiltDeg;
      }
      tiltAmt = lerp(tiltAmt, tiltTarget, 1 - Math.pow(0.02, dt));
      // 갸웃 후 복귀
      if (tiltT > 0.55) tiltTarget = 0;
    } else {
      tiltAmt = lerp(tiltAmt, 0, 1 - Math.pow(0.001, dt));
      tiltTarget = 0;
    }

    applySwim(dt, idleFront);
    place();

    // 책 충돌
    const books = api.getBooks?.();
    if (books?.getCollisionAabbs) {
      const head = headBoard();
      const list = books.getCollisionAabbs();
      for (const b of list) {
        if (poppedIds.has(b.id)) continue;
        if (!hitBook(head, b)) continue;
        const ok = books.popBook?.(b.id, {
          boardX: b.boardX,
          boardY: b.boardY,
        });
        if (ok) {
          poppedIds.add(b.id);
          break;
        }
      }
    }

    stepMutter(dt, { phase, fill01 });
  }

  let _fishHitAt = 0;
  let _fishHitFp = "";
  let _fishHitShape = null;
  const FISH_HIT_CACHE_MS = 100;

  function skipFishFin(name) {
    return /fin|pectoral|dorsal|anal|pelvic|wing|지느러미/i.test(name || "");
  }

  /** 거품 충돌용 — 몸통 투영 볼록 껍질(지느러미 제외) */
  function getHitShapes() {
    if (!active || !wrap || appearFade < 0.15) return [];
    const now = performance.now();
    const fp = `${boardX.toFixed(1)}_${boardY.toFixed(1)}_${faceSign}_${frontBlend.toFixed(2)}_${pitch.toFixed(3)}`;
    if (
      _fishHitShape &&
      _fishHitFp === fp &&
      now - _fishHitAt < FISH_HIT_CACHE_MS
    ) {
      return [_fishHitShape];
    }
    wrap.updateMatrixWorld(true);
    const samples = sampleRootBoardPoints(wrap, api.worldToBoard, {
      maxPts: 140,
      skipMesh: (name) => skipFishFin(name),
    });
    let hull = convexHull2D(samples);
    // 샘플 부족 시 몸통 캡슐 근사(머리·꼬리)
    if (hull.length < 3) {
      const head = headBoard();
      const along = faceSign * bodyLen;
      const tail = {
        x: boardX - along * 0.32,
        y: boardY,
      };
      const r = head.r * 0.85;
      hull = convexHull2D([
        { x: head.x, y: head.y - r },
        { x: head.x, y: head.y + r },
        { x: tail.x, y: tail.y - r * 0.65 },
        { x: tail.x, y: tail.y + r * 0.65 },
        { x: boardX, y: boardY - r },
        { x: boardX, y: boardY + r },
      ]);
    }
    if (hull.length < 3) return [];
    const b = hullBounds(hull);
    _fishHitShape = {
      id: "fish",
      boardX,
      boardY,
      hull,
      ...b,
    };
    _fishHitFp = fp;
    _fishHitAt = now;
    return [_fishHitShape];
  }

  /** @deprecated 구 근사 — getHitShapes 사용 */
  function getHitSpheres() {
    return getHitShapes().map((s) => ({
      x: s.cx,
      y: s.cy,
      r: Math.max(s.maxX - s.minX, s.maxY - s.minY) * 0.35,
    }));
  }

  function getState() {
    return {
      active,
      boardX: +boardX.toFixed(1),
      boardY: +boardY.toFixed(1),
      speed01: +speed01.toFixed(3),
      pointerIn,
      frontBlend: +frontBlend.toFixed(3),
      appearFade: +appearFade.toFixed(3),
      faceSign,
      tailAxis: tailAxisUsed,
      spineBones: spine.length,
      popped: [...poppedIds],
      model: cfg().model || null,
      scale: bodyLen,
      hitShapes: getHitShapes(),
      mutter: {
        mode: mutterMode,
        text: mutterEl?.textContent || "",
        fontReady: mutterFontReady,
      },
    };
  }

  function destroy() {
    reset();
    hideMutterImmediate();
    if (mutterEl?.parentNode) mutterEl.parentNode.removeChild(mutterEl);
    mutterEl = null;
    draco?.dispose?.();
    wrap = null;
    spine = [];
    spineRest = [];
    loadPromise = null;
    matOpacities = null;
  }

  return {
    appear,
    onEnterHold,
    deactivate,
    reset,
    step,
    getState,
    getHitSpheres,
    getHitShapes,
    destroy,
    ensureLoaded,
    preload,
    onWaterDrain,
    wantsStoneDrain: () => stoneDrainRequest,
  };
}
