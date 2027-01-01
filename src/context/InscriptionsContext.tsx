import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";

import {
  loadInscriptionsFacets,
  type InscriptionsFacetsFile,
} from "../lib/inscriptionsFacets";
import {
  ageRequiresOptionalPack,
  buildInscriptionsUrl,
  buildInscriptionsUrlFromFilters,
  countByAge,
  countByRegion,
  evaluateInscriptionsFilters,
  parseFiltersFromSearch,
  prepareInscriptions,
  toggleFacetSelection,
  type AgeId,
  type FacetCountsResult,
  type FacetGroupKey,
  type InscriptionsFilterState,
  type InscriptionsViewMode,
  type RegionId,
} from "../lib/inscriptionsFilter";
import { displayLemma } from "../lib/format";
import { normalizeRoutePath } from "../lib/navigation";
import { isOptionalLanguage, languageForEntryId } from "../lib/pairings";
import { buildAttestsRequest, buildEntryRequest } from "../lib/requests";
import { usePhotoList } from "../lib/usePhotoList";
import type { InscriptionsListResult, InscriptionSummary } from "../wasm/pkg/web/types";
import { useLanguage } from "./LanguageContext";
import { useWurda } from "./WurdaContext";

export interface ActiveWordState {
  id: string;
  label: string;
  ids: ReadonlySet<string> | null;
}

export interface InscriptionsContextValue {
  data: InscriptionsListResult | null;
  loading: boolean;
  isAgeLoading: boolean;
  error: { code: string; message: string } | null;
  hasPack: boolean;
  optionalInscriptionsAvailable: boolean;
  optionalInscriptionsLoaded: boolean;
  optionalDownloadSizeBytes: number | null;
  facets: InscriptionsFacetsFile | null;
  facetsReady: boolean;
  facetsChecked: boolean;
  facetsLoading: boolean;
  filters: InscriptionsFilterState;
  age: AgeId;
  region: RegionId;
  viewMode: InscriptionsViewMode;
  wordFilter: string | null;
  activeWordFilter: ActiveWordState | null;
  wordFilterLoading: boolean;
  ageCounts: Record<AgeId, number>;
  regionCounts: Record<RegionId, number>;
  facetCounts: FacetCountsResult;
  filteredInscriptions: InscriptionSummary[];
  nonAgeMatches: InscriptionSummary[];
  totalInscriptionsCount: number | null;
  openMenuId: string | null;
  setOpenMenuId: (id: string | null) => void;
  selectAge: (nextAge: AgeId) => void;
  selectRegion: (nextRegion: RegionId) => void;
  selectViewMode: (nextView: InscriptionsViewMode) => void;
  selectWordFilter: (nextWord: string | null) => void;
  toggleFilter: (group: FacetGroupKey, value: string) => void;
  removeFilter: (group: FacetGroupKey, value: string) => void;
  clearAllFilters: (includeSearchAndWord?: boolean) => void;
  setSearchQuery: (nextQuery: string) => void;
}

const EMPTY_AGE_COUNTS: Record<AgeId, number> = {
  all: 0,
  early: 0,
  "anglo-saxon": 0,
  viking: 0,
  medieval: 0,
};

const EMPTY_REGION_COUNTS: Record<RegionId, number> = {
  all: 0,
  sweden: 0,
  denmark: 0,
  norway: 0,
  "british-isles": 0,
  "north-atlantic": 0,
  germany: 0,
  other: 0,
};

const EMPTY_FACET_COUNTS: FacetCountsResult = {
  age: EMPTY_AGE_COUNTS,
  region: {},
  subregionsByMain: {},
  object: {},
  material: {},
  runes: {},
  more: {},
};

const EMPTY_FILTERS: InscriptionsFilterState = {
  age: "early",
  regions: [],
  objects: [],
  materials: [],
  runes: [],
  more: [],
  q: "",
  view: "list",
  word: null,
};

