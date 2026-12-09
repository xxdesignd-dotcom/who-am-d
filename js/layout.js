/**
 * WHO AM D — 배치·보정값 모음
 *
 * 단위: 1440×1024 작업판 좌표 (왼쪽 위 원점, Y 아래 방향).
 *
 * 기준 백업: backup/pre-threejs-20261102-0459/js/main.js
 *   (GLB 교체 전 PNG 배치가 정상인 마지막 코드)
 *   COMPOSE_SCALE 0.8 · origin top-center · COMPOSE_SHIFT_Y 30
 *   NUDGE(화면 px): laugh X −50, mountain Y −45, stone-book Y −35·rotate −10,
 *                   eyes/insert/pupils Y −25
 *   아래 x/y/w/h 는 위 변환·너지가 이미 반영된 최종 화면 박스.
 *
 * z = Three 월드 앞뒤 거리(클수록 카메라에 가까움). PNG z-index 순서 유지:
 *   유리 뒤: coffee → cucumberNo → laptop → laugh → beer → pupils
 *   유리
 *   유리 앞: mountain → bunnyCover → hand → natori → stoneBook → chuchu
 */

export const DESIGN = {
  /** 작업판 가로 */
  w: 1440,
  /** 작업판 세로 */
  h: 1024,
};

/** 스크롤: 위쪽 여백에서 손 떼면 시작 위치로 튕김 */
export const SCROLL = {
  /**
   * 위쪽 복귀 시작: "decel" = |deltaY| 첫 감소(손 뗌/관성 시작)에 즉시.
   * idle 경로(snapIdleMs)는 위쪽 구간에서 사용 안 함.
   */
  snapStartOn: "decel",
  /** 아래쪽 등 idle 폴백용(ms) — 위쪽 decel 모드에선 미사용 */
  snapIdleMs: 80,
  /** 위쪽 복귀 길이(ms) */
  snapDurationMs: 180,
  /** 복귀 이징: outQuart = 처음 빠르게 끝에서 딱 */
  snapEase: "outQuart",
  /**
   * 복귀 직후 관성 재발동 차단(ms).
   * 트랙패드 잔여 휠이 rubber→decel→snap을 반복하던 원인 — snapEnd에 다시 무장.
   */
  snapHoldMs: 400,
  /** 위쪽 오버스크롤: 끈 거리 대비 실제 이동 배율 (클수록 덜 무거움) */
  rubberBand: 0.6,
  /** 아래 한계: artboard = 작업판 바닥(design-h)이 화면 바닥에 닿는 곳 */
  bottomLimit: "artboard",
  /**
   * 화면이 맨 위에 붙은 직후(snapEnd) 동공만 통통.
   * 곡선 = dragWaitHop.sampleDragWaitCycle (유리·화면 고정).
   */
  landHop: {
    /** 착지 후 동공 튐 — 끔(화면은 위로 한 번 붙기만). 켜면 아래 값 사용 */
    enabled: false,
    /** 평소 시선에도 유리 천장 제한 적용(8a677c2에서 추가) — 끔: 이전 시선 동작으로 */
    ceilingLookClamp: false,
    hops: 1,
    /** 튐별 높이·찌부 배율 (감쇠) */
    scales: [1],
    liftMul: 0.9,
    /**
     * 천장 찌부 — CHUCHU_BELLY.pupilWiden과 같은 체계.
     * 넘침÷(동공R×ref)로 amount. null이면 belly.pupilWiden.
     * ceilingPad: 유리 안쪽 여유(wallInset에 가산) — 외곽선·오목부 밖으로 안 나가게.
     */
    ceilingWiden: null,
    ceilingSquishRef: 0.45,
    ceilingPad: 8,
  },
};

/**
 * HTML 글자 — Three 캔버스 밖.
 * title은 예전처럼 compose 축소 없음.
 * subtitle / insert는 예전 compose·insert 축소가 반영된 최종값.
 * INSERT는 유리·동공과 같은 눈 묶음(NUDGE_EYES_INSERT_Y −25 반영).
 */
export const HTML_LAYOUT = {
  title: {
    /** WHO AM D — 박스 왼쪽 */
    x: -47,
    /** 박스 위쪽(글자 맞춤 전 초기값, 부팅 시 잉크 정렬로 보정) */
    boxY: -107.42,
    /** 박스 너비 */
    w: 1575.77,
    /** 글자 크기(px) */
    fontSize: 305.05,
    /** 자간(em) */
    letterSpacing: -0.11,
    /** 글리프 하단이 맞춰질 작업판 Y */
    glyphBottomY: 164,
    /** HTML 레이어용(Three z와 별개) */
    z: 1,
  },

  subtitle: {
    /** EYE DARE YOU — 글리프 왼쪽(최종 화면) */
    glyphX: 512.712,
    /**
     * 레거시 글리프 위쪽(보드). 실제 배치는 inkGapFromTitleBottom 우선:
     * WHO AM D 잉크 하단 ↔ EYE DARE YOU 잉크 상단 간격(보드 px).
     */
    glyphY: 176,
    /**
     * 타이틀 잉크 하단 기준 간격(보드 px).
     * 절반(10)에서 조금 더 위로.
     */
    inkGapFromTitleBottom: 6,
    /** 글자 크기(최종, 예전 81.53×0.8) */
    fontSize: 65.224,
    /** 자간(em) */
    letterSpacing: -0.06,
    /** HTML 레이어용 */
    z: 2,
  },

  insertLabel: {
    /** 표시 문구 (드래그 기능은 아직 없음) */
    text: "DRAG & INSERT",
    /** INSERT — 눈 묶음(유리·동공과 동일 NUDGE) */
    glyphX: 698.576,
    /**
     * 가로 중심(기존 INSERT≈삼각형 중심). 문구가 길어도 이 축 기준 translateX(-50%).
     * 삼각형 중심: 710.974 + 27.2/2
     */
    centerX: 724.574,
    /** 글리프 하단 Y */
    glyphBottomY: 246.715,
    /** 수동 정렬 고정 — 잉크 재정렬 금지 */
    manualLocked: true,
    /** 고정 top (glyphBottomY - fontSize와 동일 기준) */
    top: 221.075, // EYE DARE YOU 바로 아래로 14 올림 (아래 여백 확보)
    /** 글자 크기(최종) */
    fontSize: 25.64,
    /** 자간(em) */
    letterSpacing: 0,
    /** HTML 레이어용 */
    z: 18,
  },

  insertTriangle: {
    /** 삼각형 PNG — 왼쪽 */
    x: 710.974,
    /** 위쪽(눈 묶음) */
    y: 245.437,
    /** 수동 정렬 고정 */
    manualLocked: true,
    /** 너비(최종) */
    w: 27.2,
    /** 높이(최종) */
    h: 14.02,
    /** 추가 회전(도). PNG 자체 기울기는 다시 넣지 않음 */
    rotate: 0,
    /** HTML 레이어용 */
    z: 18,
    /** 이미지 경로 */
    src: "assets/insert.png",
  },
};

/**
 * DRAG & INSERT + ▼ 3D 배지 (HTML 대체).
 *
 * 측정 2026-12-06 · 창 1701×954 · titleOverflow≈53.33:
 *   EYE DARE YOU 잉크 하단 (sceneY) 271.80 → design boardY 218.47
 *   DRAG & INSERT 잉크 상단 (sceneY) 279.52 → design boardY 226.19
 *   간격 measuredGapBoardPx = 7.72 (css 9.12 / sceneScale 1.182)
 *   HTML 묶음(글자상단↔▼하단) 중심 design ≈ 243.10
 *   절반 간격만큼 아래로: boardY = 243.10 + 7.72/2 = 246.96 ≈ 247.0
 * 가로 중심 centerX = insertLabel.centerX 724.574 유지.
 */
export const INSERT_BADGE = {
  /** 움직임: "alarm"(좌우 흔들+톡 튐, 쉬었다 반복) / "float"(다른 오브젝트처럼 둥실) */
  motion: "alarm",
  /** 동공 통통 곡선 재사용: hops 번 튀고 gapSec 쉼. liftMul·squashMul로 글자 크기에 맞춤 */
  alarm: { hops: 2, gapSec: 2.2, liftMul: 0.55, squashMul: 0.8, hangKeep: 0.3, /** 튐별 높이 배율 — 첫 튐 지금 높이, 두 번째 낮게 */ hopScales: [1, 0.45] },
  enabled: true,
  /** 가로 중심 — HTML insertLabel.centerX 유지 */
  centerX: 724.574,
  /**
   * 배지 평면 중심 boardY (Three design, overflow 미포함).
   * HTML 묶음 중심 243.10 + gap/2 3.86 → 247.0
   */
  boardY: 247.0,
  /** EYE 잉크 하단 ↔ DRAG&INSERT 잉크 상단 (board px) */
  measuredGapBoardPx: 7.72,
  /** 유리(1600)보다 앞, 앞쪽 오브제(2000+)보다 뒤 */
  z: 1700,
  color: "#111",
  fadeSec: 0.2,
  padPx: 8,
  triGapPx: 6,
};

/**
 * Three.js 오브젝트 공통 배치.
 * x/y/w/h = Figma→compose/nudge 반영된 화면 박스(회전 포함 외접).
 * GLB는 이 상자에 contain 맞춤(가로·세로 중 하나 딱 맞음, 중심=상자 중심).
 * glbCorrection.scale은 미세 배율만(기본 1, 짐작 보정 금지).
 */
