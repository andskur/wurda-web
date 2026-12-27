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
  OPTIONAL_LANGUAGES,
  isLanguageCode,
  isOptionalLanguage,
  languageForEntryId,
  languageForPairing,
  languageForPath,
  yfVariantFromPairing,
  type LanguageChoice,
  type LanguageCode,
  type LanguageSettings,
  type OptionalLanguage,
  type YoungerFutharkVariant,
} from "../lib/pairings";
import { readStoredData, writeStoredData } from "../lib/storage";
import { useWurda, type LanguageLoadState } from "./WurdaContext";

/** The dictionary of one optional language: what this build offers, and what is open. */
export interface LanguagePack {
  language: OptionalLanguage;
  available: boolean;
  sizeBytes: number | null;
  entryCount: number | null;
  loaded: boolean;
  state: LanguageLoadState;
}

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
  packs: Readonly<Record<OptionalLanguage, LanguagePack>>;
  loadLanguage: (language: OptionalLanguage, forceReload?: boolean) => Promise<boolean>;
  oldNorseState: LanguageLoadState;
  oldNorsePack: OldNorsePackSummary;
  loadOldNorse: (forceReload?: boolean) => Promise<boolean>;
  failedLanguageChoice: OptionalLanguage | null;
  dismissedErrors: Readonly<Partial<Record<OptionalLanguage, boolean>>>;
  nonErrorDismissed: boolean;
  retryFailedLanguage: (language?: OptionalLanguage) => Promise<boolean>;
  dismissFailedLanguage: (language?: OptionalLanguage) => void;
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

function buildPacks(
  describe: (language: OptionalLanguage) => Omit<LanguagePack, "language">,
): Record<OptionalLanguage, LanguagePack> {
  return Object.fromEntries(
    OPTIONAL_LANGUAGES.map((language) => [language, { language, ...describe(language) }]),
  ) as Record<OptionalLanguage, LanguagePack>;
}

const EMPTY_PACKS = buildPacks(() => ({
  available: false,
  sizeBytes: null,
  entryCount: null,
  loaded: false,
  state: IDLE_STATE,
}));

