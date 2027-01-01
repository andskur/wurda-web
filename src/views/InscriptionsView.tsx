import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useNavigationType } from "react-router-dom";

import {
  CompactSourceLine,
  inscriptionSourcesToCompactItems,
} from "../components/CompactSourceLine";
import { ErrorBanner } from "../components/ErrorBanner";
import { InscriptionThumb } from "../components/InscriptionThumb";
import { InscriptionListSkeleton } from "../components/PageSkeleton";
import { useInscriptions } from "../context/InscriptionsContext";
import { useWurda } from "../context/WurdaContext";
import {
  ageDefinition,
  buildInscriptionsScopeKey,
  countSelectedFilterTags,
  formatInscriptionsCount,
  formatInscriptionsEmptyMessage,
  formatNarrowRowMeta,
  type FacetGroupKey,
} from "../lib/inscriptionsFilter";
import {
  mainRegionLabel,
  materialGroupLabel,
  moreFilterLabel,
  objectGroupLabel,
  runeFilterLabel,
} from "../lib/inscriptionsFacets";
import { defaultThumbKindFor, useDefaultThumbs } from "../lib/defaultThumbs";
import {
  formatDatingEn,
  formatNoRunesReason,
  formatSummaryFindPlace,
  inscriptionHref,
} from "../lib/inscriptionsFormat";
import { getHistoryKey } from "../lib/historyScroll";
import { loadMapMeta, peekMapMeta } from "../lib/mapData";
import { usePhotoListState } from "../lib/usePhotoList";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import {
  BinaryIndexedTree,
  computeVisibleRange,
  type VisibleRange,
} from "../lib/wordVirtualizer";
import "../styles/inscriptions.css";
import "../styles/inscriptions-filters.css";
import type { InscriptionSummary } from "../wasm/pkg/web/types";

const LazyInscriptionsMapPane = lazy(() => import("../components/InscriptionsMapPane"));
const LazyInscriptionsFilterSheet = lazy(() => import("../components/InscriptionsFilterSheet"));

interface MapMetaState {
  available: boolean;
  checked: boolean;
}

type SortMode = "signature" | "dating";

const ESTIMATED_ROW_HEIGHT_DESKTOP = 68;
const ESTIMATED_ROW_HEIGHT_MOBILE = 96;
const OVERSCAN_BEFORE = 12;
const OVERSCAN_AFTER = 20;
const SCROLL_STORE_PREFIX = "wurda.inscriptions.scroll.";

interface SavedInscriptionsScroll {
  scopeKey: string;
  scrollTop: number;
  anchorId: string | null;
  anchorTop: number;
}

