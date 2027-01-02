import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { ErrorBanner } from "../components/ErrorBanner";
import { LabelPill } from "../components/LabelPill";
import { LanguageBadge } from "../components/LanguageBadge";
import { InscriptionAttribution } from "../components/InscriptionAttribution";
import { VerseSkeleton } from "../components/PageSkeleton";
import { useLanguage } from "../context/LanguageContext";
import { useWurda } from "../context/WurdaContext";
import { VERSE_EXAMPLE_SIGNUM, VERSE_EXAMPLES_BY_LANGUAGE } from "../lib/featured";
import {
  entryHref,
  formatPosFilterLabel,
  formatPosLine,
  normalizeLemmaForDisplay,
  renderLemma,
} from "../lib/format";
import { primaryMeaningOrFallback } from "../lib/glosses";
import {
  formatDatingEn,
  formatSummaryFindPlace,
  inscriptionHref,
} from "../lib/inscriptionsFormat";
import { NoProsodyNote } from "../components/NoProsodyNote";
import {
  isOptionalLanguage,
  languageLabel,
  languageSettings,
  settingsForWordsIn,
  type LanguageCode,
} from "../lib/pairings";
import { buildAlliterateRequest, buildEntryRequest, buildRhymeRequest } from "../lib/requests";
import { filterDefined } from "../lib/searchEmpty";
import { markStaveWords } from "../lib/verseEmpty";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/verse.css";
import type {
  AlliterateResult,
  EntryDetail,
  InscriptionResult,
  Pos,
  ProsodyHit,
  RhymeResult,
} from "../wasm/pkg/web/types";

interface SimpleError {
  code: string;
  message: string;
}

interface WorkedExampleData {
  entry: EntryDetail;
  allit: AlliterateResult;
  rhyme: RhymeResult;
}

interface EasyRhymeItem {
  entry: EntryDetail;
  allitTotal: number;
  rhymeTotal: number;
}

interface VerseExamplesData {
  language: LanguageCode;
  inscription: InscriptionResult | null;
  worked: WorkedExampleData | null;
  easyToRhyme: EasyRhymeItem[];
}

const POS_OPTIONS: Pos[] = [
  "noun",
  "propn",
  "verb",
  "adj",
  "adv",
  "pron",
  "det",
  "num",
  "adp",
  "cconj",
  "part",
  "intj",
  "x",
];

function VerseLemma({ hit }: { hit: ProsodyHit }) {
  const star = hit.label.kind === "reconstructed" && !hit.lemma.startsWith("*") ? "*" : "";
  const raw = hit.lemma.startsWith("*") ? hit.lemma.slice(1) : hit.lemma;
  const prefix = hit.skipped_prefix && raw.startsWith(hit.skipped_prefix) ? hit.skipped_prefix : "";
  const rest = prefix ? raw.slice(prefix.length) : raw;

  return (
    <span className="verse-lemma">
      {star}
      {prefix && <span className="verse-prefix">{normalizeLemmaForDisplay(prefix)}</span>}
      <strong className="verse-stem">{normalizeLemmaForDisplay(rest)}</strong>
    </span>
  );
}

