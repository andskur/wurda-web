import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigationType } from "react-router-dom";

import { readHistoryMapState, writeHistoryMapState } from "../lib/historyMapState";
import { getHistoryKey } from "../lib/historyScroll";

import type { AgeId, RegionId } from "../lib/inscriptionsFilter";
import {
  formatDatingEn,
  formatSummaryFindPlace,
  inscriptionHref,
} from "../lib/inscriptionsFormat";
import { groupIntoSpots, isEarlierAge, spotKeyForCoords } from "../lib/mapCluster";
import {
  loadMapOutline,
  loadMapPoints,
  resolveInscriptionPoint,
  type MapOutlineFile,
  type MapPointsFile,
  type ResolvedInscriptionPoint,
} from "../lib/mapData";
import {
  computeBounds,
  DEFAULT_NORDIC_BOUNDS,
  visibleMapBounds,
  WHOLE_MAP_BOUNDS,
  type CameraState,
  type MapBounds,
} from "../lib/mapProjection";
import {
  defaultThumbKindFor,
  type InscriptionsThumbsFile,
} from "../lib/defaultThumbs";
import type { PhotoListSets } from "../lib/photos";
import type { InscriptionSummary } from "../wasm/pkg/web/types";
import { InscriptionsMap } from "./InscriptionsMap";
import { InscriptionThumb } from "./InscriptionThumb";

const AGE_CHIPS: readonly { id: AgeId; label: string }[] = [
  { id: "early", label: "Early runes" },
  { id: "anglo-saxon", label: "Anglo-Saxon" },
  { id: "viking", label: "Viking Age" },
  { id: "medieval", label: "Middle Ages" },
  { id: "all", label: "All ages" },
];

const ROW_HEIGHT = 64;
const OVERSCAN = 10;

export interface InscriptionsMapPaneProps {
  /** All loaded inscriptions matching the non-age filters (used to draw earlier-age grey dots). */
  allInscriptions: readonly InscriptionSummary[];
  /** Inscriptions matching all active filters (age, region, search, object type, word, photo). */
  filteredInscriptions: readonly InscriptionSummary[];
  age: AgeId;
  region: RegionId;
  filterScopeKey?: string;
  wordFilter: string | null;
  wordFitKey?: string;
  isAgeLoading: boolean;
  optionalInscriptionsAvailable: boolean;
  optionalInscriptionsLoaded: boolean;
  optionalDownloadSizeBytes: number | null;
  photoList: PhotoListSets | null;
  defaultThumbs?: InscriptionsThumbsFile | null;
  thumbReady?: boolean;
  onSelectAge: (nextAge: AgeId) => void;
  onClearSearch?: () => void;
}

function isPhoneWidth(): boolean {
  return typeof window !== "undefined" && window.innerWidth <= 768;
}

function formatRowMeta(ins: InscriptionSummary): string {
  const place = formatSummaryFindPlace(ins.signum, ins.find_place);
  const dating = formatDatingEn(ins.dating.text);
  return [place || ins.object_type_en, dating].filter(Boolean).join(" · ");
}

