/**
 * HTML 라벨 → 캔버스 페인트 (공용).
 * 보드 좌표 기준 하나만 사용. 캔버스 rect로 글자 위치를 잡지 않음.
 * waterFx / bellyLabels 스탬프가 이 함수만 호출.
 */

import * as THREE from "three";

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} tw
 * @param {number} th
 * @param {object} api
 * @param {object} [opts]
 * @param {'html'|'water'} [opts.colorMode]
 * @param {boolean} [opts.includeInsert] DRAG & INSERT·▼ 포함
 * @param {number} [opts.labelZ] 보드→월드 투영용 z (매핑 보정)
 * @param {{subtitle?:number[], insert?:number[]}} [opts.tint]
 */
export function paintHtmlLabels(ctx, tw, th, api, opts = {}) {
  ctx.clearRect(0, 0, tw, th);

  const sceneEl = api.getSceneEl?.() || document.getElementById("scene");
  const world = api.getCanvas?.();
  if (!sceneEl || !world) return false;

  const dw = api.designW || 1440;
  const dh = api.designH || 1024;
  const labelZ = opts.labelZ ?? 3800;
  const canvasRect = world.getBoundingClientRect();
  const sceneRect = sceneEl.getBoundingClientRect();

  // 보드 기준: client → board → tex. 캔버스 rect로 글자 위치를 직접 잡지 않음.
  let mapClientX = (cx) =>
    ((cx - sceneRect.left) / Math.max(1, sceneRect.width)) * tw;
  let mapClientY = (cy) =>
    ((cy - sceneRect.top) / Math.max(1, sceneRect.height)) * th;
  let boardToTexSX = tw / Math.max(1, sceneRect.width);
  let boardToTexSY = th / Math.max(1, sceneRect.height);

  const cam = api.getCamera?.();
  const parent = api.getFrontRoot?.();
  if (cam && parent && api.boardToWorld) {
    parent.updateMatrixWorld(true);
    const toClient = (bx, by) => {
      const w = api.boardToWorld(bx, by, labelZ);
      const v = new THREE.Vector3(w.x, w.y, w.z);
      parent.localToWorld(v);
      v.project(cam);
      return {
        x: canvasRect.left + (v.x + 1) * 0.5 * canvasRect.width,
        y: canvasRect.top + (1 - v.y) * 0.5 * canvasRect.height,
      };
    };
    const a = toClient(0, 0);
    const b = toClient(dw, dh);
    const kx = (b.x - a.x) / dw;
    const ky = (b.y - a.y) / dh;
    if (Math.abs(kx) > 1e-6 && Math.abs(ky) > 1e-6) {
      const clientToBoardX = (cx) => (cx - a.x) / kx;
      const clientToBoardY = (cy) => (cy - a.y) / ky;
      mapClientX = (cx) => clientToBoardX(cx) * (tw / dw);
      mapClientY = (cy) => clientToBoardY(cy) * (th / dh);
      boardToTexSX = (tw / dw) / kx;
      boardToTexSY = (th / dh) / ky;
    }
  }

  const cssVarScale = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue("--scene-scale")
  );
  const sceneScaleFromBox =
    sceneEl.offsetHeight > 0 ? sceneRect.height / sceneEl.offsetHeight : 1;
  const sceneScale =
    Number.isFinite(cssVarScale) && cssVarScale > 0.01
      ? cssVarScale
      : sceneScaleFromBox || 1;

  const colorMode = opts.colorMode || "html";
  const includeInsert = opts.includeInsert !== false;
  const tint = opts.tint || {};

  const drawEl = (el, drawOpts = {}) => {
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = mapClientX(r.left);
    const y = mapClientY(r.top);
    const w = (r.right - r.left) * boardToTexSX;
    const h = (r.bottom - r.top) * boardToTexSY;
    if (drawOpts.isImg) {
      try {
        ctx.drawImage(el, x, y, w, h);
      } catch (_) {
        /* ignore */
      }
      return;
    }
    const cs = getComputedStyle(el);
    const text = drawOpts.text || el.dataset?.text || el.textContent || "";
    if (!text.trim()) return;
    const elScale = el.offsetHeight > 0 ? r.height / el.offsetHeight : sceneScale;
    const fontPx = parseFloat(cs.fontSize) * elScale * boardToTexSY;
    ctx.save();
    ctx.font = `${cs.fontWeight || 700} ${fontPx}px ${cs.fontFamily}`;
    ctx.fillStyle = drawOpts.color || cs.color || "#fff";
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = drawOpts.center ? "center" : "left";
    let tx = drawOpts.center ? x + w * 0.5 : x;
    const m = ctx.measureText(text);
    const ascent =
      typeof m.actualBoundingBoxAscent === "number" &&
      m.actualBoundingBoxAscent > 0
        ? m.actualBoundingBoxAscent
        : typeof m.fontBoundingBoxAscent === "number"
          ? m.fontBoundingBoxAscent
          : fontPx * 0.8;
    let ty = y + ascent;
    try {
      const probe = document.createElement("span");
      probe.style.cssText =
        "display:inline-block;width:0;height:0;padding:0;margin:0;border:0;vertical-align:baseline";
      el.insertBefore(probe, el.firstChild);
      const pr = probe.getBoundingClientRect();
      probe.remove();
      if (pr.bottom > r.top - 1 && pr.bottom < r.bottom + 1) {
        ty = mapClientY(pr.bottom);
        if (!drawOpts.center) tx = mapClientX(pr.left);
      }
    } catch (_) {
      /* keep */
    }
    const ls = parseFloat(cs.letterSpacing) || 0;
    const spacing = ls * elScale * boardToTexSX;
    if (typeof ctx.letterSpacing === "string") {
      ctx.letterSpacing = `${spacing}px`;
      ctx.fillText(text, tx, ty);
    } else if (Math.abs(spacing) > 0.01) {
      let cx = tx;
      if (drawOpts.center) {
        let total = 0;
        for (const ch of text) total += ctx.measureText(ch).width + spacing;
        cx = tx - total * 0.5;
        ctx.textAlign = "left";
      }
      for (const ch of text) {
        ctx.fillText(ch, cx, ty);
        cx += ctx.measureText(ch).width + spacing;
      }
    } else {
      ctx.fillText(text, tx, ty);
    }
    ctx.restore();
  };

  const sub = sceneEl.querySelector('[data-name="subtitle"]');
  const lab = sceneEl.querySelector('[data-name="insertLabel"]');
  const tri = sceneEl.querySelector('[data-name="insertTriangle"]');
  const rootEl = document.documentElement;
  const hadStamp = rootEl.classList.contains("water-labels-stamped");
  if (hadStamp) rootEl.classList.remove("water-labels-stamped");

  const prev = [];
  for (const el of [sub, lab, tri]) {
    if (!el) continue;
    prev.push([el, el.style.visibility, el.style.opacity, el.style.display]);
    el.style.visibility = "visible";
    el.style.opacity = "1";
    // insert는 display:none일 수 있음 — 측정용으로만 잠깐 복구
    if (el === lab || el === tri) el.style.display = "block";
  }

  const labCentered = !!(
    lab && (lab.style.transform || "").includes("translateX(-50%)")
  );

  let subCol;
  let insCol;
  if (colorMode === "water") {
    subCol = tint.subtitle
      ? `rgb(${tint.subtitle[0]},${tint.subtitle[1]},${tint.subtitle[2]})`
      : "#87a8d4";
    insCol = tint.insert
      ? `rgb(${tint.insert[0]},${tint.insert[1]},${tint.insert[2]})`
      : "#2d4169";
  } else {
    subCol = sub ? getComputedStyle(sub).color : "#fff";
    insCol = lab ? getComputedStyle(lab, "::after").color : "#111";
  }

  drawEl(sub, { color: subCol });
  if (includeInsert) {
    drawEl(lab, {
      text: lab?.dataset?.text || "DRAG & INSERT",
      color: insCol,
      center: labCentered,
    });
    drawEl(tri, { isImg: true });
  }

  for (const [el, vis, op, disp] of prev) {
    el.style.visibility = vis;
    el.style.opacity = op;
    el.style.display = disp;
  }
  if (hadStamp) rootEl.classList.add("water-labels-stamped");
  return true;
}

/** 텍스처 해상도: 보드 px × dpr × 2 이상 */
export function stampTextureSize(designW, designH) {
  const dpr =
    typeof window !== "undefined" ? Math.max(1, window.devicePixelRatio || 1) : 1;
  const mul = Math.max(2, dpr * 2);
  return {
    tw: Math.round((designW || 1440) * mul),
    th: Math.round((designH || 1024) * mul),
  };
}
