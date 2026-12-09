/**
 * stoneBook INSERT → 수조 옆면 느낌의 자연스러운 물 (셰이더만, 에셋 없음).
 * 수면 위 = 원본 픽셀 패스스루. scene3d가 step/render/resize 호출.
 */

import * as THREE from "three";
import { WATER } from "./layout.js?v=castStone1";
import { createWaterBooks } from "./waterBooks.js?v=castStone1";
import { createWaterFish } from "./waterFish.js?v=castStone1";
import {
  paintHtmlLabels as paintHtmlLabelsShared,
  stampTextureSize,
} from "./htmlLabelPaint.js?v=castStone1";

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform sampler2D tSceneBlur; // 이전 페이지 분리형 가우시안(수면 아래용)
uniform sampler2D tUnder; // 물속 레이어(책·금붕어) — 어둡기 제외
uniform sampler2D tLabelsTop; // 물속 글자 — 물 어둡기 뒤·책 앞(HTML 틴트색 그대로)
uniform float uLabelsTopOn;
uniform sampler2D tBubbles; // 거품 전용(왜곡 없는 UV로 샘플)
uniform vec3 uBubbleEdgeColor;
uniform float uBubbleDistort; // 1=거품도 물결 UV(검증용), 0=분리(기본)
uniform float uBubbleLens; // 1=렌즈 ON(2단계), 0=OFF — 물 합성 col 덮어쓰기 금지
uniform float uBubbleLensMag0; // 렌즈 확대 하한(~중심)
uniform float uBubbleLensMag1; // 렌즈 확대 상한(~가장자리)
uniform float uBubbleBrightShadow; // 밝은 배경용 옅은 파랑 그림자
uniform vec2 uResolution;
uniform float uTime;
uniform float uFill;
uniform float uFillHeight;
uniform float uWaveAmpMin;
uniform float uWaveAmpMax;
uniform float uWaveSpeed;
uniform float uBigWaveAmp; // 가끔 큰 물결 추가 진폭(px)
uniform float uDepthAbsorb;
uniform float uDepthDarken;
uniform vec3 uScatter;
uniform vec3 uAbsorb;
uniform float uSurfaceBandEnabled; // 0=끄기(코드 보존)
uniform float uSurfaceBandPx;
uniform float uSurfaceTiltPx;
uniform float uSurfaceReflect;
uniform float uSurfaceEdgePx;
uniform float uSurfaceGlowPx;
uniform float uSurfaceEdgeHilite;
uniform float uTirBandPx;
uniform float uTirStrength;
uniform float uDistortionPx;
uniform float uPupilDistortMul;
uniform float uCausticStrength;
uniform float uCausticSpeed;
uniform float uBubbleCount;
uniform float uBubbleSpeed;
uniform float uBubbleRadiusPx;
uniform float uMotion; // 1=뒤 굴절·거품, 0=정지
uniform float uWaveMul; // 수면 물결 배수(고요 시 settleWaveMul)
uniform float uPageBrightMin; // 깊은 곳 이전 페이지 밝기
uniform float uPageSatMin; // 깊은 곳 이전 페이지 채도(물 색엔 미적용)
uniform float uPageDimDepthScale;
uniform float uBlurMaxPx; // 이전 페이지 깊이 블러 최대(px)
uniform float uBlurExcludeEye; // 1=유리 눈+동공 블러 제외
uniform float uBlurEyeFeatherPx; // 흐림↔또렷 전환 폭(보드≈CSS px)
uniform vec4 uPupilL; // uv.xy, radiusUv, 1
uniform vec4 uPupilR;
uniform vec4 uEyeL; // 유리 눈 블러 제외 마스크
uniform vec4 uEyeR;

varying vec2 vUv;

float hash11(float n) {
  return fract(sin(n) * 43758.5453123);
}

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float waveOffsetPx(float xPx, float t) {
  float a1 = mix(uWaveAmpMin, uWaveAmpMax, 0.28);
  float a2 = mix(uWaveAmpMin, uWaveAmpMax, 0.62);
  float a3 = mix(uWaveAmpMin, uWaveAmpMax, 1.0);
  float w = 0.0;
  // 여러 주기·위상 — 불규칙 출렁
  w += sin(xPx * 0.0105 + t * uWaveSpeed * 1.12) * a1;
  w += sin(xPx * 0.021 + t * uWaveSpeed * -1.41 + 0.7) * a2 * 0.58;
  w += sin(xPx * 0.0375 + t * uWaveSpeed * 0.73 + 1.9) * a3 * 0.34;
  w += sin(xPx * 0.008 + t * uWaveSpeed * 0.41 + xPx * 0.002) * a1 * 0.22;
  w += sin(xPx * 0.014 + t * uWaveSpeed * 0.91 + 2.4) * a2 * 0.31;
  // 가끔 큰 물결
  float big = max(0.0, uBigWaveAmp);
  w += sin(xPx * 0.0062 + t * uWaveSpeed * 0.52 + 0.3) * big;
  w += sin(xPx * 0.011 + t * uWaveSpeed * -0.38 + 1.1) * big * 0.45;
  return w;
}

float waveSlope(float xPx, float t) {
  float d = 1.5;
  return (waveOffsetPx(xPx + d, t) - waveOffsetPx(xPx - d, t)) / (2.0 * d);
}

/** 유리 눈+동공 — 경계 featherPx로 부드럽게 또렷↔흐림 */
float eyeProtectOne(vec2 uv, vec4 e, float feather) {
  if (e.w < 0.5) return 0.0;
  float d = distance(uv, e.xy);
  float rIn = max(0.0, e.z - feather * 0.35);
  float rOut = e.z + feather;
  return 1.0 - smoothstep(rIn, rOut, d);
}

float eyeProtectWeight(vec2 uv) {
  float feather = max(0.004, uBlurEyeFeatherPx / max(uResolution.y, 1.0));
  float w = 0.0;
  w = max(w, eyeProtectOne(uv, uEyeL, feather));
  w = max(w, eyeProtectOne(uv, uEyeR, feather));
  w = max(w, eyeProtectOne(uv, uPupilL, feather));
  w = max(w, eyeProtectOne(uv, uPupilR, feather));
  return clamp(w, 0.0, 1.0);
}

float pupilDistortScale(vec2 uv) {
  float s = 1.0;
  if (uPupilL.w > 0.5) {
    float d = distance(uv, uPupilL.xy);
    float inside = smoothstep(uPupilL.z * 1.25, uPupilL.z * 0.75, d);
    s = mix(s, uPupilDistortMul, inside);
  }
  if (uPupilR.w > 0.5) {
    float d = distance(uv, uPupilR.xy);
    float inside = smoothstep(uPupilR.z * 1.25, uPupilR.z * 0.75, d);
    s = mix(s, uPupilDistortMul, inside);
  }
  return s;
}

/** 둥근 셀(보로노이) 그물 — 사선·빗줄기 금지, 대비 낮게 */
float causticPattern(vec2 px, float t) {
  float s = uCausticSpeed;
  vec2 p = px * 0.011;
  p += 0.12 * vec2(
    sin(p.y * 1.7 + t * s * 0.28),
    cos(p.x * 1.5 - t * s * 0.22)
  );
  vec2 i = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int yy = -1; yy <= 1; yy++) {
    for (int xx = -1; xx <= 1; xx++) {
      vec2 g = vec2(float(xx), float(yy));
      vec2 o = vec2(hash21(i + g), hash21(i + g + vec2(17.3, 9.1)));
      o = 0.5 + 0.5 * sin(t * s * 0.35 + 6.2831853 * o);
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; }
      else d2 = min(d2, d);
    }
  }
  float edge = d2 - d1;
  // 셀 벽만 은은하게
  return smoothstep(0.0, 0.06, edge) * (1.0 - smoothstep(0.05, 0.2, edge));
}

vec3 bubbles(vec2 px, float surfacePx, float t, float depthPx) {
  vec3 acc = vec3(0.0);
  float n = clamp(uBubbleCount, 0.0, 24.0);
  float r0 = max(1.2, uBubbleRadiusPx);
  for (float i = 0.0; i < 24.0; i++) {
    if (i >= n) break;
    float seed = i + 1.7;
    float bx = hash11(seed * 12.9898) * uResolution.x;
    float phase = hash11(seed * 78.233);
    float rise = fract(t * uBubbleSpeed * (0.7 + hash11(seed * 3.1) * 0.8) + phase);
    float by = rise * (surfacePx + 40.0) - 20.0;
    float wobble = sin(t * 2.4 + seed * 6.0) * (6.0 + hash11(seed) * 8.0);
    bx += wobble;
    float nearSurf = smoothstep(surfacePx + 8.0, surfacePx - 4.0, by);
    if (nearSurf <= 0.001) continue;
    if (by > surfacePx) continue;
    float rr = r0 * (0.65 + hash11(seed * 4.4) * 0.7);
    float d = length(px - vec2(bx, by));
    float body = smoothstep(rr, rr * 0.35, d);
    float rim = smoothstep(rr * 1.05, rr * 0.75, d) - smoothstep(rr * 0.75, rr * 0.35, d);
    float fade = nearSurf * smoothstep(0.0, 40.0, depthPx + 10.0);
    acc += vec3(0.85, 0.93, 1.0) * (body * 0.12 + rim * 0.55) * fade;
  }
  return acc;
}

/** 이전 페이지에만 — 깊이로 밝기·채도. 물 색에는 쓰지 않음 */
vec3 dimPreviousPage(vec3 c, float depthT) {
  float t = clamp(depthT, 0.0, 1.0);
  float luma = dot(c, vec3(0.299, 0.587, 0.114));
  float sat = mix(1.0, uPageSatMin, t);
  float br = mix(1.0, uPageBrightMin, t);
  return mix(vec3(luma), c, sat) * br;
}

vec3 compositeUnder(vec3 pageCol, vec2 uv) {
  // under RT: NormalBlending 누적 → rgb는 premul. premul over.
  vec4 u = texture2D(tUnder, uv);
  float a = clamp(u.a, 0.0, 1.0);
  return pageCol * (1.0 - a) + u.rgb;
}

vec3 compositeBubbles(vec3 pageCol, vec2 uv) {
  // 거품 RT: rgb=스크린용 스프라이트(검정=0), a=밝은배경 그림자용 rim만(원판 disc 금지)
  // pageCol = 이미 물 합성된 색 — 절대 tScene/원본 페이지로 덮지 않음
  vec4 b = texture2D(tBubbles, uv);
  float rimA = clamp(b.a, 0.0, 1.0);
  vec3 col = pageCol;

  // --- 렌즈(2단계용 보존). bubbleLens=false면 완전 스킵 ---
  // 주의: 켜려면 물 합성 끝난 최종 RT를 샘플하고, 중심은 인스턴스 속성으로 전달할 것.
  if (uBubbleLens > 0.5 && rimA > 0.01) {
    float cover = rimA; // 구버전 disc 마스크 자리(현재는 rim만)
    vec2 g = vec2(dFdx(cover), dFdy(cover));
    float gLen = length(g);
    float R = min(0.09, 1.0 / max(gLen, 1e-4));
    vec2 toCenter = gLen > 1e-5 ? g / gLen : vec2(0.0);
    float rad = clamp(1.0 - cover, 0.0, 1.0);
    float mag = mix(uBubbleLensMag0, uBubbleLensMag1, rad * rad);
    mag = clamp(mag, 1.05, 1.35);
    vec2 wUv = uv + toCenter * rad * R * (1.0 - 1.0 / mag);
    wUv = clamp(wUv, vec2(0.001), vec2(0.999));
    // 2단계: warped는 최종 물 RT여야 함. 지금은 켜지 않음.
    vec3 warped = texture2D(tScene, wUv).rgb;
    col = mix(pageCol, mix(pageCol, warped, 0.7), cover);
    col *= 1.0 + 0.05 * cover;
  }

  // 스크린 블렌드만: 물색 유지 + 테두리·광택
  col = 1.0 - (1.0 - col) * (1.0 - clamp(b.rgb, 0.0, 1.0));

  // 밝은 배경: rimA로 얇은 물색 파랑 그림자(원 채움 금지)
  float luma = dot(pageCol, vec3(0.299, 0.587, 0.114));
  float shadow = rimA * smoothstep(0.55, 0.92, luma) * uBubbleBrightShadow;
  col = col * (1.0 - shadow * 0.35) + uBubbleEdgeColor * shadow * 0.45;
  return col;
}

