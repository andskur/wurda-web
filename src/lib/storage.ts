// Unified versioned browser storage for tabs, saved words, and drafts.
//
// Multi-window rule: each browser tab/window gets its own `windowId` stored in
// `sessionStorage` (`wurda.windowId`). On every write, this module reads the
// latest `localStorage` snapshot and updates only `windows[windowId]` plus
// `lastActiveWindowId`, pruning stale window records beyond MAX_WINDOWS. A new
// window (no `sessionStorage` id yet) seeds its tabs by cloning the last active
// window so tabs survive closing and reopening the browser without overwriting
// another open window's tabs.

import type { DraftRecord } from "./draft";

export const STORAGE_KEY = "wurda.web.v1";
export const STORAGE_VERSION = 1;
export const WINDOW_ID_KEY = "wurda.windowId";
export const MAX_WINDOWS = 20;
export const MAX_RECENT_ENTRIES = 8;

export interface RecentEntryRecord {
  id: string;
  lemma: string;
  gloss: string;
  attested: boolean;
}

export interface StoredTab {
  id: string;
  path: string;
  title: string;
}

export interface StoredWindowState {
  tabs: StoredTab[];
  activeTabId: string;
  updatedAt: number;
}

export interface SavedWordRecord {
  entryId: string;
  savedAt: string;
}

export type StoredLanguageChoice = "gem-pro" | "non" | "got" | "ang" | "ofs";
export type StoredYoungerFutharkVariant =
  | "long-branch"
  | "short-twig"
  | "staveless"
  | "medieval";

export interface StoredData {
  version: typeof STORAGE_VERSION;
  windows: Record<string, StoredWindowState>;
  lastActiveWindowId: string | null;
  savedWords: SavedWordRecord[];
  drafts: DraftRecord[];
  activeDraftId: string | null;
  recentEntries: RecentEntryRecord[];
  languageChoice?: StoredLanguageChoice;
  youngerFutharkVariant?: StoredYoungerFutharkVariant;
}

export type StorageWarningListener = (warning: string | null) => void;
export type StoredDataListener = (data: StoredData) => void;

const listeners = new Set<StorageWarningListener>();
const dataListeners = new Set<StoredDataListener>();
let currentWarning: string | null = null;
let memoryFallback: StoredData | null = null;

function setWarning(message: string | null): void {
  if (currentWarning === message) return;
  currentWarning = message;
  for (const listener of listeners) {
    listener(currentWarning);
  }
}

export function getStorageWarning(): string | null {
  return currentWarning;
}