export const OBJECTS = {
  coffee: {
    /**
     * 커피 — 유리 뒤.
     * 백업 LAYOUT 157.03,217.73,255.93,241.02 → compose 최종.
     * PNG: 림 타원·커피면 보임 → 위에서 비스듬히 내려다본 고각.
     */
    x: 269.624,
    y: 204.184,
    w: 204.744,
    h: 192.816,
    rotate: 0,
    z: 200,
    png: "assets/coffee.png",
    glb: "assets/models/coffee.glb?v=coffee-geom2",
    glbCorrection: {
      scale: 1.2,
      fit: "cover",
      /**
       * PNG처럼 비스듬히 내려다본 각도(옆면·림·커피 살짝).
       * rotX≈85는 윗면 풀샷 → 55로 옆면 비중을 PNG에 맞춤.
       */
      rotX: 55,
      rotY: -8,
      rotZ: 5,
      offsetX: 0,
      offsetY: 0,
      /** 원본 모델 비율 복구 — 배치용 Z 납작 보정 제거 */
      flattenZ: 1,
    },
    /** GLB 원본 재질 유지 — materialFix 없음. 흰 실루엣은 조명/환경맵으로 조절. */
    preserveGlbMaterials: true,
    manualAlign: {
      cx: 370.996,
      cy: 303.786,
      z: 200,
      rotX: 55,
      rotY: -8,
      rotZ: 5,
      rotate: 0,
      uniformScale: 81.612797,
      flattenZ: 1,
    },
  },

  cucumberNo: {
    /**
     * 오이 — 유리 뒤.
     * 백업 LAYOUT 48,112.58,218.77,266.93 → compose 최종.
     * PNG: 금지 링 정면 원. GLB 링 법선≈+X → rotY -90.
     */
    x: 182.4,
    y: 120.064,
    w: 175.016,
    h: 213.544,
    rotate: 0,
    z: 400,
    png: "assets/cucumber-no.png",
    glb: "assets/models/cucumber-no.glb",
    glbCorrection: {
      scale: 1.2,
      fit: "cover",
      rotX: 5,
      rotY: -90,
      /** 반시계 20°: 오이 끝 위쪽 — 32 → 12 */
      rotZ: 12,
      offsetX: 0,
      offsetY: 0,
      /** 원본 모델 비율 복구 — 배치용 Z 납작 보정 제거 */
      flattenZ: 1,
    },
    manualAlign: {
      /** 왼쪽 20px 유지 + 아래로 30px (손과 겹침) */
      cx: 249.6495,
      cy: 251.3485,
      z: 400,
      rotX: 5,
      rotY: -90,
      rotZ: 12,
      rotate: 0,
      uniformScale: 218.164364,
      flattenZ: 1,
    },
  },

  laptop: {
    /**
     * 노트북 — 유리 뒤.
     * 백업 LAYOUT 30,500.4,346.98,331.45 → compose 최종.
     * PNG: 옆·약간 위, 뚜껑 뒷면 왼쪽.
     */
    x: 168.0,
    y: 430.32,
    w: 277.584,
    h: 265.16,
    rotate: 0,
    z: 600,
    png: "assets/laptop.png",
    glb: "assets/models/laptop.glb",
    glbCorrection: {
      scale: 1.35,
      fit: "cover",
      rotX: -28,
      rotY: 48,
      rotZ: -6,
      offsetX: 0,
      offsetY: 0,
      /** 원본 모델 비율 복구 — 배치용 Z 납작 보정 제거 */
      flattenZ: 1,
    },
  },

  laugh: {
    /**
     * ㅋㅋ — 유리 뒤.
     * 백업 LAYOUT −47,421.58 + laugh X nudge → compose 최종.
     * PNG: 정면 젤리, 살짝 위, 시계 반대 대각.
     */
    x: 56.4,
    /** 아래로 20px */
    y: 387.264,
    w: 312.48,
    h: 230.624,
    rotate: 0,
    z: 800,
    png: "assets/laugh.png",
    glb: "assets/models/laugh.glb",
    glbCorrection: {
      scale: 1.25,
      fit: "cover",
      rotX: -4,
      rotY: 0,
      rotZ: -22,
      offsetX: 0,
      offsetY: 0,
      /** 원본 모델 비율 복구 — 배치용 Z 납작 보정 제거 */
      flattenZ: 1,
    },
  },

  beer: {
    /** 맥주 — 유리 뒤. 백업 1128,325.58 → compose 최종. GLB 없으면 PNG */
    x: 1126.4,
    y: 310.464,
    w: 225.344,
    h: 176.216,
    rotate: 0,
    z: 1000,
    png: "assets/beer.png",
    /** 디스크에 beer.glb 없음 — PNG만 사용 (404 방지) */
    glb: null,
    glbCorrection: {
      scale: 1,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      offsetX: 0,
      offsetY: 0,
      flattenZ: 1,
    },
    /** natori 뒤 걸침 유지 + 왼쪽 40px */
    manualBoardBox: { x: 1112.569, y: 310.117, w: 219.92, h: 193.118 },
  },

  mountain: {
    /**
     * 산 — 유리 앞.
     * 백업 125,628.58 + mountain Y nudge → compose 최종.
     * PNG: 결정체 정면·살짝 옆.
     */
    x: 244.0,
    y: 487.864,
    w: 270.488,
    h: 219.464,
    rotate: 0,
    z: 2000,
    png: "assets/mountain.png",
    glb: "assets/models/mountain.glb",
    glbCorrection: {
      scale: 1.25,
      fit: "cover",
      rotX: -10,
      rotY: 25,
      rotZ: 2,
      offsetX: 0,
      offsetY: 0,
      /** 원본 모델 비율 복구 — 배치용 Z 납작 보정 제거 */
      flattenZ: 1,
    },
    manualAlign: {
      cx: 359.965,
      cy: 582.756,
      z: 2000,
      rotX: -10,
      rotY: 25,
      rotZ: 2,
      rotate: 0,
      uniformScale: 128.233897,
      flattenZ: 1,
    },
  },

  bunnyCover: {
    /**
     * 토끼 모자 — 유리 앞.
     * 기존 layout 값 유지(사용자 지정).
     * PNG: 눈높이·약간 아래, 왼쪽으로 기운 3/4.
     */
    x: 971.08,
    y: 90.048,
    w: 327.216,
    h: 313.656,
    rotate: 0,
    z: 2300,
    png: "assets/bunny-cover.png",
    glb: "assets/models/bunny-cover.glb",
    glbCorrection: {
      /** AABB≫실루엣 — cover + 약간 키움 */
      scale: 1.35,
      fit: "cover",
      inkPad: 0.12,
      rotX: 5,
      rotY: -30,
      /** 시계 방향 +8°: 6 → 14 */
      rotZ: 14,
      offsetX: 0,
      offsetY: 0,
      /** 원본 모델 비율 복구 — 배치용 Z 납작 보정 제거 */
      flattenZ: 1,
    },
    manualAlign: {
      /** 오른쪽으로 30px */
      cx: 1143.32,
      cy: 265.859,
      z: 2300,
      rotX: 5,
      rotY: -30,
      /** 시계 방향(오른쪽)으로 8° 추가: 6 → 14 */
      rotZ: 14,
      rotate: 0,
      /** 직전 크기의 90% */
      uniformScale: 166.78262,
      flattenZ: 1,
    },
  },

  hand: {
    /**
     * 손 — 유리 앞.
     * 백업 LAYOUT 35,260.87,258,295 → compose 최종.
     * PNG: 노란 손 3/4, 검지 왼쪽 위.
     */
    x: 172.0,
    y: 238.696,
    w: 206.4,
    h: 236.0,
    rotate: 0,
    z: 2600,
    png: "assets/hand.png",
    glb: "assets/models/hand.glb",
    glbCorrection: {
      /** PNG는 엄지척, GLB는 검지 포즈 — 형태 차이 있음 */
      scale: 1.5,
      fit: "cover",
      inkPad: 0.15,
      rotX: -8,
      rotY: 35,
      /** 손가락 끝 ≈ 10시~10시반(정위 대비 왼쪽 ~45°) — 화면 측정 rotZ=-6.5 */
      rotZ: -6.5,
      offsetX: 0,
      offsetY: 0,
      /** 원본 모델 비율 복구 — 배치용 Z 납작 보정 제거 */
      flattenZ: 1,
    },
    manualAlign: {
      /** 90% 크기 + 추가 왼쪽 25px */
      cx: 207.0,
      cy: 363.896,
      z: 2600,
      rotX: -8,
      rotY: 35,
      rotZ: -6.5,
      rotate: 0,
      uniformScale: 248.68994,
      flattenZ: 1,
    },
  },

  natori: {
    /**
     * 나토리 — 유리 앞.
     * 백업 LAYOUT 1189,392.87,294,326 → compose 최종.
     * PNG: 평면 스티커, 거의 정면.
     */
    x: 1095.2,
    y: 344.296,
    w: 235.2,
    h: 260.8,
    rotate: 0,
    z: 2900,
    png: "assets/natori.png",
    glb: "assets/models/natori.glb",
    glbCorrection: {
      scale: 1.2,
      fit: "cover",
      rotX: -2,
      rotY: 0,
      rotZ: 0,
      offsetX: 0,
      offsetY: 0,
      /** 원본 모델 비율 복구 — 배치용 Z 납작 보정 제거 */
      flattenZ: 1,
    },
    manualAlign: {
      /** 왼쪽으로 20px */
      cx: 1308.915,
      cy: 445.366,
      z: 2900,
      rotX: -2,
      rotY: 0,
      rotZ: 0,
      rotate: 0,
      uniformScale: 88.448474,
      flattenZ: 1,
    },
  },

  stoneBook: {
    /**
     * 돌 책 — 유리 앞.
     * 백업 973,634.87 + stone-book nudge/rotate → compose 최종.
     * PNG: 위에서 내려다본 3/4(윗면·왼쪽면).
     */
    x: 922.4,
    y: 502.896,
    w: 242.696,
    h: 245.288,
    /** 반시계(왼쪽) 15° 추가: -10 → -25 */
    rotate: -25,
    z: 3200,
    png: "assets/stone-book.png",
    glb: "assets/models/stone-book.glb",
    glbCorrection: {
      scale: 1.3,
      fit: "cover",
      rotX: -45,
      rotY: 35,
      rotZ: -5,
      offsetX: 0,
      offsetY: 0,
      /** 원본 모델 비율 복구 — 배치용 Z 납작 보정 제거 */
      flattenZ: 1,
    },
    manualAlign: {
      cx: 1051.1035,
      cy: 648.0005,
      z: 3200,
      rotX: -45,
      rotY: 35,
      rotZ: -5,
      rotate: -25,
      uniformScale: 205.799607,
      flattenZ: 1,
    },
  },

  chuchu: {
    /**
     * 츄츄 — 유리 앞.
     * Meshy Stretch 리깅(바인드=정면 앉은 자세). 이전 chuchumove-opt 보존.
     */
    x: 1022.4,
    y: 460.16,
    w: 261.216,
    h: 325.592,
    rotate: 0,
    z: 3500,
    png: "assets/chuchu.png",
    /** Stretch 기지개(2.7s). 이전 IdleSniffle: chuchumove-opt.glb */
    glb: "assets/models/chuchu-stretch.glb",
    glbSrc: "assets/models/chuchumove-opt.glb",
    /** JPEG 베이크 텍스처 유지 */
    preserveGlbMaterials: true,
    glbCorrection: {
      scale: 1,
      fit: "cover",
      rotX: 0,
      rotY: -5,
      rotZ: 6,
      offsetX: 0,
      offsetY: 0,
      flattenZ: 1,
    },
    /**
     * 위치·각도 = 이전 츄츄.
     * s=226.9 → AABB≈346×406(과대) → 높이 326 맞춤 s≈182.
     */
    manualAlign: {
      cx: 1182.625,
      cy: 556.2955,
      z: 3500,
      rotX: 0,
      rotY: -5,
      rotZ: 6,
      rotate: 0,
      uniformScale: 182.05,
      flattenZ: 1,
    },
  },
};

/**
 * 동공 두 개 — pupil.glb 하나를 복제해 좌·우.
 * 유리·INSERT와 같은 눈 묶음(NUDGE_EYES_INSERT_Y −25). Y+80 이동 취소됨.
 */
export const PUPILS = {
  /** 그룹 기준점(왼쪽 동공 중심). 통째 이동용 */
  groupOriginX: 630.74,
  groupOriginY: 438.28,
  /** 월드 z — 유리보다 뒤 */
  z: 1200,
  glb: "assets/models/pupil.glb",
  left: {
    x: 510.112,
    y: 305.712,
    w: 241.256,
    h: 265.136,
    /**
     * 유리 두 공 경계(≈730.97)에서 안쪽으로 걸치지 않게 왼쪽 이동(px).
     * 보이는 동공 가장자리 ≈ 경계 − 4px. 크기·Y 그대로.
     */
    offsetX: -10,
    offsetY: 0,
  },
  right: {
    x: 689.904,
    y: 308.576,
    w: 241.256,
    h: 265.136,
    /**
     * 경계에서 안쪽으로 걸치지 않게 오른쪽 이동(px).
     * 보이는 동공 가장자리 ≈ 경계 + 4px. 크기·Y 그대로.
     */
    offsetX: 34,
    offsetY: 0,
  },
  glbCorrection: {
    scale: 1,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    offsetX: 0,
    offsetY: 0,
    /**
     * Z 납작 배수. XY fit 배율은 유지하고 scale.z = scaleXY × flattenZ.
     * 0.5→1: 지난 비교에서 유리와 Z교차 없음. 간격만 재확인.
     */
    flattenZ: 1,
  },
  /**
   * 동공 재질 (유리 env·공통 조명과 별도).
   * 무광. 흰 점·광택·반사 띠 없음.
   * 위치·외곽 크기·겹침 유지. flattenZ=1.
   * useVolumeShade=true → 전용 셰이더만, 키광 intensity=0 (중복 밝아짐 방지).
   */
  material: {
    /**
     * 그늘 쪽 순검정 (sRGB). 음영 최하점.
     */
    colorHex: "#000000",
    metalness: 0,
    roughness: 1,
    envMapIntensity: 0,
    /** true: 법선 음영+윤곽광+겹침그림자 셰이더 */
    useVolumeShade: true,
    useLambert: true,
    /** 볼륨 셰이더 ON이면 0 유지 */
    lightIntensity: 0,
    lightColor: [1, 0.98, 0.95],

    /**
     * 음영 방향 (월드). 왼쪽 위 → 밝은 쪽, 그늘 쪽 순검정.
     */
    shadeDir: [-0.75, 0.65, 0.2],
    lightDir: [-0.75, 0.65, 0.2],
    /**
     * 밝은 쪽 회색 (sRGB). #2A(~42)과 이전~112 중간 → #4B4B4B 선택
     * (비교: #3E / #4B / #58).
     */
    shadeLitHex: "#4B4B4B",
    /**
     * 음영 폭 0~1 (wrap). 클수록 밝은 면이 넓어짐.
     */
    shadeWidth: 0.62,
    /**
     * 음영 세기 0~1. lit색 혼합량. 1=밝은 쪽이 shadeLitHex에 가깝게.
     */
    shadeAmt: 1,
    /**
     * 음영 폴오프 지수. 클수록 그늘이 빨리 순검정으로 떨어짐.
     */
    shadePow: 1.2,

    /**
     * 윤곽광 색 (sRGB). 외곽 얇은 회색 테두리.
     */
    rimHex: "#555555",
    /**
     * 윤곽광 세기 0~1. 화면 윤곽 ~70–90 목표.
     */
    rimAmt: 0.95,
    /**
     * 윤곽광 날카로움. 클수록 더 얇은 외곽만 (면이 옆을 향할수록 밝게).
     */
    rimPow: 2.6,
    /**
     * 윤곽광 시작 문턱 0~1. 높을수록 가장자리에만.
     */
    rimStart: 0.42,

    /**
     * 겹침 그림자 세기 0~1.
     * 왼쪽 동공이 오른쪽 위에 겹친 부분을 부드럽게 어둡게.
     */
    overlapShadowAmt: 0.72,
    /**
     * 겹침 그림자 가장자리 부드러움 (반지름 대비 비율).
     * 클수록 경계가 더 퍼짐.
     */
    overlapShadowSoft: 0.2,
  },

  /**
   * 동공 시선 추종 (마우스/터치). 다른 오브젝트 드래그와 무관.
   * maxOffset: 방향별 허용 이동량의 비율 (1=전량). 1 초과면 보드 px 절대 상한.
   * follow: 프레임 보간 계수 (클수록 빨리 따라감).
   * delay: B안 — 오른 동공 지연(초). 0이면 끔.
   * nearBoost: B안 — 커서 근접 시 허용 이동 가중. 0이면 끔.
   * wallInset: 동공 가장자리↔유리 벽 최소 간격(보드 px). 잘림 방지 최소값.
   * squash: 이동 방향 축 납작 비율(0=끔). 이동량/그 방향 최대에 비례.
   * antiStack: 포개짐 방지 — 중심 거리가 정지간격×이 값 미만일 때만 먼 쪽 동공을 밈 (0=끔).
   * unionClamp: true면 erode(∞ 유리 합집합) 클램프(724a24e). false면 동공별 자기 공 방향 클램프(02f560f).
   */
  look: {
    enabled: true,
    maxOffset: 1,
    follow: 0.12,
    delay: 0,
    nearBoost: 0,
    wallInset: 3,
    squash: 0.12,
    antiStack: 0,
    unionClamp: false,
  },
};

/**
 * 오브젝트 공통 환경광 (손·산·커피 등).
 * sceneBehind·sceneFront.environment 에 동일 적용.
 * 유리 env와 분리 — 유리 수치를 바꿔도 오브젝트 색·밝기는 안 변함.
 */
export const OBJECT_ENV = {
  /**
   * Room IBL은 약하게 — 사방 채움 줄이고 주광 명암 살림.
   * 세라믹이 순백으로 날아가지 않게 intensity 낮춤.
   */
  useRoom: true,
  intensity: 0.32,
  blur: 0.04,
  top: [0.82, 0.8, 0.76],
  bot: [0.48, 0.46, 0.44],
  rim: 0.18,
};

/**
 * 페이지 배경 — WebGL 캔버스 전체 평면 (HTML .page-bg 대체).
 * sRGB + toneMapped:false. object-fit:cover 와 동일 UV는 scene3d가 맞춤.
 */
export const GLASS_BG = {
  /** true: 캔버스 배경 판 사용 (HTML page-bg 숨김) */
  enabled: true,
  /** 월드 z — 최후방 */
  z: -500,
  /** true면 작업판(+타이틀 오버플로+bleed) 전체 덮음 */
  fullBoard: true,
  bleed: 8,
  padX: 56,
  padBottom: 56,
  padTop: 80,
  topMinY: 172,
  src: "assets/background.png",
  /**
   * 배경 이미지 세로 배율 (파일 불변, UV만).
   * 1 = 기존 object-fit:cover 중앙.
   * >1 = 이미지 윗변을 화면 윗변에 고정하고 아래로만 늘림
   *      (파란→흰 전환이 화면에서 아래로 이동).
   * 비교: 1 / 1.28 / 1.5 → 기본 1.28(조금 내림).
   */
  scaleY: 1.28,
};

