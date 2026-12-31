const WINDOW_SCROLL_KEY = "wurda.history.scroll.v1";
const INPUT_EVENTS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

const memoryScroll = new Map<string, number>();
let loaded = false;
let dirty = false;
let flushTimer = 0;
let createdKey = "";

const isValidKey = (k: unknown): k is string => typeof k === "string" && k !== "" && k !== "default";
const store = () => (typeof window !== "undefined" ? window.sessionStorage : undefined);

function loadStore(): void {
  const s = store();
  if (!s || loaded) return;
  loaded = true;
  try {
    for (const [k, v] of JSON.parse(s.getItem(WINDOW_SCROLL_KEY) ?? "[]") as unknown[][]) {
      if (isValidKey(k)) memoryScroll.set(k, v as number);
    }
  } catch { /* ignore */ }
}

export function flushHistoryScroll(): void {
  clearTimeout(flushTimer);
  flushTimer = 0;
  if (!dirty) return;
  dirty = false;
  try {
    store()?.setItem(WINDOW_SCROLL_KEY, JSON.stringify([...memoryScroll]));
  } catch { /* ignore */ }
}

const bindCancel = (fn: () => void) => {
  for (const ev of INPUT_EVENTS) window.addEventListener(ev, fn, { passive: true });
  return () => { for (const ev of INPUT_EVENTS) window.removeEventListener(ev, fn); };
};

export function getHistoryKey(locationKey: string): string {
  if (isValidKey(locationKey)) return locationKey;
  const k = typeof window !== "undefined" ? (window.history.state as { key?: unknown } | null)?.key : "";
  return isValidKey(k) ? k : "";
}

export function ensureHistoryKey() {
  if (typeof window === "undefined") return { key: "", isFresh: true };
  const st = (window.history.state ?? {}) as Record<string, unknown>;
  const fresh = !isValidKey(st.key);
  const key = fresh ? `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}` : (st.key as string);
  if (fresh) {
    createdKey = key;
    window.history.replaceState({ ...st, key }, "");
  }
  return { key, isFresh: fresh || key === createdKey };
}

export function readHistoryScroll(historyKey: string): number | null {
  if (!isValidKey(historyKey)) return null;
  loadStore();
  const v = memoryScroll.get(historyKey);
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
}

export function writeHistoryScroll(historyKey: string, scrollY: number): void {
  if (!isValidKey(historyKey) || !Number.isFinite(scrollY)) return;
  loadStore();
  memoryScroll.delete(historyKey);
  memoryScroll.set(historyKey, Math.max(0, Math.round(scrollY)));
  while (memoryScroll.size > 120) memoryScroll.delete(memoryScroll.keys().next().value!);
  dirty = true;
  if (!flushTimer && store()) {
    flushTimer = window.setTimeout(flushHistoryScroll, 250);
  }
}

export function resetHistoryScrollForTests(): void {
  clearTimeout(flushTimer);
  flushTimer = 0;
  dirty = loaded = false;
  createdKey = "";
  memoryScroll.clear();
  try { store()?.removeItem(WINDOW_SCROLL_KEY); } catch { /* ignore */ }
}

let releaseAnchorHold: (() => void) | null = null;

function holdOverflowAnchorNone(): void {
  const style = document.documentElement?.style;
  if (!style || releaseAnchorHold) return;
  const prev = style.overflowAnchor;
  style.overflowAnchor = "none";
  const release = () => {
    clearTimeout(timer);
    style.overflowAnchor = prev;
    unbind();
    releaseAnchorHold = null;
  };
  const unbind = bindCancel(release);
  const timer = window.setTimeout(release, 2500);
  releaseAnchorHold = release;
}

function watchDom(
  tick: (stop: () => void) => void,
  onDone?: () => void,
  onScroll?: (stop: () => void) => void,
  maxMs = 6000,
): () => void {
  let done = false;
  let rafId = 0;
  let ro: ResizeObserver | null = null;
  let mo: MutationObserver | null = null;
  const scrollCb = onScroll ? () => onScroll(stop) : null;
  const stop = () => {
    if (done) return;
    done = true;
    clearTimeout(hardTimer);
    cancelAnimationFrame(rafId);
    ro?.disconnect();
    mo?.disconnect();
    if (scrollCb) window.removeEventListener("scroll", scrollCb);
    unbind();
    onDone?.();
  };
  const schedule = () => {
    if (!done && !rafId) rafId = requestAnimationFrame(() => { rafId = 0; if (!done) tick(stop); });
  };
  const unbind = bindCancel(stop);
  const hardTimer = window.setTimeout(stop, maxMs);
  if (scrollCb) window.addEventListener("scroll", scrollCb, { passive: true });
  tick(stop);
  if (!done) {
    if (onScroll && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(schedule);
      ro.observe(document.documentElement);
      ro.observe(document.body);
    }
    mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true });
    if (onScroll) schedule();
  }
  return stop;
}

export function restoreScroll(target: number | string, onDone?: () => void): () => void {
  if (typeof target === "string") {
    if (!target || target === "#") { onDone?.(); return () => {}; }
    let id = target.slice(1);
    try { id = decodeURIComponent(id); } catch { /* keep raw */ }
    return watchDom((stop) => {
      const el = document.getElementById(id);
      if (el) { el.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "start" }); stop(); }
    }, onDone, undefined, 3000);
  }
  const yTarget = Math.max(0, target);
  if (yTarget > 0) holdOverflowAnchorNone();
  else releaseAnchorHold?.();

  let lastH = 0, idleTimer = 0, lastY = window.scrollY, writing = false;
  const setY = (y: number) => {
    writing = true;
    window.scrollTo({ top: y, left: 0, behavior: "instant" as ScrollBehavior });
    lastY = window.scrollY;
    writing = false;
  };
  if (!yTarget) {
    setY(0);
    const raf = requestAnimationFrame(() => { setY(0); onDone?.(); });
    return () => cancelAnimationFrame(raf);
  }
  return watchDom(
    (stop) => {
      setY(yTarget);
      if (Math.abs(window.scrollY - yTarget) <= 1.5) return stop();
      const h = document.documentElement.scrollHeight;
      if (h > lastH || !idleTimer) {
        lastH = h;
        clearTimeout(idleTimer);
        idleTimer = window.setTimeout(stop, 1500);
      }
    },
    () => { clearTimeout(idleTimer); onDone?.(); },
    (stop) => { if (!writing && Math.abs(window.scrollY - lastY) > 2) stop(); },
  );
}
