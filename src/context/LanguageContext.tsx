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
  LANGUAGES,
  PRIMARY_LANGUAGE,
  type LanguageChoice,
  type LanguageCode,
} from "../lib/languages";
import type { YoungerFutharkVariant } from "../lib/pairings";
import { readStoredData, writeStoredData } from "../lib/storage";
import { useWurda, type LanguageLoadState } from "./WurdaContext";

export interface LanguagePack {
  /** Whether this build offers the pack at all. */
  available: boolean;
  loaded: boolean;
  sizeBytes: number | null;
  entryCount: number | null;
  state: LanguageLoadState;
}

export type LanguagePacks = Readonly<Record<LanguageCode, LanguagePack>>;

export interface LanguageContextValue {
  languageChoice: LanguageChoice;
  setLanguageChoice: (choice: LanguageChoice) => void;
  yfVariant: YoungerFutharkVariant;
  setYfVariant: (variant: YoungerFutharkVariant) => void;
  packs: LanguagePacks;
  loadLanguage: (language: LanguageCode, forceReload?: boolean) => Promise<boolean>;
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

const READY_STATE: LanguageLoadState = { ...IDLE_STATE, status: "ready" };

function buildPacks(make: (code: LanguageCode) => LanguagePack): LanguagePacks {
  return Object.fromEntries(LANGUAGES.map((l) => [l.code, make(l.code)])) as Record<
    LanguageCode,
    LanguagePack
  >;
}

const LanguageContext = createContext<LanguageContextValue>({
  languageChoice: PRIMARY_LANGUAGE,
  setLanguageChoice: () => {},
  yfVariant: "long-branch",
  setYfVariant: () => {},
  packs: buildPacks(() => ({
    available: false,
    loaded: false,
    sizeBytes: null,
    entryCount: null,
    state: IDLE_STATE,
  })),
  loadLanguage: async () => false,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { status, meta, loadedLanguages, languageStates, ensureLanguage } = useWurda();

  const [languageChoice, setLanguageChoiceState] = useState<LanguageChoice>(() => {
    const stored = readStoredData();
    return stored.languageChoice ?? PRIMARY_LANGUAGE;
  });

  const [yfVariant, setYfVariantState] = useState<YoungerFutharkVariant>(() => {
    const stored = readStoredData();
    return stored.youngerFutharkVariant ?? "long-branch";
  });

  const optionalPacks = meta?.packMeta.optionalPacks;
  const packs = useMemo(
    () =>
      buildPacks((code) => {
        const packMeta = optionalPacks?.[code];
        const loaded = loadedLanguages.includes(code);
        return {
          available: Boolean(packMeta?.file) || loaded,
          loaded,
          sizeBytes: typeof packMeta?.size === "number" ? packMeta.size : null,
          entryCount: typeof packMeta?.entryCount === "number" ? packMeta.entryCount : null,
          state: languageStates[code] ?? (loaded ? READY_STATE : IDLE_STATE),
        };
      }),
    [optionalPacks, loadedLanguages, languageStates],
  );

  const loadLanguage = useCallback(
    (language: LanguageCode, forceReload = false) => {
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

  // Load the pack of the persisted or selected language once the engine is ready.
  const chosen = packs[languageChoice];
  const chosenIsIdle = chosen.available && !chosen.loaded && chosen.state.status === "idle";
  useEffect(() => {
    if (status !== "ready" || !chosenIsIdle) return;
    void loadLanguage(languageChoice);
  }, [status, chosenIsIdle, languageChoice, loadLanguage]);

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

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

/**
 * Loads the packs that a page needs, for example for a link to an Old Norse
 * entry, and returns the languages that are not loaded yet.
 */
export function useRequiredLanguages(
  needed: readonly (LanguageCode | null | undefined)[],
): LanguageCode[] {
  const { status } = useWurda();
  const { packs, loadLanguage } = useLanguage();
  const missing = LANGUAGES.map((l) => l.code).filter(
    (code) => code !== PRIMARY_LANGUAGE && needed.includes(code) && !packs[code].loaded,
  );
  const toLoad = missing
    .filter((code) => packs[code].available && packs[code].state.status === "idle")
    .join(" ");

  useEffect(() => {
    if (status !== "ready" || !toLoad) return;
    for (const code of toLoad.split(" ")) {
      void loadLanguage(code as LanguageCode);
    }
  }, [status, toLoad, loadLanguage]);

  return missing;
}