/**
 * WHO AM D — 캔버스 텍스처 평면 (HTML h1.title 대체).
 * 폰트 로드 후 생성. 리사이즈 시 dpr×scene-scale 기준으로 재생성.
 */
export const TITLE_3D = {
  text: "WHO AM D",
  /** HTML_LAYOUT.title 과 동일 박스 */
  x: -47,
  boxY: -107.42,
  w: 1575.77,
  fontSize: 305.05,
  letterSpacing: -0.11,
  glyphBottomY: 164,
  fontFamily: '"Archivo Black", sans-serif',
  color: "#ffffff",
  /**
   * 텍스처 해상도 배수 하한.
   * 실제 적용값 = max(texScale, dpr×scene-scale).
   */
  texScale: 3,
  /** 월드 z — 배경 앞 · 뒤 오브젝트·동공보다 뒤 */
  z: -200,
};

/**
 * 유리 눈 GLB
 * Figma 225,277.58,1008,588 + NUDGE_EYES_INSERT_Y −25 → 최종 아래 값.
 * (잘못 넣었던 Y+80 이동은 취소. 눈 묶음 = 유리·동공·INSERT)
 * 재질·환경 시작값은 전부 material / env 에서 숫자로 조절.
 */
export const GLASS_EYES = {
  /** 슬롯 왼쪽(최종) */
  x: 324.0,
  /** 슬롯 위쪽 — Y+80 취소 후(눈 −25 너지 반영) */
  y: 227.064,
  /** 슬롯 너비 */
  w: 806.4,
  /** 슬롯 높이 */
  h: 470.4,
  /** 추가 회전(도) */
  rotate: 0,
  /** 월드 z — 뒤 오브젝트·동공과 앞 오브젝트 사이 */
  z: 1600,
  /**
   * 두 공이 이어진 fused 유리(바깥+안쪽, 벽 4px 포함).
   * 되돌리기: "assets/models/glass-eyes-thick.glb" 또는 "assets/models/glass-eyes.glb"
   */
  glb: "assets/models/glass-eyes-fused-c4.glb",
  pngFallback: "assets/glass-eyes.png",
  glbCorrection: {
    scale: 1,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    offsetX: 0,
    offsetY: 0,
    /**
     * 메시 Z 깊이. 1 = 원본 돔 비율(납작 해제).
     * XY 스케일(uniformScale)은 그대로라 화면 외곽선은 유지되고 깊이만 복원.
     * (material.thicknessPx와 별개 — 기하 두께)
     */
    flattenZ: 1,
  },
  manualAlign: {
    cx: 730.974,
    cy: 459.817,
    z: 1600,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    rotate: 0,
    uniformScale: 216.774231,
    /** 1 = 원본 돔 깊이. glbCorrection.flattenZ 와 동일하게 유지 */
    flattenZ: 1,
  },
  /**
   * fused GLB: 벽 두께가 파일에 있음 → 로드 후 r<1 수축 끔.
   * (허리 바깥 면도 r<1이라 wallPx 수축하면 형태 붕괴)
   * thick GLB로 되돌릴 때 true.
   */
  applyWallPxShrink: false,
  /**
   * 두 겹 유리 벽 두께(화면 px). applyWallPxShrink일 때만 사용.
   * 로드 후 안쪽 면 반지름 = 1.04 − (wallPx÷finalScale).
   */
  wallPx: 4,
  /**
   * 두 공 이음매 법선 블렌드 폭(px). fused는 이음매 없음 → 0.
   * thick(분리 두 공)으로 되돌릴 때 24.
   */
  seamBlendPx: 0,
  /**
   * 경계 블렌드 폭 안 굴절 두께 배수 (seamBlendPx>0일 때만).
   */
  seamThickMul: 0.02,
  /**
   * 유리 재질 — glass-iso 진단 반영.
   * OFF: wallRefract/wallBand, 법선 두께 변조, staged env b+c.
   * ON: 기본 투과(roughness0·ior1.45·균일 thickness) + directSpecular 차단.
   * 반사: 외곽 아주 좁은 sideRim(a)만. 동공 위 회색막·세로선이면 intensity 0.
   */
  material: {
    /** true면 불투명 단색(위치 확인용). 평소 false */
    debugSolid: false,
    /** debugSolid 단색 RGB */
    debugSolidColor: [1, 0.15, 0.85],
    /** 알베도 — 틴트 없이 흰색 */
    color: [1, 1, 1],
    /** MeshPhysical 투과 */
    useTransmission: true,
    /** 투과 폴백 알파 */
    centerAlpha: 0.06,
    /** 투과량 */
    transmission: 1,
    /** 유리 굴절률 */
    ior: 1.45,
    /** 표면 거침 — 맑은 유리 */
    roughness: 0,
    /**
     * 균일 광학 두께(작업판 px). Three 로컬 = px÷finalScale.
     * 법선 두께 셰이더 OFF — center=edge.
     */
    thicknessPx: 4,
    /** 균일 두께 — edge=center (법선 변조 안 씀) */
    thicknessEdgePx: 4,
    thicknessEdgePow: 1,
    metalness: 0,
    /**
     * env 반사 세기. sideRim만 쓸 때 낮게.
     * 동공 위 막·세로선이면 0.
     */
    envMapIntensity: 0.45,
    /**
     * 스펙큘러 강도 (env IBL 띠에 필요).
     * 동공 위 흰 점은 onBeforeCompile에서 directSpecular만 0.
     */
    specularIntensity: 1,
    specularColor: [1, 1, 1],
    clearcoat: 0,
    clearcoatRoughness: 1,
    /** 흡수 없음 — 동공이 회색으로 뜨지 않게 */
    attenuationColor: [1, 1, 1],
    /** Infinity ≈ 흡수 없음 */
    attenuationDistancePx: 1e6,
    wallThicknessPx: 0,
    innerLineDark: 0.78,
    innerLinePow: 2.8,
    /**
     * wallBand OFF (iso에서 원 테두리 번짐 원인).
     */
    wallBandRefract: 1,
    wallBandDark: 0,
    /**
     * false면 법선 두께 변조 셰이더 끄고 균일 thickness + directSpec 차단만.
     */
    useNormalThickness: false,
    /**
     * 극미세 표면 불균일 — 반사(env·스펙큘러) 법선만.
     * 투과·굴절 법선은 원본 유지 → 동공·배경 윤곽 울렁임 없음.
     * 원·점·물방울 패턴 없음. 0=질감 없음.
     */
    grain: {
      /**
       * 반사 법선 노이즈 주파수(월드). 높을수록 더 잘게(형태로는 안 읽힘).
       */
      reflectMicroScale: 0.42,
      /**
       * 반사 법선·IBL 불규칙 세기. 0=끔(질감 없음).
       * 시험 ON ≈ 0.85 (전체≈동일, 외곽 반사 확대 시만 미세 불규칙)
       */
      reflectMicroAmt: 0,
    },
  },
  /**
   * 유리 전용 환경맵.
   * a만: 외곽 아주 좁고 선명한 띠 1개. b(seam)·c(pole) OFF.
   * 동공 위 회색막·세로선이면 enableSideRim false + intensity 0.
   */
  env: {
    useRoom: false,
    /** 최소 블러 — 띠가 번지지 않게 */
    blur: 0.002,
    /** a. 좌우 외곽 좁은 흰 반사 띠만 */
    enableSideRim: true,
    sideRimLuma: 6.0,
    /** 더 바깥 실루엣만 */
    sideRimMinAbsX: 0.985,
    /** 아주 좁은 폭 */
    sideRimWidth: 0.012,
    /** 정면(+Z) 억제 — 동공 위 세로선 방지 */
    sideRimZBias: -0.55,
    /** b OFF — 세로선 원인 */
    enableSeam: false,
    seamLuma: 1.35,
    seamWidth: 0.0055,
    seamMinZ: 0.62,
    seamMaxAbsY: 0.28,
    /** c OFF — 막·번짐 원인 */
    enablePoleGrad: false,
    poleTopLuma: 1.2,
    poleBot: [0.812, 0.902, 0.961],
    poleBotLuma: 0.9,
    poleWidth: 0.09,
    gradRadius: 24,
  },
  /**
   * 주변 오브젝트 곡면 반사.
   * method "cube" | "screen" | "both"(Cube 유리광 + 화면 오브젝트 반사).
   * 평면 이미지 겹침·유리 안 작은 오브젝트 배치 금지.
   * 로드·정렬·리사이즈 후 updateGlassSceneReflection()만 호출 (매 프레임 X).
   */
  reflection: {
    /** false면 캡처·셰이더 반사 끔 */
    enabled: true,
    /**
     * 반사 방식.
     * "screen" = 화면 오브젝트 반사(화이트리스트·매 프레임/플로트 갱신) + staged 유리광.
     *   Cube 씬 스냅샷은 쓰지 않음 — 로딩 때 찍힌 켈리·스티커가 테두리에 고정되던 원인 제거.
     * "both" / "cube" = Cube 경로 유지(캡처도 같은 화이트리스트). 비싸서 기본 off.
     */
    method: "screen",
    /**
     * 캡처 중심(cube 전용): "single"=두 공 중점 1개 / "dual"=봉우리마다 1개
     */
    mode: "dual",
    /**
     * CubeCamera·PMREM 세기 (method cube|both 일 때만 오브젝트 IBL).
     * screen 모드에서는 staged env(keepStagedEnv)가 유리광을 담당.
     */
    intensity: 0.9,
    /**
     * 화면 오브젝트 반사 보간 가중 (0~1).
     * mix(유리결과, 반사색, screenMix×알파×영역마스크).
     * 채택: 0.2 (20%). Cube intensity와 무관.
     */
    screenMix: 0.2,
    /**
     * 오른쪽 공만 screenMix 덮어쓰기 (null이면 screenMix).
     * 테스트 전용 — 기본값 적용은 보류.
     */
    screenMixR: null,
    /**
     * 화면 반사 합성 경로.
     * "final" = 톤맵 전 mix(최종색, 반사색, w), Cube는 보간 후 가산 — 채택·기본.
     * "specular" = 기존(indirectSpecular에 mix) — 코드 보존, 꺼진 상태.
     */
    screenComposite: "final",
    /**
     * 화면 샘플 채도 유지 비율 (0=회색·1=원색). 채택 0.6
     */
    screenSat: 0.6,
    /**
     * 화면 샘플 밝기 배수 (왼쪽 공·공통 기본). 채택 1
     */
    screenGain: 1,
    /**
     * 오른쪽 공만 화면 반사 밝기 배수.
     * final 합성 채택 후 좌우 모두 1 (이전 1.4는 specular 경로용).
     */
    screenGainR: 1,
    /**
     * 화면 곡면 샘플 — 법선.xy 오프셋 거리(UV 0~1) 공통 폴백.
     * 좌·우가 있으면 screenDistanceL/R 우선. 샘플 = 화면UV + n.xy × 거리 × (1−n.z)^지수
     */
    screenDistance: 0.18,
    /**
     * 왼쪽 공 샘플 거리. 채택 0.36(×2) — 전체 화면에서 손·오이 색 rim이 조금 더 읽힘.
     */
    screenDistanceL: 0.36,
    /**
     * 오른쪽 공 샘플 거리.
     * 진단(굴절 off·mix0↔0.85 차분): RT OK · 마스크 아님 · 0.18에서 책·고양이
     * 기여 부족 → 0.30. 왼 distL 0.36·차분 불변. 0.12는 더 약화.
     */
    screenDistanceR: 0.30,
    /**
     * 화면 곡면 샘플 — (1−법선.z) 지수.
     * 클수록 정면≈0 · 가장자리 압축·휨 강함. 기본 2
     */
    screenPower: 2,
    /**
     * 림 샘플이 유리 실루엣 안쪽(겹친 오브젝트)을 얼마나 섞을지 (0~1).
     * 미채택·기본 0. (공 중심 방향 샘플은 바깥 손·산을 못 집음)
     */
    screenInward: 0,
    /**
     * 화면 오브젝트 반사 샘플 방식.
     * "rim" = 기존 림(법선·가장자리 amp 오프셋). 채택·기본.
     * "ssr" = 깊이 포함 화면공간 반사(테스트) — 반사 벡터로 진행하며 깊이 교차점 색 사용.
     */
    screenSample: "rim",
    /**
     * SSR 탐색 단계 수 (테스트). 클수록 멀리까지 찾지만 비용↑. 기본 24
     */
    ssrSteps: 24,
    /**
     * SSR 한 단계당 진행 거리(뷰 공간 단위). 기본 56
     */
    ssrStep: 56,
    /**
     * SSR 깊이 교차 두께 허용(뷰 공간). 클수록 히트 쉽고 번짐. 기본 140
     */
    ssrThickness: 140,
    /**
     * SSR 시작 바이어스(자기 표면 히트 방지). 기본 12
     */
    ssrStartBias: 12,
    /**
     * SSR일 때만 외곽 띠 게이트(band×amp) 세기 (테스트).
     * 1=현재(풀 게이트) / 0.5=절반 / 0=해제.
     * 프레넬·동공 페이드는 유지. rim 모드에는 영향 없음. 기본 1
     */
    ssrBandScale: 1,
    /**
     * SSR 깊이 차 배율 (테스트). 유리↔씬 viewZ 차이를 이 배로 취급.
     * 1=실측 / <1이면 앞 오브젝트가 유리에 더 가깝게 보여 반사가 외곽 띠 쪽으로 이동하는 경향.
     * 화면 배치·월드 z는 바꾸지 않음. 기본 1
     */
    ssrDepthScale: 1,
    /**
     * SSR 망사 보정 (테스트). 1=두께 창 진입·오버슈트 구간을 잡아 이분 정밀화.
     * 0=창 안 적중만(기존). step/thickness 숫자는 그대로. 기본 0
     */
    ssrBracketRefine: 0,
    /**
     * SSR일 때만 프레넬 최소값(안쪽 세기). mix(min, 1, fre).
     * 정면≈min · 가장자리≈1. 중앙 0 아님. 테스트 기본 0.2 / 비교 0.4·0.6
     */
    ssrFresnelMin: 0.2,
    /**
     * SSR 진단: 1이면 band/amp/프레넬/동공 페이드 없이 적중 색만 표시(적중 지도용).
     * 테스트 전용. 기본 0
     */
    ssrDiagRaw: 0,
    /**
     * SSR 화면 RT를 오브젝트별 단색으로 캡처 (테스트 진단).
     * hand빨강·bunnyCover노랑·mountain초록·cucumberNo청록·chuchu파랑·stoneBook보라.
     * 기본 false
     */
    ssrDiagObjectColors: false,
    /**
     * SSR 반사 방향 Y 기울기 (테스트). viewR.y에 가산 후 정규화.
     * +이면 레이가 위로 → 반사가 공 아래쪽에 맺히는 경향. 기본 0
     */
    ssrTiltY: 0,
    /**
     * 화면 반사 원본 RT = drawingBuffer × 이 값 (0.5 = 1/2 해상도)
     * 색+깊이. 로드·정렬·리사이즈 때만 갱신(매 프레임 X).
     */
    screenScale: 0.5,
    /**
     * 유리에 비칠 오브젝트 — 거울 카메라 L/R RT·Cube 공통 화이트리스트.
     * 여기 없는 것(beer/켈리, laugh, coffee, laptop, 글씨…)은 안 비침.
     * natori(스티커)는 sceneFront여도 반사 캡처에 포함.
     */
    screenCaptureNames: [
      "hand",
      "mountain",
      "cucumberNo",
      "stoneBook",
      "chuchu",
      "bunnyCover",
      "natori",
    ],
    /** @deprecated screenCaptureNames와 동일 — 호환 별칭 */
    captureObjectNames: null,
    /**
     * 거울 카메라 반사 (A안).
     * true면 좌·우 유리 중심 평면으로 메인 카메라를 반사해 화이트리스트를 렌더.
     * false면 예전처럼 메인 카메라로 한 장(정면 모습).
     */
    mirrorCameras: true,
    /**
     * 거울 RT 갱신 주기(프레임). 1=매 프레임 양쪽, 2=격프레임(한쪽씩 번갈아 ≈ 비용 절반).
     */
    mirrorUpdateEvery: 2,
    /**
     * 캡처 전용 clear 색(빈 방향). 본 장면 배경·clear와 무관(캡처 후 복원).
     * 이전이 #b6cbe0(밝은 하늘색)이라 빈 방향이 밝게 찍혀 외곽 흰 막·윤곽 바램.
     * #1A1A1A ≈ 어두운 회색 → 빈 방향은 어둡게, 손·오이·산 등 오브젝트 색만 반사.
     * (캡처 중 배경 판도 잠시 숨김 — 표시용 배경은 그대로)
     */
    captureClearHex: "#1A1A1A",
    /**
     * Fresnel — 낮출수록 반사 띠가 가장자리에서 안쪽으로 넓어짐.
     * (동공 페이드와 별개)
     */
    fresnelPow: 1.15,
    /** Fresnel 최소(정면 아주 약) */
    fresnelBias: 0.05,
    /** Fresnel 스케일 */
    fresnelScale: 1.2,
    /**
     * 반사 띠(시선-법선 각도). edge=1-NdV.
     * bandStart~bandEnd smoothstep — 작을수록 더 안쪽까지.
     * Cube 유리광·기본 화면 반사 공통 기준값.
     */
    bandStart: 0.05,
    bandEnd: 0.42,
    /**
     * 화면 반사 띠만 안쪽으로 넓히는 배수 (테스트용).
     * 1=현재(기본·저장값) / 1.3 / 1.6.
     * 샘플·세기·왜곡·동공 페이드·Cube band는 불변. 1 미만으로 줄이지 말 것.
     */
    screenBandWiden: 1,
    /** 동공 반지름×배수 — 이보다 밖이면 반사 풀 */
    pupilFadeOuter: 1.55,
    /** 동공 반지름×배수 — 이보다 안이면 반사 0에 가까움 */
    pupilFadeInner: 0.5,
    /** CubeCamera 해상도(한 면) */
    cubeSize: 256,
    /** 캡처 near/far */
    cubeNear: 8,
    cubeFar: 9000,
    /**
     * 캡처할 때만 오브젝트 중심 z를 유리 z±이 범위로 클램프(압축).
     * 메시 두께·크기·회전은 그대로, 위치 z만. 캡처 후 반드시 복원.
     * 0 = 압축 없음(미채택·기본). 100/300은 시험용으로만.
     */
    captureZHalfRange: 0,
    /**
     * true면 sideRim staged env(유리광) 유지.
     * method "screen"일 때 Cube 씬 스냅샷 대신 이걸로 외곽 하이라이트.
     */
    keepStagedEnv: true,
    /**
     * 표시 분리 (캡처·진단). 둘 다 true가 기본 화면.
     * showReflection=false → 굴절만 / showRefraction=false → 반사만
     */
    showReflection: true,
    showRefraction: true,
    /**
     * 캡처 전용 밝은 면 — 왼쪽 위 흰 호 시험.
     * 기본 OFF. 손 반사 확인 후 enabled true로 별도 비교.
     */
    highlightPlane: {
      enabled: false,
      /** 유리 중점 대비 보드 px 오프셋 (X+, Y+는 보드 아래) */
      offsetX: -260,
      offsetY: -200,
      /** 유리보다 앞(+Z, 카메라 쪽) */
      offsetZ: 520,
      w: 240,
      h: 160,
      /** MeshBasic 밝기(선형) */
      luma: 10,
    },
  },
};

