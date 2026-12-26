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
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";

import {
  LANGUAGES,
  isLanguageCode,
  languageForEntryId,
  languageForPairing,
  languageForPath,
  yfVariantFromPairing,
  type LanguageChoice,
  type LanguageCode,
  type LanguageSettings,
  type YoungerFutharkVariant,
} from "../lib/pairings";
import { readStoredData, writeStoredData } from "../lib/storage";
import { useWurda, type LanguageLoadState } from "./WurdaContext";

export interface OldNorsePackSummary {
  available: boolean;
  sizeBytes: number | null;
  entryCount: number | null;
  loaded: boolean;
}

export interface AvailableLanguageOption {
  code: LanguageCode;
  label: string;
  shortLabel: string;
  scriptLabel: string;
  loaded: boolean;
  wordCount: number | null;
  sizeBytes: number | null;
  settings: LanguageSettings;
}

export interface LanguageContextValue {
  languageChoice: LanguageChoice;
  setLanguageChoice: (choice: LanguageChoice) => void;
  selectLanguage: (choice: LanguageChoice) => void;
  availableLanguages: readonly AvailableLanguageOption[];
  yfVariant: YoungerFutharkVariant;
  setYfVariant: (variant: YoungerFutharkVariant) => void;
  oldNorseState: LanguageLoadState;
  oldNorsePack: OldNorsePackSummary;
  loadOldNorse: (forceReload?: boolean) => Promise<boolean>;
  failedLanguageChoice: LanguageCode | null;
  nonErrorDismissed: boolean;
  retryFailedLanguage: () => Promise<boolean>;
  dismissFailedLanguage: () => void;
}

const IDLE_STATE: LanguageLoadState = {
  status: "idle",
  progress: null,
  error: null,
  errorCode: null,
  devError: null,
  openMs: null,
  verifyMs: null,
  totalLoadMs: null,
};

const READY_IDLE_STATE: LanguageLoadState = {
  ...IDLE_STATE,
  status: "ready",
};

const LanguageContext = createContext<LanguageContextValue>({
  languageChoice: "gem-pro",
  setLanguageChoice: () => {},
  selectLanguage: () => {},
  availableLanguages: [],
  yfVariant: "long-branch",
  setYfVariant: () => {},
  oldNorseState: IDLE_STATE,
  oldNorsePack: { available: false, sizeBytes: null, entryCount: null, loaded: false },
  loadOldNorse: async () => false,
  failedLanguageChoice: null,
  nonErrorDismissed: false,
  retryFailedLanguage: async () => false,
  dismissFailedLanguage: () => {},
});

function readHistoryLang(): LanguageCode | null {
  try {
    const state = window.history.state as { usr?: { wurdaLang?: unknown } } | null;
    const raw = state?.usr?.wurdaLang;
    return typeof raw === "string" && isLanguageCode(raw) ? raw : null;
  } catch {
    return null;
  }
}

function writeHistoryLang(lang: LanguageCode): void {
  try {
    const existing = (window.history.state ?? {}) as Record<string, unknown>;
    const usr = (existing.usr ?? {}) as Record<string, unknown>;
    if (usr.wurdaLang === lang) return;
    window.history.replaceState({ ...existing, usr: { ...usr, wurdaLang: lang } }, "");
  } catch {
    // Ignore restricted history API errors.
  }
}

function isInscriptionsRoute(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, "") || "/";
  return clean === "/inscriptions" || clean.startsWith("/inscription/");
}

function isEntryDetailRoute(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, "") || "/";
  return clean.startsWith("/entry/");
}

