/**
 * WHO AM D — HTML 글자 배치 + 가로 폭 맞춤 + 스크롤 튕김
 * Three.js 씬은 scene3d.js
 */

import {
  DESIGN,
  SCROLL,
  HTML_LAYOUT,
  DRAG_WAIT,
  loadReport,
} from "./layout.js?v=handCursor1";
import { initScene3d } from "./scene3d.js?v=handCursor1";
import { initAlignMode } from "./alignMode.js?v=handCursor1";
import { initNatoriMusic } from "./natoriMusic.js?v=handCursor1";
import { initWaterFx } from "./waterFx.js?v=handCursor1";
import {
  sampleDragWaitCycle,
  getDragWaitCycleDuration,
} from "./dragWaitHop.js?v=handCursor1";

function byName(name) {
  return document.querySelector(`[data-name="${name}"]`);
}

function getWidthScale() {
  return document.documentElement.clientWidth / DESIGN.w;
}

function sceneScale() {
  const scene = document.getElementById("scene");
  const sRect = scene.getBoundingClientRect();
  return { scene, sRect, scale: sRect.width / DESIGN.w || 1 };
}

function measureInkBounds(el) {
  const { scale } = sceneScale();
  const { sRect } = sceneScale();
  const cs = getComputedStyle(el);
  const text = el.textContent || "";
  const fontSize = parseFloat(cs.fontSize) || 16;
  const letterSpacingPx = parseFloat(cs.letterSpacing) || 0;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${fontSize}px ${cs.fontFamily}`;
  const metrics = ctx.measureText(text);
  const pad = Math.ceil(fontSize);
  const width = Math.ceil(
    (metrics.width || fontSize * text.length) +
      Math.abs(letterSpacingPx) * text.length +
      pad * 2
  );
  const height = Math.ceil(fontSize * 3);
  canvas.width = width;
  canvas.height = height;
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${fontSize}px ${cs.fontFamily}`;
  ctx.fillStyle = "#000";
  const baseline = Math.ceil(fontSize * 1.5);

  if (letterSpacingPx === 0) {
    ctx.fillText(text, pad, baseline);
  } else {
    let x = pad;
    for (const ch of text) {
      ctx.fillText(ch, x, baseline);
      x += ctx.measureText(ch).width + letterSpacingPx;
    }
  }

  const data = ctx.getImageData(0, 0, width, height).data;
  let top = height;
  let bottom = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 16) {
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }

  let ascent;
  let descent;
  if (bottom < top) {
    ascent = metrics.actualBoundingBoxAscent || fontSize * 0.8;
    descent = metrics.actualBoundingBoxDescent || fontSize * 0.05;
  } else {
    ascent = baseline - top;
    descent = bottom - baseline;
  }

  const probe = document.createElement("span");
  probe.style.cssText =
    "display:inline-block;width:0;height:0;overflow:hidden;vertical-align:baseline;";
  el.appendChild(probe);
  const p = probe.getBoundingClientRect();
  el.removeChild(probe);

  const baselineY = (p.top - sRect.top) / scale;
  return {
    top: baselineY - ascent,
    bottom: baselineY + descent,
    baselineY,
    ascent,
    descent,
  };
}

/**
 * @param {number} overflowBoard 타이틀이 y=0 위로 삐져나온 높이.
 *   씬이 위로 확장되므로 subtitle/INSERT top에 더해 디자인 좌표를 유지.
 */
function applyHtmlLayout(overflowBoard = 0) {
  const o = overflowBoard || 0;
  document.documentElement.style.setProperty("--title-overflow", String(o));

  const title = byName("title");
  const t = HTML_LAYOUT.title;
  if (title && t) {
    // 캔버스 타이틀과 동일 박스(숨김·측정용). 씬 top=오버플로 원점.
    title.style.left = `${t.x}px`;
    title.style.top = `${o + t.boxY}px`;
    title.style.width = `${t.w}px`;
    title.style.fontSize = `${t.fontSize}px`;
    title.style.letterSpacing = `${t.letterSpacing}em`;
    title.style.lineHeight = "1";
    title.style.zIndex = String(t.z);
  }

  const subtitle = byName("subtitle");
  const s = HTML_LAYOUT.subtitle;
  if (subtitle && s) {
    subtitle.style.left = `${s.glyphX}px`;
    // 임시 위치 — alignSubtitleToTitleInk가 잉크 기준으로 보정
    const gapHint =
      s.inkGapFromTitleBottom != null
        ? s.inkGapFromTitleBottom
        : Math.max(0, s.glyphY - (HTML_LAYOUT.title?.glyphBottomY ?? 164));
    const titleBottom = HTML_LAYOUT.title?.glyphBottomY ?? 164;
    subtitle.style.top = `${o + titleBottom + gapHint}px`;
    subtitle.style.fontSize = `${s.fontSize}px`;
    subtitle.style.letterSpacing = `${s.letterSpacing}em`;
    subtitle.style.lineHeight = "1";
    subtitle.style.zIndex = "14";
  }

  const insertLabel = byName("insertLabel");
  const il = HTML_LAYOUT.insertLabel;
  if (insertLabel && il) {
    const labelText = il.text || "DRAG & INSERT";
    insertLabel.dataset.text = labelText;
    const top =
      il.manualLocked && il.top != null ? il.top : il.glyphBottomY - il.fontSize;
    insertLabel.style.top = `${o + top}px`;
    insertLabel.style.fontSize = `${il.fontSize}px`;
    insertLabel.style.letterSpacing = `${il.letterSpacing}em`;
    insertLabel.style.lineHeight = "1";
    insertLabel.style.zIndex = String(il.z);
    // 가로: centerX 기준 가운데 정렬(문구 길이 변화에도 축 유지)
    if (il.centerX != null) {
      insertLabel.style.left = `${il.centerX}px`;
      insertLabel.style.transform = "translateX(-50%)";
    } else {
      insertLabel.style.left = `${il.glyphX}px`;
      insertLabel.style.transform = "";
    }
  }

  const tri = byName("insertTriangle");
  const tc = HTML_LAYOUT.insertTriangle;
  if (tri && tc) {
    tri.style.left = `${tc.x}px`;
    tri.style.top = `${o + tc.y}px`;
    tri.style.width = `${tc.w}px`;
    tri.style.height = `${tc.h}px`;
    tri.style.transform = tc.rotate ? `rotate(${tc.rotate}deg)` : "";
    tri.style.zIndex = String(tc.z);
    tri.onerror = () => tri.classList.add("is-missing");
  }

  const bg = byName("background");
  if (bg) bg.onerror = () => bg.classList.add("is-missing");
}

