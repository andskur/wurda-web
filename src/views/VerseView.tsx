import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { ErrorBanner } from "../components/ErrorBanner";
import { LabelPill } from "../components/LabelPill";
import { LanguageBadge } from "../components/LanguageBadge";
import { InscriptionAttribution } from "../components/InscriptionAttribution";
import { useLanguage } from "../context/LanguageContext";
import { useWurda } from "../context/WurdaContext";
import {
  NON_VERSE_EASY_TO_RHYME_IDS,
  NON_VERSE_EXAMPLE_ENTRY_ID,
  VERSE_EASY_TO_RHYME_IDS,
  VERSE_EXAMPLE_ENTRY_ID,
  VERSE_EXAMPLE_SIGNUM,
} from "../lib/featured";
import { entryHref, formatPosLine, normalizeLemmaForDisplay, renderLemma } from "../lib/format";
import {
  formatDatingEn,
  formatSummaryFindPlace,
  inscriptionHref,
} from "../lib/inscriptionsFormat";
import { NoProsodyNote } from "../components/NoProsodyNote";
import { languageLabel, languageSettings } from "../lib/pairings";
import { buildAlliterateRequest, buildEntryRequest, buildRhymeRequest } from "../lib/requests";
import { filterDefined } from "../lib/searchEmpty";
import { getAvailableLanguages } from "../lib/searchHelpers";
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
              {hit.gloss_preview ? `${hit.gloss_preview} · ` : ""}
              {formatPosLine(hit.pos, hit.gender, hit.class)}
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

