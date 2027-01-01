import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";

import {
  ensureHistoryKey,
  flushHistoryScroll,
  getHistoryKey,
  readHistoryScroll,
  restoreScroll,
  writeHistoryScroll,
} from "../lib/historyScroll";
import {
  getOrCreateWindowId,
  getStorageWarning,
  readWindowTabs,
  subscribeStorageWarning,
  writeWindowTabs,
  type StoredTab,
} from "../lib/storage";
import {
  activateTab as activateTabState,
  addOrReuseTab,
  addTab,
  canonicalTabPath,
  closeTab as closeTabState,
  createInitialTabsState,
  getActiveTab,
  openOrFocusRouteTab,
  updateTabPath,
  updateTabTitle,
  type TabsState,
} from "../lib/tabs";

interface HistoryTabState {
  wurdaTabId?: string;
}

interface TabsContextValue {
  tabs: StoredTab[];
  activeTabId: string;
  activeTab: StoredTab;
  storageWarning: string | null;
  announcement: string;
  newTab: () => void;
  openInNewTab: (path: string, title?: string) => void;
  openOrFocusTab: (pathname: string, defaultPath?: string) => void;
  selectTab: (tabId: string) => void;
  closeTab: (tabId: string) => StoredTab;
  setActiveTabTitle: (title: string) => void;
}

const TabsContext = createContext<TabsContextValue | null>(null);

function locationToPath(pathname: string, search: string): string {
  return `${pathname || "/"}${search || ""}`;
}