function getTitleInkBottomDesign() {
  const b = sceneApi?.getTitleInkBounds?.();
  if (b && Number.isFinite(b.bottom)) return b.bottom;
  return HTML_LAYOUT.title?.glyphBottomY ?? 164;
}

/** WHO AM D 잉크 하단 ↔ EYE DARE YOU 잉크 상단 (보드/디자인 px) */
function measureSubtitleInkGap() {
  const overflow = sceneApi?.getTitleOverflow?.() ?? 0;
  const titleBottom = getTitleInkBottomDesign();
  const subtitle = byName("subtitle");
  if (!subtitle) {
    return { titleBottom, subtitleTop: null, gap: null, overflow };
  }
  const ink = measureInkBounds(subtitle);
  const subtitleTop = ink.top - overflow;
  return {
    titleBottom,
    subtitleTop,
    gap: subtitleTop - titleBottom,
    overflow,
    ink,
  };
}

/** EYE DARE YOU를 타이틀 잉크 하단 + inkGap 기준으로 맞춤 */
function alignSubtitleToTitleInk() {
  const subtitle = byName("subtitle");
  const s = HTML_LAYOUT.subtitle;
  if (!subtitle || !s) return null;
  const overflow = sceneApi?.getTitleOverflow?.() ?? 0;
  const titleBottom = getTitleInkBottomDesign();
  const gap =
    s.inkGapFromTitleBottom != null
      ? s.inkGapFromTitleBottom
      : Math.max(0, s.glyphY - (HTML_LAYOUT.title?.glyphBottomY ?? 164));
  const targetTopDesign = titleBottom + gap;
  const targetTopScene = overflow + targetTopDesign;

  subtitle.style.fontSize = `${s.fontSize}px`;
  subtitle.style.letterSpacing = `${s.letterSpacing}em`;
  subtitle.style.lineHeight = "1";
  subtitle.style.top = `${targetTopScene}px`;

  let ink = measureInkBounds(subtitle);
  let curTop = parseFloat(subtitle.style.top) || 0;
  subtitle.style.top = `${curTop + (targetTopScene - ink.top)}px`;

  const { sRect } = sceneScale();
  const scale = getWidthScale();
  const range = document.createRange();
  range.selectNodeContents(subtitle);
  const r = range.getBoundingClientRect();
  const localX = (r.left - sRect.left) / scale;
  const curLeft = parseFloat(subtitle.style.left) || 0;
  subtitle.style.left = `${curLeft + (s.glyphX - localX)}px`;

  ink = measureInkBounds(subtitle);
  curTop = parseFloat(subtitle.style.top) || 0;
  subtitle.style.top = `${curTop + (targetTopScene - ink.top)}px`;

  return measureSubtitleInkGap();
}

