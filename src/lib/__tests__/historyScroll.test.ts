import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  readHistoryMapState,
  resetHistoryMapStateForTests,
  writeHistoryMapState,
} from "../historyMapState";
import {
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
    const sessionStorage = createMemoryStorage();
    vi.stubGlobal("window", { sessionStorage, history: { scrollRestoration: "auto" } });
    resetHistoryScrollForTests();
    resetHistoryMapStateForTests();
  });

  afterEach(() => {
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
});
