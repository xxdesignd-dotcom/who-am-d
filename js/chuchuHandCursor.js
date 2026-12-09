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

const _f = new THREE.Vector3();
const _d = new THREE.Vector3();
const _s = new THREE.Vector3();
const _ft = new THREE.Vector3();
const _dt = new THREE.Vector3();
const _st = new THREE.Vector3();
const _src = new THREE.Matrix4();
const _tgt = new THREE.Matrix4();
const _qMesh = new THREE.Quaternion();
const _qVis = new THREE.Quaternion();

/**
 * 메시에서 검지 방향과 손바닥 법선을 구한다.
 * 검지 = 끝 캡 중심 − 그 아래 축.
 * 손바닥 = 메시 +Z. -Z 를 아래로 두면 말린 손가락이 손 위로 올라온다.
 * 반환 tip 은 그 법선 쪽 손가락 배 끝.
 */
function measureHandAxes(root) {
  let mesh = null;
  root.traverse((o) => {
    if (mesh || !o.isMesh) return;
    const pos = o.geometry?.attributes?.position;
    const nrm = o.geometry?.attributes?.normal;
    if (pos && nrm && pos.count > 10) mesh = o;
  });
  if (!mesh) return null;
  const pos = mesh.geometry.attributes.position;
  const n = pos.count;
  let maxY = -Infinity;
  let minY = Infinity;
  for (let i = 0; i < n; i++) {
    const y = pos.getY(i);
    if (y > maxY) maxY = y;
    if (y < minY) minY = y;
  }
  const span = maxY - minY;
  if (!(span > 1e-4)) return null;
  const tipCut = maxY - span * 0.012;
  const sLo = maxY - span * 0.2;
  const sHi = maxY - span * 0.07;
  const tip = new THREE.Vector3();
  const shaft = new THREE.Vector3();
  let tn = 0;
  let sn = 0;
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y >= tipCut) {
      tip.x += x;
      tip.y += y;
      tip.z += z;
      tn++;
    } else if (y >= sLo && y <= sHi) {
      shaft.x += x;
      shaft.y += y;
      shaft.z += z;
      sn++;
    }
  }
  if (!tn || !sn) return null;
  tip.multiplyScalar(1 / tn);
  shaft.multiplyScalar(1 / sn);
  const finger = tip.clone().sub(shaft);
  if (finger.lengthSq() < 1e-8) return null;
  finger.normalize();

  // 말린 손가락이 있는 안쪽은 메시 +Z. 부호를 뒤집으면 검지 축으로 180° 돈다.
  const palm = new THREE.Vector3(0, 0, 1);
  palm.addScaledVector(finger, -palm.dot(finger)).normalize();
  if (palm.lengthSq() < 1e-8) return null;

  const band = maxY - span * 0.08;
  let maxAlong = -Infinity;
  for (let i = 0; i < n; i++) {
    const y = pos.getY(i);
    if (y < band) continue;
    const along =
      palm.x * (pos.getX(i) - tip.x) +
      palm.y * (y - tip.y) +
      palm.z * (pos.getZ(i) - tip.z);
    if (along > maxAlong) maxAlong = along;
  }
  const surf = maxAlong - span * 0.012;
  const pad = new THREE.Vector3();
  let pn = 0;
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y < band) continue;
    const along = palm.x * (x - tip.x) + palm.y * (y - tip.y) + palm.z * (z - tip.z);
    if (along < surf) continue;
    pad.x += x;
    pad.y += y;
    pad.z += z;
    pn++;
  }
  if (pn) pad.multiplyScalar(1 / pn);
  else pad.copy(tip);

  mesh.updateWorldMatrix(true, false);
  root.updateWorldMatrix(true, false);
  mesh.getWorldQuaternion(_qMesh);
  root.getWorldQuaternion(_qVis).invert();
  _qMesh.premultiply(_qVis);
  finger.applyQuaternion(_qMesh);
  palm.applyQuaternion(_qMesh);
  mesh.localToWorld(pad);
  root.worldToLocal(pad);
  return { tip: pad, finger, palm };
}