function alignGlyphs() {
  const title = byName("title");
  const t = HTML_LAYOUT.title;
  if (title && t) {
    title.style.transform = "";
    title.style.transformOrigin = "";
    title.style.left = `${t.x}px`;
    title.style.width = `${t.w}px`;
    title.style.fontSize = `${t.fontSize}px`;
    const ink = measureInkBounds(title);
    const dy = t.glyphBottomY - ink.bottom;
    title.style.top = `${(parseFloat(title.style.top) || 0) + dy}px`;
  }

  alignSubtitleToTitleInk();

  const insertLabel = byName("insertLabel");
  const il = HTML_LAYOUT.insertLabel;
  // 수동 정렬 후에는 INSERT 잉크 자동 보정 금지
  if (insertLabel && il && !il.manualLocked) {
    insertLabel.style.top = `${il.glyphBottomY - il.fontSize}px`;
    let ink = measureInkBounds(insertLabel);
    insertLabel.style.top = `${
      (parseFloat(insertLabel.style.top) || 0) + (il.glyphBottomY - ink.bottom)
    }px`;

    const { sRect } = sceneScale();
    const scale = getWidthScale();
    const range = document.createRange();
    range.selectNodeContents(insertLabel);
    const r = range.getBoundingClientRect();
    const localX = (r.left - sRect.left) / scale;
    const curLeft = parseFloat(insertLabel.style.left) || 0;
    insertLabel.style.left = `${curLeft + (il.glyphX - localX)}px`;

    ink = measureInkBounds(insertLabel);
    insertLabel.style.top = `${
      (parseFloat(insertLabel.style.top) || 0) + (il.glyphBottomY - ink.bottom)
    }px`;
  } else if (insertLabel && il && il.manualLocked) {
    if (il.centerX != null) {
      insertLabel.style.left = `${il.centerX}px`;
      insertLabel.style.transform = "translateX(-50%)";
    } else {
      insertLabel.style.left = `${il.glyphX}px`;
      insertLabel.style.transform = "";
    }
    insertLabel.style.top = `${il.top != null ? il.top : il.glyphBottomY - il.fontSize}px`;
    insertLabel.style.fontSize = `${il.fontSize}px`;
  }
}

function measureTitleOverflowAboveScene() {
  const title = byName("title");
  if (!title) return 0;
  const ink = measureInkBounds(title);
  return Math.max(0, -ink.top) * getWidthScale();
}

function updateTitleScrollSpace(jumpToStart) {
  const widthScale = getWidthScale();
  document.documentElement.style.setProperty("--scene-scale", String(widthScale));

  const padEl = document.getElementById("titlePad");
  const stage = document.getElementById("stage");
  if (!padEl || !stage) return 0;

  // 단일 캔버스: 타이틀 오버플로는 씬 높이에 포함. pad=0, 시작스크롤=overflow.
  const overflowBoard =
    sceneApi?.getTitleOverflow?.() ??
    (typeof measureTitleOverflowAboveScene === "function"
      ? measureTitleOverflowAboveScene() / Math.max(widthScale, 1e-6)
      : 0);
  document.documentElement.style.setProperty(
    "--title-overflow",
    String(overflowBoard)
  );

  padEl.style.height = "0px";
  const sceneScreen = (DESIGN.h + overflowBoard) * widthScale;
  const vh = document.documentElement.clientHeight;
  // artboard: 작업판 바닥까지만 — vh+overflow로 아래 빈 여백 만들지 않음
  if (SCROLL.bottomLimit === "artboard") {
    stage.style.height = `${Math.max(1, sceneScreen)}px`;
  } else {
    stage.style.height = `${Math.max(sceneScreen, vh + overflowBoard * widthScale)}px`;
  }

  startScrollY = Math.round(overflowBoard * widthScale);
  refreshStartScrollY();

  if (jumpToStart) {
    const top = startScrollY;
    const se = document.scrollingElement || document.documentElement;
    se.scrollTop = top;
    window.scrollTo(0, top);
  }
  return startScrollY;
}

/* ---------- scroll: 위 고무줄 복귀 + 아래 작업판 바닥 클램프 ---------- */
let snapEnabled = false;
let snapTimer = null;
let snapping = false;
let snapRaf = 0;
let snapEpoch = 0;
let startScrollY = 0;
let lastScrollYSample = 0;
let lastScrollInputAt = 0;
let scrollMetricsCache = null;
/** 복귀 중 트랙패드 관성 무시 — 조용해진 뒤 새 제스처만 취소 */
let snapIgnoreInertia = false;
let wheelAbsPrev = 0;
let wheelQuietAt = 0;
/** 위쪽 끌기 중 |delta| 피크 — 첫 감소 = 손 뗌 */
let wheelAbsPeak = 0;
/** 복귀 직후 관성 재스냅 차단 (SCROLL.snapHoldMs) */
let snapHoldUntil = 0;
/**
 * snapEnd 이후 잔여 관성으로 rubber→decel→재스냅 되풀이 방지.
 * 휠이 잠시 조용해진 뒤 "새로 끌어올리는" 제스처가 오기 전까지 위쪽 오버스크롤 무시.
 */
let postSnapIgnoreOverscroll = false;
/** 포스트스냅 가드 해제용 — snap 이후 실제 quiet(abs&lt;1.25)를 한 번 본 뒤에만 새 제스처 인정 */
let postSnapSawQuiet = false;
let postSnapClearTimer = 0;
/** 디버그: 손 뗌 → 복귀 시작 → 복귀 끝 */
let scrollSnapLog = [];
let snapStartedAt = 0;

function inSnapHold() {
  return performance.now() < snapHoldUntil;
}

function pushSnapLog(entry) {
  scrollSnapLog.push(entry);
  if (scrollSnapLog.length > 120) scrollSnapLog.splice(0, scrollSnapLog.length - 120);
}

function getScrollParent() {
  return document.scrollingElement || document.documentElement;
}

function getScrollY() {
  const se = getScrollParent();
  return se ? se.scrollTop : window.scrollY || 0;
}

function setScrollY(y) {
  const se = getScrollParent();
  if (se) se.scrollTop = y;
  else window.scrollTo(0, y);
}