function primaryGloss(entry: EntryDetail): string {
  return entry.senses[0]?.glosses[0]?.text ?? "";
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
  const languages = getAvailableLanguages(meta?.info ?? null).filter(
    (code) => languageSettings(code)?.hasProsody,
  );
  const inscriptionsPacks =
    meta?.info.inscriptions_packs && meta.info.inscriptions_packs.length > 0
      ? meta.info.inscriptions_packs
      : meta?.info.inscriptions_pack
        ? [meta.info.inscriptions_pack]
        : [];
  const hasInscriptions = inscriptionsPacks.length > 0;
  const requestSeqRef = useRef(0);

  const [word, setWord] = useState("");
  const [lang, setLang] = useState("");
  const noProsodyLanguage = languageSettings(languageChoice)?.hasProsody ? null : languageChoice;
  const effectiveLang = lang || (noProsodyLanguage ? "gem-pro" : languageChoice);
  const oldNorsePack = packs.non;
  const isOldNorseMode = effectiveLang === "non";
  const [pos, setPos] = useState<Pos | "">("");
  const [limit, setLimit] = useState(25);
  const [prefixSkip, setPrefixSkip] = useState(true);
  const [sameVowel, setSameVowel] = useState(false);
  const [norse, setNorse] = useState(false);
  const [half, setHalf] = useState(false);
  const [loose, setLoose] = useState(false);
  const [sameRoot, setSameRoot] = useState(false);

  const [allitRes, setAllitRes] = useState<AlliterateResult | null>(null);
  const [allitErr, setAllitErr] = useState<SimpleError | null>(null);
  const [rhymeRes, setRhymeRes] = useState<RhymeResult | null>(null);
  const [rhymeErr, setRhymeErr] = useState<SimpleError | null>(null);
  const [loading, setLoading] = useState(false);
  const [examples, setExamples] = useState<VerseExamplesData | null>(null);

  useEffect(() => {
    if (status !== "ready" || !client) return;
    if (isOldNorseMode && !oldNorsePack.loaded) return;
    let active = true;

    async function loadExamples() {
      if (!client) return;

      const insPromise =
        !isOldNorseMode && hasInscriptions
          ? client
              .inscription(VERSE_EXAMPLE_SIGNUM)
              .then((env) => (env.ok ? env.result : null))
              .catch(() => null)
          : Promise.resolve(null);

      const workedId = isOldNorseMode ? NON_VERSE_EXAMPLE_ENTRY_ID : VERSE_EXAMPLE_ENTRY_ID;
      const easyIds = isOldNorseMode ? NON_VERSE_EASY_TO_RHYME_IDS : VERSE_EASY_TO_RHYME_IDS;
      const exLang = isOldNorseMode ? "non" : undefined;

      const workedPromise = client
        .entry(buildEntryRequest({ idOrLemma: workedId }))
        .then(async (env): Promise<WorkedExampleData | null> => {
          if (!env.ok || !("found" in env.result)) return null;
          const entry = env.result.found;
          const [aEnv, rEnv] = await Promise.all([
            client.alliterate(
              buildAlliterateRequest({
                word: entry.lemma,
                language: exLang,
                limit: 6,
                prefixSkip: true,
              }),
            ),
            client.rhyme(
              buildRhymeRequest({
                word: entry.lemma,
                language: exLang,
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
                  language: exLang,
                  limit: 1,
                  prefixSkip: true,
                }),
              ),
              client.rhyme(
                buildRhymeRequest({
                  word: entry.lemma,
                  language: exLang,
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
      setExamples({ inscription, worked, easyToRhyme });
    }

    void loadExamples();
    return () => {
      active = false;
    };
  }, [status, client, hasInscriptions, isOldNorseMode, oldNorsePack.loaded]);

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
    if (!client || !targetWord) return;
    const reqId = ++requestSeqRef.current;
    const effectiveLimit = overrideLimit ?? limit;
    setLoading(true);
    const posList: Pos[] = pos ? [pos] : [];
    try {
      const [aEnv, rEnv] = await Promise.all([
        client.alliterate(
          buildAlliterateRequest({
            word: targetWord,
            language: lang || (languageChoice === "non" ? "non" : undefined),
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
            language: lang || (languageChoice === "non" ? "non" : undefined),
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

  const hasSearched = Boolean(allitRes || rhymeRes || allitErr || rhymeErr || loading);
  const showExamples = !hasSearched && Boolean(
    examples && (examples.inscription || examples.worked || examples.easyToRhyme.length > 0),
  );
  const dr12Line =
    examples?.inscription?.readings.find((r) => r.kind === "fornspr")?.text ??
    examples?.inscription?.transliteration ??
    null;
  const dr12English =
    examples?.inscription?.readings.find((r) => r.kind === "english")?.text ?? null;

  return (
    <div className="verse-page">
      <h1 className="section-heading">Verse: Alliteration &amp; Rhyme</h1>
      <NoProsodyNote language={noProsodyLanguage} what="Alliteration and rhyme are" />

      <form className="verse-form" onSubmit={handleSubmit}>
        <div className="verse-bar">
          <input
            className="verse-input"
            type="text"
            aria-label="Word for alliteration and rhyme"
            placeholder={
              isOldNorseMode ? "Enter an Old Norse word…" : "Enter a Proto-Germanic word…"
            }
            value={word}
            onChange={(e) => {
              const next = e.target.value;
              setWord(next);
              if (!next.trim()) {
                clearResults();
              }
            }}
          />

          <select
            className="verse-select"
            aria-label="Language"
            value={lang}
            onChange={(e) => setLang(e.target.value)}
          >
            <option value="">Default ({languageLabel(effectiveLang)})</option>
            {languages.map((code) => (
              <option key={code} value={code}>
                {languageLabel(code)}
              </option>
            ))}
          </select>

          <select
            className="verse-select"
            aria-label="Part of speech"
            value={pos}
            onChange={(e) => setPos(e.target.value as Pos | "")}
          >
            <option value="">All parts of speech</option>
            {POS_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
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

      {showExamples && examples && (
        <div className="verse-examples">
          {examples.inscription && (
            <section className="card verse-example-ins" aria-label="Alliteration in runes">
              <div className="verse-card-head">
                <h2 className="section-heading" style={{ margin: 0 }}>
                  Alliteration on the horn
                </h2>
                <span className="verse-card-sub">
                  <Link to={inscriptionHref(examples.inscription.id)} className="verse-ins-signum">
                    {examples.inscription.signum}
                  </Link>
                  {" · "}
                  {[
                    examples.inscription.object.object_type_en,
                    formatSummaryFindPlace(
                      examples.inscription.signum,
                      examples.inscription.object.find_place,
                    ),
                    formatDatingEn(examples.inscription.dating.text),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>

              <div className="rune-panel verse-ins-panel">
                {examples.inscription.runes && (
                  <div className="verse-ins-runes" lang="und-Runr">
                    <StaveMarkedText text={examples.inscription.runes} staveChars={["ᚺ"]} />
                  </div>
                )}
                {dr12Line && (
                  <div className="verse-ins-line">
                    <StaveMarkedText text={dr12Line} staveChars={["h"]} />
                  </div>
                )}
              </div>

              {dr12English && <p className="verse-ins-translation">{dr12English}</p>}
              {examples.inscription?.source && (
                <InscriptionAttribution source={examples.inscription.source} />
              )}
            </section>
          )}

          {examples.worked && (
            <section className="card verse-worked-card" aria-label="Worked example">
              <div className="verse-card-head">
                <div className="verse-worked-title">
                  <h2 className="section-heading" style={{ margin: 0 }}>
                    Worked example
                  </h2>
                  <div className="verse-worked-headword">
                    <Link to={entryHref(examples.worked.entry.id)} className="verse-worked-lemma">
                      {renderLemma(examples.worked.entry.lemma, examples.worked.entry.label)}
                    </Link>
                    <LabelPill label={examples.worked.entry.label} showInscriptions={false} />
                    {primaryGloss(examples.worked.entry) && (
                      <span className="verse-meta">{primaryGloss(examples.worked.entry)}</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleExampleSearch(examples.worked!.entry.lemma)}
                >
                  Search {renderLemma(examples.worked.entry.lemma, examples.worked.entry.label)}
                </button>
              </div>

              <div className="verse-grid">
                <div className="verse-worked-col">
                  <div className="verse-card-head">
                    <h3 className="verse-sub-heading">Alliterates</h3>
                    <span className="verse-card-sub">
                      stave {examples.worked.allit.stave.value} · {examples.worked.allit.total} word
                      {examples.worked.allit.total === 1 ? "" : "s"}
                    </span>
                  </div>
                  <HitList hits={examples.worked.allit.hits} />
                </div>

                <div className="verse-worked-col">
                  <div className="verse-card-head">
                    <h3 className="verse-sub-heading">Rhymes</h3>
                    <span className="verse-card-sub">{formatRhymeHeader(examples.worked.rhyme)}</span>
                  </div>
                  <HitList hits={examples.worked.rhyme.hits} />
                </div>
              </div>
            </section>
          )}

          {examples.easyToRhyme.length > 0 && (
            <section className="card" aria-label="Easy to rhyme">
              <h2 className="section-heading">Easy to rhyme</h2>
              <div className="verse-easy-grid">
                {examples.easyToRhyme.map((item) => (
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
                    {primaryGloss(item.entry) && (
                      <span className="verse-easy-gloss">{primaryGloss(item.entry)}</span>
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

      {(hasSearched || (!showExamples && !examples)) && (
        <div className="verse-grid">
          <section className="card" aria-label="Alliterates">
            <div className="verse-card-head">
              <h2 className="section-heading" style={{ margin: 0 }}>
                Alliterates
              </h2>
              {allitRes && (
                <span className="verse-card-sub">
                  stave {allitRes.stave.value} · {allitRes.total} word
                  {allitRes.total === 1 ? "" : "s"}
                </span>
              )}
            </div>
            {allitErr && <ErrorBanner code={allitErr.code} message={allitErr.message} />}
            {allitRes ? (
              <>
                {allitRes.same_root_hidden > 0 && (
                  <p className="verse-meta" style={{ marginBottom: "8px" }}>
                    {allitRes.same_root_hidden} same-root result
                    {allitRes.same_root_hidden === 1 ? "" : "s"} hidden.
                  </p>
                )}
                <HitList hits={allitRes.hits} />
                {allitRes.truncated && limit < 200 && (
                  <button type="button" className="verse-more" onClick={handleShowMore}>
                    Show more
                  </button>
                )}
              </>
            ) : (
              !allitErr && (
                <p className="verse-empty">
                  {loading ? "Finding alliterations…" : "Enter a word above to find alliterations."}
                </p>
              )
            )}
          </section>

          <section className="card" aria-label="Rhymes">
            <div className="verse-card-head">
              <h2 className="section-heading" style={{ margin: 0 }}>
                Rhymes
              </h2>
              {rhymeRes && <span className="verse-card-sub">{formatRhymeHeader(rhymeRes)}</span>}
            </div>
            {rhymeErr && <ErrorBanner code={rhymeErr.code} message={rhymeErr.message} />}
            {rhymeRes ? (
              <>
                {rhymeRes.same_root_hidden > 0 && (
                  <p className="verse-meta" style={{ marginBottom: "8px" }}>
                    {rhymeRes.same_root_hidden} same-root result
                    {rhymeRes.same_root_hidden === 1 ? "" : "s"} hidden.
                  </p>
                )}
                <HitList hits={rhymeRes.hits} />
                {rhymeRes.truncated && limit < 200 && (
                  <button type="button" className="verse-more" onClick={handleShowMore}>
                    Show more
                  </button>
                )}
              </>
            ) : (
              !rhymeErr && (
                <p className="verse-empty">
                  {loading ? "Finding rhymes…" : "Enter a word above to find rhymes."}
                </p>
              )
            )}
          </section>
        </div>
      )}
    </div>
  );
}
