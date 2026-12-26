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
  appendDraftItem,
  createDraftRecord,
  moveDraftItem,
  removeDraftItem,
  replaceDraftItem,
  toggleDraftLineBreak,
  updateDraftItem,
  type DraftItem,
  type DraftRecord,
  type DraftSeparator,
} from "../lib/draft";
import {
  languageForEntryId,
  languageForPairing,
  pairingForLanguage,
  PGMC_PAIRING,
  type LanguageCode,
} from "../lib/pairings";
import {
  generateId,
  readStoredData,
  subscribeStoredData,
  writeStoredData,
} from "../lib/storage";

export interface PendingDraftLanguageSwitch {
  currentPairing: string;
  targetLanguage: LanguageCode;
  targetPairing: string;
  entryId: string;
  form: string;
  runicText?: string | null;
  slot: string | null;
}

interface DraftContextValue {
  drafts: DraftRecord[];
  activeDraft: DraftRecord;
  pendingLanguageSwitch: PendingDraftLanguageSwitch | null;
  confirmLanguageSwitch: () => void;
  cancelLanguageSwitch: () => void;
  selectDraft: (draftId: string) => void;
  startNewDraft: (name?: string, pairing?: string) => DraftRecord;
  renameDraft: (name: string) => void;
  setSeparator: (separator: DraftSeparator) => void;
  setPairing: (pairing: string) => void;
  addEntryItem: (input: {
    entryId: string;
    form: string;
    runicText?: string | null;
    slot?: string | null;
  }) => void;
  addFreeItem: (text: string) => void;
  updateItemForm: (
    itemId: string,
    form: string,
    slot: string | null,
    runicText?: string | null,
  ) => void;
  replaceItemWithEntry: (
    itemId: string,
    input: { entryId: string; form: string; runicText?: string | null; slot?: string | null },
  ) => void;
  replaceItemWithFree: (itemId: string, text: string) => void;
  removeItem: (itemId: string) => void;
  moveItem: (itemId: string, delta: -1 | 1) => void;
  toggleLineBreak: (itemId: string) => void;
  saveCurrentDraft: () => void;
  deleteDraft: (draftId: string) => DraftRecord | null;
  restoreDraft: (draft: DraftRecord) => void;
}

const DraftContext = createContext<DraftContextValue | null>(null);

function loadDraftState(): { drafts: DraftRecord[]; activeDraftId: string | null } {
  const data = readStoredData();
  return { drafts: data.drafts, activeDraftId: data.activeDraftId };
}

function makeScratchDraft(pairing?: string): DraftRecord {
  const base = createDraftRecord(generateId("draft"), "");
  return pairing ? { ...base, pairing } : base;
}

