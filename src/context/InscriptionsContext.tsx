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
  ageRequiresOptionalPack,
  buildInscriptionsUrl,
  countByAge,
  countByRegion,
  parseAgeParam,
  parseRegionParam,
  parseViewParam,
  parseWordParam,
  type AgeId,
  type InscriptionsViewMode,
  type RegionId,
} from "../lib/inscriptionsFilter";
import { normalizeRoutePath } from "../lib/navigation";
import type { InscriptionsListResult } from "../wasm/pkg/web/types";
import { useLanguage } from "./LanguageContext";
import { useWurda } from "./WurdaContext";

export interface InscriptionsContextValue {
  data: InscriptionsListResult | null;
  loading: boolean;
  isAgeLoading: boolean;
  error: { code: string; message: string } | null;
  hasPack: boolean;
  optionalInscriptionsAvailable: boolean;
  optionalInscriptionsLoaded: boolean;
  optionalDownloadSizeBytes: number | null;
  age: AgeId;
  region: RegionId;
  viewMode: InscriptionsViewMode;
  wordFilter: string | null;
  ageCounts: Record<AgeId, number>;
  regionCounts: Record<RegionId, number>;
  totalInscriptionsCount: number | null;
  selectAge: (nextAge: AgeId) => void;
  selectRegion: (nextRegion: RegionId) => void;
  selectViewMode: (nextView: InscriptionsViewMode) => void;
  selectWordFilter: (nextWord: string | null) => void;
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

const InscriptionsContext = createContext<InscriptionsContextValue>({
  data: null,
  loading: false,
  isAgeLoading: false,
  error: null,
  hasPack: false,
  optionalInscriptionsAvailable: false,
  optionalInscriptionsLoaded: false,
  optionalDownloadSizeBytes: null,
  age: "early",
  region: "all",
  viewMode: "list",
  wordFilter: null,
  ageCounts: EMPTY_AGE_COUNTS,
  regionCounts: EMPTY_REGION_COUNTS,
  totalInscriptionsCount: null,
  selectAge: () => {},
  selectRegion: () => {},
  selectViewMode: () => {},
  selectWordFilter: () => {},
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
  const currentAge = parseAgeParam(new URLSearchParams(window.location.search).get("age"));
  return currentAge === expectedAge;
}

export function InscriptionsProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { status, client, meta, inscriptionsRevision, deferredInscriptionsLoading } = useWurda();
  const { oldNorsePack, oldNorseState, loadOldNorse } = useLanguage();

  const onListRoute = isInscriptionsListRoute(location.pathname);
  const onAnyInscriptionsRoute = isAnyInscriptionsRoute(location.pathname);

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
  const [rememberedAge, setRememberedAge] = useState<AgeId | null>(null);
  const [rememberedRegion, setRememberedRegion] = useState<RegionId>("all");
  const [rememberedView, setRememberedView] = useState<InscriptionsViewMode>("list");
  const [rememberedWord, setRememberedWord] = useState<string | null>(null);

  // Without an explicit ?age= in the address bar, always open on Early runes and stay there
  // even when optional collections (Viking Age, Middle Ages) finish downloading.
  const defaultAge: AgeId = "early";

  const params = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const urlAge = onListRoute ? parseAgeParam(params.get("age")) : null;
  const urlRegion = onListRoute ? parseRegionParam(params.get("region")) : null;
  const urlView = onListRoute ? parseViewParam(params.get("view")) : "list";
  const urlWord = onListRoute ? parseWordParam(params.get("word")) : null;

  const age: AgeId = onListRoute ? (urlAge ?? defaultAge) : (rememberedAge ?? defaultAge);
  const rawRegion: RegionId = onListRoute ? (urlRegion ?? "all") : rememberedRegion;
  const viewMode: InscriptionsViewMode = onListRoute ? urlView : rememberedView;
  const wordFilter: string | null = onListRoute ? urlWord : rememberedWord;

  const [lastSyncedSearch, setLastSyncedSearch] = useState<string>("");
  const currentKey = onListRoute ? `${location.pathname}${location.search}` : "";
  if (onListRoute && lastSyncedSearch !== currentKey) {
    setLastSyncedSearch(currentKey);
    setRememberedAge(urlAge);
    setRememberedRegion(urlRegion ?? "all");
    setRememberedView(urlView);
    setRememberedWord(urlWord);
  }

  // Lazy-load the inscriptions list only when the user visits an inscriptions route.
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

  const loadSeqRef = useRef(0);
  const autoLoadAttemptedKeyRef = useRef<string>("");

  // If the user navigates directly to an optional age URL before Old Norse is loaded,
  // start downloading Old Norse and its inscription packs without changing the app language.
  useEffect(() => {
    if (!onListRoute || status !== "ready" || !hasPack) return;
    if (!optionalInscriptionsAvailable || optionalInscriptionsLoaded) {
      autoLoadAttemptedKeyRef.current = "";
      return;
    }
    if (!urlAge || !ageRequiresOptionalPack(urlAge)) return;
    if (oldNorseState.status !== "idle" && oldNorseState.status !== "error") return;

    const attemptKey = `${location.key}|${urlAge}|${urlRegion ?? "all"}`;
    if (autoLoadAttemptedKeyRef.current === attemptKey) return;
    autoLoadAttemptedKeyRef.current = attemptKey;

    const seq = ++loadSeqRef.current;
    const expectedAge = urlAge;
    const forceReload = oldNorseState.status === "error";

    void loadOldNorse(forceReload).then((ok) => {
      if (ok || loadSeqRef.current !== seq) return;
      if (isStillOnAgeUrl(expectedAge)) {
        setRememberedAge("early");
        setRememberedRegion("all");
        navigate("/inscriptions", { replace: true });
      }
    });
  }, [
    location.key,
    onListRoute,
    status,
    hasPack,
    optionalInscriptionsAvailable,
    optionalInscriptionsLoaded,
    urlAge,
    urlRegion,
    oldNorseState.status,
    loadOldNorse,
    navigate,
  ]);

  const ageCounts = useMemo(
    () => (data ? countByAge(data.inscriptions) : EMPTY_AGE_COUNTS),
    [data],
  );

  const regionCounts = useMemo(
    () => (data ? countByRegion(data.inscriptions, age) : EMPTY_REGION_COUNTS),
    [data, age],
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
    if (configured !== null && loaded !== null) {
      return Math.max(configured, loaded);
    }
    return configured ?? loaded;
  }, [meta?.packMeta, data]);

