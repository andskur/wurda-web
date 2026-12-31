import type { CameraState } from "./mapProjection";

const WINDOW_SCROLL_KEY = "wurda.history.scroll.v1";
const MAP_STATE_KEY = "wurda.history.map.v1";
const MAX_ENTRIES = 120;

export interface SavedMapPaneState {
  cameraScopeKey: string;
  camera: CameraState | null;
  selectedSpotKey: string | null;
  showMissing: boolean;
  sheetOpen: boolean;
  listScrollTop: number;
}

const memoryScroll = new Map<string, number>();
const memoryMapState = new Map<string, SavedMapPaneState>();

function canUseSessionStorage(): boolean {
  return typeof window !== "undefined" && typeof window.sessionStorage !== "undefined";
}

function loadStore<T>(storageKey: string, target: Map<string, T>): void {
  if (!canUseSessionStorage() || target.size > 0) return;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;
    for (const entry of parsed) {
      if (Array.isArray(entry) && entry.length === 2 && typeof entry[0] === "string") {
        target.set(entry[0], entry[1] as T);
      }
    }
  } catch {
    // Ignore malformed or blocked storage.
  }
}

function persistStore<T>(storageKey: string, source: Map<string, T>): void {
  if (!canUseSessionStorage()) return;
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify(Array.from(source.entries())));
  } catch {
    // Ignore quota or privacy-mode errors.
  }
}

function setBounded<T>(source: Map<string, T>, key: string, value: T): void {
  if (!key) return;
  if (source.has(key)) {
    source.delete(key);
  }
  source.set(key, value);
  while (source.size > MAX_ENTRIES) {
    const oldest = source.keys().next().value;
    if (oldest === undefined) break;
    source.delete(oldest);
  }
}

export function setManualScrollRestoration(): void {
  if (typeof window === "undefined" || !("scrollRestoration" in window.history)) return;
  try {
    window.history.scrollRestoration = "manual";
  } catch {
    // Ignore read-only history implementations.
  }
}

export function readHistoryScroll(historyKey: string): number | null {
  if (!historyKey) return null;
  loadStore(WINDOW_SCROLL_KEY, memoryScroll);
  const value = memoryScroll.get(historyKey);
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  return value;
}

export function writeHistoryScroll(historyKey: string, scrollY: number): void {
  if (!historyKey || !Number.isFinite(scrollY)) return;
  loadStore(WINDOW_SCROLL_KEY, memoryScroll);
  setBounded(memoryScroll, historyKey, Math.max(0, Math.round(scrollY)));
  persistStore(WINDOW_SCROLL_KEY, memoryScroll);
}

export function readHistoryMapState(historyKey: string): SavedMapPaneState | null {
  if (!historyKey) return null;
  loadStore(MAP_STATE_KEY, memoryMapState);
  const value = memoryMapState.get(historyKey);
  if (!value || typeof value.cameraScopeKey !== "string") return null;
  const cam = value.camera;
  const validCam =
    cam &&
    typeof cam.cx === "number" &&
    typeof cam.cy === "number" &&
    typeof cam.zoom === "number" &&
    Number.isFinite(cam.cx) &&
    Number.isFinite(cam.cy) &&
    Number.isFinite(cam.zoom) &&
    cam.zoom > 0
      ? cam
      : null;
  return {
    cameraScopeKey: value.cameraScopeKey,
    camera: validCam,
    selectedSpotKey: typeof value.selectedSpotKey === "string" ? value.selectedSpotKey : null,
    showMissing: Boolean(value.showMissing),
    sheetOpen: Boolean(value.sheetOpen),
    listScrollTop:
      typeof value.listScrollTop === "number" && Number.isFinite(value.listScrollTop)
        ? Math.max(0, value.listScrollTop)
        : 0,
  };
}

export function writeHistoryMapState(historyKey: string, state: SavedMapPaneState): void {
  if (!historyKey || !state.cameraScopeKey) return;
  loadStore(MAP_STATE_KEY, memoryMapState);
  setBounded(memoryMapState, historyKey, {
    ...state,
    listScrollTop: Math.max(0, state.listScrollTop),
  });
  persistStore(MAP_STATE_KEY, memoryMapState);
}