function refreshStartScrollY() {
  const widthScale = getWidthScale();
  const overflowBoard = sceneApi?.getTitleOverflow?.() ?? 0;
  startScrollY = Math.round(overflowBoard * widthScale);
  scrollMetricsCache = null;
  return startScrollY;
}

/** 최대 스크롤·아래 빈 여백 측정 (화면 px) */
function measureScrollExtents() {
  const widthScale = getWidthScale();
  const overflowBoard = sceneApi?.getTitleOverflow?.() ?? 0;
  const vh = document.documentElement.clientHeight;
  const stage = document.getElementById("stage");
  const stageH = stage?.offsetHeight || 0;
  const artboardBottomDoc = (overflowBoard + DESIGN.h) * widthScale;
  const maxByArtboard = Math.max(0, Math.round(artboardBottomDoc - vh));
  const maxByStage = Math.max(0, Math.round(stageH - vh));
  const maxScrollY =
    SCROLL.bottomLimit === "artboard" ? maxByArtboard : maxByStage;
  const emptyBelowArtboard = Math.max(
    0,
    Math.round(stageH - artboardBottomDoc)
  );
  scrollMetricsCache = {
    widthScale,
    overflowBoard,
    vh,
    stageH,
    startScrollY,
    maxScrollY,
    maxByArtboard,
    maxByStage,
    emptyBelowArtboard,
    artboardBottomDoc,
  };
  return scrollMetricsCache;
}

function getMaxScrollY() {
  const m = scrollMetricsCache || measureScrollExtents();
  return m.maxScrollY;
}

function easeOutQuart(t) {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u * u * u;
}

function easeInOutCubic(t) {
  const u = Math.max(0, Math.min(1, t));
  return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
}

function snapEaseFn(t) {
  const kind = SCROLL.snapEase || "outQuart";
  if (kind === "inOutCubic") return easeInOutCubic(t);
  return easeOutQuart(t);
}

function clearSnapTimer() {
  if (snapTimer) {
    clearTimeout(snapTimer);
    snapTimer = null;
  }
}

function cancelSnapAnimation() {
  snapping = false;
  snapIgnoreInertia = false;
  snapEpoch += 1;
  if (snapRaf) {
    cancelAnimationFrame(snapRaf);
    snapRaf = 0;
  }
  clearSnapTimer();
}

/** 홀드·포스트스냅 무시 해제 (새 제스처) */
function clearSnapHold() {
  snapHoldUntil = 0;
  postSnapIgnoreOverscroll = false;
  postSnapSawQuiet = false;
  if (postSnapClearTimer) {
    clearTimeout(postSnapClearTimer);
    postSnapClearTimer = 0;
  }
  if (!snapping) snapIgnoreInertia = false;
}

function schedulePostSnapClear() {
  if (postSnapClearTimer) clearTimeout(postSnapClearTimer);
  const hold = Math.max(0, SCROLL.snapHoldMs ?? 320);
  postSnapClearTimer = setTimeout(() => {
    postSnapClearTimer = 0;
    if (!postSnapIgnoreOverscroll || snapping) return;
    if (performance.now() - lastScrollInputAt < 140) {
      // 아직 잔여 휠 → 조금 더 기다림 (lastScrollInputAt 유지)
      schedulePostSnapClear();
      return;
    }
    postSnapIgnoreOverscroll = false;
    snapIgnoreInertia = false;
    wheelAbsPeak = 0;
    pushSnapLog({ ev: "postSnapTimeoutClear", t: performance.now() });
  }, hold + 450);
}

function armPostSnapIgnore() {
  postSnapIgnoreOverscroll = true;
  postSnapSawQuiet = false;
  snapIgnoreInertia = true;
  wheelQuietAt = performance.now();
  lastScrollInputAt = performance.now();
  // prev를 0으로 두면 잔여 관성 첫 이벤트가 rising으로 오인됨 — 유지/상승 시드
  if (wheelAbsPrev < 8) wheelAbsPrev = 24;
  schedulePostSnapClear();
}

/**
 * 복귀 중·홀드·포스트스냅 관성: 오버스크롤/재스냅 막고 시작점 고정.
 * true = 이벤트 소비됨(일반 경로로 내려가지 않음).
 */