void main() {
  vec2 uv = vUv;
  float h = max(1.0, uResolution.y);
  float w = max(1.0, uResolution.x);
  float xPx = uv.x * w;
  float yPx = uv.y * h;

  float maxFillPx = h * clamp(uFillHeight, 0.05, 1.0);
  float basePx = clamp(uFill, 0.0, 1.0) * maxFillPx;
  float motion = clamp(uMotion, 0.0, 1.0);
  float waveMul = clamp(uWaveMul, 0.0, 1.0);
  float wave = waveOffsetPx(xPx, uTime) * waveMul;
  float slope = waveSlope(xPx, uTime) * waveMul;
  float surfacePx = basePx + wave;

  // --- 구버전 수면 띠(보존, uSurfaceBandEnabled>0.5일 때만) ---
  float tilt = (uv.x - 0.5) * uSurfaceTiltPx;
  float bandTop = surfacePx + tilt * 0.25;
  float bandBot = surfacePx - uSurfaceBandPx + tilt;
  float useBand = step(0.5, uSurfaceBandEnabled);
  float waterTop = mix(surfacePx, bandTop, useBand);
  float waterBodyTop = mix(surfacePx, bandBot, useBand);

  // 수면 위: 직접 렌더 유지 — 어둡기·물 색 없음
  if (yPx > waterTop) {
    discard;
  }

  float depthPx = max(0.0, waterBodyTop - yPx);
  float under = step(yPx, waterBodyTop);
  float inBand = useBand * step(yPx, bandTop) * step(bandBot, yPx);
  float dimScale = max(0.2, uPageDimDepthScale);
  float depthT = clamp(depthPx / max(1.0, maxFillPx * dimScale), 0.0, 1.0);

  // 굴절: 물결 연동 — settle 시 motion→0
  float nearSurf = exp(-depthPx * 0.035);
  float pupilMul = pupilDistortScale(uv);
  float distAmp = (uDistortionPx / h) * nearSurf * pupilMul * under * motion;
  vec2 dUv = vec2(
    slope * distAmp * 14.0 + sin(yPx * 0.05 + uTime * 2.0) * distAmp,
    cos(xPx * 0.04 + uTime * 1.55 + slope * 8.0) * distAmp * 0.55
  );
  vec2 sampleUv = clamp(uv + dUv, vec2(0.001), vec2(0.999));
  if (sampleUv.y * h > waterTop) {
    sampleUv = uv;
  }

  // 깊이 블러: 1/4 다운샘플 가우시안만. sharp↔blur 부분혼합은 잔상/계단처럼 보이므로
  // 수면 아래는 거의 풀 블러, 눈만 feather로 또렷.
  float eyeProtect =
    uBlurExcludeEye > 0.5 ? eyeProtectWeight(sampleUv) : 0.0;
  float deep = smoothstep(0.04, 0.38, depthT);
  float blurAmt =
    (1.0 - eyeProtect) * mix(deep * 0.55, 1.0, clamp(uFill, 0.0, 1.0) * deep);
  vec4 sharpSample = texture2D(tScene, sampleUv);
  vec4 blurSample = texture2D(tSceneBlur, sampleUv);
  vec3 sceneRgb = mix(sharpSample.rgb, blurSample.rgb, blurAmt);
  float sceneA = mix(sharpSample.a, blurSample.a, blurAmt);
  vec4 scene = vec4(sceneRgb, sceneA);

  // 1) 이전 페이지(비치는 장면)만 깊이 어둡기·채도 저하
  vec3 page = dimPreviousPage(scene.rgb, depthT);

  // 2) 물 색: 맑은 하늘 파랑 → 남색 (채도 저하 금지 — 물 자체는 선명)
  vec3 waterCol = mix(uScatter, uAbsorb, pow(depthT, 0.7));
  float waterAmt = (1.0 - exp(-depthPx * uDepthAbsorb * 1.15)) * under;
  waterAmt = mix(0.22, 0.78, clamp(waterAmt, 0.0, 1.0));
  // 이전 페이지(이미 dim) 위에 파란 물을 얹음 — 깊은 곳도 형태 남김
  vec3 tinted = page * mix(vec3(1.0), waterCol, 0.35 + 0.4 * depthT);
  vec3 col = mix(tinted, waterCol, waterAmt * 0.5);

  // 커스틱(셀 그물) — causticStrength=0이면 스킵(코드 보존)
  if (uCausticStrength > 1e-4) {
    float cau = causticPattern(vec2(xPx, yPx), uTime);
    float cauFade = exp(-depthPx * 0.0045) * under;
    col += vec3(0.7, 0.88, 0.98) * cau * uCausticStrength * cauFade;
  }

  // 구버전 TIR 띠 (surfaceBandEnabled일 때만)
  if (useBand > 0.5) {
    float tirDepth = bandBot - yPx;
    float tir = smoothstep(uTirBandPx, 0.0, tirDepth) * under;
    tir *= (0.65 + 0.35 * sin(xPx * 0.04 + uTime * 1.8 + slope * 20.0));
    col += vec3(0.82, 0.9, 0.98) * tir * uTirStrength;
  }

  // 수면 경계: 하늘빛 하이라이트 + 글로우
  float dSurf = surfacePx - yPx;
  float aa = max(0.75, fwidth(dSurf) * 1.25);
  float edgeW = max(0.8, uSurfaceEdgePx);
  float edgeLine = smoothstep(edgeW + aa, aa * 0.2, abs(dSurf));
  edgeLine *= smoothstep(-aa, aa, dSurf + edgeW);
  col += vec3(0.85, 0.94, 1.0) * edgeLine * uSurfaceEdgeHilite;

  float glowW = max(4.0, uSurfaceGlowPx);
  float glow = exp(-max(0.0, dSurf) / glowW) * under;
  glow *= (1.0 - edgeLine * 0.35);
  col += vec3(0.55, 0.78, 1.0) * glow * 0.16;

  // 구버전 수면 띠 반사 (enabled일 때만)
  if (inBand > 0.5) {
    float bandU = clamp((bandTop - yPx) / max(1.0, bandTop - bandBot), 0.0, 1.0);
    vec2 skyUv = vec2(uv.x + slope * 0.02, clamp(0.92 + wave * 0.0004, 0.5, 0.995));
    vec3 sky = texture2D(tScene, skyUv).rgb;
    vec3 reflectCol = mix(sky, vec3(0.7, 0.88, 1.0), 0.4);
    col = mix(col, reflectCol, uSurfaceReflect * mix(0.25, 1.0, pow(bandU, 0.65)));
  }

  col += bubbles(vec2(xPx, yPx), waterBodyTop, uTime, depthPx) * under * motion;

  // 물속 글자: 물 어둡기 적용 후 HTML 틴트색 그대로 얹음 → 책·금붕어가 그 위
  if (uLabelsTopOn > 0.5) {
    vec4 lb = texture2D(tLabelsTop, uv);
    col = mix(col, lb.rgb, lb.a); // discard 안 된 픽셀 = 수면 아래(라벨-위 패스와 같은 경계)
  }
  // 물속 책·금붕어 — 물결 왜곡 UV(장면과 동일)
  col = compositeUnder(col, sampleUv);

  // 거품 — 기본은 왜곡 없는 uv(링 번짐 방지). uBubbleDistort>0.5면 검증용으로 sampleUv
  vec2 bubUv = mix(uv, sampleUv, step(0.5, uBubbleDistort));
  col = compositeBubbles(col, bubUv);

  // alpha=1 — 선명 캔버스가 비치지 않게
  gl_FragColor = vec4(col, 1.0);
}
`;

const STAMP_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const STAMP_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform sampler2D tLabels;
varying vec2 vUv;
void main() {
  vec4 scene = texture2D(tScene, vUv);
  vec4 lab = texture2D(tLabels, vUv);
  gl_FragColor = vec4(mix(scene.rgb, lab.rgb, lab.a), max(scene.a, lab.a));
}
`;

/** 수면 위 라벨만 캔버스에 복원 (HTML 숨김 대체) */
const LABEL_ABOVE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tLabels;
uniform vec2 uResolution;
uniform float uFill;
uniform float uFillHeight;
uniform float uWaveAmpMin;
uniform float uWaveAmpMax;
uniform float uWaveSpeed;
uniform float uTime;
uniform float uSurfaceBandPx;
uniform float uSurfaceTiltPx;
uniform float uWaveMul;
varying vec2 vUv;

float waveOffsetPx(float xPx, float t) {
  float a1 = mix(uWaveAmpMin, uWaveAmpMax, 0.28);
  float a2 = mix(uWaveAmpMin, uWaveAmpMax, 0.62);
  float a3 = mix(uWaveAmpMin, uWaveAmpMax, 1.0);
  float w = 0.0;
  w += sin(xPx * 0.0105 + t * uWaveSpeed * 1.12) * a1;
  w += sin(xPx * 0.021 + t * uWaveSpeed * -1.41 + 0.7) * a2 * 0.58;
  w += sin(xPx * 0.0375 + t * uWaveSpeed * 0.73 + 1.9) * a3 * 0.34;
  return w;
}

