/**
 * DRAG_WAIT 리듬 샘플러 — 바퀴 계획(plan) 기반.
 * 키프레임은 목표값만 — 실제 포즈는 호출측 감쇠 스프링이 쫓음.
 * plan은 바퀴 시작 시 확정, 도중 변경 금지.
 */

function clamp01(t) {
  return Math.max(0, Math.min(1, t));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeOutQuint(t) {
  const u = 1 - clamp01(t);
  return 1 - u * u * u * u * u;
}

function easeInCubic(t) {
  const u = clamp01(t);
  return u * u * u;
}

function easeInOutCubic(t) {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

function randRange(a, b, rnd = Math.random) {
  return a + (b - a) * rnd();
}

function landSxOf(cfg) {
  return cfg.landSx ?? cfg.thudLandSx ?? 1.38;
}
function landSyOf(cfg) {
  return cfg.landSy ?? cfg.thudLandSy ?? 0.66;
}
function riseSxOf(cfg) {
  return cfg.riseSx ?? cfg.thudRiseSx ?? 0.84;
}
function riseSyOf(cfg) {
  return cfg.riseSy ?? cfg.thudRiseSy ?? 1.26;
}

/** loopTempo 반영 기본 구간(plan pause/apex/bounceCount 없을 때) */
export function getDragWaitTiming(cfg = {}, plan = null) {
  const tempo = Math.max(0.35, cfg.loopTempo ?? 0.8);
  const thudDur = Math.max(0.16, (cfg.thudDuration ?? 0.55) * tempo);
  const bounceDur = Math.max(0.12, (cfg.bounceDuration ?? 0.5) * tempo);
  const pauseDur = Math.max(
    cfg.minPause ?? 0.05,
    plan?.pauseDur ?? cfg.pauseDuration ?? 0.15
  );
  const crouchDur = Math.min(
    thudDur * 0.32,
    Math.max(0.03, (cfg.thudCrouchDuration ?? 0.1) * tempo)
  );
  const apexHold = Math.max(
    0.02,
    plan?.apexHold ??
      Math.min(
        thudDur * 0.22,
        Math.max(0.04, (cfg.thudApexHold ?? 0.06) * tempo)
      )
  );
  const landRec = Math.min(
    thudDur * 0.28,
    Math.max(0.04, (cfg.thudLandRecover ?? 0.08) * tempo)
  );
  const bounceCount = Math.max(
    1,
    Math.min(
      cfg.maxBounces ?? 5,
      plan?.bounceCount ?? cfg.bounceCount ?? 3
    )
  );
  return {
    tempo,
    thudDur,
    bounceDur,
    pauseDur,
    crouchDur,
    apexHold,
    landRec,
    bounceCount,
  };
}

export function getSimpleLoopTiming(cfg = {}, plan = null) {
  const rise = Math.max(
    0.08,
    cfg.thudRise ?? cfg.simpleLoopThudRise ?? 0.18
  );
  const fall = Math.max(
    0.08,
    cfg.thudFall ?? cfg.simpleLoopThudFall ?? 0.15
  );
  const land = Math.max(0.04, cfg.simpleLoopThudLand ?? 0.08);
  const hang = Math.max(0, cfg.thudHangSec ?? 0.14);
  const crouchArr = cfg.thudCrouch || [0.84, 1.12, 0.08];
  const crouch = Math.max(0, crouchArr[2] ?? cfg.thudCrouchDuration ?? 0.08);
  const crouchSy = crouchArr[0] ?? cfg.thudCrouchSy ?? 0.84;
  const crouchSx = crouchArr[1] ?? cfg.thudCrouchSx ?? 1.12;
  const takeArr = cfg.takeoffStretch || [1.06, 0.95, 0.05];
  const takeoff = Math.max(0.02, Math.min(rise * 0.45, takeArr[2] ?? 0.05));
  const takeoffSy = takeArr[0] ?? 1.06;
  const takeoffSx = takeArr[1] ?? 0.95;
  const dumDur = Math.max(
    0.08,
    cfg.dumDur ?? cfg.simpleLoopBounce1Dur ?? 0.16
  );
  const b1 = dumDur;
  const b2 = dumDur;
  const rest =
    cfg.restDur || cfg.simpleLoopPauseRange || [0.18, 0.22];
  const [p0, p1] = Array.isArray(rest) ? rest : [rest, rest];
  const pauseRaw = Math.max(
    p0,
    Math.min(p1, plan?.pauseDur ?? (p0 + p1) * 0.5)
  );
  // 머묾+웅크림만큼 정지 축소 → 템포 유지 (최소 0.08)
  const pauseDur = Math.max(0.08, pauseRaw - hang - crouch);
  const lrDelay = Math.max(0, plan?.lrDelay ?? cfg.simpleLoopLrDelay ?? 0.05);
  const thudDur = crouch + rise + hang + fall + land;
  const bounceDur = b1 + b2;
  // 뚱 엇박: early 대기분 lrDelay 포함 → 둥둥은 동시(웅크림도 같이 밀림)
  return {
    crouch,
    crouchSx,
    crouchSy,
    takeoff,
    takeoffSx,
    takeoffSy,
    rise,
    hang,
    fall,
    land,
    b1,
    b2,
    dumDur,
    pauseDur,
    pauseRaw,
    lrDelay,
    thudDur,
    bounceDur,
    syncPad: lrDelay,
  };
}

export function getDragWaitCycleDuration(cfg = {}, plan = null) {
  if (cfg.simpleLoop || plan?.simpleLoop) {
    const t = getSimpleLoopTiming(cfg, plan);
    return t.thudDur + t.syncPad + t.bounceDur + t.pauseDur;
  }
  const { thudDur, bounceDur, pauseDur } = getDragWaitTiming(cfg, plan);
  const pattern = plan?.pattern || "normal";
  if (pattern === "smallHops") {
    // 작은 콩콩 2번 + pause (thud 없음)
    const hops = Math.max(0.18, bounceDur * 0.72);
    return hops + pauseDur;
  }
  if (pattern === "doubleThud") {
    // 뚱 두 번(두 번째 더 높) + bounce + pause
    return thudDur * 1.85 + bounceDur * 0.85 + pauseDur;
  }
  return thudDur + bounceDur + pauseDur;
}

/**
 * 바퀴 시작 시 확정 계획.
 * ctx: { cycleIndex, prevPattern, prevVariation, patternStreak, nearMul, speedMul, rnd }
 */
export function createDragWaitCyclePlan(cfg = {}, ctx = {}) {
  const rnd = ctx.rnd || Math.random;
  const cycleIndex = ctx.cycleIndex ?? 0;

  // —— 단순 루프 (플래그 ON): 변주·속도부스트·좌우 높이차·추가띠용·offX OFF
  if (cfg.simpleLoop) {
    const rest = cfg.restDur || cfg.simpleLoopPauseRange || [0.18, 0.22];
    const [p0, p1] = Array.isArray(rest) ? rest : [rest, rest];
    const pauseRaw = randRange(p0, p1, rnd);
    const hang = Math.max(0, cfg.thudHangSec ?? 0.14);
    const crouchDur = Math.max(0, (cfg.thudCrouch || [])[2] ?? 0.08);
    // 머묾+웅크림만큼 정지 축소 (최소 0.08)
    const pauseDur = Math.max(0.08, pauseRaw - hang - crouchDur);
    // 뚱 높이 = 기준→유리 안쪽 윗면 (넘침 예산·상향 지터 없음 → overflowPeak 0)
    const wallTapLiftPx = Math.max(0, ctx.wallTapLiftPx ?? 0);
    const thudLiftPx =
      wallTapLiftPx > 1
        ? wallTapLiftPx
        : cfg.thudLiftPx ?? 22;
    const heightMul = 1;
    const lateSide = cycleIndex % 2 === 0 ? "R" : "L";
    const dumH = cfg.dumHeights || [
      cfg.simpleLoopBounce1Frac ?? 0.3,
      cfg.simpleLoopBounce2Frac ?? 0.28,
    ];
    const dumDur = Math.max(0.08, cfg.dumDur ?? cfg.simpleLoopBounce1Dur ?? 0.16);
    const timing = getSimpleLoopTiming(
      cfg,
      { pauseDur, lrDelay: cfg.simpleLoopLrDelay ?? 0.05 }
    );
    return {
      simpleLoop: true,
      pattern: "simple",
      variation: null,
      heightMul,
      bounceCount: 2,
      pauseDur,
      pauseRaw,
      apexHold: hang,
      thudHang: hang,
      lateSide,
      tallSide: null,
      lrDelay: cfg.simpleLoopLrDelay ?? 0.05,
      lrHeightBoost: 1,
      extraBounceSide: null,
      extraBounceScale: 0,
      extraBounceDur: 0,
      doubleThudSecondMul: 1.18,
      baseLiftPx: thudLiftPx,
      bounce1LiftPx: thudLiftPx * (dumH[0] ?? 0.3),
      bounce2LiftPx: thudLiftPx * (dumH[1] ?? 0.28),
      dumDur,
      thudRise: timing.rise,
      thudHangSec: timing.hang,
      thudFall: timing.fall,
      thudLand: timing.land,
      restDur: pauseDur,
      allowWallTap: true,
      wallTapLiftPx,
      wallOverflowBudget: 0,
      cycleIndex,
      patternStreak: 1,
      prevPattern: "simple",
      prevVariation: null,
      sinceVariation: 99,
      nearMul: ctx.nearMul ?? 1,
      speedMul: 1,
      heightJitterMul: 1,
    };
  }

  const jitter = Math.max(0, cfg.heightJitter ?? 0.15);
  const [bMin, bMax] = cfg.bounceCountRange || [2, 4];
  const [pMin, pMax] = cfg.pauseRange || [0.08, 0.3];
  const minPause = cfg.minPause ?? 0.05;
  const [vEveryLo, vEveryHi] = cfg.variationEvery || [3, 4];
  const maxH = cfg.maxHeightMul ?? 1.6;
  const maxB = cfg.maxBounces ?? 5;
  const baseLift = cfg.thudLiftPx ?? 22;

  const nearMul = Math.max(0.35, ctx.nearMul ?? 1);
  const speedMul = Math.max(1, Math.min(cfg.speedBoostMax ?? 1.4, ctx.speedMul ?? 1));
  const heightJitterMul = 1 + randRange(-jitter, jitter, rnd);

  // 패턴 선택
  let pattern = "normal";
  let variation = null;
  const every = Math.round(randRange(vEveryLo, vEveryHi + 0.99, rnd));
  const sinceVar = ctx.sinceVariation ?? every;
  const forceVar = sinceVar >= every;
  let sinceVariation = sinceVar + 1;
  let prevVariation = ctx.prevVariation || null;

  if (forceVar) {
    const opts = ["smallHops", "doubleThud"].filter((p) => p !== prevVariation);
    variation = opts[Math.floor(rnd() * opts.length)] || "smallHops";
    pattern = variation;
    sinceVariation = 0;
    prevVariation = variation;
  }

  // 같은 패턴 3연속 금지
  let patternStreak = ctx.patternStreak || 0;
  const prevPattern = ctx.prevPattern || "normal";
  if (pattern === prevPattern) {
    patternStreak += 1;
    if (patternStreak >= 3) {
      const alts = ["normal", "smallHops", "doubleThud"].filter(
        (p) => p !== pattern
      );
      pattern = alts[Math.floor(rnd() * alts.length)] || "normal";
      patternStreak = 1;
      if (pattern !== "normal") {
        variation = pattern;
        prevVariation = pattern;
        sinceVariation = 0;
      }
    }
  } else {
    patternStreak = 1;
  }

  let bounceCount = Math.round(randRange(bMin, bMax + 0.49, rnd));
  // 속도 빠르면 띠용 +1
  if (speedMul > 1.15) bounceCount += 1;
  bounceCount = Math.max(1, Math.min(maxB, bounceCount));

  let pauseDur = Math.max(minPause, randRange(pMin, pMax, rnd));
  // 빠를수록 정지 짧게
  pauseDur = Math.max(minPause, pauseDur / (0.65 + 0.35 * speedMul));

  const apexHold = randRange(0.04, 0.08, rnd);

  // 최종 높이 배율 (변주×속도×거리×지터) → maxHeightMul 캡
  // 큰 뚱은 ctx.wallTapLiftPx로 벽까지 허용(호출측). 띠용·smallHops는 캡 유지.
  let heightMul = nearMul * speedMul * heightJitterMul;
  if (pattern === "smallHops") heightMul *= 0.55;
  heightMul = Math.min(maxH, Math.max(0.35, heightMul));
  const wallTapLiftPx = Math.max(0, ctx.wallTapLiftPx ?? 0);
  const allowWallTap =
    pattern !== "smallHops" && wallTapLiftPx > baseLift * 0.85;
  let thudLiftPx = baseLift * heightMul;
  if (allowWallTap) {
    // 벽까지 + 찌부 여유(법선 압축분만큼 더 밀어 접촉 확실히)
    const squashN = cfg.wallSquashNormal ?? 0.62;
    const overshoot = (cfg.thudLiftPx ?? 22) * 0.02 + 8 * (1 - squashN);
    const boost = Math.min(1.06, 0.94 + 0.06 * speedMul);
    thudLiftPx = Math.max(
      thudLiftPx,
      wallTapLiftPx * boost * heightJitterMul + overshoot
    );
  }

  // 좌우 엇박 (루프만)
  const [d0, d1] = cfg.lrDelayRange || [0.06, 0.1];
  const [h0, h1] = cfg.lrHeightDiffRange || [0.1, 0.2];
  const lateSide = rnd() < 0.5 ? "L" : "R";
  const tallSide = rnd() < 0.5 ? "L" : "R";
  let lrDelay = randRange(d0, d1, rnd);
  const lrHeightBoost = 1 + randRange(h0, h1, rnd);
  const lrEvery = Math.max(2, Math.round(cfg.lrExtraBounceEvery ?? 4));
  let extraBounceSide = null;
  if ((cycleIndex + 1) % lrEvery === 0) {
    extraBounceSide = rnd() < 0.5 ? "L" : "R";
  }
  // 띠용 합산 상한: 기본+속도추가+좌우추가 ≤ maxBounces
  if (extraBounceSide && bounceCount >= maxB) {
    extraBounceSide = null;
  }

  // 지연·추가 띠용이 pause 안에 들어가게
  if (lrDelay > pauseDur - 0.02) {
    lrDelay = Math.max(0.04, pauseDur * 0.45);
  }
  let extraBounceScale = 1;
  let extraBounceDur = Math.min(0.12, pauseDur * 0.55);
  if (extraBounceSide) {
    const need = lrDelay + extraBounceDur;
    if (need > pauseDur - 0.01) {
      extraBounceDur = Math.max(0.05, pauseDur - lrDelay - 0.02);
      extraBounceScale = Math.max(0.35, extraBounceDur / 0.12);
      if (extraBounceDur < 0.05) {
        extraBounceSide = null;
        extraBounceScale = 0;
      }
    }
  }

  const doubleThudSecondMul = 1.18;

  return {
    pattern,
    variation,
    heightMul,
    bounceCount,
    pauseDur,
    apexHold,
    lateSide,
    tallSide,
    lrDelay,
    lrHeightBoost,
    extraBounceSide,
    extraBounceScale,
    extraBounceDur,
    doubleThudSecondMul,
    baseLiftPx: allowWallTap ? thudLiftPx : baseLift * heightMul,
    allowWallTap,
    wallTapLiftPx,
    cycleIndex,
    patternStreak,
    prevPattern: pattern,
    prevVariation,
    sinceVariation,
    nearMul,
    speedMul,
    heightJitterMul,
  };
}

function sampleThudSegment(t, liftMax, cfg, timing, second = false) {
  const { crouchDur, apexHold, landRec, thudDur } = timing;
  const air = Math.max(0.06, thudDur - crouchDur - apexHold - landRec);
  // 상승 짧게·강하게, 하강 가속
  const rise = air * 0.42;
  const fall = air - rise;
  const crouchSx = cfg.thudCrouchSx ?? 1.18;
  const crouchSy = cfg.thudCrouchSy ?? 0.8;
  const riseSx = riseSxOf(cfg);
  const riseSy = riseSyOf(cfg);
  const landSx = landSxOf(cfg);
  const landSy = landSyOf(cfg);
  const tag = second ? "2" : "";

  if (t <= crouchDur) {
    const u = crouchDur < 1e-6 ? 1 : t / crouchDur;
    const e = easeOutCubic(u);
    return {
      sx: lerp(1, crouchSx, e),
      sy: lerp(1, crouchSy, e),
      lift: 0,
      phase: `thudCrouch${tag}`,
      landPulse: false,
      glassMul: 0,
    };
  }
  if (t <= crouchDur + rise) {
    const u = (t - crouchDur) / Math.max(1e-6, rise);
    const e = easeOutQuint(u);
    let sx = lerp(crouchSx, riseSx, Math.min(1, e * 1.2));
    let sy = lerp(crouchSy, riseSy, Math.min(1, e * 1.2));
    return {
      sx,
      sy,
      lift: liftMax * e,
      phase: `thudRise${tag}`,
      landPulse: false,
      glassMul: 0,
    };
  }
  if (t <= crouchDur + rise + apexHold) {
    return {
      sx: riseSx,
      sy: riseSy,
      lift: liftMax,
      phase: `thudApex${tag}`,
      landPulse: false,
      glassMul: 0,
    };
  }
  if (t <= crouchDur + rise + apexHold + fall) {
    const u = (t - crouchDur - rise - apexHold) / Math.max(1e-6, fall);
    const e = easeInCubic(u);
    let sx = lerp(riseSx, 1, Math.min(1, u * 1.1));
    let sy = lerp(riseSy, 1, Math.min(1, u * 1.1));
    if (u > 0.55) {
      const v = (u - 0.55) / 0.45;
      sx = lerp(sx, landSx, v);
      sy = lerp(sy, landSy, v);
    }
    return {
      sx,
      sy,
      lift: liftMax * (1 - e),
      phase: `thudFall${tag}`,
      landPulse: false,
      glassMul: 0,
    };
  }
  const u = (t - crouchDur - rise - apexHold - fall) / Math.max(1e-6, landRec);
  const e = easeOutCubic(clamp01(u));
  let sx;
  let sy;
  let landPulse = false;
  if (u < 0.4) {
    sx = landSx;
    sy = landSy;
    landPulse = u < 0.25;
  } else {
    const v = (u - 0.4) / 0.6;
    const wobble = Math.sin(v * Math.PI * 2) * (1 - v) * 0.035;
    sx = lerp(landSx, 1, e) + wobble;
    sy = lerp(landSy, 1, e) - wobble;
  }
  return {
    sx,
    sy,
    lift: 0,
    phase: `thudLand${tag}`,
    landPulse,
    glassMul: landPulse ? 1 : u < 0.55 ? 0.85 : 0,
  };
}

function sampleBounces(t, bounceDur, heightMul, cfg, bounceCount) {
  const n = Math.max(1, bounceCount);
  const decay = Math.max(0.15, Math.min(0.9, cfg.bounceDecay ?? 0.5));
  const lift0 = (cfg.bounceLift0 ?? 9) * heightMul;
  const landSx0 = landSxOf(cfg);
  const landSy0 = landSyOf(cfg);
  const riseSx0 = riseSxOf(cfg);
  const riseSy0 = riseSyOf(cfg);
  const bounceGlass = cfg.glassBounceMul ?? 0.35;

  const slot = bounceDur / n;
  const idx = Math.min(n - 1, Math.floor(t / Math.max(1e-6, slot)));
  const local = t - idx * slot;
  const amp = Math.pow(decay, idx);
  const liftMax = lift0 * amp;
  const landSx = 1 + (landSx0 - 1) * amp;
  const landSy = 1 + (landSy0 - 1) * amp;
  const riseSx = 1 + (riseSx0 - 1) * amp;
  const riseSy = 1 + (riseSy0 - 1) * amp;

  const rise = slot * 0.4;
  const apex = Math.min(slot * 0.12, 0.06);
  const fall = Math.max(0.02, slot - rise - apex);

  if (local <= rise) {
    const u = local / Math.max(1e-6, rise);
    const e = easeOutQuint(u);
    return {
      sx: lerp(landSx, riseSx, e),
      sy: lerp(landSy, riseSy, e),
      lift: liftMax * e,
      phase: `bounceRise${idx + 1}`,
      landPulse: false,
      glassMul: 0,
    };
  }
  if (local <= rise + apex) {
    return {
      sx: riseSx,
      sy: riseSy,
      lift: liftMax,
      phase: `bounceApex${idx + 1}`,
      landPulse: false,
      glassMul: 0,
    };
  }
  const u = (local - rise - apex) / Math.max(1e-6, fall);
  const e = easeInCubic(u);
  let sx = riseSx;
  let sy = riseSy;
  if (u < 0.5) {
    sx = lerp(riseSx, 1, easeInOutCubic(u / 0.5));
    sy = lerp(riseSy, 1, easeInOutCubic(u / 0.5));
  } else {
    const v = (u - 0.5) / 0.5;
    sx = lerp(1, landSx, v);
    sy = lerp(1, landSy, v);
  }
  const landPulse = u > 0.86 && u < 0.98;
  return {
    sx,
    sy,
    lift: liftMax * (1 - e),
    phase: `bounceLand${idx + 1}`,
    landPulse,
    glassMul: landPulse ? bounceGlass * amp : 0,
  };
}

function sampleSmallHops(t, hopsDur, heightMul, cfg) {
  // 콩콩 2회 — 작은 진폭
  return sampleBounces(t, hopsDur, heightMul * 0.85, cfg, 2);
}

function sampleExtraBounce(u, heightMul, scale, cfg) {
  const liftMax = (cfg.bounceLift0 ?? 9) * heightMul * 0.45 * scale;
  const landSx = 1 + (landSxOf(cfg) - 1) * 0.45 * scale;
  const landSy = 1 + (landSyOf(cfg) - 1) * 0.45 * scale;
  const riseSx = 1 + (riseSxOf(cfg) - 1) * 0.45 * scale;
  const riseSy = 1 + (riseSyOf(cfg) - 1) * 0.45 * scale;
  const rise = 0.42;
  if (u <= rise) {
    const e = easeOutQuint(u / rise);
    return {
      sx: lerp(1, riseSx, e),
      sy: lerp(1, riseSy, e),
      lift: liftMax * e,
      phase: "extraBounceRise",
      landPulse: false,
      glassMul: 0,
    };
  }
  const v = (u - rise) / Math.max(1e-6, 1 - rise);
  const e = easeInCubic(v);
  const landPulse = v > 0.85;
  return {
    sx: lerp(riseSx, landSx, clamp01(v)),
    sy: lerp(riseSy, landSy, clamp01(v)),
    lift: liftMax * (1 - e),
    phase: "extraBounceLand",
    landPulse,
    glassMul: landPulse ? (cfg.glassBounceMul ?? 0.35) * 0.4 * scale : 0,
  };
}

/** 단순 루프 한 바퀴 샘플: 웅크림→뚱─둥 둥─정지 (t는 sync 보정 후) */
function sampleSimpleLoop(t, plan, cfg) {
  const timing = getSimpleLoopTiming(cfg, plan);
  const {
    crouch,
    crouchSx,
    crouchSy,
    takeoff,
    takeoffSx,
    takeoffSy,
    rise,
    hang,
    fall,
    land,
    b1,
    b2,
    thudDur,
    bounceDur,
  } = timing;
  const liftMax = plan.baseLiftPx ?? cfg.thudLiftPx ?? 22;
  const dumH = cfg.dumHeights || [
    cfg.simpleLoopBounce1Frac ?? 0.3,
    cfg.simpleLoopBounce2Frac ?? 0.28,
  ];
  const b1Lift =
    plan.bounce1LiftPx ?? liftMax * (dumH[0] ?? 0.3);
  const b2Lift =
    plan.bounce2LiftPx ?? liftMax * (dumH[1] ?? 0.28);
  const air = cfg.airStretchMax || {};
  const riseSx = air.sx ?? cfg.simpleLoopRiseSx ?? 0.95;
  const riseSy = air.sy ?? cfg.simpleLoopRiseSy ?? 1.06;
  const thudLand = cfg.thudLandSxSy || {};
  const landSx = thudLand.sx ?? cfg.simpleLoopLandSx ?? 1.28;
  const landSy = thudLand.sy ?? cfg.simpleLoopLandSy ?? 0.74;
  const dumLand = cfg.dumLandSxSy || {};
  const dumLandSx =
    dumLand.sx ?? cfg.simpleLoopDumLandSx ?? 1.18;
  const dumLandSy =
    dumLand.sy ?? cfg.simpleLoopDumLandSy ?? 0.84;

  // 둥: 별도 웅크림 없음. fromSquash(착지 최저)에서 바로 솟음 → 착지로 끝(1 복귀 없음)
  const sampleDum = (local, dur, liftPeak, idx, fromSx, fromSy) => {
    const u = clamp01(local / Math.max(1e-6, dur));
    const lift = liftPeak * Math.sin(Math.PI * u);
    let sx;
    let sy;
    if (u < 0.5) {
      // 솟음: 세로 먼저 스트레치, 가로 뒤따라 좁아짐 → 원형 쪽
      const v = u / 0.5;
      const ey = easeOutCubic(v);
      const ex = easeOutCubic(clamp01((v - 0.12) / 0.88));
      sx = lerp(fromSx, riseSx, ex);
      sy = lerp(fromSy, riseSy, ey);
    } else {
      // 착지 눌림으로 바로 연결 (복귀 구간 없음)
      const v = (u - 0.5) / 0.5;
      const e = easeInCubic(v);
      sx = lerp(riseSx, dumLandSx, e);
      sy = lerp(riseSy, dumLandSy, e);
    }
    const landPulse = u > 0.78 && u < 0.98;
    return {
      sx,
      sy,
      lift,
      phase: u < 0.5 ? `dumRise${idx}` : `dumLand${idx}`,
      landPulse,
      glassMul: landPulse ? (cfg.glassBounceMul ?? 0.35) * 0.12 : 0,
    };
  };

  // ③ 뚱 직전 웅크림 — 바닥 고정, 위치 그대로
  if (crouch > 0 && t < crouch) {
    const u = t / Math.max(1e-6, crouch);
    const e = easeOutCubic(u);
    return {
      sx: lerp(1, crouchSx, e),
      sy: lerp(1, crouchSy, e),
      lift: 0,
      phase: "thudCrouch",
      landPulse: false,
      glassMul: 0,
    };
  }

  const tAfterCrouch = t - crouch;
  if (tAfterCrouch < rise) {
    const u = tAfterCrouch / Math.max(1e-6, rise);
    const take = Math.min(takeoff, rise * 0.45);
    let sx;
    let sy;
    if (tAfterCrouch < take) {
      // 솟는 첫 구간: 세로 1.06 먼저, 가로 0.95 뒤따름
      const v = tAfterCrouch / Math.max(1e-6, take);
      const ey = easeOutCubic(v);
      const ex = easeOutCubic(clamp01((v - 0.15) / 0.85));
      sy = lerp(crouchSy, takeoffSy, ey);
      sx = lerp(crouchSx, takeoffSx, ex);
    } else {
      const v = (tAfterCrouch - take) / Math.max(1e-6, rise - take);
      const e = easeOutCubic(v);
      sx = lerp(takeoffSx, riseSx, e);
      sy = lerp(takeoffSy, riseSy, e);
    }
    return {
      sx,
      sy,
      lift: liftMax * easeOutCubic(u),
      phase: "thudRise",
      landPulse: false,
      glassMul: 0,
    };
  }
  if (hang > 0 && tAfterCrouch < rise + hang) {
    // 꼭대기 머묾 — 스케일·납작은 scene 벽 FSM이 담당, 위치는 천장 고정
    return {
      sx: riseSx,
      sy: riseSy,
      lift: liftMax,
      phase: "thudHang",
      landPulse: false,
      glassMul: 0,
    };
  }
  if (tAfterCrouch < rise + hang + fall) {
    const u = (tAfterCrouch - rise - hang) / Math.max(1e-6, fall);
    // ease-in 가속 하강 → 착지 눌림
    const e = easeInCubic(u);
    let sx = lerp(riseSx, 1, Math.min(1, u * 1.15));
    let sy = lerp(riseSy, 1, Math.min(1, u * 1.15));
    if (u > 0.45) {
      const v = (u - 0.45) / 0.55;
      sx = lerp(sx, landSx, easeOutCubic(clamp01(v)));
      sy = lerp(sy, landSy, easeOutCubic(clamp01(v)));
    }
    return {
      sx,
      sy,
      lift: liftMax * (1 - e),
      phase: "thudFall",
      landPulse: false,
      glassMul: 0,
    };
  }
  if (t < thudDur) {
    // 착지 최저점 유지 — 1로 복귀하지 않고 바로 둥 솟음으로 연결
    const u = (tAfterCrouch - rise - hang - fall) / Math.max(1e-6, land);
    const landPulse = u < 0.55;
    return {
      sx: landSx,
      sy: landSy,
      lift: 0,
      phase: "thudLand",
      landPulse,
      glassMul: landPulse ? 1 : 0.45,
    };
  }
  if (t < thudDur + b1) {
    return sampleDum(t - thudDur, b1, b1Lift, 1, landSx, landSy);
  }
  if (t < thudDur + bounceDur) {
    return sampleDum(t - thudDur - b1, b2, b2Lift, 2, dumLandSx, dumLandSy);
  }
  // 정지: 둥2 착지 → 1.0 복귀 (바퀴 사이만)
  const pauseLocal = t - thudDur - bounceDur;
  const pauseBlend = Math.min(0.1, Math.max(0.04, timing.pauseDur * 0.35));
  if (pauseLocal < pauseBlend) {
    const e = easeOutCubic(pauseLocal / pauseBlend);
    return {
      sx: lerp(dumLandSx, 1, e),
      sy: lerp(dumLandSy, 1, e),
      lift: 0,
      phase: "pause",
      landPulse: false,
      glassMul: 0,
    };
  }
  return {
    sx: 1,
    sy: 1,
    lift: 0,
    phase: "pause",
    landPulse: false,
    glassMul: 0,
  };
}

/**
 * @param tIn 공통 바퀴 시각(지연 적용 전)
 * @param plan createDragWaitCyclePlan 결과
 * @param side 'L'|'R'|null — 좌우 배율·지연·추가 띠용
 */
export function sampleDragWaitCycle(tIn, planOrHeightMul = 1, cfg = {}, side = null) {
  // 하위 호환: (t, heightMul, cfg)
  let plan;
  if (typeof planOrHeightMul === "number" || planOrHeightMul == null) {
    plan = {
      pattern: "normal",
      heightMul: planOrHeightMul || 1,
      bounceCount: cfg.bounceCount ?? 3,
      pauseDur: cfg.pauseDuration ?? 0.15,
      apexHold: (cfg.thudApexHold ?? 0.06) * (cfg.loopTempo ?? 0.8),
      lateSide: null,
      tallSide: null,
      lrDelay: 0,
      lrHeightBoost: 1,
      extraBounceSide: null,
      extraBounceScale: 0,
      extraBounceDur: 0,
      doubleThudSecondMul: 1.18,
      baseLiftPx: cfg.thudLiftPx ?? 22,
    };
  } else {
    plan = planOrHeightMul;
  }

  const cycleDur = getDragWaitCycleDuration(cfg, plan);
  let t = tIn;
  if (!Number.isFinite(t) || t < 0) t = 0;

  // 좌우 지연
  const maxH = cfg.maxHeightMul ?? 1.6;
  let delay = 0;
  let hMul = plan.heightMul || 1;
  if (side && plan.lateSide === side) delay = plan.lrDelay || 0;
  // 좌우 높이 차 — simpleLoop / 플래그 OFF 시 적용 안 함
  if (
    !(cfg.simpleLoop || plan.simpleLoop) &&
    side &&
    plan.tallSide === side
  ) {
    hMul *= plan.lrHeightBoost || 1;
  }
  hMul = Math.min(maxH, Math.max(0.35, hMul));

  // simpleLoop: 엇박은 뚱만, 둥둥은 동시
  if (cfg.simpleLoop || plan.simpleLoop || plan.pattern === "simple") {
    const timing = getSimpleLoopTiming(cfg, plan);
    const sync = Math.max(0, plan.lrDelay ?? timing.lrDelay ?? 0);
    const thudEnd = timing.thudDur;
    const dumStart = thudEnd + sync;
    if (tIn >= cycleDur) t = cycleDur - 1e-4;
    else t = tIn;

    const thudLandHold = () => {
      const thudLand = cfg.thudLandSxSy || {};
      return {
        sx: thudLand.sx ?? cfg.simpleLoopLandSx ?? 1.28,
        sy: thudLand.sy ?? cfg.simpleLoopLandSy ?? 0.74,
        lift: 0,
        phase: "thudGap",
        landPulse: false,
        glassMul: 0.2,
      };
    };

    if (!side || !plan.lateSide || sync <= 1e-4) {
      // sync 패드를 샘플 타임라인에서 건너뜀
      if (t < thudEnd) return sampleSimpleLoop(t, plan, cfg);
      if (t < dumStart) return thudLandHold();
      return sampleSimpleLoop(thudEnd + (t - dumStart), plan, cfg);
    }

    const isLate = plan.lateSide === side;
    if (isLate) {
      if (t < sync) {
        return {
          sx: 1,
          sy: 1,
          lift: 0,
          phase: "waitDelay",
          landPulse: false,
          glassMul: 0,
        };
      }
      if (t < dumStart) {
        return sampleSimpleLoop(t - sync, plan, cfg);
      }
      return sampleSimpleLoop(thudEnd + (t - dumStart), plan, cfg);
    }
    // early: 뚱 먼저(웅크림 포함) → late 끝날 때까지 착지 눌림 유지 → 둥둥 동시
    if (t < thudEnd) return sampleSimpleLoop(t, plan, cfg);
    if (t < dumStart) return thudLandHold();
    return sampleSimpleLoop(thudEnd + (t - dumStart), plan, cfg);
  }

  t = t - delay;
  if (t < 0) {
    return {
      sx: 1,
      sy: 1,
      lift: 0,
      phase: "waitDelay",
      landPulse: false,
      glassMul: 0,
    };
  }
  if (t >= cycleDur) t = cycleDur - 1e-4;

  const timing = getDragWaitTiming(cfg, plan);
  const pattern = plan.pattern || "normal";
  // plan.baseLiftPx already includes heightMul (and wall-tap lift when allowed)
  const tallBoost =
    side && plan.tallSide === side ? plan.lrHeightBoost || 1 : 1;
  const liftForThud =
    plan.baseLiftPx != null
      ? plan.baseLiftPx * tallBoost
      : (cfg.thudLiftPx ?? 22) * hMul;

  if (pattern === "smallHops") {
    const hopsDur = Math.max(0.18, timing.bounceDur * 0.72);
    if (t < hopsDur) return sampleSmallHops(t, hopsDur, hMul, cfg);
    return samplePauseOrExtra(t - hopsDur, timing.pauseDur, plan, side, hMul, cfg);
  }

  if (pattern === "doubleThud") {
    const thud1 = timing.thudDur;
    const thud2 = timing.thudDur * 0.85;
    const bounceDur = timing.bounceDur * 0.85;
    if (t < thud1) {
      return sampleThudSegment(t, liftForThud, cfg, timing, false);
    }
    if (t < thud1 + thud2) {
      return sampleThudSegment(
        t - thud1,
        liftForThud * (plan.doubleThudSecondMul ?? 1.18),
        cfg,
        { ...timing, thudDur: thud2 },
        true
      );
    }
    if (t < thud1 + thud2 + bounceDur) {
      return sampleBounces(
        t - thud1 - thud2,
        bounceDur,
        hMul,
        cfg,
        Math.min(plan.bounceCount || 2, cfg.maxBounces ?? 5)
      );
    }
    return samplePauseOrExtra(
      t - thud1 - thud2 - bounceDur,
      timing.pauseDur,
      plan,
      side,
      hMul,
      cfg
    );
  }

  // normal
  const { thudDur, bounceDur, pauseDur, bounceCount } = timing;
  if (t < thudDur) {
    return sampleThudSegment(t, liftForThud, cfg, timing, false);
  }
  if (t < thudDur + bounceDur) {
    return sampleBounces(t - thudDur, bounceDur, hMul, cfg, bounceCount);
  }
  return samplePauseOrExtra(
    t - thudDur - bounceDur,
    pauseDur,
    plan,
    side,
    hMul,
    cfg
  );
}

function samplePauseOrExtra(tPause, pauseDur, plan, side, hMul, cfg) {
  const extra =
    side &&
    plan.extraBounceSide === side &&
    plan.extraBounceScale > 0 &&
    plan.extraBounceDur > 0;
  if (extra) {
    const start = Math.max(0, (plan.lrDelay || 0) * 0.15);
    const dur = plan.extraBounceDur;
    if (tPause >= start && tPause < start + dur) {
      const u = (tPause - start) / dur;
      return sampleExtraBounce(u, hMul, plan.extraBounceScale, cfg);
    }
  }
  return {
    sx: 1,
    sy: 1,
    lift: 0,
    phase: "pause",
    landPulse: false,
    glassMul: 0,
  };
}

/** 캡처용: 사이클 시각 스냅 */
export function seekDragWaitCycleTime(phase, cfg = {}, plan = null) {
  const kind = phase || "thudLand";
  if (cfg.simpleLoop || plan?.simpleLoop || plan?.pattern === "simple") {
    const t = getSimpleLoopTiming(cfg, plan);
    const crouch = t.crouch || 0;
    if (kind === "thudCrouch" || kind === "crouch") return crouch * 0.7;
    if (kind === "thudRise" || kind === "rise" || kind === "takeoff")
      return crouch + Math.min(t.takeoff || 0.05, t.rise) * 0.6;
    if (kind === "thudHang" || kind === "thudApex" || kind === "apex")
      return crouch + t.rise + t.hang * 0.5;
    if (kind === "thudFall" || kind === "fall")
      return crouch + t.rise + t.hang + t.fall * 0.55;
    if (kind === "thudLand" || kind === "land")
      return crouch + t.rise + t.hang + t.fall + t.land * 0.4;
    if (kind === "bounce1" || kind === "dum1" || kind === "dumRise1")
      return t.thudDur + t.b1 * 0.25;
    if (kind === "bounce1Land" || kind === "dumLand1")
      return t.thudDur + t.b1 * 0.9;
    if (kind === "bounce2" || kind === "dum2")
      return t.thudDur + t.b1 + t.b2 * 0.25;
    if (kind === "pause") return t.thudDur + t.bounceDur + t.pauseDur * 0.5;
    if (kind === "hover" || kind === "intro" || kind === "introTremble") return -1;
    return crouch + t.rise + t.hang + t.fall + t.land * 0.4;
  }
  const timing = getDragWaitTiming(cfg, plan);
  const { thudDur, bounceDur, pauseDur, crouchDur, apexHold, landRec, bounceCount } =
    timing;
  const air = Math.max(0.06, thudDur - crouchDur - apexHold - landRec);
  const rise = air * 0.42;
  const fall = air - rise;
  const n = bounceCount;
  const slot = bounceDur / Math.max(1, n);

  if (kind === "thudCrouch" || kind === "crouch") return crouchDur * 0.75;
  if (kind === "thudRise" || kind === "rise") return crouchDur + rise * 0.55;
  if (kind === "thudApex" || kind === "apex")
    return crouchDur + rise + apexHold * 0.5;
  if (kind === "thudLand" || kind === "land")
    return crouchDur + rise + apexHold + fall + landRec * 0.1;
  if (kind === "bounce1" || kind === "bounceRise1")
    return thudDur + slot * 0.25;
  if (kind === "bounce1Land" || kind === "bounceLand1")
    return thudDur + slot * 0.92;
  if (kind === "bounce2") return thudDur + slot * 1.25;
  if (kind === "bounce3") return thudDur + slot * 2.25;
  if (kind === "pause") return thudDur + bounceDur + pauseDur * 0.5;
  if (kind === "hover" || kind === "intro" || kind === "introTremble") return -1;
  return crouchDur + rise + apexHold + fall + landRec * 0.1;
}

export function stepSpring(state, target, dt, stiffness, damping) {
  const k = Math.max(1, stiffness);
  const c = Math.max(0.1, damping);
  const x = state.x;
  const v = state.v;
  const a = -k * (x - target) - c * v;
  const nv = v + a * dt;
  const nx = x + nv * dt;
  state.v = nv;
  state.x = nx;
  return nx;
}

export function springSettled(state, target, eps = 0.012, vEps = 0.08) {
  return Math.abs(state.x - target) < eps && Math.abs(state.v) < vEps;
}
