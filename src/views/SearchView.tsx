import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { ErrorBanner } from "../components/ErrorBanner";
import { LabelPill } from "../components/LabelPill";
import { useWurda } from "../context/WurdaContext";
import { displayLemma, entryHref, formatPosLine, formatSlotChips } from "../lib/format";
import { buildAnalyseRequest, buildSearchRequest } from "../lib/requests";
import {
  formatMatchReason,
  getAvailableLanguages,
  parseSearchParams,
  toSearchParams,
  type SearchQueryState,
} from "../lib/searchHelpers";
import "../styles/search.css";
import type {
  AnalyseResult,
  SearchHit,
  SearchMode,
  SearchResult,
  WurdaError,
} from "../wasm/pkg/web/types";

interface QueryOutcome {
  key: string;
  result: SearchResult | null;
  analyse: AnalyseResult | null;
  elapsedMs: number | null;
  error: WurdaError | null;
}

function SearchForm({
  initial,
  languages,
  disabled,
  examples,
  onSubmit,
}: {
  initial: SearchQueryState;
  languages: string[];
  disabled: boolean;
  examples: SearchHit[];
  onSubmit: (next: SearchQueryState) => void;
}) {
  const [inputQ, setInputQ] = useState(initial.q);
  const [mode, setMode] = useState<SearchMode>(initial.mode);
  const [lang, setLang] = useState(initial.lang);
  const [typos, setTypos] = useState(initial.typos);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit({ q: inputQ, mode, lang, typos });
  }

  return (
    <form className="search-form" onSubmit={handleSubmit} role="search">
      <div className="search-bar-row">
        <input
          className="search-input"
          type="search"
          name="q"
          aria-label="Search lemmas, forms, or English meanings"
          placeholder="Search a lemma, inflected form, or English meaning…"
          value={inputQ}
          onChange={(e) => setInputQ(e.target.value)}
        />

        <select
          className="search-select"
          aria-label="Search mode"
          value={mode}
          onChange={(e) => setMode(e.target.value as SearchMode)}
        >
          <option value="auto">Auto</option>
          <option value="headword">Headword</option>
          <option value="gloss">Gloss</option>
        </select>

        <select
          className="search-select"
          aria-label="Language"
          value={lang}
          onChange={(e) => setLang(e.target.value)}
        >
          <option value="">All languages</option>
          {languages.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>

        <button className="btn-primary search-submit" type="submit" disabled={disabled}>
          Search
        </button>
      </div>

      <div className="search-options-row">
        <label className="typo-toggle">
          <input
            type="checkbox"
            checked={typos}
            onChange={(e) => setTypos(e.target.checked)}
          />
          <span>Allow typos</span>
        </label>

        {examples.length > 0 && (
          <div className="example-links">
            <span>Examples from pack:</span>
            {examples.map((hit) => (
              <button
                key={hit.entry_id}
                type="button"
                className="example-btn"
                onClick={() => onSubmit({ q: hit.lemma, mode: "auto", lang, typos })}
              >
                {displayLemma(hit.lemma, hit.label)}
              </button>
            ))}
          </div>
        )}
      </div>
    </form>
  );
}

