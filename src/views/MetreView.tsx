import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";

import { ErrorBanner } from "../components/ErrorBanner";
import { InscriptionAttribution } from "../components/InscriptionAttribution";
import { MetreSkeleton } from "../components/PageSkeleton";
import { useDraft } from "../context/DraftContext";
import { useLanguage } from "../context/LanguageContext";
import { useTabs } from "../context/TabsContext";
import { useWurda } from "../context/WurdaContext";
import { formatDraftTransliteration } from "../lib/draft";
import { inscriptionHref } from "../lib/inscriptionsFormat";
import {
  METRE_EXAMPLES,
  annotateLineWords,
  draftToMetreWords,
  extractInscriptionSections,
  formatAssumptionLabel,
  formatLineRole,
  formatRhymeTag,
  formatRuleBadge,
  formatRuleCategory,
  formatRuleReasonLabel,
  formatStaveTag,
  formatSyllableCount,
  formatVerdictLabel,
  groupMetreAssumptions,
  matchActiveExample,
  normalizeSectionParam,
  shouldOpenMetreByDefault,
  splitMetreResults,
  type MetreExample,
} from "../lib/metre";
import {
  isOptionalLanguage,
  languageForPairing,
  languageSettings,
} from "../lib/pairings";
import { NoProsodyNote } from "../components/NoProsodyNote";
import { buildMetreRequest } from "../lib/requests";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/metre.css";
import type {
  InscriptionResult,
  MetreCheckItem,
  MetreListItem,
  MetreResult,
  MetreWordInput,
} from "../wasm/pkg/web/types";

interface MetreLocationState {
  draftWords?: MetreWordInput[];
  draftText?: string;
  draftName?: string;
  draftLanguage?: string;
}

interface MetreErrorState {
  code: string;
  message: string;
  field?: string | null;
  candidates?: string[] | null;
}

