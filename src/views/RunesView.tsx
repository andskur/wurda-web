import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { CopyButton } from "../components/CopyButton";
import { ErrorBanner } from "../components/ErrorBanner";
import { LabelPill } from "../components/LabelPill";
import { useWurda } from "../context/WurdaContext";
import { RUNES_WRITE_EXAMPLE_ID } from "../lib/featured";
import { entryHref, renderLemma } from "../lib/format";
import { PGMC_PAIRING, PGMC_SCRIPT } from "../lib/pairings";
import {
  buildEntryRequest,
  buildReadRequest,
  buildSearchRequest,
  buildTranslitRequest,
  buildWriteRequest,
} from "../lib/requests";
import { extractRuneNameMap, NO_RUNE_NAME_TEXT, orderRunesByKylver } from "../lib/runeNames";
import { filterDefined } from "../lib/searchEmpty";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/runes.css";
import type {
  Direction,
  EntryDetail,
  ReadResult,
  Separator,
  TranslitResult,
  WriteResult,
} from "../wasm/pkg/web/types";

interface SimpleError {
  code: string;
  message: string;
}

interface WriteExampleData {
  entry: EntryDetail;
  written: WriteResult;
}

const SEPARATORS: Separator[] = ["none", "space", "single-dot", "double-dot", "cross"];
const DIRECTIONS: Direction[] = ["ltr", "rtl", "boustrophedon"];

function primaryGloss(entry: EntryDetail): string {
  return entry.senses[0]?.glosses[0]?.text ?? "";
}