export function subscribeStorageWarning(listener: StorageWarningListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function subscribeStoredData(listener: StoredDataListener): () => void {
  dataListeners.add(listener);
  return () => {
    dataListeners.delete(listener);
  };
}

function notifyDataListeners(data: StoredData): void {
  for (const listener of dataListeners) {
    listener(data);
  }
}

export function emptyStoredData(): StoredData {
  return {
    version: STORAGE_VERSION,
    windows: {},
    lastActiveWindowId: null,
    savedWords: [],
    drafts: [],
    activeDraftId: null,
    recentEntries: [],
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStoredTab(value: unknown): value is StoredTab {
  return (
    isObject(value) &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.path === "string" &&
    value.path.startsWith("/") &&
    typeof value.title === "string"
  );
}

function isStoredWindowState(value: unknown): value is StoredWindowState {
  if (!isObject(value)) return false;
  if (!Array.isArray(value.tabs) || value.tabs.length === 0) return false;
  if (!value.tabs.every(isStoredTab)) return false;
  if (typeof value.activeTabId !== "string") return false;
  if (typeof value.updatedAt !== "number" || !Number.isFinite(value.updatedAt)) return false;
  return true;
}

function isSavedWordRecord(value: unknown): value is SavedWordRecord {
  return (
    isObject(value) &&
    typeof value.entryId === "string" &&
    value.entryId.length > 0 &&
    typeof value.savedAt === "string"
  );
}

function isRecentEntryRecord(value: unknown): value is RecentEntryRecord {
  return (
    isObject(value) &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.lemma === "string" &&
    typeof value.gloss === "string" &&
    typeof value.attested === "boolean"
  );
}

export function isDraftItemValid(value: unknown): boolean {
  if (!isObject(value)) return false;
  if (typeof value.id !== "string" || value.id.length === 0) return false;
  if (typeof value.lineBreakAfter !== "boolean") return false;
  if (value.kind === "entry") {
    return (
      typeof value.entryId === "string" &&
      value.entryId.length > 0 &&
      typeof value.form === "string" &&
      value.form.length > 0 &&
      (value.slot === null || typeof value.slot === "string")
    );
  }
  if (value.kind === "free") {
    return typeof value.text === "string" && value.text.length > 0;
  }
  return false;
}

const VALID_SEPARATORS = new Set(["none", "space", "single-dot", "double-dot", "cross"]);

const VALID_LANGUAGE_CHOICES = new Set<StoredLanguageChoice>(["gem-pro", "non", "got", "ang", "ofs"]);
const VALID_YF_VARIANTS = new Set<StoredYoungerFutharkVariant>([
  "long-branch",
  "short-twig",
  "staveless",
  "medieval",
]);

export function isDraftRecordValid(value: unknown): value is DraftRecord {
  return (
    isObject(value) &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.name === "string" &&
    typeof value.separator === "string" &&
    VALID_SEPARATORS.has(value.separator) &&
    (value.pairing === undefined || typeof value.pairing === "string") &&
    Array.isArray(value.items) &&
    value.items.every(isDraftItemValid) &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
}

export function validateStoredData(raw: unknown): StoredData | null {
  if (!isObject(raw)) return null;
  if (raw.version !== STORAGE_VERSION) return null;

  const windows: Record<string, StoredWindowState> = {};
  if (isObject(raw.windows)) {
    for (const [winId, winState] of Object.entries(raw.windows)) {
      if (winId && isStoredWindowState(winState)) {
        const hasActive = winState.tabs.some((t) => t.id === winState.activeTabId);
        windows[winId] = {
          tabs: winState.tabs.map((t) => ({ id: t.id, path: t.path, title: t.title })),
          activeTabId: hasActive ? winState.activeTabId : winState.tabs[0].id,
          updatedAt: winState.updatedAt,
        };
      }
    }
  }

  const lastActiveWindowId =
    typeof raw.lastActiveWindowId === "string" && raw.lastActiveWindowId in windows
      ? raw.lastActiveWindowId
      : null;

  const savedWords: SavedWordRecord[] = [];
  if (Array.isArray(raw.savedWords)) {
    const seen = new Set<string>();
    for (const item of raw.savedWords) {
      if (isSavedWordRecord(item) && !seen.has(item.entryId)) {
        seen.add(item.entryId);
        savedWords.push({ entryId: item.entryId, savedAt: item.savedAt });
      }
    }
  }

  const drafts: DraftRecord[] = [];
  if (Array.isArray(raw.drafts)) {
    const seen = new Set<string>();
    for (const item of raw.drafts) {
      if (isDraftRecordValid(item) && !seen.has(item.id)) {
        seen.add(item.id);
        drafts.push(item);
      }
    }
  }

  const activeDraftId =
    typeof raw.activeDraftId === "string" && drafts.some((d) => d.id === raw.activeDraftId)
      ? raw.activeDraftId
      : null;

  const recentEntries: RecentEntryRecord[] = [];
  if (Array.isArray(raw.recentEntries)) {
    const seen = new Set<string>();
    for (const item of raw.recentEntries) {
      if (isRecentEntryRecord(item) && !seen.has(item.id)) {
        seen.add(item.id);
        recentEntries.push({
          id: item.id,
          lemma: item.lemma,
          gloss: item.gloss,
          attested: item.attested,
        });
        if (recentEntries.length >= MAX_RECENT_ENTRIES) break;
      }
    }
  }

  const languageChoice: StoredLanguageChoice | undefined =
    raw.languageChoice === "both"
      ? "gem-pro"
      : typeof raw.languageChoice === "string" &&
          VALID_LANGUAGE_CHOICES.has(raw.languageChoice as StoredLanguageChoice)
        ? (raw.languageChoice as StoredLanguageChoice)
        : undefined;

  const youngerFutharkVariant =
    typeof raw.youngerFutharkVariant === "string" &&
    VALID_YF_VARIANTS.has(raw.youngerFutharkVariant as StoredYoungerFutharkVariant)
      ? (raw.youngerFutharkVariant as StoredYoungerFutharkVariant)
      : undefined;

  const out: StoredData = {
    version: STORAGE_VERSION,
    windows,
    lastActiveWindowId,
    savedWords,
    drafts,
    activeDraftId,
    recentEntries,
  };
  if (languageChoice !== undefined) out.languageChoice = languageChoice;
  if (youngerFutharkVariant !== undefined) out.youngerFutharkVariant = youngerFutharkVariant;
  return out;
}

function getLocalStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function getSessionStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function generateId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function readStoredData(): StoredData {
  const storage = getLocalStorage();
  if (!storage) {
    setWarning("Browser storage is unavailable. Changes will not be kept after you close this page.");
    return memoryFallback ?? emptyStoredData();
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw === null) {
      return memoryFallback ?? emptyStoredData();
    }
    const parsed: unknown = JSON.parse(raw);
    const validated = validateStoredData(parsed);
    if (!validated) {
      return emptyStoredData();
    }
    memoryFallback = validated;
    return validated;
  } catch {
    return memoryFallback ?? emptyStoredData();
  }
}

function pruneWindows(
  windows: Record<string, StoredWindowState>,
  keepId: string,
): Record<string, StoredWindowState> {
  const entries = Object.entries(windows);
  if (entries.length <= MAX_WINDOWS) return windows;
  entries.sort((a, b) => {
    if (a[0] === keepId) return -1;
    if (b[0] === keepId) return 1;
    return b[1].updatedAt - a[1].updatedAt;
  });
  const kept: Record<string, StoredWindowState> = {};
  for (const [id, state] of entries.slice(0, MAX_WINDOWS)) {
    kept[id] = state;
  }
  return kept;
}

export function writeStoredData(next: StoredData): boolean {
  memoryFallback = next;
  notifyDataListeners(next);
  const storage = getLocalStorage();
  if (!storage) {
    setWarning("Browser storage is unavailable. Changes will not be kept after you close this page.");
    return false;
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(next));
    setWarning(null);
    return true;
  } catch {
    setWarning("Browser storage is full or blocked. Changes will not be kept after you close this page.");
    return false;
  }
}

export function getOrCreateWindowId(): { windowId: string; isNewWindow: boolean } {
  const session = getSessionStorage();
  if (!session) {
    return { windowId: generateId("win"), isNewWindow: true };
  }
  try {
    const existing = session.getItem(WINDOW_ID_KEY);
    if (existing && existing.length > 0) {
      return { windowId: existing, isNewWindow: false };
    }
    const created = generateId("win");
    session.setItem(WINDOW_ID_KEY, created);
    return { windowId: created, isNewWindow: true };
  } catch {
    return { windowId: generateId("win"), isNewWindow: true };
  }
}

export function readWindowTabs(windowId: string, isNewWindow: boolean): StoredWindowState | null {
  const data = readStoredData();
  const own = data.windows[windowId];
  if (own) return own;
  if (isNewWindow && data.lastActiveWindowId && data.windows[data.lastActiveWindowId]) {
    const source = data.windows[data.lastActiveWindowId];
    return {
      tabs: source.tabs.map((t) => ({ id: t.id, path: t.path, title: t.title })),
      activeTabId: source.activeTabId,
      updatedAt: Date.now(),
    };
  }
  return null;
}

export function writeWindowTabs(windowId: string, state: StoredWindowState): boolean {
  const latest = readStoredData();
  const merged = pruneWindows(
    {
      ...latest.windows,
      [windowId]: state,
    },
    windowId,
  );
  return writeStoredData({
    ...latest,
    windows: merged,
    lastActiveWindowId: windowId,
  });
}

export function resetStorageForTests(): void {
  memoryFallback = null;
  currentWarning = null;
  listeners.clear();
  dataListeners.clear();
}