/**
 * 오브젝트 idle float (둥실).
 * 유리 눈·텍스트·동공 시선과 독립. amp/speed = 전체 배율.
 * parallax: B안 깊이 시차 (0=꺼짐).
 * objects: 개별 ampY/ampX(px)·ampRot(deg)·period1/2(초)·phase(rad)·phase2·phaseX·phaseRot.
 * 미기입 시 defaults + 이름 해시로 위상만 자동.
 */
export const FLOAT = {
  enabled: true,
  amp: 1,
  speed: 1,
  /** B안 — 마우스 깊이 시차. 0=끔 */
  parallax: 0,
  /** screen rim RT를 float에 맞춰 매 프레임 갱신 (Cube는 재캡처 안 함) */
  refreshScreenRt: true,
  defaults: {
    ampY: 7,
    ampX: 2.5,
    ampRot: 1.5,
    period1: 5.0,
    period2: 7.2,
  },
  /**
   * z가 클수록(앞) 진폭 가중. 0=가중 없음, 0.35≈앞이 뒤보다 ~35% 큼.
   */
  zAmpBoost: 0.35,
  objects: {
    /** DRAG & INSERT 3D 배지 — defaults와 같은 amp/period, 위상만 다름 */
    insertBadge: {
      ampY: 7,
      ampX: 2.5,
      ampRot: 1.5,
      period1: 5.0,
      period2: 7.2,
      phase: 1.7,
      phase2: 3.4,
      phaseX: 0.9,
      phaseX2: 2.2,
      phaseRot: 0.5,
      phaseRot2: 4.1,
    },
    // 뒤(유리 뒤)
    coffee: {
      ampY: 5,
      ampX: 1.8,
      ampRot: 1.1,
      period1: 6.4,
      period2: 4.1,
      phase: 0.4,
      phase2: 1.9,
    },
    cucumberNo: {
      ampY: 6.5,
      ampX: 2.2,
      ampRot: 1.4,
      period1: 4.7,
      period2: 6.9,
      phase: 2.1,
      phase2: 0.6,
    },
    laptop: {
      ampY: 4.2,
      ampX: 1.4,
      ampRot: 0.8,
      period1: 7.0,
      period2: 5.3,
      phase: 1.2,
      phase2: 3.4,
    },
    laugh: {
      ampY: 8.5,
      ampX: 3.0,
      ampRot: 1.5,
      period1: 3.6,
      period2: 5.8,
      phase: 0.9,
      phase2: 2.7,
    },
    beer: {
      ampY: 5.5,
      ampX: 2.0,
      ampRot: 1.2,
      period1: 5.5,
      period2: 3.9,
      phase: 3.0,
      phase2: 1.1,
    },
    // 앞(유리 앞) — z 커 진폭 쪽
    mountain: {
      ampY: 7.5,
      ampX: 2.4,
      ampRot: 1.0,
      period1: 4.4,
      period2: 6.6,
      phase: 1.7,
      phase2: 0.3,
    },
    bunnyCover: {
      ampY: 8.0,
      ampX: 2.8,
      ampRot: 1.3,
      period1: 5.1,
      period2: 3.4,
      phase: 0.2,
      phase2: 2.4,
    },
    hand: {
      ampY: 9.5,
      ampX: 3.2,
      ampRot: 1.5,
      period1: 3.3,
      period2: 5.0,
      phase: 2.6,
      phase2: 4.0,
    },
    natori: {
      ampY: 6.0,
      ampX: 2.1,
      ampRot: 1.1,
      period1: 6.2,
      period2: 4.5,
      phase: 1.4,
      phase2: 3.2,
    },
    chuchu: {
      ampY: 8.8,
      ampX: 2.9,
      ampRot: 1.4,
      period1: 3.8,
      period2: 6.0,
      phase: 0.7,
      phase2: 2.0,
    },
    stoneBook: {
      ampY: 7.0,
      ampX: 2.3,
      ampRot: 1.0,
      period1: 5.8,
      period2: 4.0,
      phase: 3.5,
      phase2: 1.5,
    },
  },
};

/**
 * 호버 스핀 — 마우스가 메시를 건드리면 Y축 한 바퀴.
 * targets: 반응 대상만. 오이·커피·ㅋㅋ·노트북·캘리·유리·텍스트는 제외.
 * duration: 한 바퀴(초). ease: easeOutCubic.
 * cooldown: 끝난 뒤 재반응 금지(초).
 * overshoot: 0=끔, >0이면 그만큼 지나쳤다 복귀(비율).
 * squash: 0=끔, 회전 중 XZ 미세 눌림.
 * axis: 기본 [0,1,0]. objects[name].axis로 덮어쓰기.
 */
export const SPIN = {
  enabled: true,
  /** chuchu는 호버 스켈레톤 동작(CHUCHU_ANIM) — 스핀 제외 */
  targets: ["hand", "natori", "mountain", "stoneBook", "bunnyCover"],
  duration: 0.9,
  ease: "easeOutCubic",
  cooldown: 0.6,
  overshoot: 0,
  squash: 0,
  axis: [0, 1, 0],
  objects: {
    // 예: hand: { axis: [0, 1, 0], duration: 0.9 },
  },
};

/**
 * 츄츄 호버 스켈레톤 동작 (chuchu-stretch "Stretch").
 * float는 바깥 wrap에 유지. 스핀 대상 아님.
 * IdleSniffle·tiltCorrect·floorAlign 경로는 코드 보존·비활성.
 */
export const CHUCHU_ANIM = {
  enabled: true,
  /** 클립 이름(부분 일치). 비면 첫 클립 */
  clipName: "Stretch",
  /** 기본→동작 / 동작→기본 크로스페이드(초) */
  fadeIn: 0.2,
  fadeOut: 0.2,
  /** 재생 속도(1=원본 clip.duration ≈ 2.7초) */
  timeScale: 1,
  /** 끝난 뒤 재호버 금지(초) */
  cooldown: 0.6,
  /**
   * (보존·비활성) IdleSniffle용 hips→머리 몸통 축 보정.
   * Stretch에는 불필요 → false 유지.
   */
  tiltCorrect: false,
  /**
   * (보존·비활성) IdleSniffle용 발끝 평면 바닥 정렬.
   * Stretch 바인드=앉은 자세·축 맞음 → false.
   */
  floorAlign: false,
  /** 발끝 평면 샘플 시각(초). floorAlign 켤 때만 */
  floorAlignSampleT: 0.05,
  /** 보기 Yaw(도). floorAlign 켤 때만 */
  viewYaw: 0,
  /**
   * 호버 판정: 바인드 AABB 박스 프록시(inflate≈0.92).
   * 92e9143 통합 hoverPick — SkinnedMesh 직접 레이캐스트 금지.
   */
  useBindHitProxy: true,
  /** true면 pointermove마다 CHUCHU_HOVER 콘솔 로그 */
  debugHover: false,
};

/**
 * 토끼(bunnyCover) 호버 스핀 시 눈 — 코드 생성, 에셋 없음.
 * snowStyle: "crystal" | "clumps" | "dust"
 * motion: "dust"(기본, d4d3631 접선 흩날림) | "burst"(방사 폭발 — 코드 보존, 비활성)
 */
export const SNOW = {
  enabled: true,
  target: "bunnyCover",
  snowStyle: "crystal",
  /** 활성 움직임. "burst"로 바꾸면 방사·짧은 수명 경로 사용 */
  motion: "dust",
  /** dust 움직임: spin 시작 시 한 번에 (d4d3631) */
  count: 80,
  /** dust: spin 시작 후 추가 생성 구간 */
  burstDuration: 0.4,
  burstExtra: 28,
  /** crystal 보드 px — 모양·크기 유지 */
  sizeMin: 8,
  sizeMax: 22,
  /** dust: 접선 초속 스케일(보드 px/s). ω×r에 가산 */
  speed: 260,
  drag: 2.8,
  gravity: 110,
  sway: 22,
  swayFreq: 2.2,
  lifeMin: 0.8,
  lifeMax: 1.3,
  /** 페이드 시작 비율(0.6 = 후반 40%) */
  fadeStart: 0.6,
  /** 몸 bbox 밖으로 살짝 (dust 스폰) */
  spawnPad: 8,
  color: "#f5faff",
  lump: 0.28,
  plateThickness: 0.07,
  /** 느리게 뒤집힘 */
  tumble: 1.2,
  tumbleDrag: 0.8,
  roughness: 0.22,
  metalness: 0.08,
  envMapIntensity: 1.05,
  opacity: 0.95,
  // --- motion:"burst" 보존(비활성). motion을 "burst"로 켤 때만 사용 ---
  emitDuration: 0.3,
  speedJitter: 0.4,
  spreadMix: 0.42,
  spreadJitter: 0.65,
};

