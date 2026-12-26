import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { ErrorBanner } from "../components/ErrorBanner";
import { LabelPill } from "../components/LabelPill";
import { LanguageBadge } from "../components/LanguageBadge";
import { InscriptionAttribution } from "../components/InscriptionAttribution";
import { SpecialCharBar } from "../components/SpecialCharBar";
import { useLanguage } from "../context/LanguageContext";
import { useTabs } from "../context/TabsContext";
import { useWurda } from "../context/WurdaContext";
import {
  BY_MEANING_GROUPS,
  CARVED_IN_RUNES_BY_LANGUAGE,
  NON_BY_MEANING_GROUPS,
  NON_SEARCH_TRY_CHIPS,
  SEARCH_TRY_CHIPS,
  WORD_OF_THE_DAY_BY_LANGUAGE,
} from "../lib/featured";
import {
  entryHref,
  formatPosLine,
  formatSlotChips,
  normalizeLemmaForDisplay,
  renderLemma,
  scriptFontClass,
} from "../lib/format";
import { formatDatingEn, inscriptionHref, splitBySpan } from "../lib/inscriptionsFormat";
import {
  formatBytesMb,
  entryLanguageCode,
  languageLabel,
  type LanguageChoice,
} from "../lib/pairings";
import { buildAnalyseRequest, buildEntryRequest, buildSearchRequest } from "../lib/requests";
import {
  extractCarvedEvidence,
  filterDefined,
  filterWordOfTheDayPool,
  findShorterPrefixHits,
  pickLivingDescendants,
  pickWordOfTheDay,
  type CarvedEvidence,
  type ShorterPrefixResult,
  type SimpleDescendant,
} from "../lib/searchEmpty";
import {
  formatMatchReason,
  oppositeLanguage,
  parseSearchParams,
  toSearchParams,
  type SearchQueryState,
} from "../lib/searchHelpers";
import { DEFAULT_PAGE_TITLE, formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import { indexLetterForLemma } from "../lib/wordIndex";
import "../styles/search.css";
import type {
  AnalyseResult,
  EntryDetail,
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

interface WordOfTheDayData {
  entry: EntryDetail;
  evidence: CarvedEvidence;
  descendants: SimpleDescendant[];
}

interface CarvedCardData {
  entry: EntryDetail;
  evidence: CarvedEvidence;
}

interface MeaningGroupData {
  name: string;
  entries: EntryDetail[];
}

interface EmptyScreenData {
  language: LanguageChoice;
  wordOfTheDay: WordOfTheDayData | null;
  carved: CarvedCardData[];
  meaningGroups: MeaningGroupData[];
}

interface CloseHitsState {
  key: string;
  result: ShorterPrefixResult | null;
}

function primaryGloss(entry: EntryDetail): string {
  return entry.senses[0]?.glosses[0]?.text ?? "";
}

function SearchForm({
  initial,
  disabled,
  hasInscriptions,
  showSpecialChars,
  onSubmit,
}: {
  initial: SearchQueryState;
  disabled: boolean;
  hasInscriptions: boolean;
  showSpecialChars: boolean;
  onSubmit: (next: SearchQueryState) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [inputQ, setInputQ] = useState(initial.q);
  const [mode, setMode] = useState<SearchMode>(initial.mode);
  const [typos, setTypos] = useState(initial.typos);
  const [attestedOnly, setAttestedOnly] = useState(initial.attestedOnly);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit({ q: inputQ, mode, lang: initial.lang, typos, attestedOnly });
  }

  return (
    <form className="search-form" onSubmit={handleSubmit} role="search">
      <div className="search-bar-row">
        <input
          ref={inputRef}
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

        <button className="btn-primary search-submit" type="submit" disabled={disabled}>
          Search
        </button>
      </div>

      {showSpecialChars && (
        <SpecialCharBar
          inputRef={inputRef}
          value={inputQ}
          onChange={setInputQ}
          label="Insert Old Norse letter into search"
        />
      )}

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
                onSubmit({ q: inputQ, mode, lang: initial.lang, typos, attestedOnly: next });
              }}
            />
            <span>
              Attested only
              {!hasInscriptions ? " (no inscriptions pack)" : ""}
            </span>
          </label>
        </div>

        <div className="example-links" aria-label="Try searches">
          <span>Try:</span>
          {(initial.lang === "non" ? NON_SEARCH_TRY_CHIPS : SEARCH_TRY_CHIPS).map((chip) => (
            <Link
              key={chip.query}
              to={`/?${toSearchParams({ q: chip.query, mode: "auto", lang: initial.lang, typos, attestedOnly: false }).toString()}`}
              className="example-btn"
              title={`Search by ${chip.hint}`}
              draggable={false}
            >
              {chip.label}
            </Link>
          ))}
        </div>
      </div>
    </form>
  );
}