const InscriptionsContext = createContext<InscriptionsContextValue>({
  data: null,
  loading: false,
  isAgeLoading: false,
  error: null,
  hasPack: false,
  optionalInscriptionsAvailable: false,
  optionalInscriptionsLoaded: false,
  optionalDownloadSizeBytes: null,
  facets: null,
  facetsReady: false,
  facetsChecked: false,
  facetsLoading: false,
  filters: EMPTY_FILTERS,
  age: "early",
  region: "all",
  viewMode: "list",
  wordFilter: null,
  activeWordFilter: null,
  wordFilterLoading: false,
  ageCounts: EMPTY_AGE_COUNTS,
  regionCounts: EMPTY_REGION_COUNTS,
  facetCounts: EMPTY_FACET_COUNTS,
  filteredInscriptions: [],
  nonAgeMatches: [],
  totalInscriptionsCount: null,
  openMenuId: null,
  setOpenMenuId: () => {},
  selectAge: () => {},
  selectRegion: () => {},
  selectViewMode: () => {},
  selectWordFilter: () => {},
  toggleFilter: () => {},
  removeFilter: () => {},
  clearAllFilters: () => {},
  setSearchQuery: () => {},
});

function isInscriptionsListRoute(pathname: string): boolean {
  return normalizeRoutePath(pathname) === "/inscriptions";
}

function isAnyInscriptionsRoute(pathname: string): boolean {
  const clean = normalizeRoutePath(pathname);
  return clean === "/inscriptions" || clean.startsWith("/inscription/");
}

function isStillOnAgeUrl(expectedAge: AgeId): boolean {
  if (!isInscriptionsListRoute(window.location.pathname)) return false;
  return parseFiltersFromSearch(window.location.search).age === expectedAge;
}

function deriveLegacyRegion(regions: readonly string[]): RegionId {
  if (regions.length !== 1) return "all";
  const main = regions[0].split("/")[0];
  if (main === "sweden" || main === "denmark" || main === "norway" || main === "germany") {
    return main;
  }
  if (main === "britain-and-ireland") return "british-isles";
  if (main === "north-atlantic") return "north-atlantic";
  return "other";
}