/**
 * 드래그 — 호버 모션 있는 앞쪽 오브제만.
 * 잡기: 동공 가운데 복귀·호버 정지·해당 float 정지.
 * 끌기: 잡는 지점 유지·약한 보간·맨 앞·1.05배.
 * 놓기: 눈 안이면 INSERT, 밖이면 원래 XY 복귀(오버슈트). 드래그·복귀 중만 맨 위, 도착 시 원본 z.
 */
export const DRAG = {
  enabled: true,
  /** 호버 모션 있는 앞쪽 6개만 (cucumberNo·coffee·laugh·laptop·beer·유리·동공·텍스트 제외) */
  targets: ["hand", "natori", "mountain", "stoneBook", "bunnyCover", "chuchu"],
  /**
   * true: 잡는 순간 시선 자리에서 인트로(움츠림→부풂→머묾) → 가운데로 미끄러지며 정착 → 루프.
   * false: 구 동작(centering과 인트로 동시).
   */
  introAtGaze: true,
  /** 머묾 후 가운데로 미끄러지는 시간(초). 이 동안 스케일 ④⑤ 정착 겹침 */
  centerAfterIntroDur: 0.3,
  /** 가운데 이동 경로의 아래로 처짐(보드 px). 0=직선 */
  centerPathSag: 10,
  /** 동공이 정가운데로 복귀하는 시간(초) — introAtGaze:false 폴백 */
  pupilCenterDuration: 0.3,
  /** 끌기 보간(프레임 기준 0~1, 클수록 빨리 따라감) */
  followLerp: 0.22,
  /** 잡을 때 배율 */
  grabScale: 1.05,
  /** 놓기 복귀 시간(초) */
  returnDuration: 0.45,
  /** 복귀 끝 살짝 넘침(1=없음, 1.04=4%) */
  returnOvershoot: 1.04,
  /** 복귀 후 같은 오브젝트 spin/호버 유예(초) */
  resumeGrace: 0.3,
  /** 화면 가장자리 여유(보드 px) */
  clampPad: 36,
  /** 드래그·복귀 중 임시 z 올림 간격(도착 시 layout 원본 z로 복원, 누적 없음) */
  stackGap: 80,
};

/**
 * 드래그·로딩 동공 '기다림' — 인트로 → "뚱~ 띠용띠용" 루프.
 * DRAG.targets 6개·로딩 화면 공통. 포즈는 감쇠 스프링으로 목표 추적.
 */
export const DRAG_WAIT = {
  enabled: true,
  /** 잡는 순간 쑥 커짐 배율 (구 introGrow — 펄스 OFF 시 폴백) */
  introScale: 1.2,
  /** 스프링 오버슈트 목표(살짝 넘침) */
  introOvershoot: 1.24,
  /** 인트로 커짐 구간(초) — 확 커지는 느낌 */
  introGrowDuration: 0.18,
  /**
   * 인트로: 움츠림 → 부풂 → 머묾 → 돌아옴 → 정착 (디즈니 예비동작).
   * 피벗=바닥. 세로 먼저·가로 뒤. L 먼저, R은 introLRDelay 늦춤.
   */
  introPulse: true,
  introPivot: "bottom",
  /** [sy, sx, durSec] */
  introAnticipate: [0.93, 1.05, 0.08],
  /** [sy, sx, durSec] ease-out 부풂 */
  introSwell: [1.24, 1.12, 0.22],
  /** 부풂 가로가 세로보다 늦은 시간(초) */
  introSwellXLag: 0.04,
  /** 부풂 후 머묾(초) — sy 1.24→1.21 */
  introHold: 0.16,
  introHoldSyEnd: 1.21,
  /** 돌아옴 오버슈트 [sy, sx] + 시간은 introSettleDur */
  introSettleOvershoot: [0.97, 1.02],
  introSettleDur: 0.24,
  introRestDur: 0.1,
  /** 구 펄스 키(폴백·호환) */
  introPulseScales: [1.2, 1.0],
  introPulseDurs: [0.1, 0.1],
  introPulseHolds: [0.28, 0],
  introPulseSettleDip: 0.97,
  /** 오른쪽 펄스 지연(초) — 루프는 L 펄스 종료 시각에 공통 시작 */
  introLRDelay: 0.08,
  /** 뚱 직전 웅크림 [sy, sx, durSec] */
  thudCrouch: [0.84, 1.12, 0.08],
  /** 솟음 첫 구간 [sy, sx, durSec] — 세로 먼저 */
  takeoffStretch: [1.06, 0.95, 0.05],
  /** 부르르(위치 떨림) — 코드 보존, OFF */
  introTremble: false,
  introTrembleDuration: 0.375,
  introTrembleScale: 0.025,
  introTremblePxX: 1.5,
  introTremblePxY: 1.0,
  introTrembleHz: 18,
  /** 인트로 테두리 물결 — OFF */
  introWave: false,
  introWaveCount: 6,
  introWaveAmp: 0.035,
  introWaveSpeed: 1.5,
  introWaveAttack: 0.08,
  /** 드래그 중 루프 기본 크기(커진 채 뜀) — simpleLoop면 simpleLoopBaseScale */
  dragBaseScale: 1.12,
  /** simpleLoop 루프 동공 스케일 (인트로 1.2 잔여 제거) */
  simpleLoopBaseScale: 1,
  /** 루프 시간 배율 — thud/bounce에 곱함 (0.8 → 뚱 0.44·띠용 0.4) */
  loopTempo: 0.8,
  /** 뚱~ 기준 시간(초, tempo 전) */
  thudDuration: 0.55,
  thudCrouchDuration: 0.1,
  thudCrouchSx: 1.18,
  thudCrouchSy: 0.8,
  /** 상승 스트레치 */
  riseSx: 0.84,
  riseSy: 1.26,
  thudRiseSx: 0.84,
  thudRiseSy: 1.26,
  thudLiftPx: 22,
  thudApexHold: 0.06,
  /** 착지 스쿼시(더 눌리게) */
  landSx: 1.38,
  landSy: 0.66,
  thudLandSx: 1.38,
  thudLandSy: 0.66,
  thudLandRecover: 0.08,
  /** 띠용 총 시간(초, tempo 전) */
  bounceDuration: 0.5,
  bounceCount: 3,
  bounceDecay: 0.5,
  bounceLift0: 9,
  bounceLifts: [9, 4, 2],
  bounceCountRange: [2, 4],
  /** 루프 바퀴 사이 정지(초) — tempo 비적용, plan이 덮어씀 */
  pauseDuration: 0.15,
  pauseRange: [0.08, 0.3],
  minPause: 0.05,
  /** 뚱 높이 지터 ± (simpleLoop면 ±8%만) */
  heightJitter: 0.15,
  /**
   * 단순 루프: 뚱─둥 둥─정지 (묵직 큰 한 번 + 같은 크기 두 박).
   * 아래 플래그 false = 구 변주 코드 보존·비활성.
   */
  simpleLoop: true,
  simpleLoopEnablePatternVariation: false,
  simpleLoopEnableSpeedBoost: false,
  simpleLoopEnableLrHeightDiff: false,
  simpleLoopEnableLrExtraBounce: false,
  simpleLoopEnableLrOffX: false,
  /** 뚱 상승/하강 (초) */
  thudRise: 0.18,
  thudFall: 0.15,
  simpleLoopThudRise: 0.18,
  simpleLoopThudFall: 0.15,
  simpleLoopThudLand: 0.08,
  /** 뚱 꼭대기 머묾(초) — 유리 터치 후 하강 전 */
  thudHangSec: 0.14,
  /** 머묾 중 납작 유지(초) */
  thudHangSquashHold: 0.05,
  /** 머묾 후반 세로 풀림 목표 */
  thudHangRelaxSy: 0.92,
  /** 둥 높이 비율 [둥1, 둥2] — 감쇠 없이 거의 동일 */
  dumHeights: [0.3, 0.28],
  /** 둥 한 번 길이(초) — 두 번 동일 간격 */
  dumDur: 0.16,
  simpleLoopBounce1Frac: 0.3,
  simpleLoopBounce1Dur: 0.16,
  simpleLoopBounce2Frac: 0.28,
  simpleLoopBounce2Dur: 0.16,
  /** 정지(초) — 다음 뚱 전 한 박 */
  restDur: [0.18, 0.22],
  simpleLoopPauseRange: [0.18, 0.22],
  /** 공중 늘어남 상한 */
  airStretchMax: { sx: 0.95, sy: 1.06 },
  simpleLoopRiseSx: 0.95,
  simpleLoopRiseSy: 1.06,
  /** 뚱 착지 눌림 */
  thudLandSxSy: { sx: 1.28, sy: 0.74 },
  simpleLoopLandSx: 1.28,
  simpleLoopLandSy: 0.74,
  /** 둥 착지 눌림 */
  dumLandSxSy: { sx: 1.18, sy: 0.84 },
  simpleLoopDumLandSx: 1.18,
  simpleLoopDumLandSy: 0.84,
  /** 좌우 엇박 — 뚱만 (둥둥 동시) */
  simpleLoopLrDelay: 0.05,
  /** 유리 터치 높이 고정 — 상향 지터/넘침 예산 OFF */
  simpleLoopHeightJitter: 0,
  simpleLoopWallOverflowFrac: 0,
  simpleLoopWallSquashSx: 1.12,
  simpleLoopWallSquashSy: 0.82,
  simpleLoopWallSquashDur: 0.05,
  simpleLoopMaxShapeDelta: 0.08,
  /** 약 N바퀴마다 변주(smallHops|doubleThud) — simpleLoop 시 OFF */
  variationEvery: [3, 4],
  /** 좌우 엇박 */
  lrDelayRange: [0.06, 0.1],
  lrHeightDiffRange: [0.1, 0.2],
  lrExtraBounceEvery: 4,
  /** 드래그 속도 반응 — simpleLoop 시 OFF */
  speedBoostMax: 1.4,
  speedDecay: 0.6,
  speedWindowSec: 0.2,
  speedRefPxPerSec: 900,
  /** 상한 */
  maxHeightMul: 1.6,
  maxBounces: 5,
  /** 유리 착지 눌림 — INSERT jelly 대비(뚱=이 값) */
  glassJellyMul: 0.25,
  glassBounceMul: 0.35,
  /** 감쇠 스프링 — 양안·유리 공유 */
  springStiffness: 320,
  springDamping: 22,
  /** 거리 반응 — 코드 보존, OFF 시 높이·박자 고정 */
  nearReactEnabled: false,
  nearHeightMul: 1.5,
  nearTimeMul: 0.7,
  nearDistPx: 420,
  /** 눈 위 대기 — 코드 보존, OFF 시 루프만 */
  eyeHoverEnabled: false,
  eyeHoverScale: 1.12,
  eyeHoverTremblePx: 0.6,
  eyeHoverTrembleHz: 14,
  /**
   * 유리 윗면 넘침→찌부 (궤적은 그대로, 접촉 중에만 경계 보정).
   * 상승 중 미리 높이 깎기·여백 패드·즉시 stick 없음.
   */
  /** 접촉면↔유리 안쪽 간격(보드 px) — 패드/상시 클램프 아님 */
  wallContactInset: 0.5,
  /**
   * WALL_SQUISH — 한 덩어리 축정렬 납작+가로 퍼짐 (곡면 휨 off).
   * sx = 1 + (1 − sy) × sxSpread
   */
  WALL_SQUISH: {
    /** false: 법선 회전·곡면 피팅 끄고 축정렬 타원만 */
    contourBend: false,
    syMin: 0.82,
    sxSpread: 0.6,
    rebound: 1.12,
  },
  /** 넘침 찌부 최소 세로 스케일 */
  wallSquashNormalMin: 0.82,
  /** 가로 퍼짐 비율: sx = 1 + (1−sy)×이 값 */
  wallSquashSxSpread: 0.6,
  /** 구 곡면-bend 경로 on/off (코드 보존, 기본 off) */
  wallContourBend: false,
  /** 접선 확장 상한(구 bend 경로용) */
  wallStretchTangentTarget: 1.35,
  /** 벽에서 떨어질 때 법선 반동 스트레치 */
  wallReboundStretch: 1.12,
  /** 반동 구간(초) */
  wallReboundTime: 0.1,
  /** 최종 윤곽 내부 검사 샘플 수 */
  wallContourSamples: 32,
  /** 접촉 순간 유리 jelly (충돌 구간 진입 1회) */
  wallContactJellyMul: 0.14,
  /** 넘침 기준 길이(보드 px). 이만큼이면 sy≈min */
  wallOverflowRefPx: 28,
  /** 하위 호환 */
  wallSquashNormal: 0.6,
  wallStickTime: [0.05, 0.08],
  wallMinTangentFrac: 0.5,
  wallContactSyMin: 0.6,
  wallContactSxMax: 1.24,
  wallContactExtraWall: 0,
  /** 놓기·INSERT 스프링 복귀 타임아웃(초) */
  stopTimeout: 0.55,
};

/**
 * 드래그 INSERT — 유리 눈(∞) 안에 놓으면 들어감.
 * DRAG.targets 6개 동일. 눈 밖이면 기존 복귀만.
 * insertStyle: "jelly"(기본) | "swallow" | "fade" — 후자 둘 보존.
 */
