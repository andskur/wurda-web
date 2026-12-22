import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { ErrorBanner } from "../components/ErrorBanner";
import { LabelPill } from "../components/LabelPill";
import { RundataAttribution } from "../components/RundataAttribution";
import { useTabs } from "../context/TabsContext";
import { useWurda } from "../context/WurdaContext";
import { entryHref, formatPosLine, formatSlotChips, normalizeLemmaForDisplay, renderLemma } from "../lib/format";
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
} from "../wasm/pkg/web/types";

interface QueryOutcome {
  key: string;
  result: SearchResult | null;
  analyse: AnalyseResult | null;
  elapsedMs: number | null;
  error: { code: string; message: string } | null;
}

function SearchForm({
  initial,
  languages,
  disabled,
  hasInscriptions,
  examples,
  onSubmit,
}: {
  initial: SearchQueryState;
  languages: string[];
  disabled: boolean;
  hasInscriptions: boolean;
  examples: SearchHit[];
  onSubmit: (next: SearchQueryState) => void;
}) {
  const [inputQ, setInputQ] = useState(initial.q);
  const [mode, setMode] = useState<SearchMode>(initial.mode);
  const [lang, setLang] = useState(initial.lang);
  const [typos, setTypos] = useState(initial.typos);
  const [attestedOnly, setAttestedOnly] = useState(initial.attestedOnly);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit({ q: inputQ, mode, lang, typos, attestedOnly });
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
        <div className="search-toggles">
          <label className="typo-toggle">
            <input
              type="checkbox"
              checked={typos}
              onChange={(e) => setTypos(e.target.checked)}
            />
            <span>Allow typos</span>
          </label>

          <label className={hasInscriptions ? "typo-toggle" : "typo-toggle typo-toggle-disabled"}>
            <input
              type="checkbox"
              checked={attestedOnly && hasInscriptions}
              disabled={!hasInscriptions}
              onChange={(e) => {
                const next = e.target.checked;
                setAttestedOnly(next);
                onSubmit({ q: inputQ, mode, lang, typos, attestedOnly: next });
              }}
            />
            <span>
              Attested only
              {!hasInscriptions ? " (no inscriptions pack)" : ""}
            </span>
          </label>
        </div>

        {examples.length > 0 && (
          <div className="example-links">
            <span>Examples from pack:</span>
            {examples.map((hit) => (
              <Link
                key={hit.entry_id}
                to={`/?${toSearchParams({ q: hit.lemma, mode: "auto", lang, typos, attestedOnly }).toString()}`}
                className="example-btn"
                draggable={false}
              >
                {renderLemma(hit.lemma, hit.label)}
              </Link>
            ))}
          </div>
        )}
      </div>
    </form>
  );
}