function explicitLanguageFromUrl(pathname: string, search: string): {
  lang: LanguageCode;
  pairing: string | null;
} | null {
  const pathLang = languageForPath(pathname);
  if (pathLang) return { lang: pathLang, pairing: null };

  if (isInscriptionsRoute(pathname)) return null;

  const params = new URLSearchParams(search);
  const langParam = params.get("lang");
  if (langParam && isLanguageCode(langParam)) {
    return { lang: langParam, pairing: params.get("pairing") };
  }

  const pairingParam = params.get("pairing");
  if (pairingParam) {
    const pairLang = languageForPairing(pairingParam);
    if (pairLang) return { lang: pairLang, pairing: pairingParam };
  }

  return null;
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { status, meta, loadedLanguages, languageStates, ensureLanguage } = useWurda();
  const location = useLocation();
  const navigate = useNavigate();
  const navType = useNavigationType();

  const [languageChoice, setLanguageChoiceState] = useState<LanguageChoice>(() => {
    const explicit = explicitLanguageFromUrl(window.location.pathname, window.location.search);
    if (explicit) return explicit.lang;
    const stored = readStoredData();
    return stored.languageChoice ?? "gem-pro";
  });

  const [yfVariant, setYfVariantState] = useState<YoungerFutharkVariant>(() => {
    const params = new URLSearchParams(window.location.search);
    const fromPairing = yfVariantFromPairing(params.get("pairing"));
    if (fromPairing) return fromPairing;
    const stored = readStoredData();
    return stored.youngerFutharkVariant ?? "long-branch";
  });

  const [failedLanguageChoice, setFailedLanguageChoice] = useState<LanguageCode | null>(null);
  const [nonErrorDismissed, setNonErrorDismissed] = useState(false);
  const [previousLanguage, setPreviousLanguage] = useState<LanguageChoice | null>(null);
  const syncKey = `${location.key}|${location.pathname}|${location.search}|${navType}`;
  const [lastSyncKey, setLastSyncKey] = useState<string>(syncKey);

  // Synchronize language choice and Younger Futhark variant from URL / Back navigation during render.
  // Inscriptions routes never change the chosen language.
  if (lastSyncKey !== syncKey) {
    setLastSyncKey(syncKey);
    if (!isInscriptionsRoute(location.pathname)) {
      const explicit = explicitLanguageFromUrl(location.pathname, location.search);
      if (explicit) {
        if (explicit.lang !== languageChoice) {
          setPreviousLanguage(languageChoice);
          setLanguageChoiceState(explicit.lang);
          setFailedLanguageChoice(null);
        }
        if (explicit.pairing) {
          const nextVariant = yfVariantFromPairing(explicit.pairing);
          if (nextVariant && nextVariant !== yfVariant) {
            setYfVariantState(nextVariant);
          }
        }
      } else if (navType === "POP") {
        const histLang = readHistoryLang();
        if (histLang && histLang !== languageChoice) {
          setLanguageChoiceState(histLang);
        }
      }
    }
  }

  const languageChoiceRef = useRef<LanguageChoice>(languageChoice);
  const previousLanguageRef = useRef<LanguageChoice | null>(previousLanguage);
  const inscriptionsLoadOnlyRef = useRef(false);

  useEffect(() => {
    languageChoiceRef.current = languageChoice;
  }, [languageChoice]);

  useEffect(() => {
    previousLanguageRef.current = previousLanguage;
  }, [previousLanguage]);

  // Persist languageChoice and tag history state whenever it changes or the route changes.
  useEffect(() => {
    const latest = readStoredData();
    if (latest.languageChoice !== languageChoice) {
      writeStoredData({ ...latest, languageChoice });
    }
    writeHistoryLang(languageChoice);
  }, [languageChoice, location.key, location.pathname, location.search]);

  useEffect(() => {
    const latest = readStoredData();
    if (latest.youngerFutharkVariant !== yfVariant) {
      writeStoredData({ ...latest, youngerFutharkVariant: yfVariant });
    }
  }, [yfVariant]);

  const nonMeta = meta?.packMeta.optionalPacks?.non;
  const companionMetas = useMemo(
    () =>
      Object.values(meta?.packMeta.optionalPacks ?? {}).filter(
        (m) => m.companionOf === "non",
      ),
    [meta],
  );
  const nonLoaded = loadedLanguages.includes("non");
  const rawNonState = languageStates.non;
  const oldNorseState = useMemo<LanguageLoadState>(
    () => rawNonState ?? (nonLoaded ? READY_IDLE_STATE : IDLE_STATE),
    [rawNonState, nonLoaded],
  );

  const persistChoice = useCallback((choice: LanguageChoice) => {
    setLanguageChoiceState(choice);
    languageChoiceRef.current = choice;
    const latest = readStoredData();
    if (latest.languageChoice !== choice) {
      writeStoredData({ ...latest, languageChoice: choice });
    }
    writeHistoryLang(choice);
  }, []);

  const setYfVariant = useCallback((variant: YoungerFutharkVariant) => {
    setYfVariantState(variant);
    const latest = readStoredData();
    writeStoredData({ ...latest, youngerFutharkVariant: variant });
  }, []);

  const revertFailedNonLoad = useCallback(() => {
    const loadOnly = inscriptionsLoadOnlyRef.current;
    inscriptionsLoadOnlyRef.current = false;
    if (loadOnly && languageChoiceRef.current !== "non") {
      return;
    }
    if (languageChoiceRef.current !== "non") return;
    const clean = window.location.pathname.replace(/\/+$/, "") || "/";
    const isOnNonWord =
      clean.startsWith("/entry/") &&
      languageForEntryId(decodeURIComponent(clean.slice("/entry/".length))) === "non";
    if (isOnNonWord) return;
    const fallback =
      previousLanguageRef.current && previousLanguageRef.current !== "non"
        ? previousLanguageRef.current
        : "gem-pro";
    previousLanguageRef.current = null;
    setPreviousLanguage(null);
    setNonErrorDismissed(false);
    setFailedLanguageChoice("non");
    persistChoice(fallback);
  }, [persistChoice]);

  const loadOldNorse = useCallback(
    (forceReload = false) => {
      if (status !== "ready") return Promise.resolve(false);
      setNonErrorDismissed(false);
      if (isInscriptionsRoute(window.location.pathname) && languageChoiceRef.current !== "non") {
        inscriptionsLoadOnlyRef.current = true;
      }
      return ensureLanguage("non", { forceReload }).then((ok) => {
        if (ok) {
          inscriptionsLoadOnlyRef.current = false;
          setFailedLanguageChoice(null);
          setNonErrorDismissed(false);
        } else {
          revertFailedNonLoad();
        }
        return ok;
      });
    },
    [status, ensureLanguage, revertFailedNonLoad],
  );

  const setLanguageChoice = useCallback(
    (choice: LanguageChoice) => {
      const current = languageChoiceRef.current;
      if (choice !== current) {
        setPreviousLanguage(current);
        previousLanguageRef.current = current;
      }
      if (choice === "non") {
        inscriptionsLoadOnlyRef.current = false;
      }
      setFailedLanguageChoice(null);
      setNonErrorDismissed(false);
      persistChoice(choice);
    },
    [persistChoice],
  );

  const selectLanguage = useCallback(
    (choice: LanguageChoice) => {
      const current = languageChoiceRef.current;
      if (choice !== current) {
        setPreviousLanguage(current);
        previousLanguageRef.current = current;
      }
      if (choice === "non") {
        inscriptionsLoadOnlyRef.current = false;
      }
      setFailedLanguageChoice(null);
      setNonErrorDismissed(false);
      persistChoice(choice);

      // If the user explicitly picks Old Norse again after a previous failure, retry immediately.
      if (choice === "non" && !nonLoaded && status === "ready" && oldNorseState.status === "error") {
        void loadOldNorse(true);
      }

      const cleanPath = location.pathname.replace(/\/+$/, "") || "/";

      // Changing language on a word page opens All words in the new language.
      if (isEntryDetailRoute(cleanPath)) {
        navigate("/entry", { state: { wurdaLang: choice } });
        return;
      }

      // Keep query string in sync when an explicit ?lang= or ?pairing= is already present.
      const params = new URLSearchParams(location.search);
      let searchChanged = false;
      if (params.has("lang")) {
        params.set("lang", choice);
        searchChanged = true;
      }
      if (params.has("pairing") && cleanPath.startsWith("/runes")) {
        const pairLang = languageForPairing(params.get("pairing"));
        if (pairLang && pairLang !== choice) {
          params.delete("pairing");
          searchChanged = true;
        }
      }
      if (searchChanged) {
        const qs = params.toString();
        navigate(qs ? `${cleanPath}?${qs}` : cleanPath, {
          replace: true,
          state: { ...(location.state as Record<string, unknown> | null), wurdaLang: choice },
        });
      }
    },
    [
      location.pathname,
      location.search,
      location.state,
      navigate,
      persistChoice,
      nonLoaded,
      status,
      oldNorseState.status,
      loadOldNorse,
    ],
  );

  // Automatically load the Old Norse pack when the user's persisted or selected
  // language choice needs it and the engine is ready. If loading fails, revert
  // to the previous language in the async completion callback.
  useEffect(() => {
    if (status !== "ready") return;
    if (languageChoice !== "non") return;
    if (nonLoaded) return;
    if (!nonMeta) return;
    if (oldNorseState.status === "loading" || oldNorseState.status === "error") return;
    void ensureLanguage("non").then((ok) => {
      if (ok) {
        inscriptionsLoadOnlyRef.current = false;
        setFailedLanguageChoice(null);
        setNonErrorDismissed(false);
        return;
      }
      revertFailedNonLoad();
    });
  }, [status, languageChoice, nonLoaded, nonMeta, oldNorseState.status, ensureLanguage, revertFailedNonLoad]);

  const retryFailedLanguage = useCallback(async (): Promise<boolean> => {
    const target = failedLanguageChoice ?? "non";
    if (target === "non") {
      const shouldSwitchToNon =
        failedLanguageChoice === "non" && !isInscriptionsRoute(window.location.pathname);
      setFailedLanguageChoice(null);
      setNonErrorDismissed(false);
      previousLanguageRef.current = languageChoiceRef.current;
      setPreviousLanguage(languageChoiceRef.current);
      if (!shouldSwitchToNon && isInscriptionsRoute(window.location.pathname)) {
        inscriptionsLoadOnlyRef.current = true;
      }
      const ok = await ensureLanguage("non", { forceReload: true });
      inscriptionsLoadOnlyRef.current = false;
      if (ok) {
        if (shouldSwitchToNon) {
          persistChoice("non");
        }
      } else if (shouldSwitchToNon) {
        setFailedLanguageChoice("non");
      }
      return ok;
    }
    return false;
  }, [failedLanguageChoice, ensureLanguage, persistChoice]);

  const dismissFailedLanguage = useCallback(() => {
    setFailedLanguageChoice(null);
    setNonErrorDismissed(true);
  }, []);

  const oldNorsePack: OldNorsePackSummary = useMemo(
    () => ({
      available: Boolean(nonMeta?.file) || nonLoaded,
      sizeBytes:
        typeof nonMeta?.size === "number"
          ? [...companionMetas, ...(nonMeta.inscriptionsPacks ?? [])].reduce(
              (sum, m) => sum + (m.size ?? 0),
              nonMeta.size,
            )
          : null,
      entryCount: typeof nonMeta?.entryCount === "number" ? nonMeta.entryCount : null,
      loaded: nonLoaded,
    }),
    [nonMeta, companionMetas, nonLoaded],
  );

  const availableLanguages = useMemo<readonly AvailableLanguageOption[]>(() => {
    const packs = meta?.info.packs ?? [];
    const countFor = (code: LanguageCode): number | null => {
      const matching = packs.filter((p) => p.languages.includes(code));
      if (matching.length > 0) {
        return matching.reduce((sum, p) => sum + p.counts.entries, 0);
      }
      if (code === "non" && typeof nonMeta?.entryCount === "number") {
        return nonMeta.entryCount;
      }
      return null;
    };

    const result: AvailableLanguageOption[] = [];
    for (const settings of LANGUAGES) {
      if (settings.code === "gem-pro") {
        result.push({
          code: settings.code,
          label: settings.label,
          shortLabel: settings.shortLabel,
          scriptLabel: settings.scriptLabel,
          loaded: true,
          wordCount: countFor("gem-pro"),
          sizeBytes: null,
          settings,
        });
      } else if (settings.code === "non" && (oldNorsePack.available || nonLoaded)) {
        result.push({
          code: settings.code,
          label: settings.label,
          shortLabel: settings.shortLabel,
          scriptLabel: settings.scriptLabel,
          loaded: nonLoaded,
          wordCount: nonLoaded ? countFor("non") : oldNorsePack.entryCount,
          sizeBytes: nonLoaded ? null : oldNorsePack.sizeBytes,
          settings,
        });
      }
    }
    return result;
  }, [meta, nonMeta, nonLoaded, oldNorsePack]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      languageChoice,
      setLanguageChoice,
      selectLanguage,
      availableLanguages,
      yfVariant,
      setYfVariant,
      oldNorseState,
      oldNorsePack,
      loadOldNorse,
      failedLanguageChoice,
      nonErrorDismissed,
      retryFailedLanguage,
      dismissFailedLanguage,
    }),
    [
      languageChoice,
      setLanguageChoice,
      selectLanguage,
      availableLanguages,
      yfVariant,
      setYfVariant,
      oldNorseState,
      oldNorsePack,
      loadOldNorse,
      failedLanguageChoice,
      nonErrorDismissed,
      retryFailedLanguage,
      dismissFailedLanguage,
    ],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
