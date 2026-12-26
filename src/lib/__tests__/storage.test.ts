import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  MAX_RECENT_ENTRIES,
  MAX_WINDOWS,
  STORAGE_KEY,
  STORAGE_VERSION,
  emptyStoredData,
  getOrCreateWindowId,
  getStorageWarning,
  readStoredData,
  readWindowTabs,
  resetStorageForTests,
  validateStoredData,
  writeStoredData,
  writeWindowTabs,
} from "../storage";
import { readRecentEntries, recordRecentEntry } from "../recentEntries";

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe("storage", () => {
  let local: Storage;
  let session: Storage;

  beforeEach(() => {
    resetStorageForTests();
    local = createMemoryStorage();
    session = createMemoryStorage();
    vi.stubGlobal("window", {
      localStorage: local,
      sessionStorage: session,
    });
  });

  it("rejects wrong version or malformed payloads safely", () => {
    expect(validateStoredData(null)).toBeNull();
    expect(validateStoredData({ version: 999 })).toBeNull();
    expect(validateStoredData("broken")).toBeNull();

    local.setItem(STORAGE_KEY, "{not-json");
    expect(readStoredData()).toEqual(emptyStoredData());
  });

  it("filters corrupt entries while preserving valid data", () => {
    const validated = validateStoredData({
      version: STORAGE_VERSION,
      windows: {
        w1: {
          tabs: [
            { id: "t1", path: "/entry/gem-pro%2Fdagaz-1", title: "dagaz" },
          ],
          activeTabId: "missing",
          updatedAt: 10,
        },
        bad: { tabs: [], activeTabId: "x", updatedAt: 1 },
      },
      lastActiveWindowId: "w1",
      savedWords: [
        { entryId: "gem-pro/dagaz-1", savedAt: "2026-12-22T00:00:00Z" },
        { entryId: "gem-pro/dagaz-1", savedAt: "duplicate" },
        { entryId: "", savedAt: "bad" },
      ],
      drafts: [
        {
          id: "d1",
          name: "Test",
          separator: "single-dot",
          items: [
            {
              id: "i1",
              kind: "entry",
              entryId: "gem-pro/ek-1",
              form: "ek",
              slot: null,
              lineBreakAfter: false,
            },
            {
              id: "i2",
              kind: "free",
              text: "hlewagastiz",
              lineBreakAfter: true,
            },
          ],
          createdAt: "2026-12-22T00:00:00Z",
          updatedAt: "2026-12-22T00:00:00Z",
        },
        { id: "bad", separator: "unknown", items: [] },
      ],
      activeDraftId: "d1",
    });

    expect(validated).not.toBeNull();
    expect(Object.keys(validated!.windows)).toEqual(["w1"]);
    expect(validated!.windows.w1.activeTabId).toBe("t1");
    expect(validated!.savedWords).toHaveLength(1);
    expect(validated!.drafts).toHaveLength(1);
    expect(validated!.activeDraftId).toBe("d1");
  });

  it("isolates per-window tabs and clones last active window on new window", () => {
    const w1 = getOrCreateWindowId();
    expect(w1.isNewWindow).toBe(true);
    writeWindowTabs(w1.windowId, {
      tabs: [{ id: "t1", path: "/entry/gem-pro%2Fharjaz-1", title: "harjaz" }],
      activeTabId: "t1",
      updatedAt: 100,
    });

    // Simulate second window opening (empty sessionStorage, shared localStorage).
    session.clear();
    const w2 = getOrCreateWindowId();
    expect(w2.windowId).not.toBe(w1.windowId);
    const seeded = readWindowTabs(w2.windowId, w2.isNewWindow);
    expect(seeded?.tabs).toEqual([{ id: "t1", path: "/entry/gem-pro%2Fharjaz-1", title: "harjaz" }]);

    writeWindowTabs(w2.windowId, {
      tabs: [{ id: "t2", path: "/about", title: "About" }],
      activeTabId: "t2",
      updatedAt: 200,
    });

    // Window 1's tabs are untouched.
    expect(readWindowTabs(w1.windowId, false)?.tabs).toEqual([
      { id: "t1", path: "/entry/gem-pro%2Fharjaz-1", title: "harjaz" },
    ]);
  });

  it("prunes stale windows beyond MAX_WINDOWS while keeping the current window", () => {
    for (let i = 0; i < MAX_WINDOWS + 5; i += 1) {
      writeWindowTabs(`win-${i}`, {
        tabs: [{ id: `t-${i}`, path: "/", title: "Search" }],
        activeTabId: `t-${i}`,
        updatedAt: i,
      });
    }
    const stored = readStoredData();
    expect(Object.keys(stored.windows).length).toBe(MAX_WINDOWS);
    expect(stored.windows[`win-${MAX_WINDOWS + 4}`]).toBeDefined();
  });

  it("degrades gracefully when localStorage throws", () => {
    const throwing: Storage = {
      ...createMemoryStorage(),
      setItem() {
        throw new Error("QuotaExceededError");
      },
    };
    vi.stubGlobal("window", {
      localStorage: throwing,
      sessionStorage: session,
    });
    const ok = writeStoredData(emptyStoredData());
    expect(ok).toBe(false);
    expect(getStorageWarning()).toContain("not be kept");
  });

  it("validates, defaults, and round-trips recentEntries in unified storage", () => {
    const legacy = validateStoredData({
      version: STORAGE_VERSION,
      windows: {},
      lastActiveWindowId: null,
      savedWords: [],
      drafts: [],
      activeDraftId: null,
    });
    expect(legacy?.recentEntries).toEqual([]);

    const filtered = validateStoredData({
      version: STORAGE_VERSION,
      windows: {},
      lastActiveWindowId: null,
      savedWords: [],
      drafts: [],
      activeDraftId: null,
      recentEntries: [
        { id: "gem-pro/ek-1", lemma: "ek", gloss: "I", attested: true },
        { id: "gem-pro/ek-1", lemma: "dup", gloss: "dup", attested: false },
        { id: "", lemma: "bad", gloss: "", attested: false },
      ],
    });
    expect(filtered?.recentEntries).toEqual([
      { id: "gem-pro/ek-1", lemma: "ek", gloss: "I", attested: true },
    ]);

    for (let i = 0; i < MAX_RECENT_ENTRIES + 3; i += 1) {
      recordRecentEntry({
        id: `gem-pro/w-${i}`,
        lemma: `w${i}`,
        gloss: `g${i}`,
        attested: i % 2 === 0,
      });
    }
    const recent = readRecentEntries();
    expect(recent).toHaveLength(MAX_RECENT_ENTRIES);
    expect(recent[0].id).toBe(`gem-pro/w-${MAX_RECENT_ENTRIES + 2}`);
    expect(readStoredData().recentEntries).toEqual(recent);
  });

  it("loads legacy v1 payloads unchanged and preserves optional language/pairing fields", () => {
    const legacy = validateStoredData({
      version: STORAGE_VERSION,
      windows: {},
      lastActiveWindowId: null,
      savedWords: [{ entryId: "gem-pro/wulfaz-1", savedAt: "2026-10-01T00:00:00Z" }],
      drafts: [
        {
          id: "d-legacy",
          name: "Old draft",
          separator: "space",
          items: [
            {
              id: "i1",
              kind: "entry",
              entryId: "gem-pro/ek-1",
              form: "ek",
              slot: null,
              lineBreakAfter: false,
            },
          ],
          createdAt: "2026-10-01T00:00:00Z",
          updatedAt: "2026-10-01T00:00:00Z",
        },
      ],
      activeDraftId: "d-legacy",
    });
    expect(legacy).not.toBeNull();
    expect(legacy!.savedWords).toHaveLength(1);
    expect(legacy!.drafts[0].pairing).toBeUndefined();
    expect(legacy!.languageChoice).toBeUndefined();
    expect(legacy!.youngerFutharkVariant).toBeUndefined();

    const withLang = validateStoredData({
      version: STORAGE_VERSION,
      windows: {},
      lastActiveWindowId: null,
      savedWords: [],
      drafts: [
        {
          id: "d-non",
          name: "ON draft",
          separator: "double-dot",
          pairing: "non.younger-futhark.short-twig",
          items: [],
          createdAt: "2026-12-24T00:00:00Z",
          updatedAt: "2026-12-24T00:00:00Z",
        },
      ],
      activeDraftId: "d-non",
      languageChoice: "both",
      youngerFutharkVariant: "short-twig",
    });
    expect(withLang?.languageChoice).toBe("gem-pro");
    expect(withLang?.youngerFutharkVariant).toBe("short-twig");
    expect(withLang?.drafts[0].pairing).toBe("non.younger-futhark.short-twig");

    const withNon = validateStoredData({
      version: STORAGE_VERSION,
      windows: {},
      lastActiveWindowId: null,
      savedWords: [],
      drafts: [],
      activeDraftId: null,
      languageChoice: "non",
    });
    expect(withNon?.languageChoice).toBe("non");
  });
});