function RunicEvidencePanel({ evidence }: { evidence: CarvedEvidence }) {
  const runeParts = evidence.runes ? splitBySpan(evidence.runes, evidence.tokenRunesSpan) : null;
  const translitParts = evidence.transliteration
    ? splitBySpan(evidence.transliteration, evidence.tokenSpan)
    : null;

  return (
    <div className="rune-panel search-wotd-runes">
      {evidence.runes && (
        <div className="search-wotd-runic-line">
          {runeParts ? (
            <>
              {runeParts.before}
              <mark className="inscription-highlight">{runeParts.match}</mark>
              {runeParts.after}
            </>
          ) : (
            evidence.runes
          )}
        </div>
      )}
      {evidence.transliteration && (
        <div className="search-wotd-translit">
          {translitParts ? (
            <>
              {translitParts.before}
              <mark className="inscription-highlight">{translitParts.match}</mark>
              {translitParts.after}
            </>
          ) : (
            evidence.transliteration
          )}
        </div>
      )}
    </div>
  );
}

export function SearchView() {
  const { status, client, meta, loadedLanguages } = useWurda();
  const { languageChoice, setLanguageChoice, oldNorsePack, loadOldNorse } = useLanguage();
  const { openInNewTab } = useTabs();
  const [searchParams, setSearchParams] = useSearchParams();
  const parsed = parseSearchParams(searchParams);
  const hasExplicitLang = searchParams.has("lang");
  const explicitLang: LanguageChoice | null =
    parsed.lang === "non" ? "non" : parsed.lang === "gem-pro" ? "gem-pro" : null;
  const effectiveLang: LanguageChoice = explicitLang ?? languageChoice;
  const prevChoiceRef = useRef(languageChoice);

  // When the visitor switches the Dictionary bar after mount, sync any
  // explicit ?lang= URL param so the active search immediately follows their choice.
  useEffect(() => {
    if (prevChoiceRef.current === languageChoice) return;
    prevChoiceRef.current = languageChoice;
    if (!hasExplicitLang) return;
    if (parsed.lang !== languageChoice) {
      setSearchParams(toSearchParams({ ...parsed, lang: languageChoice }), { replace: true });
    }
  }, [languageChoice, hasExplicitLang, parsed, setSearchParams]);
  const activeQuery: SearchQueryState = { ...parsed, lang: effectiveLang };
  const trimmedQuery = activeQuery.q.trim();
  usePageTitle(trimmedQuery ? formatPageTitle(`Search: ${trimmedQuery}`) : DEFAULT_PAGE_TITLE);
  const inscriptionsPacks =
    meta?.info.inscriptions_packs && meta.info.inscriptions_packs.length > 0
      ? meta.info.inscriptions_packs
      : meta?.info.inscriptions_pack
        ? [meta.info.inscriptions_pack]
        : [];
  const inscriptionsSources = inscriptionsPacks.map((p) => p.source);
  const hasInscriptions = inscriptionsPacks.length > 0;
  const baseInscriptionsCorpora = new Set(
    (meta?.packMeta.inscriptionsPacks && meta.packMeta.inscriptionsPacks.length > 0
      ? meta.packMeta.inscriptionsPacks
      : meta?.packMeta.inscriptions
        ? [meta.packMeta.inscriptions]
        : []
    ).map((p) => p.corpus ?? "scandinavia"),
  );
  const hasPgmcInscriptions = inscriptionsPacks.some((p) =>
    baseInscriptionsCorpora.has(p.corpus_id ?? "scandinavia"),
  );
  const hasVikingAgeInscriptions = inscriptionsPacks.some(
    (p) => p.corpus_id === "viking-age",
  );
  const hasCardInscriptions =
    effectiveLang === "non" ? hasVikingAgeInscriptions : hasPgmcInscriptions;
  const shouldSearch = Boolean(trimmedQuery) || activeQuery.attestedOnly;
  const needsNon = effectiveLang === "non";
  const nonReady = loadedLanguages.includes("non");
  const formKey = `${trimmedQuery}\0${activeQuery.mode}\0${activeQuery.typos}\0${activeQuery.attestedOnly}`;
  const queryKey = `${formKey}\0${activeQuery.lang}\0${nonReady ? "non" : "pg"}`;

  const [emptyData, setEmptyData] = useState<EmptyScreenData | null>(null);
  const [outcome, setOutcome] = useState<QueryOutcome | null>(null);
  const [closeHitsState, setCloseHitsState] = useState<CloseHitsState | null>(null);
  const [otherLangState, setOtherLangState] = useState<{
    key: string;
    language: "gem-pro" | "non";
    count: number;
  } | null>(null);

  // Ensure Old Norse loads when a URL directly requests ?lang=non
  useEffect(() => {
    if (status !== "ready" || !hasExplicitLang || !needsNon || nonReady || !oldNorsePack.available) {
      return;
    }
    void loadOldNorse();
  }, [status, hasExplicitLang, needsNon, nonReady, oldNorsePack.available, loadOldNorse]);

  useEffect(() => {
    if (shouldSearch || status !== "ready" || !client) return;
    const targetLang = effectiveLang;
    const isNonEmpty = targetLang === "non";
    if (isNonEmpty && !nonReady) return;
    let active = true;

    async function loadEmptyScreen() {
      if (!client) return;

      const fixedWotd = WORD_OF_THE_DAY_BY_LANGUAGE[targetLang];
      const wotdPromise = !hasCardInscriptions
        ? Promise.resolve(null)
        : fixedWotd && fixedWotd.length > 0
          ? (async (): Promise<WordOfTheDayData | null> => {
              try {
                const picked = pickWordOfTheDay(fixedWotd);
                if (!picked) return null;
                const [entryEnv, insEnv] = await Promise.all([
                  client.entry(buildEntryRequest({ idOrLemma: picked.entryId })),
                  client.inscription(picked.signum),
                ]);
                if (!entryEnv.ok || !("found" in entryEnv.result) || !insEnv.ok) return null;
                const detail = entryEnv.result.found;
                return {
                  entry: detail,
                  evidence: extractCarvedEvidence(detail, insEnv.result),
                  descendants: pickLivingDescendants(detail.etymology.descendants, 5),
                };
              } catch {
                return null;
              }
            })()
          : targetLang === "gem-pro"
            ? client
                .search(
                  buildSearchRequest({
                    query: "",
                    language: "gem-pro",
                    attestedOnly: true,
                    limit: 100,
                  }),
                )
                .then(async (env): Promise<WordOfTheDayData | null> => {
                  if (!env.ok) return null;
                  const pool = filterWordOfTheDayPool(env.result.hits);
                  const picked = pickWordOfTheDay(pool);
                  if (!picked) return null;
                  const entryEnv = await client.entry(
                    buildEntryRequest({ idOrLemma: picked.entry_id }),
                  );
                  if (!entryEnv.ok || !("found" in entryEnv.result)) return null;
                  const detail = entryEnv.result.found;
                  const firstAtt = detail.attestations?.[0];
                  if (!firstAtt) return null;
                  const insEnv = await client.inscription(firstAtt.inscription_id);
                  if (!insEnv.ok) return null;
                  return {
                    entry: detail,
                    evidence: extractCarvedEvidence(detail, insEnv.result),
                    descendants: pickLivingDescendants(detail.etymology.descendants, 5),
                  };
                })
                .catch(() => null)
            : Promise.resolve(null);

      const carvedItems = CARVED_IN_RUNES_BY_LANGUAGE[targetLang] ?? [];
      const carvedPromise =
        hasCardInscriptions && carvedItems.length > 0
          ? Promise.all(
              carvedItems.map(async (item): Promise<CarvedCardData | null> => {
                try {
                  const [entryEnv, insEnv] = await Promise.all([
                    client.entry(buildEntryRequest({ idOrLemma: item.entryId })),
                    client.inscription(item.signum),
                  ]);
                  if (!entryEnv.ok || !("found" in entryEnv.result) || !insEnv.ok) return null;
                  return {
                    entry: entryEnv.result.found,
                    evidence: extractCarvedEvidence(entryEnv.result.found, insEnv.result),
                  };
                } catch {
                  return null;
                }
              }),
            ).then(filterDefined)
          : Promise.resolve([]);

      const meaningSource = isNonEmpty ? NON_BY_MEANING_GROUPS : BY_MEANING_GROUPS;
      const groupsPromise = Promise.all(
        meaningSource.map(async (group): Promise<MeaningGroupData | null> => {
          const resolved = await Promise.all(
            group.entryIds.map(async (id): Promise<EntryDetail | null> => {
              try {
                const env = await client.entry(buildEntryRequest({ idOrLemma: id }));
                if (!env.ok || !("found" in env.result)) return null;
                return env.result.found;
              } catch {
                return null;
              }
            }),
          );
          const entries = filterDefined(resolved);
          return entries.length > 0 ? { name: group.name, entries } : null;
        }),
      ).then(filterDefined);

      const [wordOfTheDay, carved, meaningGroups] = await Promise.all([
        wotdPromise,
        carvedPromise,
        groupsPromise,
      ]);
      if (!active) return;
      setEmptyData({ language: targetLang, wordOfTheDay, carved, meaningGroups });
    }

    void loadEmptyScreen();
    return () => {
      active = false;
    };
  }, [shouldSearch, status, client, hasCardInscriptions, effectiveLang, nonReady]);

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
    nonReady,
  ]);

  const current = shouldSearch && outcome?.key === queryKey ? outcome : null;
  const searching = shouldSearch && status === "ready" && (!current || (needsNon && !nonReady && oldNorsePack.available));
  const noResultsWithQuery = Boolean(
    current?.result && current.result.hits.length === 0 && trimmedQuery,
  );
  const otherLang = oppositeLanguage(activeQuery.lang);
  const canCheckOtherLang = Boolean(
    noResultsWithQuery && otherLang && loadedLanguages.includes(otherLang),
  );

  useEffect(() => {
    if (!canCheckOtherLang || !otherLang || status !== "ready" || !client) return;
    let active = true;
    void client
      .search(
        buildSearchRequest({
          query: trimmedQuery,
          language: otherLang,
          mode: activeQuery.mode,
          typos: activeQuery.typos,
          limit: 50,
          attestedOnly: activeQuery.attestedOnly,
        }),
      )
      .then((env) => {
        if (!active) return;
        if (env.ok && env.result.hits.length > 0) {
          setOtherLangState({
            key: queryKey,
            language: otherLang,
            count: env.result.hits.length,
          });
        } else {
          setOtherLangState(null);
        }
      })
      .catch(() => {
        if (active) setOtherLangState(null);
      });
    return () => {
      active = false;
    };
  }, [
    canCheckOtherLang,
    otherLang,
    status,
    client,
    queryKey,
    trimmedQuery,
    activeQuery.mode,
    activeQuery.typos,
    activeQuery.attestedOnly,
  ]);

  const otherLangHits =
    noResultsWithQuery && otherLangState?.key === queryKey ? otherLangState : null;

  useEffect(() => {
    if (!noResultsWithQuery || status !== "ready" || !client) return;
    let active = true;
    void findShorterPrefixHits(trimmedQuery, async (prefix) => {
      const env = await client.search(
        buildSearchRequest({
          query: prefix,
          language: activeQuery.lang || undefined,
          mode: "headword",
          typos: false,
          limit: 5,
          attestedOnly: activeQuery.attestedOnly,
        }),
      );
      return env.ok ? env.result.hits : [];
    })
      .then((res) => {
        if (active) setCloseHitsState({ key: queryKey, result: res });
      })
      .catch(() => {
        if (active) setCloseHitsState({ key: queryKey, result: null });
      });
    return () => {
      active = false;
    };
  }, [noResultsWithQuery, status, client, queryKey, trimmedQuery, activeQuery.lang, activeQuery.attestedOnly]);

  const closeHits =
    noResultsWithQuery && closeHitsState?.key === queryKey ? closeHitsState.result : null;
  const hasAttestedHit = Boolean(current?.result?.hits.some((h) => h.label.kind === "attested"));
  const hasAttestedCloseHit = Boolean(closeHits?.hits.some((h) => h.label.kind === "attested"));
  const showInscriptionsCredit = Boolean(
    hasInscriptions && (activeQuery.attestedOnly || hasAttestedHit || hasAttestedCloseHit),
  );
  const visibleEmptyData =
    !shouldSearch &&
    status === "ready" &&
    emptyData &&
    emptyData.language === effectiveLang &&
    (!needsNon || nonReady)
      ? emptyData
      : null;
  const browseLetter = trimmedQuery ? indexLetterForLemma(trimmedQuery) : "";

  return (
    <div className="search-page">
      <h1 className="section-heading">Search dictionary</h1>

      <SearchForm
        key={formKey}
        initial={activeQuery}
        disabled={status !== "ready"}
        hasInscriptions={hasInscriptions}
        showSpecialChars={activeQuery.lang === "non"}
        onSubmit={(next) => {
          setSearchParams(toSearchParams(next));
        }}
      />

      {oldNorsePack.available && !oldNorsePack.loaded && activeQuery.lang === "gem-pro" && !shouldSearch && (
        <section className="card old-norse-offer-card" aria-label="Old Norse dictionary available">
          <div className="old-norse-offer-text">
            <strong>Old Norse is also available</strong>
            <span>
              {oldNorsePack.entryCount
                ? `${oldNorsePack.entryCount.toLocaleString()} words`
                : "Full Old Norse dictionary"}
              {oldNorsePack.sizeBytes ? ` · ${formatBytesMb(oldNorsePack.sizeBytes)} download` : ""}
              {" · Younger Futhark in three variants"}
            </span>
          </div>
          <button
            type="button"
            className="btn-primary old-norse-offer-btn"
            onClick={() => setLanguageChoice("non")}
          >
            Switch to Old Norse
          </button>
        </section>
      )}

      {visibleEmptyData && (
        <div className="search-discover">
          {visibleEmptyData.wordOfTheDay && (
            <section className="card search-wotd-card" aria-label="Word of the day">
              <div className="search-wotd-head">
                <div className="search-wotd-title-wrap">
                  <h2 className="section-heading">Word of the day</h2>
                  <div className="search-wotd-lemma-row">
                    <Link
                      to={entryHref(visibleEmptyData.wordOfTheDay.entry.id)}
                      className="search-wotd-lemma"
                      draggable={false}
                    >
                      {renderLemma(
                        visibleEmptyData.wordOfTheDay.entry.lemma,
                        visibleEmptyData.wordOfTheDay.entry.label,
                      )}
                    </Link>
                    <LabelPill label={visibleEmptyData.wordOfTheDay.entry.label} showInscriptions={false} />
                  </div>
                  <p className="search-wotd-gloss">{primaryGloss(visibleEmptyData.wordOfTheDay.entry)}</p>
                  <p className="search-hit-meta">
                    {formatPosLine(
                      visibleEmptyData.wordOfTheDay.entry.pos,
                      visibleEmptyData.wordOfTheDay.entry.gender,
                      visibleEmptyData.wordOfTheDay.entry.class,
                    )}
                  </p>
                </div>
                <Link
                  to={entryHref(visibleEmptyData.wordOfTheDay.entry.id)}
                  className="search-open-entry-link"
                >
                  Open entry →
                </Link>
              </div>

              <div className="search-wotd-inscription">
                <RunicEvidencePanel evidence={visibleEmptyData.wordOfTheDay.evidence} />
                <div className="search-wotd-ins-meta">
                  <Link
                    to={inscriptionHref(visibleEmptyData.wordOfTheDay.evidence.inscriptionId)}
                    className="search-carved-signum"
                  >
                    {visibleEmptyData.wordOfTheDay.evidence.signum}
                  </Link>
                  <span>
                    {[
                      visibleEmptyData.wordOfTheDay.evidence.objectType,
                      visibleEmptyData.wordOfTheDay.evidence.place,
                      formatDatingEn(visibleEmptyData.wordOfTheDay.evidence.dating),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                {visibleEmptyData.wordOfTheDay.evidence.translation && (
                  <p className="search-wotd-translation">
                    {visibleEmptyData.wordOfTheDay.evidence.translation}
                  </p>
                )}
              </div>

              {visibleEmptyData.wordOfTheDay.descendants.length > 0 && (
                <div className="search-wotd-desc">
                  <span className="search-wotd-desc-label">Living descendants:</span>
                  <ul className="search-desc-chips">
                    {visibleEmptyData.wordOfTheDay.descendants.map((d) => (
                      <li key={`${d.lang}-${d.term}`} className="search-desc-chip">
                        <span className="search-desc-lang">{d.lang}</span>{" "}
                        <span className={scriptFontClass(d.lang)}>
                          {normalizeLemmaForDisplay(d.term)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <InscriptionAttribution source={visibleEmptyData.wordOfTheDay.evidence.source} />
            </section>
          )}

          {visibleEmptyData.carved.length > 0 && (
            <section className="card" aria-label="Carved in runes">
              <h2 className="section-heading">Carved in runes</h2>
              <div className="search-carved-grid">
                {visibleEmptyData.carved.map((item) => (
                  <article key={item.entry.id} className="search-carved-item">
                    <div className="search-carved-runes" lang="und-Runr">
                      {item.evidence.runes ?? item.evidence.transliteration}
                    </div>
                    <div className="search-carved-reading">{item.evidence.transliteration}</div>
                    <div className="search-carved-lemma-row">
                      <Link
                        to={entryHref(item.entry.id)}
                        className="search-carved-lemma"
                        draggable={false}
                      >
                        {renderLemma(item.entry.lemma, item.entry.label)}
                      </Link>
                      <LabelPill label={item.entry.label} showInscriptions={false} />
                    </div>
                    {primaryGloss(item.entry) && (
                      <p className="search-carved-gloss">{primaryGloss(item.entry)}</p>
                    )}
                    <div className="search-carved-meta">
                      <Link
                        to={inscriptionHref(item.evidence.inscriptionId)}
                        className="search-carved-signum"
                      >
                        {item.evidence.signum}
                      </Link>
                      {item.evidence.place && <span> · {item.evidence.place}</span>}
                    </div>
                  </article>
                ))}
              </div>
              <InscriptionAttribution
                sources={visibleEmptyData.carved.map((item) => item.evidence.source)}
              />
            </section>
          )}

          {visibleEmptyData.meaningGroups.length > 0 && (
            <section className="card" aria-label="By meaning">
              <h2 className="section-heading">By meaning</h2>
              <div className="search-meaning-grid">
                {visibleEmptyData.meaningGroups.map((group) => (
                  <div key={group.name} className="search-meaning-group">
                    <h3 className="search-meaning-title">{group.name}</h3>
                    <ul className="search-meaning-list">
                      {group.entries.map((entry) => (
                        <li key={entry.id} className="search-meaning-item">
                          <div className="search-meaning-head">
                            <Link
                              to={entryHref(entry.id)}
                              className="search-meaning-lemma"
                              draggable={false}
                            >
                              {renderLemma(entry.lemma, entry.label)}
                            </Link>
                            {entry.label.kind === "attested" && (
                              <LabelPill label={entry.label} showInscriptions={false} />
                            )}
                          </div>
                          {primaryGloss(entry) && (
                            <span className="search-meaning-gloss">{primaryGloss(entry)}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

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
            <section className="card search-empty-card" aria-label="No results">
              <p className="search-empty">
                {!trimmedQuery && activeQuery.attestedOnly
                  ? hasInscriptions
                    ? "No attested entries found."
                    : "No inscriptions pack is loaded."
                  : `No matching entries for “${trimmedQuery}”.`}
              </p>

              {otherLangHits && (
                <div className="search-other-lang-banner" role="status">
                  <span>
                    Not found in {languageLabel(activeQuery.lang)}. Found{" "}
                    <strong>{otherLangHits.count}</strong>{" "}
                    {otherLangHits.count === 1 ? "entry" : "entries"} in{" "}
                    {languageLabel(otherLangHits.language)}.
                  </span>
                  <button
                    type="button"
                    className="btn-primary search-other-lang-btn"
                    onClick={() => {
                      const nextChoice: LanguageChoice = otherLangHits.language;
                      setLanguageChoice(nextChoice);
                      setSearchParams(
                        toSearchParams({ ...activeQuery, lang: otherLangHits.language }),
                      );
                    }}
                  >
                    View {languageLabel(otherLangHits.language)} results
                  </button>
                </div>
              )}

              {!otherLangHits &&
                trimmedQuery &&
                activeQuery.lang === "gem-pro" &&
                oldNorsePack.available &&
                !oldNorsePack.loaded && (
                  <div className="search-other-lang-banner" role="status">
                    <span>
                      Old Norse is not downloaded yet
                      {oldNorsePack.sizeBytes ? ` (${formatBytesMb(oldNorsePack.sizeBytes)} once)` : ""}.
                    </span>
                    <button
                      type="button"
                      className="btn-primary search-other-lang-btn"
                      onClick={() => {
                        setLanguageChoice("non");
                        setSearchParams(toSearchParams({ ...activeQuery, lang: "non" }));
                      }}
                    >
                      Search Old Norse for “{trimmedQuery}”
                    </button>
                  </div>
                )}

              {closeHits && closeHits.hits.length > 0 && (
                <div className="search-close-section" aria-label="Close words">
                  <h2 className="section-heading">
                    Close words starting with “{closeHits.prefix}”
                  </h2>
                  <ul className="search-hit-list search-close-list">
                    {closeHits.hits.map((hit) => (
                      <li key={hit.entry_id} className="search-hit-row search-close-row">
                        <div className="search-hit-main">
                          <Link
                            to={entryHref(hit.entry_id)}
                            className="search-hit-lemma"
                            draggable={false}
                          >
                            {renderLemma(hit.lemma, hit.label)}
                          </Link>
                          {hit.gloss_preview && (
                            <span className="search-hit-gloss">{hit.gloss_preview}</span>
                          )}
                          <span className="search-hit-meta">
                            {formatPosLine(hit.pos, hit.gender, hit.class)}
                          </span>
                        </div>
                        <div className="search-hit-right">
                          <LanguageBadge language={hit.language} compact />
                          <LabelPill label={hit.label} showInscriptions={false} />
                          <button
                            type="button"
                            className="open-in-tab-btn"
                            aria-label={`Open ${renderLemma(hit.lemma, hit.label)} in new tab`}
                            onClick={() =>
                              openInNewTab(entryHref(hit.entry_id), renderLemma(hit.lemma, hit.label))
                            }
                          >
                            Open in new tab
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {trimmedQuery && (
                <div className="search-tips-section">
                  <h2 className="section-heading">Tips</h2>
                  <ul className="search-tips-list">
                    <li>Check the spelling or keep Allow typos turned on.</li>
                    <li>You do not need macrons or special letters (try th for þ or a for ą).</li>
                    <li>Try a shorter root, or switch between Auto, Headword, and Gloss.</li>
                    {activeQuery.attestedOnly && (
                      <li>Clear Attested only to include reconstructed entries.</li>
                    )}
                  </ul>
                  <p className="search-index-link-row">
                    <Link
                      to={`/entry?letter=${encodeURIComponent(browseLetter)}`}
                      className="search-index-link"
                    >
                      {browseLetter === "-"
                        ? "Browse suffixes in the word index →"
                        : `Browse words starting with “${browseLetter}” in the word index →`}
                    </Link>
                  </p>
                </div>
              )}

              {showInscriptionsCredit && <InscriptionAttribution sources={inscriptionsSources} />}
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
                      <LanguageBadge language={hit.language} compact />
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
              {showInscriptionsCredit && (
                <div className="search-results-attribution">
                  <InscriptionAttribution sources={inscriptionsSources} />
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
                    <span className="analyser-badges">
                      <LanguageBadge language={entryLanguageCode(hit.entry_id) ?? activeQuery.lang} compact />
                      <LabelPill label={hit.label} showInscriptions={false} />
                    </span>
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
