import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { CopyButton } from "../components/CopyButton";
import { ErrorBanner } from "../components/ErrorBanner";
import { LabelPill } from "../components/LabelPill";
import { SpecialCharBar } from "../components/SpecialCharBar";
import { useLanguage, useRequiredLanguages } from "../context/LanguageContext";
import { useWurda } from "../context/WurdaContext";
import { RUNES_WRITE_EXAMPLE_BY_LANGUAGE } from "../lib/featured";
import { entryHref, renderLemma } from "../lib/format";
import { primaryGloss } from "../lib/glosses";
import {
  buildPairingOptions,
  isStavelessPairing,
  isStavelessScript,
  languageForEntryId,
  languageForPairing,
  orthographyKeyFamily,
  basisNoun,
  pairingForLanguage,
  PGMC_PAIRING,
  PGMC_SCRIPT,
  RUNDATA_VARIANT_NOTE,
  SCRIPT_DESCRIPTIONS,
  scriptForPairing,
  GOTHIC_RUNES_NOTE,
  GOTHIC_RUNES_PAIRING,
  isOptionalLanguage,
  languageLabel,
  scriptClassForPairing,
  scriptLangForPairing,
  scriptClassForScript,
  scriptLangForScript,
} from "../lib/pairings";
import { formatPlaces } from "../lib/verses";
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
  SearchHit,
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