export const INSERT = {
  enabled: true,
  /** "jelly" | "swallow" | "fade" */
  insertStyle: "jelly",
  /** fade: 빨려 들어가는 시간(초) */
  suckDuration: 0.5,
  /** fade: 최종 배율(restScale 대비) */
  suckEndScale: 0.2,
  /** fade: 마지막 N초 유리 뒤 전환 */
  behindLead: 0.15,
  /** swallow: 빨려 들어가는 시간(초) */
  swallowDuration: 0.55,
  /** swallow: 진행 방향 축 회전 수(1~1.5) */
  swallowSpins: 1.25,
  /** swallow: 최종 배율 */
  swallowEndScale: 0.15,
  /** swallow: 마지막 N초 — 유리 뒤·동공 앞 레이어 */
  swallowBehindLead: 0.16,
  /** swallow: 동공 검은 원 안(반지름×이 비율)일 때만 레이어 전환·소멸 */
  swallowInPupilFrac: 0.55,
  /** 꿀꺽: 받은 쪽 동공만 잠깐 커짐 (swallow) */
  gulpScale: 1.08,
  /** 꿀꺽 지속(초) — 이후 양안 띠용 */
  gulpDuration: 0.12,
  /** jelly: 유리 표면으로 떨어지는 시간(초) */
  jellyDropDuration: 0.18,
  /** jelly: 닿는 순간 납작(세로 배율) */
  jellySquashY: 0.9,
  /** jelly: 닿는 순간 옆으로(가로 배율) */
  jellySquashX: 1.08,
  /** jelly: 유리 뒤에서 제자리 소멸 시간(초) */
  jellyVanishDuration: 0.35,
  /** jelly: 눈 전체 출렁 시간(초) */
  jellyDuration: 0.9,
  /** jelly: 가로 진폭 (1+amp ↔ 피크≈1.06) */
  jellyAmpX: 0.06,
  /** jelly: 세로 진폭 (반대 위상, 피크≈0.95) */
  jellyAmpY: 0.05,
  /** jelly: 감쇠(클수록 빨리 멈춤) */
  jellyDamp: 5.2,
  /** jelly: 출렁 주기(초) */
  jellyPeriod: 0.26,
  /**
   * 다음 단계: 부딪힌 지점 기준 물결 셰이더.
   * 아직 미구현 — 자리만 예약.
   */
  rippleFromImpact: false,
  /**
   * 동공 띠용 배율 키(공유 1개 → 좌·우 동시).
   * jelly는 출렁과 같은 시작점. 1.0→1.18→0.9→1.06→0.98→1.0
   */
  bounceKeys: [1.0, 1.18, 0.9, 1.06, 0.98, 1.0],
  /** 띠용 전체 시간(초) */
  bounceDuration: 0.9,
  /** 넣은 뒤 원래 자리로 다시 나타남 */
  respawn: true,
  /** 숨김 → 등장까지 대기(초) */
  respawnDelay: 1.2,
  /** 퐁 등장 시간(초) */
  respawnDuration: 0.3,
  /** 등장 오버슈트 배율 */
  respawnOvershoot: 1.05,
  /** 등장 시작 배율 */
  respawnStartScale: 0.2,
  /**
   * 드래그 중 커서가 눈 안일 때 유리 테두리 광 추가 세기
   * (반사 intensity에 곱해지는 가산: 1 + boost×hint).
   */
  rimGlowBoost: 1.1,
  /** 테두리 광 on/off 보간 */
  rimGlowLerp: 0.2,
};

/**
 * stoneBook INSERT 완료 시 화면이 물로 차오르는 효과 (코드만, 이미지 없음).
 * 정면에서 본 수조 옆면 — 수면 아래만 처리, 위는 원본 픽셀 유지.
 */
export const WATER = {
  enabled: true,
  /** 트리거 대상 오브젝트 */
  trigger: "stoneBook",
  /** 차오름(초) — 처음 빠르게 → 위로 갈수록 느림 */
  riseDuration: 2.2,
  /** 가득 찬 뒤 머무름(초) — holdMode "auto"일 때만 사용 */
  holdDuration: 1.5,
  /** 빠짐(초) — 위에서 아래로. ESC·하늘 클릭 나가기 */
  drainDuration: 1.8,
  /**
   * "stay"(기본): 차오른 뒤 유지. 나가기는 exitKeys / exitClickSky.
   * "auto": holdDuration 후 자동 배수.
   */
  holdMode: "stay",
  /**
   * 최종 수면 기준. "O-mid": WHO AM D의 O 잉크 세로 가운데(실측).
   * 없으면 fillHeight 비율 사용.
   */
  finalLevelRef: "O-mid",
  /** finalLevelRef 없을 때 폴백: 화면(오버플로 포함) 높이 비율 */
  fillHeight: 0.95,
  /** riseDuration이 기준이 되는 fillHeight(속도 유지용). 최종 높이가 줄면 시간∝축소 */
  riseDurationRefFill: 0.95,
  /** 수면 물결 진폭(px) — 차오름·배수 중 */
  waveAmpMin: 8,
  waveAmpMax: 14,
  /** 물결 흐름 속도 — 차오름·배수 중 */
  waveSpeed: 1.35,
  /** 깊이 흡수(물 색 섞임) — 깊을수록 진한 파랑 */
  depthAbsorb: 0.0011,
  /** 깊이 밝기 감쇠(1/px) — 이전 페이지용(물 색과 별도) */
  depthDarken: 0.00035,
  /** 수면 근처 물 색 — 맑은 하늘빛 파랑 RGB 0~1 */
  scatterColor: [0.52, 0.78, 0.98],
  /** 깊은 곳 물 색 — 진한 남색 RGB 0~1 */
  absorbColor: [0.05, 0.12, 0.4],
  /**
   * 기울어진 수면 띠(구버전). false=끄기(코드 보존).
   * 수면은 물 영역 위쪽 경계 + 하이라이트/글로우로만 표현.
   */
  surfaceBandEnabled: false,
  /** 수면 띠 두께(px) — surfaceBandEnabled일 때만 */
  surfaceBandPx: 16,
  /** 수면 띠 좌우 기울기(px) — surfaceBandEnabled일 때만 */
  surfaceTiltPx: 12,
  /** 수면 하늘 반사 세기 0~1 — surfaceBandEnabled일 때만 */
  surfaceReflect: 0.62,
  /** 수면 경계 하이라이트 두께(px) 1~2 */
  surfaceEdgePx: 1.6,
  /** 수면 바로 아래 밝은 글로우 두께(px) */
  surfaceGlowPx: 20,
  /** 수면 가장자리 하이라이트 세기 */
  surfaceEdgeHilite: 0.75,
  /** 수면 밑 은빛(전반사) 띠 — surfaceBandEnabled일 때만 */
  tirBandPx: 18,
  /** 전반사 띠 세기 0~1 — surfaceBandEnabled일 때만 */
  tirStrength: 0.32,
  /** 굴절 왜곡 세기(대략 px) — 수면 근처 최대 */
  distortionPx: 4.2,
  /** 동공 영역 왜곡 배수(1=동일, 0.3=30%) */
  pupilDistortMul: 0.3,
  /** 커스틱(둥근 셀 그물) — 0=끄기(코드 보존) */
  causticStrength: 0,
  /** 커스틱 이동 속도 */
  causticSpeed: 0.35,
  /**
   * 차오름 완료 후 뒤 굴절·거품·오브제 움직임이 잦아드는 시간(초).
   * 끝나면 수면은 settleWave* 찰랑으로 계속 출렁. 배수 시작 시 뒤 효과도 다시 살아남.
   */
  settleDuration: 0.8,
  /** 다 찬 뒤 수면 찰랑 진폭(px) */
  settleWaveAmpMin: 6,
  settleWaveAmpMax: 10,
  /** 다 찬 뒤 수면 찰랑 속도 */
  settleWaveSpeed: 1.15,
  /** 가끔 지나가는 큰 물결 주기(초) */
  settleBigWaveEvery: 2.6,
  /** 큰 물결 추가 진폭(px) */
  settleBigWaveAmp: 14,
  /**
   * 수면 아래 이전 페이지 어둡기(깊이 보간). 수면 위는 적용 안 함.
   * 가장 깊은 곳 밝기 ≈ pageBrightMin(0.35~0.45). 물 색에는 미적용.
   */
  pageBrightMin: 0.4,
  pageSatMin: 0.45,
  /** 깊이 정규화에 쓰는 화면 비율(fillHeight 기준). 클수록 천천히 어두워짐 */
  pageDimDepthScale: 0.92,
  /** 나가기 키 (KeyboardEvent.key) */
  exitKeys: ["Escape"],
  /** 수면 위 빈 하늘 클릭으로 나가기 */
  exitClickSky: true,
  /**
   * 물속 레이어(새 페이지 자리). 이전 페이지 어둡기·블러에서 제외.
   * 책·금붕어는 여기(깊이층)에 둔다.
   */
  underLayerEnabled: true,
  /**
   * 수면 아래 이전 페이지 블러 최대(보드 px≈CSS px).
   * 깊이 보간(depthT)으로 0→blurMaxPx. 수면 위=0. 형태만 남을 정도.
   * 플래그 보존 — pageBlurEnabled=false면 적용 안 함(오브젝트 디졸브로 대체).
   */
  blurMaxPx: 14,
  /** false면 페이지 블러 OFF(blurMaxPx·셰이더·CSS 경로 보존) */
  pageBlurEnabled: false,
  /** true면 유리 눈+동공은 블러 제외(어둡기는 유지) */
  blurExcludeEye: true,
  /** 눈 블러 제외 경계 페더(보드 px) — 딱 잘림 금지 */
  blurEyeFeatherPx: 12,
  /**
   * 뒤 오브젝트: 수면이 높이를 지나는 순간부터 fadeDur초 동안
   * 물빛 틴트+투명+살짝 가라앉으며 사라짐. 다 찬 뒤 visible=false.
   * 배수 시 반대(위→아래)로 복귀. WHO AM D·HTML은 대상 아님.
   */
  objectDissolve: {
    enabled: true,
    fadeDur: 0.4,
    sinkPx: 32,
    /** scatterColor에 가깝게 물들임 RGB 0~1 */
    tint: [0.45, 0.68, 0.92],
    tintMix: 0.72,
  },
  /**
   * 깊이층 슬롯 — 금붕어가 층 사이 지나갈 때 공유.
   * 책 자체 블러는 쓰지 않음(이전 페이지 블러와 별개).
   */
  bookLayers: {
    front: { z: 1450, scale: 1, blur: 0, dim: 1, bobAmp: 4.5 },
    mid: { z: 1250, scale: 1, blur: 0, dim: 1, bobAmp: 3.2 },
    back: { z: 1050, scale: 1, blur: 0, dim: 1, bobAmp: 2.2 },
  },
  /** finalLevel 도달 후 책 등장까지(초) */
  bookRiseDelay: 0.1,
  /** 물이 이만큼(fill01) 차면 책 올라오기 시작 — rise 끝(easeOut 꼬리)까지 안 기다림 */
  bookStartFill: 0.85,
  /** 책 한 권씩 등장 간격(초) */
  bookRiseStagger: 0.06,
  /** 나가기 시 책 가라앉는 총 시간(초) */
  bookSinkDur: 0.3,
  /** 떠 있는 동안 위아래 흔들림(보드 px) — 책마다 2~5 범위로 분산 */
  bookBobAmp: 3.5,
  /** 목표 권수(books 배열 길이 기준, 참고용) */
  bookCount: 14,
  /** 바닥 여백(보드 px) — 가장 아래 책 아랫면 ≥ 이 값 */
  bookFloorClearPx: 60,
  /** 표지 법선·카메라(+Z) 내적 하한 */
  bookCoverDotMin: 0.3,
  /**
   * 레거시(수면 띠 배치). 산란 배치는 books[].boardX/Y 사용.
   */
  bookSurfaceDepthRange: [30, 150],
  /**
   * 회전 범위(도). 정면 금지 — 책마다 완전 제각각(짝 패턴 금지).
   */
  bookRotRange: {
    x: [18, 58],
    y: [18, 62],
    z: [6, 38],
  },
  /** 크기 3종 */
  bookScales: { s: 0.72, m: 0.96, l: 1.22 },
  /** 전체 책 배율 — 1.6이면 대≈화면 높이 1/5 */
  bookScaleMul: 1.6,
  /** 기준 좌표 흔들림(보드 px) */
  bookJitterPx: 40,
  /** 화면 가장 여백(보드 px) */
  bookMarginPx: 72,
  /**
   * 물속 산란 서가. 간격 넉넉·겹침≤2·동공 비가림·바닥≥60.
   * 표지 각도는 waterBooks.ensureCoverFacing으로 보정.
   */
  books: [
    {
      id: "p01",
      cluster: "TL",
      layer: "mid",
      model: "assets/models/stone-book.glb",
      boardX: 120,
      boardY: 280,
      z: 1380,
      scale: 0.96,
      rotX: -42,
      rotY: 38,
      rotZ: -22,
    },
    {
      id: "p02",
      cluster: "TL",
      layer: "front",
      model: "assets/models/stone-book.glb",
      boardX: 280,
      boardY: 200,
      z: 1510,
      scale: 1.22,
      rotX: 28,
      rotY: -48,
      rotZ: 16,
    },
    {
      id: "p03",
      cluster: "TC",
      layer: "back",
      model: "assets/models/stone-book.glb",
      boardX: 480,
      boardY: 255,
      z: 1090,
      scale: 0.72,
      rotX: -18,
      rotY: 52,
      rotZ: 28,
    },
    {
      id: "p04",
      cluster: "TC",
      layer: "mid",
      model: "assets/models/stone-book.glb",
      boardX: 720,
      boardY: 195,
      z: 1280,
      scale: 0.96,
      rotX: 44,
      rotY: -26,
      rotZ: -12,
    },
    {
      id: "p05",
      cluster: "TR",
      layer: "front",
      model: "assets/models/stone-book.glb",
      boardX: 1180,
      boardY: 240,
      z: 1460,
      scale: 1.22,
      rotX: -34,
      rotY: -42,
      rotZ: 20,
    },
    {
      id: "p06",
      cluster: "TR",
      layer: "back",
      model: "assets/models/stone-book.glb",
      boardX: 980,
      boardY: 175,
      z: 1140,
      scale: 0.72,
      rotX: 24,
      rotY: 48,
      rotZ: -28,
    },
    {
      id: "p07",
      cluster: "TR",
      layer: "mid",
      model: "assets/models/stone-book.glb",
      boardX: 1320,
      boardY: 210,
      z: 1330,
      scale: 0.96,
      rotX: -48,
      rotY: 22,
      rotZ: 10,
    },
    {
      id: "p08",
      cluster: "MR",
      layer: "front",
      model: "assets/models/stone-book.glb",
      boardX: 1360,
      boardY: 380,
      z: 1490,
      scale: 1.22,
      rotX: 38,
      rotY: -34,
      rotZ: -18,
    },
    {
      id: "p09",
      cluster: "MR",
      layer: "mid",
      model: "assets/models/stone-book.glb",
      boardX: 1280,
      boardY: 520,
      z: 1210,
      scale: 0.96,
      rotX: -28,
      rotY: 55,
      rotZ: 14,
    },
    // 아래 — 바닥 여백≥60 (센터≈700, 대형 반경≈200 → bottom≈900)
    {
      id: "p10",
      cluster: "BR",
      layer: "back",
      model: "assets/models/stone-book.glb",
      boardX: 1340,
      boardY: 700,
      z: 1060,
      scale: 0.72,
      rotX: 50,
      rotY: -20,
      rotZ: -24,
    },
    {
      id: "p11",
      cluster: "BR",
      layer: "front",
      model: "assets/models/stone-book.glb",
      boardX: 1120,
      boardY: 720,
      z: 1420,
      scale: 1.22,
      rotX: -16,
      rotY: -50,
      rotZ: 32,
    },
    {
      id: "p14",
      cluster: "BL",
      layer: "front",
      model: "assets/models/stone-book.glb",
      boardX: 320,
      boardY: 730,
      z: 1470,
      scale: 1.22,
      rotX: 18,
      rotY: 46,
      rotZ: -30,
    },
    {
      id: "p16",
      cluster: "BL",
      layer: "back",
      model: "assets/models/stone-book.glb",
      boardX: 150,
      boardY: 680,
      z: 1080,
      scale: 0.72,
      rotX: 44,
      rotY: 26,
      rotZ: 18,
    },
    {
      id: "p17",
      cluster: "ML",
      layer: "front",
      model: "assets/models/stone-book.glb",
      boardX: 110,
      boardY: 480,
      z: 1440,
      scale: 1.22,
      rotX: -22,
      rotY: 50,
      rotZ: -16,
    },
  ],
  /** 셰이더 장식 거품 — 책 팝 InstancedMesh와 겹치므로 끔 */
  bubbleCount: 0,
  /** 거품 상승 속도(화면 높이/초 스케일) */
  bubbleSpeed: 0.18,
  /** 거품 반지름(px) */
  bubbleRadiusPx: 3.5,
  /**
   * 금붕어(최적화 GLB). hold에서만 활성.
   */
  fish: {
    enabled: true,
    model: "assets/models/Golden-opt.glb",
    /** 보드 기준 몸길이 ≈ 이 값(px) */
    scale: 150,
    maxSpeed: 1100,
    accel: 2600,
    arriveRadius: 120,
    idleRadius: 20,
    turnFlipDur: 0.25,
    pitchMax: 25,
    /** 헤엄 3/4 옆모습(도) — 카메라 쪽 */
    viewYaw: 22,
    /** 꼬리 흔들 축 x|y|z — 비우면 자동 선택 */
    tailAxis: "",
    faceFrontDelay: 0.6,
    faceFrontDur: 0.35,
    tiltEvery: [2, 4],
    tiltDeg: 12,
    tailAmp: 0.38,
    tailHz: 2.4,
    headRadius: 0.25,
    /** rise 중 이 fill01부터 등장 */
    appearAtFill: 0.2,
    /** 등장 페이드(초) */
    appearFadeDur: 0.3,
    /** 스폰: 화면 바닥에서 이만큼 위(보드 px) */
    spawnBottomOffset: 120,
    z: 1520,
    /**
     * 혼잣말 — 문구·문장부호 그대로(임의 수정 금지).
     * 한 줄 표시, 순서 무작위, 같은 대사 연속 금지.
     */
    lines: [
      "이 책...읽었는데",
      "좋은 문구 밑줄 쳐놨는데 분명",
      "제목이 익숙한데 읽었던가..",
      "결말이..기억이 안 나. 주인공 죽었어??",
      "아..이거 뭐더라 분명 본거같은데",
    ],
    subtitleFont: "Pretendard",
    subtitleSize: 13,
    subtitleHold: 2.4,
    subtitleGap: [1.2, 2],
    /** 머리 기준 [옆, 위] 보드 px — 위는 음수(보드 Y↓) */
    subtitleOffset: [16, -24],
    /** 등장 후 이 시간(초)부터 혼잣말 */
    subtitleStartDelay: 1,
    /** 페이드 인/아웃(초) */
    subtitleFadeIn: 0.15,
    subtitleFadeOut: 0.25,
    /** 따라가기 지연(초) */
    subtitleLag: 0.12,
    /** 이 speed01 이상이면 새 대사 시작 안 함 */
    subtitleChaseSpeed: 0.4,
  },
  /**
   * 금붕어-책 충돌 팝.
   */
  bookPop: {
    dur: 0.35,
    nudgePx: [2, 4],
    bookRespawn: false,
    popScale: 1.06,
    /** 책형 잔상 거품 개수 — 크게·적게 */
    ghostCount: [10, 15],
    bubbleSizeMid: [32, 50],
    bubbleSizeBig: [60, 110],
    bubbleSizeTiny: [14, 20],
    /** 큰 거품 비율 */
    bigRatio: 0.18,
    /** 잔상 머묾(초) / 흩어짐 창(초) / 상승 배율 */
    ghostHold: 0.8,
    ghostDisperse: 1.2,
    riseSpeedMul: 1.8,
    /** 수면 군집 크기 · 상한(목표 아님) · 톡 주기 */
    surfaceClusterSize: [2, 4],
    surfaceMax: 24,
    surfacePopEvery: [4, 6],
    /** @deprecated 닿으면 터짐으로 대체 — 푸시 미사용 */
    fishPushPx: 0,
    /** 상승(hold·rise) 충돌 대상 — 유리 눈 제외 */
    riseHitTargets: ["books", "fish"],
    riseHitPop: true,
    /** 자기 책 제외(잔상 출처) */
    riseHomeBookGrace: 0.55,
    /** 상승 시작 후 이 시간(초) 지나야 책 충돌 */
    riseHitDelay: 0.22,
    /** 거품 히트 반지름 = 보이는 링(meshR) × 이 값 */
    bubbleHitScale: 0.9,
    /** 수면 거품 충돌 대상 — 유리 눈 제외 */
    surfaceHitTargets: ["rise", "fish", "books"],
    /** OFF 보존: bubble.png 스크린 합성 경로 */
    bubbleTex: "assets/fx/bubble.png",
    bubbleBlend: "screen",
    bubbleLens: false,
    bubbleLensMag: [1.1, 1.2],
    bubbleRandRot: true,
    bubbleRandFlip: true,
    /** 절차적 거품 셰이더 조절값 */
    lensMag: [1.04, 1.12],
    innerBright: 0.06,
    rimBand: [0.88, 1.0],
    rimStrength: 0.6,
    rimBottomRatio: 0.35,
    outerGlow: 0.2,
    rimJitter: 0.25,
    shapeAspect: [0.92, 1.06],
    hlAngleJitter: 35,
    hlSize: [0.1, 0.18],
    hl2Chance: 0.6,
    bubbleAlpha: [0.65, 1.0],
    highlightSize: 0.14,
    /** 밝은 배경용 옅은 물색 파랑 그림자 */
    brightBgEdge: [0.22, 0.42, 0.72],
    brightBgEdgeStrength: 0.4,
    /** 상승 분리·수면 히트팝 */
    sepStiffness: 48,
    sepDamping: 22,
    sepMaxStepRatio: 0.05,
    riseOverlapAllow: 0.3,
    surfaceHitPop: true,
    surfaceHitRatio: 0.95,
    surfaceHitPopDur: 0.22,
    seatHandoffDur: 0.2,
    /** 터짐(찢어짐) 연출 — shrink-fade 금지 */
    popDur: 0.22,
    popSwell: 1.06,
    popTearTime: 0.08,
    popDroplets: [3, 6],
    popDropletSize: [3, 6],
    popRippleScale: 1.8,
    popRippleDur: 0.3,
    popFlash: 0.06,
  },
  /**
   * true면 잠긴 오브제가 수면을 따라 살짝 떠오르며 흔들림.
   * 빠지면 원래 자리. 기본 false.
   */
  floatObjects: false,
  /** floatObjects일 때 떠오름 최대(보드 px) */
  floatLiftMax: 18,
  /** floatObjects 흔들림 진폭(보드 px) */
  floatBobAmp: 5,
  /**
   * true: 물 찬(hold) 동안 HTML 글자를 RT에 스탬프(책보다 뒤).
   * rise/drain은 DOM HTML 유지 — 전환 깜빡임 최소화.
   */
  stampHtmlLabels: true,
  /**
   * 수면 아래 HTML 글자 틴트 — 크기·위치·자간 불변, 색만.
   * 수면이 글자 높이를 지날 때부터 fadePx에 걸쳐 적용·배수 시 복귀.
   */
  htmlTextTint: {
    enabled: true,
    /** 주변 물 배경 참고 RGB (캡처 ≈96,140,198) */
    waterBg: [96, 140, 198],
    /** EYE DARE YOU 목표색 — 물 배경보다 조금만 밝게 */
    subtitle: [135, 168, 212],
    /** DRAG & INSERT·화살표 목표색 — 물 배경보다 조금만 어둡게(남색) */
    insert: [45, 65, 105],
    /** 목표색으로 섞는 비율 0~1 */
    subtitleMix: 1,
    insertMix: 1,
    /** 수면 통과 시 페이드 두께(보드 px) */
    fadePx: 32,
  },
};