function MetreCard({
  item,
  isOpen,
  collapsible,
  onToggle,
  stanzaLinesById,
}: {
  item: MetreCheckItem;
  isOpen: boolean;
  collapsible: boolean;
  onToggle: () => void;
  stanzaLinesById: ReadonlyMap<string, number>;
}) {
  const notes = useMemo(() => groupMetreAssumptions(item.assumptions), [item.assumptions]);
  const verdictText = formatVerdictLabel(item, stanzaLinesById);
  const panelId = `metre-panel-${item.metre_id}`;
  const cardClass = isOpen ? "card metre-result-card" : "card metre-result-card metre-result-card-closed";

  return (
    <article
      id={`metre-card-${item.metre_id}`}
      className={cardClass}
      aria-label={`${item.metre_name}: ${verdictText}`}
      data-metre-id={item.metre_id}
      data-open={isOpen ? "true" : "false"}
    >
      <div className="metre-result-head">
        <div className="metre-result-title-wrap">
          <h3 className="metre-result-title">{item.metre_name}</h3>
          <div className="metre-result-tags">
            {item.fragment && <span className="pill pill-mixed">Incomplete stanza</span>}
            {item.division === "chosen_by_wurda" && (
              <span className="pill pill-mixed">Line breaks chosen by Wurda</span>
            )}
            {item.equally_good_divisions > 1 && (
              <span className="pill pill-mixed">
                {item.equally_good_divisions} tied divisions
              </span>
            )}
          </div>
        </div>
        <div className="metre-result-head-right">
          <span className={`metre-verdict metre-verdict-${item.verdict}`}>{verdictText}</span>
          {collapsible && (
            <button
              type="button"
              className="metre-toggle-btn"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={onToggle}
            >
              {isOpen ? "Hide details" : "Show details"}
            </button>
          )}
        </div>
      </div>

      {isOpen && (
        <div id={panelId} className="metre-result-body">
          {item.usage_note && <p className="metre-banner-note">{item.usage_note}</p>}

          {notes.length > 0 && (
            <div className="metre-notes-box" aria-label="Notes and assumptions">
              <h4 className="metre-notes-heading">Notes and assumptions</h4>
              <ul className="metre-notes-list">
                {notes.map((n, idx) => (
                  <li key={`${n.code}-${n.lineIndex ?? "all"}-${idx}`}>
                    <strong>{formatAssumptionLabel(n.code)}</strong>
                    {n.lineIndex !== null ? ` (line ${n.lineIndex + 1})` : ""}: {n.detail}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <ol className="metre-lines-list" aria-label={`Lines for ${item.metre_name}`}>
            {item.lines.map((line) => {
              const annotated = annotateLineWords(line);
              return (
                <li key={line.index} className="metre-line-row">
                  <div className="metre-line-meta">
                    <span className="metre-line-label">
                      Line {line.index + 1} ({formatLineRole(line.role)})
                    </span>
                    <span className="metre-syllables">
                      {formatSyllableCount(line.raw_syllables, line.resolved_syllables)}
                    </span>
                  </div>

                  <div className="metre-words">
                    {annotated.map((entry) => {
                      const wordClasses = ["metre-word"];
                      if (entry.stave?.is_head_stave) {
                        wordClasses.push("metre-word-head-stave");
                      } else if (entry.stave) {
                        wordClasses.push("metre-word-stave");
                      }
                      if (entry.rhymes.length > 0) {
                        wordClasses.push("metre-word-rhyme");
                      }

                      return (
                        <span key={entry.index} className="metre-word-unit">
                          <span className={wordClasses.join(" ")}>{entry.word}</span>
                          {(entry.stave || entry.rhymes.length > 0) && (
                            <span className="metre-word-badges">
                              {entry.stave && (
                                <span className="metre-mark-tag metre-mark-stave">
                                  {formatStaveTag(entry.stave)}
                                </span>
                              )}
                              {entry.rhymes.map((r, rIdx) => (
                                <span
                                  key={`${entry.index}-${r.kind}-${rIdx}`}
                                  className="metre-mark-tag metre-mark-rhyme"
                                >
                                  {formatRhymeTag(r)}
                                </span>
                              ))}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>

                  {line.rules.length > 0 && (
                    <ul className="metre-rules-list">
                      {line.rules.map((r, rIdx) => {
                        const badge = formatRuleBadge(r);
                        const rowClass =
                          badge.variant === "miss"
                            ? "metre-rule-row metre-rule-miss"
                            : "metre-rule-row";
                        return (
                          <li key={`${r.rule}-${r.reason_code}-${rIdx}`} className={rowClass}>
                            <span className={`metre-rule-badge metre-rule-badge-${badge.variant}`}>
                              {badge.label}
                            </span>
                            <strong>{formatRuleCategory(r.rule)}</strong>
                            <span>({formatRuleReasonLabel(r.reason_code)}):</span>
                            <span>{r.detail}</span>
                            {r.source && <span className="metre-rule-source">[{r.source}]</span>}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </article>
  );
}

export function MetreView() {
  usePageTitle(formatPageTitle("Metre"));
  const { status, client, meta } = useWurda();
  const { languageChoice, setLanguageChoice, packs, loadLanguage } = useLanguage();
  const { setActiveTabTitle } = useTabs();
  const { activeDraft } = useDraft();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestSeqRef = useRef(0);

  const insParam = searchParams.get("inscription")?.trim() ?? "";
  const sectionParam = searchParams.get("section")?.trim() ?? "";
  const sourceParam = searchParams.get("source")?.trim() ?? "";

  const locState = (location.state as MetreLocationState | null) ?? null;

  const noProsodyLanguage = languageSettings(languageChoice)?.hasProsody ? null : languageChoice;
  const defaultLang = noProsodyLanguage ? "gem-pro" : languageChoice;
  const language = defaultLang;
  const [text, setText] = useState("");
  const [metre, setMetre] = useState<string>("");
  const [metreOptions, setMetreOptions] = useState<MetreListItem[]>([]);
  const prevLangRef = useRef<string>(language);

  const [draftWords, setDraftWords] = useState<MetreWordInput[] | null>(null);
  const [draftName, setDraftName] = useState<string>("");
  const [activeExample, setActiveExample] = useState<MetreExample | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const [insDetail, setInsDetail] = useState<InscriptionResult | null>(null);
  const [result, setResult] = useState<MetreResult | null>(null);
  const [error, setError] = useState<MetreErrorState | null>(null);
  const [loading, setLoading] = useState(false);

  const lastAutoKeyRef = useRef<string>("");
  const mountedRef = useRef(true);
  const languageRef = useRef(language);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // The dictionary gives the part of speech of each word, which the rules need, so a check waits
  // for it. If it cannot be downloaded the check runs without it and says which words it missed.
  const packsRef = useRef(packs);
  useEffect(() => {
    packsRef.current = packs;
  }, [packs]);
  const openDictionary = useCallback(
    async (code: string) => {
      if (!isOptionalLanguage(code)) return;
      const pack = packsRef.current[code];
      if (pack.available && !pack.loaded) await loadLanguage(code);
    },
    [loadLanguage],
  );

  const applyResult = useCallback((next: MetreResult | null) => {
    setResult(next);
    if (!next) {
      setExpandedIds(new Set());
      return;
    }
    const open = new Set<string>();
    for (const item of next.metres) {
      if (shouldOpenMetreByDefault(item, next.metres.length)) {
        open.add(item.metre_id);
      }
    }
    setExpandedIds(open);
  }, []);

  const stanzaLinesById = useMemo(() => {
    const map = new Map<string, number>();
    for (const opt of metreOptions) {
      map.set(opt.id, opt.stanza_lines);
    }
    return map;
  }, [metreOptions]);

  useEffect(() => {
    setActiveTabTitle(insParam ? `Metre: ${insParam}` : "Metre");
  }, [insParam, setActiveTabTitle]);

  useEffect(() => {
    if (status !== "ready" || !client) return;
    let active = true;
    client
      .metres()
      .then((env) => {
        if (active && env.ok) {
          setMetreOptions(env.result.metres);
        }
      })
      .catch(() => {
        if (active) setMetreOptions([]);
      });
    return () => {
      active = false;
    };
  }, [status, client]);

  const runCheck = useCallback(
    async (opts: {
      language: string;
      metre: string;
      text?: string;
      words?: MetreWordInput[] | null;
      inscription?: string;
      section?: string;
    }) => {
      if (!client || status !== "ready") return;
      const reqId = ++requestSeqRef.current;
      setLoading(true);
      setError(null);
      try {
        const req = buildMetreRequest({
          language: opts.language,
          metre: opts.metre || undefined,
          text: opts.words ? undefined : opts.text,
          words: opts.words ?? undefined,
          inscription: opts.inscription,
          section: opts.section,
        });
        await openDictionary(opts.language);
        const env = await client.metre(req);
        if (reqId !== requestSeqRef.current) return;
        if (env.ok) {
          applyResult(env.result);
          setError(null);
        } else {
          applyResult(null);
          setError({
            code: env.error.code,
            message: env.error.message,
            field: env.error.details.field,
            candidates: env.error.details.candidates,
          });
        }
      } catch (err: unknown) {
        if (reqId !== requestSeqRef.current) return;
        applyResult(null);
        setError({
          code: "worker_error",
          message: err instanceof Error ? err.message : String(err),
        });
      } finally {
        if (reqId === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [client, status, applyResult, openDictionary],
  );

  // Auto-run when arriving from an inscription page or draft page.
  useEffect(() => {
    if (status !== "ready" || !client) return;

    if (insParam) {
      const key = `ins:${insParam}:${sectionParam}`;
      if (lastAutoKeyRef.current === key) return;
      lastAutoKeyRef.current = key;
      const reqId = ++requestSeqRef.current;

      const c = client;
      const runIns = async () => {
        setActiveExample(null);
        setDraftWords(null);
        setDraftName("");
        setText("");
        setMetre("");
        setLoading(true);
        setError(null);
        try {
          const [insEnv, metreEnv] = await Promise.all([
            c.inscription(insParam).catch(() => null),
            c.metre(
              buildMetreRequest({
                language: "gem-pro",
                inscription: insParam,
                section: sectionParam || undefined,
              }),
            ),
          ]);
          if (!mountedRef.current || reqId !== requestSeqRef.current) return;
          setInsDetail(insEnv && insEnv.ok ? insEnv.result : null);
          if (metreEnv.ok) {
            applyResult(metreEnv.result);
            setError(null);
          } else {
            applyResult(null);
            setError({
              code: metreEnv.error.code,
              message: metreEnv.error.message,
              field: metreEnv.error.details.field,
              candidates: metreEnv.error.details.candidates,
            });
          }
        } catch (err: unknown) {
          if (!mountedRef.current || reqId !== requestSeqRef.current) return;
          applyResult(null);
          setError({
            code: "worker_error",
            message: err instanceof Error ? err.message : String(err),
          });
        } finally {
          if (mountedRef.current && reqId === requestSeqRef.current) {
            setLoading(false);
          }
        }
      };
      void runIns();
      return;
    }

    if (sourceParam === "draft") {
      const incomingWords =
        locState?.draftWords && locState.draftWords.length > 0
          ? locState.draftWords
          : draftToMetreWords(activeDraft.items);
      const incomingText =
        locState?.draftText !== undefined
          ? locState.draftText
          : formatDraftTransliteration(activeDraft.items);
      const incomingName = locState?.draftName ?? activeDraft.name;
      const incomingLang =
        locState?.draftLanguage ??
        (languageForPairing(activeDraft.pairing) ?? defaultLang);
      const key = `draft:${incomingLang}:${incomingText}:${incomingWords.map((w) => `${w.entry_id ?? ""}:${w.form}:${w.line_break_after ? 1 : 0}`).join(",")}`;
      if (lastAutoKeyRef.current === key) return;
      lastAutoKeyRef.current = key;
      const reqId = ++requestSeqRef.current;

      const c = client;
      const runDraft = async () => {
        setActiveExample(null);
        setInsDetail(null);
        setDraftWords(incomingWords);
        setDraftName(incomingName);
        setText(incomingText);
        if (
          (incomingLang === "gem-pro" || incomingLang === "non") &&
          incomingLang !== languageRef.current
        ) {
          setLanguageChoice(incomingLang);
        }
        setMetre("");
        if (incomingWords.length === 0) return;
        setLoading(true);
        setError(null);
        try {
          await openDictionary(incomingLang);
          const env = await c.metre(
            buildMetreRequest({
              language: incomingLang,
              words: incomingWords,
            }),
          );
          if (!mountedRef.current || reqId !== requestSeqRef.current) return;
          if (env.ok) {
            applyResult(env.result);
            setError(null);
          } else {
            applyResult(null);
            setError({
              code: env.error.code,
              message: env.error.message,
              field: env.error.details.field,
              candidates: env.error.details.candidates,
            });
          }
        } catch (err: unknown) {
          if (!mountedRef.current || reqId !== requestSeqRef.current) return;
          applyResult(null);
          setError({
            code: "worker_error",
            message: err instanceof Error ? err.message : String(err),
          });
        } finally {
          if (mountedRef.current && reqId === requestSeqRef.current) {
            setLoading(false);
          }
        }
      };
      void runDraft();
      return;
    }

    lastAutoKeyRef.current = "";
  }, [status, client, insParam, sectionParam, sourceParam, locState, activeDraft, defaultLang, applyResult, openDictionary, setLanguageChoice]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (draftWords && draftWords.length > 0) {
      void runCheck({ language, metre, words: draftWords });
      return;
    }
    if (insParam && !text.trim()) {
      void runCheck({
        language,
        metre,
        inscription: insParam,
        section: sectionParam || undefined,
      });
      return;
    }
    if (!text.trim()) {
      requestSeqRef.current += 1;
      applyResult(null);
      setError(null);
      return;
    }
    if (insParam) {
      setSearchParams({}, { replace: true });
      setInsDetail(null);
      lastAutoKeyRef.current = "";
    }
    void runCheck({ language, metre, text });
  }

  function handleClear() {
    requestSeqRef.current += 1;
    lastAutoKeyRef.current = "";
    setText("");
    setActiveExample(null);
    setDraftWords(null);
    setDraftName("");
    setInsDetail(null);
    applyResult(null);
    setError(null);
    setLoading(false);
    if (insParam || sectionParam || sourceParam) {
      setSearchParams({}, { replace: true });
    }
  }

  // Re-run metre check asynchronously when the header language changes while text is entered.
  useEffect(() => {
    if (prevLangRef.current === language) return;
    prevLangRef.current = language;
    if (noProsodyLanguage || !text.trim() || status !== "ready" || !client) return;
    let active = true;
    const reqId = ++requestSeqRef.current;
    const req = buildMetreRequest({
      language,
      metre: metre || undefined,
      text,
    });
    client
      .metre(req)
      .then((env) => {
        if (!active || reqId !== requestSeqRef.current) return;
        if (!env.ok) {
          applyResult(null);
          setError({
            code: env.error.code,
            message: env.error.message,
            field: env.error.details?.field,
            candidates: env.error.details?.candidates,
          });
          setLoading(false);
          return;
        }
        setError(null);
        applyResult(env.result);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active || reqId !== requestSeqRef.current) return;
        applyResult(null);
        setError({
          code: "worker_error",
          message: err instanceof Error ? err.message : String(err),
        });
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [language, noProsodyLanguage, status, client, metre, text, applyResult]);

  function handleExample(ex: MetreExample) {
    lastAutoKeyRef.current = "";
    setActiveExample(ex);
    setDraftWords(null);
    setDraftName("");
    setInsDetail(null);
    setText(ex.text);
    if (
      (ex.language === "gem-pro" || ex.language === "non") &&
      ex.language !== language
    ) {
      setLanguageChoice(ex.language);
    }
    setMetre(ex.metre);
    if (insParam || sectionParam || sourceParam) {
      setSearchParams({}, { replace: true });
    }
    void runCheck({ language: ex.language, metre: ex.metre, text: ex.text });
  }

  function toggleMetre(metreId: string, scrollIntoView = false) {
    let willOpen = false;
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(metreId)) {
        next.delete(metreId);
      } else {
        next.add(metreId);
        willOpen = true;
      }
      return next;
    });
    if (scrollIntoView && willOpen) {
      requestAnimationFrame(() => {
        document.getElementById(`metre-card-${metreId}`)?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      });
    }
  }

  function handlePickSection(candidate: string) {
    const clean = candidate.trim().replace(/^§+/, "");
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("inscription", insParam);
    nextParams.set("section", clean);
    setSearchParams(nextParams, { replace: true });
  }

  const sectionPreviews = useMemo(
    () => (insDetail ? extractInscriptionSections(insDetail) : new Map<string, string>()),
    [insDetail],
  );

  const showSectionPicker = Boolean(
    insParam &&
      error &&
      error.code === "invalid_input" &&
      error.field === "section" &&
      error.candidates &&
      error.candidates.length > 0,
  );

  const visibleResult =
    result && (result.source.kind === "inscription" || result.language === language)
      ? result
      : null;
  const isWaitingLanguageResult = Boolean(
    result && !visibleResult && !error && text.trim() && status === "ready",
  );
  const splitResults = useMemo(
    () =>
      visibleResult
        ? splitMetreResults(visibleResult.language, visibleResult.metres)
        : { primary: [], modern: [] },
    [visibleResult],
  );
  // The Norse metres are later than Proto-Germanic, but not later than Old English verse.
  const modernHeading =
    result?.language === "ang"
      ? "Modern use of a Norse metre"
      : "Modern use of a later Norse metre";
  const displayedExample = useMemo(
    () => matchActiveExample(activeExample, text),
    [activeExample, text],
  );
  const collapsible = Boolean(visibleResult && visibleResult.metres.length > 1);

  const inscriptionsSources =
    meta?.info.inscriptions_packs && meta.info.inscriptions_packs.length > 0
      ? meta.info.inscriptions_packs.map((p) => p.source)
      : meta?.info.inscriptions_pack?.source
        ? [meta.info.inscriptions_pack.source]
        : [];
  const waitingOptionalPack =
    isOptionalLanguage(language) &&
    !packs[language].loaded &&
    packs[language].available &&
    packs[language].state.status !== "error";
  const showEmptyExamples =
    !text.trim() &&
    !insParam &&
    !draftWords &&
    !visibleResult &&
    !error &&
    !loading &&
    status !== "loading" &&
    !waitingOptionalPack;

  const draftEntryCount = draftWords ? draftWords.filter((w) => Boolean(w.entry_id)).length : 0;
  const draftFreeCount = draftWords ? draftWords.length - draftEntryCount : 0;

  if (noProsodyLanguage) {
    return (
      <div className="metre-page">
        <header className="metre-header">
          <h1 className="page-title">Metre</h1>
        </header>
        <NoProsodyNote language={noProsodyLanguage} what="Metre is" />
      </div>
    );
  }

  return (
    <div className="metre-page">
      <header className="metre-header">
        <h1 className="page-title">Metre</h1>
        <p className="metre-sub">
          Check Proto-Germanic, Old Norse or Old English verse lines against alliterative and skaldic metres.
        </p>
      </header>

      <section className="card" aria-label="Metre checker input">
        <form className="metre-form" onSubmit={handleSubmit}>
          <div className="metre-field">
            <label htmlFor="metre-text" className="metre-label">
              Verse lines (one line per verse line)
            </label>
            <textarea
              id="metre-text"
              className="metre-textarea"
              placeholder="Enter one verse line per line..."
              value={text}
              onChange={(e) => {
                const nextText = e.target.value;
                setText(nextText);
                if (activeExample && nextText !== activeExample.text) {
                  setActiveExample(null);
                }
                if (draftWords) {
                  setDraftWords(null);
                  setDraftName("");
                }
                if (insParam) {
                  setSearchParams({}, { replace: true });
                  setInsDetail(null);
                  lastAutoKeyRef.current = "";
                }
              }}
            />
          </div>

          <div className="metre-controls">
            <div className="metre-control-group">
              <label htmlFor="metre-picker" className="metre-label">
                Metre
              </label>
              <select
                id="metre-picker"
                className="metre-select"
                aria-label="Metre"
                value={metre}
                onChange={(e) => setMetre(e.target.value)}
              >
                <option value="">Any metre</option>
                {metreOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="metre-actions">
              <button
                type="submit"
                className="btn-primary metre-submit"
                disabled={status !== "ready" || loading}
              >
                {loading ? "Checking..." : "Check metre"}
              </button>
              {(text.trim() || insParam || draftWords || result || error) && (
                <button type="button" className="metre-btn-secondary" onClick={handleClear}>
                  Clear
                </button>
              )}
            </div>
          </div>
        </form>
      </section>

      {draftWords && draftWords.length > 0 && (
        <div className="metre-banner" role="status" aria-label="Draft source details">
          <div className="metre-banner-row">
            <span className="pill pill-mixed">From draft</span>
            <strong>{draftName.trim() || "Untitled draft"}</strong>
          </div>
          <p className="metre-banner-note">
            Checked {draftWords.length} ordered {draftWords.length === 1 ? "word" : "words"} (
            {draftEntryCount} from dictionary, {draftFreeCount} not in the dictionary) using the
            draft line breaks. Visual separator ignored.
          </p>
        </div>
      )}

      {showEmptyExamples && (
        <section className="card" aria-label="Example texts">
          <h2 className="section-heading">Example texts</h2>
          <div className="metre-examples-grid">
            {METRE_EXAMPLES.map((ex) => (
              <button
                key={ex.id}
                type="button"
                className="metre-example-btn"
                disabled={status !== "ready"}
                onClick={() => handleExample(ex)}
              >
                <div className="metre-example-head">
                  <span className="metre-example-title">{ex.title}</span>
                  <span className="metre-example-meta">{ex.subtitle}</span>
                </div>
                <span className="metre-example-preview">{ex.text}</span>
                <span className="metre-example-source">{ex.source}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {showSectionPicker && error?.candidates && (
        <section className="card" aria-label="Choose a reading">
          <h2 className="section-heading">Choose a reading</h2>
          <p className="metre-banner-note">
            {insDetail ? (
              <>
                <Link to={inscriptionHref(insDetail.id)}>{insDetail.signum}</Link> has multiple
                alternative readings. Pick one reading to check:
              </>
            ) : (
              <>Inscription {insParam} has multiple alternative readings. Pick one to check:</>
            )}
          </p>
          <div className="metre-picker-list">
            {error.candidates.map((cand) => {
              const norm = normalizeSectionParam(cand);
              const preview = sectionPreviews.get(norm);
              return (
                <button
                  key={cand}
                  type="button"
                  className="metre-picker-btn"
                  onClick={() => handlePickSection(cand)}
                >
                  <span className="metre-picker-label">{cand}</span>
                  {preview && <span className="metre-picker-preview">{preview}</span>}
                </button>
              );
            })}
          </div>
          <InscriptionAttribution
            source={insDetail?.source ?? null}
            sources={insDetail?.source ? undefined : inscriptionsSources}
          />
        </section>
      )}

      {(loading || status === "loading" || waitingOptionalPack || isWaitingLanguageResult) && (
        <MetreSkeleton />
      )}

      {error && !showSectionPicker && <ErrorBanner code={error.code} message={error.message} />}

      {visibleResult && !loading && (
        <div className="metre-results-stack" aria-label="Metre results">
          {visibleResult.source.kind === "composition" ? (
            displayedExample ? (
              <div className="metre-banner" aria-label="Example source">
                <div className="metre-banner-row">
                  <span className="pill pill-mixed">Example text</span>
                  <strong>{displayedExample.title}</strong>
                </div>
                <p className="metre-banner-note">{displayedExample.source}</p>
              </div>
            ) : (
              <div className="metre-banner" aria-label="Source label">
                <div className="metre-banner-row">
                  <span className="pill pill-reconstructed">Your composition</span>
                </div>
                <p className="metre-banner-note">
                  This text is labelled as your own composition, never as an attested historical
                  text.
                </p>
              </div>
            )
          ) : (
            <div className="metre-banner" aria-label="Inscription source">
              <div className="metre-banner-row">
                <span className="pill pill-mixed">Inscription reading</span>
                {visibleResult.source.inscription && (
                  <span>
                    <Link to={inscriptionHref(visibleResult.source.inscription.id)}>
                      {visibleResult.source.inscription.signum}
                    </Link>
                    {visibleResult.source.inscription.section
                      ? ` ${visibleResult.source.inscription.section}`
                      : ""}{" "}
                    ({visibleResult.source.inscription.rundata_signum},{" "}
                    {visibleResult.source.inscription.reading_kind} reading)
                  </span>
                )}
              </div>
              <InscriptionAttribution
                source={insDetail?.source ?? null}
                sources={insDetail?.source ? undefined : inscriptionsSources}
              />
            </div>
          )}

          {visibleResult.not_found_words.length > 0 && (
            <p className="metre-not-found">
              Not found in lexicon: {visibleResult.not_found_words.join(", ")}
            </p>
          )}

          {collapsible && (
            <section className="card metre-summary-card" aria-label="Metre summary">
              <h2 className="section-heading">Summary</h2>
              <div
                className="metre-summary-wrap scroll-table-wrap wurda-scroll"
                tabIndex={0}
                role="region"
                aria-label="Summary rows"
              >
                <table className="metre-summary-table">
                  <thead>
                    <tr>
                      <th scope="col">Metre</th>
                      <th scope="col">Answer</th>
                      <th scope="col" className="metre-summary-action-col">
                        Details
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {splitResults.primary.map((item) => {
                      const isOpen = expandedIds.has(item.metre_id);
                      return (
                        <tr key={item.metre_id} data-summary-metre-id={item.metre_id}>
                          <td>
                            <span className="metre-summary-name">{item.metre_name}</span>
                          </td>
                          <td>
                            <span className={`metre-verdict metre-verdict-${item.verdict}`}>
                              {formatVerdictLabel(item, stanzaLinesById)}
                            </span>
                          </td>
                          <td className="metre-summary-action-col">
                            <button
                              type="button"
                              className="metre-toggle-btn"
                              aria-expanded={isOpen}
                              aria-controls={`metre-panel-${item.metre_id}`}
                              aria-label={`${isOpen ? "Hide" : "Open"} details for ${item.metre_name}`}
                              onClick={() => toggleMetre(item.metre_id, true)}
                            >
                              {isOpen ? "Hide" : "Open"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {splitResults.modern.length > 0 && (
                      <tr className="metre-summary-group-row">
                        <th colSpan={3} scope="colgroup">
                          {modernHeading}
                        </th>
                      </tr>
                    )}
                    {splitResults.modern.map((item) => {
                      const isOpen = expandedIds.has(item.metre_id);
                      return (
                        <tr key={item.metre_id} data-summary-metre-id={item.metre_id}>
                          <td>
                            <span className="metre-summary-name">{item.metre_name}</span>
                          </td>
                          <td>
                            <span className={`metre-verdict metre-verdict-${item.verdict}`}>
                              {formatVerdictLabel(item, stanzaLinesById)}
                            </span>
                          </td>
                          <td className="metre-summary-action-col">
                            <button
                              type="button"
                              className="metre-toggle-btn"
                              aria-expanded={isOpen}
                              aria-controls={`metre-panel-${item.metre_id}`}
                              aria-label={`${isOpen ? "Hide" : "Open"} details for ${item.metre_name}`}
                              onClick={() => toggleMetre(item.metre_id, true)}
                            >
                              {isOpen ? "Hide" : "Open"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {splitResults.primary.map((item) => (
            <MetreCard
              key={item.metre_id}
              item={item}
              isOpen={!collapsible || expandedIds.has(item.metre_id)}
              collapsible={collapsible}
              onToggle={() => toggleMetre(item.metre_id)}
              stanzaLinesById={stanzaLinesById}
            />
          ))}

          {splitResults.modern.length > 0 && (
            <section
              className="metre-results-stack"
              aria-label={modernHeading}
            >
              <h2 className="metre-group-heading">{modernHeading}</h2>
              {splitResults.modern.map((item) => (
                <MetreCard
                  key={item.metre_id}
                  item={item}
                  isOpen={!collapsible || expandedIds.has(item.metre_id)}
                  collapsible={collapsible}
                  onToggle={() => toggleMetre(item.metre_id)}
                  stanzaLinesById={stanzaLinesById}
                />
              ))}
            </section>
          )}

          {visibleResult.suggestions.length > 0 && (
            <section className="card" aria-label="Suggestions">
              <h2 className="section-heading">Suggestions</h2>
              <ul className="metre-suggestions">
                {visibleResult.suggestions.map((s, idx) => (
                  <li key={`${s.line_index}-${s.missing_kind}-${idx}`}>{s.reason}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
