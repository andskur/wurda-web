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
import { useLanguage } from "../context/LanguageContext";
import { useWurda } from "../context/WurdaContext";
import { displayLemma } from "../lib/format";
import { isOptionalLanguage, languageForEntryId } from "../lib/pairings";
import {
  ageDefinition,
  buildInscriptionsScopeKey,
  countActiveMobileFilters,
  formatInscriptionsCount,
  formatInscriptionsEmptyMessage,
  formatNarrowRowMeta,
  matchesAge,
  matchesPhotoFilter,
  matchesRegion,
} from "../lib/inscriptionsFilter";
import {
  formatDatingEn,
  formatNoRunesReason,
  formatSummaryFindPlace,
  inscriptionHref,
  objectTypeGroup,
} from "../lib/inscriptionsFormat";
import { buildAttestsRequest, buildEntryRequest } from "../lib/requests";
import { usePhotoList } from "../lib/usePhotoList";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import {
  BinaryIndexedTree,
  computeVisibleRange,
  type VisibleRange,
} from "../lib/wordVirtualizer";
import "../styles/inscriptions.css";
import type { InscriptionSummary } from "../wasm/pkg/web/types";

const LazyInscriptionsMapPane = lazy(() => import("../components/InscriptionsMapPane"));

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
  const { status, client, meta, inscriptionsRevision, retry } = useWurda();
  const { loadLanguage, packs } = useLanguage();
  const {
    data,
    loading,
    isAgeLoading,
    error,
    hasPack,
    optionalInscriptionsAvailable,
    optionalInscriptionsLoaded,
    optionalDownloadSizeBytes,
    age,
    region,
    viewMode,
    wordFilter,
    totalInscriptionsCount,
    selectAge,
    selectViewMode,
    selectWordFilter,
  } = useInscriptions();

  const [mapMeta, setMapMeta] = useState<MapMetaState>({ available: false, checked: false });
  const [wordState, setWordState] = useState<{
    id: string;
    label: string;
    ids: ReadonlySet<string> | null;
  } | null>(null);

  // Check only the tiny /map/meta.json file when visiting /inscriptions (never on /).
  useEffect(() => {
    let active = true;
    fetch("/map/meta.json")
      .then(async (res) => {
        if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) {
          return { available: false, checked: true };
        }
        const json = (await res.json()) as { format_version?: number; count?: number };
        return {
          available: json.format_version === 1 && typeof json.count === "number" && json.count > 0,
          checked: true,
        };
      })
      .catch(() => ({ available: false, checked: true }))
      .then((next) => {
        if (active) setMapMeta(next);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load attestations for ?word=<entryId> when present.
  const wordLang = wordFilter ? languageForEntryId(wordFilter) : null;
  const wordOptLang = wordLang && isOptionalLanguage(wordLang) ? wordLang : null;
  const wordLangLoaded = wordOptLang ? Boolean(packs[wordOptLang]?.loaded) : true;
  useEffect(() => {
    if (!wordFilter || status !== "ready" || !client) return;
    if (wordOptLang && !wordLangLoaded && packs[wordOptLang]?.state.status === "idle") {
      void loadLanguage(wordOptLang);
      return;
    }
    if (wordOptLang && !wordLangLoaded) return;
    let active = true;
    Promise.all([
      client.entry(buildEntryRequest({ idOrLemma: wordFilter, language: wordLang ?? undefined, withRunes: false })),
      client.attestations(buildAttestsRequest({ idOrLemma: wordFilter, language: wordLang ?? undefined, limit: 5000 })),
    ])
      .then(([entryEnv, attEnv]) => {
        if (!active) return;
        const label =
          entryEnv.ok && "found" in entryEnv.result
            ? displayLemma(entryEnv.result.found.lemma, entryEnv.result.found.label)
            : wordFilter;
        const ids = attEnv.ok
          ? new Set(attEnv.result.attestations.map((a) => a.inscription_id))
          : new Set<string>();
        setWordState({ id: wordFilter, label, ids });
      })
      .catch(() => {
        if (active) setWordState({ id: wordFilter, label: wordFilter, ids: new Set() });
      });
    return () => {
      active = false;
    };
  }, [client, inscriptionsRevision, loadLanguage, packs, status, wordFilter, wordLang, wordOptLang, wordLangLoaded]);

  const activeWordFilter = wordFilter && wordState?.id === wordFilter ? wordState : null;
  const wordFilterLoading = Boolean(wordFilter && (!activeWordFilter || activeWordFilter.ids === null));
  const effectiveViewMode = mapMeta.available ? viewMode : "list";

  const [query, setQuery] = useState("");
  const [objectType, setObjectType] = useState("");
  const [sort, setSort] = useState<SortMode>("signature");
  const [onlyAttesting, setOnlyAttesting] = useState(false);
  const [withPhoto, setWithPhoto] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [widthBucket, setWidthBucket] = useState<boolean>(() => isNarrowViewport());
  const [layoutTick, setLayoutTick] = useState(0);
  const [hasMoreBelow, setHasMoreBelow] = useState(false);
  const photoList = usePhotoList();

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const restoringPopRef = useRef(false);
  const restoredPopKeyRef = useRef<string | null>(null);
  const pinnedToBottomRef = useRef(false);
  const lastResetScopeKeyRef = useRef<string | null>(null);

  const ageAndRegionScoped = useMemo(() => {
    if (!data) return [];
    return data.inscriptions.filter((ins) => matchesAge(ins, age) && matchesRegion(ins, region));
  }, [data, age, region]);

  const objectTypes = useMemo(() => {
    const types = new Set<string>();
    for (const ins of ageAndRegionScoped) {
      if (ins.object_type_en) types.add(objectTypeGroup(ins.object_type_en));
    }
    return Array.from(types).sort((a, b) => NATURAL_COLLATOR.compare(a, b));
  }, [ageAndRegionScoped]);

  const effectiveObjectType =
    objectType && objectTypes.includes(objectType) ? objectType : "";

  const nonAgeMatches = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const photoIds = photoList?.withPhoto ?? null;
    const wordIds = activeWordFilter?.ids ?? null;
    return data.inscriptions.filter((ins) => {
      if (!matchesRegion(ins, region)) return false;
      if (wordFilter && (!wordIds || !wordIds.has(ins.id))) return false;
      if (onlyAttesting && ins.attests_count === 0) return false;
      if (!matchesPhotoFilter(ins, withPhoto, photoIds)) return false;
      if (
        effectiveObjectType &&
        (!ins.object_type_en || objectTypeGroup(ins.object_type_en) !== effectiveObjectType)
      ) {
        return false;
      }
      if (q) {
        const place = formatSummaryFindPlace(ins.signum, ins.find_place).toLowerCase();
        const rawPlace = [
          ins.find_place.place,
          ins.find_place.parish,
          ins.find_place.district,
          ins.find_place.municipality,
          ins.title_en,
          ins.title_de,
          ins.region_label,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        const hay = `${ins.signum} ${place} ${rawPlace} ${ins.transliteration}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, region, wordFilter, activeWordFilter, onlyAttesting, withPhoto, photoList, effectiveObjectType, query]);

  const filtered = useMemo(() => {
    const list = nonAgeMatches.filter((ins) => matchesAge(ins, age));
    const sorted = [...list];
    if (sort === "dating") {
      sorted.sort(compareByDating);
    } else {
      sorted.sort((a, b) => NATURAL_COLLATOR.compare(a.signum, b.signum));
    }
    return sorted;
  }, [nonAgeMatches, age, sort]);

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
    region,
    query,
    objectType: effectiveObjectType,
    sort,
    onlyAttesting,
    withPhoto,
    wordFilter,
  });
  const fallbackScrollKey = `latest:${scopeKey}`;
  const [prevScopeKey, setPrevScopeKey] = useState(scopeKey);
  const scopeChanged = prevScopeKey !== scopeKey;
  if (scopeChanged) {
    setPrevScopeKey(scopeKey);
  }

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

  const saveScrollState = useCallback(
    (anchorId: string | null = null, anchorTop = 0) => {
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
      writeSavedScroll(location.key, payload);
      writeSavedScroll(fallbackScrollKey, payload);
    },
    [bit, filtered, scopeKey, location.key, fallbackScrollKey],
  );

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
    const popId = `${location.key}|${scopeKey}`;
    if (restoredPopKeyRef.current === popId) return;

    const saved = readSavedScroll(location.key) ?? readSavedScroll(fallbackScrollKey);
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
    updateVisibleRange(targetTop);
    el.scrollTop = targetTop;

    const rafId = window.requestAnimationFrame(() => {
      const c = viewportRef.current;
      if (saved.anchorId && c) {
        const idx = indexById.get(saved.anchorId);
        if (idx !== undefined) {
          const rowEl = c.querySelector<HTMLElement>(`[data-vindex="${idx}"]`);
          if (rowEl) {
            const drift =
              rowEl.getBoundingClientRect().top -
              c.getBoundingClientRect().top -
              saved.anchorTop;
            if (Math.abs(drift) > 1) {
              c.scrollTop = Math.max(0, c.scrollTop + drift);
            }
          }
        }
      }
      restoringPopRef.current = false;
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      restoringPopRef.current = false;
    };
  }, [
    filtered.length,
    navigationType,
    location.key,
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
          saveScrollState();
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
  }, [filtered.length, updateVisibleRange, saveScrollState]);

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
  const hasActiveFilter = Boolean(
    query.trim() || effectiveObjectType || onlyAttesting || withPhoto || wordFilter,
  );
  const countDisplay = formatInscriptionsCount({
    filteredCount: filtered.length,
    scopedCount: ageAndRegionScoped.length,
    totalCount: totalInscriptionsCount,
    age,
    region,
    hasActiveFilter,
  });

  const activeMobileFilterCount = countActiveMobileFilters({
    query,
    objectType: effectiveObjectType,
    onlyAttesting,
    withPhoto,
    sort,
    wordFilter,
  });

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
      className={
        mobileFiltersOpen
          ? "inscriptions-page inscriptions-filters-open"
          : "inscriptions-page"
      }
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
            <button
              type="button"
              className="btn-secondary inscriptions-mobile-filters-btn"
              aria-expanded={mobileFiltersOpen}
              onClick={() => setMobileFiltersOpen((open) => !open)}
            >
              {mobileFiltersOpen
                ? "Hide filters"
                : activeMobileFilterCount > 0
                  ? `Filters (${activeMobileFilterCount})`
                  : "Filters"}
            </button>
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
            <span className="inscriptions-field-label">Filter</span>
            <input
              type="search"
              className="inscriptions-input"
              placeholder="Signature, find place, title, or word in reading..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>

          <label className="inscriptions-field">
            <span className="inscriptions-field-label">Object type</span>
            <select
              className="inscriptions-select"
              value={effectiveObjectType}
              onChange={(e) => setObjectType(e.target.value)}
            >
              <option value="">All objects</option>
              {objectTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>

          {effectiveViewMode === "list" && (
            <label className="inscriptions-field">
              <span className="inscriptions-field-label">Sort</span>
              <select
                className="inscriptions-select"
                value={sort}
                onChange={(e) => setSort(e.target.value as SortMode)}
              >
                <option value="signature">Signature</option>
                <option value="dating">Dating (oldest first)</option>
              </select>
            </label>
          )}
        </div>

        <div className="inscriptions-filter-footer">
          <div className="inscriptions-toggles">
            {wordFilter && (
              <span className="inscriptions-word-tag">
                <span>
                  Word: <strong>{activeWordFilter?.label ?? wordFilter}</strong>
                </span>
                <button
                  type="button"
                  className="inscriptions-word-tag-remove"
                  aria-label={`Remove word filter ${activeWordFilter?.label ?? wordFilter}`}
                  onClick={() => selectWordFilter(null)}
                >
                  ×
                </button>
              </span>
            )}
            <label className="inscriptions-toggle">
              <input
                type="checkbox"
                checked={onlyAttesting}
                onChange={(e) => setOnlyAttesting(e.target.checked)}
              />
              <span>Only those that attest a word</span>
            </label>
            <label className="inscriptions-toggle">
              <input
                type="checkbox"
                checked={withPhoto}
                onChange={(e) => setWithPhoto(e.target.checked)}
              />
              <span>With photo</span>
            </label>
          </div>
          {data && !isAgeLoading && !wordFilterLoading && (
            <span className="inscriptions-count" role="status">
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
          )}
        </div>
      </section>

      {data && !isAgeLoading && !wordFilterLoading && (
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
      )}

      {effectiveViewMode === "map" ? (
        <section className="map-pane" aria-label="Inscriptions map">
          {(status === "loading" || loading || isAgeLoading || wordFilterLoading) && (
            <InscriptionListSkeleton
              label={
                isAgeLoading
                  ? `Loading ${ageLabel.toLowerCase()} inscriptions…`
                  : "Loading map…"
              }
            />
          )}
          {!isAgeLoading && data && (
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
                onSelectAge={selectAge}
              />
            </Suspense>
          )}
        </section>
      ) : (
        <section className="card inscriptions-list-card" aria-label="Inscriptions list">
        {(status === "loading" || loading || isAgeLoading || wordFilterLoading) && (
          <InscriptionListSkeleton
            label={
              isAgeLoading
                ? `Loading ${ageLabel.toLowerCase()} inscriptions…`
                : "Loading inscriptions…"
            }
          />
        )}

        {!isAgeLoading && !wordFilterLoading && data && filtered.length === 0 && (
          <div className="inscriptions-list-status inscriptions-empty-state">
            <p className="inscriptions-muted">{formatInscriptionsEmptyMessage(withPhoto)}</p>
            {withPhoto && (
              <button
                type="button"
                className="btn-secondary inscriptions-empty-action"
                onClick={() => setWithPhoto(false)}
              >
                Turn off With photo
              </button>
            )}
          </div>
        )}

        {!isAgeLoading && !wordFilterLoading && data && filtered.length > 0 && (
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