/** palmFacing "down": 손바닥을 검지 아래(4시)로, 화면 안쪽은 이 각도만큼만. */
const PALM_DOWN_INTO_DEG = 20;

/** 검지는 fingerClockDeg(0=3시, 반시계 +, 60=1시). */
function aimFromCfg(c, fingerOut, palmOut) {
  const clock = Number.isFinite(Number(c.fingerClockDeg)) ? Number(c.fingerClockDeg) : 60;
  const a = clock * DEG;
  fingerOut.set(Math.cos(a), Math.sin(a), 0);
  if (fingerOut.lengthSq() < 1e-8) fingerOut.set(1, 0, 0);
  fingerOut.normalize();
  const facing = String(c.palmFacing || "down").toLowerCase();
  if (facing === "camera") {
    palmOut.set(0, 0, 1);
    return;
  }
  if (facing === "screen") {
    palmOut.set(0, 0, -1);
    return;
  }
  // down: 검지에 수직인 화면 아래. 60도면 -30도(4시). +z 는 카메라.
  const screen = (clock - 90) * DEG;
  const into = PALM_DOWN_INTO_DEG * DEG;
  const cInto = Math.cos(into);
  palmOut.set(Math.cos(screen) * cInto, Math.sin(screen) * cInto, -Math.sin(into));
}

/** R * finger = fingerTo, R * dorsal = dorsalTo. 두 축으로 만든 회전. */
function quatAlign(finger, dorsal, fingerTo, dorsalTo, outQ) {
  _f.copy(finger).normalize();
  _d.copy(dorsal);
  _d.addScaledVector(_f, -_d.dot(_f));
  if (_d.lengthSq() < 1e-8 || _f.lengthSq() < 1e-8) return false;
  _d.normalize();
  _s.crossVectors(_d, _f).normalize();
  _src.makeBasis(_f, _s, _d);

  _ft.copy(fingerTo).normalize();
  _dt.copy(dorsalTo);
  _dt.addScaledVector(_ft, -_dt.dot(_ft));
  if (_dt.lengthSq() < 1e-8 || _ft.lengthSq() < 1e-8) return false;
  _dt.normalize();
  _st.crossVectors(_dt, _ft).normalize();
  _tgt.makeBasis(_ft, _st, _dt);
  _src.transpose();
  _tgt.multiply(_src);
  outQ.setFromRotationMatrix(_tgt);
  return true;
}