/**
 * 츄츄 자세 트리거 — 한곳에서 조절.
 * highfive: 게이지≈0.5에서 1회 '쑥' (base↔wave 연계)
 */
export const POSE_TRIGGERS = {
  highfive: { gaugeMin: 0.5, cooldownSec: 8 },
  dissolveSec: 0.08,
};

/**
 * 츄츄 INSERT → 리깅 누운 고양이 배 쓰다듬기.
 * 모델: chuchu-belly-rig-v2.glb + pose wave. stretch 없음.
 */
export const CHUCHU_BELLY = {
  enabled: true,
  /** 이전 츄츄(tail4) — 하이파이브 모델과 같은 정면 각도·크기. v2로 돌아가려면 rig:"v2" + model v2 */
  rig: "v2",
  /** v2(앞발 리깅 + 꼬리 리깅 합본) + 목 Bone_030 −20° 구워넣음 */
  model: "assets/models/chuchu-belly-rig-v2d.glb",
  /** 기본 그룹 회전 — 앞으로 32° 숙여 이전(tail4) 구도: 꼬리·뒷발 위, 앞다리 대각선 아래. 뼈 회전은 그룹 로컬 Z */
  /** tail4 자세와 같은 부위 9곳이 겹치도록 계산한 각도 */
  yawDeg: 0.4,
  pitchDeg: 29.4,
  rollDeg: 3.5,
  /** 하이파이브 자리: 인사 대신 기지개 — 앞다리 중간(Bone_034·033)만 쭉 뻗었다 돌아옴 */
  hfInPlace: true,
  stretchBoneA: "Bone_034",
  stretchBoneB: "Bone_033",
  stretchMidDeg: 20,
  stretchLowDeg: -12, // 화면에서 확인: 이 조합이 앞다리를 오른쪽 바깥으로 쭉 뻗음(+45/+25는 발이 말려 올라감)
  stretchUpDur: 0.4,
  stretchHoldSec: 0.6,
  stretchDownDur: 0.45,
  /** 평소 고개 우하단으로 내림(Bone_030) — 만지면 듦 */
  headDownZ: -22,
  headDownX: 10,
  /** 얼굴을 사용자 쪽으로 돌림(Bone_030 모델 Y) — 렌더 확인값 */
  headGazeY: 15,
  poses: {
    base: {
      model: "assets/models/chuchu-belly-rig-v2d.glb",
      scale: 1,
      /** tail4 화면 위치와 겹치게 계산한 값 */
      position: [-0.153, 0.519, 0.185],
    },
    wave: {
      model: "assets/models/chuchu-belly-pose-wave.glb",
      /** wrap 회전 상쇄(정면 유지) + base(pitch32) 귀 끝 중점·간격 맞춤 */
      /** tail4 기준 얼굴 맞춤 (실제 화면 확인값) */
      scale: 0.668,
      position: [-0.129, 0.275, 0],
      rotationY: 0,
    },
  },
  poseTriggers: POSE_TRIGGERS,
  /** 보드 가로(px) — 머리 크기가 이전(tail4)과 비슷해지는 값 */
  widthPx: 782,
  /** 츄츄 전체 위로(보드 px) — 몸 윗선이 ▼ 자리 중간까지 */
  liftBoardPx: 36,
  /** 배 장면 동공 찌부 정도 */
  pupilSquish: 0.3,
  pupilSquishReach: 0.18,
  /** 찌부 가로 퍼짐 / 안쪽 끝 들림 각도 / 양쪽 벌림 */
  pupilWiden: 0.55,
  pupilTiltDeg: 20,
  pupilSpread: 0.1,
  boardX: null,
  boardY: null,
  earAlignBoardY: null,
  screenMarginPx: 18,
  appearDur: 0.4,
  exitDur: 0.35,
  /** 배 장면이 켜져 있을 때 기존 퇴장(beginExit)을 부르는 키 */
  exitKeys: ["Escape"],
  sceneFadeDur: 0.4,
  sceneSinkPx: 28,
  /** DRAG & INSERT·▼ — HTML 숨기고 3D 스탬프(츄츄 뒤) */
  hideInsertLabelInBelly: false,
  stampHtmlLabels: true,
  /** 라벨 플레인 z (츄츄 z보다 뒤, sceneFront라 눈보다 앞) */
  labelZ: 3800,
  petGainPerPx: 0.0012, // 0.0024면 한 번 쓸면 바로 하이파이브 → 절반으로
  petDecay: 0.22,
  bellyHalfWidth: 0.42,
  normalDotMin: 0.2,
  headExcludeR: 0.26,
  legExcludeR: 0.16,
  pressRadius: 60,
  pressDepth: 6,
  breathPeriod: [3, 2],
  breathAmp: 0.012,
  /** 접은 앞발 꼼지락 — Bone_024 ±25°, Bone_023 ±15° */
  kneadDeg024: 25,
  kneadDeg023: 15,
  /** 접은 앞발 앞뒤(몸에서 들었다 놓기) — Bone_024 모델 X, 렌더 확인 ±30까지 깨짐 없음 */
  kneadXDeg: 28,
  kneadSideSec: 1.0,
  kneadTapSec: 0.42,
  kneadPeriod: 0.7,
  pawPhaseLag: 0.08,
  /** 귀 까딱 */
  earFlickDeg: 10,
  earFlickInterval: [2, 5],
  earPetDeg: 22,
  earPetDur: 0.25,
  /** 뒷다리 */
  hindTwitchDeg: 10,
  hindSideInterval: [0.6, 1.4],
  hindLiftInterval: [0.8, 1.6],
  /** 꼬리 채찍 — 살랑임 없음 */
  tailEnabled: true,
  tailFirstTapCount: 3,
  tailTapGap: 0.2,
  tailPetInterval: [0.6, 1.4],
  tailPetIntervalMin: 0.5,
  tailIdleInterval: [2, 4],
  tailIdleTipDeg: 10,
  tailSegMaxDeg: 25,
  tailAmpScale: 1.5,
  /** 발차기 — 묵직하게. Bone_015는 down 40 / up 10 */
  kickDeg: 40,
  kickKneeDeg: 25,
  kickInterval: 0.22,
  kickFold: 0.09,
  kickStrike: 0.13,
  kickCount: [4, 5],
  /** 감싸 안기 — 023·022 마디당(도) */
  kickPawDeg: 12,
  kickHeadDeg: 18,
  kickEarDeg: -20,
  kickTailDeg: 20,
  /** Bone_019만 (Bone_000 금지). 래퍼 ±3px 병행 */
  kickBodyDeg: 2,
  kickWrapBobPx: 3,
  kickSettle: 0.5,
  cooldown: 2,
  /** 위로 든 뒷다리 Bone_008: +내림 / −올림 */
  hindLiftDownDeg: 40,
  hindLiftUpDeg: 10,
  /** 스프링 — 임계감쇠 해석해, 강성 낮춤 */
  springStiffness: 450,
  kickSpringStiffness: 800,
  dtMax: 1 / 30,
  substep: 1 / 240,
  angleClampMul: 1.15,
  idleTiltZ: -4,
  /** 쓰다듬 중 목표 눈 감김 */
  petLid: 1,
  /** 배 쓰다듬기 눈 감김: 최대 유지(초) / 다시 감기까지 간격(초) / 손 뗀 뒤 뜨는 시간(초) */
  lidBellyMaxSec: 0.1, // 배: 깜빡 한 번만. 오래 감기는 얼굴(머리) 만질 때만
  lidBellyGapSec: 2.5,
  lidReopenAfter: 0.15,
  headLid: 1,
  lidCloseDur: 0.04, // 중간(반쯤 감긴) 프레임 최소화 → 잔상 방지
  lidOpenDur: 0.06,
  headLeanDeg: 3,
  /** 머리 반응(귀 젖힘·눈 감음) 나오려면 머리 위를 이만큼(px) 문질러야 함 */
  headRubPx: 250,
  headRubDecay: 100,
  headLeanDur: 0.25,
  /** 감은 눈 텍스처 (바인드 좌표 마스크) */
  closedMap: "assets/models/chuchu-belly-v2-closed-basecolor.jpg",
  closedMask: "assets/models/chuchu-belly-v2-closed-mask.png",
  eyeL: { cx: 0.955, cy: 1.24, top: 1.28, bot: 1.2, x0: 0.907, x1: 0.999 },
  eyeR: { cx: 1.181, cy: 1.215, top: 1.253, bot: 1.177, x0: 1.125, x1: 1.237 },
  lidEdge: 0.004,
  blinkClose: 0.03,
  blinkOpen: 0.05,
  blinkEvery: [2.5, 5],
  /** 하이파이브 쑥 */
  hfEnterDur: 0.2,
  hfDissolveSec: 0.08,
  hfExtendDur: 0.25,
  hfHoldSec: 1.2,
  hfRetractDur: 0.18,
  hfSettleDur: 0.3,
  hfBaseArmA: 25,
  hfBaseArmB: 25,
  hfWaveStartA: -20,
  hfWaveStartB: -10,
  /** 털 자국(텍스처만, 메시 찌그러짐 없음). 손가락 연동이 켜지면 굵기×배율로 덮인다 */
  furRadius: 95,
  /** 검지 끝 굵기(보드 px)에 자국 폭을 맞춘다 */
  furRadiusFromFinger: true,
  furRadiusMul: 4,
  /** true면 자국이 거의 안 사라지고 결이 쌓인다. 장면을 나갔다 들어오면 맵은 비운다 */
  furPersist: false,
  /** 털 효과는 만진 자리 3D 반경(모델 단위) 안에서만 */
  furR3d: 0.14,
  furShiftPx: 14,
  /** 문지른 결. fdir에 수직인 1D 노이즈 줄의 촘촘함 */
  furGrooveStripeDensity: 180,
  furGrooveStripeAmt: 0.35,
  /** 털이 자라는 방향. 보드 화면 기준, 머리 쪽에서 꼬리 쪽. +x 오른쪽, +y 아래 */
  furGrainDir: [1, 0.3],
  /** 순결은 밝고 매끈, 역결은 어둡고 거칠게. 0.25 */
  furGrainContrast: 0.25,
  furSheen: 0.2,
  /** 회복 속도. 작을수록 자국이 오래 남음. 1.1 은 예전 1.6보다 조금 김 */
  furRecover: 1.1,
  furMapSize: 256,
  debug: false,
  z: 4200,
  /**
   * 츄츄 배 장면에서만 — 기본 커서 대신 손(hand) 3D를 커서로.
   * 판정은 포인터 좌표 그대로. 여기 값은 보이는 손만.
   * 터치·reduced motion이면 꺼짐.
   */
  handCursor: {
    enabled: true,
    /**
     * 검지 방향. 0 = 화면 오른쪽(3시), 반시계로 위. 60 = 1시.
     * 손 몸통은 그 반대(7시)로 이어진다. 회전은 검지 축·손바닥 법선의 quaternion.
     */
    fingerClockDeg: 60,
    /**
     * "down" = 손바닥 법선이 검지 아래(4시)이고 화면 안쪽으로 20°.
     * 손등 윗면은 그 반대(10시)에서 카메라 쪽으로 약간 보인다.
     */
    palmFacing: "down",
    /** 검지 축 추가 롤(도). down 방향은 법선으로 이미 정해지므로 기본 0. 피벗은 검지 끝 */
    rollDeg: 0,
    /** 추가 피치(도). 양수면 손목이 더 화면 안쪽으로. down 의 20° 와 겹치지 않게 기본 0 */
    pitchDeg: 0,
    /** 화면 세로축 거울. 이 구도는 반전 없이 왼쪽 아래에서 들어온다 */
    mirrorX: false,
    /** 장면 손(uniformScale) 대비. 츄츄 몸통에 얹히는 크기 */
    scale: 0.75,
    /** 검지 끝 미세 보정(보드 px). 회전은 끝 기준이라 기본 0. +x 오른쪽, +y 아래 */
    tipOffset: [0, 0],
    /** 포인터 추종 지연(초). 짧을수록 바로 붙음 */
    followLag: 0.02,
    /** 문지를 때 손목이 이동 방향으로 기우는 최대(도). 과하지 않게 */
    followTilt: 6,
    /** 이 속도(보드 px/초)에서 followTilt가 최대 */
    tiltVel: 1400,
    tiltLag: 0.07,
    /** 문지르는 동안 손바닥 쪽으로 눌리는 정도(0–1). 털을 쓸 정도만 */
    pressSquish: 0.1,
    /** 문지르는 동안 검지 끝이 표면(손바닥 법선) 쪽으로 내려앉는 거리(보드 px) */
    pressSinkPx: 2.5,
    /** 검지 끝이 몸 위에 있을 때만. offset 은 보드 px, +x 오른쪽 +y 아래 */
    contactShadow: {
      enabled: true,
      opacity: 0.25,
      size: 1,
      offset: [5, 7],
    },
    /** 문지르는 동안 까딱(도) */
    pressFlick: 2,
    /** 가만히 있을 때 둥실(보드 px, 주기 초) */
    idleAmp: 4.5,
    idlePeriod: 2.8,
    /** 츄츄(4200)·라벨(3800)보다 앞. 카메라 z=5000 */
    z: 4900,
    /** 등장 시 아래에서 붙는 거리(보드 px). 탄성은 츄츄 appear와 같음 */
    risePx: 128,
  },
};

