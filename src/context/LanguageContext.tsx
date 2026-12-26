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
  type LanguageCode,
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

export interface LanguageContextValue {
  languageChoice: LanguageChoice;
  setLanguageChoice: (choice: LanguageChoice) => void;
  yfVariant: YoungerFutharkVariant;
  setYfVariant: (variant: YoungerFutharkVariant) => void;
  packs: Readonly<Record<OptionalLanguage, LanguagePack>>;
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

function buildPacks(
  describe: (language: OptionalLanguage) => Omit<LanguagePack, "language">,
): Record<OptionalLanguage, LanguagePack> {
  return Object.fromEntries(
    OPTIONAL_LANGUAGES.map((language) => [language, { language, ...describe(language) }]),
  ) as Record<OptionalLanguage, LanguagePack>;
}

const LanguageContext = createContext<LanguageContextValue>({
  languageChoice: "gem-pro",
  setLanguageChoice: () => {},
  yfVariant: "long-branch",
  setYfVariant: () => {},
  packs: buildPacks(() => ({
    available: false,
    sizeBytes: null,
    entryCount: null,
    loaded: false,
    state: IDLE_STATE,
  })),
  loadLanguage: async () => false,
});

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

  // Automatically load the dictionary that the persisted or selected language
  // choice needs, once the engine is ready.
  const chosenPack = isOptionalLanguage(languageChoice) ? packs[languageChoice] : null;
  useAutoLoad(chosenPack ? [chosenPack] : [], status === "ready", loadLanguage);

  return (
    <LanguageContext.Provider
      value={{
        languageChoice,
        setLanguageChoice,
        yfVariant,
        setYfVariant,
        packs,
        loadLanguage,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

function useAutoLoad(
  packs: readonly LanguagePack[],
  ready: boolean,
  load: LanguageContextValue["loadLanguage"],
): void {
  const due = ready
    ? packs
        .filter(
          (p) =>
            !p.loaded &&
            p.available &&
            p.state.status !== "loading" &&
            p.state.status !== "error",
        )
        .map((p) => p.language)
        .join(" ")
    : "";
  useEffect(() => {
    for (const language of due.split(" ")) {
      if (isOptionalLanguage(language)) void load(language);
    }
  }, [due, load]);
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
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