export function resetHistoryScrollForTests(): void {
  memoryScroll.clear();
  memoryMapState.clear();
  if (canUseSessionStorage()) {
    try {
      window.sessionStorage.removeItem(WINDOW_SCROLL_KEY);
      window.sessionStorage.removeItem(MAP_STATE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
}

let releaseAnchorHold: (() => void) | null = null;

function holdOverflowAnchorNone(): void {
  if (typeof document === "undefined" || !document.documentElement?.style) return;
  if (releaseAnchorHold) return;
  const rootStyle = document.documentElement.style;
  const prev = rootStyle.overflowAnchor;
  rootStyle.overflowAnchor = "none";

  const release = () => {
    rootStyle.overflowAnchor = prev;
    window.removeEventListener("wheel", release);
    window.removeEventListener("touchstart", release);
    window.removeEventListener("pointerdown", release);
    window.removeEventListener("keydown", release);
    if (releaseAnchorHold === release) {
      releaseAnchorHold = null;
    }
  };
  releaseAnchorHold = release;
  window.addEventListener("wheel", release, { passive: true });
  window.addEventListener("touchstart", release, { passive: true });
  window.addEventListener("pointerdown", release, { passive: true });
  window.addEventListener("keydown", release, { passive: true });
}

/**
 * Scroll the window to `targetY` immediately and keep correcting as late content
 * expands the page (via ResizeObserver and MutationObserver, with no fixed wait
 * timer). Stops as soon as `targetY` is reached or on any user input event.
 */
export function restoreWindowScroll(
  targetY: number,
  options?: { onDone?: () => void },
): () => void {
  if (typeof window === "undefined") {
    options?.onDone?.();
    return () => {};
  }

  const clampedTarget = Math.max(0, targetY);
  if (clampedTarget > 0) {
    holdOverflowAnchorNone();
  } else {
    releaseAnchorHold?.();
  }
  let cancelled = false;
  let rafId = 0;
  let resizeObserver: ResizeObserver | null = null;
  let mutationObserver: MutationObserver | null = null;

  const stop = () => {
    if (cancelled) return;
    cancelled = true;
    if (rafId !== 0) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    resizeObserver?.disconnect();
    resizeObserver = null;
    mutationObserver?.disconnect();
    mutationObserver = null;
    window.removeEventListener("wheel", stop);
    window.removeEventListener("touchstart", stop);
    window.removeEventListener("pointerdown", stop);
    window.removeEventListener("keydown", stop);
    options?.onDone?.();
  };

  if (clampedTarget <= 0) {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      if (!cancelled) {
        window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
      }
      stop();
    });
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchstart", stop, { passive: true });
    window.addEventListener("pointerdown", stop, { passive: true });
    window.addEventListener("keydown", stop, { passive: true });
    return stop;
  }

  const tryScroll = () => {
    if (cancelled) return;
    window.scrollTo({ top: clampedTarget, left: 0, behavior: "instant" as ScrollBehavior });
    if (Math.abs(window.scrollY - clampedTarget) <= 1.5) {
      stop();
    }
  };

  const scheduleAttempt = () => {
    if (cancelled || rafId !== 0) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      tryScroll();
    });
  };

  window.addEventListener("wheel", stop, { passive: true });
  window.addEventListener("touchstart", stop, { passive: true });
  window.addEventListener("pointerdown", stop, { passive: true });
  window.addEventListener("keydown", stop, { passive: true });

  // Attempt immediately before observing further growth.
  tryScroll();
  if (cancelled) return stop;

  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(scheduleAttempt);
    if (document.documentElement) resizeObserver.observe(document.documentElement);
    if (document.body) resizeObserver.observe(document.body);
  }
  if (typeof MutationObserver !== "undefined" && document.body) {
    mutationObserver = new MutationObserver(scheduleAttempt);
    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  scheduleAttempt();
  return stop;
}

/**
 * Scroll to a hash anchor once it appears in the document. Stops immediately on
 * user input.
 */
export function scrollToHashTarget(hash: string, onDone?: () => void): () => void {
  if (typeof window === "undefined" || !hash || hash === "#") {
    onDone?.();
    return () => {};
  }
  const rawId = hash.startsWith("#") ? hash.slice(1) : hash;
  let id = rawId;
  try {
    id = decodeURIComponent(rawId);
  } catch {
    id = rawId;
  }

  let cancelled = false;
  let rafId = 0;
  let mutationObserver: MutationObserver | null = null;

  const stop = () => {
    if (cancelled) return;
    cancelled = true;
    if (rafId !== 0) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    mutationObserver?.disconnect();
    mutationObserver = null;
    window.removeEventListener("wheel", stop);
    window.removeEventListener("touchstart", stop);
    window.removeEventListener("pointerdown", stop);
    window.removeEventListener("keydown", stop);
    onDone?.();
  };

  const tryLocate = () => {
    if (cancelled) return;
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "start" });
      stop();
    }
  };

  window.addEventListener("wheel", stop, { passive: true });
  window.addEventListener("touchstart", stop, { passive: true });
  window.addEventListener("pointerdown", stop, { passive: true });
  window.addEventListener("keydown", stop, { passive: true });

  tryLocate();
  if (cancelled) return stop;

  if (typeof MutationObserver !== "undefined" && document.body) {
    mutationObserver = new MutationObserver(() => {
      if (cancelled || rafId !== 0) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        tryLocate();
      });
    });
    mutationObserver.observe(document.body, { childList: true, subtree: true });
  }

  return stop;
}