export function InscriptionsProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { status, client, meta, inscriptionsRevision, deferredInscriptionsLoading } = useWurda();
  const { oldNorsePack, oldNorseState, loadOldNorse, loadLanguage, packs } = useLanguage();

  const onListRoute = isInscriptionsListRoute(location.pathname);
  const onAnyInscriptionsRoute = isAnyInscriptionsRoute(location.pathname);
  const photoList = usePhotoList();

  const hasPack =
    (meta?.info.inscriptions_packs?.length ?? 0) > 0 || Boolean(meta?.info.inscriptions_pack);
  const loadedPackCount =
    meta?.info.inscriptions_packs?.length ?? (meta?.info.inscriptions_pack ? 1 : 0);

  const optionalInscriptionsAvailable = Boolean(
    meta?.packMeta.optionalPacks?.non?.inscriptionsPacks?.length ||
      meta?.packMeta.optionalPacks?.non?.deferredInscriptionsPacks?.length,
  );
  const optionalInscriptionsLoaded = oldNorsePack.loaded;
  const optionalDownloadSizeBytes = oldNorsePack.sizeBytes;

  const [data, setData] = useState<InscriptionsListResult | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [facetsState, setFacetsState] = useState<{
    file: string;
    data: InscriptionsFacetsFile | null;
  } | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [wordState, setWordState] = useState<ActiveWordState | null>(null);
  const urlFilters = useMemo(
    () => (onListRoute ? parseFiltersFromSearch(location.search) : null),
    [onListRoute, location.search],
  );
  const [rememberedFilters, setRememberedFilters] = useState<InscriptionsFilterState>(() =>
    onListRoute && urlFilters ? urlFilters : EMPTY_FILTERS,
  );
  const [lastSyncedKey, setLastSyncedKey] = useState<string>(() =>
    onListRoute ? `${location.pathname}${location.search}` : "",
  );
  const currentKey = onListRoute ? `${location.pathname}${location.search}` : "";
  if (onListRoute && urlFilters && lastSyncedKey !== currentKey) {
    setLastSyncedKey(currentKey);
    // Preserve trailing spaces while typing when the URL differs only by trim().
    const preservedQ =
      urlFilters.q === rememberedFilters.q.trim() && rememberedFilters.q !== urlFilters.q
        ? rememberedFilters.q
        : urlFilters.q;
    setRememberedFilters({ ...urlFilters, q: preservedQ });
  }
  const filters: InscriptionsFilterState = rememberedFilters;

  // Close any open filter menu when leaving /inscriptions.
  const [prevOnList, setPrevOnList] = useState(onListRoute);
  if (prevOnList !== onListRoute) {
    setPrevOnList(onListRoute);
    if (!onListRoute && openMenuId !== null) {
      setOpenMenuId(null);
    }
  }

  // Lazy-load the inscriptions list only when visiting an inscriptions route.
  useEffect(() => {
    if (!onAnyInscriptionsRoute) return;
    if (status !== "ready" || !client || !hasPack) return;
    let active = true;
    client
      .inscriptions()
      .then((env) => {
        if (!active) return;
        if (!env.ok) {
          setError(env.error);
          return;
        }
        setError(null);
        setData(env.result);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError({
          code: "worker_error",
          message: err instanceof Error ? err.message : String(err),
        });
      });
    return () => {
      active = false;
    };
  }, [onAnyInscriptionsRoute, status, client, hasPack, loadedPackCount, inscriptionsRevision]);

  // Lazy-load the compact facets file only on /inscriptions.
  const facetsFile = meta?.packMeta.inscriptionsFacets ?? null;
  useEffect(() => {
    if (!onListRoute || !facetsFile) return;
    let active = true;
    loadInscriptionsFacets(facetsFile).then((loaded) => {
      if (!active) return;
      setFacetsState({ file: facetsFile, data: loaded });
    });
    return () => {
      active = false;
    };
  }, [onListRoute, facetsFile]);

  const facets = facetsFile && facetsState?.file === facetsFile ? facetsState.data : null;
  const facetsChecked = !facetsFile || facetsState?.file === facetsFile;

  // Load attestations for ?word=<entryId> when present.
  const wordFilter = filters.word;
  const wordLang = wordFilter ? languageForEntryId(wordFilter) : null;
  const wordOptLang = wordLang && isOptionalLanguage(wordLang) ? wordLang : null;
  const wordLangLoaded = wordOptLang ? Boolean(packs[wordOptLang]?.loaded) : true;
  useEffect(() => {
    if (!onListRoute || !wordFilter || status !== "ready" || !client) return;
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
  }, [onListRoute, client, inscriptionsRevision, loadLanguage, packs, status, wordFilter, wordLang, wordOptLang, wordLangLoaded]);

  const activeWordFilter = wordFilter && wordState?.id === wordFilter ? wordState : null;
  const wordFilterLoading = Boolean(wordFilter && (!activeWordFilter || activeWordFilter.ids === null));

  const loadSeqRef = useRef(0);
  const autoLoadAttemptedKeyRef = useRef("");

  // Auto-download Old Norse packs when landing directly on an optional age URL.
  useEffect(() => {
    if (!onListRoute || status !== "ready" || !hasPack) return;
    if (!optionalInscriptionsAvailable || optionalInscriptionsLoaded) {
      autoLoadAttemptedKeyRef.current = "";
      return;
    }
    const urlAge = urlFilters?.age;
    if (!urlAge || !ageRequiresOptionalPack(urlAge)) return;
    if (oldNorseState.status !== "idle" && oldNorseState.status !== "error") return;

    const attemptKey = `${location.key}|${urlAge}`;
    if (autoLoadAttemptedKeyRef.current === attemptKey) return;
    autoLoadAttemptedKeyRef.current = attemptKey;

    const seq = ++loadSeqRef.current;
    void loadOldNorse(oldNorseState.status === "error").then((ok) => {
      if (ok || loadSeqRef.current !== seq) return;
      if (isStillOnAgeUrl(urlAge)) {
        const fallback = { ...filters, age: "early" as AgeId, regions: [] };
        setRememberedFilters(fallback);
        navigate(buildInscriptionsUrlFromFilters(fallback), { replace: true });
      }
    });
  }, [
    location.key,
    onListRoute,
    status,
    hasPack,
    optionalInscriptionsAvailable,
    optionalInscriptionsLoaded,
    urlFilters?.age,
    oldNorseState.status,
    loadOldNorse,
    filters,
    navigate,
  ]);

  const photoIds = photoList?.withPhoto ?? null;
  const prepared = useMemo(
    () => (data ? prepareInscriptions(data.inscriptions, facets, photoIds) : []),
    [data, facets, photoIds],
  );

  const evaluation = useMemo(
    () => evaluateInscriptionsFilters(prepared, filters, activeWordFilter?.ids ?? null),
    [prepared, filters, activeWordFilter?.ids],
  );

  const ageCounts = useMemo(
    () => (data ? countByAge(data.inscriptions) : EMPTY_AGE_COUNTS),
    [data],
  );

  const regionCounts = useMemo(
    () => (data ? countByRegion(data.inscriptions, filters.age) : EMPTY_REGION_COUNTS),
    [data, filters.age],
  );

  const totalInscriptionsCount = useMemo<number | null>(() => {
    const pm = meta?.packMeta;
    let configured: number | null = null;
    if (pm) {
      if (typeof pm.totalInscriptions === "number" && pm.totalInscriptions > 0) {
        configured = pm.totalInscriptions;
      } else {
        const primary =
          pm.inscriptionsPacks && pm.inscriptionsPacks.length > 0
            ? pm.inscriptionsPacks
            : pm.inscriptions
              ? [pm.inscriptions]
              : [];
        const optional = Object.values(pm.optionalPacks ?? {}).flatMap((opt) => [
          ...(opt.inscriptionsPacks ?? []),
          ...(opt.deferredInscriptionsPacks ?? []),
        ]);
        const allPacks = [...primary, ...optional];
        if (allPacks.length > 0 && allPacks.every((p) => typeof p.inscriptionCount === "number")) {
          configured = allPacks.reduce((sum, p) => sum + (p.inscriptionCount ?? 0), 0);
        }
      }
    }
    const loaded = data?.inscriptions.length ?? null;
    if (configured !== null && loaded !== null) return Math.max(configured, loaded);
    return configured ?? loaded;
  }, [meta?.packMeta, data]);

  const loading = onAnyInscriptionsRoute && status === "ready" && hasPack && !data && !error;

  const isAgeLoading = useMemo(() => {
    if (optionalInscriptionsAvailable && !optionalInscriptionsLoaded) {
      if (ageRequiresOptionalPack(filters.age) && oldNorseState.status === "loading") {
        return true;
      }
    }
    if (deferredInscriptionsLoading && (filters.age === "medieval" || filters.age === "all")) {
      return true;
    }
    return false;
  }, [
    optionalInscriptionsAvailable,
    optionalInscriptionsLoaded,
    filters.age,
    oldNorseState.status,
    deferredInscriptionsLoading,
  ]);

  const updateFilters = useCallback(
    (next: InscriptionsFilterState, replace = false) => {
      setRememberedFilters(next);
      navigate(buildInscriptionsUrlFromFilters(next), { replace });
    },
    [navigate],
  );

  const selectAge = useCallback(
    (nextAge: AgeId) => {
      const needsOptional =
        optionalInscriptionsAvailable &&
        !optionalInscriptionsLoaded &&
        ageRequiresOptionalPack(nextAge);

      if (needsOptional) {
        const seq = ++loadSeqRef.current;
        const next: InscriptionsFilterState = { ...filters, age: nextAge };
        updateFilters(next);
        void loadOldNorse(oldNorseState.status === "error").then((ok) => {
          if (ok || loadSeqRef.current !== seq) return;
          if (isStillOnAgeUrl(nextAge)) {
            updateFilters({ ...next, age: "early" }, true);
          }
        });
        return;
      }

      updateFilters({ ...filters, age: nextAge });
    },
    [optionalInscriptionsAvailable, optionalInscriptionsLoaded, oldNorseState.status, loadOldNorse, filters, updateFilters],
  );

  const selectRegion = useCallback(
    (nextRegion: RegionId) => {
      const url = buildInscriptionsUrl(filters.age, nextRegion, {
        view: filters.view,
        word: filters.word,
      });
      setRememberedFilters(parseFiltersFromSearch(url.split("?")[1] ?? ""));
      navigate(url);
    },
    [filters.age, filters.view, filters.word, navigate],
  );

  const selectViewMode = useCallback(
    (nextView: InscriptionsViewMode) => {
      updateFilters({ ...filters, view: nextView });
    },
    [filters, updateFilters],
  );

  const selectWordFilter = useCallback(
    (nextWord: string | null) => {
      updateFilters({ ...filters, word: nextWord });
    },
    [filters, updateFilters],
  );

  const toggleFilter = useCallback(
    (group: FacetGroupKey, value: string) => {
      if (group === "region") {
        updateFilters({ ...filters, regions: toggleFacetSelection("region", filters.regions, value) });
      } else if (group === "object") {
        updateFilters({ ...filters, objects: toggleFacetSelection("object", filters.objects, value) });
      } else if (group === "material") {
        updateFilters({ ...filters, materials: toggleFacetSelection("material", filters.materials, value) });
      } else if (group === "runes") {
        updateFilters({ ...filters, runes: toggleFacetSelection("runes", filters.runes, value) });
      } else {
        updateFilters({ ...filters, more: toggleFacetSelection("more", filters.more, value) });
      }
    },
    [filters, updateFilters],
  );

  const removeFilter = useCallback(
    (group: FacetGroupKey, value: string) => {
      if (group === "region") {
        updateFilters({ ...filters, regions: filters.regions.filter((v) => v !== value) });
      } else if (group === "object") {
        updateFilters({ ...filters, objects: filters.objects.filter((v) => v !== value) });
      } else if (group === "material") {
        updateFilters({ ...filters, materials: filters.materials.filter((v) => v !== value) });
      } else if (group === "runes") {
        updateFilters({ ...filters, runes: filters.runes.filter((v) => v !== value) });
      } else {
        updateFilters({ ...filters, more: filters.more.filter((v) => v !== value) });
      }
    },
    [filters, updateFilters],
  );

  const clearAllFilters = useCallback(
    (includeSearchAndWord = false) => {
      updateFilters({
        ...filters,
        regions: [],
        objects: [],
        materials: [],
        runes: [],
        more: [],
        ...(includeSearchAndWord ? { q: "", word: null } : {}),
      });
    },
    [filters, updateFilters],
  );

  const setSearchQuery = useCallback(
    (nextQuery: string) => {
      updateFilters({ ...filters, q: nextQuery }, true);
    },
    [filters, updateFilters],
  );

  const region = deriveLegacyRegion(filters.regions);
  const facetsReady = Boolean(facets) && facetsChecked;
  const needsFacetsForActiveFilters =
    filters.objects.length > 0 ||
    filters.materials.length > 0 ||
    filters.regions.some((r) => r.includes("/")) ||
    filters.more.some((m) => m === "latin" || m === "translation" || m === "lost");
  const facetsLoading = Boolean(facetsFile && !facetsChecked && needsFacetsForActiveFilters);

  const value = useMemo<InscriptionsContextValue>(
    () => ({
      data,
      loading,
      isAgeLoading,
      error,
      hasPack,
      optionalInscriptionsAvailable,
      optionalInscriptionsLoaded,
      optionalDownloadSizeBytes,
      facets,
      facetsReady,
      facetsChecked,
      facetsLoading,
      filters,
      age: filters.age,
      region,
      viewMode: filters.view,
      wordFilter: filters.word,
      activeWordFilter,
      wordFilterLoading,
      ageCounts,
      regionCounts,
      facetCounts: evaluation.counts,
      filteredInscriptions: evaluation.filtered,
      nonAgeMatches: evaluation.nonAgeMatches,
      totalInscriptionsCount,
      openMenuId,
      setOpenMenuId,
      selectAge,
      selectRegion,
      selectViewMode,
      selectWordFilter,
      toggleFilter,
      removeFilter,
      clearAllFilters,
      setSearchQuery,
    }),
    [
      data,
      loading,
      isAgeLoading,
      error,
      hasPack,
      optionalInscriptionsAvailable,
      optionalInscriptionsLoaded,
      optionalDownloadSizeBytes,
      facets,
      facetsReady,
      facetsChecked,
      facetsLoading,
      filters,
      region,
      activeWordFilter,
      wordFilterLoading,
      ageCounts,
      regionCounts,
      evaluation,
      totalInscriptionsCount,
      openMenuId,
      selectAge,
      selectRegion,
      selectViewMode,
      selectWordFilter,
      toggleFilter,
      removeFilter,
      clearAllFilters,
      setSearchQuery,
    ],
  );

  return <InscriptionsContext.Provider value={value}>{children}</InscriptionsContext.Provider>;
}

export function useInscriptions(): InscriptionsContextValue {
  return useContext(InscriptionsContext);
}