function blockResidualOverscrollWheel(e, abs, now, y, start) {
  const guarding =
    (snapping && snapIgnoreInertia) || inSnapHold() || postSnapIgnoreOverscroll;
  if (!guarding) return false;

  if (abs < 1.25) {
    wheelQuietAt = now;
    wheelAbsPrev = abs;
    postSnapSawQuiet = true;
    e.preventDefault();
    if (y < start - 0.5) setScrollY(start);
    if (
      postSnapIgnoreOverscroll &&
      !snapping &&
      !inSnapHold() &&
      now - lastScrollInputAt >= 120
    ) {
      postSnapIgnoreOverscroll = false;
      snapIgnoreInertia = false;
      wheelAbsPeak = 0;
      if (postSnapClearTimer) {
        clearTimeout(postSnapClearTimer);
        postSnapClearTimer = 0;
      }
      pushSnapLog({ ev: "postSnapQuietClear", t: now });
    }
    return true;
  }

  // 잔여 관성도 "입력 중"으로 보아 timeout clear가 너무 이르게 풀리지 않게
  lastScrollInputAt = now;
  const quietMs = now - wheelQuietAt;
  const rising = abs > wheelAbsPrev + 2;
  const dy = e.deltaY || 0;
  // 포스트스냅(붙인 뒤)만: 위로 다시 당기는 의도. 스냅 애니 중에는 취소 금지
  // (스냅 시작 시 wheelAbsPrev 시드 전 잔여 감쇠가 rising으로 오인되던 원인)
  const intentionalPullUp =
    postSnapIgnoreOverscroll &&
    !snapping &&
    dy < -2 &&
    rising &&
    abs > 10;
  // snap 직후 잔여 감쇠는 rising으로 보지 않음 — quiet 뒤 재가속, 또는 확실한 재당김
  const freshGesture =
    intentionalPullUp ||
    (postSnapSawQuiet && quietMs >= 80 && rising && abs > 8);
  wheelAbsPrev = abs;

  if (freshGesture) {
    cancelSnapAnimation();
    clearSnapHold();
    wheelAbsPeak = Math.max(abs, 3);
    pushSnapLog({
      ev: "freshGestureClear",
      t: now,
      abs,
      quietMs,
      intentionalPullUp,
    });
    return false; // 새 끌기 → 일반 경로
  }

  e.preventDefault();
  if (y < start - 0.5) setScrollY(start);
  // 잔여 관성은 peak를 키우지 않음
  return true;
}

function animateScrollToStart(reason = "snap") {
  // 한 번 복귀 = 한 동작 (재발동·다단 금지)
  if (snapping) return;
  const to = startScrollY;
  const from = getScrollY();
  // 실제로 위로 당겨진 손 뗌(decel)은 홀드 중에도 복귀 — "안 붙음" 방지
  const deepOverscroll = from < to - 6;
  if (inSnapHold() || postSnapIgnoreOverscroll) {
    if (!(reason === "decel" && deepOverscroll)) {
      pushSnapLog({
        ev: "snapBlockedHold",
        reason,
        t: performance.now(),
        holdLeftMs: Math.max(0, snapHoldUntil - performance.now()),
        postSnap: postSnapIgnoreOverscroll,
        from,
      });
      return;
    }
    clearSnapHold();
    pushSnapLog({
      ev: "snapHoldBypassDeep",
      reason,
      t: performance.now(),
      from,
      to,
    });
  }
  if (from >= to - 0.5) {
    setScrollY(to);
    return;
  }

  clearSnapTimer();
  const epoch = ++snapEpoch;
  snapping = true;
  snapIgnoreInertia = true;
  // 0으로 리셋하면 직후 감쇠 휠이 rising/새 제스처로 오인되어 스냅이 끊김
  wheelAbsPrev = Math.max(wheelAbsPrev, 24);
  wheelAbsPeak = 0;
  wheelQuietAt = performance.now();
  const t0 = performance.now();
  snapStartedAt = t0;
  pushSnapLog({
    ev: "snapStart",
    reason,
    t: t0,
    from,
    to,
  });
  const dur = Math.max(1, SCROLL.snapDurationMs ?? 180);

  function frame(now) {
    if (epoch !== snapEpoch || !snapping) return;
    const t = Math.min(1, (now - t0) / dur);
    // 오버슈트·되튕김 없이 to에 단조 접근
    setScrollY(from + (to - from) * snapEaseFn(t));
    if (t < 1) {
      snapRaf = requestAnimationFrame(frame);
    } else {
      setScrollY(to);
      snapping = false;
      snapRaf = 0;
      lastScrollYSample = to;
      // wheelAbsPrev는 armPostSnapIgnore에서 시드 — 0으로 리셋하면 잔여 관성=새 제스처 오인
      wheelAbsPeak = 0;
      // 직후 관성으로 rubber→decel→재스냅 되풀이 막기
      const hold = Math.max(0, SCROLL.snapHoldMs ?? 320);
      snapHoldUntil = performance.now() + hold;
      armPostSnapIgnore();
      pushSnapLog({
        ev: "snapEnd",
        t: performance.now(),
        durMs: performance.now() - t0,
        scrollY: to,
        holdMs: hold,
        postSnap: true,
      });
      // landHop은 SCROLL.landHop.enabled로 끔(화면만 붙음)
      if (SCROLL.landHop?.enabled) {
        try {
          sceneApi?.startScrollLandHop?.();
        } catch (_) {
          /* optional */
        }
      }
    }
  }
  snapRaf = requestAnimationFrame(frame);
}

/** idle 폴백 — 위쪽 decel 모드에선 사용 안 함 */
function armIdleSnapBack() {
  if (SCROLL.snapStartOn === "decel") return;
  if (!snapEnabled || snapping) return;
  if (snapTimer) return;
  if (getScrollY() >= startScrollY - 0.5) return;
  const idle = SCROLL.snapIdleMs ?? 80;
  snapTimer = setTimeout(() => {
    snapTimer = null;
    if (snapping) return;
    if (performance.now() - lastScrollInputAt < idle - 4) return;
    if (getScrollY() < startScrollY - 0.5) animateScrollToStart("idle");
  }, idle);
}

