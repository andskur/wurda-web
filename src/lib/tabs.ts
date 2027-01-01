// Pure helpers for browser-style word tabs inside Wurda.

import { generateId, type StoredTab } from "./storage";

export interface TabsState {
  tabs: StoredTab[];
  activeTabId: string;
}

export function createTab(path: string, title?: string): StoredTab {
  const normalizedPath = normalizeTabPath(path);
  return {
    id: generateId("tab"),
    path: normalizedPath,
    title: title ?? titleFromPath(normalizedPath),
  };
}

export function normalizeTabPath(path: string): string {
  if (!path || !path.startsWith("/")) return "/";
  return path;
}

function stripTrailingSlash(pathname: string): string {
  const clean = pathname.replace(/\/+$/, "");
  return clean || "/";
}

export function canonicalTabPath(path: string): string {
  const normalized = normalizeTabPath(path);
  const qIndex = normalized.indexOf("?");
  const rawPathname = qIndex === -1 ? normalized : normalized.slice(0, qIndex);
  const rawSearch = qIndex === -1 ? "" : normalized.slice(qIndex);
  const pathname = stripTrailingSlash(rawPathname);
  const canonicalPathname = pathname.startsWith("/entry/")
    ? pathname.replace(/%2[fF]/g, "/")
    : pathname;
  return `${canonicalPathname}${rawSearch}`;
}

export function titleFromPath(path: string): string {
  const [rawPathname, rawSearch = ""] = path.split("?");
  const pathname = stripTrailingSlash(rawPathname);
  if (pathname === "/") {
    const params = new URLSearchParams(rawSearch);
    const q = params.get("q")?.trim();
    if (q) return `Search: ${q}`;
    if (params.get("attested") === "1") return "Attested";
    return "Search";
  }
  if (pathname === "/entry") return "All words";
  if (pathname.startsWith("/entry/")) {
    const raw = pathname.slice("/entry/".length);
    try {
      const decoded = decodeURIComponent(raw);
      const slug = decoded.includes("/") ? decoded.split("/").pop() ?? decoded : decoded;
      return slug.replace(/-\d+$/, "") || decoded;
    } catch {
      return raw;
    }
  }
  if (pathname === "/inscriptions") return "Inscriptions";
  if (pathname.startsWith("/inscription/")) {
    const raw = pathname.slice("/inscription/".length);
    try {
      return decodeURIComponent(raw).toUpperCase();
    } catch {
      return raw;
    }
  }
  if (pathname === "/saved") return "Saved";
  if (pathname === "/compare") return "Compare";
  if (pathname === "/draft") return "Drafts";
  if (pathname === "/name") return "Names";
  if (pathname === "/runes") return "Write";
  if (pathname === "/runes/read") return "Read";
  if (pathname === "/runes/alphabets") return "Alphabets";
  if (pathname === "/verse") return "Verse";
  if (pathname === "/metre") return "Metre";
  if (pathname === "/about") return "About";
  if (pathname === "/licences") return "Licences";
  return "Not found";
}

export function createInitialTabsState(initialPath: string): TabsState {
  const tab = createTab(initialPath);
  return { tabs: [tab], activeTabId: tab.id };
}

export function addTab(
  state: TabsState,
  path: string,
  options: { activate?: boolean; title?: string } = {},
): { state: TabsState; tab: StoredTab } {
  const tab = createTab(path, options.title);
  const activate = options.activate ?? true;
  return {
    tab,
    state: {
      tabs: [...state.tabs, tab],
      activeTabId: activate ? tab.id : state.activeTabId,
    },
  };
}

export function addOrReuseTab(
  state: TabsState,
  path: string,
  options: { activate?: boolean; title?: string } = {},
): { state: TabsState; tab: StoredTab; reused: boolean } {
  const targetKey = canonicalTabPath(path);
  const existing = state.tabs.find((t) => canonicalTabPath(t.path) === targetKey);
  if (existing) {
    const activate = options.activate ?? true;
    return {
      tab: existing,
      reused: true,
      state: activate && state.activeTabId !== existing.id
        ? { ...state, activeTabId: existing.id }
        : state,
    };
  }
  const { state: next, tab } = addTab(state, path, options);
  return { state: next, tab, reused: false };
}

export function openOrFocusRouteTab(
  state: TabsState,
  pathname: string,
  defaultPath = pathname,
): { state: TabsState; tab: StoredTab } {
  const normalizedTarget = canonicalTabPath(pathname);
  const existing = state.tabs.find((t) => canonicalTabPath(t.path.split("?")[0]) === normalizedTarget);
  if (existing) {
    return {
      tab: existing,
      state: { ...state, activeTabId: existing.id },
    };
  }
  return addTab(state, defaultPath, { activate: true });
}

export function activateTab(state: TabsState, tabId: string): TabsState {
  if (!state.tabs.some((t) => t.id === tabId)) return state;
  if (state.activeTabId === tabId) return state;
  return { ...state, activeTabId: tabId };
}

export function closeTab(state: TabsState, tabId: string): TabsState {
  const index = state.tabs.findIndex((t) => t.id === tabId);
  if (index === -1) return state;

  if (state.tabs.length === 1) {
    return createInitialTabsState("/");
  }

  const remaining = state.tabs.filter((t) => t.id !== tabId);
  if (state.activeTabId !== tabId) {
    return { tabs: remaining, activeTabId: state.activeTabId };
  }

  const nextIndex = index < remaining.length ? index : remaining.length - 1;
  return {
    tabs: remaining,
    activeTabId: remaining[nextIndex].id,
  };
}

export function updateTabPath(state: TabsState, tabId: string, path: string): TabsState {
  const normalized = normalizeTabPath(path);
  let changed = false;
  const tabs = state.tabs.map((tab) => {
    if (tab.id !== tabId) return tab;
    const nextTitle = titleFromPath(normalized);
    if (tab.path === normalized && tab.title === nextTitle) return tab;
    changed = true;
    return { ...tab, path: normalized, title: nextTitle };
  });
  return changed ? { ...state, tabs } : state;
}

export function updateTabTitle(state: TabsState, tabId: string, title: string): TabsState {
  let changed = false;
  const tabs = state.tabs.map((tab) => {
    if (tab.id !== tabId || tab.title === title) return tab;
    changed = true;
    return { ...tab, title };
  });
  return changed ? { ...state, tabs } : state;
}

export function getActiveTab(state: TabsState): StoredTab {
  return state.tabs.find((t) => t.id === state.activeTabId) ?? state.tabs[0];
}
