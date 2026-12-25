import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  OPTIONAL_LANGUAGES,
  isOptionalLanguage,
  type LanguageChoice,
  type OptionalLanguage,
  type YoungerFutharkVariant,
} from "../lib/pairings";
import { readStoredData, writeStoredData } from "../lib/storage";
import { useWurda, type LanguageLoadState } from "./WurdaContext";

export interface LanguagePack {
  language: OptionalLanguage;
  /** The pack is part of this build. */
  available: boolean;
  sizeBytes: number | null;
  entryCount: number | null;
  loaded: boolean;
  state: LanguageLoadState;
}

export interface LanguageContextValue {
  languageChoice: LanguageChoice;
  setLanguageChoice: (choice: LanguageChoice) => void;
  yfVariant: YoungerFutharkVariant;
  setYfVariant: (variant: YoungerFutharkVariant) => void;
  /** The dictionaries that download only when they are needed. */
  languagePacks: Readonly<Record<OptionalLanguage, LanguagePack>>;
  loadLanguage: (language: OptionalLanguage, forceReload?: boolean) => Promise<boolean>;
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

function emptyPack(language: OptionalLanguage): LanguagePack {
  return {
    language,
    available: false,
    sizeBytes: null,
    entryCount: null,
    loaded: false,
    state: IDLE_STATE,
  };
}

const LanguageContext = createContext<LanguageContextValue>({
  languageChoice: "gem-pro",
  setLanguageChoice: () => {},
  yfVariant: "long-branch",
  setYfVariant: () => {},
  languagePacks: { non: emptyPack("non"), ang: emptyPack("ang") },
  loadLanguage: async () => false,
});

/** False while the pack loads, and after a failed try, which the user repeats by hand. */
function shouldLoad(pack: LanguagePack): boolean {
  return (
    pack.available &&
    !pack.loaded &&
    pack.state.status !== "loading" &&
    pack.state.status !== "error"
  );
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { status, meta, loadedLanguages, languageStates, ensureLanguage } = useWurda();

  const [languageChoice, setLanguageChoiceState] = useState<LanguageChoice>(() => {
    const stored = readStoredData();
    return stored.languageChoice ?? "gem-pro";
  });

  const [yfVariant, setYfVariantState] = useState<YoungerFutharkVariant>(() => {
    const stored = readStoredData();
    return stored.youngerFutharkVariant ?? "long-branch";
  });

  const optionalMeta = meta?.packMeta.optionalPacks;
  const languagePacks = useMemo(() => {
    const summary = (language: OptionalLanguage): LanguagePack => {
      const packMeta = optionalMeta?.[language];
      const loaded = loadedLanguages.includes(language);
      return {
        language,
        available: Boolean(packMeta?.file) || loaded,
        sizeBytes: typeof packMeta?.size === "number" ? packMeta.size : null,
        entryCount: typeof packMeta?.entryCount === "number" ? packMeta.entryCount : null,
        loaded,
        state:
          languageStates[language] ?? (loaded ? { ...IDLE_STATE, status: "ready" } : IDLE_STATE),
      };
    };
    return Object.fromEntries(OPTIONAL_LANGUAGES.map((l) => [l, summary(l)])) as Record<
      OptionalLanguage,
      LanguagePack
    >;
  }, [optionalMeta, loadedLanguages, languageStates]);

  const loadLanguage = useCallback(
    (language: OptionalLanguage, forceReload = false) => {
      if (status !== "ready") return Promise.resolve(false);
      return ensureLanguage(language, { forceReload });
    },
    [status, ensureLanguage],
  );

  const setLanguageChoice = useCallback((choice: LanguageChoice) => {
    setLanguageChoiceState(choice);
    const latest = readStoredData();
    writeStoredData({ ...latest, languageChoice: choice });
  }, []);

  const setYfVariant = useCallback((variant: YoungerFutharkVariant) => {
    setYfVariantState(variant);
    const latest = readStoredData();
    writeStoredData({ ...latest, youngerFutharkVariant: variant });
  }, []);

  // Load the pack of the chosen dictionary as soon as the engine is ready.
  const chosenPack = isOptionalLanguage(languageChoice) ? languagePacks[languageChoice] : null;
  const loadChosen = chosenPack !== null && shouldLoad(chosenPack);
  useEffect(() => {
    if (status !== "ready" || !loadChosen || !isOptionalLanguage(languageChoice)) return;
    void ensureLanguage(languageChoice);
  }, [status, loadChosen, languageChoice, ensureLanguage]);

  return (
    <LanguageContext.Provider
      value={{
        languageChoice,
        setLanguageChoice,
        yfVariant,
        setYfVariant,
        languagePacks,
        loadLanguage,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

/**
 * Loads the dictionaries a view needs, for example for the words in a link, and returns the
 * first one that is not open yet.
 */
export function useRequiredLanguages(
  needed: readonly (string | null | undefined)[],
): LanguagePack | null {
  const { status } = useWurda();
  const { languagePacks, loadLanguage } = useLanguage();
  const missing = OPTIONAL_LANGUAGES.filter((l) => needed.includes(l) && !languagePacks[l].loaded);
  const toLoad = missing.filter((l) => shouldLoad(languagePacks[l])).join(",");

  useEffect(() => {
    if (status !== "ready" || !toLoad) return;
    for (const language of toLoad.split(",")) {
      if (isOptionalLanguage(language)) void loadLanguage(language);
    }
  }, [status, toLoad, loadLanguage]);

  return missing.length > 0 ? languagePacks[missing[0]] : null;
}
