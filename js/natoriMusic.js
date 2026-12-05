/**
 * 나토리 INSERT → YouTube MV 재생.
 * 첫 로드에 스크립트/iframe 없음. 나토리 드래그 시작 때 API 지연 로드.
 */

import { NATORI_MUSIC } from "./layout.js?v=chuchuBelly7";

const YT_API_SRC = "https://www.youtube.com/iframe_api";
const STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
};

let root = null;
let panel = null;
let frameHost = null;
let captionEl = null;
let errorEl = null;
let player = null;
let apiPromise = null;
let pendingPlay = false;
let hideTimer = null;
let visible = false;
let destroyed = false;
let lastPlayerState = null;
let playerReady = false;

function cfg() {
  return NATORI_MUSIC || {};
}

function loadYouTubeApi() {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try {
        prev?.();
      } catch (_) {
        /* ignore */
      }
      resolve(window.YT);
    };
    const existing = document.querySelector(`script[src="${YT_API_SRC}"]`);
    if (!existing) {
      const s = document.createElement("script");
      s.src = YT_API_SRC;
      s.async = true;
      s.onerror = () => reject(new Error("YouTube API script failed"));
      document.head.appendChild(s);
    }
    // 이미 콜백이 지나간 경우
    const poll = setInterval(() => {
      if (window.YT?.Player) {
        clearInterval(poll);
        resolve(window.YT);
      }
    }, 50);
    setTimeout(() => clearInterval(poll), 20000);
  });
  return apiPromise;
}

function ensureDom() {
  if (root) return root;
  const c = cfg();
  const w = Math.max(200, c.width ?? 356);
  const h = Math.max(200, c.height ?? 200);

  root = document.createElement("div");
  root.className = "natori-music";
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = `
    <div class="natori-music__panel">
      <div class="natori-music__frame" style="width:${w}px;height:${h}px">
        <div id="natori-yt-host" class="natori-music__host"></div>
      </div>
      <p class="natori-music__caption"></p>
      <div class="natori-music__error" hidden>
        <p class="natori-music__error-msg">이 영상은 임베드 재생이 제한됩니다.</p>
        <a class="natori-music__error-link" href="#" target="_blank" rel="noopener noreferrer">YouTube에서 보기</a>
      </div>
    </div>
  `;
  document.body.appendChild(root);
  panel = root.querySelector(".natori-music__panel");
  frameHost = root.querySelector("#natori-yt-host");
  captionEl = root.querySelector(".natori-music__caption");
  errorEl = root.querySelector(".natori-music__error");
  captionEl.textContent = c.caption || "natori — Eureka";
  const link = root.querySelector(".natori-music__error-link");
  link.href = c.watchUrl || `https://www.youtube.com/watch?v=${c.videoId}`;
  return root;
}

let userPaused = false;

function clearHideTimer() {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
}

function scheduleHideAfterPause() {
  clearHideTimer();
  // 스페이스바로 직접 멈춘 경우엔 자동으로 닫지 않음
  if (userPaused) return;
  const sec = Math.max(0.5, cfg().autoHideAfterPause ?? 5);
  hideTimer = setTimeout(() => {
    hideTimer = null;
    hidePlayer(true);
  }, sec * 1000);
}

function showPanel() {
  ensureDom();
  root.setAttribute("aria-hidden", "false");
  root.classList.add("is-visible");
  visible = true;
  // 에러 UI 숨기고 프레임 표시
  if (errorEl) errorEl.hidden = true;
  const frame = root.querySelector(".natori-music__frame");
  if (frame) frame.hidden = false;
  if (captionEl) captionEl.hidden = false;
}

function hidePlayer(stop = true) {
  clearHideTimer();
  userPaused = false;
  pendingPlay = false;
  if (!root) return;
  root.classList.remove("is-visible");
  root.setAttribute("aria-hidden", "true");
  visible = false;
  if (stop && player?.stopVideo) {
    try {
      player.stopVideo();
    } catch (_) {
      /* ignore */
    }
  } else if (stop && player?.pauseVideo) {
    try {
      player.pauseVideo();
    } catch (_) {
      /* ignore */
    }
  }
}

function showError(code) {
  ensureDom();
  showPanel();
  const frame = root.querySelector(".natori-music__frame");
  if (frame) frame.hidden = true;
  if (captionEl) captionEl.hidden = true;
  if (errorEl) {
    errorEl.hidden = false;
    const msg = errorEl.querySelector(".natori-music__error-msg");
    if (msg) {
      msg.textContent =
        code === 101 || code === 150
          ? "이 영상은 임베드 재생이 제한됩니다."
          : `재생할 수 없습니다 (오류 ${code}).`;
    }
  }
  try {
    player?.destroy?.();
  } catch (_) {
    /* ignore */
  }
  player = null;
}

function onPlayerStateChange(ev) {
  const st = ev?.data;
  lastPlayerState = st;
  if (st === STATE.PLAYING || st === STATE.BUFFERING) {
    clearHideTimer();
  } else if (st === STATE.PAUSED) {
    scheduleHideAfterPause();
  } else if (st === STATE.ENDED) {
    clearHideTimer();
    hidePlayer(true);
  }
}

function onPlayerError(ev) {
  const code = ev?.data;
  if (code === 101 || code === 150 || code === 2 || code === 5 || code === 100) {
    showError(code);
  }
}