const LanguageContext = createContext<LanguageContextValue>({
  languageChoice: "gem-pro",
  setLanguageChoice: () => {},
  selectLanguage: () => {},
  availableLanguages: [],
  yfVariant: "long-branch",
  setYfVariant: () => {},
  packs: EMPTY_PACKS,
  loadLanguage: async () => false,
  oldNorseState: IDLE_STATE,
  oldNorsePack: { available: false, sizeBytes: null, entryCount: null, loaded: false },
  loadOldNorse: async () => false,
  failedLanguageChoice: null,
  dismissedErrors: {},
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
    const navEntry = performance.getEntriesByType?.("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;
    if (navEntry?.type === "back_forward") {
      const histLang = readHistoryLang();
      if (histLang) return histLang;
    }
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

  const [failedLanguageChoice, setFailedLanguageChoice] = useState<OptionalLanguage | null>(null);
  const [dismissedErrors, setDismissedErrors] = useState<Partial<Record<OptionalLanguage, boolean>>>({});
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

  const optionalPacks = meta?.packMeta.optionalPacks;
  const packs = useMemo(
    () =>
      buildPacks((language) => {
        const packMeta = optionalPacks?.[language];
        // Companion packs and the first inscriptions download together with the dictionary.
        const together = [
          ...Object.values(optionalPacks ?? {}).filter((m) => m.companionOf === language),
          ...(packMeta?.inscriptionsPacks ?? []),
        ];
        const loaded = loadedLanguages.includes(language);
        return {
          available: Boolean(packMeta?.file) || loaded,
          sizeBytes:
            typeof packMeta?.size === "number"
              ? together.reduce((sum, m) => sum + (m.size ?? 0), packMeta.size)
              : null,
          entryCount: typeof packMeta?.entryCount === "number" ? packMeta.entryCount : null,
          loaded,
          state:
            languageStates[language] ?? (loaded ? { ...IDLE_STATE, status: "ready" } : IDLE_STATE),
        };
      }),
    [optionalPacks, loadedLanguages, languageStates],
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

  const clearDismissed = useCallback((language: OptionalLanguage) => {
    setDismissedErrors((prev) => {
      if (!prev[language]) return prev;
      const next = { ...prev };
      delete next[language];
      return next;
    });
  }, []);

  const revertFailedLoad = useCallback(
    (language: OptionalLanguage) => {
      if (language === "non") {
        const loadOnly = inscriptionsLoadOnlyRef.current;
        inscriptionsLoadOnlyRef.current = false;
        if (loadOnly && languageChoiceRef.current !== "non") {
          return;
        }
      }
      if (languageChoiceRef.current !== language) return;
      const clean = window.location.pathname.replace(/\/+$/, "") || "/";
      const isOnWordInLanguage =
        clean.startsWith("/entry/") &&
        languageForEntryId(decodeURIComponent(clean.slice("/entry/".length))) === language;
      if (isOnWordInLanguage) return;
      const fallback =
        previousLanguageRef.current && previousLanguageRef.current !== language
          ? previousLanguageRef.current
          : "gem-pro";
      previousLanguageRef.current = null;
      setPreviousLanguage(null);
      clearDismissed(language);
      setFailedLanguageChoice(language);
      persistChoice(fallback);
    },
    [clearDismissed, persistChoice],
  );

  const loadLanguage = useCallback(
    (language: OptionalLanguage, forceReload = false) => {
      if (status !== "ready") return Promise.resolve(false);
      clearDismissed(language);
      if (
        language === "non" &&
        isInscriptionsRoute(window.location.pathname) &&
        languageChoiceRef.current !== "non"
      ) {
        inscriptionsLoadOnlyRef.current = true;
      }
      return ensureLanguage(language, { forceReload }).then((ok) => {
        if (ok) {
          if (language === "non") {
            inscriptionsLoadOnlyRef.current = false;
          }
          setFailedLanguageChoice((prev) => (prev === language ? null : prev));
          clearDismissed(language);
        } else {
          revertFailedLoad(language);
        }
        return ok;
      });
    },
    [status, ensureLanguage, clearDismissed, revertFailedLoad],
  );

  const loadOldNorse = useCallback(
    (forceReload = false) => loadLanguage("non", forceReload),
    [loadLanguage],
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
      if (isOptionalLanguage(choice)) {
        clearDismissed(choice);
      }
      persistChoice(choice);
    },
    [clearDismissed, persistChoice],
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
      if (isOptionalLanguage(choice)) {
        clearDismissed(choice);
      }
      persistChoice(choice);

      // If the user explicitly picks an optional language again after a failure, retry immediately.
      if (
        isOptionalLanguage(choice) &&
        !packs[choice].loaded &&
        status === "ready" &&
        packs[choice].state.status === "error"
      ) {
        void loadLanguage(choice, true);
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
    [location.pathname, location.search, location.state, navigate, persistChoice, packs, status, loadLanguage, clearDismissed],
  );

  // Automatically load the optional dictionary required by the persisted or selected language.
  const chosenPack = isOptionalLanguage(languageChoice) ? packs[languageChoice] : null;
  useEffect(() => {
    if (status !== "ready" || !chosenPack) return;
    if (!chosenPack.available || chosenPack.loaded) return;
    if (chosenPack.state.status === "loading" || chosenPack.state.status === "error") return;
    void ensureLanguage(chosenPack.language).then((ok) => {
      if (ok) {
        if (chosenPack.language === "non") {
          inscriptionsLoadOnlyRef.current = false;
        }
        setFailedLanguageChoice((prev) => (prev === chosenPack.language ? null : prev));
        clearDismissed(chosenPack.language);
      } else {
        revertFailedLoad(chosenPack.language);
      }
    });
  }, [status, chosenPack, ensureLanguage, clearDismissed, revertFailedLoad]);

  const retryFailedLanguage = useCallback(
    async (language?: OptionalLanguage): Promise<boolean> => {
      const target = language ?? failedLanguageChoice ?? "non";
      const shouldSwitchToTarget =
        failedLanguageChoice === target &&
        !(target === "non" && isInscriptionsRoute(window.location.pathname));
      setFailedLanguageChoice((prev) => (prev === target ? null : prev));
      clearDismissed(target);
      previousLanguageRef.current = languageChoiceRef.current;
      setPreviousLanguage(languageChoiceRef.current);
      if (
        target === "non" &&
        !shouldSwitchToTarget &&
        isInscriptionsRoute(window.location.pathname)
      ) {
        inscriptionsLoadOnlyRef.current = true;
      }
      const ok = await ensureLanguage(target, { forceReload: true });
      if (target === "non") {
        inscriptionsLoadOnlyRef.current = false;
      }
      if (ok) {
        if (shouldSwitchToTarget) {
          persistChoice(target);
        }
      } else if (shouldSwitchToTarget) {
        setFailedLanguageChoice(target);
      }
      return ok;
    },
    [failedLanguageChoice, clearDismissed, ensureLanguage, persistChoice],
  );

  const dismissFailedLanguage = useCallback((language?: OptionalLanguage) => {
    const target = language ?? failedLanguageChoice;
    setFailedLanguageChoice(null);
    if (target) {
      setDismissedErrors((prev) => ({ ...prev, [target]: true }));
      return;
    }
    setDismissedErrors((prev) => {
      const next = { ...prev };
      for (const lang of OPTIONAL_LANGUAGES) {
        next[lang] = true;
      }
      return next;
    });
  }, [failedLanguageChoice]);

  const oldNorsePack = useMemo<OldNorsePackSummary>(
    () => ({
      available: packs.non.available,
      sizeBytes: packs.non.sizeBytes,
      entryCount: packs.non.entryCount,
      loaded: packs.non.loaded,
    }),
    [packs.non],
  );

  const availableLanguages = useMemo<readonly AvailableLanguageOption[]>(() => {
    const metaLoaded = meta !== null;
    const loadedPacks = meta?.info.packs ?? [];
    const countFor = (code: LanguageCode): number | null => {
      const matching = loadedPacks.filter((p) => p.languages.includes(code));
      if (matching.length === 0) return null;
      return matching.reduce((sum, p) => sum + p.counts.entries, 0);
    };

    const options: AvailableLanguageOption[] = [];
    for (const settings of LANGUAGES) {
      if (settings.code === "gem-pro") {
        options.push({
          code: settings.code,
          label: settings.label,
          shortLabel: settings.shortLabel,
          scriptLabel: settings.scriptLabel,
          loaded: status === "ready",
          wordCount: countFor(settings.code),
          sizeBytes: meta?.packMeta.size ?? null,
          settings,
        });
        continue;
      }
      const pack = packs[settings.code];
      if (metaLoaded && !pack.available) continue;
      options.push({
        code: settings.code,
        label: settings.label,
        shortLabel: settings.shortLabel,
        scriptLabel: settings.scriptLabel,
        loaded: pack.loaded,
        wordCount: countFor(settings.code) ?? pack.entryCount,
        sizeBytes: pack.sizeBytes,
        settings,
      });
    }
    return options;
  }, [meta, status, packs]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      languageChoice,
      setLanguageChoice,
      selectLanguage,
      availableLanguages,
      yfVariant,
      setYfVariant,
      packs,
      loadLanguage,
      oldNorseState: packs.non.state,
      oldNorsePack,
      loadOldNorse,
      failedLanguageChoice,
      dismissedErrors,
      nonErrorDismissed: Boolean(dismissedErrors.non),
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
      packs,
      loadLanguage,
      oldNorsePack,
      loadOldNorse,
      failedLanguageChoice,
      dismissedErrors,
      retryFailedLanguage,
      dismissFailedLanguage,
    ],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

/** Loads each pack that is available, not open yet, and not already loading or failed. */
export function useAutoLoad(
  needed: readonly LanguagePack[],
  ready: boolean,
  load: (language: OptionalLanguage) => Promise<boolean>,
): void {
  const toLoad = needed
    .filter((p) => p.available && !p.loaded && p.state.status === "idle")
    .map((p) => p.language)
    .join(",");

  useEffect(() => {
    if (!ready || !toLoad) return;
    for (const language of toLoad.split(",") as OptionalLanguage[]) {
      void load(language);
    }
  }, [ready, toLoad, load]);
}

/**
 * Downloads the dictionaries that a page needs, and names the first one that is
 * not open yet. Proto-Germanic is always open, so it never waits.
 */
export function useRequiredLanguages(
  languages: readonly (LanguageCode | null | undefined)[],
): LanguagePack | null {
  const { status } = useWurda();
  const { packs, loadLanguage } = useLanguage();
  const missing = OPTIONAL_LANGUAGES.filter(
    (language) => languages.includes(language) && !packs[language].loaded,
  ).map((language) => packs[language]);
  useAutoLoad(missing, status === "ready", loadLanguage);
  return missing[0] ?? null;
}