export function RunesView() {
  usePageTitle(formatPageTitle("Runes"));
  const { status, client, meta } = useWurda();
  const [searchParams] = useSearchParams();
  const initialWrite = searchParams.get("write") ?? "";

  const pairings = meta?.pairings ?? [];
  const scripts = meta?.scripts ?? [];
  const defaultPairing = pairings.find((p) => p.id === PGMC_PAIRING)?.id ?? PGMC_PAIRING;
  const defaultScript = scripts.find((s) => s.id === PGMC_SCRIPT)?.id ?? PGMC_SCRIPT;
  const primaryScript = scripts.find((s) => s.id === defaultScript);
  const paletteLetters = useMemo(() => orderRunesByKylver(primaryScript), [primaryScript]);

  const [writeInput, setWriteInput] = useState(initialWrite);
  const [writePairing, setWritePairing] = useState("");
  const [separator, setSeparator] = useState<Separator>("space");
  const [direction, setDirection] = useState<Direction>("ltr");
  const [maxAlts, setMaxAlts] = useState(4);
  const [showTrace, setShowTrace] = useState(true);
  const [writeRes, setWriteRes] = useState<WriteResult | null>(null);
  const [writeErr, setWriteErr] = useState<SimpleError | null>(null);
  const [writeExample, setWriteExample] = useState<WriteExampleData | null>(null);

  const [readInput, setReadInput] = useState("");
  const [readPairing, setReadPairing] = useState<string>("__default__");
  const [readRes, setReadRes] = useState<ReadResult | null>(null);
  const [readErr, setReadErr] = useState<SimpleError | null>(null);
  const [runeNames, setRuneNames] = useState<Map<string, EntryDetail[]> | null>(null);

  const [translitInput, setTranslitInput] = useState("");
  const [translitScript, setTranslitScript] = useState("");
  const [translitReverse, setTranslitReverse] = useState(false);
  const [translitRes, setTranslitRes] = useState<TranslitResult | null>(null);
  const [translitErr, setTranslitErr] = useState<SimpleError | null>(null);

  const effectiveWritePairing = writePairing || defaultPairing;
  const effectiveReadPairing = readPairing === "__default__" ? defaultPairing : readPairing;
  const effectiveScript = translitScript || defaultScript;

  useEffect(() => {
    if (!initialWrite || status !== "ready" || !client) return;
    let active = true;
    void client
      .write(
        buildWriteRequest({
          textOrId: initialWrite,
          pairing: defaultPairing || undefined,
          separator: "space",
          direction: "ltr",
          maxAlternatives: 4,
          trace: true,
        }),
      )
      .then((env) => {
        if (!active) return;
        if (env.ok) {
          setWriteRes(env.result);
          setWriteErr(null);
        } else {
          setWriteRes(null);
          setWriteErr(env.error);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setWriteRes(null);
        setWriteErr({
          code: "worker_error",
          message: err instanceof Error ? err.message : String(err),
        });
      });
    return () => {
      active = false;
    };
  }, [initialWrite, status, client, defaultPairing]);

  useEffect(() => {
    if (status !== "ready" || !client) return;
    let active = true;

    const writeExPromise = client
      .entry(buildEntryRequest({ idOrLemma: RUNES_WRITE_EXAMPLE_ID }))
      .then(async (env): Promise<WriteExampleData | null> => {
        if (!env.ok || !("found" in env.result)) return null;
        const entry = env.result.found;
        const wEnv = await client.write(
          buildWriteRequest({
            textOrId: entry.id,
            pairing: defaultPairing || undefined,
            separator: "space",
            direction: "ltr",
            maxAlternatives: 4,
            trace: false,
          }),
        );
        if (!wEnv.ok) return null;
        return { entry, written: wEnv.result };
      })
      .catch(() => null);

    const runeNamesPromise = client
      .search(buildSearchRequest({ query: "rune", mode: "gloss", limit: 100 }))
      .then(async (env): Promise<Map<string, EntryDetail[]>> => {
        if (!env.ok) return new Map();
        const details = await Promise.all(
          env.result.hits.map(async (hit): Promise<EntryDetail | null> => {
            try {
              const eEnv = await client.entry(buildEntryRequest({ idOrLemma: hit.entry_id }));
              return eEnv.ok && "found" in eEnv.result ? eEnv.result.found : null;
            } catch {
              return null;
            }
          }),
        );
        return extractRuneNameMap(filterDefined(details));
      })
      .catch(() => new Map<string, EntryDetail[]>());

    void Promise.all([writeExPromise, runeNamesPromise]).then(([ex, names]) => {
      if (!active) return;
      setWriteExample(ex);
      setRuneNames(names);
    });

    return () => {
      active = false;
    };
  }, [status, client, defaultPairing]);

  async function runWrite(target: string) {
    if (!client || !target.trim()) return;
    try {
      const env = await client.write(
        buildWriteRequest({
          textOrId: target,
          pairing: effectiveWritePairing || undefined,
          separator,
          direction,
          maxAlternatives: maxAlts,
          trace: showTrace,
        }),
      );
      if (env.ok) {
        setWriteRes(env.result);
        setWriteErr(null);
      } else {
        setWriteRes(null);
        setWriteErr(env.error);
      }
    } catch (err: unknown) {
      setWriteRes(null);
      setWriteErr({
        code: "worker_error",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  async function handleWrite(e: FormEvent) {
    e.preventDefault();
    if (!writeInput.trim()) {
      setWriteRes(null);
      setWriteErr(null);
      return;
    }
    await runWrite(writeInput);
  }

  async function handleRead(e: FormEvent) {
    e.preventDefault();
    if (!client || !readInput.trim()) {
      setReadRes(null);
      setReadErr(null);
      return;
    }
    try {
      const env = await client.read(
        buildReadRequest({
          runes: readInput,
          pairing: effectiveReadPairing || undefined,
          maxCandidates: 12,
        }),
      );
      if (env.ok) {
        setReadRes(env.result);
        setReadErr(null);
      } else {
        setReadRes(null);
        setReadErr(env.error);
      }
    } catch (err: unknown) {
      setReadRes(null);
      setReadErr({
        code: "worker_error",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  async function handleTranslit(e: FormEvent) {
    e.preventDefault();
    if (!client || !translitInput) return;
    try {
      const env = await client.transliterate(
        buildTranslitRequest({
          text: translitInput,
          script: effectiveScript || undefined,
          reverse: translitReverse,
        }),
      );
      if (env.ok) {
        setTranslitRes(env.result);
        setTranslitErr(null);
      } else {
        setTranslitRes(null);
        setTranslitErr(env.error);
      }
    } catch (err: unknown) {
      setTranslitRes(null);
      setTranslitErr({
        code: "worker_error",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const showWriteExample = !writeRes && !writeErr && Boolean(writeExample);
  const showFullFuthark = !readRes && !readErr && paletteLetters.length > 0;

  return (
    <div className="runes-page">
      <h1 className="section-heading">Runes</h1>

      <div className="runes-two-col">
        <section className="card" aria-label="Write runes">
          <h2 className="section-heading">Write</h2>
          <form className="runes-form" onSubmit={(e) => void handleWrite(e)}>
            <div className="runes-input-row">
              <input
                className="runes-text-input"
                type="text"
                aria-label="Text or entry ID to write in runes"
                placeholder="Latin lemma or entry ID…"
                value={writeInput}
                onChange={(e) => {
                  const next = e.target.value;
                  setWriteInput(next);
                  if (!next.trim()) {
                    setWriteRes(null);
                    setWriteErr(null);
                  }
                }}
              />
              <button type="submit" className="btn-primary" disabled={status !== "ready"}>
                Write
              </button>
            </div>

            <div className="runes-options">
              <label className="runes-field">
                <span>Pairing</span>
                <select
                  className="runes-select"
                  value={effectiveWritePairing}
                  onChange={(e) => setWritePairing(e.target.value)}
                >
                  {pairings.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.id}
                    </option>
                  ))}
                </select>
              </label>

              <label className="runes-field">
                <span>Separator</span>
                <select
                  className="runes-select"
                  value={separator}
                  onChange={(e) => setSeparator(e.target.value as Separator)}
                >
                  {SEPARATORS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="runes-field">
                <span>Direction</span>
                <select
                  className="runes-select"
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as Direction)}
                >
                  {DIRECTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>

              <label className="runes-field">
                <span>Alts</span>
                <input
                  className="runes-number"
                  type="number"
                  min={0}
                  max={16}
                  value={maxAlts}
                  onChange={(e) => setMaxAlts(Number(e.target.value))}
                />
              </label>

              <label className="runes-field">
                <input
                  type="checkbox"
                  checked={showTrace}
                  onChange={(e) => setShowTrace(e.target.checked)}
                />
                <span>Trace</span>
              </label>
            </div>
          </form>

          {writeErr && <ErrorBanner code={writeErr.code} message={writeErr.message} />}

          {showWriteExample && writeExample && (
            <div className="runes-write-example" aria-label="Write example">
              <div className="runes-example-head">
                <div className="runes-example-title">
                  <span className="runes-example-kicker">Example</span>
                  <Link to={entryHref(writeExample.entry.id)} className="runes-example-lemma">
                    {renderLemma(writeExample.entry.lemma, writeExample.entry.label)}
                  </Link>
                  {primaryGloss(writeExample.entry) && (
                    <span className="runes-muted">{primaryGloss(writeExample.entry)}</span>
                  )}
                </div>
                <LabelPill label={writeExample.entry.label} showInscriptions={false} />
              </div>

              <div className="rune-panel runes-output-panel">
                <div className="runes-output-head">
                  <div className="runes-example-big">{writeExample.written.text}</div>
                  <CopyButton
                    label="Copy"
                    ariaLabel="Copy example runes"
                    variant="dark"
                    text={writeExample.written.text}
                  />
                </div>
                <div className="runes-translit">{writeExample.written.transliteration}</div>
              </div>

              <div className="runes-example-foot">
                <span className="runes-muted">
                  {writeExample.written.pairing.id} · basis: {writeExample.written.basis.kind}
                </span>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setWriteInput(writeExample.entry.id);
                    void runWrite(writeExample.entry.id);
                  }}
                >
                  Show full breakdown
                </button>
              </div>
            </div>
          )}

          {writeRes && (
            <div>
              <div className="rune-panel runes-output-panel">
                <div className="runes-output-head">
                  <div className="runes-big">{writeRes.text}</div>
                  <CopyButton label="Copy" ariaLabel="Copy runes" variant="dark" text={writeRes.text} />
                </div>
                <div className="runes-translit">{writeRes.transliteration}</div>
              </div>
              <div className="runes-meta-line">
                <LabelPill label={writeRes.label} /> · {writeRes.pairing.id} · basis:{" "}
                {writeRes.basis.kind} (draft spelling rules)
                {writeRes.warnings.length > 0 &&
                  ` · warnings: ${writeRes.warnings.map((w) => w.message).join("; ")}`}
              </div>

              {writeRes.glyphs.length > 0 && (
                <>
                  <h3 className="section-heading">Glyphs</h3>
                  <ul className="glyph-strip">
                    {writeRes.glyphs.map((g, idx) => (
                      <li key={`${g.letter ?? "sep"}-${idx}`} className="glyph-cell">
                        <span className="glyph-char">{g.char ?? " "}</span>
                        <span className="glyph-name">{g.letter ?? "—"}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {writeRes.alternatives.length > 0 && (
                <>
                  <h3 className="section-heading">Alternatives</h3>
                  <ul className="alt-list">
                    {writeRes.alternatives.map((alt, idx) => (
                      <li key={`${alt.text}-${idx}`}>
                        <span className="runes">{alt.text}</span> ({alt.transliteration})
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {writeRes.trace.length > 0 && (
                <>
                  <h3 className="section-heading">Spelling trace</h3>
                  <ol className="trace-list">
                    {writeRes.trace.map((step, idx) => (
                      <li key={`${step.rule}-${idx}`}>
                        <strong>{step.stage}</strong> · {step.rule}: {step.before} → {step.after}
                        {step.note ? ` (${step.note})` : ""}
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          )}
        </section>

        <section className="card" aria-label="Read runes">
          <h2 className="section-heading">Read</h2>
          <form className="runes-form" onSubmit={(e) => void handleRead(e)}>
            <div className="runes-input-row">
              <input
                className="runes-text-input runes"
                type="text"
                aria-label="Runes to read"
                placeholder="Type or click runes below…"
                value={readInput}
                onChange={(e) => {
                  const next = e.target.value;
                  setReadInput(next);
                  if (!next.trim()) {
                    setReadRes(null);
                    setReadErr(null);
                  }
                }}
              />
              <button type="submit" className="btn-primary" disabled={status !== "ready"}>
                Read
              </button>
            </div>

            <div className="runes-options">
              <label className="runes-field">
                <span>Pairing</span>
                <select
                  className="runes-select"
                  value={readPairing}
                  onChange={(e) => setReadPairing(e.target.value)}
                >
                  {pairings.map((p) => (
                    <option key={p.id} value={p.id === defaultPairing ? "__default__" : p.id}>
                      {p.id}
                    </option>
                  ))}
                  <option value="">Transliteration only</option>
                </select>
              </label>
            </div>
          </form>

          {paletteLetters.length > 0 && (
            <>
              {showFullFuthark ? (
                <div className="futhark-ref" aria-label="Elder Futhark (G 88 Kylver order)">
                  <div className="futhark-ref-head">
                    <span className="runes-example-kicker">Elder Futhark</span>
                    <span className="runes-muted">Kylver stone (G 88) order · click to add</span>
                  </div>
                  <div className="futhark-grid">
                    {paletteLetters.map((letter) => {
                      const glyph = letter.char ?? "";
                      const entries = runeNames?.get(glyph) ?? [];
                      const nameLabel =
                        entries.length > 0
                          ? entries.map((en) => renderLemma(en.lemma, en.label)).join(" / ")
                          : NO_RUNE_NAME_TEXT;
                      return (
                        <button
                          key={glyph}
                          type="button"
                          className="futhark-tile"
                          data-rune={glyph}
                          title={`${glyph} (${letter.translit})`}
                          aria-label={`${glyph} sound ${letter.translit}, ${nameLabel}`}
                          onClick={() => setReadInput((prev) => prev + glyph)}
                        >
                          <span className="futhark-glyph">{glyph}</span>
                          <span className="futhark-sound">{letter.translit}</span>
                          <span
                            className={
                              entries.length > 0 ? "futhark-name" : "futhark-name futhark-name-missing"
                            }
                          >
                            {nameLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="palette-grid" aria-label="Elder Futhark palette">
                  {paletteLetters.map((letter) => {
                    const glyph = letter.char ?? "";
                    return (
                      <button
                        key={glyph}
                        type="button"
                        className="palette-btn"
                        title={`${glyph} (${letter.translit})`}
                        aria-label={`${glyph} ${letter.translit}`}
                        onClick={() => setReadInput((prev) => prev + glyph)}
                      >
                        {glyph}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="palette-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() =>
                    setReadInput((prev) => {
                      const next = Array.from(prev).slice(0, -1).join("");
                      if (!next.trim()) {
                        setReadRes(null);
                        setReadErr(null);
                      }
                      return next;
                    })
                  }
                >
                  Backspace
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setReadInput("");
                    setReadRes(null);
                    setReadErr(null);
                  }}
                >
                  Clear
                </button>
              </div>
            </>
          )}

          {readErr && <ErrorBanner code={readErr.code} message={readErr.message} />}

          {readRes && (
            <div>
              <p className="runes-meta-line">
                Transliteration: <strong>{readRes.transliteration}</strong> ·{" "}
                <LabelPill label={readRes.label} showInscriptions={false} />
                {readRes.warnings.length > 0 &&
                  ` · warnings: ${readRes.warnings.map((w) => w.message).join("; ")}`}
              </p>
              {readRes.words.length === 0 ? (
                <p className="runes-muted">
                  {effectiveReadPairing
                    ? "No candidate readings found."
                    : "Select a pairing to rank dictionary readings."}
                </p>
              ) : (
                readRes.words.map((word, widx) => (
                  <div key={`${word.runes}-${widx}`} style={{ marginBottom: "14px" }}>
                    <h3 className="section-heading">
                      <span className="runes">{word.runes}</span> · {word.transliteration}
                    </h3>
                    {word.candidates.length === 0 ? (
                      <p className="runes-muted">No matching candidates.</p>
                    ) : (
                      <ul className="reading-list">
                        {word.candidates.map((cand, cidx) => (
                          <li key={`${cand.text}-${cidx}`} className="reading-item">
                            <div className="reading-head">
                              <span>
                                {cand.entry_id ? (
                                  <Link to={entryHref(cand.entry_id)} className="lemma">
                                    {renderLemma(cand.text, cand.label)}
                                  </Link>
                                ) : (
                                  <span className="lemma">
                                    {renderLemma(cand.text, cand.label)}
                                  </span>
                                )}
                                {cand.detail ? ` — ${cand.detail}` : ""}
                              </span>
                              <LabelPill label={cand.label} showInscriptions={false} />
                            </div>
                            <span className="reading-meta">
                              source: {cand.source} · score: {cand.score}
                              {cand.assumptions.length > 0
                                ? ` · assumes: ${cand.assumptions.join(", ")}`
                                : ""}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </section>
      </div>

      <section className="card" aria-label="Transliterate">
        <h2 className="section-heading">Transliterate</h2>
        <form className="runes-form" onSubmit={(e) => void handleTranslit(e)}>
          <div className="runes-input-row">
            <input
              className="runes-text-input"
              type="text"
              aria-label="Text to transliterate"
              placeholder={translitReverse ? "Latin transliteration…" : "Runic text…"}
              value={translitInput}
              onChange={(e) => setTranslitInput(e.target.value)}
            />
            <button type="submit" className="btn-primary" disabled={status !== "ready"}>
              Transliterate
            </button>
          </div>
          <div className="runes-options">
            <label className="runes-field">
              <span>Script</span>
              <select
                className="runes-select"
                value={effectiveScript}
                onChange={(e) => setTranslitScript(e.target.value)}
              >
                {scripts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.id})
                  </option>
                ))}
              </select>
            </label>
            <label className="runes-field">
              <input
                type="checkbox"
                checked={translitReverse}
                onChange={(e) => setTranslitReverse(e.target.checked)}
              />
              <span>Latin → Runes (reverse)</span>
            </label>
          </div>
        </form>

        {translitErr && <ErrorBanner code={translitErr.code} message={translitErr.message} />}
        {translitRes && (
          <div className="translit-output-row">
            <div className={translitRes.reverse ? "translit-output runes" : "translit-output"}>
              {translitRes.output}
            </div>
            <CopyButton label="Copy" ariaLabel="Copy transliteration" text={translitRes.output} />
          </div>
        )}
      </section>
    </div>
  );
}