export function createChuchuHandCursor(api) {
  const cfg = () => api.getCfg?.() || {};

  let root = null;
  let pop = null;
  let tilt = null;
  let pose = null;
  let mirror = null;
  let finger = null;
  let visual = null;
  let alignQuat = new THREE.Quaternion();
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
  let shadow = null;
  let dropRoot = null;
  let dropMat = null;
  let dropNodes = [];

  const _flick = new THREE.Quaternion();
  const _roll = new THREE.Quaternion();
  const _pitch = new THREE.Quaternion();
  const _axisX = new THREE.Vector3(1, 0, 0);
  const _yAxis = new THREE.Vector3(0, 1, 0);
  const _zAxis = new THREE.Vector3(0, 0, 1);
  const _fingerTarget = new THREE.Vector3(-1, 0, 0);
  const _palmTarget = new THREE.Vector3(0, -1, 0);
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
    if (shadow) shadow.visible = false;
    if (dropRoot) dropRoot.visible = false;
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
    visual.rotation.set(0, 0, 0);
    visual.scale.set(1, 1, 1);
    visual.updateMatrixWorld(true);
    const axes = measureHandAxes(visual);
    if (!axes || !quatAlign(axes.finger, axes.palm, _yAxis, _zAxis, alignQuat)) {
      return false;
    }
    tipLocal.copy(axes.tip);
    let s = Number(c.scale) > 0 ? Number(c.scale) : 1;
    let flat = 1;
    if (manual && Number.isFinite(manual.uniformScale)) {
      s *= manual.uniformScale;
      flat = manual.flattenZ ?? 1;
    } else {
      s *= src.scale.x || 1;
    }
    visual.quaternion.set(0, 0, 0, 1);
    visual.scale.set(s, s, s * flat);
    // 검지 끝이 finger 원점. 이후 회전은 이 점을 축으로만 돈다.
    visual.position.set(-tipLocal.x * s, -tipLocal.y * s, -tipLocal.z * s * flat);
    baseScale.copy(visual.scale);
    visual.traverse((o) => {
      if (o.name === "hand") o.name = "handCursorModel";
      o.raycast = () => {};
      if (!o.isMesh) return;
      o.castShadow = false;
      o.receiveShadow = false;
      o.renderOrder = 80;
      o.frustumCulled = true;
    });

    finger = new THREE.Group();
    finger.name = "handCursorFinger";
    finger.quaternion.copy(alignQuat);
    finger.add(visual);

    // 검지 끝이 원점. pose quaternion 은 이 축으로만 돈다.
    pose = new THREE.Group();
    pose.name = "handCursorPose";
    pose.rotation.order = "XYZ";
    pose.add(finger);

    // 검지 끝(원점)을 축으로 화면 좌우만 뒤집는다. 음수 스케일은 렌더러가 winding 을 보정한다.
    mirror = new THREE.Group();
    mirror.name = "handCursorMirror";
    mirror.scale.x = c.mirrorX === true ? -1 : 1;
    mirror.add(pose);

    tilt = new THREE.Group();
    tilt.name = "handCursorTilt";
    tilt.add(mirror);

    pop = new THREE.Group();
    pop.name = "handCursorPop";
    pop.add(tilt);

    root = new THREE.Group();
    root.name = "handCursor";
    root.add(pop);
    root.visible = false;
    root.renderOrder = 80;
    parent.add(root);
    shadow = makeContactShadow(parent);
    makeDropShadows(parent);
    built = true;
    return true;
  }

  function makeContactShadow(parent) {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const g = canvas.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 31);
    grd.addColorStop(0, "rgba(0,0,0,1)");
    grd.addColorStop(0.5, "rgba(0,0,0,0.45)");
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.25,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.5, 28), mat);
    mesh.name = "handCursorShadow";
    mesh.renderOrder = 70;
    mesh.frustumCulled = false;
    mesh.visible = false;
    parent.add(mesh);
    return mesh;
  }

  function makeDropShadows(parent) {
    dropMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.055,
      depthWrite: false,
    });
    dropRoot = new THREE.Group();
    dropRoot.name = "handCursorDrop";
    dropRoot.visible = false;
    dropRoot.renderOrder = 79;
    dropNodes = [];
    for (let i = 0; i < 4; i++) {
      const anchor = new THREE.Group();
      const dPop = new THREE.Group();
      const dTilt = new THREE.Group();
      const dMirror = new THREE.Group();
      const dPose = new THREE.Group();
      const dFinger = new THREE.Group();
      const dVisual = visual.clone(true);
      dVisual.traverse((o) => {
        if (!o.isMesh) return;
        o.material = dropMat;
        o.castShadow = false;
        o.receiveShadow = false;
        o.raycast = () => {};
        o.renderOrder = 79;
        o.frustumCulled = true;
      });
      dFinger.add(dVisual);
      dPose.add(dFinger);
      dMirror.add(dPose);
      dTilt.add(dMirror);
      dPop.add(dTilt);
      anchor.add(dPop);
      dropRoot.add(anchor);
      dropNodes.push({
        anchor,
        pop: dPop,
        tilt: dTilt,
        mirror: dMirror,
        pose: dPose,
        finger: dFinger,
      });
    }
    parent.add(dropRoot);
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
    if (!show) {
      if (shadow) shadow.visible = false;
      if (dropRoot) dropRoot.visible = false;
      return;
    }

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
    aimFromCfg(c, _fingerTarget, _palmTarget);
    quatAlign(_yAxis, _zAxis, _fingerTarget, _palmTarget, pose.quaternion);
    // 검지(로컬 Y)로 굴려 엄지를 몸통 쪽으로. pitch>0 은 손목을 화면 안쪽으로.
    const roll = (Number.isFinite(Number(c.rollDeg)) ? Number(c.rollDeg) : 0) * DEG;
    const pitch = (Number.isFinite(Number(c.pitchDeg)) ? Number(c.pitchDeg) : 0) * DEG;
    _roll.setFromAxisAngle(_yAxis, roll);
    _pitch.setFromAxisAngle(_axisX, -pitch);
    pose.quaternion.multiply(_pitch).multiply(_roll);
    if (mirror) mirror.scale.x = c.mirrorX === true ? -1 : 1;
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
    // 피벗이 손가락 배 끝. 손바닥 축으로만 눌러 끝이 뜨지 않게 한다.
    finger.scale.set(1, 1, 1 - squish);

    const idleTarget = mode === "live" && !pressing && speedBoard < 36 ? 1 : 0;
    idleMix += (idleTarget - idleMix) * expk(dt, 0.22);
    const period = Math.max(0.4, Number(c.idlePeriod) || 2.8);
    idlePhase += dt;
    const bob = Math.sin((idlePhase / period) * TAU) * (Number(c.idleAmp) || 0) * idleMix;

    root.position.set(_world.x, _world.y + rise + bob, z);
    placeShadow(c, z);
    placeDropShadow(c);
  }

  function placeShadow(c, z) {
    const sh = c.contactShadow || {};
    const onBody =
      root.visible &&
      sh.enabled !== false &&
      typeof api.isOnBody === "function" &&
      api.isOnBody(smoothX, smoothY);
    if (!shadow || !onBody) {
      if (shadow) shadow.visible = false;
      return;
    }
    const mul = Number(sh.size) > 0 ? Number(sh.size) : 1;
    const w = Math.max(8, 14 * mul);
    const h = w * 0.62;
    const off = sh.offset || [5, 7];
    const ox = Number(off[0]) || 0;
    const oy = Number(off[1]) || 0;
    shadow.position.set(_world.x + ox, _world.y - oy, z - 80);
    shadow.scale.set(w, h, 1);
    shadow.material.opacity = Number.isFinite(Number(sh.opacity)) ? Number(sh.opacity) : 0.25;
    shadow.visible = true;
  }

  function placeDropShadow(c) {
    const d = c.dropShadow || {};
    const on = !!root?.visible && d.enabled !== false && dropRoot && dropMat;
    if (!on) {
      if (dropRoot) dropRoot.visible = false;
      return;
    }
    const off = d.offset || [4, 6];
    const ox = Number(off[0]) || 0;
    const oy = Number(off[1]) || 0;
    const soft = Number.isFinite(Number(d.softPx)) ? Number(d.softPx) : 2;
    const opacity = Number.isFinite(Number(d.opacity)) ? Number(d.opacity) : 0.22;
    dropMat.opacity = opacity / 4;
    dropRoot.visible = true;
    dropRoot.position.set(root.position.x + ox, root.position.y - oy, root.position.z - 6);
    for (let i = 0; i < dropNodes.length; i++) {
      const n = dropNodes[i];
      const a = (i / 4) * TAU;
      n.anchor.position.set(Math.cos(a) * soft, Math.sin(a) * soft, 0);
      n.pop.scale.copy(pop.scale);
      n.tilt.rotation.copy(tilt.rotation);
      n.mirror.scale.x = mirror.scale.x;
      n.pose.quaternion.copy(pose.quaternion);
      n.finger.quaternion.copy(finger.quaternion);
      n.finger.scale.copy(finger.scale);
    }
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
