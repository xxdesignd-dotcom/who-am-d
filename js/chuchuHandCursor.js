/**
 * 츄츄 배 장면에서만 쓰는 손 커서.
 * 같은 hand GLB·재질을 별도 인스턴스로 두고, 검지 끝이 포인터에 오게 놓는다.
 * 만지기·문지르기 판정은 호출측 포인터 좌표 그대로 — 여기서 바꾸지 않는다.
 * 등장·퇴장 탄성은 츄츄 appear/exit (easeOutBack / u²)와 같은 시간.
 */

import * as THREE from "three";

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
function expk(dt, sec) {
  const s = Math.max(0.001, sec);
  return 1 - Math.exp(-Math.max(0, dt) / s);
}
/** chuchuBelly.js easeOutBack과 동일 */
function easeOutBack(t) {
  const c = 1.70158;
  const u = clamp(t, 0, 1) - 1;
  return 1 + u * u * ((c + 1) * u + c);
}

function reducedMotion() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * 메시 로컬 +Y 꼭짓점(검지 끝)의 월드 좌표.
 * 끝 캡은 max Y 근처를 평균.
 */
function measureFingerTipWorld(root) {
  root.updateMatrixWorld(true);
  let maxY = -Infinity;
  const meshes = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry?.attributes?.position;
    if (!pos || pos.count < 1) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const y = o.geometry.boundingBox?.max?.y;
    if (Number.isFinite(y) && y > maxY) maxY = y;
    meshes.push(o);
  });
  if (!Number.isFinite(maxY) || !meshes.length) return null;
  const eps = 0.01;
  const acc = new THREE.Vector3();
  let n = 0;
  const v = new THREE.Vector3();
  for (const o of meshes) {
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < maxY - eps) continue;
      v.fromBufferAttribute(pos, i);
      o.localToWorld(v);
      acc.add(v);
      n++;
    }
  }
  if (!n) return null;
  acc.multiplyScalar(1 / n);
  return acc;
}