void main() {
  vec4 lab = texture2D(tLabels, vUv);
  if (lab.a < 0.02) discard;
  float h = max(1.0, uResolution.y);
  float xPx = vUv.x * max(1.0, uResolution.x);
  float yPx = vUv.y * h;
  float maxFillPx = h * clamp(uFillHeight, 0.05, 1.0);
  float surfacePx = clamp(uFill, 0.0, 1.0) * maxFillPx + waveOffsetPx(xPx, uTime) * uWaveMul;
  if (yPx <= surfacePx) discard; // 수면 아래는 물 패스 스탬프가 담당
  gl_FragColor = lab;
}
`;

function cfg() {
  return WATER || {};
}

function easeOutCubic(t) {
  const u = Math.min(1, Math.max(0, t));
  return 1 - (1 - u) ** 3;
}

function easeInCubic(t) {
  const u = Math.min(1, Math.max(0, t));
  return u * u * u;
}

function setHtmlLabelsHidden(hidden) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("water-labels-stamped", !!hidden);
}

/** 이전 페이지 CSS 애니메이션(드래그&INSERT 스윕 등) 일시정지·페이드아웃 */
function setPrevPageAnimsPaused(paused) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("water-page-paused", !!paused);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpRgb(a, b, t) {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t)),
  ];
}

function rgbCss(rgb) {
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

function clearHtmlTextTintVars() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.removeProperty("--water-subtitle-ink");
  root.style.removeProperty("--water-insert-ink");
  root.style.removeProperty("--water-tri-filter");
  root.style.removeProperty("--water-page-blur");
  root.classList.remove("water-active");
}

/**
 * @param {object} api
 */
export function createWaterFx(api) {
  let rt = null;
  let rtStamp = null;
  let rtUnder = null;
  let rtBubbles = null;
  /** 물 합성 끝난 최종 프레임 — 거품 렌즈 샘플 소스 */
  let rtWaterFinal = null;
  let rtBlurA = null;
  let rtBlurB = null;
  let sceneBubbles = null;
  let bubbleRoot = null;
  let emptyBubbleTex = null;
  let bubbleEdgeColor = [0.55, 0.78, 1.0];
  /**
   * OFF: 기존 tBubbles 스크린 합성(bubble.png RT). 코드 보존.
   * 거품은 절차적 InstancedMesh가 최종 RT 위 마지막 패스로 그림.
   */
  const USE_LEGACY_BUBBLE_RT = false;
  /** 검증용: 1이면 거품도 물결 UV 샘플 */
  let bubbleDistortDebug = 0;
  let pageBlurMat = null;
  let copyDownMat = null;
  let pageBlurQuad = null;
  let scenePageBlur = null;
  let material = null;
  let copyMat = null;
  let stampMat = null;
  let labelAboveMat = null;
  let quad = null;
  let copyQuad = null;
  let stampQuad = null;
  let labelAboveQuad = null;
  let sceneBlit = null;
  let sceneCopy = null;
  let sceneStamp = null;
  let sceneLabelAbove = null;
  let sceneUnder = null;
  let underwaterRoot = null;
  let emptyUnderTex = null;
  let camBlit = null;
  let labelCanvas = null;
  let labelTex = null;
  let active = false;
  let phase = "idle";
  let tPhase = 0;
  let fill01 = 0;
  let timeSec = 0;
  let frozen = false;
  /** 0=일렁임, 1=고요 (hold 진입 후 settleDuration에 걸쳐 증가) */
  let settle01 = 0;
  let frameMs = [];
  let renderMs = [];
  let floatRest = null;
  /** name → { fadeT, mats: [{mat, opacity, transparent, depthWrite, color}] } */
  let dissolveByName = null;
  let lastReport = null;
  let labelsHidden = false;
  /** 고요 상태에서 물 합성 캐시 — 씬이 거의 안 움직일 때 RT 재렌더 스킵용 */
  let settledCacheValid = false;
  let settledSkipCounter = 0;
  let exitBound = false;
  /** drain 시작 시 fill01 스냅샷 */
  let drainFromFill = 1;
  let exitCursorOn = false;
  /** hold→책 가라앉기→drain */
  let pendingDrainAfterBooks = false;
  let wasHold = false;

  let fish = null;
  const books = createWaterBooks({
    getCfg: cfg,
    getRenderer: () => api.getRenderer?.(),
    getCanvas: () => api.getCanvas?.(),
    getCamera: () => api.getCamera?.(),
    getSceneEl: () => api.getSceneEl?.() || document.getElementById("scene"),
    boardToWorld: (...a) => api.boardToWorld?.(...a),
    worldToBoard: (...a) => api.worldToBoard?.(...a),
    clientToBoard: (...a) => api.clientToBoard?.(...a),
    getTitleOverflow: () => api.getTitleOverflow?.() || 0,
    getSurfaceBoardY: (x) => surfaceBoardY(x),
    getFill01: () => fill01,
    getFish: () => fish?.getState?.(),
    getFishHitSpheres: () => fish?.getHitSpheres?.() || [],
    getFishHitShapes: () => fish?.getHitShapes?.() || [],
    getEyeHitBalls: () => [],
    getBubbleRoot: () => bubbleRoot,
    setBubbleEdgeColor: (c) => {
      if (Array.isArray(c) && c.length >= 3) bubbleEdgeColor = c;
    },
    designH: api.designH,
    designW: api.designW,
    getTimeSec: () => timeSec,
  });

  fish = createWaterFish({
    getCfg: cfg,
    getRenderer: () => api.getRenderer?.(),
    getCamera: () => api.getCamera?.(),
    getCanvas: () => api.getCanvas?.(),
    getSceneEl: () => api.getSceneEl?.() || document.getElementById("scene"),
    getTitleOverflow: () => api.getTitleOverflow?.() || 0,
    boardToWorld: (...a) => api.boardToWorld?.(...a),
    worldToBoard: (...a) => api.worldToBoard?.(...a),
    getSurfaceBoardY: (x) => surfaceBoardY(x),
    // 타이틀 오버플로 보정 — boardToWorld·책 좌표와 동일 공간
    clientToBoard: (cx, cy) => {
      const b = api.clientToBoard?.(cx, cy);
      if (!b) return null;
      const o = api.getTitleOverflow?.() || 0;
      return { x: b.x, y: b.y - o };
    },
    designH: api.designH,
    designW: api.designW,
    getBooks: () => books,
  });

  function ensureResources() {
    const renderer = api.getRenderer();
    if (!renderer) return false;
    const canvas = api.getCanvas();
    const tw = canvas?.width || 1;
    const th = canvas?.height || 1;

    const makeRt = (prev) => {
      if (prev && prev.width === tw && prev.height === th) return prev;
      prev?.dispose?.();
      const n = new THREE.WebGLRenderTarget(tw, th, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: true,
        stencilBuffer: false,
      });
      // RT=sRGB 기록. ShaderMaterial은 디코드하지 않음 → 샘플=sRGB 바이트.
      // 최종 blit은 LinearSRGB(재인코딩 없음)로 캔버스와 픽셀 맞춤.
      n.texture.colorSpace = THREE.SRGBColorSpace;
      return n;
    };

    rt = makeRt(rt);
    rtStamp = makeRt(rtStamp);
    rtUnder = makeRt(rtUnder);
    rtBubbles = makeRt(rtBubbles);
    rtWaterFinal = makeRt(rtWaterFinal);
    // 블러 프리패스: 1/4 해상도 (다운샘플→가우시안→선형 업샘플)
    const qw = Math.max(1, (tw / 4) | 0);
    const qh = Math.max(1, (th / 4) | 0);
    const makeRtQ = (prev) => {
      if (prev && prev.width === qw && prev.height === qh) return prev;
      prev?.dispose?.();
      const n = new THREE.WebGLRenderTarget(qw, qh, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false,
      });
      n.texture.colorSpace = THREE.SRGBColorSpace;
      n.texture.generateMipmaps = false;
      return n;
    };
    rtBlurA = makeRtQ(rtBlurA);
    rtBlurB = makeRtQ(rtBlurB);

    if (!emptyUnderTex) {
      emptyUnderTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
      emptyUnderTex.needsUpdate = true;
    }
    if (!emptyUnderTex.colorSpace) {
      emptyUnderTex.colorSpace = THREE.SRGBColorSpace;
    }
    if (!emptyBubbleTex) {
      emptyBubbleTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
      emptyBubbleTex.needsUpdate = true;
      emptyBubbleTex.colorSpace = THREE.SRGBColorSpace;
    }

    if (!underwaterRoot) {
      underwaterRoot = new THREE.Group();
      underwaterRoot.name = "waterUnderLayer";
      sceneUnder = new THREE.Scene();
      // 물속 위쪽에서 오는 빛 — 돌 질감·면 구분(검정 덩어리 방지)
      const hemi = new THREE.HemisphereLight(0xf2f8ff, 0x243a55, 1.35);
      const amb = new THREE.AmbientLight(0xd0e4f8, 1.05);
      const key = new THREE.DirectionalLight(0xfff8ee, 2.1);
      key.position.set(80, 900, 600); // 수면 위쪽
      const fill = new THREE.DirectionalLight(0x8eb8e8, 0.9);
      fill.position.set(-500, 200, 400);
      const rim = new THREE.DirectionalLight(0xc4e0ff, 0.65);
      rim.position.set(0, -200, 900);
      sceneUnder.add(hemi);
      sceneUnder.add(amb);
      sceneUnder.add(key);
      sceneUnder.add(fill);
      sceneUnder.add(rim);
      sceneUnder.add(underwaterRoot);
    }

    if (!bubbleRoot) {
      bubbleRoot = new THREE.Group();
      bubbleRoot.name = "waterBubbleLayer";
      sceneBubbles = new THREE.Scene();
      sceneBubbles.add(bubbleRoot);
    }

    if (!material) {
      material = new THREE.ShaderMaterial({
        uniforms: {
          tScene: { value: null },
          tSceneBlur: { value: null },
          tUnder: { value: emptyUnderTex },
          tLabelsTop: { value: emptyUnderTex },
          uLabelsTopOn: { value: 0 },
          tBubbles: { value: emptyBubbleTex },
          uBubbleEdgeColor: { value: new THREE.Vector3(0.22, 0.42, 0.72) },
          uBubbleDistort: { value: 0 },
          uBubbleLens: { value: 0 },
          uBubbleLensMag0: { value: 1.1 },
          uBubbleLensMag1: { value: 1.2 },
          uBubbleBrightShadow: { value: 0.35 },
          uResolution: { value: new THREE.Vector2(tw, th) },
          uTime: { value: 0 },
          uFill: { value: 0 },
          uFillHeight: { value: 0.95 },
          uWaveAmpMin: { value: 8 },
          uWaveAmpMax: { value: 14 },
          uWaveSpeed: { value: 1.35 },
          uBigWaveAmp: { value: 0 },
          uDepthAbsorb: { value: 0.0024 },
          uDepthDarken: { value: 0.0011 },
          uScatter: { value: new THREE.Vector3(0.22, 0.48, 0.58) },
          uAbsorb: { value: new THREE.Vector3(0.06, 0.2, 0.32) },
          uSurfaceBandEnabled: { value: 0 },
          uSurfaceBandPx: { value: 14 },
          uSurfaceTiltPx: { value: 10 },
          uSurfaceReflect: { value: 0.55 },
          uSurfaceEdgePx: { value: 1.6 },
          uSurfaceGlowPx: { value: 20 },
          uSurfaceEdgeHilite: { value: 0.75 },
          uTirBandPx: { value: 16 },
          uTirStrength: { value: 0.28 },
          uDistortionPx: { value: 4.2 },
          uPupilDistortMul: { value: 0.3 },
          uCausticStrength: { value: 0.1 },
          uCausticSpeed: { value: 0.35 },
          uBubbleCount: { value: 16 },
          uBubbleSpeed: { value: 0.18 },
          uBubbleRadiusPx: { value: 3.5 },
          uMotion: { value: 1 },
          uWaveMul: { value: 1 },
          uPageBrightMin: { value: 0.4 },
          uPageSatMin: { value: 0.45 },
          uPageDimDepthScale: { value: 0.92 },
          uBlurMaxPx: { value: 14 },
          uBlurExcludeEye: { value: 1 },
          uBlurEyeFeatherPx: { value: 12 },
          uPupilL: { value: new THREE.Vector4(0, 0, 0, 0) },
          uPupilR: { value: new THREE.Vector4(0, 0, 0, 0) },
          uEyeL: { value: new THREE.Vector4(0, 0, 0, 0) },
          uEyeR: { value: new THREE.Vector4(0, 0, 0, 0) },
        },
        vertexShader: VERT,
        fragmentShader: FRAG,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        transparent: true,
      });
      // 원본 장면 전체 카피 (수면 위 픽셀 동일성)
      copyMat = new THREE.ShaderMaterial({
        uniforms: { tScene: { value: null } },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform sampler2D tScene;
          varying vec2 vUv;
          void main() { gl_FragColor = texture2D(tScene, vUv); }
        `,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
      quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
      copyQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copyMat);
      sceneBlit = new THREE.Scene();
      sceneBlit.add(quad);
      sceneCopy = new THREE.Scene();
      sceneCopy.add(copyQuad);
      camBlit = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    }

    if (!stampMat) {
      stampMat = new THREE.ShaderMaterial({
        uniforms: {
          tScene: { value: null },
          tLabels: { value: null },
        },
        vertexShader: STAMP_VERT,
        fragmentShader: STAMP_FRAG,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
      stampQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), stampMat);
      sceneStamp = new THREE.Scene();
      sceneStamp.add(stampQuad);

      labelAboveMat = new THREE.ShaderMaterial({
        uniforms: {
          tLabels: { value: null },
          uResolution: { value: new THREE.Vector2(tw, th) },
          uTime: { value: 0 },
          uFill: { value: 0 },
          uFillHeight: { value: 0.95 },
          uWaveAmpMin: { value: 8 },
          uWaveAmpMax: { value: 14 },
          uWaveSpeed: { value: 1.35 },
          uSurfaceBandPx: { value: 16 },
          uSurfaceTiltPx: { value: 12 },
          uWaveMul: { value: 1 },
        },
        vertexShader: VERT,
        fragmentShader: LABEL_ABOVE_FRAG,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        transparent: true,
      });
      labelAboveQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), labelAboveMat);
      sceneLabelAbove = new THREE.Scene();
      sceneLabelAbove.add(labelAboveQuad);
    }

    if (!pageBlurMat) {
      // 1텍셀 간격 11탭 가우시안 — 다운샘플 RT에서만 사용(모자이크 방지)
      pageBlurMat = new THREE.ShaderMaterial({
        uniforms: {
          tSrc: { value: null },
          uResolution: { value: new THREE.Vector2(qw, qh) },
          uDirection: { value: new THREE.Vector2(1, 0) },
        },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform sampler2D tSrc;
          uniform vec2 uResolution;
          uniform vec2 uDirection;
          varying vec2 vUv;
          void main() {
            vec2 stepUv = uDirection / max(uResolution, vec2(1.0));
            vec4 acc = vec4(0.0);
            float wsum = 0.0;
            // i=-5..5, σ≈2.2 → 저해상도에서 부드럽게, 업샘플 후 ≈blurMaxPx
            for (int i = -5; i <= 5; i++) {
              float fi = float(i);
              float w = exp(-0.20 * fi * fi);
              acc += texture2D(tSrc, clamp(vUv + stepUv * fi, 0.001, 0.999)) * w;
              wsum += w;
            }
            gl_FragColor = acc / max(1e-4, wsum);
          }
        `,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
      // 풀스크린 카피(다운샘플)
      copyDownMat = new THREE.ShaderMaterial({
        uniforms: { tSrc: { value: null } },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform sampler2D tSrc;
          varying vec2 vUv;
          void main() { gl_FragColor = texture2D(tSrc, vUv); }
        `,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
      pageBlurQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pageBlurMat);
      scenePageBlur = new THREE.Scene();
      scenePageBlur.add(pageBlurQuad);
    }
    pageBlurMat.uniforms.uResolution.value.set(
      rtBlurA?.width || qw,
      rtBlurA?.height || qh
    );

    material.uniforms.uResolution.value.set(tw, th);
    return true;
  }

  /**
   * 이전 페이지 → 1/4 다운샘플 → 분리형 가우시안 2회 → 저해상도 텍스처 반환.
   * 합성 셰이더가 선형 필터로 업샘플(계단·잔상 없음).
   */
  function blurSceneToTargets(renderer, srcTex, blurPx) {
    if (
      !pageBlurMat ||
      !copyDownMat ||
      !rtBlurA ||
      !rtBlurB ||
      !srcTex ||
      !camBlit
    ) {
      return srcTex;
    }
    if (Math.max(0, blurPx) < 0.35) return srcTex;

    const prevTarget = renderer.getRenderTarget();
    const qw = rtBlurA.width;
    const qh = rtBlurA.height;
    pageBlurMat.uniforms.uResolution.value.set(qw, qh);

    // 1) 풀 → 1/4 (선형 축소)
    copyDownMat.uniforms.tSrc.value = srcTex;
    pageBlurQuad.material = copyDownMat;
    renderer.setRenderTarget(rtBlurA);
    renderer.clear(true, true, true);
    renderer.render(scenePageBlur, camBlit);

    // 2) 분리형 H→V 두 번 — 탭 간격 1텍셀(1/4 RT). 풀레즈 인라인보다 저렴.
    let read = rtBlurA;
    let write = rtBlurB;
    for (let pass = 0; pass < 2; pass++) {
      pageBlurMat.uniforms.tSrc.value = read.texture;
      pageBlurMat.uniforms.uDirection.value.set(1, 0);
      pageBlurQuad.material = pageBlurMat;
      renderer.setRenderTarget(write);
      renderer.clear(true, true, true);
      renderer.render(scenePageBlur, camBlit);
      let tmp = read;
      read = write;
      write = tmp;

      pageBlurMat.uniforms.tSrc.value = read.texture;
      pageBlurMat.uniforms.uDirection.value.set(0, 1);
      renderer.setRenderTarget(write);
      renderer.clear(true, true, true);
      renderer.render(scenePageBlur, camBlit);
      tmp = read;
      read = write;
      write = tmp;
    }

    renderer.setRenderTarget(prevTarget);
    return read.texture;
  }

  function sceneBoardTotalH() {
    return (api.designH || 1024) + (api.getTitleOverflow?.() || 0);
  }

  /** O-mid 실측 → fillHeight. 폴백 WATER.fillHeight */
  function resolveFillHeight() {
    const c = cfg();
    if (c.finalLevelRef === "O-mid") {
      const mid = api.getTitleLetterMidY?.("O");
      if (mid != null && Number.isFinite(mid)) {
        const designH = api.designH || 1024;
        const total = Math.max(1, sceneBoardTotalH());
        const fh = (designH - mid) / total;
        return Math.min(0.98, Math.max(0.15, fh));
      }
    }
    return c.fillHeight ?? 0.95;
  }

  function riseDurationSec() {
    const c = cfg();
    const base = Math.max(0.05, c.riseDuration ?? 2.2);
    const ref = Math.max(0.05, c.riseDurationRefFill ?? 0.95);
    return Math.max(0.05, base * (resolveFillHeight() / ref));
  }

  /** settle 진행에 따라 찰랑 진폭·속도로 보간 */
  function waveAmpsNow() {
    const c = cfg();
    const t = Math.max(0, Math.min(1, settle01));
    const minA = THREE.MathUtils.lerp(
      c.waveAmpMin ?? 8,
      c.settleWaveAmpMin ?? 6,
      t
    );
    const maxA = THREE.MathUtils.lerp(
      c.waveAmpMax ?? 14,
      c.settleWaveAmpMax ?? 10,
      t
    );
    const speed = THREE.MathUtils.lerp(
      c.waveSpeed ?? 1.35,
      c.settleWaveSpeed ?? 1.15,
      t
    );
    return { minA, maxA, speed };
  }

  /** 다 찬 뒤 가끔 큰 물결 — settle 중에만 */
  function bigWaveAmpNow() {
    if (settle01 < 0.05) return 0;
    const c = cfg();
    const every = Math.max(0.6, c.settleBigWaveEvery ?? 2.6);
    const peak = (c.settleBigWaveAmp ?? 14) * settle01;
    const phase = (timeSec % every) / every;
    // 주기 앞 ~18%만 펄스
    if (phase < 0.18) return peak * Math.sin((phase / 0.18) * Math.PI);
    return 0;
  }

  function syncUniformsFromConfig() {
    if (!material) return;
    const c = cfg();
    const u = material.uniforms;
    u.uFillHeight.value = resolveFillHeight();
    const wa = waveAmpsNow();
    u.uWaveAmpMin.value = wa.minA;
    u.uWaveAmpMax.value = wa.maxA;
    u.uWaveSpeed.value = wa.speed;
    u.uBigWaveAmp.value = bigWaveAmpNow();
    u.uDepthAbsorb.value = c.depthAbsorb ?? 0.0024;
    u.uDepthDarken.value = c.depthDarken ?? 0.0011;
    const sc = c.scatterColor || [0.22, 0.48, 0.58];
    const ab = c.absorbColor || [0.06, 0.2, 0.32];
    u.uScatter.value.set(sc[0], sc[1], sc[2]);
    u.uAbsorb.value.set(ab[0], ab[1], ab[2]);
    u.uSurfaceBandEnabled.value = c.surfaceBandEnabled ? 1 : 0;
    u.uSurfaceBandPx.value = c.surfaceBandPx ?? 14;
    u.uSurfaceTiltPx.value = c.surfaceTiltPx ?? 10;
    u.uSurfaceReflect.value = c.surfaceReflect ?? 0.55;
    u.uSurfaceEdgePx.value = c.surfaceEdgePx ?? 1.6;
    u.uSurfaceGlowPx.value = c.surfaceGlowPx ?? 20;
    u.uSurfaceEdgeHilite.value = c.surfaceEdgeHilite ?? 0.75;
    u.uTirBandPx.value = c.tirBandPx ?? 16;
    u.uTirStrength.value = c.tirStrength ?? 0.28;
    u.uDistortionPx.value = c.distortionPx ?? 4.2;
    u.uPupilDistortMul.value = c.pupilDistortMul ?? 0.3;
    u.uCausticStrength.value = c.causticStrength ?? 0.1;
    u.uCausticSpeed.value = c.causticSpeed ?? 0.35;
    u.uBubbleCount.value = c.bubbleCount ?? 16;
    u.uBubbleSpeed.value = c.bubbleSpeed ?? 0.18;
    u.uBubbleRadiusPx.value = c.bubbleRadiusPx ?? 3.5;
    {
      const bp = c.bookPop || {};
      const lm = bp.bubbleLensMag || [1.1, 1.2];
      if (u.uBubbleLens != null) {
        u.uBubbleLens.value = bp.bubbleLens === true ? 1 : 0;
      }
      if (u.uBubbleLensMag0) {
        u.uBubbleLensMag0.value = lm[0] ?? 1.1;
        u.uBubbleLensMag1.value = lm[1] ?? 1.2;
        u.uBubbleBrightShadow.value = bp.brightBgEdgeStrength ?? 0.35;
      }
    }
    u.uPageBrightMin.value = c.pageBrightMin ?? 0.4;
    u.uPageSatMin.value = c.pageSatMin ?? 0.45;
    u.uPageDimDepthScale.value = c.pageDimDepthScale ?? 0.92;
    u.uBlurMaxPx.value = c.blurMaxPx ?? 14;
    u.uBlurExcludeEye.value = c.blurExcludeEye === false ? 0 : 1;
    u.uBlurEyeFeatherPx.value = c.blurEyeFeatherPx ?? 12;
    // uMotion / uWaveMul은 step·render에서 갱신
  }

  function syncPupilUniforms() {
    if (!material) return;
    const info = api.getPupilScreenUVs?.();
    const L = material.uniforms.uPupilL.value;
    const R = material.uniforms.uPupilR.value;
    if (info?.left) {
      L.set(info.left.u, info.left.v, info.left.r, 1);
    } else {
      L.set(0, 0, 0, 0);
    }
    if (info?.right) {
      R.set(info.right.u, info.right.v, info.right.r, 1);
    } else {
      R.set(0, 0, 0, 0);
    }
    const eyes = api.getGlassEyeScreenUVs?.();
    const EL = material.uniforms.uEyeL.value;
    const ER = material.uniforms.uEyeR.value;
    if (eyes?.left) {
      EL.set(eyes.left.u, eyes.left.v, eyes.left.r, 1);
    } else if (info?.left) {
      // 폴백: 동공보다 크게
      EL.set(info.left.u, info.left.v, info.left.r * 2.4, 1);
    } else {
      EL.set(0, 0, 0, 0);
    }
    if (eyes?.right) {
      ER.set(eyes.right.u, eyes.right.v, eyes.right.r, 1);
    } else if (info?.right) {
      ER.set(info.right.u, info.right.v, info.right.r * 2.4, 1);
    } else {
      ER.set(0, 0, 0, 0);
    }
  }

  function ensureLabelCanvas(tw, th) {
    if (!labelCanvas) {
      labelCanvas = document.createElement("canvas");
      labelTex = new THREE.CanvasTexture(labelCanvas);
      labelTex.colorSpace = THREE.NoColorSpace;
      labelTex.minFilter = THREE.LinearFilter;
      labelTex.magFilter = THREE.LinearFilter;
      labelTex.flipY = true;
    }
    if (labelCanvas.width !== tw || labelCanvas.height !== th) {
      labelCanvas.width = tw;
      labelCanvas.height = th;
    }
    return labelCanvas;
  }

  /**
   * HTML 자막을 RT용 투명 캔버스에 그림 — htmlLabelPaint 공용.
   * INSERT·▼는 3D insertBadge가 담당 → includeInsert=false.
   */
  function paintHtmlLabels(tw, th) {
    const c = ensureLabelCanvas(tw, th);
    const ctx = c.getContext("2d");
    const tint = cfg().htmlTextTint || {};
    const ok = paintHtmlLabelsShared(ctx, tw, th, api, {
      // HTML 현재색(수면 잠김에 따른 --water-subtitle-ink) 그대로 → 차오를 때·빠질 때 연속
      colorMode: "html",
      includeInsert: false,
      labelZ: 3800,
      tint: {
        subtitle: tint.subtitle || [135, 168, 212],
        insert: tint.insert || [45, 65, 105],
      },
    });
    if (!ok) return null;
    labelTex.needsUpdate = true;
    return labelTex;
  }

  function captureFloatRests() {
    floatRest = new Map();
    dissolveByName = new Map();
    const of = api.getObjectFloat?.();
    if (!of?.items) return;
    const box = new THREE.Box3();
    const triggerName = cfg().trigger || "stoneBook";
    for (const it of of.items) {
      if (!it?.obj || !it.name) continue;
      // insertBadge는 물 안에서도 유지(틴트·블러만) — dissolve 대상 아님
      if (it.name === "insertBadge") continue;
      const restY = it.restPos?.y ?? it.obj.position.y;
      const restX = it.restPos?.x ?? it.obj.position.x;
      const restZ = it.restPos?.z ?? it.obj.position.z;
      const b = api.worldToBoard?.(restX, restY) || { x: 0, y: 0 };
      // 수면이 오브젝트에 닿는 높이 ≈ AABB 아랫면(boardY max)
      let triggerY = b.y;
      try {
        // INSERT 숨김이면 AABB가 비거나 엉뚱 — rest 위치 기준
        if (it.obj.visible !== false) {
          it.obj.updateMatrixWorld?.(true);
          box.setFromObject(it.obj);
          if (!box.isEmpty() && api.worldToBoard) {
            const bottom = api.worldToBoard(
              (box.min.x + box.max.x) * 0.5,
              box.min.y // world Y min = 화면 아래
            );
            if (Number.isFinite(bottom.y)) triggerY = Math.max(b.y, bottom.y);
          }
        }
      } catch (_) {
        /* keep center */
      }
      const insertHidden = !!api.isInsertHiddenOrWaiting?.(it.name);
      const isTrigger = it.name === triggerName;
      floatRest.set(it.name, {
        x: restX,
        y: restY,
        z: restZ,
        restX,
        restY,
        restZ,
        boardX: b.x,
        boardY: b.y,
        triggerY,
        // INSERT/숨김이어도 원래는 보이는 오브제 — 복원 시 진짜 rest
        visible: true,
        wasInsertHidden: insertHidden || it.obj.visible === false,
        isTrigger,
        deferRespawn: isTrigger || insertHidden,
      });
      dissolveByName.set(it.name, {
        fadeT: 0,
        mats: null,
      });
    }
  }

  function prepareDissolveMats(obj) {
    const mats = [];
    const seen = new Set();
    obj.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        if (!m || seen.has(m.uuid)) continue;
        seen.add(m.uuid);
        // 공유 재질 오염 방지 — 클론 후 메시에 다시 꽂음
        const cloned = m.clone();
        if (Array.isArray(o.material)) o.material[i] = cloned;
        else o.material = cloned;
        mats.push({
          mat: cloned,
          opacity: cloned.opacity ?? 1,
          transparent: !!cloned.transparent,
          depthWrite: cloned.depthWrite !== false,
          color: cloned.color ? cloned.color.clone() : null,
        });
      }
    });
    return mats;
  }

  function applyDissolveVisual(it, u, sinkPx, tint, tintMix) {
    const obj = it.obj;
    if (!obj) return;
    const st = dissolveByName?.get(it.name);
    if (!st) return;
    // INSERT로 이미 숨긴 트리거/대기 오브제 — 물 dissolve가 visible=true로 다시 켜며
    // 유리 뒤에서 한두 프레임 깜빡이지 않게
    const savedEarly = floatRest?.get(it.name);
    if (
      api.isInsertHiddenOrWaiting?.(it.name) ||
      savedEarly?.wasInsertHidden ||
      (savedEarly?.deferRespawn && savedEarly?.isTrigger)
    ) {
      obj.visible = false;
      return;
    }
    if (!st.mats) st.mats = prepareDissolveMats(obj);
    const hidden = u >= 0.999;
    if (hidden) {
      obj.visible = false;
      return;
    }
    obj.visible = true;
    const op = 1 - u;
    const mix = (tintMix ?? 0.72) * u;
    for (const entry of st.mats) {
      const m = entry.mat;
      if (!m) continue;
      m.transparent = true;
      m.opacity = entry.opacity * op;
      m.depthWrite = op > 0.55 ? entry.depthWrite : false;
      m.needsUpdate = true;
      if (entry.color && m.color && tint) {
        m.color.setRGB(
          entry.color.r * (1 - mix) + tint[0] * mix,
          entry.color.g * (1 - mix) + tint[1] * mix,
          entry.color.b * (1 - mix) + tint[2] * mix
        );
      }
    }
    // 살짝 가라앉음(보드 Y↓)
    const saved = floatRest?.get(it.name);
    if (saved && api.boardToWorld && sinkPx > 0 && u > 1e-4) {
      const sinkBoardY = saved.boardY + sinkPx * u;
      const w = api.boardToWorld(saved.boardX, sinkBoardY, saved.restZ);
      obj.position.y = w.y;
    }
  }

  function restoreDissolveVisual(it, { deferShow = false } = {}) {
    const obj = it.obj;
    if (!obj) return;
    const saved = floatRest?.get(it.name);
    const st = dissolveByName?.get(it.name);
    // 재질·색·depthWrite 원본 복원
    if (st?.mats) {
      for (const entry of st.mats) {
        const m = entry.mat;
        if (!m) continue;
        m.opacity = entry.opacity;
        m.transparent = entry.transparent;
        m.depthWrite = entry.depthWrite;
        if (entry.color && m.color) m.color.copy(entry.color);
        m.needsUpdate = true;
      }
    }
    // 원래 자리
    if (it.restPos) {
      obj.position.x = it.restPos.x;
      obj.position.y = it.restPos.y;
      obj.position.z = it.restPos.z;
    } else if (saved) {
      obj.position.set(saved.restX, saved.restY, saved.restZ);
    }
    if (it.restRot && typeof it.restRot.x === "number") {
      obj.rotation.set(it.restRot.x, it.restRot.y, it.restRot.z);
    } else if (typeof it.restRotZ === "number") {
      obj.rotation.z = it.restRotZ;
    }
    if (it.restScale?.isVector3) obj.scale.copy(it.restScale);
    // 트리거/INSERT 숨김: respawn 연출 전까지 숨김
    const waitRespawn =
      deferShow ||
      saved?.deferRespawn ||
      saved?.isTrigger ||
      !!api.isInsertHiddenOrWaiting?.(it.name);
    if (waitRespawn) {
      obj.visible = false;
    } else {
      obj.visible = saved?.visible !== false;
    }
  }

  function restoreFloatRests() {
    const of = api.getObjectFloat?.();
    const deferred = [];
    if (of?.items) {
      for (const it of of.items) {
        if (!it?.obj) continue;
        const saved = floatRest?.get(it.name);
        const wait =
          !!saved?.deferRespawn ||
          !!saved?.isTrigger ||
          !!api.isInsertHiddenOrWaiting?.(it.name);
        restoreDissolveVisual(it, { deferShow: wait });
        if (wait) deferred.push(it.name);
      }
    }
    floatRest = null;
    dissolveByName = null;
    // 물 완전 종료 후 INSERT respawn 재개
    api.onWaterFullyEnded?.(deferred);
  }

  /**
   * 수면이 오브젝트 높이를 지나면 fadeDur 동안 물들며 사라지고,
   * 배수 시 반대로 복귀. 다 찬 뒤 visible=false(렌더 끔).
   */
  function stepObjectDissolve(dt, opts = {}) {
    const c = cfg().objectDissolve;
    if (!c || c.enabled === false) return;
    if (!dissolveByName || !floatRest) return;
    const of = api.getObjectFloat?.();
    if (!of?.items || fill01 <= 1e-5) {
      if (of?.items && fill01 <= 1e-5) {
        for (const it of of.items) {
          const st = dissolveByName.get(it.name);
          if (!st) continue;
          st.fadeT = 0;
          restoreDissolveVisual(it);
        }
      }
      return;
    }
    const fadeDur = Math.max(0.05, c.fadeDur ?? 0.4);
    const sinkPx = c.sinkPx ?? 32;
    const tint = c.tint || cfg().scatterColor || [0.52, 0.78, 0.98];
    const tintMix = c.tintMix ?? 0.72;
    const snap = opts.snap === true || (phase === "hold" && fill01 >= 0.999);
    let changed = false;
    for (const it of of.items) {
      if (!it?.obj || !it.name) continue;
      if (it.name === "insertBadge") continue;
      const saved = floatRest.get(it.name);
      let st = dissolveByName.get(it.name);
      if (!st) {
        st = { fadeT: 0, mats: null };
        dissolveByName.set(it.name, st);
      }
      if (!saved) continue;
      const surf = surfaceBoardY(saved.boardX);
      // 수면이 오브젝트 아랫면(triggerY)을 지나는 순간부터
      const submerged = (saved.triggerY ?? saved.boardY) > surf;
      const prev = st.fadeT;
      if (snap && submerged) st.fadeT = fadeDur;
      else if (submerged) st.fadeT = Math.min(fadeDur, st.fadeT + dt);
      else st.fadeT = Math.max(0, st.fadeT - dt);
      if (st.fadeT !== prev) changed = true;
      const u = easeOutCubic(Math.min(1, Math.max(0, st.fadeT / fadeDur)));
      applyDissolveVisual(it, u, sinkPx, tint, tintMix);
    }
    if (changed) settledCacheValid = false;
  }

  function wavePxAtBoardX(boardX, t) {
    const wa = waveAmpsNow();
    const a1 = THREE.MathUtils.lerp(wa.minA, wa.maxA, 0.28);
    const a2 = THREE.MathUtils.lerp(wa.minA, wa.maxA, 0.62);
    const a3 = wa.maxA;
    const sp = wa.speed;
    const big = bigWaveAmpNow();
    let w = 0;
    w += Math.sin(boardX * 0.0105 + t * sp * 1.12) * a1;
    w += Math.sin(boardX * 0.021 + t * sp * -1.41 + 0.7) * a2 * 0.58;
    w += Math.sin(boardX * 0.0375 + t * sp * 0.73 + 1.9) * a3 * 0.34;
    w += Math.sin(boardX * 0.014 + t * sp * 0.91 + 2.4) * a2 * 0.31;
    w += Math.sin(boardX * 0.0062 + t * sp * 0.52 + 0.3) * big;
    w += Math.sin(boardX * 0.011 + t * sp * -0.38 + 1.1) * big * 0.45;
    return w;
  }

  function surfaceBoardY(boardX) {
    const designH = api.designH || 1024;
    const totalH = sceneBoardTotalH();
    const maxFill = totalH * resolveFillHeight();
    const fromBottom = fill01 * maxFill + wavePxAtBoardX(boardX, timeSec);
    return designH - fromBottom;
  }

  function applyFloatObjects() {
    if (!cfg().floatObjects) return;
    const of = api.getObjectFloat?.();
    if (!of?.items || fill01 <= 1e-4) return;
    const liftMax = cfg().floatLiftMax ?? 18;
    const bobAmp = cfg().floatBobAmp ?? 5;
    for (const it of of.items) {
      if (!it?.obj) continue;
      const b = api.worldToBoard(it.obj.position.x, it.obj.position.y);
      const surf = surfaceBoardY(b.x);
      if (b.y < surf) continue;
      const depth = Math.min(liftMax * 2, b.y - surf);
      const lift = Math.min(liftMax, depth * 0.35);
      const bob =
        Math.sin(timeSec * 2.2 + (it.phase || 0)) *
        bobAmp *
        Math.min(1, depth / 40);
      const targetBoardY = b.y - lift - bob;
      const w = api.boardToWorld(b.x, targetBoardY, it.obj.position.z);
      it.obj.position.y = w.y;
    }
  }

  function summarizeArr(arr) {
    const a = arr.slice().sort((x, y) => x - y);
    if (!a.length) return { samples: 0 };
    const mean = a.reduce((s, v) => s + v, 0) / a.length;
    return {
      samples: a.length,
      meanMs: +mean.toFixed(3),
      medianMs: +a[Math.floor(a.length / 2)].toFixed(3),
      p95Ms: +a[Math.floor(a.length * 0.95)].toFixed(3),
      maxMs: +a[a.length - 1].toFixed(3),
    };
  }

  function summarizeFrames() {
    return {
      ...summarizeArr(frameMs),
      render: summarizeArr(renderMs),
      dpr: typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
    };
  }

  /** 뒤 굴절·거품 — settle 시 0 */
  function bodyMotionAmount() {
    return Math.max(0, Math.min(1, 1 - settle01));
  }

  /** 수면 물결 — 항상 출렁(진폭은 settleWave*로 전환). 뒤 왜곡은 uMotion */
  function waveMulAmount() {
    return 1;
  }

  function syncPrevPageAnims() {
    setPrevPageAnimsPaused(!!active);
    syncHtmlTextTint();
  }

  /** 글자 중심 boardY가 수면 아래인 정도 0~1 (fadePx로 완만) */
  function htmlSubmerge01(el) {
    if (!el || !active || fill01 <= 1e-4) return 0;
    if (!api.clientToBoard) return 0;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return 0;
    const b = clientToBoardWater(
      r.left + r.width * 0.5,
      r.top + r.height * 0.5
    );
    if (!b) return 0;
    const surf = surfaceBoardY(b.x);
    const fade = Math.max(4, cfg().htmlTextTint?.fadePx ?? 32);
    // board y↓ = 아래. 수면보다 아래일수록 잠김
    return Math.max(0, Math.min(1, (b.y - surf) / fade));
  }

  /** 화면 좌표(client)가 물에 얼마나 잠겼는지 0~1 — HTML 글자와 같은 계산 */
  function submergeAtClient(cx, cy) {
    if (!active || fill01 <= 1e-4 || !api.clientToBoard) return 0;
    const b = clientToBoardWater(cx, cy);
    if (!b) return 0;
    const surf = surfaceBoardY(b.x);
    const fade = Math.max(4, cfg().htmlTextTint?.fadePx ?? 32);
    return Math.max(0, Math.min(1, (b.y - surf) / fade));
  }

  /**
   * EYE DARE YOU·DRAG & INSERT를 물빛에 묻힘.
   * 수면이 글자를 지날 때부터 적용 — 크기·위치·자간 불변.
   */
  function syncHtmlTextTint() {
    if (typeof document === "undefined") return;
    const t = cfg().htmlTextTint;
    const root = document.documentElement;
    if (!active || fill01 <= 1e-4) {
      clearHtmlTextTintVars();
      return;
    }
    root.classList.add("water-active");
    // 페이지 블러는 pageBlurEnabled일 때만(오브젝트 디졸브 시 OFF, blurMaxPx 플래그 보존)
    const blurOn = cfg().pageBlurEnabled !== false;
    const blurPx = blurOn ? (cfg().blurMaxPx ?? 14) * fill01 : 0;
    root.style.setProperty("--water-page-blur", `${blurPx.toFixed(2)}px`);

    if (!t || t.enabled === false) return;
    const sceneEl = api.getSceneEl?.() || document.getElementById("scene");
    if (!sceneEl) return;
    const sub = sceneEl.querySelector('[data-name="subtitle"]');
    const lab = sceneEl.querySelector('[data-name="insertLabel"]');
    const tri = sceneEl.querySelector('[data-name="insertTriangle"]');

    const subAmt = htmlSubmerge01(sub) * Math.max(0, Math.min(1, t.subtitleMix ?? 1));
    const insAmt = htmlSubmerge01(lab || tri) * Math.max(0, Math.min(1, t.insertMix ?? 1));

    const subRgb = lerpRgb([255, 255, 255], t.subtitle || [135, 168, 212], subAmt);
    const insRgb = lerpRgb([17, 17, 17], t.insert || [45, 65, 105], insAmt);

    if (subAmt > 0.001) root.style.setProperty("--water-subtitle-ink", rgbCss(subRgb));
    else root.style.removeProperty("--water-subtitle-ink");

    if (insAmt > 0.001) {
      root.style.setProperty("--water-insert-ink", rgbCss(insRgb));
      const br = (0.299 * insRgb[0] + 0.587 * insRgb[1] + 0.114 * insRgb[2]) / 255;
      const mixBr = lerp(1, Math.max(0.12, br * 1.05), insAmt);
      const sep = (insAmt * 0.5).toFixed(3);
      const hue = (188 * insAmt).toFixed(1);
      const sat = (1 + insAmt * 1.35).toFixed(3);
      root.style.setProperty(
        "--water-tri-filter",
        `brightness(${mixBr.toFixed(3)}) sepia(${sep}) hue-rotate(${hue}deg) saturate(${sat})`
      );
    } else {
      root.style.removeProperty("--water-insert-ink");
      root.style.removeProperty("--water-tri-filter");
    }
  }

  function syncMotionUniforms() {
    if (!material) return;
    material.uniforms.uMotion.value = bodyMotionAmount();
    material.uniforms.uWaveMul.value = waveMulAmount();
  }

  function isSettled() {
    return active && phase === "hold" && settle01 >= 0.999;
  }

  /** hold 중 settle이 시작되면 이전 페이지 float 등 정지 */
  function freezesPageMotion() {
    return active && phase === "hold" && settle01 > 1e-3;
  }

  /** hold·bookSink에서만 스탬프(책 앞). rise/drain은 DOM HTML. */
  let booksEarly = false;
  function stampLabelsActive() {
    return (
      cfg().stampHtmlLabels === true &&
      active &&
      phase !== "idle"
    ); // rise~drain 전 구간 한 경로(책·금붕어 뒤) — 중간에 DOM↔스탬프 전환 없음
  }

  function syncStampLabels() {
    const want = stampLabelsActive();
    if (want && !labelsHidden) {
      // 같은 프레임: 먼저 그려 두고 DOM 숨김 → 깜빡임 최소화
      labelsHidden = true;
      setHtmlLabelsHidden(true);
    } else if (!want && labelsHidden) {
      setHtmlLabelsHidden(false);
      labelsHidden = false;
    }
  }

  function finishAndClear() {
    restoreFloatRests();
    fish.reset();
    books.reset();
    pendingDrainAfterBooks = false;
    wasHold = false;
    active = false;
    frozen = false;
    phase = "idle";
    tPhase = 0;
    fill01 = 0;
    settle01 = 0;
    settledCacheValid = false;
    if (material) {
      material.uniforms.uFill.value = 0;
      material.uniforms.uMotion.value = 1;
      material.uniforms.uWaveMul.value = 1;
    }
    setPrevPageAnimsPaused(false);
    clearHtmlTextTintVars();
    setExitCursor(false);
    if (labelsHidden) {
      setHtmlLabelsHidden(false);
      labelsHidden = false;
    }
    lastReport = summarizeFrames();
    frameMs = [];
    renderMs = [];
  }

  function startWaterDrain() {
    frozen = false;
    drainFromFill = Math.max(0.0001, fill01);
    phase = "drain";
    tPhase = 0;
    settle01 = 0;
    settledCacheValid = false;
    fish.onWaterDrain?.();
    // 배수 시작: DOM HTML 먼저 복귀(스탬프 OFF) — 위치 튐 없이
    syncStampLabels();
    syncMotionUniforms();
  }

  function beginDrain() {
    if (!active || phase === "drain" || phase === "bookSink") return false;
    drainFromFill = Math.max(0.0001, fill01);
    // 책 먼저 가라앉힌 뒤 물 빠짐
    const canDrainNow = books.beginSink();
    if (!canDrainNow) {
      pendingDrainAfterBooks = true;
      phase = "bookSink";
      tPhase = 0;
      settle01 = 0;
      settledCacheValid = false;
      syncMotionUniforms();
      return true;
    }
    startWaterDrain();
    return true;
  }

  function requestExit() {
    return beginDrain();
  }

  function start() {
    if (cfg().enabled === false) return false;
    if (!ensureResources()) return false;
    syncUniformsFromConfig();
    bindExitControls();

    // 이미 물 페이지면 재INSERT로 토글하지 않음 — ESC/하늘로만 나감
    if (active) return false;

    active = true;
    frozen = false;
    phase = "rise";
    tPhase = 0;
    fill01 = 0;
    settle01 = 0;
    settledCacheValid = false;
    pendingDrainAfterBooks = false;
    wasHold = false;
    timeSec = 0;
    frameMs = [];
    renderMs = [];
    lastReport = null;
    captureFloatRests();
    syncPrevPageAnims();
    // rise 중엔 DOM HTML 유지 — hold 진입 시 스탬프
    syncStampLabels();
    ensureResources();
    books.onWaterStart(underwaterRoot);
    // 모델은 페이지 로드 시 preload — 여기선 등장만
    return true;
  }

  /**
   * scene CSS y(오버플로 포함 0=씬 맨 위) → 보드 y(0=디자인 상단, 음수=오버플로).
   * canvas pointer-events:none 이라 window 이벤트의 client 좌표로 판정.
   */
  function clientToBoardWater(clientX, clientY) {
    const b = api.clientToBoard?.(clientX, clientY);
    if (!b) return null;
    const o = api.getTitleOverflow?.() || 0;
    return { x: b.x, y: b.y - o };
  }

  function isAboveWavySurface(clientX, clientY) {
    const board = clientToBoardWater(clientX, clientY);
    if (!board) return false;
    const surfY = surfaceBoardY(board.x); // 출렁이는 실제 수면
    return board.y < surfY;
  }

  function setExitCursor(on) {
    if (typeof document === "undefined") return;
    if (on === exitCursorOn) return;
    exitCursorOn = on;
    const root = document.documentElement;
    if (on) {
      root.classList.add("water-exit-cursor");
      root.style.cursor = "pointer";
    } else {
      root.classList.remove("water-exit-cursor");
      root.style.cursor = "";
    }
  }

  function bindExitControls() {
    if (exitBound || typeof window === "undefined") return;
    exitBound = true;
    window.addEventListener("keydown", onExitKey, true);
    // capture: canvas pointer-events:none 이어도 window에서 실제 마우스 수신
    window.addEventListener("pointerdown", onExitPointer, true);
    window.addEventListener("pointermove", onExitPointerMove, true);
  }

  function unbindExitControls() {
    if (!exitBound || typeof window === "undefined") return;
    exitBound = false;
    window.removeEventListener("keydown", onExitKey, true);
    window.removeEventListener("pointerdown", onExitPointer, true);
    window.removeEventListener("pointermove", onExitPointerMove, true);
    setExitCursor(false);
  }

  function onExitKey(e) {
    if (!active) return;
    const keys = cfg().exitKeys || ["Escape"];
    if (!keys.includes(e.key) && !keys.includes(e.code)) return;
    // 차오름·배수 중 ESC도 무시 — hold에서만
    if (phase !== "hold") return;
    if (requestExit()) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function onExitPointerMove(e) {
    if (!active || cfg().exitClickSky === false || phase !== "hold") {
      setExitCursor(false);
      return;
    }
    const t = e.target;
    if (t?.closest?.(".natori-music, .align-toggle, button, a, input, textarea")) {
      setExitCursor(false);
      return;
    }
    setExitCursor(isAboveWavySurface(e.clientX, e.clientY));
  }

  function onExitPointer(e) {
    if (!active) return;
    if (cfg().exitClickSky === false) return;
    // 차오름·배수 중 무시 — 다 찬 hold만
    if (phase !== "hold") return;
    if (e.button != null && e.button !== 0) return;
    const t = e.target;
    if (t?.closest?.(".natori-music, .align-toggle, button, a, input, textarea")) {
      return;
    }
    if (!isAboveWavySurface(e.clientX, e.clientY)) return;
    if (requestExit()) {
      setExitCursor(false);
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function step(dt) {
    if (!active) return false;
    frameMs.push(dt * 1000);
    if (frameMs.length > 600) frameMs.shift();
    // 잔물결·배수용으로 timeSec 계속 진행
    timeSec += dt;
    if (frozen) {
      syncMotionUniforms();
      syncPrevPageAnims();
      applyFloatObjects();
      stepObjectDissolve(dt);
      fish.step(dt, { phase, fill01 });
      syncStampLabels();
      return true;
    }
    const c = cfg();
    const rise = riseDurationSec();
    const hold = Math.max(0, c.holdDuration ?? 1.5);
    const drain = Math.max(0.05, c.drainDuration ?? 1.8);
    const settleDur = Math.max(0.05, c.settleDuration ?? 0.8);
    const mode = c.holdMode || "stay";
    tPhase += dt;

    if (phase === "rise") {
      settle01 = 0;
      wasHold = false;
      const u = Math.min(1, tPhase / rise);
      fill01 = easeOutCubic(u);
      // 수면이 화면 중간을 지나면 금붕어 등장(hold 기다리지 않음)
      const appearAt = cfg().fish?.appearAtFill ?? 0.5;
      if (fill01 >= appearAt && !fish.getState?.()?.active) {
        fish.appear(underwaterRoot);
      }
      // 책: 거의 찬 시점에 미리 hold 대기 시작(onEnterHold는 한 번만)
      if (!booksEarly && fill01 >= (c.bookStartFill ?? 0.85)) {
        booksEarly = true;
        books.onEnterHold();
      }
      if (u >= 1) {
        phase = "hold";
        tPhase = 0;
        fill01 = 1;
        settle01 = 0;
        if (!booksEarly) books.onEnterHold();
        booksEarly = false;
        if (!fish.getState?.()?.active) fish.appear(underwaterRoot);
        syncStampLabels();
        wasHold = true;
      }
    } else if (phase === "hold") {
      fill01 = 1;
      if (!wasHold) {
        books.onEnterHold();
        if (!fish.getState?.()?.active) fish.appear(underwaterRoot);
        syncStampLabels();
        wasHold = true;
      }
      settle01 = Math.min(1, settle01 + dt / settleDur);
      // stay: 자동 배수 없음. auto: holdDuration 후 drain
      if (mode === "auto" && tPhase >= hold) {
        beginDrain();
      }
    } else if (phase === "bookSink") {
      fill01 = drainFromFill > 0 ? drainFromFill : 1;
      settle01 = 0;
      if (books.isSinkDone()) {
        pendingDrainAfterBooks = false;
        startWaterDrain();
      }
    } else if (phase === "drain") {
      settle01 = 0;
      const u = Math.min(1, tPhase / drain);
      fill01 = drainFromFill * (1 - easeInCubic(u));
      if (u >= 1) {
        finishAndClear();
        return false;
      }
    }

    books.step(dt, { phase, fill01 });
    fish.step(dt, { phase, fill01 });
    if (phase === "hold" && fish.wantsStoneDrain?.()) startWaterDrain();
    syncUniformsFromConfig();
    syncMotionUniforms();
    syncPrevPageAnims();
    applyFloatObjects();
    stepObjectDissolve(dt);
    syncStampLabels();
    return true;
  }

  function seek(opts = {}) {
    if (!ensureResources()) return getState();
    syncUniformsFromConfig();
    bindExitControls();
    if (!active) {
      active = true;
      captureFloatRests();
      frameMs = [];
      renderMs = [];
      syncStampLabels();
    }
    frozen = opts.freeze !== false;
    phase = opts.phase || "hold";
    const c = cfg();
    const u = Math.min(1, Math.max(0, opts.u ?? 0));
    tPhase = 0;
    settledCacheValid = false;
    if (phase === "rise") {
      const rise = riseDurationSec();
      tPhase = u * rise;
      fill01 =
        opts.fill01 != null
          ? Math.min(1, Math.max(0, opts.fill01))
          : easeOutCubic(u);
      settle01 = 0;
      fish.deactivate();
      syncStampLabels();
      if (
        opts.fish !== false &&
        fill01 >= (cfg().fish?.appearAtFill ?? 0.5)
      ) {
        fish.appear(underwaterRoot, { snapIn: false });
      }
    } else if (phase === "hold") {
      fill01 = 1;
      tPhase = u * (c.holdDuration ?? 1.5);
      // 캡처 기본: 고요 상태. settle:0~1로 덮어쓰기 가능
      settle01 =
        opts.settle != null ? Math.min(1, Math.max(0, opts.settle)) : 1;
      wasHold = true;
      // 캡처: 책 바로 띄운 상태
      if (opts.books !== false) {
        books.onWaterStart(underwaterRoot).then(() => {
          books.onEnterHold();
          books.forceFloating();
        });
      }
      if (opts.fish !== false) {
        fish.appear(underwaterRoot, {
          snapIn: opts.settle == null || opts.settle >= 0.999,
        });
      }
      syncStampLabels();
    } else if (phase === "drain") {
      const drain = Math.max(0.05, c.drainDuration ?? 1.8);
      drainFromFill = 1;
      tPhase = u * drain;
      fill01 = drainFromFill * (1 - easeInCubic(u));
      settle01 = 0;
      if (u >= 1) {
        finishAndClear();
        return getState();
      }
    } else if (phase === "idle") {
      finishAndClear();
      return getState();
    }
    timeSec = opts.timeSec ?? timeSec;
    syncMotionUniforms();
    syncPrevPageAnims();
    applyFloatObjects();
    stepObjectDissolve(1 / 60);
    return getState();
  }

  function stop() {
    if (!active) return;
    finishAndClear();
  }

  function renderWithWater(renderScenes) {
    const renderer = api.getRenderer();
    if (!renderer || !active) {
      renderScenes();
      return;
    }
    if (!ensureResources()) {
      renderScenes();
      return;
    }
    syncUniformsFromConfig();
    syncPupilUniforms();
    const t0 = performance.now();

    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevOutput = renderer.outputColorSpace;

    // 1) 수면 위 픽셀 동일성: 평소와 같이 캔버스에 직접 렌더
    renderer.outputColorSpace = prevOutput || THREE.SRGBColorSpace;
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = true;
    renderer.clear(true, true, true);
    renderScenes();

    // 고요+캐시: 격프레임 스킵. 동공·금붕어 활성이면 스킵 금지
    const pupilLive = !!api.pupilPointerActive?.();
    const fishLive = !!fish.getState?.()?.active;
    const canSkipRt =
      isSettled() && settledCacheValid && !pupilLive && !fishLive;
    settledSkipCounter = (settledSkipCounter + 1) % 2;
    let sceneTex = rt.texture;
    if (!(canSkipRt && settledSkipCounter === 1)) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setRenderTarget(rt);
      renderer.autoClear = true;
      renderer.clear(true, true, true);
      renderScenes();
      sceneTex = rt.texture;
      if (stampLabelsActive()) {
        const canvasEl = api.getCanvas();
        const tw = canvasEl?.width || 1;
        const th = canvasEl?.height || 1;
        // 장면에 섞지 않음(섞으면 물 어둡기를 한 번 더 먹어 글자가 꺼져 보임) — 물 패스에서 책 아래로 합성
        paintHtmlLabels(tw, th);
      }
      if (isSettled()) settledCacheValid = true;
    }
    {
      const on = stampLabelsActive() && !!labelTex;
      material.uniforms.tLabelsTop.value = on ? labelTex : emptyUnderTex;
      material.uniforms.uLabelsTopOn.value = on ? 1 : 0;
    }

    // 이전 페이지 분리형 블러(손·오이·토끼 등). pageBlurEnabled=false면 스킵.
    const blurOn = cfg().pageBlurEnabled !== false;
    const blurPx = blurOn ? cfg().blurMaxPx ?? 14 : 0;
    const blurTex = blurSceneToTargets(renderer, sceneTex, blurPx);

    // 물속 레이어(책·금붕어) — 이전 페이지 어둡기·블러 제외
    let underTex = emptyUnderTex;
    let bubbleTex = emptyBubbleTex;
    const underOn = cfg().underLayerEnabled !== false;
    const cam = api.getCamera?.();
    if (underOn && rtUnder && underwaterRoot && cam) {
      const drew = books.renderToUnder(renderer, cam, rtUnder, sceneUnder);
      if (!drew) {
        const prevClear = renderer.getClearColor(new THREE.Color());
        const prevAlpha = renderer.getClearAlpha();
        renderer.setRenderTarget(rtUnder);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, true, true);
        if (underwaterRoot.children?.length) {
          renderer.render(sceneUnder, cam);
        }
        renderer.setClearColor(prevClear, prevAlpha);
      }
      underTex = rtUnder.texture;
    }
    // 거품 전용 RT — OFF(USE_LEGACY_BUBBLE_RT). 코드 보존.
    const wantBubbles =
      USE_LEGACY_BUBBLE_RT &&
      underOn &&
      rtBubbles &&
      sceneBubbles &&
      cam &&
      books.hasBubbles?.();
    if (wantBubbles) {
      const prevClear = renderer.getClearColor(new THREE.Color());
      const prevAlpha = renderer.getClearAlpha();
      renderer.setRenderTarget(rtBubbles);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, true);
      renderer.render(sceneBubbles, cam);
      renderer.setClearColor(prevClear, prevAlpha);
      bubbleTex = rtBubbles.texture;
      const ec = books.getBubbleEdgeColor?.() || bubbleEdgeColor;
      if (Array.isArray(ec)) bubbleEdgeColor = ec;
    }
    material.uniforms.tScene.value = sceneTex;
    material.uniforms.tSceneBlur.value = blurTex || sceneTex;
    material.uniforms.tUnder.value = underTex;
    // 절차적 거품 ON 시 tBubbles는 항상 빈 텍스처(스크린 합성 OFF)
    const bubblesForComposite = USE_LEGACY_BUBBLE_RT
      ? bubbleTex || emptyBubbleTex
      : emptyBubbleTex;
    if (material.uniforms.tBubbles) {
      material.uniforms.tBubbles.value = bubblesForComposite;
    } else {
      // 핫리로드/옛 material 대비 — 유니폼 누락 시 추가
      material.uniforms.tBubbles = { value: bubblesForComposite };
      material.uniforms.uBubbleEdgeColor = {
        value: new THREE.Vector3(
          bubbleEdgeColor[0],
          bubbleEdgeColor[1],
          bubbleEdgeColor[2]
        ),
      };
      material.uniforms.uBubbleDistort = { value: bubbleDistortDebug };
      material.needsUpdate = true;
    }
    material.uniforms.uBubbleEdgeColor.value.set(
      bubbleEdgeColor[0],
      bubbleEdgeColor[1],
      bubbleEdgeColor[2]
    );
    material.uniforms.uBubbleDistort.value = bubbleDistortDebug;
    {
      const bp = cfg().bookPop || {};
      const lm = bp.bubbleLensMag || [1.1, 1.2];
      if (material.uniforms.uBubbleLens) {
        // 레거시 렌즈도 OFF — 절차적 패스가 담당
        material.uniforms.uBubbleLens.value =
          USE_LEGACY_BUBBLE_RT && bp.bubbleLens === true ? 1 : 0;
      }
      if (material.uniforms.uBubbleLensMag0) {
        material.uniforms.uBubbleLensMag0.value = lm[0] ?? 1.1;
        material.uniforms.uBubbleLensMag1.value = lm[1] ?? 1.2;
        material.uniforms.uBubbleBrightShadow.value =
          bp.brightBgEdgeStrength ?? 0.35;
      }
    }
    material.uniforms.uFill.value = fill01;
    material.uniforms.uTime.value = timeSec;
    syncMotionUniforms();

    // 3) 물 합성 → 최종 RT (거품 렌즈 소스: 수면 위=장면, 아래=물색)
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    if (rtWaterFinal && copyMat && sceneCopy) {
      renderer.setRenderTarget(rtWaterFinal);
      renderer.autoClear = true;
      renderer.clear(true, true, true);
      copyMat.uniforms.tScene.value = sceneTex;
      renderer.autoClear = false;
      renderer.render(sceneCopy, camBlit);
      renderer.render(sceneBlit, camBlit);
    }

    // 4) 수면 아래(+위 어둡기) 캔버스 덮어쓰기 — 수면 위 픽셀은 discard로 유지
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = false;
    renderer.render(sceneBlit, camBlit);

    // 5) 절차적 거품 — 최종 RT 렌즈 샘플, 라벨 직전 마지막 패스
    const wantProcBubbles =
      !USE_LEGACY_BUBBLE_RT &&
      books.hasBubbles?.() &&
      sceneBubbles &&
      cam &&
      rtWaterFinal;
    if (wantProcBubbles) {
      books.setBubblesFinalTexture?.(rtWaterFinal.texture);
      const ec = books.getBubbleEdgeColor?.() || bubbleEdgeColor;
      if (Array.isArray(ec)) bubbleEdgeColor = ec;
      renderer.setRenderTarget(prevTarget);
      renderer.autoClear = false;
      renderer.render(sceneBubbles, cam);
    }

    // 6) 스탬프 활성 시 수면 위 라벨 복원
    if (stampLabelsActive() && labelAboveMat && labelTex && sceneLabelAbove) {
      const c = cfg();
      const u = labelAboveMat.uniforms;
      u.tLabels.value = labelTex;
      u.uResolution.value.copy(material.uniforms.uResolution.value);
      u.uTime.value = timeSec;
      u.uFill.value = fill01;
      u.uFillHeight.value = resolveFillHeight();
      u.uWaveAmpMin.value = c.waveAmpMin ?? 8;
      u.uWaveAmpMax.value = c.waveAmpMax ?? 14;
      u.uWaveSpeed.value = c.waveSpeed ?? 1.35;
      u.uSurfaceBandPx.value = c.surfaceBandPx ?? 16;
      u.uSurfaceTiltPx.value = c.surfaceTiltPx ?? 12;
      u.uWaveMul.value = material.uniforms.uWaveMul.value; // 물 패스와 같은 수면선
      renderer.render(sceneLabelAbove, camBlit);
    }

    renderer.outputColorSpace = prevOutput;
    renderer.autoClear = prevAutoClear;

    renderMs.push(performance.now() - t0);
    if (renderMs.length > 600) renderMs.shift();
  }

  function isActive() {
    return active;
  }

  /** 물이 차기 시작하는 순간부터 배수 끝날 때까지 이전 페이지 상호작용 잠금 */
  function locksInteraction() {
    return !!active;
  }

  function getState() {
    return {
      active,
      phase,
      frozen,
      holdMode: cfg().holdMode || "stay",
      settle01: +settle01.toFixed(3),
      motion: +bodyMotionAmount().toFixed(3),
      waveMul: +waveMulAmount().toFixed(3),
      waveAmp: waveAmpsNow(),
      bigWaveAmp: +bigWaveAmpNow().toFixed(2),
      fillHeight: +resolveFillHeight().toFixed(4),
      finalLevelRef: cfg().finalLevelRef || null,
      oMidY: api.getTitleLetterMidY?.("O") ?? null,
      riseDurationSec: +riseDurationSec().toFixed(3),
      pageBrightMin: cfg().pageBrightMin ?? 0.4,
      pageSatMin: cfg().pageSatMin ?? 0.45,
      prevAnimsPaused: !!active,
      settled: isSettled(),
      freezesPageMotion: freezesPageMotion(),
      tPhase: +tPhase.toFixed(3),
      fill01: +fill01.toFixed(4),
      timeSec: +timeSec.toFixed(3),
      floatObjects: !!cfg().floatObjects,
      stampHtmlLabels: cfg().stampHtmlLabels === true,
      stampActive: stampLabelsActive(),
      labelsHidden,
      labelsHidden,
      locksInteraction: locksInteraction(),
      underLayerChildren: underwaterRoot?.children?.length ?? 0,
      bubbleDistort: bubbleDistortDebug > 0.5,
      books: books.getState(),
      fish: fish.getState(),
      depthLayers: books.getDepthLayers(),
      blurMaxPx: cfg().blurMaxPx ?? 14,
      pageBlurEnabled: cfg().pageBlurEnabled !== false,
      blurExcludeEye: cfg().blurExcludeEye !== false,
      objectDissolve: {
        enabled: cfg().objectDissolve?.enabled !== false,
        fadeDur: cfg().objectDissolve?.fadeDur ?? 0.4,
      },
      frame: summarizeFrames(),
      lastReport,
    };
  }

  function invalidateSettledCache() {
    settledCacheValid = false;
  }

  function getFrameReport() {
    return lastReport || summarizeFrames();
  }

  function resize() {
    if (rt || active) ensureResources();
  }

  function destroy() {
    stop();
    fish.destroy();
    books.destroy();
    unbindExitControls();
    setPrevPageAnimsPaused(false);
    rt?.dispose?.();
    rtStamp?.dispose?.();
    rtUnder?.dispose?.();
    rtBubbles?.dispose?.();
    rtWaterFinal?.dispose?.();
    rtBlurA?.dispose?.();
    rtBlurB?.dispose?.();
    rt = null;
    rtStamp = null;
    rtUnder = null;
    rtBubbles = null;
    rtWaterFinal = null;
    rtBlurA = null;
    rtBlurB = null;
    pageBlurMat?.dispose?.();
    pageBlurMat = null;
    copyDownMat?.dispose?.();
    copyDownMat = null;
    pageBlurQuad?.geometry?.dispose?.();
    pageBlurQuad = null;
    scenePageBlur = null;
    material?.dispose?.();
    copyMat?.dispose?.();
    stampMat?.dispose?.();
    labelAboveMat?.dispose?.();
    material = null;
    copyMat = null;
    stampMat = null;
    labelAboveMat = null;
    quad?.geometry?.dispose?.();
    copyQuad?.geometry?.dispose?.();
    stampQuad?.geometry?.dispose?.();
    labelAboveQuad?.geometry?.dispose?.();
    quad = null;
    copyQuad = null;
    stampQuad = null;
    labelAboveQuad = null;
    labelTex?.dispose?.();
    labelTex = null;
    labelCanvas = null;
    emptyUnderTex?.dispose?.();
    emptyUnderTex = null;
    emptyBubbleTex?.dispose?.();
    emptyBubbleTex = null;
    sceneBlit = null;
    sceneCopy = null;
    sceneStamp = null;
    sceneLabelAbove = null;
    sceneUnder = null;
    underwaterRoot = null;
    sceneBubbles = null;
    bubbleRoot = null;
    camBlit = null;
  }

  return {
    submergeAtClient,
    start,
    stop,
    step,
    seek,
    requestExit,
    renderWithWater,
    isActive,
    isSettled,
    freezesPageMotion,
    locksInteraction,
    invalidateSettledCache,
    getUnderwaterRoot: () => underwaterRoot,
    getBubbleRoot: () => bubbleRoot,
    getDepthLayers: () => books.getDepthLayers(),
    getBookBoardBounds: () => books.getBoardBounds?.() || [],
    preloadFish: () => fish.preload(),
    popBook: (id, origin) => books.popBook?.(id, origin),
    forcePopSurface: (n) => books.forcePopSurface?.(n),
    setFrozen: (on) => {
      frozen = !!on;
    },
    /** 검증용 — frozen이어도 책/거품만 고정 dt로 진행 */
    tickBooks: (dt = 1 / 24) => {
      if (!active) return;
      books.step(Math.min(0.05, Math.max(0, dt)), { phase, fill01 });
    },
    setBubbleDistort: (on) => {
      bubbleDistortDebug = on ? 1 : 0;
    },
    getBubbleDistort: () => bubbleDistortDebug > 0.5,
    getState,
    getFrameReport,
    resize,
    destroy,
  };
}

export function initWaterFx(sceneApi) {
  const trigger = WATER?.trigger || "stoneBook";
  if (WATER?.enabled === false) {
    return { destroy() {} };
  }
  sceneApi?.onInsertComplete?.(trigger, () => {
    sceneApi.startWaterFx?.();
  });
  return {
    start: () => sceneApi.startWaterFx?.(),
    exit: () => sceneApi.exitWaterFx?.(),
    getState: () => sceneApi.getWaterState?.(),
    seek: (o) => sceneApi.seekWaterFx?.(o),
    destroy() {},
  };
}