export function SearchView() {
  const { status, client, meta } = useWurda();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeQuery = parseSearchParams(searchParams);
  const trimmedQuery = activeQuery.q.trim();
  const queryKey = `${trimmedQuery}\0${activeQuery.mode}\0${activeQuery.lang}\0${activeQuery.typos}`;

  const [examples, setExamples] = useState<SearchHit[]>([]);
  const [outcome, setOutcome] = useState<QueryOutcome | null>(null);
  const languages = getAvailableLanguages(meta?.info ?? null);

  useEffect(() => {
    if (status !== "ready" || !client) return;
    let active = true;
    void client.search(buildSearchRequest({ query: "a", mode: "headword", limit: 20 })).then((env) => {
      if (active && env.ok) {
        const seen = new Set<string>();
        const unique: SearchHit[] = [];
        for (const hit of env.result.hits) {
          if (hit.lemma.length < 3 || seen.has(hit.lemma)) continue;
          seen.add(hit.lemma);
          unique.push(hit);
          if (unique.length >= 4) break;
        }
        setExamples(unique);
      }
    });
    return () => {
      active = false;
    };
  }, [status, client]);

  useEffect(() => {
    if (!trimmedQuery || status !== "ready" || !client) return;
    let active = true;
    const t0 = performance.now();

    Promise.all([
      client.search(
        buildSearchRequest({
          query: trimmedQuery,
          language: activeQuery.lang || undefined,
          mode: activeQuery.mode,
          typos: activeQuery.typos,
          limit: 50,
        }),
      ),
      client.analyse(
        buildAnalyseRequest({
          form: trimmedQuery,
          language: activeQuery.lang || undefined,
        }),
      ),
    ])
      .then(([searchEnv, analyseEnv]) => {
        if (!active) return;
        setOutcome({
          key: queryKey,
          elapsedMs: Math.round((performance.now() - t0) * 10) / 10,
          result: searchEnv.ok ? searchEnv.result : null,
          error: searchEnv.ok ? null : searchEnv.error,
          analyse: analyseEnv.ok ? analyseEnv.result : null,
        });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setOutcome({
          key: queryKey,
          elapsedMs: null,
          result: null,
          analyse: null,
          error: {
            code: "invalid_input",
            message: err instanceof Error ? err.message : String(err),
            details: {
              pack_code: null,
              field: null,
              limit: null,
              id: null,
              character: null,
              sound: null,
              profile: null,
              span: null,
              candidates: null,
              detail: null,
            },
          },
        });
      });

    return () => {
      active = false;
    };
  }, [status, client, queryKey, trimmedQuery, activeQuery.lang, activeQuery.mode, activeQuery.typos]);

  const current = trimmedQuery && outcome?.key === queryKey ? outcome : null;
  const searching = Boolean(trimmedQuery) && status === "ready" && !current;

  return (
    <div className="search-page">
      <h1 className="section-heading">Search dictionary</h1>

      <SearchForm
        key={queryKey}
        initial={activeQuery}
        languages={languages}
        disabled={status !== "ready"}
        examples={examples}
        onSubmit={(next) => setSearchParams(toSearchParams(next))}
      />

      {current?.error && <ErrorBanner code={current.error.code} message={current.error.message} />}

      {searching && (
        <p className="search-summary" role="status">
          Searching…
        </p>
      )}

      {current?.result && (
        <>
          <p className="search-summary" aria-live="polite">
            <span>
              <strong>
                {current.result.hits.length} result{current.result.hits.length === 1 ? "" : "s"}
              </strong>{" "}
              for “{trimmedQuery}”
              {current.result.truncated ? " (truncated)" : ""}
            </span>
            {current.elapsedMs !== null && <span>{current.elapsedMs} ms</span>}
          </p>

          {current.result.hits.length === 0 ? (
            <section className="card">
              <p className="search-empty">No matching entries for “{trimmedQuery}”.</p>
            </section>
          ) : (
            <section className="card search-results-card" aria-label="Search results">
              <ul className="search-hit-list">
                {current.result.hits.map((hit) => (
                  <li key={`${hit.entry_id}-${hit.matched.kind}`} className="search-hit-row">
                    <Link to={entryHref(hit.entry_id)} className="search-hit-link">
                      <div className="search-hit-main">
                        <span className="search-hit-lemma">{displayLemma(hit.lemma, hit.label)}</span>
                        {hit.gloss_preview && <span className="search-hit-gloss">{hit.gloss_preview}</span>}
                        <span className="search-hit-meta">
                          {formatPosLine(hit.pos, hit.gender, hit.class)} · matched on{" "}
                          {formatMatchReason(hit.matched)}
                        </span>
                      </div>
                      <div className="search-hit-right">
                        <LabelPill label={hit.label} />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {current?.analyse && current.analyse.analyses.length > 0 && (
        <section className="card" aria-label="Form analysis">
          <h2 className="section-heading">Form analysis</h2>
          <ul className="analyser-list">
            {current.analyse.analyses.map((hit, idx) => {
              const lemmaText = displayLemma(hit.lemma, hit.label);
              const chips = formatSlotChips(hit.slot);
              return (
                <li key={`${hit.entry_id ?? hit.lemma}-${hit.slot}-${idx}`} className="analyser-item">
                  <div className="analyser-headline">
                    <span>
                      <strong className="lemma">{current.analyse?.form}</strong> is a form of{" "}
                      {hit.entry_id ? (
                        <Link to={entryHref(hit.entry_id)} className="lemma">
                          {lemmaText}
                        </Link>
                      ) : (
                        <span className="lemma">{lemmaText}</span>
                      )}
                    </span>
                    <LabelPill label={hit.label} />
                  </div>
                  <div className="slot-chips">
                    {chips.map((chip, cidx) => (
                      <span key={`${chip}-${cidx}`} className="slot-chip">
                        {chip}
                      </span>
                    ))}
                  </div>
                  <span className="analyser-meta">
                    Source: {hit.source}
                    {hit.class ? ` · ${hit.class}` : ""}
                    {hit.undone_rules.length > 0
                      ? ` · undone rules: ${hit.undone_rules.join(", ")}`
                      : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
