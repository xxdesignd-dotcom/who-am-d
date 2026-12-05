/**
 * 보드 공간 2D 히트 지오메트리 — 볼록 껍질 · 원 vs 다각형.
 */

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

/** Andrew monotone chain. 입력 [{x,y},...] → 시계/반시계 껍질 */
export function convexHull2D(points) {
  if (!points?.length) return [];
  const pts = points
    .map((p) => ({ x: p.x, y: p.y }))
    .sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  if (pts.length <= 2) return pts;

  const cross = (o, a, b) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower = [];
  for (const p of pts) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0
    ) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0
    ) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function pointInConvex(px, py, hull) {
  if (!hull || hull.length < 3) return false;
  let sign = 0;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const c = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
    if (c === 0) continue;
    const s = c > 0 ? 1 : -1;
    if (!sign) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

function distPointSeg(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const ab2 = abx * abx + aby * aby || 1e-8;
  let t = (apx * abx + apy * aby) / ab2;
  t = clamp(t, 0, 1);
  const qx = ax + abx * t;
  const qy = ay + aby * t;
  return Math.hypot(px - qx, py - qy);
}

/** 원(중심·반지름) vs 볼록 다각형 — 중심이 안이거나 변까지 거리 ≤ r */
export function circleHitsConvex(cx, cy, cr, hull) {
  if (!hull?.length || !(cr >= 0)) return false;
  if (hull.length === 1) {
    return Math.hypot(cx - hull[0].x, cy - hull[0].y) <= cr;
  }
  if (hull.length === 2) {
    return distPointSeg(cx, cy, hull[0].x, hull[0].y, hull[1].x, hull[1].y) <= cr;
  }
  if (pointInConvex(cx, cy, hull)) return true;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    if (distPointSeg(cx, cy, a.x, a.y, b.x, b.y) <= cr) return true;
  }
  return false;
}

/**
 * THREE 메시 루트에서 정점 샘플 → 보드 좌표.
 * @param {object} opts.maxPts 목표 샘플 수
 * @param {(name:string)=>boolean} [opts.skipMesh] true면 스킵
 */
export function sampleRootBoardPoints(root, worldToBoard, opts = {}) {
  const maxPts = opts.maxPts ?? 160;
  const skipMesh = opts.skipMesh;
  if (!root || !worldToBoard) return [];
  root.updateMatrixWorld(true);

  const meshes = [];
  root.traverse((n) => {
    if (!n.isMesh || !n.geometry?.attributes?.position) return;
    const name = n.name || "";
    if (skipMesh?.(name, n)) return;
    meshes.push(n);
  });
  if (!meshes.length) return [];

  const per = Math.max(8, Math.ceil(maxPts / meshes.length));
  const out = [];
  const v = { x: 0, y: 0, z: 0 };

  for (const mesh of meshes) {
    const pos = mesh.geometry.attributes.position;
    const nVert = pos.count;
    const step = Math.max(1, Math.floor(nVert / per));
    const mw = mesh.matrixWorld.elements;
    for (let i = 0; i < nVert; i += step) {
      const lx = pos.getX(i);
      const ly = pos.getY(i);
      const lz = pos.getZ(i);
      // matrixWorld apply
      const x = mw[0] * lx + mw[4] * ly + mw[8] * lz + mw[12];
      const y = mw[1] * lx + mw[5] * ly + mw[9] * lz + mw[13];
      const z = mw[2] * lx + mw[6] * ly + mw[10] * lz + mw[14];
      const b = worldToBoard(x, y, z);
      if (b && Number.isFinite(b.x) && Number.isFinite(b.y)) {
        out.push({ x: b.x, y: b.y });
      }
    }
  }
  return out;
}

export function hullBounds(hull) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let cx = 0;
  let cy = 0;
  for (const p of hull) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
    cx += p.x;
    cy += p.y;
  }
  const n = Math.max(1, hull.length);
  return {
    minX,
    maxX,
    minY,
    maxY,
    cx: cx / n,
    cy: cy / n,
  };
}