function HitList({ hits, showLanguage = false }: { hits: ProsodyHit[]; showLanguage?: boolean }) {
  if (hits.length === 0) {
    return <p className="verse-empty">No matching entries.</p>;
  }
  return (
    <ul className="verse-hit-list">
      {hits.map((hit) => (
        <li key={hit.entry_id} className="verse-hit-row">
          <div className="verse-hit-main">
            <Link to={entryHref(hit.entry_id)} className="verse-lemma-link" draggable={false}>
              <VerseLemma hit={hit} />
            </Link>
            {showLanguage && <LanguageBadge language={hit.language} compact />}{" "}
            <span className="verse-meta">
              {[
                hit.gloss_preview,
                formatPosLine(hit.pos, hit.gender, hit.class, hit.lemma),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          <LabelPill label={hit.label} showInscriptions={false} />
        </li>
      ))}
    </ul>
  );
}

function formatRhymeHeader(res: RhymeResult): string {
  const label = res.loose ? `${res.kind} loose rhyme` : `${res.kind} rhyme`;
  const rime =
    res.kind === "half"
      ? res.rime.coda
        ? `-${res.rime.coda}-`
        : "(no coda)"
      : `-${res.rime.nucleus}${res.rime.coda}-`;
  return `${label} ${rime} · ${res.total} word${res.total === 1 ? "" : "s"}`;
}

function StaveMarkedText({ text, staveChars }: { text: string; staveChars: readonly string[] }) {
  const parts = markStaveWords(text, staveChars);
  return (
    <>
      {parts.map((seg, idx) =>
        seg.marked ? (
          <mark key={idx} className="verse-stave-mark">
            {seg.text}
          </mark>
        ) : (
          <span key={idx}>{seg.text}</span>
        ),
      )}
    </>
  );
}

export function VerseView() {
  usePageTitle(formatPageTitle("Verse"));
  const { status, client, meta } = useWurda();
  const { languageChoice, packs } = useLanguage();
  const inscriptionsPacks =
    meta?.info.inscriptions_packs && meta.info.inscriptions_packs.length > 0
      ? meta.info.inscriptions_packs
      : meta?.info.inscriptions_pack
        ? [meta.info.inscriptions_pack]
        : [];
  const hasInscriptions = inscriptionsPacks.length > 0;
  const hasOldGutnish = Boolean(
    meta?.info.packs.some((p) => p.languages.includes("gmq-ogt")),
  );
  const requestSeqRef = useRef(0);

  const [word, setWord] = useState("");
  const [useOldGutnish, setUseOldGutnish] = useState(false);
  const noProsodyLanguage = languageSettings(languageChoice)?.hasProsody ? null : languageChoice;
  const prosodyLanguage = noProsodyLanguage ? "gem-pro" : languageChoice;
  const isOldNorseMode = prosodyLanguage === "non";
  const effectiveLang = isOldNorseMode && useOldGutnish && hasOldGutnish ? "gmq-ogt" : prosodyLanguage;
  const verseLang: LanguageCode = settingsForWordsIn(effectiveLang)?.code ?? "gem-pro";
  const activeOptionalPack = isOptionalLanguage(verseLang) ? packs[verseLang] : null;
  const dictionaryOpen = !activeOptionalPack || activeOptionalPack.loaded;
  const waitingOptionalPack = Boolean(
    activeOptionalPack &&
      !activeOptionalPack.loaded &&
      activeOptionalPack.available &&
      activeOptionalPack.state.status !== "error",
  );
  const optionalPackUnavailable = Boolean(
    activeOptionalPack &&
      (!activeOptionalPack.available || activeOptionalPack.state.status === "error"),
  );
  const [pos, setPos] = useState<Pos | "">("");
  const [limit, setLimit] = useState(25);
  const [prefixSkip, setPrefixSkip] = useState(true);
  const [sameVowel, setSameVowel] = useState(false);
  const [norse, setNorse] = useState(false);
  const [half, setHalf] = useState(false);
  const [loose, setLoose] = useState(false);
  const [sameRoot, setSameRoot] = useState(false);

  const [resultLang, setResultLang] = useState<string>(effectiveLang);
  const [allitRes, setAllitRes] = useState<AlliterateResult | null>(null);
  const [allitErr, setAllitErr] = useState<SimpleError | null>(null);
  const [rhymeRes, setRhymeRes] = useState<RhymeResult | null>(null);
  const [rhymeErr, setRhymeErr] = useState<SimpleError | null>(null);
  const [loading, setLoading] = useState(false);
  const [examples, setExamples] = useState<VerseExamplesData | null>(null);
  const prevQueryKeyRef = useRef<string>(`${effectiveLang}|${dictionaryOpen ? 1 : 0}`);

  const visibleAllitRes = resultLang === effectiveLang ? allitRes : null;
  const visibleAllitErr = resultLang === effectiveLang ? allitErr : null;
  const visibleRhymeRes = resultLang === effectiveLang ? rhymeRes : null;
  const visibleRhymeErr = resultLang === effectiveLang ? rhymeErr : null;

  useEffect(() => {
    if (status !== "ready" || !client || noProsodyLanguage) return;
    const example = VERSE_EXAMPLES_BY_LANGUAGE[verseLang];
    if (!dictionaryOpen || !example) return;
    const { entryId: workedId, easyToRhymeIds: easyIds } = example;
    let active = true;

    async function loadExamples() {
      if (!client) return;

      const insPromise =
        verseLang === "gem-pro" && hasInscriptions
          ? client
              .inscription(VERSE_EXAMPLE_SIGNUM)
              .then((env) => (env.ok ? env.result : null))
              .catch(() => null)
          : Promise.resolve(null);

      const workedPromise = client
        .entry(buildEntryRequest({ idOrLemma: workedId }))
        .then(async (env): Promise<WorkedExampleData | null> => {
          if (!env.ok || !("found" in env.result)) return null;
          const entry = env.result.found;
          const [aEnv, rEnv] = await Promise.all([
            client.alliterate(
              buildAlliterateRequest({
                word: entry.lemma,
                language: verseLang,
                limit: 6,
                prefixSkip: true,
              }),
            ),
            client.rhyme(
              buildRhymeRequest({
                word: entry.lemma,
                language: verseLang,
                limit: 6,
                prefixSkip: true,
              }),
            ),
          ]);
          if (!aEnv.ok || !rEnv.ok) return null;
          return { entry, allit: aEnv.result, rhyme: rEnv.result };
        })
        .catch(() => null);

      const easyPromise = Promise.all(
        easyIds.map(async (id): Promise<EasyRhymeItem | null> => {
          try {
            const env = await client.entry(buildEntryRequest({ idOrLemma: id }));
            if (!env.ok || !("found" in env.result)) return null;
            const entry = env.result.found;
            const [aEnv, rEnv] = await Promise.all([
              client.alliterate(
                buildAlliterateRequest({
                  word: entry.lemma,
                  language: verseLang,
                  limit: 1,
                  prefixSkip: true,
                }),
              ),
              client.rhyme(
                buildRhymeRequest({
                  word: entry.lemma,
                  language: verseLang,
                  limit: 1,
                  prefixSkip: true,
                }),
              ),
            ]);
            if (!aEnv.ok || !rEnv.ok) return null;
            return { entry, allitTotal: aEnv.result.total, rhymeTotal: rEnv.result.total };
          } catch {
            return null;
          }
        }),
      ).then(filterDefined);

      const [inscription, worked, easyToRhyme] = await Promise.all([
        insPromise,
        workedPromise,
        easyPromise,
      ]);
      if (!active) return;
      setExamples({
        language: verseLang,
        inscription,
        worked,
        easyToRhyme,
      });
    }

    void loadExamples();
    return () => {
      active = false;
    };
  }, [status, client, hasInscriptions, verseLang, dictionaryOpen, noProsodyLanguage]);

  function clearResults() {
    requestSeqRef.current += 1;
    setAllitRes(null);
    setAllitErr(null);
    setRhymeRes(null);
    setRhymeErr(null);
    setLoading(false);
  }

  async function runVerse(overrideLimit?: number, overrideWord?: string) {
    const targetWord = (overrideWord ?? word).trim();
    if (!client || !targetWord || noProsodyLanguage) return;
    const reqId = ++requestSeqRef.current;
    const effectiveLimit = overrideLimit ?? limit;
    setLoading(true);
    const posList: Pos[] = pos ? [pos] : [];
    try {
      const [aEnv, rEnv] = await Promise.all([
        client.alliterate(
          buildAlliterateRequest({
            word: targetWord,
            language: effectiveLang,
            pos: posList,
            limit: effectiveLimit,
            prefixSkip,
            sameVowel,
            norse,
            sameRoot,
          }),
        ),
        client.rhyme(
          buildRhymeRequest({
            word: targetWord,
            language: effectiveLang,
            pos: posList,
            limit: effectiveLimit,
            prefixSkip,
            half,
            loose,
            sameRoot,
          }),
        ),
      ]);
      if (reqId !== requestSeqRef.current) return;
      setResultLang(effectiveLang);
      setAllitRes(aEnv.ok ? aEnv.result : null);
      setAllitErr(aEnv.ok ? null : aEnv.error);
      setRhymeRes(rEnv.ok ? rEnv.result : null);
      setRhymeErr(rEnv.ok ? null : rEnv.error);
    } catch (err: unknown) {
      if (reqId !== requestSeqRef.current) return;
      const workerErr: SimpleError = {
        code: "worker_error",
        message: err instanceof Error ? err.message : String(err),
      };
      setResultLang(effectiveLang);
      setAllitRes(null);
      setAllitErr(workerErr);
      setRhymeRes(null);
      setRhymeErr(workerErr);
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }

  // Re-run a typed query asynchronously when the language, Old Gutnish toggle, or pack readiness changes.
  // Results are keyed by resultLang, so stale output hides immediately without setState in the effect body.
  useEffect(() => {
    const queryKey = `${effectiveLang}|${dictionaryOpen ? 1 : 0}`;
    if (prevQueryKeyRef.current === queryKey) return;
    prevQueryKeyRef.current = queryKey;
    const targetWord = word.trim();
    if (!targetWord || status !== "ready" || !client || !dictionaryOpen || noProsodyLanguage) return;
    let active = true;
    const reqId = ++requestSeqRef.current;
    const posList: Pos[] = pos ? [pos] : [];
    Promise.all([
      client.alliterate(
        buildAlliterateRequest({
          word: targetWord,
          language: effectiveLang,
          pos: posList,
          limit,
          prefixSkip,
          sameVowel,
          norse,
          sameRoot,
        }),
      ),
      client.rhyme(
        buildRhymeRequest({
          word: targetWord,
          language: effectiveLang,
          pos: posList,
          limit,
          prefixSkip,
          half,
          loose,
          sameRoot,
        }),
      ),
    ])
      .then(([aEnv, rEnv]) => {
        if (!active || reqId !== requestSeqRef.current) return;
        setResultLang(effectiveLang);
        setAllitRes(aEnv.ok ? aEnv.result : null);
        setAllitErr(aEnv.ok ? null : aEnv.error);
        setRhymeRes(rEnv.ok ? rEnv.result : null);
        setRhymeErr(rEnv.ok ? null : rEnv.error);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active || reqId !== requestSeqRef.current) return;
        const workerErr: SimpleError = {
          code: "worker_error",
          message: err instanceof Error ? err.message : String(err),
        };
        setResultLang(effectiveLang);
        setAllitRes(null);
        setAllitErr(workerErr);
        setRhymeRes(null);
        setRhymeErr(workerErr);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    effectiveLang,
    dictionaryOpen,
    noProsodyLanguage,
    status,
    client,
    word,
    pos,
    limit,
    prefixSkip,
    sameVowel,
    norse,
    half,
    loose,
    sameRoot,
  ]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!word.trim()) {
      clearResults();
      return;
    }
    void runVerse();
  }

  function handleShowMore() {
    const next = Math.min(200, limit + 25);
    setLimit(next);
    void runVerse(next);
  }

  function handleExampleSearch(lemma: string) {
    setWord(lemma);
    void runVerse(undefined, lemma);
  }

  const examplesLoadedForLang = Boolean(
    examples && examples.language === verseLang && dictionaryOpen,
  );
  const visibleExamples = examplesLoadedForLang ? examples : null;
  const hasExampleContent = Boolean(
    visibleExamples &&
      (visibleExamples.inscription ||
        visibleExamples.worked ||
        visibleExamples.easyToRhyme.length > 0),
  );
  const hasSearched = Boolean(
    visibleAllitRes || visibleRhymeRes || visibleAllitErr || visibleRhymeErr || loading,
  );
  const showExamples = !hasSearched && hasExampleContent;
  const dr12Line =
    visibleExamples?.inscription?.readings.find((r) => r.kind === "fornspr")?.text ??
    visibleExamples?.inscription?.transliteration ??
    null;
  const dr12English =
    visibleExamples?.inscription?.readings.find((r) => r.kind === "english")?.text ?? null;

  if (noProsodyLanguage) {
    return (
      <div className="verse-page">
        <h1 className="page-title">Verse</h1>
        <NoProsodyNote language={noProsodyLanguage} what="Alliteration and rhyme are" />
      </div>
    );
  }

  return (
    <div className="verse-page">
      <h1 className="page-title">Verse</h1>

      <form className="verse-form" onSubmit={handleSubmit}>
        <div className="verse-bar">
          <input
            className="verse-input"
            type="text"
            aria-label="Word for alliteration and rhyme"
            placeholder={`Enter ${settingsForWordsIn(effectiveLang)?.article ?? "a"} ${languageLabel(effectiveLang)} word…`}
            value={word}
            onChange={(e) => {
              const next = e.target.value;
              setWord(next);
              if (!next.trim()) {
                clearResults();
              }
            }}
          />

          {isOldNorseMode && hasOldGutnish && (
            <select
              className="verse-select"
              aria-label="Variety"
              value={useOldGutnish ? "gmq-ogt" : "non"}
              onChange={(e) => setUseOldGutnish(e.target.value === "gmq-ogt")}
            >
              <option value="non">{languageLabel("non")}</option>
              <option value="gmq-ogt">{languageLabel("gmq-ogt")}</option>
            </select>
          )}

          <select
            className="verse-select"
            aria-label="Part of speech"
            value={pos}
            onChange={(e) => setPos(e.target.value as Pos | "")}
          >
            <option value="">All parts of speech</option>
            {POS_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {formatPosFilterLabel(p)}
              </option>
            ))}
          </select>

          <input
            className="verse-limit"
            type="number"
            aria-label="Limit"
            min={1}
            max={200}
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
          />

          <button type="submit" className="btn-primary verse-submit" disabled={status !== "ready"}>
            {loading ? "Finding…" : "Find"}
          </button>
        </div>

        <div className="flag-chips" role="group" aria-label="Verse matching options">
          <button
            type="button"
            className="flag-chip"
            aria-pressed={prefixSkip}
            onClick={() => setPrefixSkip((v) => !v)}
          >
            Skip prefixes
          </button>
          <button
            type="button"
            className="flag-chip"
            aria-pressed={sameVowel}
            onClick={() => setSameVowel((v) => !v)}
          >
            Same vowel
          </button>
          <button
            type="button"
            className="flag-chip"
            aria-pressed={norse}
            onClick={() => setNorse((v) => !v)}
          >
            Norse rules
          </button>
          <button
            type="button"
            className="flag-chip"
            aria-pressed={half}
            onClick={() => setHalf((v) => !v)}
          >
            Half rhyme
          </button>
          <button
            type="button"
            className="flag-chip"
            aria-pressed={loose}
            onClick={() => setLoose((v) => !v)}
          >
            Loose rhyme
          </button>
          <button
            type="button"
            className="flag-chip"
            aria-pressed={sameRoot}
            onClick={() => setSameRoot((v) => !v)}
          >
            Include same root
          </button>
        </div>
      </form>

      {showExamples && visibleExamples && (
        <div className="verse-examples">
          {visibleExamples.inscription && (
            <section className="card verse-example-ins" aria-label="Alliteration in runes">
              <div className="verse-card-head">
                <h2 className="section-heading" style={{ margin: 0 }}>
                  Alliteration on the horn
                </h2>
                <span className="verse-card-sub">
                  <Link to={inscriptionHref(visibleExamples.inscription.id)} className="verse-ins-signum">
                    {visibleExamples.inscription.signum}
                  </Link>
                  {" · "}
                  {[
                    visibleExamples.inscription.object.object_type_en,
                    formatSummaryFindPlace(
                      visibleExamples.inscription.signum,
                      visibleExamples.inscription.object.find_place,
                    ),
                    formatDatingEn(visibleExamples.inscription.dating.text),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>

              <div className="rune-panel verse-ins-panel">
                {visibleExamples.inscription.runes && (
                  <div className="verse-ins-runes" lang="und-Runr">
                    <StaveMarkedText text={visibleExamples.inscription.runes} staveChars={["ᚺ"]} />
                  </div>
                )}
                {dr12Line && (
                  <div className="verse-ins-line">
                    <StaveMarkedText text={dr12Line} staveChars={["h"]} />
                  </div>
                )}
              </div>

              {dr12English && <p className="verse-ins-translation">{dr12English}</p>}
              {visibleExamples.inscription?.source && (
                <InscriptionAttribution source={visibleExamples.inscription.source} />
              )}
            </section>
          )}

          {visibleExamples.worked && (
            <section className="card verse-worked-card" aria-label="Worked example">
              <div className="verse-card-head">
                <div className="verse-worked-title">
                  <h2 className="section-heading" style={{ margin: 0 }}>
                    Worked example
                  </h2>
                  <div className="verse-worked-headword">
                    <Link to={entryHref(visibleExamples.worked.entry.id)} className="verse-worked-lemma">
                      {renderLemma(visibleExamples.worked.entry.lemma, visibleExamples.worked.entry.label)}
                    </Link>
                    <LabelPill label={visibleExamples.worked.entry.label} showInscriptions={false} />
                    {primaryMeaningOrFallback(visibleExamples.worked.entry) && (
                      <span className="verse-meta">{primaryMeaningOrFallback(visibleExamples.worked.entry)}</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleExampleSearch(visibleExamples.worked!.entry.lemma)}
                >
                  Search {renderLemma(visibleExamples.worked.entry.lemma, visibleExamples.worked.entry.label)}
                </button>
              </div>

              <div className="verse-grid">
                <div className="verse-worked-col">
                  <div className="verse-card-head">
                    <h3 className="verse-sub-heading">Alliterates</h3>
                    <span className="verse-card-sub">
                      stave {visibleExamples.worked.allit.stave.value} · {visibleExamples.worked.allit.total} word
                      {visibleExamples.worked.allit.total === 1 ? "" : "s"}
                    </span>
                  </div>
                  <HitList hits={visibleExamples.worked.allit.hits} />
                </div>

                <div className="verse-worked-col">
                  <div className="verse-card-head">
                    <h3 className="verse-sub-heading">Rhymes</h3>
                    <span className="verse-card-sub">{formatRhymeHeader(visibleExamples.worked.rhyme)}</span>
                  </div>
                  <HitList hits={visibleExamples.worked.rhyme.hits} />
                </div>
              </div>
            </section>
          )}

          {visibleExamples.easyToRhyme.length > 0 && (
            <section className="card" aria-label="Easy to rhyme">
              <h2 className="section-heading">Easy to rhyme</h2>
              <div className="verse-easy-grid">
                {visibleExamples.easyToRhyme.map((item) => (
                  <button
                    key={item.entry.id}
                    type="button"
                    className="verse-easy-btn"
                    onClick={() => handleExampleSearch(item.entry.lemma)}
                  >
                    <div className="verse-easy-top">
                      <span className="verse-easy-lemma">
                        {renderLemma(item.entry.lemma, item.entry.label)}
                      </span>
                      {item.entry.label.kind === "attested" && (
                        <LabelPill label={item.entry.label} showInscriptions={false} />
                      )}
                    </div>
                    {primaryMeaningOrFallback(item.entry) && (
                      <span className="verse-easy-gloss">{primaryMeaningOrFallback(item.entry)}</span>
                    )}
                    <span className="verse-easy-counts">
                      {item.rhymeTotal} rhyme{item.rhymeTotal === 1 ? "" : "s"} · {item.allitTotal}{" "}
                      allit.
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {(status === "loading" ||
        waitingOptionalPack ||
        (status === "ready" &&
          !hasSearched &&
          !examplesLoadedForLang &&
          !optionalPackUnavailable) ||
        (loading && !visibleAllitRes && !visibleRhymeRes)) &&
      status !== "error" ? (
        <VerseSkeleton
          label={
            waitingOptionalPack
              ? `Loading ${languageLabel(verseLang)} dictionary…`
              : "Finding verse matches…"
          }
        />
      ) : (
        (hasSearched || !showExamples) && (
        <div className="verse-grid">
          <section className="card" aria-label="Alliterates">
            <div className="verse-card-head">
              <h2 className="section-heading" style={{ margin: 0 }}>
                Alliterates
              </h2>
              {visibleAllitRes && (
                <span className="verse-card-sub">
                  stave {visibleAllitRes.stave.value} · {visibleAllitRes.total} word
                  {visibleAllitRes.total === 1 ? "" : "s"}
                </span>
              )}
            </div>
            {visibleAllitErr && (
              <ErrorBanner code={visibleAllitErr.code} message={visibleAllitErr.message} />
            )}
            {visibleAllitRes ? (
              <>
                {visibleAllitRes.same_root_hidden > 0 && (
                  <p className="verse-meta" style={{ marginBottom: "8px" }}>
                    {visibleAllitRes.same_root_hidden} same-root result
                    {visibleAllitRes.same_root_hidden === 1 ? "" : "s"} hidden.
                  </p>
                )}
                <div
                  className="verse-results-scroll scroll-card-body wurda-scroll"
                  tabIndex={0}
                  role="region"
                  aria-label="Alliteration hits"
                >
                  <HitList hits={visibleAllitRes.hits} />
                </div>
                {visibleAllitRes.truncated && limit < 200 && (
                  <button type="button" className="verse-more" onClick={handleShowMore}>
                    Show more
                  </button>
                )}
              </>
            ) : (
              !visibleAllitErr && (
                loading ? (
                  <VerseSkeleton label="Finding alliterations…" />
                ) : (
                  <p className="verse-empty">Enter a word above to find alliterations.</p>
                )
              )
            )}
          </section>

          <section className="card" aria-label="Rhymes">
            <div className="verse-card-head">
              <h2 className="section-heading" style={{ margin: 0 }}>
                Rhymes
              </h2>
              {visibleRhymeRes && (
                <span className="verse-card-sub">{formatRhymeHeader(visibleRhymeRes)}</span>
              )}
            </div>
            {visibleRhymeErr && (
              <ErrorBanner code={visibleRhymeErr.code} message={visibleRhymeErr.message} />
            )}
            {visibleRhymeRes ? (
              <>
                {visibleRhymeRes.same_root_hidden > 0 && (
                  <p className="verse-meta" style={{ marginBottom: "8px" }}>
                    {visibleRhymeRes.same_root_hidden} same-root result
                    {visibleRhymeRes.same_root_hidden === 1 ? "" : "s"} hidden.
                  </p>
                )}
                <div
                  className="verse-results-scroll scroll-card-body wurda-scroll"
                  tabIndex={0}
                  role="region"
                  aria-label="Rhyme hits"
                >
                  <HitList hits={visibleRhymeRes.hits} />
                </div>
                {visibleRhymeRes.truncated && limit < 200 && (
                  <button type="button" className="verse-more" onClick={handleShowMore}>
                    Show more
                  </button>
                )}
              </>
            ) : (
              !visibleRhymeErr && (
                loading ? (
                  <VerseSkeleton label="Finding rhymes…" />
                ) : (
                  <p className="verse-empty">Enter a word above to find rhymes.</p>
                )
              )
            )}
          </section>
        </div>
        )
      )}
    </div>
  );
}
