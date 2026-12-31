import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  flushHistoryMapState,
  readHistoryMapState,
  resetHistoryMapStateForTests,
  writeHistoryMapState,
} from "../historyMapState";
import {
  ensureHistoryKey,
  flushHistoryScroll,
  getHistoryKey,
  readHistoryScroll,
  resetHistoryScrollForTests,
  writeHistoryScroll,
} from "../historyScroll";

function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      return data.has(key) ? (data.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(data.keys())[index] ?? null;
    },
    removeItem(key: string) {
      data.delete(key);
    },
    setItem(key: string, value: string) {
      data.set(key, String(value));
    },
  };
}

describe("historyScroll storage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    const sessionStorage = createMemoryStorage();
    const historyState: { state: Record<string, unknown> | null; scrollRestoration: string } = {
      state: null,
      scrollRestoration: "auto",
    };
    const mockWindow = {
      sessionStorage,
      history: {
        get state() {
          return historyState.state;
        },
        get scrollRestoration() {
          return historyState.scrollRestoration;
        },
        set scrollRestoration(value: string) {
          historyState.scrollRestoration = value;
        },
        replaceState(data: Record<string, unknown>) {
          historyState.state = data;
        },
      },
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      addEventListener: vi.fn(),
    };
    vi.stubGlobal("window", mockWindow);
    resetHistoryScrollForTests();
    resetHistoryMapStateForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("stores and reads window scroll positions per history key", () => {
    writeHistoryScroll("key-a", 1619);
    writeHistoryScroll("key-b", 400);
    expect(readHistoryScroll("key-a")).toBe(1619);
    expect(readHistoryScroll("key-b")).toBe(400);
    expect(readHistoryScroll("key-missing")).toBeNull();
  });

  it("clamps negative values and rounds scroll positions", () => {
    writeHistoryScroll("key-neg", -25);
    writeHistoryScroll("key-frac", 312.7);
    expect(readHistoryScroll("key-neg")).toBe(0);
    expect(readHistoryScroll("key-frac")).toBe(313);
  });

  it("evicts oldest entries beyond the bounded LRU limit", () => {
    for (let i = 0; i < 130; i += 1) {
      writeHistoryScroll(`k-${i}`, i * 10);
    }
    expect(readHistoryScroll("k-0")).toBeNull();
    expect(readHistoryScroll("k-9")).toBeNull();
    expect(readHistoryScroll("k-10")).toBe(100);
    expect(readHistoryScroll("k-129")).toBe(1290);
  });

  it("stores and validates map pane state per history key", () => {
    writeHistoryMapState("map-1", {
      cameraScopeKey: "all|all||",
      camera: { cx: 120, cy: -45, zoom: 3.5 },
      selectedSpotKey: "spot:55.7,12.5",
      showMissing: false,
      sheetOpen: true,
      listScrollTop: 280,
    });

    expect(readHistoryMapState("map-1")).toEqual({
      cameraScopeKey: "all|all||",
      camera: { cx: 120, cy: -45, zoom: 3.5 },
      selectedSpotKey: "spot:55.7,12.5",
      showMissing: false,
      sheetOpen: true,
      listScrollTop: 280,
    });

    writeHistoryMapState("map-bad", {
      cameraScopeKey: "all|all||",
      camera: { cx: 0, cy: 0, zoom: 0 },
      selectedSpotKey: null,
      showMissing: true,
      sheetOpen: false,
      listScrollTop: -10,
    });
    expect(readHistoryMapState("map-bad")).toEqual({
      cameraScopeKey: "all|all||",
      camera: null,
      selectedSpotKey: null,
      showMissing: true,
      sheetOpen: false,
      listScrollTop: 0,
    });
  });

  it("ignores the shared React Router default key", () => {
    writeHistoryScroll("default", 999);
    expect(readHistoryScroll("default")).toBeNull();
    writeHistoryMapState("default", {
      cameraScopeKey: "all|all||",
      camera: { cx: 10, cy: 20, zoom: 2 },
      selectedSpotKey: null,
      showMissing: false,
      sheetOpen: false,
      listScrollTop: 120,
    });
    expect(readHistoryMapState("default")).toBeNull();
  });

  it("assigns a unique history key on fresh load and keeps it on reload", () => {
    const first = ensureHistoryKey();
    expect(first.isFresh).toBe(true);
    expect(first.key).not.toBe("");
    expect(first.key).not.toBe("default");
    expect(getHistoryKey("default")).toBe(first.key);

    // Same module lifetime (React StrictMode double-invoke) stays fresh.
    const strict = ensureHistoryKey();
    expect(strict.isFresh).toBe(true);
    expect(strict.key).toBe(first.key);

    // Simulate reload: history.state keeps the key across a fresh module load.
    resetHistoryScrollForTests();
    window.history.replaceState({ key: "reloaded-key-1" }, "");
    const reload = ensureHistoryKey();
    expect(reload.isFresh).toBe(false);
    expect(reload.key).toBe("reloaded-key-1");
  });

  it("debounces sessionStorage writes and supports immediate flush", () => {
    const setItem = vi.spyOn(window.sessionStorage, "setItem");
    writeHistoryScroll("k-1", 100);
    writeHistoryScroll("k-1", 200);
    writeHistoryScroll("k-2", 300);
    expect(setItem).toHaveBeenCalledTimes(0);

    vi.advanceTimersByTime(250);
    expect(setItem).toHaveBeenCalledTimes(1);

    writeHistoryScroll("k-3", 400);
    expect(setItem).toHaveBeenCalledTimes(1);
    flushHistoryScroll();
    expect(setItem).toHaveBeenCalledTimes(2);

    writeHistoryMapState("m-1", {
      cameraScopeKey: "all|all||",
      camera: { cx: 1, cy: 2, zoom: 3 },
      selectedSpotKey: null,
      showMissing: false,
      sheetOpen: false,
      listScrollTop: 0,
    });
    expect(setItem).toHaveBeenCalledTimes(2);
    flushHistoryMapState();
    expect(setItem).toHaveBeenCalledTimes(3);
  });
});