function noteScrollInput(opts = {}) {
  lastScrollInputAt = performance.now();
  const { cancelSnap = false } = opts;
  if (snapping && cancelSnap) cancelSnapAnimation();
  else if (!snapping) clearSnapTimer();
  // 위쪽 decel: idle 무장 금지 (관성이 lastScrollInputAt을 밀어 복귀를 늦추던 원인)
  if (SCROLL.snapStartOn === "decel" && getScrollY() < startScrollY - 0.5) {
    return;
  }
  if (!snapping) armIdleSnapBack();
}

function clampScrollToLimits(y) {
  const maxY = getMaxScrollY();
  // 위쪽은 고무줄 구간 허용(시작보다 위). 아래는 작업판 바닥에서 정지.
  return Math.min(maxY, y);
}

/** 정렬 모드에서 선택 오브젝트 위 휠 시 스크롤·튕김 일시 차단 */
let alignScrollBlocked = false;

function onWheelForSnap(e) {
  if (alignScrollBlocked) {
    e.preventDefault();
    return;
  }
  if (alignApi?.isEnabled?.()) return;
  if (!snapEnabled) return;

  const abs = Math.abs(e.deltaY || 0);
  const now = performance.now();
  const y = getScrollY();
  const start = startScrollY;
  const maxY = getMaxScrollY();
  const dy = e.deltaY || 0;
  const nextRaw = y + dy;
  const inOverscroll =
    y < start - 0.5 || (y <= start + 0.5 && nextRaw < start);
  // 복귀·홀드·포스트스냅: 잔여 관성 무시. 조용 후 새 끌기만 통과.
  if (blockResidualOverscrollWheel(e, abs, now, y, start)) return;
  if (abs < 1.25) wheelQuietAt = now;
  else lastScrollInputAt = now;

  // —— 위쪽 + snapStartOn=decel: 첫 |delta| 감소 = 손 뗌 → 즉시 복귀
  if (SCROLL.snapStartOn === "decel" && inOverscroll && !snapping) {
    e.preventDefault();
    const prev = wheelAbsPrev;
    const wasPulling = wheelAbsPeak >= 3 || prev >= 3;
    const firstDecel = wasPulling && abs + 0.75 < prev;
    if (firstDecel) {
      pushSnapLog({
        ev: "decel",
        t: now,
        abs,
        prev,
        peak: wheelAbsPeak,
        scrollY: y,
      });
      wheelAbsPrev = abs;
      // 관성 wheel은 고무줄에 쓰지 않음 — 즉시 훅
      animateScrollToStart("decel");
      return;
    }
    // 아직 끄는 중(|delta| 유지/증가): 고무줄만 적용, idle 무장 금지
    if (abs >= prev - 0.25) {
      wheelAbsPeak = Math.max(wheelAbsPeak, abs);
      wheelAbsPrev = abs;
      lastScrollInputAt = now;
      const rubber = Math.max(0.05, Math.min(1, SCROLL.rubberBand ?? 0.6));
      const over = Math.max(0, start - y);
      const factor = rubber / (1 + over / 90);
      let next;
      if (y >= start - 0.5) next = start + (nextRaw - start) * factor;
      else next = y + dy * factor;
      setScrollY(clampScrollToLimits(next));
      lastScrollYSample = getScrollY();
      return;
    }
    // 애매한 감소지만 peak 전: 무시(밀림 방지)
    wheelAbsPrev = abs;
    return;
  }

  wheelAbsPrev = abs;
  if (!inOverscroll) {
    wheelAbsPeak = 0;
    noteScrollInput({ cancelSnap: false });
  }

  const rubber = Math.max(0.05, Math.min(1, SCROLL.rubberBand ?? 0.6));

  // 아래 끝: 튕김 없이 정지
  if (y >= maxY - 0.5 && dy > 0) {
    e.preventDefault();
    setScrollY(maxY);
    return;
  }

  // 위쪽 고무줄 (idle 모드 폴백)
  if (inOverscroll) {
    e.preventDefault();
    const over = Math.max(0, start - y);
    const factor = rubber / (1 + over / 90);
    let next;
    if (y >= start - 0.5) next = start + (nextRaw - start) * factor;
    else next = y + dy * factor;
    setScrollY(clampScrollToLimits(next));
    lastScrollYSample = getScrollY();
    return;
  }

  if (nextRaw > maxY) {
    e.preventDefault();
    setScrollY(maxY);
    lastScrollYSample = maxY;
  }
}