function createPlayer() {
  ensureDom();
  const c = cfg();
  const YT = window.YT;
  if (!YT?.Player) return null;
  if (player) return player;

  // host must be empty element for YT.Player
  if (!frameHost) frameHost = root.querySelector("#natori-yt-host");
  frameHost.innerHTML = "";
  const mount = document.createElement("div");
  mount.id = "natori-yt-player";
  frameHost.appendChild(mount);

  player = new YT.Player(mount.id, {
    width: Math.max(200, c.width ?? 356),
    height: Math.max(200, c.height ?? 200),
    videoId: c.videoId,
    host: "https://www.youtube.com",
    playerVars: {
      autoplay: 0,
      controls: 1,
      rel: 0,
      modestbranding: 1,
      playsinline: 1,
      fs: 1,
      enablejsapi: 1,
      origin: window.location.origin,
    },
    events: {
      onReady: () => {
        playerReady = true;
        // allow attr on generated iframe
        const iframe = root?.querySelector("iframe");
        if (iframe) {
          iframe.setAttribute(
            "allow",
            "autoplay; encrypted-media; picture-in-picture"
          );
          iframe.style.border = "0";
          iframe.style.width = "100%";
          iframe.style.height = "100%";
        }
        if (pendingPlay) {
          pendingPlay = false;
          playFromStart();
        }
      },
      onStateChange: onPlayerStateChange,
      onError: onPlayerError,
    },
  });
  return player;
}

function playFromStart() {
  if (!playerReady || !player?.playVideo) {
    pendingPlay = true;
    return;
  }
  try {
    player.seekTo(0, true);
    player.unMute?.();
    player.setVolume?.(100);
    player.playVideo();
  } catch (_) {
    pendingPlay = true;
  }
}

async function preload() {
  if (cfg().enabled === false || destroyed) return;
  ensureDom();
  try {
    await loadYouTubeApi();
    if (destroyed) return;
    createPlayer();
  } catch (e) {
    console.warn("[natoriMusic] API preload failed", e);
  }
}

async function playOnInsert() {
  if (cfg().enabled === false || destroyed) return;
  clearHideTimer();
  showPanel();
  pendingPlay = true;
  try {
    await loadYouTubeApi();
    if (destroyed) return;
    createPlayer();
    // onReady에서 pendingPlay 처리. 이미 ready면 바로
    if (playerReady && player?.playVideo) {
      pendingPlay = false;
      playFromStart();
    }
  } catch (e) {
    console.warn("[natoriMusic] play failed", e);
    showError(0);
  }
}

/**
 * @param {object} sceneApi
 */
export function initNatoriMusic(sceneApi) {
  if (cfg().enabled === false) {
    return { destroy() {} };
  }

  sceneApi?.onDragBegin?.("natori", () => {
    preload();
  });
  sceneApi?.onInsertComplete?.("natori", () => {
    playOnInsert();
  });

  function isPlaying() {
    if (!visible || destroyed) return false;
    // 스페이스바 일시정지 중에도 하트는 계속
    if (userPaused) return true;
    return (
      lastPlayerState === STATE.PLAYING ||
      lastPlayerState === STATE.BUFFERING
    );
  }

  /** ESC: 멈추고 닫기 / Space: 노래만 일시정지·재생 토글 (하트는 계속) */
  function onKey(e) {
    if (!visible || destroyed || !player) return;
    const tag = (e.target?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || e.target?.isContentEditable) return;
    if (e.key === "Escape" || e.key === "Esc") {
      e.preventDefault();
      e.stopPropagation();
      hidePlayer(true);
      return;
    }
    if (e.key === " " || e.key === "Spacebar" || e.code === "Space") {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      try {
        if (userPaused) {
          userPaused = false;
          clearHideTimer();
          player.playVideo?.();
        } else {
          userPaused = true;
          clearHideTimer();
          player.pauseVideo?.();
        }
      } catch (_) {
        /* ignore */
      }
    }
  }
  window.addEventListener("keydown", onKey, { capture: true });

  function snapshot() {
    return {
      visible,
      hasPlayer: !!player,
      playerReady,
      pendingPlay,
      lastPlayerState,
      playing: isPlaying(),
      userPaused,
      videoId: cfg().videoId,
    };
  }

  return {
    preload,
    playOnInsert,
    hide: () => hidePlayer(true),
    isPlaying,
    getState: snapshot,
    /** 테스트·디버그용 */
    pause: () => {
      try {
        player?.pauseVideo?.();
      } catch (_) {
        /* ignore */
      }
      lastPlayerState = STATE.PAUSED;
    },
    /** 캡처용: YouTube 없이 PLAYING/PAUSED 시뮬레이션 */
    debugSetPlaying(on = true) {
      ensureDom();
      if (on) {
        visible = true;
        root?.classList.add("is-visible");
        root?.setAttribute("aria-hidden", "false");
        lastPlayerState = STATE.PLAYING;
        clearHideTimer();
      } else {
        lastPlayerState = STATE.PAUSED;
      }
      return snapshot();
    },
    destroy() {
      destroyed = true;
      window.removeEventListener("keydown", onKey, { capture: true });
      clearHideTimer();
      try {
        player?.destroy?.();
      } catch (_) {
        /* ignore */
      }
      player = null;
      root?.remove();
      root = null;
    },
  };
}
