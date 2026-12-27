import { Fragment, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { ErrorBanner } from "../components/ErrorBanner";
import { LabelPill } from "../components/LabelPill";
import { LanguageBadge } from "../components/LanguageBadge";
import { InscriptionAttribution } from "../components/InscriptionAttribution";
import { CompareSkeleton } from "../components/PageSkeleton";
import { useDraft } from "../context/DraftContext";
import { compareSlotRank } from "../lib/draft";
import { useLanguage, useRequiredLanguages } from "../context/LanguageContext";
import { useSaved } from "../context/SavedContext";
import { useTabs } from "../context/TabsContext";
import { useWurda } from "../context/WurdaContext";
import { languageForEntryId } from "../lib/pairings";
import {
  MAX_COMPARE_WORDS,
  MIN_COMPARE_WORDS,
  addCompareWord,
  buildSharedStaveMap,
  formatAlliterationGroupLine,
  formatAttestationText,
  formatCompareClass,
  formatCompareRime,
  parseCompareWordsParam,
  removeCompareWord,
  replaceCompareWord,
  serializeCompareWordsParam,
} from "../lib/compare";
import { entryHref, formatPosLabel, normalizeLemmaForDisplay, renderLemma } from "../lib/format";
import { inscriptionHref } from "../lib/inscriptionsFormat";
import {
  buildCompareRequest,
  buildEntryRequest,
  buildParadigmRequest,
  buildSearchRequest,
} from "../lib/requests";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/compare.css";
import type {
  CompareAmbiguous,
  ComparePayload,
  CompareWord,
  EntryDetail,
  SearchHit,
} from "../wasm/pkg/web/types";

type CompareState =
  | { kind: "ok"; key: string; payload: ComparePayload }
  | { kind: "ambiguous"; key: string; ambiguous: CompareAmbiguous }
  | { kind: "error"; key: string; code: string; message: string };

const CASE_ROWS = [
  { key: "nominative", label: "nominative", slotTag: "Case=Nom" },
  { key: "accusative", label: "accusative", slotTag: "Case=Acc" },
  { key: "genitive", label: "genitive", slotTag: "Case=Gen" },
  { key: "dative", label: "dative", slotTag: "Case=Dat" },
] as const;

interface ResolvedCompareForm {
  slot: string;
  runicText: string | null;
}

export function CompareView() {
  usePageTitle(formatPageTitle("Compare"));
  const [searchParams, setSearchParams] = useSearchParams();
  const { languageChoice, packs } = useLanguage();
  const { status, client } = useWurda();
  const { savedWords } = useSaved();
  const { addEntryItem } = useDraft();
  const { tabs, setActiveTabTitle } = useTabs();

  const wordsParam = searchParams.get("words");
  const words = useMemo(() => parseCompareWordsParam(wordsParam), [wordsParam]);
  const wordsKey = serializeCompareWordsParam(words);
  const waiting = useRequiredLanguages(words.map(languageForEntryId)) !== null;
  // Suggestions cover every open dictionary once an optional one is open.
  const anyOptionalLoaded = Object.values(packs).some((p) => p.loaded);

  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<SearchHit[]>([]);
  const [savedDetails, setSavedDetails] = useState<Record<string, EntryDetail>>({});
  const [resolvedSingles, setResolvedSingles] = useState<Record<string, EntryDetail | null>>({});
  const [compareState, setCompareState] = useState<CompareState | null>(null);
  const [nonFormMeta, setNonFormMeta] = useState<{
    key: string;
    map: Record<string, ResolvedCompareForm>;
  } | null>(null);

  useEffect(() => {
    if (words.length === 0) {
      setActiveTabTitle("Compare");
    } else if (words.length === 1) {
      setActiveTabTitle(`Compare: ${words[0]}`);
    } else {
      setActiveTabTitle(`Compare (${words.length})`);
    }
  }, [words, setActiveTabTitle]);

  function updateWords(next: string[]) {
    const serialized = serializeCompareWordsParam(next);
    if (serialized) {
      setSearchParams({ words: serialized }, { replace: false });
    } else {
      setSearchParams({}, { replace: false });
    }
  }

  // Resolve labels for saved words so the quick-add picker shows readable lemmas.
  useEffect(() => {
    if (status !== "ready" || !client || savedWords.length === 0) return;
    let active = true;

    async function loadSaved() {
      const missing = savedWords.filter((item) => !(item.entryId in savedDetails));
      if (missing.length === 0) return;
      const updates: Record<string, EntryDetail> = {};
      await Promise.all(
        missing.map(async (item) => {
          try {
            const env = await client!.entry(
              buildEntryRequest({ idOrLemma: item.entryId, withRunes: false }),
            );
            if (env.ok && "found" in env.result) {
              updates[item.entryId] = env.result.found;
            }
          } catch {
            // Keep missing saved IDs out of quick-add buttons.
          }
        }),
      );
      if (active && Object.keys(updates).length > 0) {
        setSavedDetails((prev) => ({ ...prev, ...updates }));
      }
    }

    void loadSaved();
    return () => {
      active = false;
    };
  }, [status, client, savedWords, savedDetails]);

  // Resolve a single word opened directly from a link so raw entry IDs are not flashed.
  useEffect(() => {
    if (status !== "ready" || !client || waiting || words.length !== 1) return;
    const single = words[0];
    if (single in savedDetails || single in resolvedSingles) return;
    let active = true;
    client
      .entry(buildEntryRequest({ idOrLemma: single, withRunes: false }))
      .then((env) => {
        if (!active) return;
        setResolvedSingles((prev) => ({
          ...prev,
          [single]: env.ok && "found" in env.result ? env.result.found : null,
        }));
      })
      .catch(() => {
        if (!active) return;
        setResolvedSingles((prev) => ({ ...prev, [single]: null }));
      });
    return () => {
      active = false;
    };
  }, [status, client, waiting, words, savedDetails, resolvedSingles]);

  // Live search suggestions for adding words to the comparison.
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || status !== "ready" || !client || words.length >= MAX_COMPARE_WORDS) {
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      client
        .search(
          buildSearchRequest({
            query: trimmed,
            language: anyOptionalLoaded ? undefined : languageChoice,
            limit: 6,
          }),
        )
        .then((env) => {
          if (!active) return;
          if (env.ok) {
            setSuggestions(env.result.hits);
          } else {
            setSuggestions([]);
          }
        })
        .catch(() => {
          if (active) setSuggestions([]);
        });
    }, 150);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, languageChoice, anyOptionalLoaded, status, client, words.length]);

  // Run Core::compare via the worker whenever there are 2-8 words.
  useEffect(() => {
    if (status !== "ready" || !client || words.length < MIN_COMPARE_WORDS) {
      return;
    }
    if (waiting) return;
    let active = true;

    client
      .compare(buildCompareRequest({ words }))
      .then((env) => {
        if (!active) return;
        if (!env.ok) {
          setCompareState({
            kind: "error",
            key: wordsKey,
            code: env.error.code,
            message: env.error.message,
          });
          return;
        }
        if ("ambiguous" in env.result) {
          setCompareState({
            kind: "ambiguous",
            key: wordsKey,
            ambiguous: env.result.ambiguous,
          });
          return;
        }
        setCompareState({
          kind: "ok",
          key: wordsKey,
          payload: env.result.compared,
        });
      })
      .catch((err) => {
        if (!active) return;
        setCompareState({
          kind: "error",
          key: wordsKey,
          code: "worker_error",
          message: err instanceof Error ? err.message : String(err),
        });
      });

    return () => {
      active = false;
    };
  }, [status, client, words, wordsKey, waiting]);

  function handleAddQuerySubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || words.length >= MAX_COMPARE_WORDS) return;
    const exactMatch = suggestions.find(
      (hit) => hit.entry_id === trimmed || hit.lemma.toLowerCase() === trimmed.toLowerCase(),
    );
    const toAdd = exactMatch ? exactMatch.entry_id : trimmed;
    updateWords(addCompareWord(words, toAdd));
    setQuery("");
    setSuggestions([]);
  }

  function handlePickWord(idOrLemma: string) {
    updateWords(addCompareWord(words, idOrLemma));
    setQuery("");
    setSuggestions([]);
  }

  function handleRemoveWord(wordOrId: string) {
    const next = removeCompareWord(words, wordOrId);
    updateWords(next);
  }

  const activeState = compareState && compareState.key === wordsKey ? compareState : null;
  const payload = activeState?.kind === "ok" ? activeState.payload : null;

  // Pre-resolve exact paradigm slot and runic_text for Old Norse words so adding
  // a Compare case form to a draft preserves yr runes (ᛦ).
  useEffect(() => {
    if (!payload || status !== "ready" || !client) return;
    const nonWords = payload.words.filter((w) => languageForEntryId(w.entry_id) === "non");
    if (nonWords.length === 0) return;
    let active = true;

    void Promise.all(
      nonWords.map(async (word) => {
        try {
          const env = await client.paradigm(buildParadigmRequest(word.entry_id));
          if (!env.ok) return [] as Array<[string, ResolvedCompareForm]>;
          const entries: Array<[string, ResolvedCompareForm]> = [];
          for (const row of CASE_ROWS) {
            for (const form of word.cases[row.key]) {
              let best: { rank: number; meta: ResolvedCompareForm } | null = null;
              for (const pRow of env.result.rows) {
                if (!pRow.slot.includes(row.slotTag)) continue;
                const match = pRow.forms.find((f) => f.form === form);
                if (!match) continue;
                const rank = compareSlotRank(pRow.slot);
                if (!best || rank > best.rank) {
                  best = {
                    rank,
                    meta: {
                      slot: pRow.slot,
                      runicText: match.runic_text ?? null,
                    },
                  };
                }
              }
              if (best) {
                entries.push([`${word.entry_id}\0${row.key}\0${form}`, best.meta]);
              }
            }
          }
          return entries;
        } catch {
          return [] as Array<[string, ResolvedCompareForm]>;
        }
      }),
    ).then((groups) => {
      if (!active) return;
      const map: Record<string, ResolvedCompareForm> = {};
      for (const group of groups) {
        for (const [k, v] of group) map[k] = v;
      }
      setNonFormMeta({ key: wordsKey, map });
    });

    return () => {
      active = false;
    };
  }, [payload, status, client, wordsKey]);

  const resolvedNonForms = nonFormMeta && nonFormMeta.key === wordsKey ? nonFormMeta.map : null;
  const wordsById = useMemo(() => {
    const map = new Map<string, CompareWord>();
    if (payload) {
      for (const word of payload.words) {
        map.set(word.entry_id, word);
      }
    }
    return map;
  }, [payload]);

  const sharedStaves = useMemo(
    () => (payload ? buildSharedStaveMap(payload) : new Map()),
    [payload],
  );

  const visibleSuggestions = query.trim() && words.length < MAX_COMPARE_WORDS ? suggestions : [];

  const availableSaved = savedWords.filter((item) => {
    const detail = savedDetails[item.entryId];
    return Boolean(detail) && !words.includes(item.entryId);
  });

  const openWordTabs = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ entryId: string; title: string }> = [];
    for (const tab of tabs) {
      const match = tab.path.match(/^\/entry\/([^?#]+)/);
      if (!match) continue;
      let id = match[1];
      try {
        id = decodeURIComponent(id);
      } catch {
        // Keep raw segment if percent-decoding fails.
      }
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({ entryId: id, title: tab.title });
    }
    return out;
  }, [tabs]);

  const unaddedWordTabs = openWordTabs.filter((t) => !words.includes(t.entryId));
  const canCompareOpenTabs =
    openWordTabs.length >= MIN_COMPARE_WORDS &&
    unaddedWordTabs.length > 0;

  const hasAttestationData =
    payload !== null &&
    ((payload.inscriptions_sources?.length ?? 0) > 0 ||
      payload.inscriptions_source !== null ||
      payload.words.some((word) => word.attestations.length > 0));

  const isInitialCompareLoading =
    words.length > 0 &&
    status !== "error" &&
    (status === "loading" ||
      waiting ||
      (words.length >= MIN_COMPARE_WORDS && activeState === null) ||
      (words.length === 1 && !(words[0] in savedDetails) && !(words[0] in resolvedSingles)));

  return (
    <div className="compare-page">
      <div className="compare-header">
        <h1 className="page-title">Compare words</h1>
        <p className="compare-sub">
          Compare {MIN_COMPARE_WORDS} to {MAX_COMPARE_WORDS} words side by side for runes, sound,
          attestations, and singular case forms.
        </p>
      </div>

      <section className="card compare-controls" aria-label="Choose words to compare">
        <form className="compare-search-form" onSubmit={handleAddQuerySubmit}>
          <input
            type="text"
            className="compare-search-input"
            aria-label="Add word to compare"
            placeholder="Search a lemma or entry ID to add..."
            value={query}
            disabled={words.length >= MAX_COMPARE_WORDS}
            onChange={(e) => {
              const nextVal = e.target.value;
              setQuery(nextVal);
              if (!nextVal.trim()) setSuggestions([]);
            }}
          />
          <button
            type="submit"
            className="compare-btn compare-btn-primary"
            disabled={!query.trim() || words.length >= MAX_COMPARE_WORDS}
          >
            Add word
          </button>
        </form>

        {words.length >= MAX_COMPARE_WORDS && (
          <p className="compare-guidance" role="status">
            Maximum of {MAX_COMPARE_WORDS} words reached. Remove a word to add another.
          </p>
        )}

        {visibleSuggestions.length > 0 && (
          <ul className="compare-suggestions" aria-label="Search suggestions">
            {visibleSuggestions.map((hit) => {
              const display = renderLemma(hit.lemma, hit.label);
              const alreadyAdded = words.includes(hit.entry_id);
              return (
                <li key={hit.entry_id} className="compare-suggestion-row">
                  <div className="compare-suggestion-meta">
                    <span className="compare-suggestion-lemma">{display}</span>
                    <LanguageBadge language={hit.language} compact />
                    <LabelPill label={hit.label} showInscriptions={false} />
                    {hit.gloss_preview && (
                      <span className="compare-suggestion-gloss">{hit.gloss_preview}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="compare-btn"
                    disabled={alreadyAdded || words.length >= MAX_COMPARE_WORDS}
                    onClick={() => handlePickWord(hit.entry_id)}
                  >
                    {alreadyAdded ? "Added" : "Add"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {words.length > 0 && !isInitialCompareLoading && (
          <div className="compare-chip-group">
            <span className="compare-chip-label">
              Selected ({words.length}/{MAX_COMPARE_WORDS})
            </span>
            <div className="compare-chip-row">
              {words.map((word) => {
                const matched = payload?.words.find(
                  (w) => w.entry_id === word || w.lemma === word,
                );
                const resolvedSingle = savedDetails[word] ?? resolvedSingles[word] ?? null;
                const label = matched
                  ? renderLemma(matched.lemma, matched.label)
                  : resolvedSingle
                    ? renderLemma(resolvedSingle.lemma, resolvedSingle.label)
                    : word;
                return (
                  <span key={word} className="compare-selected-chip">
                    <span>{label}</span>
                    <button
                      type="button"
                      className="compare-chip-remove"
                      aria-label={`Remove ${label}`}
                      onClick={() => handleRemoveWord(word)}
                    >
                      ×
                    </button>
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {openWordTabs.length > 0 && unaddedWordTabs.length > 0 && words.length < MAX_COMPARE_WORDS && (
          <div className="compare-chip-group">
            <span className="compare-chip-label">From open tabs</span>
            <div className="compare-chip-row">
              {canCompareOpenTabs && (
                <button
                  type="button"
                  className="compare-btn compare-btn-primary"
                  onClick={() => updateWords(openWordTabs.slice(0, MAX_COMPARE_WORDS).map((t) => t.entryId))}
                >
                  Compare open tabs
                </button>
              )}
              {unaddedWordTabs.map((item) => (
                <button
                  key={item.entryId}
                  type="button"
                  className="compare-btn"
                  onClick={() => handlePickWord(item.entryId)}
                >
                  + {item.title}
                </button>
              ))}
            </div>
          </div>
        )}

        {availableSaved.length > 0 && words.length < MAX_COMPARE_WORDS && (
          <div className="compare-chip-group">
            <span className="compare-chip-label">From saved words</span>
            <div className="compare-chip-row">
              {availableSaved.map((item) => {
                const detail = savedDetails[item.entryId];
                const display = renderLemma(detail.lemma, detail.label);
                return (
                  <button
                    key={item.entryId}
                    type="button"
                    className="compare-btn"
                    onClick={() => handlePickWord(item.entryId)}
                  >
                    + {display}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {words.length < MIN_COMPARE_WORDS && !isInitialCompareLoading && (
        <section className="card" aria-label="Comparison guidance">
          <p className="compare-guidance">
            {words.length === 0
              ? `Add at least ${MIN_COMPARE_WORDS} words above or from your saved words to compare them side by side.`
              : "Add one more word to start the comparison."}
          </p>
        </section>
      )}

      {isInitialCompareLoading && (
        <CompareSkeleton columns={Math.max(MIN_COMPARE_WORDS, words.length)} />
      )}

      {activeState?.kind === "error" && (
        <ErrorBanner code={activeState.code} message={activeState.message} />
      )}

      {activeState?.kind === "ambiguous" && (
        <section className="card compare-ambiguous" aria-label="Disambiguate word">
          <p className="compare-ambiguous-title">
            &ldquo;{activeState.ambiguous.word}&rdquo; matches more than one entry. Pick which one
            to compare:
          </p>
          <ul className="compare-ambiguous-list">
            {activeState.ambiguous.candidates.map((candidate) => {
              const display = renderLemma(candidate.lemma, candidate.label);
              return (
                <li key={candidate.id} className="compare-ambiguous-item">
                  <div className="compare-suggestion-meta">
                    <span className="compare-suggestion-lemma">{display}</span>
                    <LanguageBadge language={candidate.language} compact />
                    <LabelPill label={candidate.label} showInscriptions={false} />
                    <span className="compare-suggestion-gloss">
                      {[
                        formatPosLabel(candidate.pos, candidate.lemma),
                        candidate.gloss_preview,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="compare-btn"
                    onClick={() =>
                      updateWords(
                        replaceCompareWord(words, activeState.ambiguous.word, candidate.id),
                      )
                    }
                  >
                    Use {display}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {payload && (
        <section className="card" aria-label="Comparison table">
          <div
            className="compare-table-wrap scroll-table-wrap wurda-scroll"
            tabIndex={0}
            role="region"
            aria-label="Side-by-side matrix"
          >
            <table className="compare-table">
              <thead>
                <tr>
                  <th scope="col">Field</th>
                  {payload.words.map((word, idx) => {
                    const display = renderLemma(word.lemma, word.label);
                    const urlToken = words[idx] ?? word.entry_id;
                    return (
                      <th key={word.entry_id} scope="col">
                        <div className="compare-col-head">
                          <Link to={entryHref(word.entry_id)} className="compare-col-link">
                            {display}
                          </Link>
                          <button
                            type="button"
                            className="compare-chip-remove"
                            aria-label={`Remove ${display} from table`}
                            onClick={() => handleRemoveWord(urlToken)}
                          >
                            ×
                          </button>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">language</th>
                  {payload.words.map((word) => (
                    <td key={word.entry_id}>
                      <LanguageBadge language={word.language} compact />
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">label</th>
                  {payload.words.map((word) => (
                    <td key={word.entry_id}>
                      <LabelPill label={word.label} showInscriptions={false} />
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">runes</th>
                  {payload.words.map((word) => (
                    <td key={word.entry_id}>
                      {word.runes ? (
                        <span className="compare-runes-cell">
                          <span className="runes">{word.runes}</span>
                          <span className="compare-rune-count">{word.rune_count}</span>
                        </span>
                      ) : (
                        <span className="compare-empty-dash">–</span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">meaning</th>
                  {payload.words.map((word) => (
                    <td key={word.entry_id}>
                      {word.meaning || <span className="compare-empty-dash">–</span>}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">class</th>
                  {payload.words.map((word) => (
                    <td key={word.entry_id}>{formatCompareClass(word)}</td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">alliterates on</th>
                  {payload.words.map((word) => {
                    const shared = sharedStaves.get(word.entry_id);
                    return (
                      <td
                        key={word.entry_id}
                        className={shared ? "compare-stave-shared" : undefined}
                      >
                        {word.stave ? (
                          <>
                            <span className={shared ? "compare-stave-value" : undefined}>
                              {word.stave.kind === "vowel" ? "vowel" : word.stave.value}
                            </span>
                            {shared && (
                              <span className="compare-stave-peers">
                                shares with {shared.peers.join(", ")}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="compare-empty-dash">–</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <th scope="row">rhymes on</th>
                  {payload.words.map((word) => (
                    <td key={word.entry_id}>{formatCompareRime(word.rime)}</td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">found in</th>
                  {payload.words.map((word) => (
                    <td key={word.entry_id}>
                      {word.attestations.length === 0 ? (
                        <span className="compare-empty-dash">–</span>
                      ) : (
                        <ul className="compare-att-list">
                          {word.attestations.map((att) => (
                            <li key={`${att.inscription_id}\0${att.form}\0${att.kind}`}>
                              <Link to={inscriptionHref(att.inscription_id)}>{att.signum}</Link>{" "}
                              <span className="compare-att-form">
                                {formatAttestationText(att.form, att.kind)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  ))}
                </tr>
                {CASE_ROWS.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">
                      {row.label}
                      {row.key === "nominative" &&
                        payload.words.some((w) => w.cases.scope === "strong_masculine_singular") && (
                          <span className="compare-case-note">
                            adjectives: strong masc. sg.
                          </span>
                        )}
                    </th>
                    {payload.words.map((word) => {
                      const forms = word.cases[row.key];
                      if (forms.length === 0) {
                        return (
                          <td key={word.entry_id}>
                            <span className="compare-empty-dash">–</span>
                          </td>
                        );
                      }
                      return (
                        <td key={word.entry_id}>
                          {forms.map((form, idx) => {
                            const display = normalizeLemmaForDisplay(form);
                            return (
                              <Fragment key={`${form}\0${idx}`}>
                                {idx > 0 && ", "}
                                <span className="compare-form-item lemma">{display}</span>
                                <button
                                  type="button"
                                  className="draft-add-btn"
                                  aria-label={`Add ${display} to draft`}
                                  title={`Add ${display} to draft`}
                                  onClick={() => {
                                    const meta =
                                      resolvedNonForms?.[`${word.entry_id}\0${row.key}\0${form}`];
                                    addEntryItem({
                                      entryId: word.entry_id,
                                      form,
                                      runicText: meta?.runicText ?? null,
                                      slot: meta?.slot ?? row.label,
                                    });
                                  }}
                                >
                                  +
                                </button>
                              </Fragment>
                            );
                          })}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {(payload.alliteration_groups.length > 0 || payload.rhyme_groups.length > 0) && (
            <div className="compare-groups">
              {payload.alliteration_groups.map((group) => (
                <p key={`allit-${group.stave}`} className="compare-group-line">
                  {formatAlliterationGroupLine(group, wordsById)}
                </p>
              ))}
              {payload.rhyme_groups.map((group) => {
                const labels = group.entry_ids.map((id) => {
                  const w = wordsById.get(id);
                  return w ? renderLemma(w.lemma, w.label) : id;
                });
                return (
                  <p
                    key={`rhyme-${group.rime.nucleus}-${group.rime.coda}`}
                    className="compare-group-line"
                  >
                    Rhyme together on -{group.rime.nucleus}
                    {group.rime.coda}-: {labels.join(", ")}
                  </p>
                );
              })}
            </div>
          )}

          {hasAttestationData && (
            <InscriptionAttribution
              sources={
                payload.inscriptions_sources && payload.inscriptions_sources.length > 0
                  ? payload.inscriptions_sources
                  : payload.inscriptions_source
                    ? [payload.inscriptions_source]
                    : []
              }
            />
          )}
        </section>
      )}
    </div>
  );
}