function onScrollForSnap() {
  if (alignScrollBlocked) return;
  if (alignApi?.isEnabled?.()) return;
  if (!snapEnabled) return;
  const y = getScrollY();
  const maxY = getMaxScrollY();

  // 복귀 애니메이션이 스스로 발생시킨 scroll은 무시
  if (snapping) {
    lastScrollYSample = y;
    return;
  }

  // 붙음 직후 홀드/포스트스냅: 잔여 관성이 위로 빼면 시작점에 고정
  if (inSnapHold() || postSnapIgnoreOverscroll) {
    if (y < startScrollY - 0.5) setScrollY(startScrollY);
    lastScrollYSample = startScrollY;
    wheelAbsPeak = 0;
    return;
  }

  // 아래 한계 클램프 (관성으로 넘어간 경우)
  if (y > maxY + 0.5) {
    setScrollY(maxY);
    lastScrollYSample = maxY;
    return;
  }

  // 위쪽 decel 모드: scroll 관성으로 idle 재무장하지 않음
  if (SCROLL.snapStartOn === "decel" && y < startScrollY - 0.5) {
    lastScrollYSample = y;
    return;
  }

  if (Math.abs(y - lastScrollYSample) > 0.5) {
    noteScrollInput({ cancelSnap: false });
  }
  lastScrollYSample = y;

  if (y < startScrollY - 0.5) armIdleSnapBack();
  else {
    clearSnapTimer();
    wheelAbsPeak = 0;
  }
}

function enableScrollSnap() {
  if (snapEnabled) return;
  snapEnabled = true;
  refreshStartScrollY();
  measureScrollExtents();
  lastScrollYSample = getScrollY();
  lastScrollInputAt = performance.now();
  wheelQuietAt = performance.now();

  window.addEventListener("scroll", onScrollForSnap, { passive: true });
  window.addEventListener("wheel", onWheelForSnap, { passive: false });
  window.addEventListener(
    "touchstart",
    () => {
      // 터치 새 제스처 → 복귀 중이면 취소 + 홀드 해제
      noteScrollInput({ cancelSnap: true });
      clearSnapHold();
      wheelAbsPeak = 0;
    },
    { passive: true }
  );
  window.addEventListener(
    "keydown",
    (e) => {
      const keys = [
        "ArrowUp",
        "ArrowDown",
        "PageUp",
        "PageDown",
        "Home",
        "End",
        " ",
        "Spacebar",
      ];
      if (!keys.includes(e.key)) return;
      noteScrollInput({ cancelSnap: true });
      clearSnapHold();
      wheelAbsPeak = 0;
    },
    { passive: true }
  );
}

function getScrollDebugState() {
  return {
    ...(scrollMetricsCache || measureScrollExtents()),
    scrollY: getScrollY(),
    snapping,
    snapIgnoreInertia,
    snapHoldUntil,
    snapHoldLeftMs: Math.max(0, snapHoldUntil - performance.now()),
    postSnapIgnoreOverscroll,
    rubberBand: SCROLL.rubberBand,
    snapStartOn: SCROLL.snapStartOn,
    snapIdleMs: SCROLL.snapIdleMs,
    snapDurationMs: SCROLL.snapDurationMs,
    snapHoldMs: SCROLL.snapHoldMs,
    snapEase: SCROLL.snapEase,
    bottomLimit: SCROLL.bottomLimit,
    landHop: SCROLL.landHop,
    wheelAbsPrev,
    wheelAbsPeak,
    snapLog: scrollSnapLog.slice(-40),
    snapLogCounts: {
      start: scrollSnapLog.filter((e) => e.ev === "snapStart").length,
      end: scrollSnapLog.filter((e) => e.ev === "snapEnd").length,
      blocked: scrollSnapLog.filter((e) => e.ev === "snapBlockedHold").length,
      decel: scrollSnapLog.filter((e) => e.ev === "decel").length,
    },
  };
}

function clearScrollSnapLog() {
  scrollSnapLog = [];
}

let bootLoaderRaf = 0;
let bootLoaderT0 = 0;

function applyBootPupilPose(sx, sy, liftPx, side = null) {
  const sel = side ? `[data-boot-pupil="${side}"]` : "[data-boot-pupil]";
  const pupils = document.querySelectorAll(sel);
  pupils.forEach((el) => {
    // 하단 피벗 (로딩 동공 높이 52 기준)
    const pivotY = 26 * (sy - 1);
    el.style.transform = `translateY(${-(liftPx || 0) + pivotY}px) scale(${sx}, ${sy})`;
  });
}

function startBootLoaderEyes() {
  const root = document.getElementById("bootLoader");
  if (!root || DRAG_WAIT?.enabled === false) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
    applyBootPupilPose(1, 1, 0);
    return;
  }
  bootLoaderT0 = performance.now();
  const cycleDur = getDragWaitCycleDuration(DRAG_WAIT);
  const tick = (now) => {
    // 왼쪽·오른쪽 번갈아(반 주기 차이) 통통
    const el = (now - bootLoaderT0) / 1000;
    const tL = el % cycleDur;
    const tR = (el + cycleDur * 0.5) % cycleDur;
    const hL = sampleDragWaitCycle(tL, 1, DRAG_WAIT);
    const hR = sampleDragWaitCycle(tR, 1, DRAG_WAIT);
    applyBootPupilPose(hL.sx, hL.sy, hL.lift, "L");
    applyBootPupilPose(hR.sx, hR.sy, hR.lift, "R");
    bootLoaderRaf = requestAnimationFrame(tick);
  };
  bootLoaderRaf = requestAnimationFrame(tick);
}

function stopBootLoaderEyes() {
  if (bootLoaderRaf) cancelAnimationFrame(bootLoaderRaf);
  bootLoaderRaf = 0;
  const root = document.getElementById("bootLoader");
  if (root) {
    root.classList.add("is-done");
    applyBootPupilPose(1, 1, 0);
  }
}

