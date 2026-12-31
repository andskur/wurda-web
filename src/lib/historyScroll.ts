const WINDOW_SCROLL_KEY = "wurda.history.scroll.v1";
const MAX_ENTRIES = 120;
const INPUT_EVENTS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

const memoryScroll = new Map<string, number>();

function hasStorage(): boolean {
  return typeof window !== "undefined" && typeof window.sessionStorage !== "undefined";
}

function loadScrollStore(): void {
  if (!hasStorage() || memoryScroll.size > 0) return;
  try {
    const raw = window.sessionStorage.getItem(WINDOW_SCROLL_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;
    for (const entry of parsed) {
      if (Array.isArray(entry) && entry.length === 2 && typeof entry[0] === "string") {
        memoryScroll.set(entry[0], entry[1] as number);
      }
    }
  } catch {
    // Ignore malformed or blocked storage.
  }
}

function bindUserCancel(handler: () => void): () => void {
  for (const ev of INPUT_EVENTS) window.addEventListener(ev, handler, { passive: true });
  return () => {
    for (const ev of INPUT_EVENTS) window.removeEventListener(ev, handler);
  };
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
  loadScrollStore();
  const value = memoryScroll.get(historyKey);
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export function writeHistoryScroll(historyKey: string, scrollY: number): void {
  if (!historyKey || !Number.isFinite(scrollY)) return;
  loadScrollStore();
  if (memoryScroll.has(historyKey)) memoryScroll.delete(historyKey);
  memoryScroll.set(historyKey, Math.max(0, Math.round(scrollY)));
  while (memoryScroll.size > MAX_ENTRIES) {
    const oldest = memoryScroll.keys().next().value;
    if (oldest === undefined) break;
    memoryScroll.delete(oldest);
  }
  if (!hasStorage()) return;
  try {
    window.sessionStorage.setItem(WINDOW_SCROLL_KEY, JSON.stringify(Array.from(memoryScroll.entries())));
  } catch {
    // Ignore quota or privacy-mode errors.
  }
}

export function resetHistoryScrollForTests(): void {
  memoryScroll.clear();
  if (hasStorage()) {
    try {
      window.sessionStorage.removeItem(WINDOW_SCROLL_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
}

let releaseAnchorHold: (() => void) | null = null;

function holdOverflowAnchorNone(): void {
  if (typeof document === "undefined" || !document.documentElement?.style || releaseAnchorHold) {
    return;
  }
  const rootStyle = document.documentElement.style;
  const prev = rootStyle.overflowAnchor;
  rootStyle.overflowAnchor = "none";
  let unbind = () => {};
  const release = () => {
    rootStyle.overflowAnchor = prev;
    unbind();
    if (releaseAnchorHold === release) releaseAnchorHold = null;
  };
  unbind = bindUserCancel(release);
  releaseAnchorHold = release;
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
  if (clampedTarget > 0) holdOverflowAnchorNone();
  else releaseAnchorHold?.();

  let cancelled = false;
  let rafId = 0;
  let resizeObserver: ResizeObserver | null = null;
  let mutationObserver: MutationObserver | null = null;
  let unbind = () => {};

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
    unbind();
    options?.onDone?.();
  };

  unbind = bindUserCancel(stop);

  if (clampedTarget <= 0) {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      if (!cancelled) window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
      stop();
    });
    return stop;
  }

  const tryScroll = () => {
    if (cancelled) return;
    window.scrollTo({ top: clampedTarget, left: 0, behavior: "instant" as ScrollBehavior });
    if (Math.abs(window.scrollY - clampedTarget) <= 1.5) stop();
  };

  const scheduleAttempt = () => {
    if (cancelled || rafId !== 0) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      tryScroll();
    });
  };

  tryScroll();
  if (cancelled) return stop;

  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(scheduleAttempt);
    if (document.documentElement) resizeObserver.observe(document.documentElement);
    if (document.body) resizeObserver.observe(document.body);
  }
  if (typeof MutationObserver !== "undefined" && document.body) {
    mutationObserver = new MutationObserver(scheduleAttempt);
    mutationObserver.observe(document.body, { childList: true, subtree: true });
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
  let unbind = () => {};

  const stop = () => {
    if (cancelled) return;
    cancelled = true;
    if (rafId !== 0) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    mutationObserver?.disconnect();
    mutationObserver = null;
    unbind();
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

  unbind = bindUserCancel(stop);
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