export function SearchView() {
  const { status, client, meta } = useWurda();
  const { openInNewTab } = useTabs();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeQuery = parseSearchParams(searchParams);
  const trimmedQuery = activeQuery.q.trim();
  const inscriptionsPack = meta?.info.inscriptions_pack ?? null;
  const hasInscriptions = Boolean(inscriptionsPack);
  const shouldSearch = Boolean(trimmedQuery) || activeQuery.attestedOnly;
  const queryKey = `${trimmedQuery}\0${activeQuery.mode}\0${activeQuery.lang}\0${activeQuery.typos}\0${activeQuery.attestedOnly}`;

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
    if (!shouldSearch || status !== "ready" || !client) return;
    let active = true;
    const t0 = performance.now();

    const searchPromise = client.search(
      buildSearchRequest({
        query: trimmedQuery,
        language: activeQuery.lang || undefined,
        mode: activeQuery.mode,
        typos: activeQuery.typos,
        limit: !trimmedQuery && activeQuery.attestedOnly ? 100 : 50,
        attestedOnly: activeQuery.attestedOnly,
      }),
    );

    const analysePromise = trimmedQuery
      ? client.analyse(
          buildAnalyseRequest({
            form: trimmedQuery,
            language: activeQuery.lang || undefined,
          }),
        )
      : Promise.resolve(null);

    Promise.all([searchPromise, analysePromise])
      .then(([searchEnv, analyseEnv]) => {
        if (!active) return;
        setOutcome({
          key: queryKey,
          elapsedMs: Math.round((performance.now() - t0) * 10) / 10,
          result: searchEnv.ok ? searchEnv.result : null,
          error: searchEnv.ok ? null : searchEnv.error,
          analyse: analyseEnv && analyseEnv.ok ? analyseEnv.result : null,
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
            code: "worker_error",
            message: err instanceof Error ? err.message : String(err),
          },
        });
      });

    return () => {
      active = false;
    };
  }, [
    status,
    client,
    queryKey,
    shouldSearch,
    trimmedQuery,
    activeQuery.lang,
    activeQuery.mode,
    activeQuery.typos,
    activeQuery.attestedOnly,
  ]);

  const current = shouldSearch && outcome?.key === queryKey ? outcome : null;
  const searching = shouldSearch && status === "ready" && !current;
  const hasAttestedHit = Boolean(current?.result?.hits.some((h) => h.label.kind === "attested"));
  const showRundataCredit = Boolean(inscriptionsPack && (activeQuery.attestedOnly || hasAttestedHit));

  return (
    <div className="search-page">
      <h1 className="section-heading">Search dictionary</h1>

      <SearchForm
        key={queryKey}
        initial={activeQuery}
        languages={languages}
        disabled={status !== "ready"}
        hasInscriptions={hasInscriptions}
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
              {!trimmedQuery && activeQuery.attestedOnly ? (
                <>
                  <strong>
                    {current.result.hits.length} attested{" "}
                    {current.result.hits.length === 1 ? "entry" : "entries"}
                  </strong>
                  {current.result.truncated ? " (truncated)" : ""}
                </>
              ) : (
                <>
                  <strong>
                    {current.result.hits.length} {activeQuery.attestedOnly ? "attested " : ""}
                    result{current.result.hits.length === 1 ? "" : "s"}
                  </strong>{" "}
                  for “{trimmedQuery}”
                  {current.result.truncated ? " (truncated)" : ""}
                </>
              )}
            </span>
            {current.elapsedMs !== null && <span>{current.elapsedMs} ms</span>}
          </p>

          {current.result.hits.length === 0 ? (
            <section className="card">
              <p className="search-empty">
                {!trimmedQuery && activeQuery.attestedOnly
                  ? hasInscriptions
                    ? "No attested entries found."
                    : "No inscriptions pack is loaded."
                  : `No matching entries for “${trimmedQuery}”.`}
              </p>
              {showRundataCredit && <RundataAttribution source={inscriptionsPack?.source} />}
            </section>
          ) : (
            <section className="card search-results-card" aria-label="Search results">
              <ul className="search-hit-list">
                {current.result.hits.map((hit) => (
                  <li key={`${hit.entry_id}-${hit.matched.kind}`} className="search-hit-row">
                    <div className="search-hit-main">
                      <Link
                        to={entryHref(hit.entry_id)}
                        className="search-hit-lemma"
                        draggable={false}
                      >
                        {renderLemma(hit.lemma, hit.label)}
                      </Link>
                      {hit.gloss_preview && <span className="search-hit-gloss">{hit.gloss_preview}</span>}
                      <span className="search-hit-meta">
                        {formatPosLine(hit.pos, hit.gender, hit.class)}
                        {trimmedQuery ? ` · matched on ${formatMatchReason(hit.matched)}` : ""}
                      </span>
                    </div>
                    <div className="search-hit-right">
                      <LabelPill label={hit.label} showInscriptions={false} />
                      <button
                        type="button"
                        className="open-in-tab-btn"
                        aria-label={`Open ${renderLemma(hit.lemma, hit.label)} in new tab`}
                        onClick={() => openInNewTab(entryHref(hit.entry_id), renderLemma(hit.lemma, hit.label))}
                      >
                        Open in new tab
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              {showRundataCredit && (
                <div className="search-results-attribution">
                  <RundataAttribution source={inscriptionsPack?.source} />
                </div>
              )}
            </section>
          )}
        </>
      )}

      {current?.analyse && current.analyse.analyses.length > 0 && (
        <section className="card" aria-label="Form analysis">
          <h2 className="section-heading">Form analysis</h2>
          <ul className="analyser-list">
            {current.analyse.analyses.map((hit, idx) => {
              const lemmaText = renderLemma(hit.lemma, hit.label);
              const chips = formatSlotChips(hit.slot);
              return (
                <li key={`${hit.entry_id ?? hit.lemma}-${hit.slot}-${idx}`} className="analyser-item">
                  <div className="analyser-headline">
                    <span>
                      <strong className="lemma">{normalizeLemmaForDisplay(current.analyse?.form ?? "")}</strong> is a form of{" "}
                      {hit.entry_id ? (
                        <Link to={entryHref(hit.entry_id)} className="lemma">
                          {lemmaText}
                        </Link>
                      ) : (
                        <span className="lemma">{lemmaText}</span>
                      )}
                    </span>
                    <LabelPill label={hit.label} showInscriptions={false} />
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