function revealPage() {
  stopBootLoaderEyes();
  document.documentElement.classList.remove("is-booting");
}

function reportLoads() {
  console.group("[WHO AM D] Three.js 배치 보고");
  console.log("GLB 사용:", loadReport.usedGlb);
  console.log("PNG 폴백:", loadReport.usedPngFallback);
  console.log("실패:", loadReport.failed);
  console.log("메모:", loadReport.notes);
  console.groupEnd();
  if (typeof window !== "undefined") window.__loadReport = loadReport;
}

let sceneApi = null;
let alignApi = null;

function logLayoutCompare() {
  if (!sceneApi || typeof sceneApi.getLayoutCompare !== "function") return;
  const rows = sceneApi.getLayoutCompare();
  console.groupCollapsed("배치 비교 (목표 잉크 vs 실제 투영) 1440×1024");
  for (const r of rows) {
    if (r.missing || !r.target || !r.actual) {
      console.warn(r.name, "없음");
      continue;
    }
    const t = r.target;
    const a = r.actual;
    console.log(
      `${r.name}: 목표 ${t.x.toFixed(1)},${t.y.toFixed(1)} ${t.w.toFixed(1)}×${t.h.toFixed(1)} | 실제 ${a.x.toFixed(1)},${a.y.toFixed(1)} ${a.w.toFixed(1)}×${a.h.toFixed(1)} | Δ ${r.dx.toFixed(1)},${r.dy.toFixed(1)} ${r.dw.toFixed(1)}×${r.dh.toFixed(1)}`
    );
  }
  console.groupEnd();
  if (typeof window !== "undefined") window.__layoutCompare = rows;
}

async function boot() {
  const tBoot = performance.now();
  applyHtmlLayout(0);
  updateTitleScrollSpace(false);

  const canvas = document.getElementById("world3d");
  const sceneEl = document.getElementById("scene");
  try {
    sceneApi = await initScene3d(canvas, sceneEl);
    if (typeof window !== "undefined") window.__sceneApi = sceneApi;

    const overflow = sceneApi.getTitleOverflow?.() || 0;
    document.documentElement.classList.add("canvas-unify");
    applyHtmlLayout(overflow);
    alignSubtitleToTitleInk();
    // 씬 높이·카메라가 overflow 반영된 뒤 리사이즈
    sceneApi.resize();

    alignApi = initAlignMode(sceneApi, {
      setScrollBlocked: (b) => {
        alignScrollBlocked = !!b;
        if (b) cancelSnapAnimation();
      },
    });
    if (typeof window !== "undefined") window.__alignApi = alignApi;

    // 나토리 INSERT → 유튜브 (첫 로드에 포함하지 않음)
    const natoriMusic = initNatoriMusic(sceneApi);
    if (typeof window !== "undefined") window.__natoriMusic = natoriMusic;
    const waterFxUi = initWaterFx(sceneApi);
    if (typeof window !== "undefined") window.__waterFx = waterFxUi;
  } catch (err) {
    console.error("Three.js 초기화 실패", err);
    loadReport.notes.push(`Three 초기화 실패: ${err && err.message}`);
  }

  updateTitleScrollSpace(true);
  revealPage();
  enableScrollSnap();
  const bootMs = performance.now() - tBoot;
  loadReport.notes.push(`페이지 준비(씬 로드 포함) ${bootMs.toFixed(0)}ms`);
  reportLoads();
  logLayoutCompare();
  if (typeof window !== "undefined") {
    window.__bootMs = bootMs;
    window.__measureSubtitleInkGap = measureSubtitleInkGap;
    window.__measureScrollExtents = measureScrollExtents;
    window.__getScrollDebugState = getScrollDebugState;
    window.__clearScrollSnapLog = clearScrollSnapLog;
    window.__alignSubtitleToTitleInk = alignSubtitleToTitleInk;
  }

  requestAnimationFrame(() => {
    const overflow = sceneApi?.getTitleOverflow?.() || 0;
    applyHtmlLayout(overflow);
    alignSubtitleToTitleInk();
    updateTitleScrollSpace(true);
    refreshStartScrollY();
    measureScrollExtents();
    if (sceneApi) sceneApi.resize();
    logLayoutCompare();
    const gap = measureSubtitleInkGap();
    const scroll = measureScrollExtents();
    console.info("[layout] subtitle ink gap", gap);
    console.info("[layout] scroll extents", scroll);
    if (typeof window !== "undefined") {
      window.__layoutInkGap = gap;
      window.__layoutScroll = scroll;
    }
  });
}

function ready(fn) {
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(fn).catch(fn);
  } else {
    fn();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  startBootLoaderEyes();
  ready(boot);
  window.addEventListener("resize", () => {
    const overflow = sceneApi?.getTitleOverflow?.() || 0;
    applyHtmlLayout(overflow);
    alignSubtitleToTitleInk();
    updateTitleScrollSpace(true);
    refreshStartScrollY();
    measureScrollExtents();
    if (sceneApi) sceneApi.resize();
  });
  window.addEventListener(
    "scroll",
    () => {
      if (sceneApi) sceneApi.updateBackgroundPlate();
    },
    { passive: true }
  );
});
