/**
 * 사용자가 정렬 모드에서 「전체 값 복사」로 확정한 원본 스냅샷.
 * 형식: 당시 화면 AABB(외곽 상자) + glbCorrection/회전/깊이.
 * 절대 덮어쓰지 말 것 — 변환·검증용 원본.
 *
 * 주의: 이 AABB를 PNG 슬롯 x/y/w/h 로 재해석하면 안 됨.
 */
export const ALIGN_PRESERVED_VERSION = "aabb-copy-2026-11-02";

/** @type {Record<string, object>} */
export const ALIGN_PRESERVED_OBJECTS = {
  coffee: {
    aabb: { x: 278.898, y: 230.097, w: 190.159, h: 160.48 },
    rotate: 0,
    z: 200,
    glbCorrection: {
      scale: 1.2,
      fit: "cover",
      rotX: -48,
      rotY: 15,
      rotZ: 10,
      offsetX: 0,
      offsetY: 0,
      flattenZ: 0.8,
    },
    materialFix: {
      metalness: 0,
      roughness: 0.45,
      color: [1, 1, 1],
      envMapIntensity: 0.4,
    },
  },
  cucumberNo: {
    aabb: { x: 191.817, y: 85.599, w: 155.665, h: 271.499 },
    rotate: 0,
    z: 400,
    glbCorrection: {
      scale: 1.2,
      fit: "cover",
      rotX: 5,
      rotY: -90,
      rotZ: 32,
      offsetX: 0,
      offsetY: 0,
      flattenZ: 0.85,
    },
  },
  laptop: {
    aabb: { x: 173.013, y: 397.765, w: 187.869, h: 260.01 },
    rotate: 0,
    z: 600,
    glbCorrection: {
      scale: 1.35,
      fit: "cover",
      rotX: -28,
      rotY: 48,
      rotZ: -6,
      offsetX: 0,
      offsetY: 0,
      flattenZ: 0.55,
    },
  },
  laugh: {
    aabb: { x: 44.51, y: 367.848, w: 356.078, h: 218.022 },
    rotate: 0,
    z: 800,
    glbCorrection: {
      scale: 1.25,
      fit: "cover",
      rotX: -4,
      rotY: 0,
      rotZ: -22,
      offsetX: 0,
      offsetY: 0,
      flattenZ: 0.8,
    },
  },
  beer: {
    aabb: { x: 1032.569, y: 295.117, w: 219.92, h: 193.118 },
    rotate: 0,
    z: 1000,
    glbCorrection: {
      scale: 1,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      offsetX: 0,
      offsetY: 0,
      flattenZ: 1,
    },
  },
  mountain: {
    aabb: { x: 216.461, y: 472.429, w: 287.008, h: 220.654 },
    rotate: 0,
    z: 2000,
    glbCorrection: {
      scale: 1.25,
      fit: "cover",
      rotX: -10,
      rotY: 25,
      rotZ: 2,
      offsetX: 0,
      offsetY: 0,
      flattenZ: 0.85,
    },
  },
  bunnyCover: {
    aabb: { x: 918.261, y: 91.809, w: 390.323, h: 343.023 },
    rotate: 0,
    z: 2300,
    glbCorrection: {
      scale: 1.35,
      fit: "cover",
      inkPad: 0.12,
      rotX: 5,
      rotY: -30,
      rotZ: -4,
      offsetX: 0,
      offsetY: 0,
      flattenZ: 0.75,
    },
  },
  hand: {
    aabb: { x: 200.86, y: 256.814, w: 152.28, h: 213.892 },
    rotate: 0,
    z: 2600,
    glbCorrection: {
      scale: 1.5,
      fit: "cover",
      inkPad: 0.15,
      rotX: -8,
      rotY: 35,
      rotZ: 22,
      offsetX: 0,
      offsetY: 0,
      flattenZ: 0.7,
    },
  },
  natori: {
    aabb: { x: 1132.412, y: 344.494, w: 173.37, h: 201.744 },
    rotate: 0,
    z: 2900,
    glbCorrection: {
      scale: 1.2,
      fit: "cover",
      rotX: -2,
      rotY: 0,
      rotZ: 0,
      offsetX: 0,
      offsetY: 0,
      flattenZ: 0.25,
    },
  },
  stoneBook: {
    aabb: { x: 931.669, y: 535.198, w: 238.869, h: 165.605 },
    rotate: -10,
    z: 3200,
    glbCorrection: {
      scale: 1.3,
      fit: "cover",
      rotX: -45,
      rotY: 35,
      rotZ: -5,
      offsetX: 0,
      offsetY: 0,
      flattenZ: 0.75,
    },
  },
  chuchu: {
    aabb: { x: 1072.462, y: 484.981, w: 160.326, h: 252.629 },
    rotate: 0,
    z: 3500,
    glbCorrection: {
      scale: 1.3,
      fit: "cover",
      rotX: 0,
      rotY: -5,
      rotZ: 0,
      offsetX: 0,
      offsetY: 0,
      flattenZ: 0.65,
    },
  },
};

/** 눈 묶음 — 당시 AABB/주석값 (scaleRel=1, move=0) */
export const ALIGN_PRESERVED_EYES = {
  glassAabb: { x: 327.774, y: 234.372, w: 806.4, h: 450.89 },
  scaleRel: 1,
  moveX: 0,
  moveY: 0,
  /** 회전에 대한 별도 기록 없음 — layout GLASS_EYES.glbCorrection 사용 */
  pupilsGroupOrigin: { x: 630.74, y: 438.28 },
  insertLabel: {
    left: 698.576,
    top: 235.075,
    fontSize: 25.64,
    glyphBottomY: 260.715,
  },
  insertTriangle: { x: 710.974, y: 259.437, w: 27.2, h: 14.02 },
};

/**
 * PNG 목표 가이드 슬롯 (AABB 덮어쓰기 이전 compose 값).
 * 가이드·슬롯 표시 전용 — GLB 수동 변환과 분리.
 */
export const PNG_GUIDE_SLOTS = {
  coffee: { x: 269.624, y: 204.184, w: 204.744, h: 192.816, rotate: 0 },
  cucumberNo: { x: 182.4, y: 120.064, w: 175.016, h: 213.544, rotate: 0 },
  laptop: { x: 168.0, y: 430.32, w: 277.584, h: 265.16, rotate: 0 },
  laugh: { x: 56.4, y: 367.264, w: 312.48, h: 230.624, rotate: 0 },
  beer: { x: 1046.4, y: 290.464, w: 225.344, h: 176.216, rotate: 0 },
  mountain: { x: 244.0, y: 487.864, w: 270.488, h: 219.464, rotate: 0 },
  bunnyCover: { x: 971.08, y: 90.048, w: 327.216, h: 313.656, rotate: 0 },
  hand: { x: 172.0, y: 238.696, w: 206.4, h: 236.0, rotate: 0 },
  natori: { x: 1095.2, y: 344.296, w: 235.2, h: 260.8, rotate: 0 },
  stoneBook: {
    x: 922.4,
    y: 502.896,
    w: 242.696,
    h: 245.288,
    rotate: -10,
  },
  chuchu: { x: 1022.4, y: 460.16, w: 261.216, h: 325.592, rotate: 0 },
  glassEyes: { x: 324.0, y: 227.064, w: 806.4, h: 470.4, rotate: 0 },
};