function readSavedScroll(key: string): SavedInscriptionsScroll | null {
  try {
    const raw = sessionStorage.getItem(SCROLL_STORE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedInscriptionsScroll;
    if (typeof parsed.scrollTop !== "number" || typeof parsed.scopeKey !== "string") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeSavedScroll(key: string, value: SavedInscriptionsScroll): void {
  try {
    sessionStorage.setItem(SCROLL_STORE_PREFIX + key, JSON.stringify(value));
  } catch {
    // Ignore quota errors.
  }
}

const NATURAL_COLLATOR = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function compareByDating(a: InscriptionSummary, b: InscriptionSummary): number {
  const ay = a.dating.year_from ?? a.dating.year_to ?? Number.POSITIVE_INFINITY;
  const by = b.dating.year_from ?? b.dating.year_to ?? Number.POSITIVE_INFINITY;
  if (ay !== by) return ay - by;
  const ay2 = a.dating.year_to ?? a.dating.year_from ?? Number.POSITIVE_INFINITY;
  const by2 = b.dating.year_to ?? b.dating.year_from ?? Number.POSITIVE_INFINITY;
  if (ay2 !== by2) return ay2 - by2;
  return NATURAL_COLLATOR.compare(a.signum, b.signum);
}

function formatRowPlace(ins: InscriptionSummary): string {
  const place = formatSummaryFindPlace(ins.signum, ins.find_place);
  if (place) return place;
  if (ins.find_place.unknown_provenance) return "Unknown find place";
  return "-";
}

function isNarrowViewport(): boolean {
  return typeof window !== "undefined" && window.innerWidth <= 600;
}

export function InscriptionsView() {
  usePageTitle(formatPageTitle("Inscriptions"));
  const location = useLocation();
  const navigationType = useNavigationType();
  const { status, meta, retry } = useWurda();
  const {
    data,
    loading,
    isAgeLoading,
    error,
    hasPack,
    optionalInscriptionsAvailable,
    optionalInscriptionsLoaded,
    optionalDownloadSizeBytes,
    facetsReady,
    facetsLoading,
    filters,
    age,
    region,
    viewMode,
    wordFilter,
    activeWordFilter,
    wordFilterLoading,
    ageCounts,
    facetCounts,
    filteredInscriptions,
    nonAgeMatches,
    totalInscriptionsCount,
    selectAge,
    selectViewMode,
    selectWordFilter,
    toggleFilter,
    removeFilter,
    clearAllFilters,
    setSearchQuery,
  } = useInscriptions();

  const [mapMeta, setMapMeta] = useState<MapMetaState>(() => {
    const cached = peekMapMeta();
    if (cached === undefined) {
      return { available: false, checked: false };
    }
    return {
      available: Boolean(cached && cached.format_version === 1 && cached.count > 0),
      checked: true,
    };
  });
  const filtersBtnRef = useRef<HTMLButtonElement | null>(null);

  // Check only the tiny /map/meta.json file (with no-cache) when visiting /inscriptions (never on /).
  useEffect(() => {
    let active = true;
    loadMapMeta()
      .then((meta) => {
        if (!active) return;
        setMapMeta({
          available: Boolean(meta && meta.format_version === 1 && meta.count > 0),
          checked: true,
        });
      })
      .catch(() => {
        if (active) setMapMeta({ available: false, checked: true });
      });
    return () => {
      active = false;
    };
  }, []);

  const effectiveViewMode = mapMeta.available ? viewMode : "list";
  const query = filters.q;

  const [sort, setSort] = useState<SortMode>("signature");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [widthBucket, setWidthBucket] = useState<boolean>(() => isNarrowViewport());
  const [layoutTick, setLayoutTick] = useState(0);
  const [hasMoreBelow, setHasMoreBelow] = useState(false);
  const { photoList, ready: photoListReady } = usePhotoListState();
  const { thumbs: defaultThumbs, ready: thumbsReady } = useDefaultThumbs(true);
  const thumbReady = photoListReady && thumbsReady;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const restoringPopRef = useRef(false);
  const restoredPopKeyRef = useRef<string | null>(null);
  const pinnedToBottomRef = useRef(false);
  const lastResetScopeKeyRef = useRef<string | null>(null);

  const filtered = useMemo(() => {
    const sorted = [...filteredInscriptions];
    if (sort === "dating") {
      sorted.sort(compareByDating);
    } else {
      sorted.sort((a, b) => NATURAL_COLLATOR.compare(a.signum, b.signum));
    }
    return sorted;
  }, [filteredInscriptions, sort]);

  const filterScopeKey = useMemo(
    () =>
      [
        filters.regions.join(","),
        filters.objects.join(","),
        filters.materials.join(","),
        filters.runes.join(","),
        filters.more.join(","),
      ].join("|"),
    [filters.regions, filters.objects, filters.materials, filters.runes, filters.more],
  );

  const activeTags = useMemo(() => {
    const tags: Array<{ group: FacetGroupKey; value: string; label: string }> = [];
    for (const v of filters.regions) {
      const slash = v.indexOf("/");
      let label: string;
      if (slash > 0) {
        const main = v.slice(0, slash);
        const found = facetCounts.subregionsByMain[main]?.find((s) => s.key === v);
        label = found?.label ?? v.slice(slash + 1);
      } else {
        label = mainRegionLabel(v);
      }
      tags.push({ group: "region", value: v, label });
    }
    for (const v of filters.objects) tags.push({ group: "object", value: v, label: objectGroupLabel(v) });
    for (const v of filters.materials) tags.push({ group: "material", value: v, label: materialGroupLabel(v) });
    for (const v of filters.runes) tags.push({ group: "runes", value: v, label: runeFilterLabel(v) });
    for (const v of filters.more) tags.push({ group: "more", value: v, label: moreFilterLabel(v) });
    return tags;
  }, [filters.regions, filters.objects, filters.materials, filters.runes, filters.more, facetCounts.subregionsByMain]);

  const selectedFilterTagCount = countSelectedFilterTags(filters);
  const trimmedQuery = query.trim();
  const totalTagCount = activeTags.length + (wordFilter ? 1 : 0);
  const hasVisibleMobileTags = totalTagCount > 0 || Boolean(trimmedQuery);
  const hasCountLine = Boolean(data && !isAgeLoading && !wordFilterLoading);
  const hasMobileFooterContent = hasVisibleMobileTags || hasCountLine;
  const hasAnyNonAgeFilter = Boolean(trimmedQuery || totalTagCount > 0);
  const withPhotoOnly = filters.more.includes("photo");

  // Key the row-height Fenwick tree by row IDs only so newly loaded optional
  // collections updating attests_count do not reset measured row heights or
  // shift scrollTop for unchanged rows.
  const filteredSig = useMemo(
    () => filtered.map((ins) => ins.id).join("|"),
    [filtered],
  );
  const filteredCount = filtered.length;

  const indexById = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < filtered.length; i += 1) {
      map.set(filtered[i].id, i);
    }
    return map;
  }, [filtered]);

  const scopeKey = buildInscriptionsScopeKey({
    age,
    region: filters.regions.join(","),
    query,
    objectType: filters.objects.join(","),
    sort,
    onlyAttesting: filters.more.includes("word"),
    withPhoto: withPhotoOnly,
    wordFilter,
    facetsKey: filterScopeKey,
  });
  const fallbackScrollKey = `latest:${scopeKey}`;

  const bit = useMemo(() => {
    void filteredSig;
    const est = widthBucket ? ESTIMATED_ROW_HEIGHT_MOBILE : ESTIMATED_ROW_HEIGHT_DESKTOP;
    const heights = new Float64Array(filteredCount);
    heights.fill(est);
    return new BinaryIndexedTree(heights);
  }, [filteredSig, filteredCount, widthBucket]);
  const measuredRef = useRef<{ bit: BinaryIndexedTree; flags: Uint8Array } | null>(null);

  const [visibleRange, setVisibleRange] = useState<VisibleRange>({
    startIndex: 0,
    endIndex: 40,
  });

  const effectiveRange = useMemo<VisibleRange>(() => {
    if (filtered.length === 0) return { startIndex: 0, endIndex: -1 };
    const maxIdx = filtered.length - 1;
    const start = Math.max(0, Math.min(maxIdx, visibleRange.startIndex));
    const end = Math.max(start, Math.min(maxIdx, visibleRange.endIndex));
    return { startIndex: start, endIndex: end };
  }, [filtered.length, visibleRange]);

  const updateVisibleRange = useCallback(
    (scrollTopOverride?: number) => {
      const el = viewportRef.current;
      const scrollTop = Math.max(0, scrollTopOverride ?? el?.scrollTop ?? 0);
      const viewHeight =
        el && el.clientHeight > 0
          ? el.clientHeight
          : typeof window !== "undefined"
            ? window.innerHeight
            : 700;
      const next = computeVisibleRange(
        bit,
        filtered.length,
        scrollTop,
        viewHeight,
        OVERSCAN_BEFORE,
        OVERSCAN_AFTER,
      );
      setVisibleRange((prev) =>
        prev.startIndex === next.startIndex && prev.endIndex === next.endIndex ? prev : next,
      );
      if (el) {
        setHasMoreBelow(el.scrollTop + el.clientHeight < el.scrollHeight - 2);
      }
    },
    [bit, filtered.length],
  );

  const locationKey = getHistoryKey(location.key) || location.key;
  const saveScrollState = (anchorId: string | null = null, anchorTop = 0) => {
    const el = viewportRef.current;
    const scrollTop = el?.scrollTop ?? 0;
    const theadHeight =
      el?.querySelector("thead")?.getBoundingClientRect().height ?? 0;
    let resolvedId = anchorId;
    let resolvedTop = anchorTop;
    if (!resolvedId && el && filtered.length > 0) {
      const idx = bit.findIndexForOffset(Math.max(0, scrollTop + theadHeight));
      const row = filtered[idx];
      if (row) {
        resolvedId = row.id;
        resolvedTop = bit.prefixSum(idx) + theadHeight - scrollTop;
      }
    }
    const payload: SavedInscriptionsScroll = {
      scopeKey,
      scrollTop,
      anchorId: resolvedId,
      anchorTop: resolvedTop,
    };
    writeSavedScroll(locationKey, payload);
    writeSavedScroll(fallbackScrollKey, payload);
  };
  const saveScrollStateRef = useRef(saveScrollState);
  useLayoutEffect(() => {
    saveScrollStateRef.current = saveScrollState;
  });

  // Measure rendered rows for variable rune-wrapping heights.
  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el || filtered.length === 0) return;
    const rows = el.querySelectorAll<HTMLElement>("[data-vindex]");
    let changed = false;
    let aboveDelta = 0;

    if (measuredRef.current?.bit !== bit) {
      measuredRef.current = { bit, flags: new Uint8Array(bit.length) };
    }
    const flags = measuredRef.current.flags;

    for (const row of rows) {
      const raw = row.getAttribute("data-vindex");
      if (raw === null) continue;
      const idx = Number(raw);
      if (!Number.isInteger(idx) || idx < 0 || idx >= bit.length) continue;
      const h = row.getBoundingClientRect().height;
      if (h <= 0) continue;
      const wasMeasured = flags[idx] === 1;
      flags[idx] = 1;
      const prev = bit.get(idx);
      if (Math.abs(h - prev) <= 0.5) continue;
      const delta = bit.set(idx, h);
      if (delta !== 0) {
        changed = true;
        if (!wasMeasured && !restoringPopRef.current && bit.prefixSum(idx) + prev <= el.scrollTop) {
          aboveDelta += delta;
        }
      }
    }

    if (changed) {
      if (pinnedToBottomRef.current) {
        el.scrollTop = Math.max(0, el.scrollHeight - el.clientHeight);
      } else if (Math.abs(aboveDelta) > 0.5) {
        el.scrollTop += aboveDelta;
      }
      setLayoutTick((t) => t + 1);
    }
    setHasMoreBelow(el.scrollTop + el.clientHeight < el.scrollHeight - 2);
  }, [effectiveRange, bit, filtered.length]);

  // Watch resize / narrow breakpoint.
  useEffect(() => {
    const onResize = () => {
      const narrow = isNarrowViewport();
      setWidthBucket((prev) => (prev === narrow ? prev : narrow));
      updateVisibleRange();
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [updateVisibleRange]);

  // Reset scroll position to top only when scopeKey (age, region, query, objectType, sort, toggle)
  // actually changes, never on resize or data refetch.
  useEffect(() => {
    if (lastResetScopeKeyRef.current === null) {
      lastResetScopeKeyRef.current = scopeKey;
      return;
    }
    if (lastResetScopeKeyRef.current === scopeKey) return;
    lastResetScopeKeyRef.current = scopeKey;
    pinnedToBottomRef.current = false;
    if (navigationType === "POP" && restoringPopRef.current) return;
    const el = viewportRef.current;
    if (el) {
      el.scrollTop = 0;
    }
    setVisibleRange({ startIndex: 0, endIndex: 40 });
  }, [scopeKey, navigationType]);

  // Restore scroll row on browser Back navigation.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || filtered.length === 0) return;
    if (navigationType !== "POP") {
      restoredPopKeyRef.current = null;
      return;
    }
    const popId = `${locationKey}|${scopeKey}`;
    if (restoredPopKeyRef.current === popId) return;

    const saved = readSavedScroll(locationKey) ?? readSavedScroll(fallbackScrollKey);
    restoredPopKeyRef.current = popId;
    if (!saved || saved.scopeKey !== scopeKey) return;

    restoringPopRef.current = true;
    const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
    let targetTop = Math.min(maxTop, Math.max(0, saved.scrollTop));
    if (saved.anchorId) {
      const idx = indexById.get(saved.anchorId);
      if (idx !== undefined) {
        const theadHeight =
          el.querySelector("thead")?.getBoundingClientRect().height ?? 0;
        targetTop = Math.min(
          Math.max(0, bit.total() + theadHeight - el.clientHeight),
          Math.max(0, bit.prefixSum(idx) + theadHeight - saved.anchorTop),
        );
      }
    }
    let lastAppliedTop = el.scrollTop;
    let inWrite = false;
    const writeScrollTop = (nextTop: number) => {
      inWrite = true;
      el.scrollTop = nextTop;
      lastAppliedTop = el.scrollTop;
      inWrite = false;
    };
    updateVisibleRange(targetTop);
    writeScrollTop(targetTop);

    const MAX_ALIGN_FRAMES = 60;
    let cancelled = false;
    let rafId = 0;
    let frames = 0;
    let stableFrames = 0;
    let clampedFrames = 0;
    let resizeObserver: ResizeObserver | null = null;
    let mutationObserver: MutationObserver | null = null;

    const onUserScroll = () => {
      if (!inWrite && Math.abs(el.scrollTop - lastAppliedTop) > 2) {
        finish();
      }
    };

    const finish = () => {
      if (cancelled) return;
      cancelled = true;
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      resizeObserver?.disconnect();
      resizeObserver = null;
      mutationObserver?.disconnect();
      mutationObserver = null;
      el.removeEventListener("scroll", onUserScroll);
      el.removeEventListener("wheel", finish);
      el.removeEventListener("touchstart", finish);
      el.removeEventListener("pointerdown", finish);
      el.removeEventListener("keydown", finish);
      window.removeEventListener("wheel", finish);
      window.removeEventListener("touchstart", finish);
      window.removeEventListener("pointerdown", finish);
      window.removeEventListener("keydown", finish);
      restoringPopRef.current = false;
    };

    const align = () => {
      if (cancelled) return;
      frames += 1;
      if (frames > MAX_ALIGN_FRAMES) {
        finish();
        return;
      }
      const c = viewportRef.current;
      if (!c) {
        finish();
        return;
      }
      const curMaxTop = Math.max(0, c.scrollHeight - c.clientHeight);
      if (!saved.anchorId) {
        const clamped = Math.min(curMaxTop, Math.max(0, saved.scrollTop));
        writeScrollTop(clamped);
        if (Math.abs(c.scrollTop - saved.scrollTop) <= 1 || Math.abs(c.scrollTop - curMaxTop) <= 1) {
          stableFrames += 1;
          if (stableFrames >= 2) {
            finish();
            return;
          }
        } else {
          stableFrames = 0;
        }
        scheduleAlign();
        return;
      }

      const idx = indexById.get(saved.anchorId);
      if (idx === undefined) {
        finish();
        return;
      }
      const rowEl = c.querySelector<HTMLElement>(`[data-vindex="${idx}"]`);
      if (rowEl) {
        const drift =
          rowEl.getBoundingClientRect().top -
          c.getBoundingClientRect().top -
          saved.anchorTop;
        if (Math.abs(drift) > 0.5) {
          const desired = Math.max(0, c.scrollTop + drift);
          const nextTop = Math.min(curMaxTop, desired);
          writeScrollTop(nextTop);
          updateVisibleRange(nextTop);
          if (desired >= curMaxTop - 0.5 && Math.abs(c.scrollTop - curMaxTop) <= 1) {
            clampedFrames += 1;
            if (clampedFrames >= 2) {
              finish();
              return;
            }
          } else {
            clampedFrames = 0;
          }
          stableFrames = 0;
          scheduleAlign();
          return;
        }
        clampedFrames = 0;
        stableFrames += 1;
        if (stableFrames >= 2) {
          finish();
          return;
        }
      } else {
        const theadHeight =
          c.querySelector("thead")?.getBoundingClientRect().height ?? 0;
        const estTop = Math.min(
          Math.max(0, bit.total() + theadHeight - c.clientHeight),
          Math.max(0, bit.prefixSum(idx) + theadHeight - saved.anchorTop),
        );
        writeScrollTop(estTop);
        updateVisibleRange(estTop);
        stableFrames = 0;
      }
      scheduleAlign();
    };

    const scheduleAlign = () => {
      if (cancelled || rafId !== 0) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        align();
      });
    };

    el.addEventListener("scroll", onUserScroll, { passive: true });
    el.addEventListener("wheel", finish, { passive: true });
    el.addEventListener("touchstart", finish, { passive: true });
    el.addEventListener("pointerdown", finish, { passive: true });
    el.addEventListener("keydown", finish, { passive: true });
    window.addEventListener("wheel", finish, { passive: true });
    window.addEventListener("touchstart", finish, { passive: true });
    window.addEventListener("pointerdown", finish, { passive: true });
    window.addEventListener("keydown", finish, { passive: true });

    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(scheduleAlign);
      resizeObserver.observe(el);
      if (el.firstElementChild) resizeObserver.observe(el.firstElementChild);
    }
    if (typeof MutationObserver !== "undefined") {
      mutationObserver = new MutationObserver(scheduleAlign);
      mutationObserver.observe(el, { childList: true, subtree: true });
    }

    scheduleAlign();
    return finish;
  }, [
    filtered.length,
    navigationType,
    locationKey,
    scopeKey,
    fallbackScrollKey,
    indexById,
    bit,
    updateVisibleRange,
  ]);

  // Listen to inner scroll container and clear pin-to-bottom on any user scroll away from bottom.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || filtered.length === 0) return;
    let rafId = 0;
    const unpin = () => {
      pinnedToBottomRef.current = false;
    };
    const onScroll = () => {
      if (el.scrollTop + el.clientHeight < el.scrollHeight - 4) {
        pinnedToBottomRef.current = false;
      }
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        updateVisibleRange();
        if (!restoringPopRef.current) {
          saveScrollStateRef.current();
        }
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", unpin, { passive: true });
    el.addEventListener("touchstart", unpin, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", unpin);
      el.removeEventListener("touchstart", unpin);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, [filtered.length, updateVisibleRange]);

  const { topSpacerPx, bottomSpacerPx, visibleRows } = useMemo(() => {
    void layoutTick;
    if (filtered.length === 0 || effectiveRange.endIndex < effectiveRange.startIndex) {
      return { topSpacerPx: 0, bottomSpacerPx: 0, visibleRows: [] as Array<{ ins: InscriptionSummary; index: number }> };
    }
    const topPx = bit.prefixSum(effectiveRange.startIndex);
    const bottomPx = Math.max(0, bit.total() - bit.prefixSum(effectiveRange.endIndex + 1));
    const slice: Array<{ ins: InscriptionSummary; index: number }> = [];
    for (let i = effectiveRange.startIndex; i <= effectiveRange.endIndex; i += 1) {
      slice.push({ ins: filtered[i], index: i });
    }
    return { topSpacerPx: topPx, bottomSpacerPx: bottomPx, visibleRows: slice };
  }, [filtered, effectiveRange, bit, layoutTick]);

  const visibleSources = useMemo(() => {
    if (!data) return [];
    const perRow = filtered
      .map((ins) => ins.source)
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
    if (perRow.length > 0) return perRow;
    if (filtered.length === 0) return [];
    return data.sources ?? (data.source ? [data.source] : []);
  }, [data, filtered]);

  const deferredOptionalPacks =
    meta?.packMeta.optionalPacks?.non?.deferredInscriptionsPacks ?? [];
  const hasNorthAtlantic =
    Boolean(data?.inscriptions.some((ins) => ins.corpus === "medieval")) ||
    deferredOptionalPacks.some((pack) => pack.corpus === "medieval");
  const hasOldEnglish = Boolean(data?.inscriptions.some((ins) => ins.corpus === "old-english"));
  const hasMedieval =
    hasNorthAtlantic ||
    Boolean(data?.inscriptions.some((ins) => ins.corpus === "gotland-medieval")) ||
    deferredOptionalPacks.some(
      (pack) => pack.corpus === "medieval" || pack.corpus === "gotland-medieval",
    );
  const ageLabel = ageDefinition(age).label;
  const ageTotal = ageCounts[age];
  const countDisplay = formatInscriptionsCount({
    filteredCount: filtered.length,
    scopedCount: ageTotal,
    totalCount: totalInscriptionsCount,
    age,
    region: facetsReady ? "all" : region,
    hasActiveFilter: hasAnyNonAgeFilter,
  });

  const activeMobileFilterCount = selectedFilterTagCount + (wordFilter ? 1 : 0) + (trimmedQuery ? 1 : 0);

  if (status === "ready" && (!hasPack || error?.code === "not_available")) {
    return (
      <div className="inscriptions-page">
        <header className="inscriptions-header">
          <h1 className="page-title inscriptions-title">Inscriptions</h1>
          <p className="inscriptions-sub">
            Browse early runic inscriptions from Scandinavia, Germany, and neighbouring regions.
          </p>
        </header>
        <section className="card" aria-label="Inscriptions pack not loaded">
          <h2 className="section-heading">Inscriptions unavailable</h2>
          <p className="inscriptions-empty-copy">
            {meta?.inscriptionsWarning ??
              "The inscriptions data is not available right now, so inscription browsing and dictionary attestations cannot be shown."}
          </p>
          {import.meta.env.DEV && (
            <p className="inscriptions-empty-copy inscriptions-dev-copy">
              Developer note: run <code>npm run fetch-pack</code> to download the signed inscriptions
              releases and their <code>.minisig</code> files.
            </p>
          )}
          <div className="error-actions">
            <button type="button" className="btn-primary error-retry-btn" onClick={retry}>
              Try again
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div
      className={[
        "inscriptions-page",
        hasVisibleMobileTags ? "inscriptions-has-tags" : "",
        hasMobileFooterContent ? "inscriptions-has-footer" : "",
        effectiveViewMode === "map" ? "inscriptions-map-active" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <header className="inscriptions-header">
        <div className="inscriptions-header-top">
          <h1 className="page-title inscriptions-title">Inscriptions</h1>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {mapMeta.available && (
              <div className="map-view-switch" role="group" aria-label="Inscriptions view">
                <button
                  type="button"
                  className="map-view-switch-btn"
                  aria-pressed={effectiveViewMode === "list"}
                  onClick={() => selectViewMode("list")}
                >
                  List
                </button>
                <button
                  type="button"
                  className="map-view-switch-btn"
                  aria-pressed={effectiveViewMode === "map"}
                  onClick={() => selectViewMode("map")}
                >
                  Map
                </button>
              </div>
            )}
            {facetsReady && (
              <button
                ref={filtersBtnRef}
                type="button"
                className="btn-secondary inscriptions-mobile-filters-btn"
                aria-expanded={mobileFiltersOpen}
                onClick={() => setMobileFiltersOpen(true)}
              >
                {activeMobileFilterCount > 0 ? `Filters (${activeMobileFilterCount})` : "Filters"}
              </button>
            )}
          </div>
        </div>
        <p className="inscriptions-sub">
          {age === "anglo-saxon"
            ? "Browse Anglo-Saxon runic finds from Old English inscriptions."
            : age === "early"
              ? "Browse early runic inscriptions from Scandinavia, Germany, and neighbouring regions."
              : age === "viking"
                ? `Browse Viking Age runic inscriptions from Scandinavia${hasNorthAtlantic ? ", the North Atlantic," : ""} and neighbouring regions.`
                : age === "medieval"
                  ? `Browse medieval runic inscriptions from Scandinavia${hasNorthAtlantic ? ", the North Atlantic," : ""} and neighbouring regions.`
                  : `Browse ${hasMedieval ? "early, Viking Age, and medieval" : "early and Viking Age"} runic inscriptions from Scandinavia, ${hasNorthAtlantic ? "the North Atlantic, " : ""}Germany, and neighbouring regions${hasOldEnglish ? ", and Anglo-Saxon runes" : ""}.`}
        </p>
      </header>

      {error && error.code !== "not_available" && (
        <ErrorBanner code={error.code} message={error.message} />
      )}

      <section className="card inscriptions-controls" aria-label="Filter inscriptions">
        <div className="inscriptions-filter-row">
          <label className="inscriptions-field inscriptions-field-grow">
            <span className="sr-only">Search inscriptions</span>
            <input
              type="search"
              className="inscriptions-input"
              placeholder="Signature, find place, object, or province"
              value={query}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </label>

          {effectiveViewMode === "list" && (
            <label className="inscriptions-field">
              <span className="sr-only">Sort</span>
              <select
                className="inscriptions-select"
                aria-label="Sort"
                value={sort}
                onChange={(e) => setSort(e.target.value as SortMode)}
              >
                <option value="signature">Signature</option>
                <option value="dating">Dating (oldest first)</option>
              </select>
            </label>
          )}
        </div>

        {hasMobileFooterContent && (
          <div className="inscriptions-filter-footer">
            {hasVisibleMobileTags && (
              <div className="inscriptions-tags-row inscriptions-tags-scroll">
                {trimmedQuery && (
                  <span className="filter-tag inscriptions-search-tag">
                    <span>
                      Search: <strong>{trimmedQuery}</strong>
                    </span>
                    <button
                      type="button"
                      className="filter-tag-btn"
                      aria-label={`Clear search ${trimmedQuery}`}
                      onClick={() => setSearchQuery("")}
                    >
                      ×
                    </button>
                  </span>
                )}
                {wordFilter && (
                  <span className="filter-tag inscriptions-word-tag">
                    <span>
                      Word: <strong>{activeWordFilter?.label ?? wordFilter}</strong>
                    </span>
                    <button
                      type="button"
                      className="filter-tag-btn inscriptions-word-tag-remove"
                      aria-label={`Remove word filter ${activeWordFilter?.label ?? wordFilter}`}
                      onClick={() => selectWordFilter(null)}
                    >
                      ×
                    </button>
                  </span>
                )}
                {activeTags.map((tag) => (
                  <span key={`${tag.group}:${tag.value}`} className="filter-tag">
                    <span>{tag.label}</span>
                    <button
                      type="button"
                      className="filter-tag-btn"
                      aria-label={`Remove ${tag.label}`}
                      onClick={() => removeFilter(tag.group, tag.value)}
                    >
                      ×
                    </button>
                  </span>
                ))}
                {activeTags.length >= 2 && (
                  <button
                    type="button"
                    className="filter-clear-link"
                    onClick={() => clearAllFilters(false)}
                  >
                    Clear all
                  </button>
                )}
              </div>
            )}
            {hasCountLine && (
              <>
                <span className="inscriptions-count" role="status" aria-live="polite">
                  {countDisplay.summary}
                  {countDisplay.showAllCount !== null && (
                    <>
                      {". "}
                      <button
                        type="button"
                        className="inscriptions-show-all-btn"
                        onClick={() => selectAge("all")}
                      >
                        Show all {countDisplay.showAllCount.toLocaleString("en-US")}
                      </button>
                    </>
                  )}
                </span>
                <div className="inscriptions-mobile-count">
                  <span>
                    {countDisplay.summary}
                    {countDisplay.showAllCount !== null ? "." : ""}
                  </span>
                  {countDisplay.showAllCount !== null && (
                    <button
                      type="button"
                      className="inscriptions-show-all-btn"
                      onClick={() => selectAge("all")}
                    >
                      Show all {countDisplay.showAllCount.toLocaleString("en-US")}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {mobileFiltersOpen && facetsReady && (
        <Suspense fallback={null}>
          <LazyInscriptionsFilterSheet
            filters={filters}
            counts={facetCounts}
            resultCount={filtered.length}
            hasAnyFilter={hasAnyNonAgeFilter}
            query={query}
            onQueryChange={setSearchQuery}
            sort={effectiveViewMode === "list" ? sort : undefined}
            onSortChange={effectiveViewMode === "list" ? (s) => setSort(s) : undefined}
            onToggle={toggleFilter}
            onClearAll={() => clearAllFilters(true)}
            onClose={() => {
              setMobileFiltersOpen(false);
              filtersBtnRef.current?.focus();
            }}
          />
        </Suspense>
      )}

      {effectiveViewMode === "map" ? (
        <section className="map-pane" aria-label="Inscriptions map">
          {(status === "loading" || loading || isAgeLoading || wordFilterLoading || facetsLoading) && (
            <InscriptionListSkeleton
              label={
                isAgeLoading
                  ? `Loading ${ageLabel.toLowerCase()} inscriptions…`
                  : "Loading map…"
              }
            />
          )}
          {!isAgeLoading && !facetsLoading && data && (
            <Suspense
              fallback={
                <p className="entry-muted" role="status">
                  Loading map…
                </p>
              }
            >
              <LazyInscriptionsMapPane
                allInscriptions={nonAgeMatches}
                filteredInscriptions={filtered}
                age={age}
                region={region}
                filterScopeKey={filterScopeKey}
                wordFilter={wordFilter}
                wordFitKey={
                  wordFilter
                    ? activeWordFilter
                      ? `${wordFilter}:${activeWordFilter.ids?.size ?? 0}`
                      : `${wordFilter}:loading`
                    : ""
                }
                isAgeLoading={isAgeLoading}
                optionalInscriptionsAvailable={optionalInscriptionsAvailable}
                optionalInscriptionsLoaded={optionalInscriptionsLoaded}
                optionalDownloadSizeBytes={optionalDownloadSizeBytes}
                photoList={photoList}
                defaultThumbs={defaultThumbs}
                thumbReady={thumbReady}
                onSelectAge={selectAge}
              />
            </Suspense>
          )}
        </section>
      ) : (
        <section className="card inscriptions-list-card" aria-label="Inscriptions list">
        {(status === "loading" || loading || isAgeLoading || wordFilterLoading || facetsLoading) && (
          <InscriptionListSkeleton
            label={
              isAgeLoading
                ? `Loading ${ageLabel.toLowerCase()} inscriptions…`
                : "Loading inscriptions…"
            }
          />
        )}

        {!isAgeLoading && !wordFilterLoading && !facetsLoading && data && filtered.length === 0 && (
          <div className="inscriptions-list-status inscriptions-empty-state">
            <p className="inscriptions-muted">{formatInscriptionsEmptyMessage(withPhotoOnly)}</p>
            {hasAnyNonAgeFilter && (
              <button
                type="button"
                className="btn-secondary inscriptions-empty-action"
                onClick={() => clearAllFilters(true)}
              >
                Clear all
              </button>
            )}
          </div>
        )}

        {!isAgeLoading && !wordFilterLoading && !facetsLoading && data && filtered.length > 0 && (
          <div
            ref={viewportRef}
            className={
              hasMoreBelow
                ? "inscriptions-scroll-viewport wurda-scroll scroll-has-more"
                : "inscriptions-scroll-viewport wurda-scroll"
            }
            tabIndex={0}
            role="region"
            aria-label="Inscriptions table"
            onKeyDown={(e) => {
              const el = e.currentTarget;
              if (e.key === "Home") {
                e.preventDefault();
                pinnedToBottomRef.current = false;
                el.scrollTo({ top: 0, behavior: "instant" });
              } else if (e.key === "End") {
                e.preventDefault();
                pinnedToBottomRef.current = true;
                const theadHeight =
                  el.querySelector("thead")?.getBoundingClientRect().height ?? 0;
                const target = Math.max(0, bit.total() + theadHeight - el.clientHeight);
                updateVisibleRange(target);
                el.scrollTo({ top: target, behavior: "instant" });
              } else if (e.key === "PageDown") {
                e.preventDefault();
                pinnedToBottomRef.current = false;
                el.scrollBy({ top: Math.max(120, el.clientHeight * 0.85), behavior: "instant" });
              } else if (e.key === "PageUp") {
                e.preventDefault();
                pinnedToBottomRef.current = false;
                el.scrollBy({ top: -Math.max(120, el.clientHeight * 0.85), behavior: "instant" });
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                pinnedToBottomRef.current = false;
                el.scrollBy({ top: 56, behavior: "instant" });
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                pinnedToBottomRef.current = false;
                el.scrollBy({ top: -56, behavior: "instant" });
              }
            }}
          >
            {widthBucket ? (
              <ul className="inscriptions-narrow-list" aria-label="Inscriptions">
                {topSpacerPx > 0 && (
                  <li
                    className="inscriptions-spacer-row"
                    aria-hidden="true"
                    style={{ height: topSpacerPx }}
                  />
                )}
                {visibleRows.map(({ ins, index }) => {
                  const hasPhoto = Boolean(photoList?.withPhoto.has(ins.id));
                  const hasThumb = Boolean(photoList?.withThumb.has(ins.id));
                  const narrowMeta = formatNarrowRowMeta(
                    ins.object_type_en,
                    formatRowPlace(ins),
                    formatDatingEn(ins.dating.text),
                  );
                  return (
                    <li
                      key={ins.id}
                      data-vindex={index}
                      className="inscriptions-row inscriptions-narrow-row"
                    >
                      <InscriptionThumb
                        inscriptionId={ins.id}
                        hasThumb={hasThumb}
                        defaultKind={defaultThumbKindFor(defaultThumbs, ins.id)}
                        ready={thumbReady}
                        version={photoList?.version}
                        size={56}
                      />
                      <div className="inscription-narrow-body">
                        <div className="inscription-narrow-head">
                          <Link
                            to={inscriptionHref(ins.id)}
                            className="inscription-row-signum"
                            onClick={(e) => {
                              const row = (e.currentTarget as HTMLElement).closest("[data-vindex]");
                              const vp = viewportRef.current;
                              const top =
                                row && vp
                                  ? row.getBoundingClientRect().top - vp.getBoundingClientRect().top
                                  : 0;
                              saveScrollState(ins.id, top);
                            }}
                          >
                            {ins.signum}
                          </Link>
                          {hasPhoto && <span className="sr-only">, has a photo</span>}
                        </div>
                        {narrowMeta && <div className="inscription-narrow-meta">{narrowMeta}</div>}
                        <div
                          className={
                            !ins.runes
                              ? "inscription-narrow-runes inscription-row-no-runes"
                              : ins.rune_variant?.includes("staveless")
                                ? "runes runes-staveless inscription-narrow-runes"
                                : "runes inscription-narrow-runes"
                          }
                        >
                          {ins.runes ?? formatNoRunesReason(ins.runes_reason)}
                        </div>
                      </div>
                    </li>
                  );
                })}
                {bottomSpacerPx > 0 && (
                  <li
                    className="inscriptions-spacer-row"
                    aria-hidden="true"
                    style={{ height: bottomSpacerPx }}
                  />
                )}
              </ul>
            ) : (
              <table
                className="inscriptions-table"
                aria-rowcount={filtered.length + 1}
              >
                <thead>
                  <tr aria-rowindex={1}>
                    <th scope="col" className="inscriptions-thumb-col">
                      <span className="sr-only">Photo</span>
                    </th>
                    <th scope="col">Signature</th>
                    <th scope="col">Find place</th>
                    <th scope="col">Object</th>
                    <th scope="col">Dating</th>
                    <th scope="col">Runes</th>
                    <th scope="col">Words</th>
                  </tr>
                </thead>
                <tbody>
                  {topSpacerPx > 0 && (
                    <tr className="inscriptions-spacer-row" aria-hidden="true">
                      <td colSpan={7} style={{ height: topSpacerPx }} />
                    </tr>
                  )}
                  {visibleRows.map(({ ins, index }) => {
                    const hasPhoto = Boolean(photoList?.withPhoto.has(ins.id));
                    const hasThumb = Boolean(photoList?.withThumb.has(ins.id));
                    return (
                      <tr
                        key={ins.id}
                        data-vindex={index}
                        aria-rowindex={index + 2}
                        className="inscriptions-row"
                      >
                        <td className="inscriptions-thumb-cell">
                          <InscriptionThumb
                            inscriptionId={ins.id}
                            hasThumb={hasThumb}
                            defaultKind={defaultThumbKindFor(defaultThumbs, ins.id)}
                            ready={thumbReady}
                            version={photoList?.version}
                            size={48}
                          />
                        </td>
                        <td>
                          <Link
                            to={inscriptionHref(ins.id)}
                            className="inscription-row-signum"
                            onClick={(e) => {
                              const row = (e.currentTarget as HTMLElement).closest("[data-vindex]");
                              const vp = viewportRef.current;
                              const top =
                                row && vp
                                  ? row.getBoundingClientRect().top - vp.getBoundingClientRect().top
                                  : 0;
                              saveScrollState(ins.id, top);
                            }}
                          >
                            {ins.signum}
                          </Link>
                          {hasPhoto && <span className="sr-only">, has a photo</span>}
                          {ins.title_en && <div className="inscription-row-title">{ins.title_en}</div>}
                        </td>
                        <td>{formatRowPlace(ins)}</td>
                        <td>{ins.object_type_en ?? "-"}</td>
                        <td>{formatDatingEn(ins.dating.text)}</td>
                        <td
                          className={
                            !ins.runes
                              ? "inscription-row-runes inscription-row-no-runes"
                              : ins.rune_variant?.includes("staveless")
                                ? "runes runes-staveless inscription-row-runes"
                                : "runes inscription-row-runes"
                          }
                        >
                          {ins.runes ?? formatNoRunesReason(ins.runes_reason)}
                        </td>
                        <td className="inscription-row-count">{ins.attests_count}</td>
                      </tr>
                    );
                  })}
                  {bottomSpacerPx > 0 && (
                    <tr className="inscriptions-spacer-row" aria-hidden="true">
                      <td colSpan={7} style={{ height: bottomSpacerPx }} />
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        )}

        {!isAgeLoading && data && (
          <div className="inscriptions-list-attribution">
            <p className="print-only-note">
              Printed view shows the currently visible slice of {filtered.length.toLocaleString()}{" "}
              inscriptions. Open the web page to browse all rows.
            </p>
            <CompactSourceLine items={inscriptionSourcesToCompactItems(visibleSources)} />
          </div>
        )}
      </section>
      )}
    </div>
  );
}
