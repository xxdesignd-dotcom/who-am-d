/**
 * 작업용 정렬 모드 — PNG 가이드(고정) vs GLB 조정(별도).
 * G 토글. 꺼져 있으면 입력·UI·단축키 전부 비활성.
 */

import * as THREE from "three";
import { PNG_GUIDE_SLOTS } from "./alignPreserved.js?v=alignTune7e";
import {
  DESIGN,
  OBJECTS,
  GLASS_EYES,
  PUPILS,
  HTML_LAYOUT,
} from "./layout.js?v=scrFinalDef1";

const DEG = Math.PI / 180;
const OBJECT_NAMES = Object.keys(OBJECTS);

function boardToWorld(x, y, z = 0) {
  return {
    x: x - DESIGN.w / 2,
    y: -(y - DESIGN.h / 2),
    z,
  };
}

function worldAabbToBoardBox(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return { x: 0, y: 0, w: 0, h: 0 };
  return {
    x: box.min.x + DESIGN.w / 2,
    y: DESIGN.h / 2 - box.max.y,
    w: box.max.x - box.min.x,
    h: box.max.y - box.min.y,
  };
}

function deepClone(o) {
  return JSON.parse(JSON.stringify(o));
}

function isTypingTarget(el) {
  if (!el || !el.tagName) return false;
  const t = el.tagName.toLowerCase();
  return t === "input" || t === "textarea" || t === "select" || !!el.isContentEditable;
}

function sceneScale() {
  const scene = document.getElementById("scene");
  const sRect = scene.getBoundingClientRect();
  return { scene, sRect, scale: sRect.width / DESIGN.w || 1 };
}

function clientToBoard(clientX, clientY) {
  const { sRect, scale } = sceneScale();
  return {
    x: (clientX - sRect.left) / scale,
    y: (clientY - sRect.top) / scale,
  };
}

function hitBoardBox(board, box) {
  return (
    board.x >= box.x &&
    board.x <= box.x + box.w &&
    board.y >= box.y &&
    board.y <= box.y + box.h
  );
}

/**
 * @param {object} sceneApi
 * @param {{ setScrollBlocked?: (b:boolean)=>void }} hooks
 */