export function TabsProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const navType = useNavigationType();

  const currentPath = locationToPath(location.pathname, location.search);
  const [windowInfo] = useState<{ windowId: string; isNewWindow: boolean }>(() =>
    getOrCreateWindowId(),
  );
  const [initialKeyInfo] = useState(() => ensureHistoryKey());

  const [state, setState] = useState<TabsState>(() => {
    const { windowId, isNewWindow } = windowInfo;
    const restored = readWindowTabs(windowId, isNewWindow);
    if (restored) {
      // On reload or in-window navigation, the address bar is authoritative even at "/".
      // A direct non-root link in a new window also loads in the active tab, reusing an
      // existing tab for the same entry (whether encoded with %2F or plain /).
      if (!isNewWindow || currentPath !== "/") {
        const currentKey = canonicalTabPath(currentPath);
        const activeTab = restored.tabs.find((t) => t.id === restored.activeTabId);
        const matchingTab =
          activeTab && canonicalTabPath(activeTab.path) === currentKey
            ? activeTab
            : restored.tabs.find((t) => canonicalTabPath(t.path) === currentKey);
        const targetId = matchingTab ? matchingTab.id : restored.activeTabId;
        return updateTabPath(
          { tabs: restored.tabs, activeTabId: targetId },
          targetId,
          currentPath,
        );
      }
      return { tabs: restored.tabs, activeTabId: restored.activeTabId };
    }
    return createInitialTabsState(currentPath);
  });

  const [storageWarning, setStorageWarning] = useState<string | null>(() => getStorageWarning());
  const [announcement, setAnnouncement] = useState("");
  const scrollPositionsRef = useRef<Map<string, number>>(new Map());
  const restoreCancelRef = useRef<(() => void) | null>(null);
  const isRestoringScrollRef = useRef(false);
  const lastHistoryKeyRef = useRef<string>(initialKeyInfo.key || getHistoryKey(location.key));
  const lastPathnameRef = useRef<string>(location.pathname);
  const skipLocationSyncRef = useRef<string | null>(null);
  const initializedRef = useRef(false);
  const stateRef = useRef(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    return subscribeStorageWarning(setStorageWarning);
  }, []);

  // Persist only this window's slice into localStorage before paint.
  useLayoutEffect(() => {
    writeWindowTabs(windowInfo.windowId, { ...state, updatedAt: Date.now() });
  }, [state, windowInfo.windowId]);

  const startRestore = useCallback((target: number | string) => {
    restoreCancelRef.current?.();
    restoreCancelRef.current = null;
    isRestoringScrollRef.current = true;
    let finishedSync = false;
    let cancelFn: (() => void) | null = null;
    const cancel = restoreScroll(target, () => {
      finishedSync = true;
      isRestoringScrollRef.current = false;
      if (cancelFn && restoreCancelRef.current === cancelFn) restoreCancelRef.current = null;
    });
    cancelFn = cancel;
    if (!finishedSync) restoreCancelRef.current = cancel;
  }, []);

  const restoreScrollForTab = useCallback(
    (tabId: string, preferredY?: number | null) => {
      startRestore(preferredY ?? scrollPositionsRef.current.get(tabId) ?? 0);
    },
    [startRestore],
  );

  // Set manual scroll restoration and continuously persist window scroll per history step.
  useEffect(() => {
    try { window.history.scrollRestoration = "manual"; } catch { /* ignore */ }
    let rafId = 0;
    const saveCurrent = () => {
      if (isRestoringScrollRef.current) return;
      const liveKey = getHistoryKey("");
      if (!liveKey || liveKey !== lastHistoryKeyRef.current) return;
      writeHistoryScroll(liveKey, window.scrollY);
    };
    const onScroll = () => {
      if (isRestoringScrollRef.current || rafId !== 0) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        saveCurrent();
      });
    };
    const onLeave = () => {
      writeWindowTabs(windowInfo.windowId, { ...stateRef.current, updatedAt: Date.now() });
      saveCurrent();
      flushHistoryScroll();
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") onLeave();
    };
    const onWin: [string, () => void][] = [["scroll", onScroll], ["pagehide", onLeave]];
    const onDoc = ["pointerdown", "click"];
    for (const [ev, fn] of onWin) window.addEventListener(ev, fn, { passive: true });
    for (const ev of onDoc) document.addEventListener(ev, saveCurrent, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onVis);
    return () => {
      for (const [ev, fn] of onWin) window.removeEventListener(ev, fn);
      for (const ev of onDoc) document.removeEventListener(ev, saveCurrent, { capture: true });
      document.removeEventListener("visibilitychange", onVis);
      cancelAnimationFrame(rafId);
      restoreCancelRef.current?.();
      restoreCancelRef.current = null;
      isRestoringScrollRef.current = false;
    };
  }, [windowInfo.windowId]);

  // On initial mount, ensure the URL reflects the active tab (for reload/reopen),
  // tag the initial history entry with its tab ID, and restore scroll on reload/POP.
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    const active = getActiveTab(stateRef.current);
    const histState: HistoryTabState = { wurdaTabId: active.id };
    if (canonicalTabPath(currentPath) !== canonicalTabPath(active.path)) {
      skipLocationSyncRef.current = active.path;
      navigate(active.path, { replace: true, state: histState });
      return;
    }
    const st = (window.history.state ?? {}) as Record<string, unknown>;
    window.history.replaceState({ ...st, key: initialKeyInfo.key, usr: { ...(st.usr as object), ...histState } }, "");
    lastHistoryKeyRef.current = initialKeyInfo.key;

    if (!initialKeyInfo.isFresh && navType === "POP") {
      const saved = readHistoryScroll(initialKeyInfo.key);
      if (saved !== null && saved > 0) {
        startRestore(saved);
        return;
      }
    }
    if (location.hash) startRestore(location.hash);
  }, [currentPath, initialKeyInfo, location.hash, navType, navigate, startRestore]);

  // Keep tab state synchronized with router navigation and Back/Forward (POP).
  useEffect(() => {
    if (!initializedRef.current) return;

    const curKey = getHistoryKey(location.key);
    const prevKey = lastHistoryKeyRef.current;
    const prevPathname = lastPathnameRef.current;
    const keyChanged = prevKey !== curKey;
    lastHistoryKeyRef.current = curKey;
    lastPathnameRef.current = location.pathname;

    if (navType === "POP") {
      skipLocationSyncRef.current = null;
    } else if (skipLocationSyncRef.current === currentPath) {
      skipLocationSyncRef.current = null;
      return;
    } else {
      skipLocationSyncRef.current = null;
    }

    const hist = (location.state ?? null) as HistoryTabState | null;
    const winState = window.history.state as { usr?: HistoryTabState } | null;
    const targetTabId = hist?.wurdaTabId ?? winState?.usr?.wurdaTabId;
    if (navType === "POP" && targetTabId) {
      const prev = stateRef.current;
      const targetExists = prev.tabs.some((t) => t.id === targetTabId);
      if (targetExists && targetTabId !== prev.activeTabId) {
        scrollPositionsRef.current.set(prev.activeTabId, window.scrollY);
        const switched = updateTabPath(
          activateTabState(prev, targetTabId),
          targetTabId,
          currentPath,
        );
        stateRef.current = switched;
        setState(switched);
        restoreScrollForTab(targetTabId, readHistoryScroll(curKey));
        return;
      }
    }

    setState((prev) => updateTabPath(prev, prev.activeTabId, currentPath));
    // Tag newly pushed history entries so Back/Forward can return to this tab.
    if (navType !== "POP") {
      const activeId = stateRef.current.activeTabId;
      const existing = (window.history.state ?? {}) as Record<string, unknown>;
      const usr = (existing.usr ?? {}) as Record<string, unknown>;
      if (usr.wurdaTabId !== activeId) {
        window.history.replaceState({ ...existing, usr: { ...usr, wurdaTabId: activeId } }, "");
      }
    }

    if (!keyChanged) return;

    if (navType === "POP") {
      const saved = readHistoryScroll(curKey);
      startRestore(saved === null && location.hash ? location.hash : (saved ?? 0));
    } else if (location.hash) {
      startRestore(location.hash);
    } else if (prevPathname !== location.pathname) {
      startRestore(0);
    }
  }, [
    currentPath,
    location.hash,
    location.key,
    location.pathname,
    location.state,
    navType,
    restoreScrollForTab,
    startRestore,
  ]);

  const activateAndNavigate = useCallback(
    (next: TabsState, tab: StoredTab, savePrevId?: string) => {
      if (savePrevId) scrollPositionsRef.current.set(savePrevId, window.scrollY);
      stateRef.current = next;
      setState(next);
      skipLocationSyncRef.current = tab.path;
      navigate(tab.path, { state: { wurdaTabId: tab.id } });
      restoreScrollForTab(tab.id);
    },
    [navigate, restoreScrollForTab],
  );

  const selectTab = useCallback(
    (tabId: string) => {
      const prev = stateRef.current;
      if (prev.activeTabId === tabId) return;
      const target = prev.tabs.find((t) => t.id === tabId);
      if (target) activateAndNavigate(activateTabState(prev, tabId), target, prev.activeTabId);
    },
    [activateAndNavigate],
  );

  const newTab = useCallback(() => {
    const prev = stateRef.current;
    const { state: next, tab } = addTab(prev, "/", { activate: true });
    activateAndNavigate(next, tab, prev.activeTabId);
  }, [activateAndNavigate]);

  const openInNewTab = useCallback((path: string, title?: string) => {
    const { state: next, tab, reused } = addOrReuseTab(stateRef.current, path, {
      activate: false,
      title,
    });
    stateRef.current = next;
    setState(next);
    setAnnouncement(
      reused ? `${tab.title} is already open in a tab` : `Opened ${tab.title} in a new tab`,
    );
  }, []);

  const openOrFocusTab = useCallback(
    (pathname: string, defaultPath = pathname) => {
      const prev = stateRef.current;
      const { state: next, tab } = openOrFocusRouteTab(prev, pathname, defaultPath);
      if (tab.id !== prev.activeTabId) activateAndNavigate(next, tab, prev.activeTabId);
    },
    [activateAndNavigate],
  );

  const closeTab = useCallback(
    (tabId: string): StoredTab => {
      const prev = stateRef.current;
      const wasActive = prev.activeTabId === tabId;
      const next = closeTabState(prev, tabId);
      const nextActive = getActiveTab(next);
      if (wasActive) {
        scrollPositionsRef.current.delete(tabId);
        activateAndNavigate(next, nextActive);
      } else {
        stateRef.current = next;
        setState(next);
      }
      return nextActive;
    },
    [activateAndNavigate],
  );

  const setActiveTabTitle = useCallback((title: string) => {
    setState((prev) => updateTabTitle(prev, prev.activeTabId, title));
  }, []);

  const value = useMemo<TabsContextValue>(
    () => ({
      tabs: state.tabs,
      activeTabId: state.activeTabId,
      activeTab: getActiveTab(state),
      storageWarning,
      announcement,
      newTab,
      openInNewTab,
      openOrFocusTab,
      selectTab,
      closeTab,
      setActiveTabTitle,
    }),
    [
      state,
      storageWarning,
      announcement,
      newTab,
      openInNewTab,
      openOrFocusTab,
      selectTab,
      closeTab,
      setActiveTabTitle,
    ],
  );

  return <TabsContext.Provider value={value}>{children}</TabsContext.Provider>;
}

export function useTabs(): TabsContextValue {
  const ctx = useContext(TabsContext);
  if (!ctx) {
    throw new Error("useTabs must be used inside TabsProvider");
  }
  return ctx;
}
