import type { CameraState } from "./mapProjection";

const MAP_STATE_KEY = "wurda.history.map.v1";
const MAX_ENTRIES = 120;

export interface SavedMapPaneState {
  cameraScopeKey: string;
  camera: CameraState | null;
  selectedSpotKey: string | null;
  showMissing: boolean;
  sheetOpen: boolean;
  listScrollTop: number;
}

const memoryMapState = new Map<string, SavedMapPaneState>();

function loadMapStore(): void {
  if (typeof window === "undefined" || !window.sessionStorage || memoryMapState.size > 0) return;
  try {
    const raw = window.sessionStorage.getItem(MAP_STATE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;
    for (const entry of parsed) {
      if (Array.isArray(entry) && entry.length === 2 && typeof entry[0] === "string") {
        memoryMapState.set(entry[0], entry[1] as SavedMapPaneState);
      }
    }
  } catch {
    // Ignore malformed or blocked storage.
  }
}

export function readHistoryMapState(historyKey: string): SavedMapPaneState | null {
  if (!historyKey) return null;
  loadMapStore();
  const value = memoryMapState.get(historyKey);
  if (!value || typeof value.cameraScopeKey !== "string") return null;
  const cam = value.camera;
  const validCam =
    cam &&
    typeof cam.cx === "number" &&
    typeof cam.cy === "number" &&
    typeof cam.zoom === "number" &&
    Number.isFinite(cam.cx) &&
    Number.isFinite(cam.cy) &&
    Number.isFinite(cam.zoom) &&
    cam.zoom > 0
      ? cam
      : null;
  return {
    cameraScopeKey: value.cameraScopeKey,
    camera: validCam,
    selectedSpotKey: typeof value.selectedSpotKey === "string" ? value.selectedSpotKey : null,
    showMissing: Boolean(value.showMissing),
    sheetOpen: Boolean(value.sheetOpen),
    listScrollTop:
      typeof value.listScrollTop === "number" && Number.isFinite(value.listScrollTop)
        ? Math.max(0, value.listScrollTop)
        : 0,
  };
}

export function writeHistoryMapState(historyKey: string, state: SavedMapPaneState): void {
  if (!historyKey || !state.cameraScopeKey) return;
  loadMapStore();
  if (memoryMapState.has(historyKey)) {
    memoryMapState.delete(historyKey);
  }
  memoryMapState.set(historyKey, {
    ...state,
    listScrollTop: Math.max(0, state.listScrollTop),
  });
  while (memoryMapState.size > MAX_ENTRIES) {
    const oldest = memoryMapState.keys().next().value;
    if (oldest === undefined) break;
    memoryMapState.delete(oldest);
  }
  if (typeof window === "undefined" || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(MAP_STATE_KEY, JSON.stringify(Array.from(memoryMapState.entries())));
  } catch {
    // Ignore quota or privacy-mode errors.
  }
}

export function resetHistoryMapStateForTests(): void {
  memoryMapState.clear();
  try {
    window.sessionStorage.removeItem(MAP_STATE_KEY);
  } catch {
    // Ignore storage errors.
  }
}