export function RunesView() {
  usePageTitle(formatPageTitle("Runes"));
  const { status, client, meta } = useWurda();
  const { languageChoice, yfVariant, packs } = useLanguage();
  const oldNorsePack = packs.non;
  const [searchParams] = useSearchParams();
  const initialWrite = searchParams.get("write") ?? "";
  const initialPairing = searchParams.get("pairing") ?? "";
  const writeInputRef = useRef<HTMLInputElement | null>(null);

  const pairingOptions = useMemo(() => buildPairingOptions(meta), [meta]);
  const scripts = meta?.scripts ?? [];

  // A word opened from its entry page is written in the runes of its own language.
  const contextDefaultPairing =
    pairingForLanguage(languageForEntryId(initialWrite) ?? languageChoice, yfVariant) ?? PGMC_PAIRING;
  const fallbackWritePairing = initialPairing || contextDefaultPairing;
  const defaultScript =
    scriptForPairing(fallbackWritePairing, meta) ??
    scripts.find((s) => s.id === PGMC_SCRIPT)?.id ??
    PGMC_SCRIPT;

  const [writeInput, setWriteInput] = useState(initialWrite);
  const [writePairing, setWritePairing] = useState(initialPairing);
  const [separator, setSeparator] = useState<Separator>("space");
  const [direction, setDirection] = useState<Direction>("ltr");
  const [maxAlts, setMaxAlts] = useState(4);
  const [showTrace, setShowTrace] = useState(true);
  const [writeRes, setWriteRes] = useState<WriteResult | null>(null);
  const [writeErr, setWriteErr] = useState<SimpleError | null>(null);
  const [writeExample, setWriteExample] = useState<WriteExampleData | null>(null);
  const [rSuggestionHits, setRSuggestionHits] = useState<SearchHit[]>([]);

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

  const effectiveWritePairing = writePairing || fallbackWritePairing;
  const effectiveWriteLang = languageForPairing(effectiveWritePairing) ?? "gem-pro";
  const effectiveWriteScriptId = scriptForPairing(effectiveWritePairing, meta) ?? defaultScript;
  const effectiveWriteScript = scripts.find((s) => s.id === effectiveWriteScriptId);
  const writeStaveless = isStavelessPairing(effectiveWritePairing);
  const writeScriptClass = scriptClassForPairing(effectiveWritePairing);
  const writeScriptDesc = SCRIPT_DESCRIPTIONS[effectiveWriteScriptId] ?? null;

  const effectiveReadPairing = readPairing === "__default__" ? effectiveWritePairing : readPairing;
  const effectiveReadScriptId = scriptForPairing(effectiveReadPairing, meta) ?? effectiveWriteScriptId;
  const effectiveReadScript = scripts.find((s) => s.id === effectiveReadScriptId);
  const readScriptClass = scriptClassForPairing(effectiveReadPairing);
  const readIsYounger =
    orthographyKeyFamily(meta, effectiveReadPairing) === "younger-futhark";
  const readIsMedieval = effectiveReadScriptId === "medieval-runes";
  const isElderPalette = effectiveReadScriptId === PGMC_SCRIPT;
  const paletteLetters = useMemo(
    () =>
      isElderPalette
        ? orderRunesByKylver(effectiveReadScript)
        : (effectiveReadScript?.letters.filter((l) => Boolean(l.char)) ?? []),
    [isElderPalette, effectiveReadScript],
  );

  const effectiveTranslitScript = translitScript || effectiveWriteScriptId;
  const translitOutputIsRunes = translitReverse;
  const translitStaveless = translitOutputIsRunes && isStavelessScript(effectiveTranslitScript);

  // Entries, spelling rules and readings of a language need its dictionary.
  useRequiredLanguages([
    effectiveWriteLang,
    languageForEntryId(initialWrite),
    languageForPairing(effectiveReadPairing),
  ]);
  const writeLangReady = !isOptionalLanguage(effectiveWriteLang) || packs[effectiveWriteLang].loaded;
  const initialLang = languageForEntryId(initialWrite);
  const initialReady = !isOptionalLanguage(initialLang) || packs[initialLang].loaded;

  useEffect(() => {
    if (!initialWrite || status !== "ready" || !client) return;
    if (!initialReady) return;
    let active = true;
    const reqPairing = initialPairing || fallbackWritePairing;
    void client
      .write(
        buildWriteRequest({
          textOrId: initialWrite,
          pairing: reqPairing || undefined,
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
  }, [initialWrite, initialPairing, fallbackWritePairing, initialReady, status, client]);

  useEffect(() => {
    if (status !== "ready" || !client) return;
    if (!writeLangReady) return;
    let active = true;

    const exId = RUNES_WRITE_EXAMPLE_BY_LANGUAGE[effectiveWriteLang];
    const writeExPromise = client
      .entry(buildEntryRequest({ idOrLemma: exId }))
      .then(async (env): Promise<WriteExampleData | null> => {
        if (!env.ok || !("found" in env.result)) return null;
        const entry = env.result.found;
        const wEnv = await client.write(
          buildWriteRequest({
            textOrId: entry.id,
            pairing: effectiveWritePairing || undefined,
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

    void writeExPromise.then((ex) => {
      if (active) setWriteExample(ex);
    });

    return () => {
      active = false;
    };
  }, [status, client, effectiveWriteLang, effectiveWritePairing, writeLangReady]);

  useEffect(() => {
    if (status !== "ready" || !client || !isElderPalette) return;
    let active = true;
    void client
      .search(buildSearchRequest({ query: "rune", language: "gem-pro", mode: "gloss", limit: 100 }))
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
      .then((names) => {
        if (active) setRuneNames(names);
      })
      .catch(() => {
        if (active) setRuneNames(new Map());
      });
    return () => {
      active = false;
    };
  }, [status, client, isElderPalette]);

  // Offer matching Old Norse dictionary words when final r/R rule note triggers on plain text.
  useEffect(() => {
    const hasFinalRNote = Boolean(writeRes?.warnings.some((w) => w.subject === "yf.r"));
    const isPlainWord = writeInput.trim().length > 0 && !writeInput.includes("/");
    if (!hasFinalRNote || !isPlainWord || !client || status !== "ready" || !oldNorsePack.loaded) {
      return;
    }
    let active = true;
    void client
      .search(
        buildSearchRequest({
          query: writeInput.trim(),
          language: "non",
          mode: "headword",
          limit: 3,
        }),
      )
      .then((env) => {
        if (!active) return;
        setRSuggestionHits(env.ok ? env.result.hits : []);
      })
      .catch(() => {
        if (active) setRSuggestionHits([]);
      });
    return () => {
      active = false;
    };
  }, [writeRes, writeInput, client, status, oldNorsePack.loaded]);

  async function runWrite(target: string, overridePairing?: string) {
    if (!client || !target.trim()) return;
    const pairingToUse = overridePairing ?? effectiveWritePairing;
    try {
      const env = await client.write(
        buildWriteRequest({
          textOrId: target,
          pairing: pairingToUse || undefined,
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
      setRSuggestionHits([]);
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
          script: effectiveTranslitScript || undefined,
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
  const visibleWriteWarnings = (writeRes?.warnings ?? []).filter((w) => w.kind !== "font_required");
  const visibleWriteNotes = visibleWriteWarnings.filter((w) => w.kind === "rule_note");
  const visibleWriteOtherWarnings = visibleWriteWarnings.filter((w) => w.kind !== "rule_note");
  const showRSuggestions =
    Boolean(writeRes?.warnings.some((w) => w.subject === "yf.r")) && rSuggestionHits.length > 0;

  return (
    <div className="runes-page">
      <h1 className="section-heading">Runes</h1>

      {writeScriptDesc && (
        <section className="card" aria-label="Selected script notes">
          <p className="runes-muted" style={{ margin: 0 }}>
            <strong>{effectiveWriteScript?.name ?? effectiveWriteScriptId}:</strong>{" "}
            {writeScriptDesc.summary} <span>Source: {writeScriptDesc.source}.</span>
          </p>
          {effectiveWriteLang === "non" && (
            <p className="runes-muted" style={{ margin: "6px 0 0" }}>
              {RUNDATA_VARIANT_NOTE}
            </p>
          )}
          {effectiveWritePairing === GOTHIC_RUNES_PAIRING && (
            <p className="runes-muted" style={{ margin: "6px 0 0" }}>
              {GOTHIC_RUNES_NOTE}
            </p>
          )}
        </section>
      )}

      <div className="runes-two-col">
        <section className="card" aria-label="Write runes">
          <h2 className="section-heading">Write</h2>
          <form className="runes-form" onSubmit={(e) => void handleWrite(e)}>
            <div className="runes-input-row">
              <input
                ref={writeInputRef}
                className="runes-text-input"
                type="text"
                aria-label="Text or entry ID to write in runes"
                placeholder={
                  effectiveWriteLang === "gem-pro"
                    ? "Latin lemma or entry ID…"
                    : `${languageLabel(effectiveWriteLang)} word or entry ID…`
                }
                value={writeInput}
                onChange={(e) => {
                  const next = e.target.value;
                  setWriteInput(next);
                  setRSuggestionHits([]);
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

            <SpecialCharBar
              inputRef={writeInputRef}
              value={writeInput}
              onChange={setWriteInput}
              language={effectiveWriteLang}
            />

            <div className="runes-options">
              <label className="runes-field">
                <span>Pairing</span>
                <select
                  className="runes-select"
                  value={effectiveWritePairing}
                  onChange={(e) => {
                    const next = e.target.value;
                    setWritePairing(next);
                    setRSuggestionHits([]);
                    if (writeInput.trim()) {
                      void runWrite(writeInput, next);
                    }
                  }}
                >
                  {pairingOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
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
                  <div
                    className={`runes-example-big ${writeScriptClass}`.trim()}
                    lang={scriptLangForPairing(effectiveWritePairing)}
                  >
                    {writeExample.written.text}
                  </div>
                  <CopyButton
                    label="Copy"
                    ariaLabel="Copy example runes"
                    variant="dark"
                    text={writeExample.written.text}
                  />
                </div>
                <div className="runes-translit">{writeExample.written.transliteration}</div>
              </div>
              {writeStaveless && (
                <p className="entry-copy-note">
                  Copied text uses standard short-twig Unicode characters.
                </p>
              )}

              <div className="runes-example-foot">
                <span className="runes-muted">
                  {writeExample.written.pairing.id} · basis:{" "}
                  {basisNoun(writeExample.written.pairing.id, writeExample.written.basis.kind)}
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
                  <div className={`runes-big ${writeScriptClass}`.trim()} lang={scriptLangForPairing(effectiveWritePairing)}>
                    {writeRes.text}
                  </div>
                  <CopyButton label="Copy" ariaLabel="Copy runes" variant="dark" text={writeRes.text} />
                </div>
                <div className="runes-translit">{writeRes.transliteration}</div>
              </div>
              {writeStaveless && (
                <p className="entry-copy-note" style={{ marginTop: "6px" }}>
                  Copied text uses standard short-twig Unicode characters.
                </p>
              )}
              <div className="runes-meta-line">
                <LabelPill label={writeRes.label} /> · {writeRes.pairing.id} · basis:{" "}
                {basisNoun(writeRes.pairing.id, writeRes.basis.kind)} (draft spelling rules)
                {visibleWriteOtherWarnings.length > 0 &&
                  ` · notes: ${visibleWriteOtherWarnings.map((w) => w.message).join("; ")}`}
              </div>

              {visibleWriteNotes.length > 0 && (
                <div className="rule-note-box" role="note" aria-label="Spelling note">
                  {visibleWriteNotes.map((w, idx) => (
                    <p key={`${w.kind}-${idx}`}>{w.message}</p>
                  ))}
                  {showRSuggestions && (
                    <p>
                      Dictionary {rSuggestionHits.length === 1 ? "word" : "words"}:{" "}
                      {rSuggestionHits.map((hit, idx) => (
                        <span key={hit.entry_id}>
                          {idx > 0 ? ", " : ""}
                          <button
                            type="button"
                            className="link-btn"
                            style={{ marginTop: 0, display: "inline" }}
                            onClick={() => {
                              setWriteInput(hit.entry_id);
                              void runWrite(hit.entry_id);
                            }}
                          >
                            Use {renderLemma(hit.lemma, hit.label)} ({hit.entry_id})
                          </button>
                        </span>
                      ))}
                    </p>
                  )}
                </div>
              )}

              {writeRes.glyphs.length > 0 && (
                <>
                  <h3 className="section-heading">Glyphs</h3>
                  <ul className="glyph-strip">
                    {writeRes.glyphs.map((g, idx) => (
                      <li key={`${g.letter ?? "sep"}-${idx}`} className="glyph-cell">
                        <span
                          className={`glyph-char ${writeScriptClass}`.trim()}
                          lang={scriptLangForPairing(effectiveWritePairing)}
                        >
                          {g.char ?? " "}
                        </span>
                        <span className="glyph-name">{g.letter ?? " "}</span>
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
                        <span className={`runes ${writeScriptClass}`.trim()} lang={scriptLangForPairing(effectiveWritePairing)}>
                          {alt.text}
                        </span>{" "}
                        ({alt.transliteration})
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
                className={`runes-text-input runes ${readScriptClass}`.trim()}
                lang={scriptLangForPairing(effectiveReadPairing)}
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
                  {pairingOptions.map((p) => (
                    <option key={p.id} value={p.id === effectiveWritePairing ? "__default__" : p.id}>
                      {p.label}
                    </option>
                  ))}
                  <option value="">Transliteration only</option>
                </select>
              </label>
            </div>
          </form>

          {readIsYounger && (
            <div className="rule-note-box" role="note" aria-label="Younger Futhark reading note">
              <p>
                Younger Futhark has only 16 runes, so each rune stands for several sounds. Best
                matching words appear first, and more than one reading is often possible.
              </p>
            </div>
          )}

          {readIsMedieval && (
            <div className="rule-note-box" role="note" aria-label="Medieval runes reading note">
              <p>
                Medieval (dotted) runes were used c. 1100 to 1500 and add signs for sounds such as
                e, g, d, p, y, and ø. Regional spellings vary, so more than one reading may still
                be possible.
              </p>
            </div>
          )}

          {paletteLetters.length > 0 && (
            <>
              {showFullFuthark && isElderPalette ? (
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
                <div
                  className="palette-grid"
                  aria-label={
                    effectiveReadScript ? `${effectiveReadScript.name} palette` : "Runes palette"
                  }
                >
                  {paletteLetters.map((letter) => {
                    const glyph = letter.char ?? "";
                    return (
                      <button
                        key={glyph}
                        type="button"
                        className={`palette-btn ${readScriptClass}`.trim()}
                        lang={scriptLangForPairing(effectiveReadPairing)}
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
                {readRes.warnings.filter((w) => w.kind !== "font_required").length > 0 &&
                  ` · notes: ${readRes.warnings
                    .filter((w) => w.kind !== "font_required")
                    .map((w) => w.message)
                    .join("; ")}`}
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
                      <span className={`runes ${readScriptClass}`.trim()} lang={scriptLangForPairing(effectiveReadPairing)}>
                        {word.runes}
                      </span>{" "}
                      · {word.transliteration}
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
                                {cand.detail ? ` (${cand.detail})` : ""}
                              </span>
                              <LabelPill label={cand.label} showInscriptions={false} />
                            </div>
                            {cand.in_text && (
                              <span className="reading-meta">
                                {cand.in_text.text}: {formatPlaces(cand.in_text)}
                              </span>
                            )}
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
              className={
                translitReverse
                  ? "runes-text-input"
                  : `runes-text-input ${scriptClassForScript(effectiveTranslitScript)}`.trim()
              }
              lang={translitReverse ? undefined : scriptLangForScript(effectiveTranslitScript)}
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
                value={effectiveTranslitScript}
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
            <div
              className={
                translitRes.reverse
                  ? `translit-output runes ${scriptClassForScript(effectiveTranslitScript)}`.trim()
                  : "translit-output"
              }
              lang={translitRes.reverse ? scriptLangForScript(effectiveTranslitScript) : undefined}
            >
              {translitRes.output}
            </div>
            <CopyButton label="Copy" ariaLabel="Copy transliteration" text={translitRes.output} />
          </div>
        )}
        {translitRes && translitStaveless && (
          <p className="entry-copy-note" style={{ marginTop: "6px" }}>
            Copied text uses standard short-twig Unicode characters.
          </p>
        )}
      </section>
    </div>
  );
}