export function createChuchuHandCursor(api) {
  const cfg = () => api.getCfg?.() || {};

  let root = null;
  let pop = null;
  let tilt = null;
  let pose = null;
  let finger = null;
  let visual = null;
  let alignQuat = new THREE.Quaternion();
  let visualQuat = new THREE.Quaternion();
  let tipLocal = new THREE.Vector3();
  let baseScale = new THREE.Vector3(1, 1, 1);
  let built = false;

  let mode = "off"; // off | appear | live | exit
  let modeT = 0;
  let allowed = false;
  let pointerInside = true;
  let lastType = "mouse";
  let hasPointer = false;
  let lastX = 0;
  let lastY = 0;
  let smoothX = 0;
  let smoothY = 0;
  let snapFollow = false;
  let prevSmoothX = 0;
  let prevSmoothY = 0;
  let tiltX = 0;
  let tiltZ = 0;
  let squish = 0;
  let flickPhase = 0;
  let idleMix = 0;
  let idlePhase = 0;
  let listening = false;

  const _flick = new THREE.Quaternion();
  const _axisX = new THREE.Vector3(1, 0, 0);
  const _yAxis = new THREE.Vector3(0, 1, 0);
  const _finger = new THREE.Vector3();
  const _scaled = new THREE.Vector3();
  const _world = new THREE.Vector3();
  const _ndc = new THREE.Vector3();

  function setNativeCursor(on) {
    document.documentElement.classList.toggle("chuchu-hand-cursor", !!on);
  }

  function hideVisual() {
    if (root) root.visible = false;
  }

  function forceOff() {
    mode = "off";
    modeT = 0;
    allowed = false;
    idleMix = 0;
    squish = 0;
    tiltX = 0;
    tiltZ = 0;
    hideVisual();
    setNativeCursor(false);
  }

  function wantsCursor() {
    const c = cfg();
    if (c.enabled === false) return false;
    if (reducedMotion()) return false;
    if (lastType === "touch") return false;
    return true;
  }

  function build() {
    if (built) return true;
    const src = api.getHand?.();
    const parent = api.getSceneFront?.();
    if (!src || !parent) return false;

    const c = cfg();
    const manual = src.userData?.manualAlign || null;
    visual = src.clone(true);
    visual.name = "handCursorModel";
    visual.position.set(0, 0, 0);
    visual.rotation.order = "XYZ";
    if (manual && Number.isFinite(manual.uniformScale)) {
      const rx = ((manual.rotX || 0) * Math.PI) / 180;
      const ry = ((manual.rotY || 0) * Math.PI) / 180;
      const rz = -(((manual.rotate || 0) + (manual.rotZ || 0)) * Math.PI) / 180;
      visual.rotation.set(rx, ry, rz);
      const s = manual.uniformScale * (Number(c.scale) > 0 ? Number(c.scale) : 1);
      const flat = manual.flattenZ ?? 1;
      visual.scale.set(s, s, s * flat);
    } else {
      visual.rotation.copy(src.rotation);
      visual.scale.copy(src.scale);
      const s = Number(c.scale) > 0 ? Number(c.scale) : 1;
      visual.scale.multiplyScalar(s);
    }
    visual.traverse((o) => {
      if (o.name === "hand") o.name = "handCursorModel";
      o.raycast = () => {};
      if (!o.isMesh) return;
      o.castShadow = false;
      o.receiveShadow = false;
      o.renderOrder = 80;
      o.frustumCulled = true;
    });

    visual.updateMatrixWorld(true);
    const tipWorld = measureFingerTipWorld(visual);
    if (!tipWorld) return false;

    baseScale.copy(visual.scale);
    visualQuat.copy(visual.quaternion);
    visual.worldToLocal(tipLocal.copy(tipWorld));

    _finger.copy(_yAxis).applyQuaternion(visualQuat).normalize();
    alignQuat.setFromUnitVectors(_yAxis, _finger);
    visual.quaternion.copy(alignQuat).invert().multiply(visualQuat);
    // 부모(finger) 로컬에서 검지 끝이 원점
    _scaled.copy(tipLocal).multiply(baseScale);
    visual.position.copy(_scaled).applyQuaternion(visual.quaternion).negate();

    finger = new THREE.Group();
    finger.name = "handCursorFinger";
    finger.quaternion.copy(alignQuat);
    finger.add(visual);

    // 검지 끝이 원점. rotDeg는 이 축으로만 돌아 끝은 포인터에 남는다.
    pose = new THREE.Group();
    pose.name = "handCursorPose";
    pose.rotation.order = "XYZ";
    pose.add(finger);

    tilt = new THREE.Group();
    tilt.name = "handCursorTilt";
    tilt.add(pose);

    pop = new THREE.Group();
    pop.name = "handCursorPop";
    pop.add(tilt);

    root = new THREE.Group();
    root.name = "handCursor";
    root.add(pop);
    root.visible = false;
    root.renderOrder = 80;
    parent.add(root);
    built = true;
    return true;
  }

  function clientToWorld(clientX, clientY, z, out) {
    const cam = api.getCamera?.();
    const canvas = api.getCanvas?.();
    if (!cam || !canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!(rect.width > 1 && rect.height > 1)) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    _ndc.set(ndcX, ndcY, 0);
    _ndc.unproject(cam);
    out.set(_ndc.x, _ndc.y, z);
    return out;
  }

  function onPointerSample(e) {
    const type = e.pointerType || "";
    if (type) lastType = type;
    if (type === "touch") {
      if (mode !== "off") forceOff();
      return;
    }
    if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
    lastX = e.clientX;
    lastY = e.clientY;
    hasPointer = true;
  }

  function onLeave() {
    pointerInside = false;
  }
  function onEnter(e) {
    if (e.pointerType === "touch") {
      lastType = "touch";
      if (mode !== "off") forceOff();
      return;
    }
    pointerInside = true;
    onPointerSample(e);
    snapFollow = true;
  }

  function bindListeners() {
    if (listening || typeof window === "undefined") return;
    listening = true;
    window.addEventListener("pointermove", onPointerSample, { passive: true });
    window.addEventListener("pointerdown", onPointerSample, { passive: true });
    window.addEventListener("pointerup", onPointerSample, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    document.documentElement.addEventListener("pointerenter", onEnter);
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    mq?.addEventListener?.("change", () => {
      if (mq.matches) forceOff();
    });
  }

  function beginAppear() {
    bindListeners();
    if (!wantsCursor()) {
      forceOff();
      return;
    }
    if (!build()) {
      forceOff();
      return;
    }
    allowed = true;
    mode = "appear";
    modeT = 0;
    squish = 0;
    idleMix = 0;
    if (hasPointer) {
      smoothX = lastX;
      smoothY = lastY;
      prevSmoothX = lastX;
      prevSmoothY = lastY;
      snapFollow = true;
    }
    setNativeCursor(true);
  }

  function beginExit() {
    if (mode === "off" || !allowed) {
      forceOff();
      return;
    }
    mode = "exit";
    modeT = 0;
  }

  function placeTip(dt) {
    if (!root || !built) return;
    const c = cfg();
    const z = Number.isFinite(c.z) ? c.z : 4900;
    const sceneOn = allowed && mode !== "off" && wantsCursor();
    const show = sceneOn && pointerInside && hasPointer;
    root.visible = show;
    setNativeCursor(sceneOn);
    if (!show) return;

    const lag = Math.max(0.001, Number(c.followLag) || 0.02);
    if (snapFollow) {
      smoothX = lastX;
      smoothY = lastY;
      snapFollow = false;
    } else {
      const k = expk(dt, lag);
      smoothX += (lastX - smoothX) * k;
      smoothY += (lastY - smoothY) * k;
    }

    const off = c.tipOffset || [0, 0];
    const cam = api.getCamera?.();
    const canvas = api.getCanvas?.();
    const rect = canvas?.getBoundingClientRect?.();
    let ox = 0;
    let oy = 0;
    let boardPerCss = 1;
    if (cam && rect && rect.width > 1 && rect.height > 1) {
      boardPerCss = (cam.right - cam.left) / rect.width;
      const cssPerBoard = 1 / Math.max(1e-6, boardPerCss);
      ox = (Number(off[0]) || 0) * cssPerBoard;
      oy = (Number(off[1]) || 0) * cssPerBoard;
    }
    if (!clientToWorld(smoothX + ox, smoothY + oy, z, _world)) return;

    const appearDur = Math.max(0.05, api.getAppearDur?.() ?? 0.4);
    const exitDur = Math.max(0.05, api.getExitDur?.() ?? 0.35);
    const risePx = Number(c.risePx) || 0;
    let rise = 0;
    let popS = 1;
    if (mode === "appear") {
      const u = clamp(modeT / appearDur, 0, 1);
      const e = easeOutBack(u);
      rise = (e - 1) * risePx;
      popS = u < 0.7 ? lerp(0.92, 1.04, u / 0.7) : lerp(1.04, 1, (u - 0.7) / 0.3);
    } else if (mode === "exit") {
      const u = clamp(modeT / exitDur, 0, 1);
      const e = u * u;
      rise = -risePx * e;
      popS = lerp(1, 0.9, e);
    }
    pop.scale.setScalar(popS);

    const vx = dt > 1e-4 ? (smoothX - prevSmoothX) / dt : 0;
    const vy = dt > 1e-4 ? (smoothY - prevSmoothY) / dt : 0;
    prevSmoothX = smoothX;
    prevSmoothY = smoothY;
    const vxb = vx * boardPerCss;
    const vyb = vy * boardPerCss;
    const speedBoard = Math.hypot(vxb, vyb);
    const followTilt = Number(c.followTilt);
    const tiltMax =
      (Number.isFinite(followTilt) ? followTilt : Number(c.tiltMax) || 0) * DEG;
    const tiltVel = Math.max(1, Number(c.tiltVel) || 1400);
    const rd = c.rotDeg || {};
    pose.rotation.set(
      ((Number(rd.x) || 0) * Math.PI) / 180,
      ((Number(rd.y) || 0) * Math.PI) / 180,
      ((Number(rd.z) || 0) * Math.PI) / 180
    );
    const targetTiltZ = clamp(-vxb / tiltVel, -1, 1) * tiltMax;
    const targetTiltX = clamp(vyb / tiltVel, -1, 1) * tiltMax;
    const tk = expk(dt, Number(c.tiltLag) || 0.07);
    tiltZ += (targetTiltZ - tiltZ) * tk;
    tiltX += (targetTiltX - tiltX) * tk;
    tilt.rotation.set(tiltX, 0, tiltZ);

    const press = clamp(api.getPressAmt?.() || 0, 0, 1);
    const pressing = press > 0.08 && mode === "live";
    const targetSquish = pressing ? press * clamp(Number(c.pressSquish) || 0, 0, 0.35) : 0;
    squish += (targetSquish - squish) * expk(dt, 0.05);
    if (pressing) flickPhase += dt * 2.4 * TAU;
    else flickPhase = 0;
    const flickDeg = pressing ? (Number(c.pressFlick) || 0) * press : 0;
    const flick = Math.sin(flickPhase) * flickDeg * DEG;
    _flick.setFromAxisAngle(_axisX, flick);
    finger.quaternion.copy(alignQuat).multiply(_flick);
    // 피벗이 검지 끝이라 scale 은 끝을 움직이지 않는다
    finger.scale.set(1, 1 - squish, 1);

    const idleTarget = mode === "live" && !pressing && speedBoard < 36 ? 1 : 0;
    idleMix += (idleTarget - idleMix) * expk(dt, 0.22);
    const period = Math.max(0.4, Number(c.idlePeriod) || 2.8);
    idlePhase += dt;
    const bob = Math.sin((idlePhase / period) * TAU) * (Number(c.idleAmp) || 0) * idleMix;

    root.position.set(_world.x, _world.y + rise + bob, z);
  }

  function step(dt) {
    if (mode === "off" || !allowed) return;
    const stepDt = Math.min(0.05, Math.max(0, dt || 0));
    modeT += stepDt;
    const appearDur = Math.max(0.05, api.getAppearDur?.() ?? 0.4);
    const exitDur = Math.max(0.05, api.getExitDur?.() ?? 0.35);
    if (mode === "appear" && modeT >= appearDur) {
      mode = "live";
      modeT = 0;
    } else if (mode === "exit" && modeT >= exitDur) {
      forceOff();
      return;
    }
    if (!wantsCursor()) {
      forceOff();
      return;
    }
    placeTip(stepDt);
  }

  function tipClient() {
    const cam = api.getCamera?.();
    const canvas = api.getCanvas?.();
    if (!cam || !canvas || !root) return null;
    root.updateMatrixWorld(true);
    // 검지 끝 = finger 원점 (스퀴시·기울기의 피벗)
    const tip = new THREE.Vector3();
    finger.getWorldPosition(tip);
    tip.project(cam);
    const rect = canvas.getBoundingClientRect();
    return {
      x: (tip.x * 0.5 + 0.5) * rect.width + rect.left,
      y: (-tip.y * 0.5 + 0.5) * rect.height + rect.top,
    };
  }

  function getState() {
    const tip = mode !== "off" ? tipClient() : null;
    return {
      enabled: cfg().enabled !== false,
      mode,
      allowed,
      pointerInside,
      pointerType: lastType,
      reducedMotion: reducedMotion(),
      visible: !!root?.visible,
      pointer: hasPointer ? { x: lastX, y: lastY } : null,
      tip,
      tipError:
        tip && hasPointer
          ? { x: +(tip.x - lastX).toFixed(2), y: +(tip.y - lastY).toFixed(2) }
          : null,
    };
  }

  bindListeners();

  return {
    beginAppear,
    beginExit,
    forceOff,
    step,
    getState,
  };
}