export function DraftProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{
    drafts: DraftRecord[];
    activeDraftId: string | null;
    scratch: DraftRecord;
  }>(() => {
    const initial = loadDraftState();
    return {
      drafts: initial.drafts,
      activeDraftId: initial.activeDraftId,
      scratch: makeScratchDraft(),
    };
  });
  const [pendingLanguageSwitch, setPendingLanguageSwitch] =
    useState<PendingDraftLanguageSwitch | null>(null);

  useEffect(() => {
    return subscribeStoredData((data) => {
      setState((prev) => ({
        ...prev,
        drafts: data.drafts,
        activeDraftId:
          data.activeDraftId && data.drafts.some((d) => d.id === data.activeDraftId)
            ? data.activeDraftId
            : null,
      }));
    });
  }, []);

  const persistDraftUpdate = useCallback((updater: (draft: DraftRecord) => DraftRecord) => {
    const latest = readStoredData();
    const existing =
      latest.activeDraftId !== null
        ? latest.drafts.find((d) => d.id === latest.activeDraftId) ?? null
        : null;

    if (existing) {
      const updated = updater(existing);
      writeStoredData({
        ...latest,
        drafts: latest.drafts.map((d) => (d.id === updated.id ? updated : d)),
        activeDraftId: updated.id,
      });
      return updated;
    }

    const base = makeScratchDraft();
    const updated = updater(base);
    writeStoredData({
      ...latest,
      drafts: [...latest.drafts, updated],
      activeDraftId: updated.id,
    });
    return updated;
  }, []);

  const activeDraft = useMemo(() => {
    if (state.activeDraftId) {
      const found = state.drafts.find((d) => d.id === state.activeDraftId);
      if (found) return found;
    }
    return state.scratch;
  }, [state]);

  const selectDraft = useCallback((draftId: string) => {
    const latest = readStoredData();
    if (!latest.drafts.some((d) => d.id === draftId)) return;
    setPendingLanguageSwitch(null);
    writeStoredData({ ...latest, activeDraftId: draftId });
  }, []);

  const startNewDraft = useCallback((name = "", pairing?: string): DraftRecord => {
    const base = createDraftRecord(generateId("draft"), name);
    const fresh = pairing ? { ...base, pairing } : base;
    const latest = readStoredData();
    setPendingLanguageSwitch(null);
    writeStoredData({
      ...latest,
      activeDraftId: null,
    });
    setState((prev) => ({
      ...prev,
      activeDraftId: null,
      scratch: fresh,
    }));
    return fresh;
  }, []);

  const renameDraft = useCallback(
    (name: string) => {
      const latest = readStoredData();
      if (latest.activeDraftId && latest.drafts.some((d) => d.id === latest.activeDraftId)) {
        persistDraftUpdate((d) => ({ ...d, name, updatedAt: new Date().toISOString() }));
      } else {
        setState((prev) => ({
          ...prev,
          scratch: { ...prev.scratch, name, updatedAt: new Date().toISOString() },
        }));
      }
    },
    [persistDraftUpdate],
  );

  const setSeparator = useCallback(
    (separator: DraftSeparator) => {
      const latest = readStoredData();
      if (latest.activeDraftId && latest.drafts.some((d) => d.id === latest.activeDraftId)) {
        persistDraftUpdate((d) => ({ ...d, separator, updatedAt: new Date().toISOString() }));
      } else {
        setState((prev) => ({
          ...prev,
          scratch: { ...prev.scratch, separator, updatedAt: new Date().toISOString() },
        }));
      }
    },
    [persistDraftUpdate],
  );

  const setPairing = useCallback(
    (pairing: string) => {
      const latest = readStoredData();
      if (latest.activeDraftId && latest.drafts.some((d) => d.id === latest.activeDraftId)) {
        persistDraftUpdate((d) => ({ ...d, pairing, updatedAt: new Date().toISOString() }));
      } else {
        setState((prev) => ({
          ...prev,
          scratch: { ...prev.scratch, pairing, updatedAt: new Date().toISOString() },
        }));
      }
    },
    [persistDraftUpdate],
  );

  const addEntryItem = useCallback(
    (input: { entryId: string; form: string; runicText?: string | null; slot?: string | null }) => {
      const entryLang = languageForEntryId(input.entryId);
      const latest = readStoredData();
      const existing =
        latest.activeDraftId !== null
          ? latest.drafts.find((d) => d.id === latest.activeDraftId) ?? null
          : null;
      const currentDraft = existing ?? state.scratch;
      const currentPairing = currentDraft.pairing ?? PGMC_PAIRING;
      const currentLang = languageForPairing(currentPairing) ?? "gem-pro";

      if (entryLang && currentDraft.items.length > 0 && entryLang !== currentLang) {
        const stored = readStoredData();
        const targetPairing =
          pairingForLanguage(entryLang, stored.youngerFutharkVariant ?? "long-branch") ??
          PGMC_PAIRING;
        setPendingLanguageSwitch({
          currentPairing,
          targetLanguage: entryLang,
          targetPairing,
          entryId: input.entryId,
          form: input.form,
          runicText: input.runicText ?? null,
          slot: input.slot ?? null,
        });
        return;
      }

      const item: DraftItem = {
        id: generateId("item"),
        kind: "entry",
        entryId: input.entryId,
        form: input.form,
        ...(input.runicText ? { runicText: input.runicText } : {}),
        slot: input.slot ?? null,
        lineBreakAfter: false,
      };
      if (entryLang && currentDraft.items.length === 0 && entryLang !== currentLang) {
        const stored = readStoredData();
        const adoptedPairing =
          pairingForLanguage(entryLang, stored.youngerFutharkVariant ?? "long-branch") ??
          PGMC_PAIRING;
        persistDraftUpdate((d) => ({
          ...appendDraftItem(d, item),
          pairing: adoptedPairing,
        }));
        return;
      }
      persistDraftUpdate((d) => {
        const next = appendDraftItem(d, item);
        return d.pairing ? next : { ...next, pairing: currentPairing };
      });
    },
    [persistDraftUpdate, state.scratch],
  );

  const confirmLanguageSwitch = useCallback(() => {
    if (!pendingLanguageSwitch) return;
    const pending = pendingLanguageSwitch;
    setPendingLanguageSwitch(null);
    const fresh = makeScratchDraft(pending.targetPairing);
    const item: DraftItem = {
      id: generateId("item"),
      kind: "entry",
      entryId: pending.entryId,
      form: pending.form,
      ...(pending.runicText ? { runicText: pending.runicText } : {}),
      slot: pending.slot,
      lineBreakAfter: false,
    };
    const created = appendDraftItem(fresh, item);
    const latest = readStoredData();
    writeStoredData({
      ...latest,
      drafts: [...latest.drafts, created],
      activeDraftId: created.id,
    });
  }, [pendingLanguageSwitch]);

  const cancelLanguageSwitch = useCallback(() => {
    setPendingLanguageSwitch(null);
  }, []);

  const addFreeItem = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const item: DraftItem = {
        id: generateId("item"),
        kind: "free",
        text: trimmed,
        lineBreakAfter: false,
      };
      persistDraftUpdate((d) => appendDraftItem(d, item));
    },
    [persistDraftUpdate],
  );

  const updateItemForm = useCallback(
    (itemId: string, form: string, slot: string | null, runicText?: string | null) => {
      persistDraftUpdate((d) =>
        updateDraftItem(d, itemId, (item) =>
          item.kind === "entry"
            ? { ...item, form, slot, runicText: runicText ?? null }
            : item,
        ),
      );
    },
    [persistDraftUpdate],
  );

  const replaceItemWithEntry = useCallback(
    (
      itemId: string,
      input: { entryId: string; form: string; runicText?: string | null; slot?: string | null },
    ) => {
      persistDraftUpdate((d) =>
        replaceDraftItem(d, itemId, {
          id: itemId,
          kind: "entry",
          entryId: input.entryId,
          form: input.form,
          ...(input.runicText ? { runicText: input.runicText } : {}),
          slot: input.slot ?? null,
          lineBreakAfter: false,
        }),
      );
    },
    [persistDraftUpdate],
  );

  const replaceItemWithFree = useCallback(
    (itemId: string, text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      persistDraftUpdate((d) =>
        replaceDraftItem(d, itemId, {
          id: itemId,
          kind: "free",
          text: trimmed,
          lineBreakAfter: false,
        }),
      );
    },
    [persistDraftUpdate],
  );

  const removeItem = useCallback(
    (itemId: string) => {
      persistDraftUpdate((d) => removeDraftItem(d, itemId));
    },
    [persistDraftUpdate],
  );

  const moveItem = useCallback(
    (itemId: string, delta: -1 | 1) => {
      persistDraftUpdate((d) => moveDraftItem(d, itemId, delta));
    },
    [persistDraftUpdate],
  );

  const toggleLineBreak = useCallback(
    (itemId: string) => {
      persistDraftUpdate((d) => toggleDraftLineBreak(d, itemId));
    },
    [persistDraftUpdate],
  );

  const saveCurrentDraft = useCallback(() => {
    const latest = readStoredData();
    const existing =
      latest.activeDraftId !== null
        ? latest.drafts.find((d) => d.id === latest.activeDraftId) ?? null
        : null;
    if (existing) {
      writeStoredData({
        ...latest,
        drafts: latest.drafts.map((d) =>
          d.id === existing.id ? { ...d, updatedAt: new Date().toISOString() } : d,
        ),
        activeDraftId: existing.id,
      });
      return;
    }
    const saved: DraftRecord = {
      ...activeDraft,
      updatedAt: new Date().toISOString(),
    };
    writeStoredData({
      ...latest,
      drafts: [...latest.drafts, saved],
      activeDraftId: saved.id,
    });
  }, [activeDraft]);

  const deleteDraft = useCallback((draftId: string): DraftRecord | null => {
    const latest = readStoredData();
    const target = latest.drafts.find((d) => d.id === draftId) ?? null;
    if (!target) return null;
    const remaining = latest.drafts.filter((d) => d.id !== draftId);
    writeStoredData({
      ...latest,
      drafts: remaining,
      activeDraftId:
        latest.activeDraftId === draftId ? (remaining[0]?.id ?? null) : latest.activeDraftId,
    });
    return target;
  }, []);

  const restoreDraft = useCallback((draft: DraftRecord) => {
    const latest = readStoredData();
    const exists = latest.drafts.some((d) => d.id === draft.id);
    const nextDrafts = exists ? latest.drafts : [...latest.drafts, draft];
    writeStoredData({
      ...latest,
      drafts: nextDrafts,
      activeDraftId: draft.id,
    });
  }, []);

  const value = useMemo<DraftContextValue>(
    () => ({
      drafts: state.drafts,
      activeDraft,
      pendingLanguageSwitch,
      confirmLanguageSwitch,
      cancelLanguageSwitch,
      selectDraft,
      startNewDraft,
      renameDraft,
      setSeparator,
      setPairing,
      addEntryItem,
      addFreeItem,
      updateItemForm,
      replaceItemWithEntry,
      replaceItemWithFree,
      removeItem,
      moveItem,
      toggleLineBreak,
      saveCurrentDraft,
      deleteDraft,
      restoreDraft,
    }),
    [
      state.drafts,
      activeDraft,
      pendingLanguageSwitch,
      confirmLanguageSwitch,
      cancelLanguageSwitch,
      selectDraft,
      startNewDraft,
      renameDraft,
      setSeparator,
      setPairing,
      addEntryItem,
      addFreeItem,
      updateItemForm,
      replaceItemWithEntry,
      replaceItemWithFree,
      removeItem,
      moveItem,
      toggleLineBreak,
      saveCurrentDraft,
      deleteDraft,
      restoreDraft,
    ],
  );

  return <DraftContext.Provider value={value}>{children}</DraftContext.Provider>;
}

export function useDraft(): DraftContextValue {
  const ctx = useContext(DraftContext);
  if (!ctx) {
    throw new Error("useDraft must be used inside DraftProvider");
  }
  return ctx;
}