function formatSizeMb(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function InscriptionsMapPane({
  allInscriptions,
  filteredInscriptions,
  age,
  region,
  filterScopeKey,
  wordFilter,
  wordFitKey,
  isAgeLoading,
  optionalInscriptionsAvailable,
  optionalInscriptionsLoaded,
  optionalDownloadSizeBytes,
  photoList,
  defaultThumbs = null,
  thumbReady = true,
  onSelectAge,
}: InscriptionsMapPaneProps) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const historyKey = getHistoryKey(location.key);
  const cameraScopeKey = `${age}|${region}|${filterScopeKey ?? ""}|${wordFitKey ?? wordFilter ?? ""}`;

  const [initialRestored] = useState(() => {
    if (navigationType !== "POP" || !historyKey) return null;
    const saved = readHistoryMapState(historyKey);
    if (!saved || saved.cameraScopeKey !== cameraScopeKey) return null;
    return saved;
  });

  const [outline, setOutline] = useState<MapOutlineFile | null>(null);
  const [pointsData, setPointsData] = useState<MapPointsFile | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [camera, setCamera] = useState<{ cam: CameraState; w: number; h: number } | null>(null);
  const [selectedSpotKey, setSelectedSpotKey] = useState<string | null>(
    initialRestored?.selectedSpotKey ?? null,
  );
  const [highlightedSpotKey, setHighlightedSpotKey] = useState<string | null>(null);
  const [showMissing, setShowMissing] = useState<boolean>(initialRestored?.showMissing ?? false);
  const [sheetOpen, setSheetOpen] = useState<boolean>(initialRestored?.sheetOpen ?? false);
  const [scrollTop, setScrollTop] = useState<number>(initialRestored?.listScrollTop ?? 0);
  const [listHeight, setListHeight] = useState(420);
  const [sheetOverlapPx, setSheetOverlapPx] = useState(0);
  const [restoreCamera, setRestoreCamera] = useState<{ camera: CameraState; nonce: number } | null>(
    initialRestored?.camera ? { camera: initialRestored.camera, nonce: 1 } : null,
  );
  const [syncedHistoryKey, setSyncedHistoryKey] = useState<string>(historyKey);
  const [fitState, setFitState] = useState<{ key: string; trigger: number }>({
    key: cameraScopeKey,
    trigger: 0,
  });
  const initialListScopeKey = `${initialRestored?.selectedSpotKey ?? ""}|${initialRestored?.showMissing ? 1 : 0}|${cameraScopeKey}`;
  const [prevListScopeKey, setPrevListScopeKey] = useState(initialListScopeKey);
  const listRef = useRef<HTMLUListElement | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const sheetToggleRef = useRef<HTMLButtonElement | null>(null);
  const prevSheetOpenRef = useRef<boolean>(initialRestored?.sheetOpen ?? false);
  const pendingListScrollTopRef = useRef<number | null>(
    initialRestored && initialRestored.listScrollTop > 0 ? initialRestored.listScrollTop : null,
  );
  const latestCameraRef = useRef<CameraState | null>(initialRestored?.camera ?? null);
  const latestListScrollTopRef = useRef<number>(initialRestored?.listScrollTop ?? 0);
  const activePersistKeyRef = useRef<string>(historyKey);
  const prevCameraScopeEffectRef = useRef(cameraScopeKey);
  const prevListScopeEffectRef = useRef(initialListScopeKey);

  // React to history key changes (including Back/Forward between filter states while mounted).
  if (syncedHistoryKey !== historyKey) {
    setSyncedHistoryKey(historyKey);
    const saved =
      navigationType === "POP" && historyKey ? readHistoryMapState(historyKey) : null;
    if (saved && saved.cameraScopeKey === cameraScopeKey) {
      setFitState({ key: cameraScopeKey, trigger: fitState.trigger });
      setSelectedSpotKey(saved.selectedSpotKey);
      setShowMissing(saved.showMissing);
      setSheetOpen(saved.sheetOpen);
      setScrollTop(saved.listScrollTop);
      setPrevListScopeKey(
        `${saved.selectedSpotKey ?? ""}|${saved.showMissing ? 1 : 0}|${cameraScopeKey}`,
      );
      if (saved.camera) {
        setRestoreCamera({ camera: saved.camera, nonce: (restoreCamera?.nonce ?? 0) + 1 });
      }
    } else if (fitState.key !== cameraScopeKey) {
      setFitState({ key: cameraScopeKey, trigger: fitState.trigger + 1 });
      setSelectedSpotKey(null);
      setShowMissing(false);
      setScrollTop(0);
    }
  } else if (fitState.key !== cameraScopeKey) {
    setFitState({ key: cameraScopeKey, trigger: fitState.trigger + 1 });
    setSelectedSpotKey(null);
    setShowMissing(false);
    setScrollTop(0);
  }

  useLayoutEffect(() => {
    if (activePersistKeyRef.current === historyKey) return;
    const saved =
      navigationType === "POP" && historyKey ? readHistoryMapState(historyKey) : null;
    if (saved && saved.cameraScopeKey === cameraScopeKey) {
      prevCameraScopeEffectRef.current = cameraScopeKey;
      prevListScopeEffectRef.current = `${saved.selectedSpotKey ?? ""}|${saved.showMissing ? 1 : 0}|${cameraScopeKey}`;
      latestListScrollTopRef.current = saved.listScrollTop;
      pendingListScrollTopRef.current = saved.listScrollTop > 0 ? saved.listScrollTop : null;
      if (saved.camera) {
        latestCameraRef.current = saved.camera;
      }
    } else if (prevCameraScopeEffectRef.current !== cameraScopeKey) {
      latestCameraRef.current = null;
    }
    activePersistKeyRef.current = historyKey;
  }, [cameraScopeKey, historyKey, navigationType]);

  // Move focus into the phone bottom sheet when it opens.
  useEffect(() => {
    if (sheetOpen && !prevSheetOpenRef.current && isPhoneWidth()) {
      sidebarRef.current?.focus();
    }
    prevSheetOpenRef.current = sheetOpen;
  }, [sheetOpen]);

  // Lazy load outline and points only when the map pane mounts.
  useEffect(() => {
    let active = true;
    Promise.all([loadMapOutline(), loadMapPoints()])
      .then(([ol, pts]) => {
        if (!active) return;
        if (!ol || !pts) {
          setLoadError("The map data could not be loaded.");
          return;
        }
        setOutline(ol);
        setPointsData(pts);
      })
      .catch(() => {
        if (active) setLoadError("The map data could not be loaded.");
      });
    return () => {
      active = false;
    };
  }, []);

  // Resolve points once per inscription set or points file change.
  const pointsById = useMemo(() => {
    const map = new Map<string, ResolvedInscriptionPoint>();
    if (!pointsData) return map;
    for (const ins of allInscriptions) {
      const pt = resolveInscriptionPoint(ins, pointsData);
      if (pt) map.set(ins.id, pt);
    }
    return map;
  }, [allInscriptions, pointsData]);

  const inscriptionById = useMemo(() => {
    const map = new Map<string, InscriptionSummary>();
    for (const ins of allInscriptions) map.set(ins.id, ins);
    return map;
  }, [allInscriptions]);

  // Earlier-age inscriptions stay as small grey dots when a single age is selected.
  const earlierInscriptions = useMemo(() => {
    if (age === "all") return [];
    return allInscriptions.filter((ins) => isEarlierAge(ins, age));
  }, [allInscriptions, age]);

  const spots = useMemo(
    () => groupIntoSpots(filteredInscriptions, earlierInscriptions, pointsById),
    [earlierInscriptions, filteredInscriptions, pointsById],
  );

  const missingInscriptions = useMemo(
    () => filteredInscriptions.filter((ins) => !pointsById.has(ins.id)),
    [filteredInscriptions, pointsById],
  );

  // Sync scroll tracking refs when cameraScopeKey changes (not during a POP restore).
  useEffect(() => {
    if (prevCameraScopeEffectRef.current === cameraScopeKey) return;
    prevCameraScopeEffectRef.current = cameraScopeKey;
    pendingListScrollTopRef.current = null;
    latestListScrollTopRef.current = 0;
  }, [cameraScopeKey]);
  const fitTrigger = fitState.trigger;

  const hasFiltered = filteredInscriptions.length > 0;
  const fitBounds = useMemo<MapBounds>(() => {
    const activePts: { x: number; y: number }[] = [];
    for (const ins of filteredInscriptions) {
      const pt = pointsById.get(ins.id);
      if (pt) activePts.push({ x: pt.x, y: pt.y });
    }
    if (activePts.length === 0) {
      return age === "all" && region === "all" ? WHOLE_MAP_BOUNDS : DEFAULT_NORDIC_BOUNDS;
    }
    return computeBounds(activePts) ?? DEFAULT_NORDIC_BOUNDS;
    // Only recompute fitBounds when scope, empty status, or points load, not on search typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [age, region, wordFilter, pointsById, cameraScopeKey, hasFiltered]);

  const persistMapState = useCallback(
    (overrides?: Partial<{
      camera: CameraState | null;
      selectedSpotKey: string | null;
      showMissing: boolean;
      sheetOpen: boolean;
      listScrollTop: number;
    }>) => {
      if (!activePersistKeyRef.current || activePersistKeyRef.current !== historyKey) return;
      writeHistoryMapState(activePersistKeyRef.current, {
        cameraScopeKey,
        camera: overrides?.camera !== undefined ? overrides.camera : latestCameraRef.current,
        selectedSpotKey:
          overrides?.selectedSpotKey !== undefined ? overrides.selectedSpotKey : selectedSpotKey,
        showMissing: overrides?.showMissing !== undefined ? overrides.showMissing : showMissing,
        sheetOpen: overrides?.sheetOpen !== undefined ? overrides.sheetOpen : sheetOpen,
        listScrollTop:
          overrides?.listScrollTop !== undefined
            ? overrides.listScrollTop
            : latestListScrollTopRef.current,
      });
    },
    [cameraScopeKey, historyKey, selectedSpotKey, sheetOpen, showMissing],
  );

  const handleCameraChange = useCallback(
    (cam: CameraState, w: number, h: number) => {
      setCamera({ cam, w, h });
      if (!activePersistKeyRef.current || activePersistKeyRef.current !== historyKey) return;
      latestCameraRef.current = cam;
      writeHistoryMapState(activePersistKeyRef.current, {
        cameraScopeKey,
        camera: cam,
        selectedSpotKey,
        showMissing,
        sheetOpen,
        listScrollTop: latestListScrollTopRef.current,
      });
    },
    [cameraScopeKey, historyKey, selectedSpotKey, sheetOpen, showMissing],
  );

  useEffect(() => {
    persistMapState();
  }, [persistMapState]);

  // Compute sidebar rows: missing list, tapped spot list, or all finds currently in view.
  const activeSpot = useMemo(
    () => (selectedSpotKey ? (spots.find((s) => s.key === selectedSpotKey) ?? null) : null),
    [selectedSpotKey, spots],
  );

  const sidebarItems = useMemo(() => {
    let base: InscriptionSummary[];
    if (showMissing) {
      base = [...missingInscriptions];
    } else if (activeSpot) {
      base = activeSpot.activeIds
        .map((id) => inscriptionById.get(id))
        .filter((x): x is InscriptionSummary => Boolean(x));
    } else if (camera) {
      const box = visibleMapBounds(camera.cam, camera.w, camera.h, 8);
      base = filteredInscriptions.filter((ins) => {
        const pt = pointsById.get(ins.id);
        return pt && pt.x >= box.minX && pt.x <= box.maxX && pt.y >= box.minY && pt.y <= box.maxY;
      });
    } else {
      base = filteredInscriptions.filter((ins) => pointsById.has(ins.id));
    }

    // Finds with a photo come first.
    const withPhoto = photoList?.withPhoto;
    if (withPhoto && withPhoto.size > 0) {
      base = [...base].sort((a, b) => {
        const ap = withPhoto.has(a.id) ? 0 : 1;
        const bp = withPhoto.has(b.id) ? 0 : 1;
        return ap - bp;
      });
    }
    return base;
  }, [activeSpot, camera, filteredInscriptions, inscriptionById, missingInscriptions, photoList, pointsById, showMissing]);

  // Reset list scroll position only when selection actually changes after mount.
  const listScopeKey = `${selectedSpotKey ?? ""}|${showMissing ? 1 : 0}|${cameraScopeKey}`;
  if (prevListScopeKey !== listScopeKey) {
    setPrevListScopeKey(listScopeKey);
    setScrollTop(0);
  }
  useEffect(() => {
    if (prevListScopeEffectRef.current === listScopeKey) return;
    prevListScopeEffectRef.current = listScopeKey;
    pendingListScrollTopRef.current = null;
    latestListScrollTopRef.current = 0;
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [listScopeKey]);

  // Restore saved sidebar list scroll position on Back/Forward once the list is mounted and tall enough.
  useEffect(() => {
    const target = pendingListScrollTopRef.current;
    const el = listRef.current;
    if (target === null || !el || !outline || !pointsData) return;

    const cancel = () => {
      pendingListScrollTopRef.current = null;
      el.removeEventListener("wheel", cancel);
      el.removeEventListener("touchstart", cancel);
      el.removeEventListener("pointerdown", cancel);
      el.removeEventListener("keydown", cancel);
    };

    const apply = () => {
      if (pendingListScrollTopRef.current === null) return;
      const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
      if (maxTop >= target - 1 || sidebarItems.length === 0) {
        const clamped = Math.min(maxTop, target);
        el.scrollTop = clamped;
        latestListScrollTopRef.current = clamped;
        setScrollTop(clamped);
        if (Math.abs(el.scrollTop - target) <= 1.5 || sidebarItems.length === 0) {
          cancel();
        }
      }
    };

    el.addEventListener("wheel", cancel, { passive: true });
    el.addEventListener("touchstart", cancel, { passive: true });
    el.addEventListener("pointerdown", cancel, { passive: true });
    el.addEventListener("keydown", cancel, { passive: true });
    const rafId = window.requestAnimationFrame(apply);
    return () => {
      window.cancelAnimationFrame(rafId);
      el.removeEventListener("wheel", cancel);
      el.removeEventListener("touchstart", cancel);
      el.removeEventListener("pointerdown", cancel);
      el.removeEventListener("keydown", cancel);
    };
  }, [outline, pointsData, sheetOpen, sidebarItems.length]);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientHeight > 0) setListHeight(el.clientHeight);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [outline, pointsData, sheetOpen]);

  // Measure the exact overlap between the open phone sheet and the map canvas.
  useEffect(() => {
    if (!sheetOpen || !isPhoneWidth()) {
      return;
    }
    const measure = () => {
      const canvasEl = canvasWrapRef.current;
      const sidebarEl = sidebarRef.current;
      if (!canvasEl || !sidebarEl) return;
      const overlap = Math.max(
        0,
        Math.round(canvasEl.getBoundingClientRect().bottom - sidebarEl.getBoundingClientRect().top),
      );
      setSheetOverlapPx((prev) => (prev === overlap ? prev : overlap));
    };
    const raf = window.requestAnimationFrame(measure);
    if (typeof ResizeObserver === "undefined") {
      return () => window.cancelAnimationFrame(raf);
    }
    const ro = new ResizeObserver(measure);
    if (canvasWrapRef.current) ro.observe(canvasWrapRef.current);
    if (sidebarRef.current) ro.observe(sidebarRef.current);
    window.addEventListener("resize", measure);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [outline, pointsData, selectedSpotKey, sheetOpen, sidebarItems.length]);

  const totalHeight = sidebarItems.length * ROW_HEIGHT;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const endIdx = Math.min(
    sidebarItems.length - 1,
    Math.ceil((scrollTop + listHeight) / ROW_HEIGHT) + OVERSCAN,
  );
  const visibleItems =
    sidebarItems.length > 0 ? sidebarItems.slice(startIdx, endIdx + 1) : [];

  const handleSelectSpot = useCallback((key: string | null) => {
    setShowMissing(false);
    setSelectedSpotKey(key);
    if (key && isPhoneWidth()) {
      setSheetOpen(true);
    }
  }, []);

  const sizeLabel = formatSizeMb(optionalDownloadSizeBytes);
  const headingText = showMissing
    ? `Not on the map (${sidebarItems.length.toLocaleString("en-US")})`
    : activeSpot
      ? `${activeSpot.placeLabel} (${sidebarItems.length.toLocaleString("en-US")})`
      : `${sidebarItems.length.toLocaleString("en-US")} ${sidebarItems.length === 1 ? "find" : "finds"} in view`;

  if (loadError) {
    return <p className="entry-muted">{loadError}</p>;
  }

  if (!outline || !pointsData) {
    return (
      <p className="entry-muted" role="status">
        Loading map…
      </p>
    );
  }

  return (
    <div className="map-pane">
      <div className={`map-pane-grid${sheetOpen ? " map-pane-grid-sheet-open" : ""}`}>
        <div className="map-stage">
          <div ref={canvasWrapRef} className="map-stage-canvas">
            <InscriptionsMap
              mode="full"
              outline={outline}
              spots={spots}
              fitBounds={fitBounds}
              fitTrigger={fitTrigger}
              selectedSpotKey={selectedSpotKey}
              highlightedSpotKey={highlightedSpotKey}
              focusSpotKey={sheetOpen && isPhoneWidth() ? selectedSpotKey : null}
              focusBottomOffsetPx={sheetOpen && isPhoneWidth() ? sheetOverlapPx : 0}
              restoreCamera={restoreCamera}
              skipInitialFocusPan={Boolean(restoreCamera)}
              ariaLabel="Map of runic inscriptions. Use arrow keys to move, plus and minus to zoom, 0 for the whole map, Enter to select the nearest place, and Escape to clear."
              onCameraChange={handleCameraChange}
              onSelectSpot={handleSelectSpot}
            />
          </div>

          <div className="map-age-bar" role="group" aria-label="Age timeline">
            {AGE_CHIPS.map((chip) => {
              const needsDownload =
                optionalInscriptionsAvailable &&
                !optionalInscriptionsLoaded &&
                (chip.id === "viking" || chip.id === "medieval" || chip.id === "all");
              return (
                <button
                  key={chip.id}
                  type="button"
                  className="map-age-chip"
                  aria-pressed={age === chip.id}
                  onClick={() => onSelectAge(chip.id)}
                >
                  {chip.label}
                  {needsDownload && sizeLabel ? ` (${sizeLabel})` : ""}
                </button>
              );
            })}
            {isAgeLoading && (
              <span className="entry-muted" role="status">
                Loading…
              </span>
            )}
          </div>
        </div>

        <aside
          ref={sidebarRef}
          tabIndex={-1}
          className={`map-sidebar${sheetOpen ? " map-sidebar-open" : ""}`}
          aria-label="Finds on the map"
          onKeyDown={(e) => {
            if (e.key === "Escape" && sheetOpen) {
              e.preventDefault();
              setSheetOpen(false);
              sheetToggleRef.current?.focus();
            }
          }}
        >
          <div className="map-sidebar-head">
            <span className="map-sidebar-count" role="status" aria-live="polite">
              {headingText}
            </span>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              {(activeSpot || showMissing) && (
                <button
                  type="button"
                  className="map-sidebar-back"
                  onClick={() => {
                    setSelectedSpotKey(null);
                    setShowMissing(false);
                  }}
                >
                  All finds in view
                </button>
              )}
              <button
                ref={sheetToggleRef}
                type="button"
                className="map-sheet-toggle"
                aria-expanded={sheetOpen}
                onClick={() => setSheetOpen((open) => !open)}
              >
                {sheetOpen ? "Hide" : "List"}
              </button>
            </div>
          </div>

          <ul
            ref={listRef}
            className="map-sidebar-list wurda-scroll"
            onScroll={(e) => {
              const nextTop = e.currentTarget.scrollTop;
              latestListScrollTopRef.current = nextTop;
              setScrollTop(nextTop);
              if (pendingListScrollTopRef.current === null) {
                persistMapState({ listScrollTop: nextTop });
              }
            }}
          >
            {startIdx > 0 && (
              <li aria-hidden="true" style={{ height: startIdx * ROW_HEIGHT }} />
            )}
            {visibleItems.map((ins) => {
              const pt = pointsById.get(ins.id);
              const hasThumb = Boolean(photoList?.withThumb.has(ins.id));
              const hasPhoto = Boolean(photoList?.withPhoto.has(ins.id));
              const spotKey = pt ? spotKeyForCoords(pt.lat, pt.lon) : null;
              return (
                <li
                  key={ins.id}
                  style={{ minHeight: ROW_HEIGHT }}
                  onMouseEnter={() => setHighlightedSpotKey(spotKey)}
                  onMouseLeave={() => setHighlightedSpotKey(null)}
                  onFocus={() => setHighlightedSpotKey(spotKey)}
                  onBlur={() =>
                    setHighlightedSpotKey((prev) => (prev === spotKey ? null : prev))
                  }
                >
                  <Link to={inscriptionHref(ins.id)} className="map-find-row">
                    <InscriptionThumb
                      inscriptionId={ins.id}
                      hasThumb={hasThumb}
                      defaultKind={defaultThumbKindFor(defaultThumbs, ins.id)}
                      ready={thumbReady}
                      version={photoList?.version}
                      size={48}
                    />
                    <div className="map-find-main">
                      <div className="map-find-signum">
                        {ins.signum}
                        {hasPhoto && <span className="sr-only">, has a photo</span>}
                      </div>
                      <div className="map-find-meta">{formatRowMeta(ins)}</div>
                      {pt?.origin === 2 && (
                        <div className="map-find-approx">placed by village or parish</div>
                      )}
                      {pt?.origin === 3 && (
                        <div className="map-find-approx">placed by town or site</div>
                      )}
                    </div>
                  </Link>
                </li>
              );
            })}
            {endIdx < sidebarItems.length - 1 && (
              <li
                aria-hidden="true"
                style={{ height: Math.max(0, totalHeight - (endIdx + 1) * ROW_HEIGHT) }}
              />
            )}
            {!activeSpot && !showMissing && missingInscriptions.length > 0 && (
              <li className="map-missing-note">
                {missingInscriptions.length === 1
                  ? "1 find is not on the map, because we don't know exactly where it was found."
                  : `${missingInscriptions.length.toLocaleString("en-US")} finds are not on the map, because we don't know exactly where they were found.`}{" "}
                <button
                  type="button"
                  className="map-missing-link"
                  onClick={() => {
                    setSelectedSpotKey(null);
                    setShowMissing(true);
                  }}
                >
                  See the list
                </button>
              </li>
            )}
          </ul>
        </aside>
      </div>

      <p className="map-credits">
        Places:{" "}
        <a
          href="https://www.uu.se/institution/nordiska-sprak/forskning/projekt/samnordisk-runtextdatabas"
          target="_blank"
          rel="noreferrer"
        >
          Rundata
        </a>
        ,{" "}
        <a href="https://www.wikidata.org/" target="_blank" rel="noreferrer">
          Wikidata
        </a>
        , and{" "}
        <a href="https://zenodo.org/records/17531311" target="_blank" rel="noreferrer">
          RuneS
        </a>
        . Land and lakes:{" "}
        <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">
          Natural Earth
        </a>
        .
      </p>
    </div>
  );
}
