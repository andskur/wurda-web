import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import type { DraftRecord } from "../lib/draft";
import {
  parseAndMergeImport,
  removeDraftRecord,
  removeWordRecord,
  saveWordRecord,
  serializeExport,
  type ImportResult,
} from "../lib/exportImport";
import {
  readStoredData,
  subscribeStoredData,
  writeStoredData,
  type SavedWordRecord,
} from "../lib/storage";

interface SavedContextValue {
  savedWords: SavedWordRecord[];
  drafts: DraftRecord[];
  totalCount: number;
  isSaved: (entryId: string) => boolean;
  saveWord: (entryId: string) => void;
  removeWord: (entryId: string) => void;
  toggleSavedWord: (entryId: string) => void;
  removeDraft: (draftId: string) => void;
  exportJson: () => string;
  importJson: (rawJson: string) => ImportResult;
  refreshFromStorage: () => void;
}

const SavedContext = createContext<SavedContextValue | null>(null);

export function SavedProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState(() => {
    const data = readStoredData();
    return { savedWords: data.savedWords, drafts: data.drafts };
  });

  const refreshFromStorage = useCallback(() => {
    const data = readStoredData();
    setSnapshot({ savedWords: data.savedWords, drafts: data.drafts });
  }, []);

  useEffect(() => {
    return subscribeStoredData((data) => {
      setSnapshot({ savedWords: data.savedWords, drafts: data.drafts });
    });
  }, []);

  const savedIdSet = useMemo(
    () => new Set(snapshot.savedWords.map((w) => w.entryId)),
    [snapshot.savedWords],
  );

  const isSaved = useCallback((entryId: string) => savedIdSet.has(entryId), [savedIdSet]);

  const saveWord = useCallback((entryId: string) => {
    const next = saveWordRecord(entryId);
    setSnapshot({ savedWords: next.savedWords, drafts: next.drafts });
  }, []);

  const removeWord = useCallback((entryId: string) => {
    const next = removeWordRecord(entryId);
    setSnapshot({ savedWords: next.savedWords, drafts: next.drafts });
  }, []);

  const toggleSavedWord = useCallback(
    (entryId: string) => {
      if (savedIdSet.has(entryId)) {
        removeWord(entryId);
      } else {
        saveWord(entryId);
      }
    },
    [savedIdSet, saveWord, removeWord],
  );

  const removeDraft = useCallback((draftId: string) => {
    const next = removeDraftRecord(draftId);
    setSnapshot({ savedWords: next.savedWords, drafts: next.drafts });
  }, []);

  const exportJson = useCallback(() => {
    const latest = readStoredData();
    return serializeExport(latest);
  }, []);

  const importJson = useCallback((rawJson: string): ImportResult => {
    const latest = readStoredData();
    const result = parseAndMergeImport(rawJson, latest);
    if (result.ok) {
      writeStoredData(result.next);
      setSnapshot({ savedWords: result.next.savedWords, drafts: result.next.drafts });
    }
    return result;
  }, []);

  const value = useMemo<SavedContextValue>(
    () => ({
      savedWords: snapshot.savedWords,
      drafts: snapshot.drafts,
      totalCount: snapshot.savedWords.length + snapshot.drafts.length,
      isSaved,
      saveWord,
      removeWord,
      toggleSavedWord,
      removeDraft,
      exportJson,
      importJson,
      refreshFromStorage,
    }),
    [
      snapshot,
      isSaved,
      saveWord,
      removeWord,
      toggleSavedWord,
      removeDraft,
      exportJson,
      importJson,
      refreshFromStorage,
    ],
  );

  return <SavedContext.Provider value={value}>{children}</SavedContext.Provider>;
}

export function useSaved(): SavedContextValue {
  const ctx = useContext(SavedContext);
  if (!ctx) {
    throw new Error("useSaved must be used inside SavedProvider");
  }
  return ctx;
}
