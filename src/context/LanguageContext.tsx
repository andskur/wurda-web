import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import type { LanguageChoice, YoungerFutharkVariant } from "../lib/pairings";
import { readStoredData, writeStoredData } from "../lib/storage";
import { useWurda, type LanguageLoadState } from "./WurdaContext";

export interface OldNorsePackSummary {
  available: boolean;
  sizeBytes: number | null;
  entryCount: number | null;
  loaded: boolean;
}

export interface LanguageContextValue {
  languageChoice: LanguageChoice;
  setLanguageChoice: (choice: LanguageChoice) => void;
  yfVariant: YoungerFutharkVariant;
  setYfVariant: (variant: YoungerFutharkVariant) => void;
  oldNorseState: LanguageLoadState;
  oldNorsePack: OldNorsePackSummary;
  loadOldNorse: (forceReload?: boolean) => Promise<boolean>;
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

const LanguageContext = createContext<LanguageContextValue>({
  languageChoice: "gem-pro",
  setLanguageChoice: () => {},
  yfVariant: "long-branch",
  setYfVariant: () => {},
  oldNorseState: IDLE_STATE,
  oldNorsePack: { available: false, sizeBytes: null, entryCount: null, loaded: false },
  loadOldNorse: async () => false,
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

  const nonMeta = meta?.packMeta.optionalPacks?.non;
  const companionMetas = Object.values(meta?.packMeta.optionalPacks ?? {}).filter(
    (m) => m.companionOf === "non",
  );
  const nonLoaded = loadedLanguages.includes("non");
  const oldNorseState = languageStates.non ?? (nonLoaded ? { ...IDLE_STATE, status: "ready" } : IDLE_STATE);

  const loadOldNorse = useCallback(
    (forceReload = false) => {
      if (status !== "ready") return Promise.resolve(false);
      return ensureLanguage("non", { forceReload });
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

  // Automatically load the Old Norse pack when the user's persisted or selected
  // language choice needs it and the engine is ready.
  useEffect(() => {
    if (status !== "ready") return;
    if (languageChoice !== "non") return;
    if (nonLoaded) return;
    if (!nonMeta) return;
    if (oldNorseState.status === "loading" || oldNorseState.status === "error") return;
    void ensureLanguage("non");
  }, [status, languageChoice, nonLoaded, nonMeta, oldNorseState.status, ensureLanguage]);

  const oldNorsePack: OldNorsePackSummary = {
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
  };

  return (
    <LanguageContext.Provider
      value={{
        languageChoice,
        setLanguageChoice,
        yfVariant,
        setYfVariant,
        oldNorseState,
        oldNorsePack,
        loadOldNorse,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
