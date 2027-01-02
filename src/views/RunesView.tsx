import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { CopyButton } from "../components/CopyButton";
import { ErrorBanner } from "../components/ErrorBanner";
import { LabelPill } from "../components/LabelPill";
import { RunesSkeleton } from "../components/PageSkeleton";
import { SpecialCharBar } from "../components/SpecialCharBar";
import { useLanguage, useRequiredLanguages } from "../context/LanguageContext";
import { useWurda } from "../context/WurdaContext";
import { RUNES_WRITE_EXAMPLE_BY_LANGUAGE } from "../lib/featured";
import { entryHref, renderLemma } from "../lib/format";
import { primaryMeaningOrFallback } from "../lib/glosses";
import {
  GOTHIC_PAIRING,
  GOTHIC_RUNES_NOTE,
  GOTHIC_RUNES_PAIRING,
  GOTHIC_SCRIPT,
  OLD_FRISIAN_PAIRING,
  OLD_FRISIAN_RUNES_NOTE,
  YOUNGER_FUTHARK_VARIANTS,
  basisNoun,
  signNoun,
  isOptionalLanguage,
  isStavelessScript,
  languageForEntryId,
  languageForPairing,
  languageLabel,
  orthographyKeyFamily,
  pairingForLanguage,
  PGMC_PAIRING,
  PGMC_SCRIPT,
  RUNDATA_VARIANT_NOTE,
  SCRIPT_DESCRIPTIONS,
  scriptClassForPairing,
  scriptClassForScript,
  scriptForPairing,
  scriptLangForPairing,
  scriptLangForScript,
  supportsBindrunesPairing,
  type YoungerFutharkVariant,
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
import { isRuneNameUncertain, isRuneScript, primaryRuneName, runeHref } from "../lib/runeRoutes";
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

export type RunesSection = "write" | "read" | "alphabets";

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

function VariantSelect({
  value,
  onChange,
  label = "Variant",
}: {
  value: YoungerFutharkVariant;
  onChange: (next: YoungerFutharkVariant) => void;
  label?: string;
}) {
  return (
    <label className="runes-field">
      <span>{label}</span>
      <select
        className="runes-select"
        value={value}
        onChange={(e) => onChange(e.target.value as YoungerFutharkVariant)}
      >
        {YOUNGER_FUTHARK_VARIANTS.map((v) => (
          <option key={v.id} value={v.id}>
            {v.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function GothicScriptSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <label className="runes-field">
      <span>Gothic script</span>
      <select
        className="runes-select"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value={GOTHIC_PAIRING}>Gothic alphabet</option>
        <option value={GOTHIC_RUNES_PAIRING}>Elder Futhark (convention)</option>
      </select>
    </label>
  );
}

const SECTION_TITLES: Record<RunesSection, string> = {
  write: "Write runes",
  read: "Read runes",
  alphabets: "Runic alphabets",
};

export function RunesView({ section = "write" }: { section?: RunesSection }) {
  const { status, client, meta } = useWurda();
  const { languageChoice, yfVariant, setYfVariant, packs } = useLanguage();
  const oldNorsePack = packs.non;
  const [searchParams, setSearchParams] = useSearchParams();
  const initialWrite = searchParams.get("write") ?? "";
  const initialPairing = searchParams.get("pairing") ?? "";
  const initialBindrunesParam = searchParams.get("bindrunes");
  const writeInputRef = useRef<HTMLInputElement | null>(null);
  const [gothicPairing, setGothicPairing] = useState<string>(() =>
    initialPairing === GOTHIC_RUNES_PAIRING ? GOTHIC_RUNES_PAIRING : GOTHIC_PAIRING,
  );
  const [bindrunes, setBindrunes] = useState<boolean>(
    () => initialBindrunesParam === "1" || initialBindrunesParam === "true",
  );

  const scripts = meta?.scripts ?? [];

  const activeLang = languageChoice;
  const activePairing =
    activeLang === "got"
      ? gothicPairing
      : (pairingForLanguage(activeLang, yfVariant) ?? PGMC_PAIRING);
  const isGothicAlphabet = activePairing === GOTHIC_PAIRING;
  const pageTitle =
    section === "write"
      ? isGothicAlphabet
        ? "Write Gothic"
        : SECTION_TITLES.write
      : section === "read"
        ? isGothicAlphabet
          ? "Read Gothic"
          : SECTION_TITLES.read
        : isGothicAlphabet
          ? "Gothic alphabet"
          : SECTION_TITLES.alphabets;
  usePageTitle(formatPageTitle(pageTitle));
  const activeScriptId =
    scriptForPairing(activePairing, meta) ??
    scripts.find((s) => s.id === PGMC_SCRIPT)?.id ??
    PGMC_SCRIPT;
  const activeScript = scripts.find((s) => s.id === activeScriptId);
  const activeScriptClass = scriptClassForPairing(activePairing);
  const activeScriptLang = scriptLangForPairing(activePairing);
  const activeStaveless = activeScriptClass.includes("runes-staveless");
  const canUseBindrunes = supportsBindrunesPairing(activePairing);
  const effectiveBindrunes = canUseBindrunes && bindrunes;
  const activeScriptDesc = SCRIPT_DESCRIPTIONS[activeScriptId] ?? null;

  const [writeInput, setWriteInput] = useState(initialWrite);
  const [separator, setSeparator] = useState<Separator>("space");
  const [direction, setDirection] = useState<Direction>("ltr");
  const [maxAlts, setMaxAlts] = useState(4);
  const [showTrace, setShowTrace] = useState(true);
  const [writeRes, setWriteRes] = useState<{ pairing: string; data: WriteResult } | null>(null);
  const [writeErr, setWriteErr] = useState<SimpleError | null>(null);
  const [writeExample, setWriteExample] = useState<{ pairing: string; data: WriteExampleData } | null>(null);
  const [rSuggestionHits, setRSuggestionHits] = useState<SearchHit[]>([]);

  const [readInput, setReadInput] = useState("");
  const [translitOnly, setTranslitOnly] = useState(false);
  const [readRes, setReadRes] = useState<{ pairing: string; data: ReadResult } | null>(null);
  const [readErr, setReadErr] = useState<SimpleError | null>(null);
  const [runeNames, setRuneNames] = useState<Map<string, EntryDetail[]> | null>(null);

  const [translitInput, setTranslitInput] = useState("");
  const [translitScript, setTranslitScript] = useState("");
  const [translitReverse, setTranslitReverse] = useState(false);
  const [translitRes, setTranslitRes] = useState<TranslitResult | null>(null);
  const [translitErr, setTranslitErr] = useState<SimpleError | null>(null);

  const effectiveReadPairing = translitOnly ? "" : activePairing;
  const readIsYounger =
    orthographyKeyFamily(meta, activePairing) === "younger-futhark";
  const readIsMedieval = activeScriptId === "medieval-runes";
  const isElderPalette = activeScriptId === PGMC_SCRIPT;
  const paletteLetters = useMemo(
    () =>
      isElderPalette
        ? orderRunesByKylver(activeScript)
        : (activeScript?.letters.filter((l) => Boolean(l.char)) ?? []),
    [isElderPalette, activeScript],
  );

  const effectiveTranslitScript = translitScript || activeScriptId;
  const isTranslitGothic = effectiveTranslitScript === GOTHIC_SCRIPT;
  const translitOutputIsRunes = translitReverse;
  const translitStaveless = translitOutputIsRunes && isStavelessScript(effectiveTranslitScript);

  const waitingPack = useRequiredLanguages([
    activeLang,
    languageForEntryId(initialWrite),
    languageForPairing(initialPairing),
  ]);
  const activeLangReady = !isOptionalLanguage(activeLang) || packs[activeLang].loaded;
  const initialLang = languageForEntryId(initialWrite);
  const initialReady = !isOptionalLanguage(initialLang) || packs[initialLang].loaded;
  const showSkeleton =
    status === "loading" ||
    Boolean(waitingPack && waitingPack.available && waitingPack.state.status !== "error");

  const prevWritePairingRef = useRef(activePairing);
  const initialWriteHandledKeyRef = useRef<string | null>(null);

  // Re-run a typed write query automatically when the header language or variant changes.
  // Update prevWritePairingRef only once ready so a load-pending optional language runs after arrival.
  useEffect(() => {
    if (prevWritePairingRef.current === activePairing) return;
    if (section !== "write") {
      prevWritePairingRef.current = activePairing;
      return;
    }
    if (!writeInput.trim()) {
      prevWritePairingRef.current = activePairing;
      return;
    }
    if (status !== "ready" || !client) return;
    if (!activeLangReady) return;
    prevWritePairingRef.current = activePairing;
    let active = true;
    void client
      .write(
        buildWriteRequest({
          textOrId: writeInput,
          pairing: activePairing || undefined,
          separator,
          direction,
          maxAlternatives: maxAlts,
          trace: showTrace,
          bindrunes: effectiveBindrunes || undefined,
        }),
      )
      .then((env) => {
        if (!active) return;
        if (env.ok) {
          setWriteRes({ pairing: activePairing, data: env.result });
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
  }, [
    section,
    activePairing,
    activeLangReady,
    writeInput,
    status,
    client,
    separator,
    direction,
    maxAlts,
    showTrace,
    effectiveBindrunes,
  ]);

  // Run initial ?write=...&pairing=... query once per arrival on /runes.
  useEffect(() => {
    if (section !== "write" || !initialWrite || status !== "ready" || !client) return;
    if (!initialReady) return;
    const reqPairing = initialPairing || activePairing;
    const reqBindrunes = supportsBindrunesPairing(reqPairing) && bindrunes;
    const arrivalKey = `${initialWrite}|${initialPairing}`;
    if (initialWriteHandledKeyRef.current === arrivalKey) return;
    initialWriteHandledKeyRef.current = arrivalKey;
    prevWritePairingRef.current = reqPairing;
    let active = true;
    void client
      .write(
        buildWriteRequest({
          textOrId: initialWrite,
          pairing: reqPairing || undefined,
          separator: "space",
          direction: "ltr",
          maxAlternatives: 4,
          trace: true,
          bindrunes: reqBindrunes || undefined,
        }),
      )
      .then((env) => {
        if (!active) return;
        if (env.ok) {
          setWriteRes({ pairing: reqPairing, data: env.result });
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
  }, [section, initialWrite, initialPairing, activePairing, initialReady, status, client, bindrunes]);

  // Load worked Write example matching the active language and pairing.
  useEffect(() => {
    if (section !== "write" || status !== "ready" || !client) return;
    if (!activeLangReady) return;
    let active = true;

    const exId = RUNES_WRITE_EXAMPLE_BY_LANGUAGE[activeLang];
    if (!exId) return;
    const writeExPromise = client
      .entry(buildEntryRequest({ idOrLemma: exId }))
      .then(async (env): Promise<WriteExampleData | null> => {
        if (!env.ok || !("found" in env.result)) return null;
        const entry = env.result.found;
        const wEnv = await client.write(
          buildWriteRequest({
            textOrId: entry.id,
            pairing: activePairing || undefined,
            separator: "space",
            direction: "ltr",
            maxAlternatives: 4,
            trace: false,
            bindrunes: effectiveBindrunes || undefined,
          }),
        );
        if (!wEnv.ok) return null;
        return { entry, written: wEnv.result };
      })
      .catch(() => null);

    void writeExPromise.then((ex) => {
      if (active && ex) setWriteExample({ pairing: activePairing, data: ex });
    });

    return () => {
      active = false;
    };
  }, [section, status, client, activeLang, activePairing, activeLangReady, effectiveBindrunes]);

  // Load Elder Futhark rune names for the Read palette and Alphabets table.
  useEffect(() => {
    if (section === "write" || status !== "ready" || !client || !isElderPalette) return;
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
  }, [section, status, client, isElderPalette]);

  const currentWriteRes =
    writeRes && writeRes.pairing === activePairing ? writeRes.data : null;
  const currentWriteExample =
    writeExample && writeExample.pairing === activePairing ? writeExample.data : null;
  const currentReadRes =
    readRes && readRes.pairing === effectiveReadPairing ? readRes.data : null;

  // Offer matching Old Norse dictionary words when final r/R rule note triggers on plain text.
  useEffect(() => {
    const hasFinalRNote = Boolean(currentWriteRes?.warnings.some((w) => w.subject === "yf.r"));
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
  }, [currentWriteRes, writeInput, client, status, oldNorsePack.loaded]);

  function syncWriteUrl(next: { write?: string; pairing?: string; bindrunes?: boolean }) {
    const params = new URLSearchParams(searchParams);
    if (next.write !== undefined) {
      if (next.write.trim()) {
        params.set("write", next.write.trim());
      } else {
        params.delete("write");
      }
    }
    if (next.pairing !== undefined) {
      if (next.pairing && next.write?.trim()) {
        params.set("pairing", next.pairing);
      } else if (!next.write?.trim()) {
        params.delete("pairing");
      }
    }
    if (next.bindrunes !== undefined) {
      if (next.bindrunes) {
        params.set("bindrunes", "1");
      } else {
        params.delete("bindrunes");
      }
    }
    const writeVal = params.get("write") ?? "";
    const pairingVal = params.get("pairing") ?? "";
    if (writeVal) {
      initialWriteHandledKeyRef.current = `${writeVal}|${pairingVal}`;
    }
    setSearchParams(params, { replace: true });
  }

  async function runWrite(target: string, overridePairing?: string, overrideBindrunes?: boolean) {
    if (!client || !target.trim()) return;
    const pairingToUse = overridePairing ?? activePairing;
    const useBindrunes =
      supportsBindrunesPairing(pairingToUse) && (overrideBindrunes ?? bindrunes);
    try {
      const env = await client.write(
        buildWriteRequest({
          textOrId: target,
          pairing: pairingToUse || undefined,
          separator,
          direction,
          maxAlternatives: maxAlts,
          trace: showTrace,
          bindrunes: useBindrunes || undefined,
        }),
      );
      if (env.ok) {
        setWriteRes({ pairing: pairingToUse, data: env.result });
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

  function handleToggleBindrunes() {
    const next = !bindrunes;
    setBindrunes(next);
    const trimmed = writeInput.trim();
    syncWriteUrl({
      write: trimmed || undefined,
      pairing: trimmed ? activePairing : undefined,
      bindrunes: next && canUseBindrunes,
    });
    if (trimmed) {
      void runWrite(writeInput, activePairing, next);
    }
  }

  async function handleWrite(e: FormEvent) {
    e.preventDefault();
    if (!writeInput.trim()) {
      setWriteRes(null);
      setWriteErr(null);
      setRSuggestionHits([]);
      syncWriteUrl({ write: "", pairing: "", bindrunes: effectiveBindrunes });
      return;
    }
    syncWriteUrl({ write: writeInput, pairing: activePairing, bindrunes: effectiveBindrunes });
    await runWrite(writeInput);
  }

  async function handleVariantChange(next: YoungerFutharkVariant) {
    setYfVariant(next);
    setRSuggestionHits([]);
    const nextPairing = pairingForLanguage("non", next);
    if (section === "write" && writeInput.trim() && nextPairing) {
      await runWrite(writeInput, nextPairing);
    }
    if (section === "read" && readInput.trim() && client && !translitOnly) {
      try {
        const env = await client.read(
          buildReadRequest({
            runes: readInput,
            pairing: nextPairing,
            maxCandidates: 12,
          }),
        );
        if (env.ok && nextPairing) {
          setReadRes({ pairing: nextPairing, data: env.result });
          setReadErr(null);
        } else if (!env.ok) {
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
        setReadRes({ pairing: effectiveReadPairing, data: env.result });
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

  const showWriteExample = !currentWriteRes && !writeErr && Boolean(currentWriteExample);
  const visibleWriteWarnings = (currentWriteRes?.warnings ?? []).filter(
    (w) => w.kind !== "font_required",
  );
  const visibleWriteNotes = visibleWriteWarnings.filter((w) => w.kind === "rule_note");
  const visibleWriteOtherWarnings = visibleWriteWarnings.filter((w) => w.kind !== "rule_note");
  const showRSuggestions =
    Boolean(currentWriteRes?.warnings.some((w) => w.subject === "yf.r")) &&
    rSuggestionHits.length > 0;

  return (
    <div className="runes-page">
      <h1 className="page-title">{pageTitle}</h1>

      {section === "write" && (
        <>
          <section className="card" aria-label={isGothicAlphabet ? "Write Gothic" : "Write runes"}>
            <form className="runes-form" onSubmit={(e) => void handleWrite(e)}>
              <div className="runes-input-row">
                <input
                  ref={writeInputRef}
                  className="runes-text-input"
                  type="text"
                  aria-label={
                    isGothicAlphabet
                      ? "Text or entry ID to write in the Gothic alphabet"
                      : "Text or entry ID to write in runes"
                  }
                  placeholder={
                    activeLang === "non"
                      ? "Old Norse word or entry ID…"
                      : activeLang === "got"
                        ? "Gothic word or entry ID…"
                        : activeLang === "ofs"
                          ? "Old Frisian word or entry ID…"
                          : "Latin lemma or entry ID…"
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
                language={activeLang}
              />

              <div className="runes-options">
                {activeLang === "non" && (
                  <VariantSelect
                    value={yfVariant}
                    onChange={(next) => void handleVariantChange(next)}
                  />
                )}
                {activeLang === "got" && (
                  <GothicScriptSelect
                    value={gothicPairing}
                    onChange={(next) => setGothicPairing(next)}
                  />
                )}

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

            {activePairing === GOTHIC_RUNES_PAIRING && (
              <div className="rule-note-box" role="note" aria-label="Gothic Elder Futhark note">
                <p>{GOTHIC_RUNES_NOTE}</p>
              </div>
            )}
            {activePairing === OLD_FRISIAN_PAIRING && (
              <div className="rule-note-box" role="note" aria-label="Old Frisian runes note">
                <p>{OLD_FRISIAN_RUNES_NOTE}</p>
              </div>
            )}

            {writeErr && <ErrorBanner code={writeErr.code} message={writeErr.message} />}

            {showSkeleton && (
              <RunesSkeleton
                variant="write"
                label={
                  waitingPack
                    ? `Loading ${languageLabel(waitingPack.language)} dictionary…`
                    : isGothicAlphabet
                      ? "Loading Gothic alphabet…"
                      : "Loading runes…"
                }
              />
            )}

            {showWriteExample && currentWriteExample && (
              <div className="runes-write-example" aria-label="Write example">
                <div className="runes-example-head">
                  <div className="runes-example-title">
                    <span className="runes-example-kicker">Example</span>
                    <Link to={entryHref(currentWriteExample.entry.id)} className="runes-example-lemma">
                      {renderLemma(currentWriteExample.entry.lemma, currentWriteExample.entry.label)}
                    </Link>
                    {primaryMeaningOrFallback(currentWriteExample.entry) && (
                      <span className="runes-muted">{primaryMeaningOrFallback(currentWriteExample.entry)}</span>
                    )}
                  </div>
                  <LabelPill label={currentWriteExample.entry.label} showInscriptions={false} />
                </div>

                <div className="rune-panel runes-output-panel">
                  <div className="runes-output-head">
                    <div
                      className={`runes-example-big ${activeScriptClass}`.trim()}
                      lang={activeScriptLang}
                    >
                      {currentWriteExample.written.text}
                    </div>
                    <CopyButton
                      label="Copy"
                      ariaLabel={isGothicAlphabet ? "Copy example Gothic letters" : "Copy example runes"}
                      variant="dark"
                      text={currentWriteExample.written.text}
                    />
                  </div>
                  <div className="runes-translit">{currentWriteExample.written.transliteration}</div>
                </div>
                {activeStaveless && (
                  <p className="entry-copy-note">
                    Copied text uses standard short-twig Unicode characters.
                  </p>
                )}
                {effectiveBindrunes && !activeStaveless && (
                  <p className="entry-copy-note">
                    Other programs show the runes one by one unless they use our font.
                  </p>
                )}
                {canUseBindrunes && (
                  <div className="runes-bindrunes-block">
                    <div className="runes-bindrunes-row">
                      <span className="runes-bindrunes-label">Bindrunes</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={bindrunes}
                        aria-label="Bindrunes"
                        className={`runes-switch${bindrunes ? " runes-switch-on" : ""}`}
                        onClick={handleToggleBindrunes}
                      >
                        <span className="runes-switch-track" aria-hidden="true">
                          <span className="runes-switch-thumb" />
                        </span>
                      </button>
                    </div>
                    <p className="runes-bindrunes-hint">
                      Joins only pairs that occur in finds of that time.
                    </p>
                  </div>
                )}

                <div className="runes-example-foot">
                  <span className="runes-muted">
                    {currentWriteExample.written.pairing.id} · basis:{" "}
                    {basisNoun(currentWriteExample.written.pairing.id, currentWriteExample.written.basis.kind)}
                  </span>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setWriteInput(currentWriteExample.entry.id);
                      void runWrite(currentWriteExample.entry.id);
                    }}
                  >
                    Show full breakdown
                  </button>
                </div>
              </div>
            )}

            {currentWriteRes && (
              <div>
                <div className="rune-panel runes-output-panel">
                  <div className="runes-output-head">
                    <div className={`runes-big ${activeScriptClass}`.trim()} lang={activeScriptLang}>
                      {currentWriteRes.text}
                    </div>
                    <CopyButton
                      label="Copy"
                      ariaLabel={isGothicAlphabet ? "Copy Gothic letters" : "Copy runes"}
                      variant="dark"
                      text={currentWriteRes.text}
                    />
                  </div>
                  <div className="runes-translit">{currentWriteRes.transliteration}</div>
                </div>
                {activeStaveless && (
                  <p className="entry-copy-note" style={{ marginTop: "6px" }}>
                    Copied text uses standard short-twig Unicode characters.
                  </p>
                )}
                {effectiveBindrunes && !activeStaveless && (
                  <p className="entry-copy-note" style={{ marginTop: "6px" }}>
                    Other programs show the runes one by one unless they use our font.
                  </p>
                )}
                {canUseBindrunes && (
                  <div className="runes-bindrunes-block">
                    <div className="runes-bindrunes-row">
                      <span className="runes-bindrunes-label">Bindrunes</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={bindrunes}
                        aria-label="Bindrunes"
                        className={`runes-switch${bindrunes ? " runes-switch-on" : ""}`}
                        onClick={handleToggleBindrunes}
                      >
                        <span className="runes-switch-track" aria-hidden="true">
                          <span className="runes-switch-thumb" />
                        </span>
                      </button>
                    </div>
                    <p className="runes-bindrunes-hint">
                      Joins only pairs that occur in finds of that time.
                    </p>
                  </div>
                )}
                <div className="runes-meta-line">
                  <LabelPill label={currentWriteRes.label} /> · {currentWriteRes.pairing.id} · basis:{" "}
                  {basisNoun(currentWriteRes.pairing.id, currentWriteRes.basis.kind)} (draft spelling rules)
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
                              className="link-btn gloss-toggle-btn"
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

                {currentWriteRes.glyphs.length > 0 && (
                  <>
                    <h3 className="section-heading">Glyphs</h3>
                    <ul className="glyph-strip">
                      {currentWriteRes.glyphs.map((g, idx) => (
                        <li key={`${g.letter ?? "sep"}-${idx}`} className="glyph-cell">
                          <span
                            className={`glyph-char ${activeScriptClass}`.trim()}
                            lang={activeScriptLang}
                          >
                            {g.char ?? " "}
                          </span>
                          <span className="glyph-name">{g.letter ?? " "}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                {currentWriteRes.alternatives.length > 0 && (
                  <>
                    <h3 className="section-heading">Alternatives</h3>
                    <ul className="alt-list">
                      {currentWriteRes.alternatives.map((alt, idx) => (
                      <li key={`${alt.text}-${idx}`}>
                        <span className={`runes ${activeScriptClass}`.trim()} lang={activeScriptLang}>
                          {alt.text}
                        </span>{" "}
                        ({alt.transliteration})
                      </li>
                      ))}
                    </ul>
                  </>
                )}

                {currentWriteRes.trace.length > 0 && (
                  <>
                    <h3 className="section-heading">Spelling trace</h3>
                    <ol className="trace-list">
                      {currentWriteRes.trace.map((step, idx) => (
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
                  placeholder={
                    translitReverse
                      ? "Latin transliteration…"
                      : isTranslitGothic
                        ? "Gothic text…"
                        : "Runic text…"
                  }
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
                  <span>{isTranslitGothic ? "Latin → Gothic (reverse)" : "Latin → Runes (reverse)"}</span>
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
                <CopyButton
                  label="Copy"
                  ariaLabel="Copy transliteration"
                  text={translitRes.output}
                />
              </div>
            )}
            {translitRes && translitStaveless && (
              <p className="entry-copy-note" style={{ marginTop: "6px" }}>
                Copied text uses standard short-twig Unicode characters.
              </p>
            )}
          </section>
        </>
      )}

      {section === "read" && (
        <section className="card" aria-label={isGothicAlphabet ? "Read Gothic" : "Read runes"}>
          <form className="runes-form" onSubmit={(e) => void handleRead(e)}>
            <div className="runes-input-row">
              <input
                className={`runes-text-input runes ${activeScriptClass}`.trim()}
                lang={activeScriptLang}
                type="text"
                aria-label={isGothicAlphabet ? "Gothic letters to read" : "Runes to read"}
                placeholder={
                  isGothicAlphabet
                    ? "Type or click letters below…"
                    : "Type or click runes below…"
                }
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
              {activeLang === "non" && (
                <VariantSelect
                  value={yfVariant}
                  onChange={(next) => void handleVariantChange(next)}
                />
              )}
              {activeLang === "got" && (
                <GothicScriptSelect
                  value={gothicPairing}
                  onChange={(next) => setGothicPairing(next)}
                />
              )}
              <label className="runes-field">
                <input
                  type="checkbox"
                  checked={translitOnly}
                  onChange={(e) => {
                    setTranslitOnly(e.target.checked);
                    setReadRes(null);
                  }}
                />
                <span>Transliteration only</span>
              </label>
            </div>
          </form>

          {activePairing === GOTHIC_RUNES_PAIRING && (
            <div className="rule-note-box" role="note" aria-label="Gothic Elder Futhark note">
              <p>{GOTHIC_RUNES_NOTE}</p>
            </div>
          )}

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
              <div
                className="palette-grid"
                aria-label={
                  activeScript
                    ? `${activeScript.name} palette`
                    : isGothicAlphabet
                      ? "Gothic alphabet palette"
                      : "Runes palette"
                }
              >
                {paletteLetters.map((letter) => {
                  const glyph = letter.char ?? "";
                  return (
                    <button
                      key={glyph}
                      type="button"
                      className={`palette-btn ${activeScriptClass}`.trim()}
                      lang={activeScriptLang}
                      title={`${glyph} (${letter.translit})`}
                      aria-label={`${glyph} ${letter.translit}`}
                      onClick={() => setReadInput((prev) => prev + glyph)}
                    >
                      {glyph}
                    </button>
                  );
                })}
              </div>
              <div className="palette-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setReadInput((prev) => prev + " ")}
                >
                  Space
                </button>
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

          {showSkeleton && (
            <RunesSkeleton
              variant="read"
              label={
                waitingPack
                  ? `Loading ${languageLabel(waitingPack.language)} dictionary…`
                  : isGothicAlphabet
                    ? "Loading Gothic alphabet…"
                    : "Loading runes…"
              }
            />
          )}

          {currentReadRes && (
            <div>
              <p className="runes-meta-line">
                Transliteration: <strong>{currentReadRes.transliteration}</strong> ·{" "}
                <LabelPill label={currentReadRes.label} showInscriptions={false} />
                {currentReadRes.warnings.filter((w) => w.kind !== "font_required").length > 0 &&
                  ` · notes: ${currentReadRes.warnings
                    .filter((w) => w.kind !== "font_required")
                    .map((w) => w.message)
                    .join("; ")}`}
              </p>
              {currentReadRes.words.length === 0 ? (
                <p className="runes-muted">
                  {effectiveReadPairing
                    ? "No candidate readings found."
                    : "Select a pairing to rank dictionary readings."}
                </p>
              ) : (
                currentReadRes.words.map((word, widx) => (
                  <div key={`${word.runes}-${widx}`} style={{ marginBottom: "14px" }}>
                    <h3 className="section-heading">
                      <span className={`runes ${activeScriptClass}`.trim()} lang={activeScriptLang}>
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
      )}

      {section === "alphabets" && (
        showSkeleton ? (
          <RunesSkeleton variant="alphabets" />
        ) : (
        <>
          <section className="card" aria-label="Selected script notes">
            {activeLang === "non" && (
              <div className="runes-options" style={{ marginBottom: "12px" }}>
                <VariantSelect
                  value={yfVariant}
                  onChange={(next) => void handleVariantChange(next)}
                  label="Alphabet variant"
                />
              </div>
            )}
            {activeLang === "got" && (
              <div className="runes-options" style={{ marginBottom: "12px" }}>
                <GothicScriptSelect
                  value={gothicPairing}
                  onChange={(next) => setGothicPairing(next)}
                />
              </div>
            )}
            {activePairing === GOTHIC_RUNES_PAIRING ? (
              <p className="runes-muted" style={{ margin: 0 }}>
                {GOTHIC_RUNES_NOTE}
              </p>
            ) : activeScriptDesc ? (
              <>
                <p className="runes-muted" style={{ margin: 0 }}>
                  <strong>{activeScript?.name ?? activeScriptId}:</strong>{" "}
                  {activeScriptDesc.summary} <span>Source: {activeScriptDesc.source}.</span>
                </p>
                {activeLang === "non" && (
                  <p className="runes-muted" style={{ margin: "6px 0 0" }}>
                    {RUNDATA_VARIANT_NOTE}
                  </p>
                )}
                {activePairing === OLD_FRISIAN_PAIRING && (
                  <p className="runes-muted" style={{ margin: "6px 0 0" }}>
                    {OLD_FRISIAN_RUNES_NOTE}
                  </p>
                )}
              </>
            ) : (
              <p className="runes-muted" style={{ margin: 0 }}>
                {activeScript?.name ?? activeScriptId}
              </p>
            )}
          </section>

          {paletteLetters.length > 0 && (
            <section className="card" aria-label={isGothicAlphabet ? "Gothic alphabet table" : "Rune table"}>
              {isElderPalette ? (
                <div className="futhark-ref" aria-label="Elder Futhark (G 88 Kylver order)">
                  <div className="futhark-ref-head">
                    <span className="runes-example-kicker">Elder Futhark</span>
                    <span className="runes-muted">
                      Kylver stone (G 88) order · <Link to="/poem">Rune poems</Link>
                    </span>
                  </div>
                  <div className="futhark-grid">
                    {paletteLetters.map((letter) => {
                      const glyph = letter.char ?? "";
                      const entries = runeNames?.get(glyph) ?? [];
                      const realName = letter.names && letter.names.length > 0 ? primaryRuneName(letter) : null;
                      const uncertain = isRuneNameUncertain(letter);
                      const entryLabel =
                        entries.length > 0
                          ? entries.map((en) => renderLemma(en.lemma, en.label)).join(" / ")
                          : null;
                      const displayLabel = realName
                        ? uncertain
                          ? `${realName} (uncertain)`
                          : realName
                        : (entryLabel ?? NO_RUNE_NAME_TEXT);
                      const hasName = Boolean(realName || entryLabel);
                      return (
                        <Link
                          key={glyph}
                          to={runeHref(activeScriptId, letter.id)}
                          className="futhark-tile futhark-tile-link"
                          data-rune={glyph}
                        >
                          <span className="futhark-glyph">{glyph}</span>
                          <span className="futhark-sound">{letter.translit}</span>
                          <span
                            className={
                              hasName ? "futhark-name" : "futhark-name futhark-name-missing"
                            }
                          >
                            {displayLabel}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="futhark-ref" aria-label={`${activeScript?.name ?? activeScriptId} alphabet`}>
                  <div className="futhark-ref-head">
                    <span className="runes-example-kicker">
                      {activeScript?.name ?? activeScriptId}
                    </span>
                    <span className="runes-muted">
                      {paletteLetters.length} {signNoun(activePairing, paletteLetters.length)}
                      {isRuneScript(activeScriptId) && (
                        <>
                          {" · "}
                          <Link to="/poem">Rune poems</Link>
                        </>
                      )}
                    </span>
                  </div>
                  <div className="futhark-grid">
                    {paletteLetters.map((letter) => {
                      const glyph = letter.char ?? "";
                      const realName =
                        isRuneScript(activeScriptId) && letter.names && letter.names.length > 0
                          ? primaryRuneName(letter)
                          : null;
                      if (isRuneScript(activeScriptId)) {
                        return (
                          <Link
                            key={glyph}
                            to={runeHref(activeScriptId, letter.id)}
                            className="futhark-tile futhark-tile-link"
                            data-rune={glyph}
                          >
                            <span
                              className={`futhark-glyph ${activeScriptClass}`.trim()}
                              lang={activeScriptLang}
                            >
                              {glyph}
                            </span>
                            <span className="futhark-sound">{letter.translit}</span>
                            {realName && <span className="futhark-name">{realName}</span>}
                          </Link>
                        );
                      }
                      return (
                        <div key={glyph} className="futhark-tile" data-rune={glyph}>
                          <span
                            className={`futhark-glyph ${activeScriptClass}`.trim()}
                            lang={activeScriptLang}
                          >
                            {glyph}
                          </span>
                          <span className="futhark-sound">{letter.translit}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          )}
        </>
        )
      )}
    </div>
  );
}
