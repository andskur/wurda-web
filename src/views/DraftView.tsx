import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { CopyButton } from "../components/CopyButton";
import { LabelPill } from "../components/LabelPill";
import { InscriptionAttribution } from "../components/InscriptionAttribution";
import { DraftSkeleton } from "../components/PageSkeleton";
import { useDraft } from "../context/DraftContext";
import { useRequiredLanguages } from "../context/LanguageContext";
import { useTabs } from "../context/TabsContext";
import { useWurda } from "../context/WurdaContext";
import {
  buildPairingOptions,
  isStavelessPairing,
  languageSettings,
  scriptClassForPairing,
  scriptLangForPairing,
  signNoun,
  languageForEntryId,
  languageForPairing,
  languageLabel,
  pairingDisplayLabel,
  PGMC_PAIRING,
} from "../lib/pairings";
import {
  DRAFT_SEPARATORS,
  buildDraftStaveGroups,
  countRunesWithoutSeparators,
  draftItemText,
  draftSeparatorChar,
  findSharedInscriptions,
  formatDraftTransliteration,
  groupDraftIntoLines,
  type DraftItem,
  type DraftRecord,
} from "../lib/draft";
import { entryHref, normalizeLemmaForDisplay, renderLemma } from "../lib/format";
import { primaryMeaningOrFallback } from "../lib/glosses";
import { inscriptionHref } from "../lib/inscriptionsFormat";
import { draftToMetreWords } from "../lib/metre";
import {
  buildAlliterateRequest,
  buildEntryRequest,
  buildParadigmRequest,
  buildSearchRequest,
  buildWriteRequest,
} from "../lib/requests";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import { resolveDraftItemForWrite } from "../lib/draftResolve";
import "../styles/draft.css";
import type {
  AttestsResult,
  EntryDetail,
  ParadigmResult,
  SearchHit,
  StaveInfo,
} from "../wasm/pkg/web/types";

interface ItemEnrichment {
  runes: string | null;
  runeCount: number;
  stave: StaveInfo | null;
}

interface EntryMeta {
  detail: EntryDetail;
  paradigm: ParadigmResult | null;
  attestations: AttestsResult | null;
}