/**
 * 나토리 INSERT 완료 시 유튜브 MV 재생.
 * 첫 화면 로딩에는 포함하지 않음 — 나토리 드래그 시작 때 API 지연 로드.
 */
export const NATORI_MUSIC = {
  enabled: true,
  videoId: "d2IQpD8Wzo0",
  caption: "natori — Eureka",
  /** 일시정지 후 창이 내려가기까지(초) */
  autoHideAfterPause: 5,
  /** 플레이어 가로(px) — 16:9, 최소 200×200 */
  width: 356,
  height: 200,
  /** 등장/퇴장(초) */
  slideDuration: 0.35,
  /** YouTube 공개 URL (에러 시 링크) */
  watchUrl: "https://www.youtube.com/watch?v=d2IQpD8Wzo0",
  /**
   * 재생 중 스티커에서 💗 하트.
   * PLAYING·BUFFERING + 리스폰 완료 후. 물은 숨김.
   */
  hearts: {
    enabled: true,
    style: "emoji",
    heartsChar: "💗",
    interval: [0.45, 0.8],
    size: [26, 44],
    rise: [140, 240],
    sway: [10, 20],
    life: [1.6, 2.4],
    beatPulse: 1.08,
    max: 12,
    /** 튀어나옴(초) 0→1.15→1 */
    popDur: 0.15,
    popPeak: 1.15,
    /** 두근 주기(초) */
    beatEvery: 0.5,
    /** 가끔 2개 연속 확률 */
    doubleChance: 0.22,
  },
  /**
   * 재생 중 스티커 움직임 — 퐁(하트마다) + 들썩.
   * FLOAT·SPIN·드래그 위에 가산. 드래그 중 들썩 OFF, 스핀 중 들썩 대기.
   */
  stickerMotion: {
    enabled: true,
    /** 퐁 눌림 [가로, 세로] */
    popSquash: [1.05, 0.94],
    /** 퐁 전체(초) — 0.06 눌림 + 0.18 복귀 */
    popDur: 0.24,
    /** 퐁 기울기(도) 범위 */
    popLeanDeg: [1, 2],
    /** 들썩 좌우(도) */
    swayDeg: 4,
    swayPeriod: 1.2,
    /** 위아래 까딱(보드 px) */
    bobPx: 3,
    bobPeriod: 0.6,
    /** 일시정지 후 원자세 복귀(초) */
    stopDur: 0.4,
  },
};

/**
 * 손(hand)만 — 유리에 빨려 들어가 사라지는 순간 새 탭.
 * 다른 오브젝트에는 적용하지 않음.
 * openAt: "swallowed" = 손이 숨는 시각(jelly는 낙하+소멸).
 * openMaxDelaySec: pointerup으로부터 이 시간 안에는 연다.
 */
export const HAND_LINK = {
  enabled: true,
  url: "https://designd.me",
  openAt: "swallowed",
  openMaxDelaySec: 0.9,
  /** 팝업이 막혔을 때 "designd.me 열기"가 남아 있는 시간(초) */
  fallbackSec: 3.2,
};

/**
 * 손(hand) 스핀 시작 시 이미지 분수(스티커 빌보드).
 * 5장이 같은 포물선을 시간차 두고 따라가며 이동 중 페이드.
 * prefers-reduced-motion이면 끔.
 */
export const HAND_POP = {
  enabled: true,
  target: "hand",
  /** 교체 가능한 이미지 경로 */
  image: "assets/fx/hand-pop.jpg",
  /** 정상 가로(보드 px) = cucumberNo.w */
  widthPx: 175,
  /** 궤적: 공유 포물선(손 위→오른쪽, x≈378에서 끝) */
  trajectory: "fountain",
  /** 장 수 */
  count: 5,
  /** 출발 간격(초) */
  emitInterval: 0.12,
  /** 발사 구간(초) — interval×(count−1) 이상 */
  emitDuration: 0.6,
  /** 각 장 궤도 이동 시간(초) — 일정·매끄러운 속도 */
  travelDuration: 1.2,
  /**
   * 페이드 곡선 지수(>1이면 끝으로 갈수록 빨리 옅어짐).
   * opacity = (1 − u^fadePower) × appear
   */
  fadePower: 1.85,
  /** 등장(초) — 부드럽게 나타남 */
  appearDuration: 0.1,
  appearStartScale: 0.92,
  /** fountain 경로 */
  fountainHeightMin: 80,
  fountainHeightMax: 120,
  fadeAtBoardX: 378,
  /** 기울임 없음 */
  tiltMax: 0,
  /** 네모(라운딩 없음), 흰 테두리 없음 */
  cornerRadius: 0,
  borderPx: 0,
  borderColor: "#ffffff",
  // --- (보존·미사용) stamp 모드 키 ---
  headDuration: 1.6,
  cardLife: 0.4,
  stampDrift: 0,
  popDuration: 0.1,
  popStartScale: 0.92,
  popPeakScale: 1,
  fountainSpreadX: 0,
  fountainSpreadH: 0,
  lifeMin: 1.2,
  lifeMax: 1.2,
  fadeStart: 0,
  // --- (보존) arcRight ---
  arcHeightMin: 150,
  arcHeightMax: 220,
  arcDistMin: 250,
  arcDistMax: 350,
  gravity: 520,
  arcDropMin: 10,
  arcDropMax: 45,
  // --- (보존) spiral ---
  riseMin: 250,
  riseMax: 350,
  spiralTurnsMin: 0.5,
  spiralTurnsMax: 1.0,
  radiusStartMin: 18,
  radiusStartMax: 42,
  radiusGrow: 1.4,
};

/** 로드 실패한 경로를 모아 보고용으로 씀 */
export const loadReport = {
  failed: [],
  usedPngFallback: [],
  usedGlb: [],
  notes: [],
};
