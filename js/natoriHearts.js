/**
 * 나토리 재생 중 💗 하트 — MeshBasic 빌보드, 조명 없음.
 * PLAYING/BUFFERING + 리스폰 완료 후에만 생성. 물 중 숨김.
 */

import * as THREE from "three";

const TEX_SIZE = 128;
const POP_DUR_DEFAULT = 0.15;
const POP_PEAK_DEFAULT = 1.15;
const BEAT_EVERY_DEFAULT = 0.5;

function lerp(a, b, t) {
  return a + (b - a) * t;
}
function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
function rand(a, b) {
  return lerp(a, b, Math.random());
}
function easeOutCubic(t) {
  const u = 1 - t;
  return 1 - u * u * u;
}

function makeEmojiTexture(char) {
  const canvas = document.createElement("canvas");
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // 시스템 컬러 이모지 우선
  ctx.font = `${Math.floor(TEX_SIZE * 0.78)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  ctx.fillText(char || "💗", TEX_SIZE * 0.5, TEX_SIZE * 0.54);
  const tex = new THREE.CanvasTexture(canvas);
  if ("colorSpace" in tex) tex.colorSpace = THREE.SRGBColorSpace;
  else if ("encoding" in tex) tex.encoding = THREE.sRGBEncoding;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * @param {object} api
 * @param {() => object|null} api.getCfg — NATORI_MUSIC
 * @param {() => THREE.Object3D|null} api.getSticker
 * @param {() => boolean} api.isMusicPlaying
 * @param {() => boolean} api.isRespawnDone — 스티커 복구 완료
 * @param {() => boolean} api.isWaterActive
 * @param {() => THREE.Camera|null} api.getCamera
 * @param {(x:number,y:number,z?:number)=>{x,y,z}} api.boardToWorld
 * @param {(x:number,y:number,z?:number)=>{x,y,z}} api.worldToBoard
 * @param {THREE.Object3D} api.parent — sceneFront
 * @param {number} [api.designH]
 */
export function createNatoriHearts(api) {
  let group = null;
  let texture = null;
  let material = null;
  let particles = [];
  let emitAcc = 0;
  let nextInterval = 0.6;
  let pendingDouble = 0;
  let hiddenByWater = false;
  const _box = new THREE.Box3();
  const _size = new THREE.Vector3();
  const _min = new THREE.Vector3();
  const _max = new THREE.Vector3();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _qSpin = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _m = new THREE.Matrix4();
  const _z = new THREE.Vector3(0, 0, 1);

  function heartsCfg() {
    return api.getCfg?.()?.hearts || {};
  }

  function ensure() {
    if (group) return true;
    const parent = api.parent || api.getParent?.();
    if (!parent || typeof document === "undefined") return false;
    const hc = heartsCfg();
    if (hc.enabled === false) return false;
    const ch = hc.heartsChar || "💗";
    texture = makeEmojiTexture(ch);
    material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    group = new THREE.Group();
    group.name = "natoriHearts";
    group.frustumCulled = false;
    group.renderOrder = 2000;
    parent.add(group);
    nextInterval = rand(
      (hc.interval || [0.45, 0.8])[0],
      (hc.interval || [0.45, 0.8])[1]
    );
    return true;
  }

  function canSpawn() {
    const hc = heartsCfg();
    if (hc.enabled === false) return false;
    if (!api.isMusicPlaying?.()) return false;
    if (!api.isRespawnDone?.()) return false;
    if (api.isWaterActive?.()) return false;
    const sticker = api.getSticker?.();
    if (!sticker?.visible) return false;
    return true;
  }

  function topEdgeSpawnBoard() {
    const sticker = api.getSticker?.();
    if (!sticker || !api.worldToBoard) return null;
    sticker.updateMatrixWorld(true);
    _box.setFromObject(sticker);
    if (_box.isEmpty()) return null;
    _box.getSize(_size);
    const t = Math.random();
    // 윗변: y=max, x 무작위, z 중앙
    _p.set(
      lerp(_box.min.x, _box.max.x, t),
      _box.max.y,
      (_box.min.z + _box.max.z) * 0.5
    );
    const b = api.worldToBoard(_p.x, _p.y, _p.z);
    if (!b) return null;
    return { x: b.x, y: b.y, z: b.z ?? 0 };
  }

  function spawnOne() {
    if (!ensure()) return;
    const hc = heartsCfg();
    const max = hc.max ?? 12;
    if (particles.length >= max) return;
    const origin = topEdgeSpawnBoard();
    if (!origin) return;
    const sizeR = hc.size || [26, 44];
    const riseR = hc.rise || [140, 240];
    const swayR = hc.sway || [10, 20];
    const lifeR = hc.life || [1.6, 2.4];
    const base = rand(sizeR[0], sizeR[1]);
    const rise = rand(riseR[0], riseR[1]);
    const sway = rand(swayR[0], swayR[1]);
    const life = rand(lifeR[0], lifeR[1]);
    const rot0 = rand(-15, 15) * (Math.PI / 180);
    const rotSpin = rand(-0.35, 0.35);
    const swayPhase = Math.random() * Math.PI * 2;
    const swayHz = rand(0.55, 0.95);

    const geo = new THREE.PlaneGeometry(1, 1);
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = "natoriHeart";
    mesh.frustumCulled = false;
    mesh.renderOrder = 2001;
    mesh.raycast = () => {};
    mesh.matrixAutoUpdate = false;
    group.add(mesh);

    particles.push({
      mesh,
      age: 0,
      life,
      base,
      originX: origin.x,
      originY: origin.y,
      originZ: (origin.z || 0) + 40,
      rise,
      sway,
      swayPhase,
      swayHz,
      rot0,
      rotSpin,
      beatT: 0,
    });
    try {
      api.onHeartSpawn?.({ boardX: origin.x, boardY: origin.y });
    } catch (_) {
      /* ignore */
    }
  }

  function popScale(age, hc) {
    const dur = hc.popDur ?? POP_DUR_DEFAULT;
    const peak = hc.popPeak ?? POP_PEAK_DEFAULT;
    if (age >= dur) return 1;
    const u = age / Math.max(1e-4, dur);
    if (u < 0.55) {
      return lerp(0, peak, easeOutCubic(u / 0.55));
    }
    return lerp(peak, 1, easeOutCubic((u - 0.55) / 0.45));
  }

  function beatScale(p, dt, hc) {
    const every = hc.beatEvery ?? BEAT_EVERY_DEFAULT;
    const peak = hc.beatPulse ?? 1.08;
    p.beatT += dt;
    // 0.5초마다 짧은 펄스(~0.12초)
    const cycle = p.beatT % every;
    const pulseDur = 0.12;
    if (cycle > pulseDur) return 1;
    const u = cycle / pulseDur;
    if (u < 0.45) return lerp(1, peak, easeOutCubic(u / 0.45));
    return lerp(peak, 1, easeOutCubic((u - 0.45) / 0.55));
  }

  function hideAllImmediate() {
    for (const p of particles) {
      p.mesh?.parent?.remove(p.mesh);
      p.mesh?.geometry?.dispose?.();
      p.mesh = null;
    }
    particles.length = 0;
    emitAcc = 0;
    pendingDouble = 0;
  }

  function step(dt) {
    const hc = heartsCfg();
    if (hc.enabled === false) {
      if (particles.length) hideAllImmediate();
      return;
    }

    const water = !!api.isWaterActive?.();
    if (water) {
      if (!hiddenByWater) {
        hideAllImmediate();
        if (group) group.visible = false;
        hiddenByWater = true;
      }
      return;
    }
    if (hiddenByWater) {
      hiddenByWater = false;
      if (group) group.visible = true;
      emitAcc = 0;
      nextInterval = rand(
        (hc.interval || [0.45, 0.8])[0],
        (hc.interval || [0.45, 0.8])[1]
      );
    }

    if (!ensure()) return;
    group.visible = true;

    // 생성 게이트 — 이미 떠 있는 하트는 계속
    if (canSpawn()) {
      emitAcc += dt;
      if (pendingDouble > 0 && emitAcc >= 0.06) {
        spawnOne();
        pendingDouble -= 1;
        emitAcc = 0;
      } else if (emitAcc >= nextInterval) {
        emitAcc = 0;
        spawnOne();
        const iv = hc.interval || [0.45, 0.8];
        nextInterval = rand(iv[0], iv[1]);
        if (Math.random() < (hc.doubleChance ?? 0.22)) {
          pendingDouble = 1;
        }
      }
    } else {
      // 재생 중이 아니면 새 하트만 중지
      emitAcc = 0;
      pendingDouble = 0;
    }

    const cam = api.getCamera?.();
    const designH = api.designH || 1024;
    const alive = [];
    for (const p of particles) {
      p.age += dt;
      const u = clamp(p.age / Math.max(0.05, p.life), 0, 1);
      if (u >= 1 || !p.mesh) {
        p.mesh?.parent?.remove(p.mesh);
        p.mesh?.geometry?.dispose?.();
        p.mesh = null;
        continue;
      }

      // 보드: 위로 떠오름(Y↓), 좌우 살랑
      const boardX =
        p.originX + Math.sin(p.age * p.swayHz * Math.PI * 2 + p.swayPhase) * p.sway;
      const boardY = p.originY - p.rise * easeOutCubic(u);
      // 화면 밖(위)으로 나가면 제거 — 수명 전이라도
      if (boardY < -40) {
        p.mesh.parent?.remove(p.mesh);
        p.mesh.geometry?.dispose?.();
        p.mesh = null;
        continue;
      }

      const w = api.boardToWorld?.(boardX, boardY, p.originZ);
      if (!w) continue;

      let fade = 1;
      let shrink = 1;
      if (u > 0.7) {
        const fu = (u - 0.7) / 0.3;
        fade = 1 - fu;
        shrink = 1 - fu * 0.55;
      }

      const sPop = popScale(p.age, hc);
      const sBeat = beatScale(p, dt, hc);
      const s = p.base * sPop * sBeat * shrink;

      if (cam) _q.copy(cam.quaternion);
      else _q.identity();
      const tilt = p.rot0 + p.rotSpin * p.age;
      _qSpin.setFromAxisAngle(_z, tilt);
      _q.multiply(_qSpin);

      p.mesh.material.opacity = fade;
      _p.set(w.x, w.y, w.z);
      _s.set(s, s, 1);
      _m.compose(_p, _q, _s);
      p.mesh.matrix.copy(_m);
      p.mesh.matrixWorldNeedsUpdate = true;
      alive.push(p);
    }
    particles = alive;
  }

  function getState() {
    return {
      count: particles.length,
      canSpawn: canSpawn(),
      water: !!api.isWaterActive?.(),
      playing: !!api.isMusicPlaying?.(),
      respawnDone: !!api.isRespawnDone?.(),
      hiddenByWater,
      hasTexture: !!texture,
    };
  }

  function destroy() {
    hideAllImmediate();
    material?.dispose?.();
    texture?.dispose?.();
    group?.parent?.remove(group);
    group = null;
    material = null;
    texture = null;
  }

  return {
    step,
    getState,
    hideAllImmediate,
    destroy,
    /** 테스트: 강제 1개 생성(게이트 무시 X — canSpawn일 때만) */
    debugSpawn: () => {
      if (canSpawn()) spawnOne();
    },
  };
}
