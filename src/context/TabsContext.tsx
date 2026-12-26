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

  // On initial mount, ensure the URL reflects the active tab (for reload/reopen)
  // and tag the initial history entry with its tab ID.
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    const active = getActiveTab(stateRef.current);
    const histState: HistoryTabState = { wurdaTabId: active.id };
    if (currentPath !== active.path) {
      skipLocationSyncRef.current = active.path;
      navigate(active.path, { replace: true, state: histState });
    } else {
      const existing = (window.history.state ?? {}) as Record<string, unknown>;
      const usr = (existing.usr ?? {}) as Record<string, unknown>;
      window.history.replaceState({ ...existing, usr: { ...usr, ...histState } }, "");
    }
  }, [currentPath, navigate]);

  const restoreScrollForTab = useCallback((tabId: string) => {
    restoreCancelRef.current?.();
    restoreCancelRef.current = null;
    const saved = scrollPositionsRef.current.get(tabId) ?? 0;

    let rafId = 0;
    let cancelled = false;
    const start = performance.now();

    const cleanup = () => {
      if (cancelled) return;
      cancelled = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("wheel", cleanup);
      window.removeEventListener("touchstart", cleanup);
      window.removeEventListener("pointerdown", cleanup);
      window.removeEventListener("keydown", cleanup);
      if (restoreCancelRef.current === cleanup) {
        restoreCancelRef.current = null;
      }
    };

    if (saved <= 0) {
      rafId = requestAnimationFrame(() => {
        window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
        cleanup();
      });
      restoreCancelRef.current = cleanup;
      return;
    }

    window.addEventListener("wheel", cleanup, { passive: true });
    window.addEventListener("touchstart", cleanup, { passive: true });
    window.addEventListener("pointerdown", cleanup, { passive: true });
    window.addEventListener("keydown", cleanup, { passive: true });
    restoreCancelRef.current = cleanup;

    const attempt = () => {
      if (cancelled) return;
      window.scrollTo({ top: saved, left: 0, behavior: "instant" as ScrollBehavior });
      if (Math.abs(window.scrollY - saved) <= 2 || performance.now() - start >= 1000) {
        cleanup();
        return;
      }
      rafId = requestAnimationFrame(attempt);
    };

    rafId = requestAnimationFrame(attempt);
  }, []);

  useEffect(() => {
    return () => {
      restoreCancelRef.current?.();
    };
  }, []);

  // Keep tab state synchronized with router navigation and Back/Forward (POP).
  useEffect(() => {
    if (!initializedRef.current) return;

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
        restoreScrollForTab(targetTabId);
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
  }, [currentPath, location.state, navType, restoreScrollForTab]);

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
