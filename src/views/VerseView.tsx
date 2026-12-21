import { useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { ErrorBanner } from "../components/ErrorBanner";
import { LabelPill } from "../components/LabelPill";
import { useWurda } from "../context/WurdaContext";
import { entryHref, formatPosLine, normalizeLemmaForDisplay } from "../lib/format";
import { buildAlliterateRequest, buildRhymeRequest } from "../lib/requests";
import { getAvailableLanguages } from "../lib/searchHelpers";
import "../styles/verse.css";
import type { AlliterateResult, Pos, ProsodyHit, RhymeResult } from "../wasm/pkg/web/types";

interface SimpleError {
  code: string;
  message: string;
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

function HitList({ hits }: { hits: ProsodyHit[] }) {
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

export function VerseView() {
  const { status, client, meta } = useWurda();
  const languages = getAvailableLanguages(meta?.info ?? null);
  const requestSeqRef = useRef(0);

  const [word, setWord] = useState("");
  const [lang, setLang] = useState("");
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

  async function runVerse(overrideLimit?: number) {
    if (!client || !word.trim()) return;
    const reqId = ++requestSeqRef.current;
    const effectiveLimit = overrideLimit ?? limit;
    setLoading(true);
    const posList: Pos[] = pos ? [pos] : [];
    try {
      const [aEnv, rEnv] = await Promise.all([
        client.alliterate(
          buildAlliterateRequest({
            word,
            language: lang || undefined,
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
            word,
            language: lang || undefined,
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
    void runVerse();
  }

  function handleShowMore() {
    const next = Math.min(200, limit + 25);
    setLimit(next);
    void runVerse(next);
  }

  return (
    <div className="verse-page">
      <h1 className="section-heading">Verse — Alliteration &amp; Rhyme</h1>

      <form className="verse-form" onSubmit={handleSubmit}>
        <div className="verse-bar">
          <input
            className="verse-input"
            type="text"
            aria-label="Word for alliteration and rhyme"
            placeholder="Enter a Proto-Germanic word…"
            value={word}
            onChange={(e) => setWord(e.target.value)}
          />

          <select
            className="verse-select"
            aria-label="Language"
            value={lang}
            onChange={(e) => setLang(e.target.value)}
          >
            <option value="">Default language</option>
            {languages.map((code) => (
              <option key={code} value={code}>
                {code}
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
            !allitErr && <p className="verse-empty">Enter a word above to find alliterations.</p>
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
            !rhymeErr && <p className="verse-empty">Enter a word above to find rhymes.</p>
          )}
        </section>
      </div>
    </div>
  );
}