export function DraftView() {
  usePageTitle(formatPageTitle("Draft inscription"));
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = searchParams.get("id");
  const { status, client, meta } = useWurda();
  const { setActiveTabTitle } = useTabs();

  const {
    drafts,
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
  } = useDraft();

  const pairing = activeDraft.pairing ?? PGMC_PAIRING;
  const draftLanguage = languageForPairing(pairing) ?? "gem-pro";
  const staveless = isStavelessPairing(pairing);
  const scriptClass = scriptClassForPairing(pairing);
  // A draft downloads the dictionaries of its script and of its words.
  const waitingPack = useRequiredLanguages([
    draftLanguage,
    ...activeDraft.items.map((item) =>
      item.kind === "entry" ? languageForEntryId(item.entryId) : null,
    ),
  ]);
  const waitingLanguage = waitingPack?.available ? waitingPack.language : null;
  const pairingOptions = useMemo(() => buildPairingOptions(meta), [meta]);

  const [dictQuery, setDictQuery] = useState("");
  const [dictHits, setDictHits] = useState<SearchHit[]>([]);
  const [freeText, setFreeText] = useState("");
  const [freeError, setFreeError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState(false);
  const [deletedUndo, setDeletedUndo] = useState<DraftRecord | null>(null);

  const [replacingItemId, setReplacingItemId] = useState<string | null>(null);
  const [replaceQuery, setReplaceQuery] = useState("");
  const [replaceHits, setReplaceHits] = useState<SearchHit[]>([]);
  const [replaceError, setReplaceError] = useState<string | null>(null);

  const [itemInfo, setItemInfo] = useState<Record<string, ItemEnrichment>>({});
  const [entryMeta, setEntryMeta] = useState<Record<string, EntryMeta>>({});

  useEffect(() => {
    if (requestedId && drafts.some((d) => d.id === requestedId) && activeDraft.id !== requestedId) {
      selectDraft(requestedId);
    }
  }, [requestedId, drafts, activeDraft.id, selectDraft]);

  useEffect(() => {
    const title = activeDraft.name.trim();
    setActiveTabTitle(title ? `Draft: ${title}` : "Draft");
  }, [activeDraft.name, setActiveTabTitle]);

  // Live dictionary search for adding a word.
  useEffect(() => {
    const trimmed = dictQuery.trim();
    if (!trimmed || status !== "ready" || !client) return;
    let active = true;
    const timer = window.setTimeout(() => {
      client
        .search(buildSearchRequest({ query: trimmed, language: draftLanguage, limit: 6 }))
        .then((env) => {
          if (!active) return;
          setDictHits(env.ok ? env.result.hits : []);
        })
        .catch(() => {
          if (active) setDictHits([]);
        });
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [dictQuery, draftLanguage, status, client]);

  // Live dictionary search for "Try here instead".
  useEffect(() => {
    const trimmed = replaceQuery.trim();
    if (!replacingItemId || !trimmed || status !== "ready" || !client) return;
    let active = true;
    const timer = window.setTimeout(() => {
      client
        .search(buildSearchRequest({ query: trimmed, language: draftLanguage, limit: 5 }))
        .then((env) => {
          if (!active) return;
          setReplaceHits(env.ok ? env.result.hits : []);
        })
        .catch(() => {
          if (active) setReplaceHits([]);
        });
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [replacingItemId, replaceQuery, draftLanguage, status, client]);

  // Compute runes and stave for every item in the active draft.
  const itemsSignature = useMemo(
    () =>
      activeDraft.items
        .map((item) =>
          item.kind === "entry"
            ? `${item.id}:${item.form}:${item.slot ?? ""}:${item.runicText ?? ""}`
            : `${item.id}:${item.text}`,
        )
        .join("|"),
    [activeDraft.items],
  );

  useEffect(() => {
    if (status !== "ready" || !client || activeDraft.items.length === 0) return;
    if (waitingLanguage) return;
    let active = true;

    async function computeItems() {
      const updates: Record<string, ItemEnrichment> = {};
      const paradigmCache = new Map<string, ParadigmResult | null>();
      await Promise.all(
        activeDraft.items.map(async (item) => {
          const text = draftItemText(item);
          const { args, resolved } = await resolveDraftItemForWrite(
            client!,
            item,
            pairing,
            paradigmCache,
          );
          if (active && resolved && item.kind === "entry") {
            updateItemForm(item.id, item.form, resolved.slot, resolved.runicText);
          }
          const key = `${item.id}:${text}`;
          let runes: string | null = null;
          let stave: StaveInfo | null = null;
          try {
            const wEnv = await client!.write(
              buildWriteRequest({
                ...args,
                pairing,
                separator: "none",
                trace: false,
                maxAlternatives: 0,
              }),
            );
            if (wEnv.ok) {
              runes = wEnv.result.text;
            }
          } catch {
            runes = null;
          }
          try {
            const aEnv = await client!.alliterate(
              buildAlliterateRequest({ word: text, language: draftLanguage, limit: 1 }),
            );
            if (aEnv.ok) {
              stave = aEnv.result.stave;
            }
          } catch {
            stave = null;
          }
          updates[key] = {
            runes,
            runeCount: runes ? countRunesWithoutSeparators(runes) : 0,
            stave,
          };
        }),
      );
      if (active) {
        setItemInfo((prev) => ({ ...prev, ...updates }));
      }
    }

    void computeItems();
    return () => {
      active = false;
    };
  }, [
    status,
    client,
    pairing,
    draftLanguage,
    activeDraft.items,
    itemsSignature,
    updateItemForm,
    waitingLanguage,
  ]);

  // Fetch entry detail, paradigm forms, and accepted attestations for dictionary items.
  const uniqueEntryIds = useMemo(() => {
    const set = new Set<string>();
    for (const item of activeDraft.items) {
      if (item.kind === "entry") set.add(item.entryId);
    }
    return Array.from(set);
  }, [activeDraft.items]);

  useEffect(() => {
    if (status !== "ready" || !client || uniqueEntryIds.length === 0) return;
    let active = true;

    async function loadEntries() {
      const missing = uniqueEntryIds.filter((id) => !(id in entryMeta));
      if (missing.length === 0) return;
      const updates: Record<string, EntryMeta> = {};
      await Promise.all(
        missing.map(async (entryId) => {
          try {
            const [entryEnv, parEnv, attEnv] = await Promise.all([
              client!.entry(buildEntryRequest({ idOrLemma: entryId, withRunes: false })),
              client!.paradigm(buildParadigmRequest(entryId)),
              client!.attestations(entryId),
            ]);
            if (entryEnv.ok && "found" in entryEnv.result) {
              updates[entryId] = {
                detail: entryEnv.result.found,
                paradigm: parEnv.ok ? parEnv.result : null,
                attestations: attEnv.ok ? attEnv.result : null,
              };
            }
          } catch {
            // Skip failed lookups cleanly.
          }
        }),
      );
      if (active && Object.keys(updates).length > 0) {
        setEntryMeta((prev) => ({ ...prev, ...updates }));
      }
    }

    void loadEntries();
    return () => {
      active = false;
    };
  }, [status, client, uniqueEntryIds, entryMeta, waitingLanguage]);

  async function handleAddFreeWord(event: FormEvent) {
    event.preventDefault();
    const trimmed = freeText.trim();
    if (!trimmed || !client || status !== "ready") return;
    setFreeError(null);
    try {
      const env = await client.write(
        buildWriteRequest({
          textOrId: trimmed,
          pairing,
          separator: "none",
          trace: false,
          maxAlternatives: 0,
        }),
      );
      if (!env.ok) {
        setFreeError(env.error.message);
        return;
      }
      addFreeItem(trimmed);
      setFreeText("");
      setFeedback(`Added "${trimmed}" (not in the dictionary).`);
    } catch (err) {
      setFreeError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleReplaceWithFree(itemId: string) {
    const trimmed = replaceQuery.trim();
    if (!trimmed || !client || status !== "ready") return;
    setReplaceError(null);
    try {
      const env = await client.write(
        buildWriteRequest({
          textOrId: trimmed,
          pairing,
          separator: "none",
          trace: false,
          maxAlternatives: 0,
        }),
      );
      if (!env.ok) {
        setReplaceError(env.error.message);
        return;
      }
      replaceItemWithFree(itemId, trimmed);
      setReplacingItemId(null);
      setReplaceQuery("");
      setReplaceHits([]);
    } catch (err) {
      setReplaceError(err instanceof Error ? err.message : String(err));
    }
  }

  function handleSaveDraft() {
    saveCurrentDraft();
    setFeedback("Draft saved in this browser.");
  }

  function handleNewDraft() {
    startNewDraft("");
    setSearchParams({}, { replace: true });
    setPendingDelete(false);
    setFeedback("Started a new empty draft.");
  }

  function handleOpenDraft(id: string) {
    if (!id) return;
    selectDraft(id);
    setSearchParams({ id }, { replace: true });
    setPendingDelete(false);
  }

  function handleConfirmDelete() {
    const removed = deleteDraft(activeDraft.id);
    setPendingDelete(false);
    if (removed) {
      setDeletedUndo(removed);
      setSearchParams({}, { replace: true });
      setFeedback(`Deleted "${removed.name.trim() || "Untitled draft"}".`);
    }
  }

  function handleUndoDelete() {
    if (!deletedUndo) return;
    restoreDraft(deletedUndo);
    setSearchParams({ id: deletedUndo.id }, { replace: true });
    setDeletedUndo(null);
    setFeedback("Draft restored.");
  }

  function handleCheckMetre() {
    navigate("/metre?source=draft", {
      state: {
        draftWords: draftToMetreWords(activeDraft.items),
        draftText: formatDraftTransliteration(activeDraft.items),
        draftName: activeDraft.name,
        draftLanguage,
      },
    });
  }

  function handleScriptChange(nextPairing: string) {
    const nextLang = languageForPairing(nextPairing) ?? "gem-pro";
    if (activeDraft.items.length > 0 && nextLang !== draftLanguage) {
      setFeedback(
        `A draft uses one script (${pairingDisplayLabel(pairing, meta)}). Start a new draft to write in ${languageLabel(nextLang)}.`,
      );
      return;
    }
    setPairing(nextPairing);
    setItemInfo({});
  }

  const lines = useMemo(() => groupDraftIntoLines(activeDraft.items), [activeDraft.items]);
  const sepChar = draftSeparatorChar(activeDraft.separator);

  const renderedRuneLines = useMemo(
    () =>
      lines.map((line) =>
        line
          .map((item) => itemInfo[`${item.id}:${draftItemText(item)}`]?.runes ?? "")
          .filter(Boolean)
          .join(sepChar),
      ),
    [lines, itemInfo, sepChar],
  );

  const allRunesText = renderedRuneLines.join("\n");
  const translitText = useMemo(
    () => formatDraftTransliteration(activeDraft.items),
    [activeDraft.items],
  );
  const totalRunes = useMemo(
    () =>
      activeDraft.items.reduce(
        (sum, item) => sum + (itemInfo[`${item.id}:${draftItemText(item)}`]?.runeCount ?? 0),
        0,
      ),
    [activeDraft.items, itemInfo],
  );

  const staveMap = useMemo(() => {
    const map = new Map<string, StaveInfo>();
    for (const item of activeDraft.items) {
      const info = itemInfo[`${item.id}:${draftItemText(item)}`];
      if (info?.stave) {
        map.set(item.id, info.stave);
      }
    }
    return map;
  }, [activeDraft.items, itemInfo]);

  const staveGroups = useMemo(
    () => buildDraftStaveGroups(activeDraft.items, staveMap),
    [activeDraft.items, staveMap],
  );

  const sharedInscriptions = useMemo(() => {
    const byEntry = new Map<
      string,
      { label: string; attestations: readonly { inscription_id: string; signum: string }[] }
    >();
    for (const entryId of uniqueEntryIds) {
      const loaded = entryMeta[entryId];
      if (!loaded?.attestations) continue;
      byEntry.set(entryId, {
        label: renderLemma(loaded.detail.lemma, loaded.detail.label),
        attestations: loaded.attestations.attestations,
      });
    }
    return findSharedInscriptions(byEntry);
  }, [uniqueEntryIds, entryMeta]);

  const inscriptionsSources = useMemo(() => {
    const matchedIds = new Set(sharedInscriptions.map((m) => m.inscriptionId));
    const list = [];
    for (const entryId of uniqueEntryIds) {
      const atts = entryMeta[entryId]?.attestations?.attestations ?? [];
      for (const att of atts) {
        if (matchedIds.has(att.inscription_id) && att.source) {
          list.push(att.source);
        }
      }
    }
    if (list.length > 0) return list;
    for (const entryId of uniqueEntryIds) {
      const srcs = entryMeta[entryId]?.attestations?.sources;
      if (srcs && srcs.length > 0) list.push(...srcs);
    }
    return list;
  }, [uniqueEntryIds, entryMeta, sharedInscriptions]);

  function getParadigmOptions(item: DraftItem) {
    if (item.kind !== "entry") return [];
    const loaded = entryMeta[item.entryId];
    const options: {
      value: string;
      form: string;
      runicText: string | null;
      slot: string | null;
      label: string;
    }[] = [];
    const seen = new Set<string>();
    if (loaded?.detail) {
      const head = loaded.detail.lemma;
      seen.add(head);
      options.push({
        value: `${head}\0`,
        form: head,
        runicText: null,
        slot: null,
        label: `${normalizeLemmaForDisplay(head)} (headword)`,
      });
    }
    if (loaded?.paradigm) {
      for (const row of loaded.paradigm.rows) {
        for (const f of row.forms) {
          if (seen.has(f.form)) continue;
          seen.add(f.form);
          options.push({
            value: `${f.form}\0${row.slot}`,
            form: f.form,
            runicText: f.runic_text ?? null,
            slot: row.slot,
            label: `${normalizeLemmaForDisplay(f.form)} (${row.slot})`,
          });
        }
      }
    }
    if (!seen.has(item.form)) {
      options.unshift({
        value: `${item.form}\0${item.slot ?? ""}`,
        form: item.form,
        runicText: item.runicText ?? null,
        slot: item.slot,
        label: normalizeLemmaForDisplay(item.form),
      });
    }
    return options;
  }

  return (
    <div className="draft-page">
      <div className="draft-header">
        <div className="draft-header-top">
          <div>
            <h1 className="page-title">Draft inscription</h1>
            <p className="draft-sub">
              Compose a draft in {pairingDisplayLabel(pairing, meta)}. Every draft is labeled
              reconstructed and stays in this browser.
            </p>
          </div>
          <div className="draft-toolbar">
            <select
              className="draft-select"
              aria-label="Draft script"
              value={pairing}
              onChange={(e) => handleScriptChange(e.target.value)}
            >
              {pairingOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            {drafts.length > 0 && (
              <select
                className="draft-select"
                aria-label="Open saved draft"
                value={drafts.some((d) => d.id === activeDraft.id) ? activeDraft.id : ""}
                onChange={(e) => handleOpenDraft(e.target.value)}
              >
                <option value="">Open saved draft...</option>
                {drafts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name.trim() || "Untitled draft"} ({d.items.length})
                  </option>
                ))}
              </select>
            )}
            <button type="button" className="draft-btn" onClick={handleNewDraft}>
              New draft
            </button>
            <button type="button" className="draft-btn draft-btn-primary" onClick={handleSaveDraft}>
              Save draft
            </button>
            {drafts.some((d) => d.id === activeDraft.id) && !pendingDelete && (
              <button
                type="button"
                className="draft-btn draft-btn-danger"
                onClick={() => setPendingDelete(true)}
              >
                Delete draft
              </button>
            )}
          </div>
        </div>

        <div className="draft-toolbar">
          <input
            type="text"
            className="draft-name-input"
            aria-label="Draft name"
            placeholder="Name this draft (optional)"
            value={activeDraft.name}
            onChange={(e) => renameDraft(e.target.value)}
          />
          {activeDraft.items.length > 0 && (
            <>
              {languageSettings(draftLanguage)?.hasProsody && (
                <button
                  type="button"
                  className="draft-btn draft-btn-primary"
                  onClick={handleCheckMetre}
                >
                  Check metre
                </button>
              )}
              <CopyButton
                label={`Copy ${signNoun(pairing, 2)}`}
                ariaLabel={`Copy ${signNoun(pairing, 2)}`}
                text={allRunesText}
              />
              {staveless && (
                <span className="entry-copy-note">
                  Copied text uses standard short-twig Unicode characters.
                </span>
              )}
              <CopyButton
                label="Copy transliteration"
                ariaLabel="Copy transliteration"
                text={translitText}
              />
            </>
          )}
        </div>
      </div>

      {pendingLanguageSwitch && (
        <div className="draft-switch-banner" role="alertdialog" aria-label="Start new draft">
          <span>
            This draft uses {pairingDisplayLabel(pendingLanguageSwitch.currentPairing, meta)}. Start
            a new {languageLabel(pendingLanguageSwitch.targetLanguage)} draft with{" "}
            <strong>{normalizeLemmaForDisplay(pendingLanguageSwitch.form)}</strong>?
          </span>
          <div className="draft-switch-actions">
            <button type="button" className="btn-primary" onClick={confirmLanguageSwitch}>
              Start new draft
            </button>
            <button type="button" className="btn-secondary" onClick={cancelLanguageSwitch}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {pendingDelete && (
        <div className="draft-status-banner draft-status-error" role="alert">
          <span>
            Delete &ldquo;{activeDraft.name.trim() || "Untitled draft"}&rdquo;?
          </span>
          <div className="draft-toolbar">
            <button
              type="button"
              className="draft-btn draft-btn-primary"
              onClick={handleConfirmDelete}
            >
              Confirm delete
            </button>
            <button type="button" className="draft-btn" onClick={() => setPendingDelete(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {(feedback || deletedUndo) && (
        <div className="draft-status-banner" role="status" aria-live="polite">
          <span>{feedback}</span>
          {deletedUndo && (
            <button type="button" className="draft-btn" onClick={handleUndoDelete}>
              Undo delete
            </button>
          )}
        </div>
      )}

      <section className="rune-panel draft-preview-panel" aria-label="Draft preview">
        <div className="draft-sep-group" role="group" aria-label="Word separator">
          <span className="draft-sep-label">Separator</span>
          {DRAFT_SEPARATORS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={activeDraft.separator === opt.value}
              className={
                activeDraft.separator === opt.value ? "draft-btn draft-btn-active" : "draft-btn"
              }
              onClick={() => setSeparator(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {activeDraft.items.length === 0 ? (
          <p className="draft-muted">
            Add words from the dictionary below, from an entry page, from the Compare page, or type
            a name or word not in the dictionary.
          </p>
        ) : status === "loading" || Boolean(waitingLanguage && waitingPack?.state.status !== "error") ? (
          <DraftSkeleton
            label={
              waitingLanguage
                ? `Loading ${languageLabel(waitingLanguage)} dictionary…`
                : "Loading draft…"
            }
          />
        ) : (
          <div className="draft-preview-lines">
            <div
              className={`draft-preview-runes runes ${scriptClass}`.trim()}
              lang={scriptLangForPairing(pairing)}
              aria-label={`Draft ${signNoun(pairing, 2)}`}
            >
              {renderedRuneLines.map((line, idx) => (
                <div key={idx}>{line || "…"}</div>
              ))}
            </div>
            <div className="draft-preview-translit" aria-label="Draft transliteration">
              {translitText}
            </div>
          </div>
        )}

        <div className="draft-preview-meta">
          <span className="pill pill-reconstructed">reconstructed</span>
          <span aria-label="Rune count">
            {totalRunes} {signNoun(pairing, totalRunes)} (without separators)
          </span>
        </div>
      </section>

      <section className="draft-add-grid" aria-label="Add words to draft">
        <div className="card draft-add-panel">
          <h2 className="section-heading">Add dictionary word</h2>
          <input
            type="text"
            className="draft-text-input"
            aria-label="Search dictionary word to add"
            placeholder="Search a lemma or meaning..."
            value={dictQuery}
            onChange={(e) => {
              setDictQuery(e.target.value);
              if (!e.target.value.trim()) setDictHits([]);
            }}
          />
          {dictQuery.trim() && dictHits.length > 0 && (
            <ul className="draft-suggestions" aria-label="Dictionary matches">
              {dictHits.map((hit) => {
                const display = renderLemma(hit.lemma, hit.label);
                return (
                  <li key={hit.entry_id} className="draft-suggestion-row">
                    <div>
                      <span className="lemma">{display}</span>{" "}
                      <LabelPill label={hit.label} showInscriptions={false} />
                    </div>
                    <button
                      type="button"
                      className="draft-btn"
                      onClick={() => {
                        addEntryItem({ entryId: hit.entry_id, form: hit.lemma, slot: null });
                        setDictQuery("");
                        setDictHits([]);
                      }}
                    >
                      Add
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="card draft-add-panel">
          <h2 className="section-heading">Add word not in dictionary</h2>
          <form
            className="draft-add-form"
            onSubmit={(e) => {
              void handleAddFreeWord(e);
            }}
          >
            <input
              type="text"
              className="draft-text-input"
              aria-label="Name or word not in dictionary"
              placeholder="e.g. hlewagastiz"
              value={freeText}
              onChange={(e) => {
                setFreeText(e.target.value);
                if (freeError) setFreeError(null);
              }}
            />
            <button
              type="submit"
              className="draft-btn draft-btn-primary"
              disabled={!freeText.trim() || status !== "ready"}
            >
              Add word
            </button>
          </form>
          {freeError && (
            <div className="draft-status-banner draft-status-error" role="alert">
              {freeError}
            </div>
          )}
          <p className="draft-muted">
            Marked &ldquo;not in the dictionary&rdquo;. Uses the engine spelling rules without a
            meaning or attested label.
          </p>
        </div>
      </section>

      <section className="card" aria-label="Draft words">
        <h2 className="section-heading">Words ({activeDraft.items.length})</h2>
        {activeDraft.items.length === 0 ? (
          <p className="draft-muted">No words in this draft yet.</p>
        ) : (
          <ol className="draft-cards">
            {activeDraft.items.map((item, idx) => {
              const text = draftItemText(item);
              const info = itemInfo[`${item.id}:${text}`];
              const entry = item.kind === "entry" ? entryMeta[item.entryId] : undefined;
              const options = getParadigmOptions(item);
              const staveLabel = info?.stave
                ? info.stave.kind === "vowel"
                  ? "vowel"
                  : info.stave.value
                : null;

              return (
                <li key={item.id} className="draft-word-card">
                  <div className="draft-word-card-head">
                    <div className="draft-word-card-title">
                      <span className="draft-word-form">
                        {normalizeLemmaForDisplay(text)}
                      </span>
                      {item.kind === "free" && (
                        <span className="pill pill-mixed">not in the dictionary</span>
                      )}
                      {info?.runes && (
                        <span className={`runes ${scriptClass}`.trim()} lang={scriptLangForPairing(pairing)}>
                          {info.runes}
                        </span>
                      )}
                    </div>

                    <div className="draft-word-controls">
                      <button
                        type="button"
                        className="draft-btn"
                        aria-label={`Move ${normalizeLemmaForDisplay(text)} earlier`}
                        disabled={idx === 0}
                        onClick={() => moveItem(item.id, -1)}
                      >
                        Up
                      </button>
                      <button
                        type="button"
                        className="draft-btn"
                        aria-label={`Move ${normalizeLemmaForDisplay(text)} later`}
                        disabled={idx === activeDraft.items.length - 1}
                        onClick={() => moveItem(item.id, 1)}
                      >
                        Down
                      </button>
                      <button
                        type="button"
                        aria-pressed={item.lineBreakAfter}
                        className={item.lineBreakAfter ? "draft-btn draft-btn-active" : "draft-btn"}
                        onClick={() => toggleLineBreak(item.id)}
                      >
                        New line after
                      </button>
                      <button
                        type="button"
                        className="draft-btn"
                        onClick={() => {
                          if (replacingItemId === item.id) {
                            setReplacingItemId(null);
                            setReplaceQuery("");
                            setReplaceHits([]);
                            setReplaceError(null);
                          } else {
                            setReplacingItemId(item.id);
                            setReplaceQuery("");
                            setReplaceHits([]);
                            setReplaceError(null);
                          }
                        }}
                      >
                        Try here instead
                      </button>
                      <button
                        type="button"
                        className="draft-btn draft-btn-danger"
                        aria-label={`Remove ${normalizeLemmaForDisplay(text)}`}
                        onClick={() => removeItem(item.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  <div className="draft-word-meta">
                    {item.kind === "entry" && entry && (
                      <>
                        <span>{primaryMeaningOrFallback(entry.detail)}</span>
                        <Link to={entryHref(item.entryId)}>
                          {renderLemma(entry.detail.lemma, entry.detail.label)}
                        </Link>
                        {entry.detail.label.kind === "attested" && (
                          <span className="pill pill-attested">attested word</span>
                        )}
                      </>
                    )}
                    {info && (
                      <span>
                        {info.runeCount} {signNoun(pairing, info.runeCount)}
                      </span>
                    )}
                    {staveLabel && <span>stave: {staveLabel}</span>}
                    {item.kind === "entry" && options.length > 0 && (
                      <select
                        className="draft-select"
                        aria-label={`Form for ${normalizeLemmaForDisplay(text)}`}
                        value={`${item.form}\0${item.slot ?? ""}`}
                        onChange={(e) => {
                          const picked = options.find((opt) => opt.value === e.target.value);
                          if (picked) {
                            updateItemForm(item.id, picked.form, picked.slot, picked.runicText);
                          }
                        }}
                      >
                        {options.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {replacingItemId === item.id && (
                    <div className="draft-replace-box">
                      <div className="draft-add-form">
                        <input
                          type="text"
                          className="draft-text-input"
                          aria-label="Replacement word"
                          placeholder="Search dictionary or type a word..."
                          value={replaceQuery}
                          onChange={(e) => {
                            setReplaceQuery(e.target.value);
                            if (replaceError) setReplaceError(null);
                            if (!e.target.value.trim()) setReplaceHits([]);
                          }}
                        />
                        <button
                          type="button"
                          className="draft-btn"
                          disabled={!replaceQuery.trim()}
                          onClick={() => {
                            void handleReplaceWithFree(item.id);
                          }}
                        >
                          Use as typed
                        </button>
                      </div>
                      {replaceError && (
                        <div className="draft-status-banner draft-status-error" role="alert">
                          {replaceError}
                        </div>
                      )}
                      {replaceQuery.trim() && replaceHits.length > 0 && (
                        <ul className="draft-suggestions">
                          {replaceHits.map((hit) => {
                            const display = renderLemma(hit.lemma, hit.label);
                            return (
                              <li key={hit.entry_id} className="draft-suggestion-row">
                                <span className="lemma">{display}</span>
                                <button
                                  type="button"
                                  className="draft-btn"
                                  onClick={() => {
                                    replaceItemWithEntry(item.id, {
                                      entryId: hit.entry_id,
                                      form: hit.lemma,
                                      slot: null,
                                    });
                                    setReplacingItemId(null);
                                    setReplaceQuery("");
                                    setReplaceHits([]);
                                  }}
                                >
                                  Use
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section className="card" aria-label="Sound">
        <h2 className="section-heading">Sound</h2>
        {staveGroups.length === 0 ? (
          <p className="draft-muted">
            {languageSettings(draftLanguage)?.hasProsody
              ? "No two words in this draft share an alliterative stave yet."
              : `Wurda has no verse rules for ${languageLabel(draftLanguage)} yet, so it can't compare the sound of these words.`}
          </p>
        ) : (
          <ul className="draft-list">
            {staveGroups.map((group) => (
              <li key={group.key}>
                Alliterate together on <strong>{group.label}</strong>:{" "}
                {group.items.map((x) => normalizeLemmaForDisplay(x.text)).join(", ")}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-label="Real inscriptions that share these words">
        <h2 className="section-heading">Real inscriptions that share these words</h2>
        {sharedInscriptions.length === 0 ? (
          <p className="draft-muted">
            No inscription in the loaded pack attests two or more words from this draft.
          </p>
        ) : (
          <ul className="draft-list">
            {sharedInscriptions.map((match) => (
              <li key={match.inscriptionId}>
                <Link to={inscriptionHref(match.inscriptionId)}>{match.signum}</Link>: shares{" "}
                {match.matchedWords.join(", ")}
              </li>
            ))}
          </ul>
        )}
        {sharedInscriptions.length > 0 && (
          <InscriptionAttribution sources={inscriptionsSources} />
        )}
      </section>
    </div>
  );
}