export function initAlignMode(sceneApi, hooks = {}) {
  const { setScrollBlocked } = hooks;

  const state = {
    enabled: false,
    selected: null,
    dragging: false,
    dragStartBoard: null,
    dragStartEdit: null,
    undoStack: [],
    edits: {},
    initialEdits: null,
    wheelUndoArmed: false,
  };

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  function getWrap(name) {
    if (name === "eyes") return null;
    return (
      sceneApi.sceneBehind?.getObjectByName(name) ||
      sceneApi.sceneFront?.getObjectByName(name) ||
      null
    );
  }

  function getGlass() {
    return (
      sceneApi.sceneBehind?.getObjectByName("glassEyes") ||
      sceneApi.sceneBehind?.getObjectByName("glassEyesPng") ||
      sceneApi.sceneGlass?.getObjectByName("glassEyes") ||
      sceneApi.sceneGlass?.getObjectByName("glassEyesPng") ||
      null
    );
  }

  function getPupils() {
    return sceneApi.getPupilsGroup?.() || null;
  }

  // ---------- fixed PNG guides (never follow GLB) ----------
  function buildGuides() {
    const scene = document.getElementById("scene");
    let layer = document.getElementById("alignGuides");
    if (!layer) {
      layer = document.createElement("div");
      layer.id = "alignGuides";
      layer.className = "align-guides";
      layer.setAttribute("aria-hidden", "true");
      scene.appendChild(layer);
    }
    layer.innerHTML = "";

    for (const [name, cfg] of Object.entries(OBJECTS)) {
      const slot = PNG_GUIDE_SLOTS[name] || cfg;
      const img = document.createElement("img");
      img.className = "align-guide";
      img.dataset.guide = name;
      img.src = cfg.png;
      img.alt = "";
      img.draggable = false;
      img.style.left = `${slot.x}px`;
      img.style.top = `${slot.y}px`;
      img.style.width = `${slot.w}px`;
      img.style.height = `${slot.h}px`;
      if (slot.rotate) img.style.transform = `rotate(${slot.rotate}deg)`;
      layer.appendChild(img);
    }

    const gSlot = PNG_GUIDE_SLOTS.glassEyes || GLASS_EYES;
    const gImg = document.createElement("img");
    gImg.className = "align-guide";
    gImg.dataset.guide = "eyes";
    gImg.src = GLASS_EYES.pngFallback;
    gImg.alt = "";
    gImg.draggable = false;
    gImg.style.left = `${gSlot.x}px`;
    gImg.style.top = `${gSlot.y}px`;
    gImg.style.width = `${gSlot.w}px`;
    gImg.style.height = `${gSlot.h}px`;
    layer.appendChild(gImg);
  }

  function snapshotFromScene() {
    state.edits = {};

    for (const name of OBJECT_NAMES) {
      const cfg = OBJECTS[name];
      const corr = cfg.glbCorrection || {};
      const wrap = getWrap(name);
      const man = cfg.manualAlign || wrap?.userData?.manualAlign || null;
      const box = wrap
        ? worldAabbToBoardBox(wrap)
        : { x: cfg.x, y: cfg.y, w: cfg.w, h: cfg.h };
      const ux = wrap ? wrap.scale.x : man?.uniformScale || corr.scale || 1;
      const flat =
        wrap && Math.abs(ux) > 1e-8
          ? wrap.scale.z / ux
          : man?.flattenZ ?? corr.flattenZ ?? 1;

      if (wrap) {
        wrap.userData.alignName = name;
        wrap.userData.flattenRatio = flat;
      }

      const rotX = man?.rotX ?? corr.rotX ?? 0;
      const rotY = man?.rotY ?? corr.rotY ?? 0;
      const rotZ = man?.rotZ ?? corr.rotZ ?? 0;
      const rotate = man?.rotate ?? cfg.rotate ?? 0;
      const z = man?.z ?? cfg.z;

      state.edits[name] = {
        kind: "object",
        name,
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        z,
        rotX,
        rotY,
        rotZ,
        rotate,
        uniformScale: ux,
        flattenZ: flat,
        png: cfg.png,
        glb: cfg.glb,
        materialFix: cfg.materialFix ? deepClone(cfg.materialFix) : undefined,
      };
    }

    const glass = getGlass();
    const pupils = getPupils();
    const glassBox = glass
      ? worldAabbToBoardBox(glass)
      : { x: GLASS_EYES.x, y: GLASS_EYES.y, w: GLASS_EYES.w, h: GLASS_EYES.h };

    if (glass && Math.abs(glass.scale.x) > 1e-8) {
      glass.userData.flattenRatio = glass.scale.z / glass.scale.x;
    }

    const label = document.querySelector('[data-name="insertLabel"]');
    const tri = document.querySelector('[data-name="insertTriangle"]');

    state.edits.eyes = {
      kind: "eyes",
      name: "eyes",
      x: glassBox.x,
      y: glassBox.y,
      w: glassBox.w,
      h: glassBox.h,
      scaleRel: 1,
      pivotX: glassBox.x + glassBox.w / 2,
      pivotY: glassBox.y + glassBox.h / 2,
      glassZ: GLASS_EYES.z,
      pupilsZ: PUPILS.z,
      glassBase: { ...glassBox },
      glassUniform0: glass ? glass.scale.x : 1,
      pupilsUniform0: pupils ? pupils.scale.x : 1,
      pupilsOrigin0: {
        x: PUPILS.groupOriginX,
        y: PUPILS.groupOriginY,
      },
      // live HTML/layout relatives at snapshot (may already be nudged)
      insert0: {
        glyphX: HTML_LAYOUT.insertLabel.glyphX,
        glyphBottomY: HTML_LAYOUT.insertLabel.glyphBottomY,
        fontSize: HTML_LAYOUT.insertLabel.fontSize,
        letterSpacing: HTML_LAYOUT.insertLabel.letterSpacing,
        z: HTML_LAYOUT.insertLabel.z,
        left: label ? parseFloat(label.style.left) || HTML_LAYOUT.insertLabel.glyphX : HTML_LAYOUT.insertLabel.glyphX,
        top: label
          ? parseFloat(label.style.top) ||
            HTML_LAYOUT.insertLabel.glyphBottomY - HTML_LAYOUT.insertLabel.fontSize
          : HTML_LAYOUT.insertLabel.glyphBottomY - HTML_LAYOUT.insertLabel.fontSize,
      },
      triangle0: {
        x: tri ? parseFloat(tri.style.left) || HTML_LAYOUT.insertTriangle.x : HTML_LAYOUT.insertTriangle.x,
        y: tri ? parseFloat(tri.style.top) || HTML_LAYOUT.insertTriangle.y : HTML_LAYOUT.insertTriangle.y,
        w: tri ? parseFloat(tri.style.width) || HTML_LAYOUT.insertTriangle.w : HTML_LAYOUT.insertTriangle.w,
        h: tri ? parseFloat(tri.style.height) || HTML_LAYOUT.insertTriangle.h : HTML_LAYOUT.insertTriangle.h,
        rotate: HTML_LAYOUT.insertTriangle.rotate || 0,
        z: HTML_LAYOUT.insertTriangle.z,
      },
      // deltas from initial (move only)
      moveX: 0,
      moveY: 0,
    };
  }

  function pushUndo() {
    state.undoStack.push(deepClone(state.edits));
    if (state.undoStack.length > 80) state.undoStack.shift();
  }

  function applyObjectEdit(ed) {
    const wrap = getWrap(ed.name);
    if (!wrap) return;

    const intentCx = ed.x + ed.w / 2;
    const intentCy = ed.y + ed.h / 2;
    const pos = boardToWorld(intentCx, intentCy, ed.z);

    wrap.rotation.order = "XYZ";
    wrap.rotation.x = (ed.rotX || 0) * DEG;
    wrap.rotation.y = (ed.rotY || 0) * DEG;
    wrap.rotation.z = -((ed.rotate || 0) + (ed.rotZ || 0)) * DEG;

    const s = ed.uniformScale;
    const flat = ed.flattenZ ?? wrap.userData.flattenRatio ?? 1;
    wrap.scale.set(s, s, s * flat);
    wrap.position.set(pos.x, pos.y, ed.z);

    wrap.updateMatrixWorld(true);
    const actual = worldAabbToBoardBox(wrap);
    const ax = actual.x + actual.w / 2;
    const ay = actual.y + actual.h / 2;
    wrap.position.x += intentCx - ax;
    wrap.position.y -= intentCy - ay;
    // depth / order unchanged
    wrap.position.z = ed.z;

    wrap.updateMatrixWorld(true);
    const synced = worldAabbToBoardBox(wrap);
    ed.x = synced.x;
    ed.y = synced.y;
    ed.w = synced.w;
    ed.h = synced.h;
  }

  function applyEyesEdit(ed) {
    const glass = getGlass();
    const pupils = getPupils();
    const label = document.querySelector('[data-name="insertLabel"]');
    const tri = document.querySelector('[data-name="insertTriangle"]');
    const s = ed.scaleRel;

    // glass: scale around original center, then move
    const g0 = ed.glassBase;
    const gcx = g0.x + g0.w / 2;
    const gcy = g0.y + g0.h / 2;
    const nw = g0.w * s;
    const nh = g0.h * s;
    const ncx = ed.pivotX + (gcx - ed.pivotX) * s + ed.moveX;
    const ncy = ed.pivotY + (gcy - ed.pivotY) * s + ed.moveY;

    if (glass) {
      const pos = boardToWorld(ncx, ncy, ed.glassZ);
      const fr = glass.userData.flattenRatio ?? 1;
      const us = ed.glassUniform0 * s;
      glass.scale.set(us, us, us * fr);
      glass.position.set(pos.x, pos.y, ed.glassZ);
      glass.updateMatrixWorld(true);
      const actual = worldAabbToBoardBox(glass);
      glass.position.x += ncx - (actual.x + actual.w / 2);
      glass.position.y -= ncy - (actual.y + actual.h / 2);
      glass.position.z = ed.glassZ;
    }

    if (pupils) {
      const ox = ed.pupilsOrigin0.x;
      const oy = ed.pupilsOrigin0.y;
      const nox = ed.pivotX + (ox - ed.pivotX) * s + ed.moveX;
      const noy = ed.pivotY + (oy - ed.pivotY) * s + ed.moveY;
      const pos = boardToWorld(nox, noy, ed.pupilsZ);
      const us = ed.pupilsUniform0 * s;
      pupils.position.set(pos.x, pos.y, ed.pupilsZ);
      pupils.scale.set(us, us, us);
    }

    if (label) {
      const il = ed.insert0;
      // scale position of top-left / font around pivot
      const left = ed.pivotX + (il.left - ed.pivotX) * s + ed.moveX;
      const top = ed.pivotY + (il.top - ed.pivotY) * s + ed.moveY;
      label.style.left = `${left}px`;
      label.style.top = `${top}px`;
      label.style.fontSize = `${il.fontSize * s}px`;
    }

    if (tri) {
      const t0 = ed.triangle0;
      const tcx = t0.x + t0.w / 2;
      const tcy = t0.y + t0.h / 2;
      const tncx = ed.pivotX + (tcx - ed.pivotX) * s + ed.moveX;
      const tncy = ed.pivotY + (tcy - ed.pivotY) * s + ed.moveY;
      const tw = t0.w * s;
      const th = t0.h * s;
      tri.style.left = `${tncx - tw / 2}px`;
      tri.style.top = `${tncy - th / 2}px`;
      tri.style.width = `${tw}px`;
      tri.style.height = `${th}px`;
    }

    if (glass) {
      const b = worldAabbToBoardBox(glass);
      ed.x = b.x;
      ed.y = b.y;
      ed.w = b.w;
      ed.h = b.h;
    } else {
      ed.x = ncx - nw / 2;
      ed.y = ncy - nh / 2;
      ed.w = nw;
      ed.h = nh;
    }
  }

  function applyEdit(name) {
    const ed = state.edits[name];
    if (!ed) return;
    if (ed.kind === "eyes") applyEyesEdit(ed);
    else applyObjectEdit(ed);
    updateSelectionOverlay();
    refreshPanel();
  }

  function applyAll() {
    for (const name of OBJECT_NAMES) applyEdit(name);
    applyEdit("eyes");
  }

  // ---------- UI ----------
  function ensurePanel() {
    let panel = document.getElementById("alignPanel");
    if (panel) return panel;
    panel = document.createElement("aside");
    panel.id = "alignPanel";
    panel.className = "align-panel";
    panel.innerHTML = `
      <h2>정렬 모드</h2>
      <p class="align-panel__hint">G 토글 · PNG 가이드 고정 · GLB만 조정</p>
      <p class="align-panel__sel" id="alignSelName">선택 없음</p>
      <div class="align-panel__grid" id="alignFields"></div>
      <div class="align-panel__actions">
        <button type="button" id="alignUndo">실행 취소</button>
        <button type="button" id="alignResetSel">선택 항목 초기화</button>
        <button type="button" id="alignCopyAll">전체 값 복사</button>
      </div>
      <textarea id="alignCopyOut" class="align-panel__out" readonly rows="10" hidden></textarea>
      <p class="align-panel__status" id="alignStatus" hidden></p>
    `;
    document.body.appendChild(panel);

    panel.querySelector("#alignUndo").addEventListener("click", () => {
      if (!state.enabled) return;
      const prev = state.undoStack.pop();
      if (!prev) return;
      state.edits = prev;
      applyAll();
      setStatus("실행 취소");
    });
    panel.querySelector("#alignResetSel").addEventListener("click", () => {
      if (!state.enabled || !state.selected || !state.initialEdits) return;
      pushUndo();
      state.edits[state.selected] = deepClone(state.initialEdits[state.selected]);
      applyEdit(state.selected);
      setStatus(`${state.selected} 초기화`);
    });
    panel.querySelector("#alignCopyAll").addEventListener("click", () => {
      if (!state.enabled) return;
      copyAllValues();
    });
    return panel;
  }

  function setStatus(msg) {
    const el = document.getElementById("alignStatus");
    if (!el) return;
    el.hidden = false;
    el.textContent = msg;
    clearTimeout(setStatus._t);
    setStatus._t = setTimeout(() => {
      el.hidden = true;
    }, 1800);
  }

  function refreshPanel() {
    const nameEl = document.getElementById("alignSelName");
    const fields = document.getElementById("alignFields");
    if (!nameEl || !fields) return;

    const name = state.selected;
    if (!name || !state.edits[name]) {
      nameEl.textContent = "선택 없음";
      fields.innerHTML = "";
      return;
    }

    const ed = state.edits[name];
    nameEl.textContent =
      name === "eyes" ? "눈 묶음 (유리·동공·INSERT)" : name;

    const rows =
      ed.kind === "eyes"
        ? [
            ["x", "X"],
            ["y", "Y"],
            ["w", "W"],
            ["h", "H"],
            ["scaleRel", "Scale"],
          ]
        : [
            ["x", "X"],
            ["y", "Y"],
            ["w", "W"],
            ["h", "H"],
            ["rotX", "rotX°"],
            ["rotY", "rotY°"],
            ["rotZ", "rotZ°"],
            ["uniformScale", "Scale"],
          ];

    fields.innerHTML = rows
      .map(([key, label]) => {
        const val = Number(ed[key]);
        const step = key.startsWith("rot") ? "1" : "0.1";
        return `<label class="align-field"><span>${label}</span>
          <input type="number" data-key="${key}" step="${step}" value="${val.toFixed(3)}" /></label>`;
      })
      .join("");

    fields.querySelectorAll("input").forEach((input) => {
      input.addEventListener("change", () => onFieldChange(input));
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          input.blur();
        }
      });
    });
  }

  function onFieldChange(input) {
    if (!state.enabled || !state.selected) return;
    pushUndo();
    const key = input.dataset.key;
    const ed = state.edits[state.selected];
    const v = Number(input.value);
    if (!Number.isFinite(v)) return;

    if (ed.kind === "eyes") {
      if (key === "scaleRel") {
        ed.scaleRel = Math.max(0.05, v);
      } else if (key === "x") {
        const ocx = ed.x + ed.w / 2;
        ed.moveX += v + ed.w / 2 - ocx;
      } else if (key === "y") {
        const ocy = ed.y + ed.h / 2;
        ed.moveY += v + ed.h / 2 - ocy;
      } else if (key === "w") {
        const factor = v / Math.max(ed.w, 1e-6);
        ed.scaleRel = Math.max(0.05, ed.scaleRel * factor);
      } else if (key === "h") {
        const factor = v / Math.max(ed.h, 1e-6);
        ed.scaleRel = Math.max(0.05, ed.scaleRel * factor);
      }
    } else {
      if (key === "uniformScale") {
        const cx = ed.x + ed.w / 2;
        const cy = ed.y + ed.h / 2;
        ed.uniformScale = Math.max(1e-4, v);
        applyObjectEdit(ed);
        // keep center
        const ax = ed.x + ed.w / 2;
        const ay = ed.y + ed.h / 2;
        ed.x += cx - ax;
        ed.y += cy - ay;
        applyObjectEdit(ed);
        updateSelectionOverlay();
        refreshPanel();
        return;
      }
      if (key === "w" || key === "h") {
        const cx = ed.x + ed.w / 2;
        const cy = ed.y + ed.h / 2;
        const factor =
          key === "w" ? v / Math.max(ed.w, 1e-6) : v / Math.max(ed.h, 1e-6);
        ed.uniformScale = Math.max(1e-4, ed.uniformScale * factor);
        applyObjectEdit(ed);
        const ax = ed.x + ed.w / 2;
        const ay = ed.y + ed.h / 2;
        ed.x += cx - ax;
        ed.y += cy - ay;
        applyObjectEdit(ed);
        updateSelectionOverlay();
        refreshPanel();
        return;
      }
      if (key === "x" || key === "y") {
        ed[key] = v;
      } else {
        ed[key] = v;
      }
    }
    applyEdit(state.selected);
  }

  function updateSelectionOverlay() {
    let box = document.getElementById("alignSelBox");
    if (!box) {
      box = document.createElement("div");
      box.id = "alignSelBox";
      box.className = "align-sel-box";
      document.getElementById("scene")?.appendChild(box);
    }
    if (!state.enabled || !state.selected || !state.edits[state.selected]) {
      box.hidden = true;
      return;
    }
    const ed = state.edits[state.selected];
    box.hidden = false;
    box.style.left = `${ed.x}px`;
    box.style.top = `${ed.y}px`;
    box.style.width = `${ed.w}px`;
    box.style.height = `${ed.h}px`;
  }

  // ---------- pick ----------
  function pickObject(clientX, clientY) {
    // HTML insert / triangle → eyes
    const t = document.elementFromPoint(clientX, clientY);
    if (t?.closest?.('[data-name="insertLabel"], [data-name="insertTriangle"]')) {
      return "eyes";
    }

    const canvas = sceneApi.renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, sceneApi.camera);

    const roots = [];
    for (const name of OBJECT_NAMES) {
      const w = getWrap(name);
      if (w) roots.push(w);
    }
    const glass = getGlass();
    const pupils = getPupils();
    if (glass) roots.push(glass);
    if (pupils) roots.push(pupils);

    const hits = raycaster.intersectObjects(roots, true);
    if (hits.length) {
      let obj = hits[0].object;
      while (obj) {
        if (obj.userData?.alignName) return obj.userData.alignName;
        if (obj.name === "glassEyes" || obj.name === "glassEyesPng") return "eyes";
        if (obj.name === "pupilsGroup" || obj.name === "pupilLeft" || obj.name === "pupilRight")
          return "eyes";
        if (OBJECT_NAMES.includes(obj.name)) return obj.name;
        obj = obj.parent;
      }
    }

    // AABB fallback — smallest containing box
    const board = clientToBoard(clientX, clientY);
    let best = null;
    let bestArea = Infinity;
    for (const name of [...OBJECT_NAMES, "eyes"]) {
      const ed = state.edits[name];
      if (!ed) continue;
      if (hitBoardBox(board, ed)) {
        const area = ed.w * ed.h;
        if (area < bestArea) {
          bestArea = area;
          best = name;
        }
      }
    }
    return best;
  }

  function select(name) {
    state.selected = name;
    refreshPanel();
    updateSelectionOverlay();
  }

  function scaleSelected(factor) {
    const name = state.selected;
    if (!name) return;
    const ed = state.edits[name];
    if (ed.kind === "eyes") {
      ed.scaleRel = Math.max(0.05, ed.scaleRel * factor);
      applyEdit(name);
      return;
    }
    const cx = ed.x + ed.w / 2;
    const cy = ed.y + ed.h / 2;
    ed.uniformScale = Math.max(1e-4, ed.uniformScale * factor);
    applyObjectEdit(ed);
    const ax = ed.x + ed.w / 2;
    const ay = ed.y + ed.h / 2;
    ed.x += cx - ax;
    ed.y += cy - ay;
    applyObjectEdit(ed);
    updateSelectionOverlay();
    refreshPanel();
  }

  function rotateSelected(axis, deg) {
    const name = state.selected;
    if (!name || name === "eyes") return;
    const ed = state.edits[name];
    const cx = ed.x + ed.w / 2;
    const cy = ed.y + ed.h / 2;
    ed[axis] = (ed[axis] || 0) + deg;
    applyObjectEdit(ed);
    const ax = ed.x + ed.w / 2;
    const ay = ed.y + ed.h / 2;
    ed.x += cx - ax;
    ed.y += cy - ay;
    applyObjectEdit(ed);
    updateSelectionOverlay();
    refreshPanel();
  }

  function formatCopyText() {
    const lines = [];
    lines.push("// ===== align-mode manualAlign (layout.js 붙여넣기용) =====");
    lines.push("// PNG 슬롯(x/y/w/h)은 건드리지 말고 manualAlign 만 갱신");
    lines.push("");
    for (const name of OBJECT_NAMES) {
      const ed = state.edits[name];
      const cx = ed.x + ed.w / 2;
      const cy = ed.y + ed.h / 2;
      lines.push(`// ${name}`);
      lines.push(`manualAlign: {`);
      lines.push(`  cx: ${Number(cx.toFixed(3))},`);
      lines.push(`  cy: ${Number(cy.toFixed(3))},`);
      lines.push(`  z: ${ed.z},`);
      lines.push(`  rotX: ${Number(ed.rotX.toFixed(3))},`);
      lines.push(`  rotY: ${Number(ed.rotY.toFixed(3))},`);
      lines.push(`  rotZ: ${Number(ed.rotZ.toFixed(3))},`);
      lines.push(`  rotate: ${ed.rotate || 0},`);
      lines.push(`  uniformScale: ${Number(ed.uniformScale.toFixed(6))},`);
      lines.push(`  flattenZ: ${Number((ed.flattenZ ?? 1).toFixed(4))},`);
      lines.push(`},`);
      lines.push("");
    }

    const eyes = state.edits.eyes;
    const s = eyes.scaleRel;
    const g0 = eyes.glassBase;
    const gcx = g0.x + g0.w / 2;
    const gcy = g0.y + g0.h / 2;
    const ncx = eyes.pivotX + (gcx - eyes.pivotX) * s + eyes.moveX;
    const ncy = eyes.pivotY + (gcy - eyes.pivotY) * s + eyes.moveY;
    const glass = getGlass();
    const glassScale = glass ? glass.scale.x : eyes.glassUniform0 * s;
    const glassFlat =
      glass && Math.abs(glass.scale.x) > 1e-8
        ? glass.scale.z / glass.scale.x
        : GLASS_EYES.glbCorrection?.flattenZ ?? 1;

    lines.push("// GLASS_EYES.manualAlign");
    lines.push(`manualAlign: {`);
    lines.push(`  cx: ${Number(ncx.toFixed(3))},`);
    lines.push(`  cy: ${Number(ncy.toFixed(3))},`);
    lines.push(`  z: ${eyes.glassZ},`);
    lines.push(`  rotX: ${GLASS_EYES.glbCorrection?.rotX ?? 0},`);
    lines.push(`  rotY: ${GLASS_EYES.glbCorrection?.rotY ?? 0},`);
    lines.push(`  rotZ: ${GLASS_EYES.glbCorrection?.rotZ ?? 0},`);
    lines.push(`  rotate: ${GLASS_EYES.rotate || 0},`);
    lines.push(`  uniformScale: ${Number(glassScale.toFixed(6))},`);
    lines.push(`  flattenZ: ${Number(glassFlat.toFixed(6))},`);
    lines.push(`},`);
    lines.push("");

    const il = eyes.insert0;
    const ileft = eyes.pivotX + (il.left - eyes.pivotX) * s + eyes.moveX;
    const itop = eyes.pivotY + (il.top - eyes.pivotY) * s + eyes.moveY;
    const ifont = il.fontSize * s;
    const t0 = eyes.triangle0;
    const tcx = t0.x + t0.w / 2;
    const tcy = t0.y + t0.h / 2;
    const tncx = eyes.pivotX + (tcx - eyes.pivotX) * s + eyes.moveX;
    const tncy = eyes.pivotY + (tcy - eyes.pivotY) * s + eyes.moveY;
    const tw = t0.w * s;
    const th = t0.h * s;
    const pox = eyes.pivotX + (eyes.pupilsOrigin0.x - eyes.pivotX) * s + eyes.moveX;
    const poy = eyes.pivotY + (eyes.pupilsOrigin0.y - eyes.pivotY) * s + eyes.moveY;

    lines.push(`// PUPILS.groupOriginX/Y: ${Number(pox.toFixed(3))}, ${Number(poy.toFixed(3))}`);
    lines.push("// HTML_LAYOUT.insertLabel (manualLocked)");
    lines.push(`// glyphX: ${ileft.toFixed(3)}, top: ${itop.toFixed(3)}, fontSize: ${ifont.toFixed(3)}, glyphBottomY: ${(itop + ifont).toFixed(3)}`);
    lines.push("// HTML_LAYOUT.insertTriangle (manualLocked)");
    lines.push(
      `// x/y/w/h: ${Number((tncx - tw / 2).toFixed(3))}, ${Number((tncy - th / 2).toFixed(3))}, ${Number(tw.toFixed(3))}, ${Number(th.toFixed(3))}`
    );
    return lines.join("\n");
  }

  async function copyAllValues() {
    const text = formatCopyText();
    const out = document.getElementById("alignCopyOut");
    try {
      await navigator.clipboard.writeText(text);
      if (out) {
        out.hidden = false;
        out.value = text;
      }
      setStatus("전체 값 복사됨");
    } catch {
      if (out) {
        out.hidden = false;
        out.value = text;
        out.focus();
        out.select();
      }
      setStatus("클립보드 실패 — 텍스트창에서 복사하세요");
    }
  }

  // ---------- events ----------
  function onPointerDown(e) {
    if (!state.enabled) return;
    if (e.button !== 0) return;
    if (e.target.closest?.("#alignPanel, #alignToggle")) return;

    const name = pickObject(e.clientX, e.clientY);
    select(name);
    if (!state.selected) return;

    pushUndo();
    state.dragging = true;
    state.dragStartBoard = clientToBoard(e.clientX, e.clientY);
    state.dragStartEdit = deepClone(state.edits[state.selected]);
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (!state.enabled || !state.dragging || !state.selected) return;
    const board = clientToBoard(e.clientX, e.clientY);
    const dx = board.x - state.dragStartBoard.x;
    const dy = board.y - state.dragStartBoard.y;

    state.edits[state.selected] = deepClone(state.dragStartEdit);
    const ed = state.edits[state.selected];
    if (ed.kind === "eyes") {
      ed.moveX += dx;
      ed.moveY += dy;
    } else {
      ed.x += dx;
      ed.y += dy;
    }
    applyEdit(state.selected);
    e.preventDefault();
  }

  function onPointerUp() {
    state.dragging = false;
  }

  function onWheel(e) {
    if (!state.enabled || !state.selected) return;
    const ed = state.edits[state.selected];
    if (!ed) return;
    const board = clientToBoard(e.clientX, e.clientY);
    if (!hitBoardBox(board, ed)) return;

    e.preventDefault();
    e.stopPropagation();
    setScrollBlocked?.(true);
    clearTimeout(onWheel._t);
    onWheel._t = setTimeout(() => setScrollBlocked?.(false), 150);

    if (!state.wheelUndoArmed) {
      pushUndo();
      state.wheelUndoArmed = true;
      setTimeout(() => {
        state.wheelUndoArmed = false;
      }, 450);
    }
    scaleSelected(e.deltaY > 0 ? 0.97 : 1.03);
  }

  function onKeyDown(e) {
    if (isTypingTarget(e.target)) return;

    if (e.key === "g" || e.key === "G") {
      e.preventDefault();
      setEnabled(!state.enabled);
      return;
    }

    if (!state.enabled || !state.selected) return;

    const step = e.shiftKey ? 10 : 1;
    const k = e.key.toLowerCase();
    if (state.selected === "eyes" && "qewsad".includes(k)) return;

    const map = {
      q: ["rotZ", -step],
      e: ["rotZ", step],
      w: ["rotX", -step],
      s: ["rotX", step],
      a: ["rotY", -step],
      d: ["rotY", step],
    };
    const hit = map[k];
    if (!hit) return;
    pushUndo();
    rotateSelected(hit[0], hit[1]);
    e.preventDefault();
  }

  function setEnabled(on) {
    state.enabled = on;
    document.documentElement.classList.toggle("align-mode-on", on);
    const panel = ensurePanel();
    panel.hidden = !on;

    if (on) {
      snapshotFromScene();
      state.initialEdits = deepClone(state.edits);
      state.undoStack = [];
      refreshPanel();
      updateSelectionOverlay();
    } else {
      select(null);
      state.dragging = false;
      setScrollBlocked?.(false);
      const box = document.getElementById("alignSelBox");
      if (box) box.hidden = true;
    }

    const btn = document.getElementById("alignToggle");
    if (btn) {
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.textContent = on ? "정렬 ON (G)" : "정렬 OFF (G)";
    }
  }

  function ensureToggle() {
    let btn = document.getElementById("alignToggle");
    if (btn) return btn;
    btn = document.createElement("button");
    btn.type = "button";
    btn.id = "alignToggle";
    btn.className = "align-toggle";
    btn.textContent = "정렬 OFF (G)";
    btn.setAttribute("aria-pressed", "false");
    btn.addEventListener("click", () => setEnabled(!state.enabled));
    document.body.appendChild(btn);
    return btn;
  }

  buildGuides();
  ensureToggle();
  ensurePanel();
  document.getElementById("alignPanel").hidden = true;

  window.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("wheel", onWheel, { passive: false, capture: true });
  window.addEventListener("keydown", onKeyDown);

  return {
    setEnabled,
    isEnabled: () => state.enabled,
    getEdits: () => state.edits,
  };
}