  const loading = onAnyInscriptionsRoute && status === "ready" && hasPack && !data && !error;

  const isAgeLoading = useMemo(() => {
    if (optionalInscriptionsAvailable && !optionalInscriptionsLoaded) {
      if (ageRequiresOptionalPack(age) && oldNorseState.status === "loading") {
        return true;
      }
    }
    if (deferredInscriptionsLoading && (age === "medieval" || age === "all")) {
      return true;
    }
    return false;
  }, [
    optionalInscriptionsAvailable,
    optionalInscriptionsLoaded,
    age,
    oldNorseState.status,
    deferredInscriptionsLoading,
  ]);

  const waitingOptionalForAge =
    optionalInscriptionsAvailable && !optionalInscriptionsLoaded && ageRequiresOptionalPack(age);
  const waitingDeferredForAge =
    deferredInscriptionsLoading && (age === "medieval" || age === "all");
  const region: RegionId =
    data &&
    !waitingOptionalForAge &&
    !waitingDeferredForAge &&
    rawRegion !== "all" &&
    regionCounts[rawRegion] === 0
      ? "all"
      : rawRegion;

  const selectAge = useCallback(
    (nextAge: AgeId) => {
      const needsOptional =
        optionalInscriptionsAvailable &&
        !optionalInscriptionsLoaded &&
        ageRequiresOptionalPack(nextAge);

      if (needsOptional) {
        const nextRegion: RegionId = "all";
        const seq = ++loadSeqRef.current;
        setRememberedAge(nextAge);
        setRememberedRegion(nextRegion);
        navigate(buildInscriptionsUrl(nextAge, nextRegion, { view: viewMode, word: wordFilter }));
        void loadOldNorse(oldNorseState.status === "error").then((ok) => {
          if (ok || loadSeqRef.current !== seq) return;
          if (isStillOnAgeUrl(nextAge)) {
            setRememberedAge("early");
            setRememberedRegion("all");
            navigate(buildInscriptionsUrl("early", "all", { view: viewMode, word: wordFilter }), {
              replace: true,
            });
          }
        });
        return;
      }

      let nextRegion: RegionId = region;
      if (data && nextRegion !== "all") {
        const nextCounts = countByRegion(data.inscriptions, nextAge);
        if (nextCounts[nextRegion] === 0) {
          nextRegion = "all";
        }
      }
      setRememberedAge(nextAge);
      setRememberedRegion(nextRegion);
      navigate(buildInscriptionsUrl(nextAge, nextRegion, { view: viewMode, word: wordFilter }));
    },
    [
      optionalInscriptionsAvailable,
      optionalInscriptionsLoaded,
      oldNorseState.status,
      loadOldNorse,
      data,
      region,
      viewMode,
      wordFilter,
      navigate,
    ],
  );

  const selectRegion = useCallback(
    (nextRegion: RegionId) => {
      setRememberedAge(age);
      setRememberedRegion(nextRegion);
      navigate(buildInscriptionsUrl(age, nextRegion, { view: viewMode, word: wordFilter }));
    },
    [age, viewMode, wordFilter, navigate],
  );

  const selectViewMode = useCallback(
    (nextView: InscriptionsViewMode) => {
      setRememberedView(nextView);
      navigate(buildInscriptionsUrl(age, region, { view: nextView, word: wordFilter }));
    },
    [age, region, wordFilter, navigate],
  );

  const selectWordFilter = useCallback(
    (nextWord: string | null) => {
      setRememberedWord(nextWord);
      navigate(buildInscriptionsUrl(age, region, { view: viewMode, word: nextWord }));
    },
    [age, region, viewMode, navigate],
  );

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
      age,
      region,
      viewMode,
      wordFilter,
      ageCounts,
      regionCounts,
      totalInscriptionsCount,
      selectAge,
      selectRegion,
      selectViewMode,
      selectWordFilter,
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
      age,
      region,
      viewMode,
      wordFilter,
      ageCounts,
      regionCounts,
      totalInscriptionsCount,
      selectAge,
      selectRegion,
      selectViewMode,
      selectWordFilter,
    ],
  );

  return <InscriptionsContext.Provider value={value}>{children}</InscriptionsContext.Provider>;
}

export function useInscriptions(): InscriptionsContextValue {
  return useContext(InscriptionsContext);
}
