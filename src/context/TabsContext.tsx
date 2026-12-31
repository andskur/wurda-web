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
  readHistoryScroll,
  restoreWindowScroll,
  scrollToHashTarget,
  setManualScrollRestoration,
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
  addTab,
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

  const [state, setState] = useState<TabsState>(() => {
    const { windowId, isNewWindow } = windowInfo;
    const restored = readWindowTabs(windowId, isNewWindow);
    if (restored) {
      // On reload or in-window navigation, the address bar is authoritative even at "/".
      // A direct non-root link in a new window also loads in the active tab.
      if (!isNewWindow || currentPath !== "/") {
        return updateTabPath(
          { tabs: restored.tabs, activeTabId: restored.activeTabId },
          restored.activeTabId,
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
  const lastHistoryKeyRef = useRef<string>(location.key);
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

  // Persist only this window's slice into localStorage before paint and on pagehide.
  useLayoutEffect(() => {
    writeWindowTabs(windowInfo.windowId, {
      tabs: state.tabs,
      activeTabId: state.activeTabId,
      updatedAt: Date.now(),
    });
  }, [state, windowInfo.windowId]);

  useEffect(() => {
    const flush = () => {
      const latest = stateRef.current;
      writeWindowTabs(windowInfo.windowId, {
        tabs: latest.tabs,
        activeTabId: latest.activeTabId,
        updatedAt: Date.now(),
      });
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [windowInfo.windowId]);

  const startScrollRestore = useCallback((targetY: number) => {
    restoreCancelRef.current?.();
    restoreCancelRef.current = null;
    isRestoringScrollRef.current = true;
    let finishedSync = false;
    let cancelFn: (() => void) | null = null;
    const cancel = restoreWindowScroll(targetY, {
      onDone: () => {
        finishedSync = true;
        isRestoringScrollRef.current = false;
        if (cancelFn && restoreCancelRef.current === cancelFn) {
          restoreCancelRef.current = null;
        }
      },
    });
    cancelFn = cancel;
    if (!finishedSync) {
      restoreCancelRef.current = cancel;
    }
  }, []);

  const startHashScroll = useCallback((hash: string) => {
    restoreCancelRef.current?.();
    restoreCancelRef.current = null;
    isRestoringScrollRef.current = true;
    let finishedSync = false;
    let cancelFn: (() => void) | null = null;
    const cancel = scrollToHashTarget(hash, () => {
      finishedSync = true;
      isRestoringScrollRef.current = false;
      if (cancelFn && restoreCancelRef.current === cancelFn) {
        restoreCancelRef.current = null;
      }
    });
    cancelFn = cancel;
    if (!finishedSync) {
      restoreCancelRef.current = cancel;
    }
  }, []);

  const restoreScrollForTab = useCallback(
    (tabId: string, preferredY?: number | null) => {
      const saved = preferredY ?? scrollPositionsRef.current.get(tabId) ?? 0;
      startScrollRestore(saved);
    },
    [startScrollRestore],
  );

  // Set manual scroll restoration and continuously persist window scroll per history step.
  useEffect(() => {
    setManualScrollRestoration();
    let rafId = 0;
    const saveCurrent = () => {
      if (isRestoringScrollRef.current) return;
      const liveKey = (window.history.state as { key?: string } | null)?.key ?? "default";
      if (liveKey !== lastHistoryKeyRef.current) return;
      writeHistoryScroll(lastHistoryKeyRef.current, window.scrollY);
    };
    const onScroll = () => {
      if (isRestoringScrollRef.current || rafId !== 0) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        saveCurrent();
      });
    };
    const onPointerOrClick = () => {
      saveCurrent();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("pointerdown", onPointerOrClick, { capture: true, passive: true });
    document.addEventListener("click", onPointerOrClick, { capture: true, passive: true });
    window.addEventListener("pagehide", saveCurrent);
    window.addEventListener("beforeunload", saveCurrent);
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("pointerdown", onPointerOrClick, { capture: true });
      document.removeEventListener("click", onPointerOrClick, { capture: true });
      window.removeEventListener("pagehide", saveCurrent);
      window.removeEventListener("beforeunload", saveCurrent);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      restoreCancelRef.current?.();
      restoreCancelRef.current = null;
      isRestoringScrollRef.current = false;
    };
  }, []);

  // On initial mount, ensure the URL reflects the active tab (for reload/reopen),
  // tag the initial history entry with its tab ID, and restore scroll on reload/POP.
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    const active = getActiveTab(stateRef.current);
    const histState: HistoryTabState = { wurdaTabId: active.id };
    if (currentPath !== active.path) {
      skipLocationSyncRef.current = active.path;
      navigate(active.path, { replace: true, state: histState });
      return;
    }
    const existing = (window.history.state ?? {}) as Record<string, unknown>;
    const usr = (existing.usr ?? {}) as Record<string, unknown>;
    window.history.replaceState({ ...existing, usr: { ...usr, ...histState } }, "");

    if (navType === "POP") {
      const saved = readHistoryScroll(location.key);
      if (saved !== null && saved > 0) {
        startScrollRestore(saved);
        return;
      }
    }
    if (location.hash) {
      startHashScroll(location.hash);
    }
  }, [currentPath, location.hash, location.key, navType, navigate, startHashScroll, startScrollRestore]);

  // Keep tab state synchronized with router navigation and Back/Forward (POP).
  useEffect(() => {
    if (!initializedRef.current) return;

    const prevKey = lastHistoryKeyRef.current;
    const prevPathname = lastPathnameRef.current;
    const keyChanged = prevKey !== location.key;
    lastHistoryKeyRef.current = location.key;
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
        restoreScrollForTab(targetTabId, readHistoryScroll(location.key));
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
      const saved = readHistoryScroll(location.key);
      startScrollRestore(saved ?? 0);
    } else if (navType === "PUSH") {
      if (location.hash) {
        startHashScroll(location.hash);
      } else if (prevPathname !== location.pathname) {
        startScrollRestore(0);
      }
    } else if (navType === "REPLACE" && location.hash) {
      startHashScroll(location.hash);
    }
  }, [
    currentPath,
    location.hash,
    location.key,
    location.pathname,
    location.state,
    navType,
    restoreScrollForTab,
    startHashScroll,
    startScrollRestore,
  ]);

  const selectTab = useCallback(
    (tabId: string) => {
      const prev = stateRef.current;
      if (prev.activeTabId === tabId) return;
      const target = prev.tabs.find((t) => t.id === tabId);
      if (!target) return;

      scrollPositionsRef.current.set(prev.activeTabId, window.scrollY);
      const next = activateTabState(prev, tabId);
      stateRef.current = next;
      setState(next);

      skipLocationSyncRef.current = target.path;
      navigate(target.path, { state: { wurdaTabId: target.id } });
      restoreScrollForTab(target.id);
    },
    [navigate, restoreScrollForTab],
  );

  const newTab = useCallback(() => {
    const prev = stateRef.current;
    scrollPositionsRef.current.set(prev.activeTabId, window.scrollY);
    const { state: next, tab } = addTab(prev, "/", { activate: true });
    stateRef.current = next;
    setState(next);
    skipLocationSyncRef.current = tab.path;
    navigate(tab.path, { state: { wurdaTabId: tab.id } });
    restoreScrollForTab(tab.id);
  }, [navigate, restoreScrollForTab]);

  const openInNewTab = useCallback((path: string, title?: string) => {
    const prev = stateRef.current;
    const { state: next, tab } = addTab(prev, path, { activate: false, title });
    stateRef.current = next;
    setState(next);
    setAnnouncement(`Opened ${tab.title} in a new tab`);
  }, []);

  const openOrFocusTab = useCallback(
    (pathname: string, defaultPath = pathname) => {
      const prev = stateRef.current;
      const { state: next, tab } = openOrFocusRouteTab(prev, pathname, defaultPath);
      if (tab.id === prev.activeTabId) return;
      scrollPositionsRef.current.set(prev.activeTabId, window.scrollY);
      stateRef.current = next;
      setState(next);
      skipLocationSyncRef.current = tab.path;
      navigate(tab.path, { state: { wurdaTabId: tab.id } });
      restoreScrollForTab(tab.id);
    },
    [navigate, restoreScrollForTab],
  );

  const closeTab = useCallback(
    (tabId: string): StoredTab => {
      const prev = stateRef.current;
      const wasActive = prev.activeTabId === tabId;
      if (wasActive) {
        scrollPositionsRef.current.delete(tabId);
      }
      const next = closeTabState(prev, tabId);
      stateRef.current = next;
      setState(next);
      const nextActive = getActiveTab(next);
      if (wasActive) {
        skipLocationSyncRef.current = nextActive.path;
        navigate(nextActive.path, { state: { wurdaTabId: nextActive.id } });
        restoreScrollForTab(nextActive.id);
      }
      return nextActive;
    },
    [navigate, restoreScrollForTab],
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
