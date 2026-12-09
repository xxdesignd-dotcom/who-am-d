/**
 * 물속 서가(A안) — stone-book.glb 복제, 수면 바로 아래 띠.
 * 겹침 덩어리 + z 깊이. waterFx phase/fill/render 연결. 금붕어용 getDepthLayers.
 */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { createWaterBubbles } from "./waterBubbles.js?v=chuchuBelly7";
import {
  sampleRootBoardPoints,
  convexHull2D,
  hullBounds,
} from "./hitGeom2d.js?v=chuchuBelly7";

const DRACO_DECODER_PATH =
  "https://www.gstatic.com/draco/versioned/decoders/1.5.7/";

const LAYER_ORDER = ["back", "mid", "front"];

function easeOutCubic(t) {
  const u = Math.min(1, Math.max(0, t));
  return 1 - (1 - u) ** 3;
}

function easeInCubic(t) {
  const u = Math.min(1, Math.max(0, t));
  return u * u * u;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

/**
 * @param {object} api waterFx createWaterFx api + getCfg
 */
export function createWaterBooks(api) {
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath(DRACO_DECODER_PATH);
  loader.setDRACOLoader(draco);
  /** @type {Map<string, THREE.Object3D>} */
  const protoByUrl = new Map();
  /** @type {null | Promise<void>} */
  let loadPromise = null;

  let layerGroups = null;
  let bookItems = [];
  /** clusterId → bob phase (공유로 관통 방지) */
  const clusterBob = new Map();
  let booksPhase = "idle"; // idle|waiting|rising|floating|sinking
  let booksPhaseT = 0;
  let holdElapsed = 0;
  const bubbles = createWaterBubbles({
    getCfg: () => api.getCfg?.() || {},
    boardToWorld: (...a) => api.boardToWorld?.(...a),
    worldToBoard: (...a) => api.worldToBoard?.(...a),
    getSurfaceBoardY: (...a) => api.getSurfaceBoardY?.(...a),
    getTimeSec: () => api.getTimeSec?.() || 0,
    getFill01: () => api.getFill01?.() ?? 1,
    getFish: () => api.getFish?.(),
    getFishHitSpheres: () =>
      api.getFishHitSpheres?.() || api.getFish?.()?.hitSpheres || [],
    getFishHitShapes: () =>
      api.getFishHitShapes?.() || api.getFish?.()?.hitShapes || [],
    getBookHitShapes: () => getBookHitShapes(),
    getEyeHitBalls: () => [],
    getHitDebug: () =>
      typeof location !== "undefined" &&
      /(?:\?|&)hitdebug=1(?:&|$)/.test(location.search || ""),
    getSceneEl: () => api.getSceneEl?.(),
    getTitleOverflow: () => api.getTitleOverflow?.() || 0,
    getCamera: () => api.getCamera?.(),
    getCanvas: () => api.getCanvas?.(),
    setBubbleEdgeColor: (c) => api.setBubbleEdgeColor?.(c),
    designH: api.designH,
    designW: api.designW,
  });

  function attachBubbles() {
    const br = api.getBubbleRoot?.();
    if (br) bubbles.attach(br);
  }
  const _coverN = new THREE.Vector3();
  const _coverE = new THREE.Euler();
  const _coverM = new THREE.Matrix4();

  function cfg() {
    return api.getCfg?.() || {};
  }

  function layerCfg(name) {
    return (cfg().bookLayers || {})[name] || {};
  }

  function ensureLayerGroups(root) {
    if (layerGroups || !root) return layerGroups;
    layerGroups = {
      back: new THREE.Group(),
      mid: new THREE.Group(),
      front: new THREE.Group(),
    };
    layerGroups.back.name = "waterBooks_back";
    layerGroups.mid.name = "waterBooks_mid";
    layerGroups.front.name = "waterBooks_front";
    layerGroups.back.userData.depthLayer = "back";
    layerGroups.mid.userData.depthLayer = "mid";
    layerGroups.front.userData.depthLayer = "front";
    root.add(layerGroups.back);
    root.add(layerGroups.mid);
    root.add(layerGroups.front);
    return layerGroups;
  }

  function loadProto(url) {
    if (protoByUrl.has(url)) return Promise.resolve(protoByUrl.get(url));
    return new Promise((resolve, reject) => {
      loader.load(
        url,
        (gltf) => {
          const root = gltf.scene || gltf.scenes?.[0];
          if (!root) {
            reject(new Error("empty glb " + url));
            return;
          }
          root.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(root);
          const size = new THREE.Vector3();
          box.getSize(size);
          const maxDim = Math.max(size.x, size.y, size.z, 1e-3);
          const norm = new THREE.Group();
          const inner = root.clone(true);
          inner.position.sub(box.getCenter(new THREE.Vector3()));
          // ~보드 128px 기준 — bookScaleMul 1.6×대(1.22) ≈ 화면 높이 1/5
          inner.scale.setScalar(128 / maxDim);
          norm.add(inner);
          protoByUrl.set(url, norm);
          resolve(norm);
        },
        undefined,
        reject
      );
    });
  }

  /** 돌 질감·면 구분 — 어둡게 죽이지 않음 */
  function litClone(root) {
    root.traverse((n) => {
      if (!n.isMesh || !n.material) return;
      const mats = Array.isArray(n.material) ? n.material : [n.material];
      const next = mats.map((m) => {
        const c = m.clone();
        if (c.color) {
          // 물속에서도 돌 면이 읽히게
          c.color.multiplyScalar(1.45);
          c.color.r = Math.min(1, c.color.r * 1.08);
          c.color.g = Math.min(1, c.color.g * 1.1);
          c.color.b = Math.min(1, c.color.b * 1.14);
        }
        if ("roughness" in c) c.roughness = Math.min(0.88, (c.roughness ?? 0.8) * 0.9);
        if ("metalness" in c) c.metalness = Math.min(0.12, c.metalness ?? 0.05);
        if ("emissive" in c && c.emissive) {
          c.emissive.setRGB(0.08, 0.09, 0.11);
          if ("emissiveIntensity" in c) c.emissiveIntensity = 0.55;
        }
        c.transparent = false;
        c.depthWrite = true;
        return c;
      });
      n.material = Array.isArray(n.material) ? next : next[0];
    });
    return root;
  }

  function shareGeometry(clone, proto) {
    const srcMeshes = [];
    proto.traverse((n) => {
      if (n.isMesh) srcMeshes.push(n);
    });
    let i = 0;
    clone.traverse((n) => {
      if (!n.isMesh) return;
      const src = srcMeshes[i++];
      if (src?.geometry) n.geometry = src.geometry;
    });
  }

  async function ensureLoaded() {
    const books = cfg().books || [];
    if (!books.length) return;
    if (loadPromise) return loadPromise;
    const urls = [...new Set(books.map((b) => b.model).filter(Boolean))];
    loadPromise = Promise.all(urls.map((u) => loadProto(u)))
      .then(() => {})
      .catch((e) => {
        console.warn("[waterBooks] load failed", e);
        loadPromise = null;
        throw e;
      });
    try {
      await loadPromise;
    } catch (_) {
      /* logged */
    }
  }

  function clearBooks({ clearBubbles = true } = {}) {
    for (const it of bookItems) {
      it.root?.parent?.remove(it.root);
      it.root?.traverse((n) => {
        if (n.isMesh) {
          const mats = Array.isArray(n.material) ? n.material : [n.material];
          for (const m of mats) m?.dispose?.();
        }
      });
    }
    bookItems = [];
    clusterBob.clear();
    if (clearBubbles) bubbles.reset();
    booksPhase = "idle";
    booksPhaseT = 0;
    holdElapsed = 0;
  }

  function resolveLayer(b) {
    if (b.layer) return b.layer;
    const z = b.z ?? 1250;
    if (z >= 1380) return "front";
    if (z <= 1180) return "back";
    return "mid";
  }

  function spawnBooks(root) {
    clearBooks();
    const groups = ensureLayerGroups(root);
    if (!groups) return;
    const books = (cfg().books || []).slice(0, cfg().bookCount ?? 99);
    const stagger = Math.max(0, cfg().bookRiseStagger ?? 0.06);
    const bobBase = cfg().bookBobAmp ?? 3.5;
    const margin = cfg().bookMarginPx ?? 72;
    const designW = api.designW || 1440;
    const designH = api.designH || 1024;

    // 아래쪽(boardY 큰 순)부터 등장
    const ordered = [...books].sort(
      (a, b) => (b.boardY ?? 0) - (a.boardY ?? 0)
    );

    ordered.forEach((b, idx) => {
      const layer = resolveLayer(b);
      const url = b.model || "assets/models/stone-book.glb";
      const proto = protoByUrl.get(url);
      if (!proto) return;
      const clone = proto.clone(true);
      shareGeometry(clone, proto);
      litClone(clone);
      const wrap = new THREE.Group();
      wrap.name = `waterBook_${b.id || idx}`;
      wrap.userData.depthLayer = layer;
      wrap.userData.bookId = b.id || `b${idx}`;
      wrap.userData.cluster = b.cluster || `solo_${idx}`;
      wrap.add(clone);
      wrap.visible = false;
      groups[layer].add(wrap);

      const cluster = b.cluster || `solo_${idx}`;
      if (!clusterBob.has(cluster)) {
        clusterBob.set(cluster, (idx * 1.91 + 0.7) % (Math.PI * 2));
      }
      const phase = clusterBob.get(cluster);
      const bobAmp = clamp(bobBase * (0.62 + (idx % 5) * 0.14), 2, 5);
      const boardX = clamp(b.boardX ?? 720, margin, designW - margin);
      // 바닥 여백 bookFloorClearPx + 대형 회전 AABB 여유
      const floorClear = cfg().bookFloorClearPx ?? 60;
      const floorPad = floorClear + 200;
      const boardY = clamp(b.boardY ?? 512, margin, designH - floorPad);
      const z = b.z ?? layerCfg(layer).z ?? 1250;
      let rotX = b.rotX ?? -40;
      let rotY = b.rotY ?? 35;
      let rotZ = b.rotZ ?? 10;
      ({ rotX, rotY, rotZ } = ensureCoverFacing(rotX, rotY, rotZ));
      const startRotX = rotX + ((idx * 17) % 25) - 12;
      const startRotY = rotY + ((idx * 13) % 29) - 14;
      const startRotZ = rotZ + ((idx * 11) % 21) - 10;

      bookItems.push({
        cfg: b,
        cluster,
        layer,
        root: wrap,
        boardX,
        boardY,
        baseBoardX: boardX,
        baseBoardY: boardY,
        z,
        targetScale: (b.scale ?? 1) * (cfg().bookScaleMul ?? 1),
        rotX,
        rotY,
        rotZ,
        startRotX,
        startRotY,
        startRotZ,
        riseDelay: idx * stagger,
        riseDur: 0.52 + (idx % 4) * 0.05,
        sinkOrder: idx,
        phase,
        bobAmp,
        u: 0,
        state: "hidden",
        popT: 0,
        popped: false,
        nudgeX: 0,
        nudgeY: 0,
        nudgeT: 0,
      });
    });
  }

  function coverDot(rx, ry, rz, localAxis) {
    _coverE.set(
      THREE.MathUtils.degToRad(rx),
      THREE.MathUtils.degToRad(ry),
      THREE.MathUtils.degToRad(rz),
      "XYZ"
    );
    _coverM.makeRotationFromEuler(_coverE);
    _coverN.copy(localAxis).transformDirection(_coverM).normalize();
    return _coverN.z;
  }

  /**
   * 표지 법선이 카메라(+Z)를 향하게(내적 ≥ bookCoverDotMin).
   * 각도는 제각각 유지(정면 납작 금지).
   */
  function ensureCoverFacing(rotX, rotY, rotZ) {
    const minDot = cfg().bookCoverDotMin ?? 0.3;
    const axes = [
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, -1, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, -1),
    ];
    let rx = rotX;
    let ry = rotY;
    let rz = rotZ;
    let bestAxis = axes[0];
    let best = -2;
    for (const ax of axes) {
      const d = coverDot(rx, ry, rz, ax);
      if (d > best) {
        best = d;
        bestAxis = ax;
      }
    }
    for (let iter = 0; iter < 40; iter++) {
      const d = coverDot(rx, ry, rz, bestAxis);
      if (d >= minDot) {
        if (Math.abs(rx) < 14) rx = rx <= 0 ? -18 : 18;
        if (Math.abs(ry) < 14) ry = ry <= 0 ? -22 : 22;
        return { rotX: rx, rotY: ry, rotZ: rz };
      }
      if (d < 0) {
        ry += 180;
        continue;
      }
      rx += -9;
      ry += _coverN.x > 0.05 ? -8 : _coverN.x < -0.05 ? 8 : 6;
    }
    return { rotX: -32, rotY: 34, rotZ: ((rz % 40) + 40) % 40 - 20 };
  }

  function targetBoardY(it) {
    return it.boardY;
  }

  /** 책 AABB → 보드 좌표 (바닥 여백·동공 가림 검증용) */
  function getBoardBounds() {
    if (!api.worldToBoard || !bookItems.length) return [];
    const out = [];
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (const it of bookItems) {
      if (!it.root?.visible) continue;
      it.root.updateMatrixWorld(true);
      box.setFromObject(it.root);
      if (box.isEmpty()) continue;
      const corners = [
        [box.min.x, box.min.y, box.min.z],
        [box.min.x, box.min.y, box.max.z],
        [box.min.x, box.max.y, box.min.z],
        [box.min.x, box.max.y, box.max.z],
        [box.max.x, box.min.y, box.min.z],
        [box.max.x, box.min.y, box.max.z],
        [box.max.x, box.max.y, box.min.z],
        [box.max.x, box.max.y, box.max.z],
      ];
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const c of corners) {
        v.set(c[0], c[1], c[2]);
        const b = api.worldToBoard(v.x, v.y);
        minX = Math.min(minX, b.x);
        maxX = Math.max(maxX, b.x);
        minY = Math.min(minY, b.y);
        maxY = Math.max(maxY, b.y);
      }
      out.push({
        id: it.cfg?.id || it.root.name,
        boardX: it.boardX,
        boardY: it.boardY,
        minX: +minX.toFixed(1),
        maxX: +maxX.toFixed(1),
        minY: +minY.toFixed(1),
        maxY: +maxY.toFixed(1),
        bottomClear: +((api.designH || 1024) - maxY).toFixed(1),
      });
    }
    return out;
  }

  function clusterBobY(it, t) {
    // 같은 cluster는 동일 bob → 겹친 책 관통 방지
    const ph = clusterBob.get(it.cluster) ?? it.phase;
    return Math.sin(t * 1.05 + ph) * it.bobAmp;
  }

  function placeItem(it, boardY, scaleMul = 1, rotBlend = 1) {
    if (it.popped && it.state === "gone") {
      it.root.visible = false;
      return;
    }
    const t = api.getTimeSec?.() || 0;
    const floating = it.u >= 0.99 && booksPhase === "floating" && !it.popping;
    const bob = floating ? clusterBobY(it, t) : 0;
    const wobble =
      floating
        ? Math.sin(t * 0.62 + it.phase * 1.4) *
          (1.4 + (it.sinkOrder % 3) * 0.35)
        : 0;
    const rx = lerp(it.startRotX, it.rotX, rotBlend);
    const ry = lerp(it.startRotY, it.rotY, rotBlend) + wobble;
    const rz = lerp(it.startRotZ, it.rotZ, rotBlend);
    const nx = it.nudgeX || 0;
    const ny = it.nudgeY || 0;
    const pos = api.boardToWorld(
      it.boardX + nx,
      boardY + bob + ny,
      it.z
    );
    it.root.position.set(pos.x, pos.y, pos.z);
    it.root.rotation.order = "XYZ";
    it.root.rotation.x = THREE.MathUtils.degToRad(rx);
    it.root.rotation.y = THREE.MathUtils.degToRad(ry);
    it.root.rotation.z = THREE.MathUtils.degToRad(rz);
    it.root.scale.setScalar(it.targetScale * scaleMul);
    // 팝 중 투명
    if (it.popping) {
      const pc = cfg().bookPop || {};
      const dur = Math.max(0.08, pc.dur ?? 0.35);
      const u = clamp(it.popT / dur, 0, 1);
      const op = u < 0.35 ? 1 : 1 - (u - 0.35) / 0.65;
      it.root.traverse((n) => {
        if (!n.isMesh || !n.material) return;
        const mats = Array.isArray(n.material) ? n.material : [n.material];
        for (const m of mats) {
          m.transparent = true;
          m.opacity = Math.max(0, op);
          m.depthWrite = op > 0.5;
        }
      });
    }
  }

  function nudgeNeighbors(id, origin) {
    const pc = cfg().bookPop || {};
    const [n0, n1] = pc.nudgePx || [2, 4];
    for (const it of bookItems) {
      if (it.cfg?.id === id || it.popped || it.popping) continue;
      if (it.state !== "floating") continue;
      const dx = it.boardX - origin.boardX;
      const dy = it.boardY - origin.boardY;
      const d = Math.hypot(dx, dy) || 1;
      if (d > 280) continue;
      const mag = lerp(n0, n1, Math.random()) * (1 - d / 280);
      it.nudgeX = (dx / d) * mag;
      it.nudgeY = (dy / d) * mag;
      it.nudgeT = 0.28;
    }
  }

  /** @returns {boolean} */
  function popBook(id, origin) {
    const pc = cfg().bookPop || {};
    const it = bookItems.find((b) => b.cfg?.id === id);
    if (!it || it.popped || it.popping) return false;
    if (it.state !== "floating" && it.u < 0.95) return false;
    it.popping = true;
    it.popT = 0;
    it.popDur = Math.max(0.08, pc.dur ?? 0.35);
    it.popScalePeak = pc.popScale ?? 1.06;
    attachBubbles();
    // 터지기 직전 자세로 잔상 채움
    placeItem(it, targetBoardY(it), 1, 1);
    bubbles.spawnGhostFromBook(it);
    nudgeNeighbors(id, origin || { boardX: it.boardX, boardY: it.boardY });
    return true;
  }

  const HIT_CACHE_MS = 100;

  /** 보드 투영 정점 → 2D 볼록 껍질. 움직일 때만/0.1초 캐시 */
  function getBookHitShapes() {
    const out = [];
    const now = performance.now();
    for (const it of bookItems) {
      if (it.popped || it.popping) continue;
      if (!it.root?.visible) continue;
      if (it.state !== "floating" && it.u < 0.95) continue;
      try {
        it.root.updateMatrixWorld(true);
        const fp = `${it.boardX.toFixed(1)}_${it.boardY.toFixed(1)}_${(
          it.root.rotation?.x || 0
        ).toFixed(3)}_${(it.root.rotation?.y || 0).toFixed(3)}_${(
          it.root.rotation?.z || 0
        ).toFixed(3)}`;
        if (
          it._hitHull &&
          it._hitFp === fp &&
          now - (it._hitAt || 0) < HIT_CACHE_MS
        ) {
          out.push(it._hitHull);
          continue;
        }

        const samples = sampleRootBoardPoints(it.root, api.worldToBoard, {
          maxPts: 160,
        });
        const hull = convexHull2D(samples);
        if (hull.length < 3) continue;
        const b = hullBounds(hull);
        const shape = {
          id: it.cfg?.id,
          boardX: it.boardX,
          boardY: it.boardY,
          hull,
          ...b,
          popped: false,
        };
        it._hitHull = shape;
        it._hitFp = fp;
        it._hitAt = now;
        out.push(shape);
      } catch (_) {
        /* skip */
      }
    }
    return out;
  }

  function getCollisionAabbs() {
    return getBookHitShapes().map((s) => ({
      id: s.id,
      boardX: s.boardX,
      boardY: s.boardY,
      minX: s.minX,
      maxX: s.maxX,
      minY: s.minY,
      maxY: s.maxY,
      popped: false,
    }));
  }

  async function onWaterStart(root) {
    holdElapsed = 0;
    booksPhase = "waiting";
    booksPhaseT = 0;
    bubbles.reset();
    await ensureLoaded();
    spawnBooks(root);
    attachBubbles();
  }

  function onEnterHold() {
    holdElapsed = 0;
    booksPhase = "waiting";
    booksPhaseT = 0;
  }

  /** @returns {boolean} true면 바로 drain */
  function beginSink() {
    if (!bookItems.length || booksPhase === "idle" || booksPhase === "sinking") {
      return true;
    }
    if (
      booksPhase === "waiting" ||
      bookItems.every((i) => i.state === "hidden" || i.u < 0.02)
    ) {
      clearBooks();
      booksPhase = "idle";
      return true;
    }
    booksPhase = "sinking";
    booksPhaseT = 0;
    const sinkDur = Math.max(0.12, cfg().bookSinkDur ?? 0.3);
    const n = Math.max(1, bookItems.length);
    for (const it of bookItems) {
      // 앞(먼저 등장) → 뒤 순으로 살짝 먼저 가라앉음
      const orderT = it.sinkOrder / n;
      it.sinkDelay = orderT * sinkDur * 0.35;
      it.sinkDur = Math.max(0.1, sinkDur * 0.7);
      it.sinkFromU = it.u;
      it.state = it.u > 0.01 ? "sinking" : "gone";
    }
    return false;
  }

  function isSinkDone() {
    if (booksPhase !== "sinking") return true;
    return bookItems.every((it) => it.state === "gone" || it.u <= 0.001);
  }

  function step(dt, { phase, fill01 = 1 } = {}) {
    const hasBubbles = bubbles.count > 0;
    if (booksPhase === "idle" && !hasBubbles) return;

    // 물이 거의 다 찬 시점(rise 꼬리)부터 이미 '찬 상태'로 봄 — easeOut 꼬리 동안 멈춰 보이던 텀 제거
    const fullEnough = phase === "hold" || (phase === "rise" && fill01 >= (cfg().bookStartFill ?? 0.85));
    if (fullEnough) holdElapsed += dt;

    const riseDelay = Math.max(0, cfg().bookRiseDelay ?? 0.2);

    if (booksPhase === "waiting") {
      if (fullEnough && holdElapsed >= riseDelay) {
        booksPhase = "rising";
        booksPhaseT = 0;
        for (const it of bookItems) {
          it.state = "waitingRise";
          it.u = 0;
        }
      }
    }

    if (booksPhase === "rising" || booksPhase === "floating") {
      booksPhaseT += dt;
      let allUp = true;
      for (const it of bookItems) {
        if (it.state === "gone") continue;
        const local = booksPhaseT - it.riseDelay;
        const ty = targetBoardY(it);
        if (local < 0) {
          it.state = "waitingRise";
          it.root.visible = false;
          allUp = false;
          continue;
        }
        it.root.visible = true;
        const u = Math.min(1, local / Math.max(0.05, it.riseDur));
        it.u = easeOutCubic(u);
        it.state = u >= 1 ? "floating" : "rising";
        const startY = ty + 280;
        const y = startY + (ty - startY) * it.u;
        placeItem(it, y, 0.88 + 0.12 * it.u, it.u);
        if (u < 1) allUp = false;
      }
      if (allUp) booksPhase = "floating";
    }

    if (booksPhase === "floating") {
      for (const it of bookItems) {
        if (it.popped && it.state === "gone") continue;
        if (it.popping) {
          it.popT += dt;
          const dur = it.popDur || 0.35;
          const u = clamp(it.popT / dur, 0, 1);
          const peak = it.popScalePeak || 1.06;
          const sc =
            u < 0.35
              ? lerp(1, peak, u / 0.35)
              : lerp(peak, 0.55, (u - 0.35) / 0.65);
          placeItem(it, targetBoardY(it), sc, 1);
          if (u >= 1) {
            it.popping = false;
            it.popped = true;
            it.state = "gone";
            it.root.visible = false;
            if (cfg().bookPop?.bookRespawn) {
              /* reserved */
            }
          }
          continue;
        }
        if (it.state !== "floating") continue;
        if (it.nudgeT > 0) {
          it.nudgeT -= dt;
          const k = clamp(it.nudgeT / 0.28, 0, 1);
          it.nudgeX *= k;
          it.nudgeY *= k;
          if (it.nudgeT <= 0) {
            it.nudgeX = 0;
            it.nudgeY = 0;
          }
        }
        placeItem(it, targetBoardY(it), 1, 1);
      }
    }
    if (booksPhase === "sinking") {
      booksPhaseT += dt;
      for (const it of bookItems) {
        if (it.state === "gone") {
          it.root.visible = false;
          continue;
        }
        const local = booksPhaseT - (it.sinkDelay || 0);
        const ty = targetBoardY(it);
        if (local < 0) {
          placeItem(it, ty, 1, 1);
          continue;
        }
        const u = Math.min(1, local / Math.max(0.05, it.sinkDur || 0.2));
        it.u = (it.sinkFromU ?? 1) * (1 - easeInCubic(u));
        if (u >= 1 || it.u <= 0.001) {
          it.u = 0;
          it.state = "gone";
          it.root.visible = false;
          continue;
        }
        it.root.visible = true;
        const y = ty + (1 - it.u) * 300;
        placeItem(it, y, 0.75 + 0.25 * it.u, it.u);
      }
    }

    // 배수: 책은 치우되 거품층은 수면 따라 내려가며 터짐
    if (phase === "drain" && booksPhase !== "sinking" && booksPhase !== "idle") {
      clearBooks({ clearBubbles: false });
      booksPhase = "idle";
    }

    bubbles.step(dt, { phase, fill01 });
  }

  /** 단일 패스 렌더(책 자체 블러 없음 — 돌 질감 유지) */
  function renderToUnder(renderer, camera, rtUnder, sceneUnder) {
    if (!layerGroups || !camera || !rtUnder) return false;
    const hasVisible = bookItems.some((i) => i.root?.visible);
    if (!hasVisible) return false;

    const prevTarget = renderer.getRenderTarget();
    const prevClear = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    const prevAuto = renderer.autoClear;

    renderer.setRenderTarget(rtUnder);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;
    renderer.clear(true, true, true);
    // 뒤→앞 그룹 순서 유지, depth로 겹침
    renderer.render(sceneUnder, camera);

    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.autoClear = prevAuto;
    return true;
  }

  function getDepthLayers() {
    return {
      back: {
        name: "back",
        z: layerCfg("back").z ?? 1050,
        group: layerGroups?.back || null,
        blur: 0,
      },
      mid: {
        name: "mid",
        z: layerCfg("mid").z ?? 1250,
        group: layerGroups?.mid || null,
        blur: 0,
      },
      front: {
        name: "front",
        z: layerCfg("front").z ?? 1450,
        group: layerGroups?.front || null,
        blur: 0,
      },
    };
  }

  function getState() {
    return {
      booksPhase,
      booksPhaseT: +booksPhaseT.toFixed(3),
      holdElapsed: +holdElapsed.toFixed(3),
      count: bookItems.length,
      floating: bookItems.filter(
        (i) => i.state === "floating" && !i.popped && !i.popping
      ).length,
      popped: bookItems.filter((i) => i.popped).length,
      sinkDone: isSinkDone(),
      bounds: getBoardBounds(),
      bubbles: bubbles.getState(),
    };
  }

  function destroy() {
    clearBooks();
    bubbles.destroy();
    draco?.dispose?.();
    layerGroups = null;
  }

  function reset() {
    clearBooks({ clearBubbles: true });
    booksPhase = "idle";
    holdElapsed = 0;
  }

  function forceFloating() {
    if (!bookItems.length) return;
    booksPhase = "floating";
    booksPhaseT = 10;
    holdElapsed = 10;
    for (const it of bookItems) {
      it.u = 1;
      it.state = "floating";
      it.popped = false;
      it.popping = false;
      it.root.visible = true;
      placeItem(it, targetBoardY(it), 1, 1);
    }
  }

  function getStoneMap() {
    const proto = protoByUrl.get("assets/models/stone-book.glb");
    if (!proto) return null;
    let map = null;
    proto.traverse((n) => {
      if (map || !n.isMesh || !n.material) return;
      const m = Array.isArray(n.material) ? n.material[0] : n.material;
      if (m?.map) map = m.map;
    });
    return map;
  }

  return {
    onWaterStart,
    onEnterHold,
    beginSink,
    isSinkDone,
    step,
    forceFloating,
    popBook,
    getCollisionAabbs,
    getBookHitShapes,
    renderToUnder,
    getDepthLayers,
    getBoardBounds,
    getState,
    getStoneMap,
    reset,
    destroy,
    ensureLoaded,
    hasBubbles: () => bubbles.count > 0,
    getBubbleEdgeColor: () => bubbles.getEdgeColor?.(),
    setBubblesFinalTexture: (tex) => bubbles.setFinalTexture?.(tex),
    forcePopSurface: (n) => bubbles.forcePopSurface?.(n),
  };
}
