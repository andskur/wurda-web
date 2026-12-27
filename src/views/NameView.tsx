import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { CopyButton } from "../components/CopyButton";
import { ErrorBanner } from "../components/ErrorBanner";
import { ParadigmTable } from "../components/ParadigmTable";
import { InscriptionAttribution } from "../components/InscriptionAttribution";
import { NameSkeleton } from "../components/PageSkeleton";
import { useLanguage } from "../context/LanguageContext";
import { languageLabel } from "../lib/pairings";
import { useWurda } from "../context/WurdaContext";
import { normalizeLemmaForDisplay } from "../lib/format";
import { inscriptionHref } from "../lib/inscriptionsFormat";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/name.css";
import type {
  ErrorDetails,
  NameElementPartInfo,
  NameElementsResult,
  NameResult,
} from "../wasm/pkg/web/types";

interface NameError {
  code: string;
  message: string;
  details?: ErrorDetails;
}

const EXAMPLES = [
  { label: "Hlewagastiz", first: "hlewaz", second: "gastiz", female: false },
  { label: "Swēbaharjaz", first: "swebaz", second: "harjaz", female: false },
  { label: "Ansuwulfaz", first: "ansuz", second: "wulfaz", female: false },
  { label: "Dagagastiz", first: "dagaz", second: "gastiz", female: false },
  { label: "Ansuwulfō", first: "ansuz", second: "wulfaz", female: true },
] as const;

function genderLabel(gender: NameResult["gender"]): string {
  switch (gender) {
    case "masc":
      return "masculine";
    case "fem":
      return "feminine";
    case "neut":
      return "neuter";
  }
}

function originText(part: NameElementPartInfo, isFirst: boolean): string {
  if (part.origin.kind === "attested") {
    const ins = part.evidence
      .filter((e) => e.kind === "inscription")
      .map((e) => e.signum ?? e.inscription_id.toUpperCase());
    const base = isFirst ? "attested first-part form" : "attested name ending";
    return isFirst && ins.length > 0 ? `${base} (${ins.join(", ")})` : base;
  }
  return part.origin.weak_evidence
    ? `guessed by rule ${part.origin.rule_id} (weak evidence)`
    : `guessed by rule ${part.origin.rule_id}`;
}

export function NameView() {
  usePageTitle(formatPageTitle("Names"));
  const { status, client } = useWurda();
  const { languageChoice, selectLanguage } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();

  const paramFirst = searchParams.get("first") ?? "";
  const paramSecond = searchParams.get("second") ?? "";
  const paramFemale = searchParams.get("female") === "1";

  const [first, setFirst] = useState(paramFirst);
  const [second, setSecond] = useState(paramSecond);
  const [female, setFemale] = useState(paramFemale);

  const [elements, setElements] = useState<NameElementsResult | null>(null);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [result, setResult] = useState<NameResult | null>(null);
  const [error, setError] = useState<NameError | null>(null);
  const [busy, setBusy] = useState(false);

  const runBuild = useCallback(
    async (f: string, s: string, fem: boolean) => {
      if (!client) return;
      const ft = f.trim();
      const st = s.trim();
      if (!ft || !st) {
        setError({
          code: "invalid_input",
          message: "Enter both a first element and a second element.",
        });
        setResult(null);
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const env = await client.buildName(ft, st, fem);
        if (!env.ok) {
          setResult(null);
          setError(env.error);
          return;
        }
        setResult(env.result);
      } catch (err) {
        setResult(null);
        setError({
          code: "worker_error",
          message: err instanceof Error ? err.message : String(err),
        });
      } finally {
        setBusy(false);
      }
    },
    [client],
  );

  useEffect(() => {
    if (status !== "ready" || !client) return;
    let active = true;
    client
      .nameElements()
      .then((env) => {
        if (!active) return;
        if (!env.ok) {
          setUnavailable(env.error.message);
          return;
        }
        setUnavailable(null);
        setElements(env.result);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setUnavailable(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, [status, client]);

  useEffect(() => {
    if (status !== "ready" || !client) return;
    if (!paramFirst.trim() || !paramSecond.trim()) return;
    let active = true;
    client
      .buildName(paramFirst.trim(), paramSecond.trim(), paramFemale)
      .then((env) => {
        if (!active) return;
        if (!env.ok) {
          setResult(null);
          setError(env.error);
          return;
        }
        setError(null);
        setResult(env.result);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setResult(null);
        setError({
          code: "worker_error",
          message: err instanceof Error ? err.message : String(err),
        });
      });
    return () => {
      active = false;
    };
  }, [status, client, paramFirst, paramSecond, paramFemale]);

  function applyParams(f: string, s: string, fem: boolean) {
    setFirst(f);
    setSecond(s);
    setFemale(fem);
    const next = new URLSearchParams();
    if (f.trim()) next.set("first", f.trim());
    if (s.trim()) next.set("second", s.trim());
    if (fem) next.set("female", "1");
    setSearchParams(next);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    applyParams(first, second, female);
    if (first.trim() === paramFirst && second.trim() === paramSecond && female === paramFemale) {
      void runBuild(first, second, female);
    }
  }

  const candidateIds = error?.details?.candidates ?? [];
  const candidateField = error?.details?.field;

  return (
    <div className="name-page">
      <header className="name-header">
        <h1 className="page-title">Names</h1>
        <p>
          Build a two-element Proto-Germanic personal name from attested elements, with clear
          labels for attested, known, new, and rule-based forms.
        </p>
      </header>

      {languageChoice !== "gem-pro" ? (
        <section className="card" role="note" aria-label="Proto-Germanic only">
          <p className="name-muted">
            Names is available for Proto-Germanic only.{" "}
            {languageLabel(languageChoice)} name building is not included.
          </p>
          <div className="language-switch-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => selectLanguage("gem-pro")}
            >
              Switch to Proto-Germanic
            </button>
          </div>
        </section>
      ) : (
        <>

      {unavailable && (
        <div className="card" aria-label="Name builder unavailable">
          <p className="name-muted">
            Name builder requires a format 2.1 lexicon pack containing name elements. ({unavailable})
          </p>
        </div>
      )}

      <form className="card name-form" onSubmit={handleSubmit} aria-label="Name builder form">
        <div className="name-form-grid">
          <div className="name-field">
            <label htmlFor="name-first">First element</label>
            <input
              id="name-first"
              type="text"
              list="name-first-elements"
              placeholder="e.g. hlewaz, ansuz, dagaz"
              value={first}
              onChange={(e) => setFirst(e.target.value)}
            />
            <span className="name-field-hint">
              Attested element, bare form (hlewa), entry ID, or any noun or adjective lemma.
            </span>
          </div>

          <div className="name-field">
            <label htmlFor="name-second">Second element</label>
            <input
              id="name-second"
              type="text"
              list="name-second-elements"
              placeholder="e.g. gastiz, wulfaz, harjaz"
              value={second}
              onChange={(e) => setSecond(e.target.value)}
            />
            <span className="name-field-hint">
              Attested name ending (lemma, ending form, or entry ID).
            </span>
          </div>
        </div>

        <datalist id="name-first-elements">
          {(elements?.first_elements ?? []).map((el) => (
            <option
              key={el.entry_id}
              value={el.lemma}
              label={`${el.forms.map((f) => `${f}-`).join(", ")} "${el.gloss_preview}"`}
            />
          ))}
        </datalist>

        <datalist id="name-second-elements">
          {(elements?.second_elements ?? []).map((el) => (
            <option
              key={el.entry_id}
              value={el.lemma}
              label={`-${el.ending_form} (${el.class}) "${el.gloss_preview}"`}
            />
          ))}
        </datalist>

        <div className="name-form-actions">
          <label className="name-toggle">
            <input
              type="checkbox"
              checked={female}
              onChange={(e) => setFemale(e.target.checked)}
            />
            <span>Female form</span>
          </label>

          <button
            type="submit"
            className="name-submit-btn"
            disabled={status !== "ready" || Boolean(unavailable) || busy}
          >
            {busy ? "Building…" : "Build name"}
          </button>
        </div>

        <div className="name-examples" aria-label="Example names">
          <span>Try:</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex.label}
              type="button"
              className="name-chip"
              onClick={() => applyParams(ex.first, ex.second, ex.female)}
            >
              {ex.label}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div>
          <ErrorBanner code={error.code} message={error.message} />
          {candidateIds.length > 0 && (
            <div className="name-candidates" aria-label="Choose an entry ID">
              <span>Choose an entry ID:</span>
              {candidateIds.map((cid) => (
                <button
                  key={cid}
                  type="button"
                  className="name-chip"
                  onClick={() => {
                    if (candidateField === "second") {
                      applyParams(first, cid, female);
                    } else {
                      applyParams(cid, second, female);
                    }
                  }}
                >
                  {cid}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {result && (
        <section className="card" aria-label="Name result">
          <div className="name-hero">
            <div className="name-hero-left">
              <div className="name-title-row">
                <h2 className="name-display">{normalizeLemmaForDisplay(result.name)}</h2>
                <span className={`pill pill-${result.label}`}>{result.label}</span>
                <CopyButton text={result.name} label="Copy name" ariaLabel="Copy name" />
              </div>
              <div className="name-meta">
                {genderLabel(result.gender)}, {result.class_label}
              </div>
              {result.wiktionary_entry_id && (
                <div className="name-meta">
                  Known Wiktionary entry:{" "}
                  <Link to={`/entry/${encodeURIComponent(result.wiktionary_entry_id)}`}>
                    {result.wiktionary_entry_id}
                  </Link>
                </div>
              )}
            </div>

            <div className="rune-panel name-rune-panel">
              <div className="name-runes-row">
                <div className="name-runes-large runes" aria-label="Elder Futhark runes">
                  {result.runes.text}
                </div>
                <CopyButton
                  text={result.runes.text}
                  label="Copy runes"
                  ariaLabel="Copy Elder Futhark runes"
                  variant="dark"
                />
              </div>
              {result.carved_form && (
                <div className="name-carved-note">
                  Carved: <strong>{result.carved_form}</strong>
                  {result.carved_runes && result.carved_runes !== result.runes.text
                    ? ` (${result.carved_runes})`
                    : ""}
                </div>
              )}
            </div>
          </div>

          {result.warnings.length > 0 && (
            <div className="name-warnings" role="status" aria-label="Rule warnings" style={{ marginTop: 18 }}>
              {result.warnings.map((w, idx) => (
                <p key={`${w.rule_id}-${idx}`} className="name-warning-row">
                  <span className="name-warning-rule">{w.rule_id}:</span>
                  {w.message}
                </p>
              ))}
            </div>
          )}

          {result.inscriptions.length > 0 && (
            <div style={{ marginTop: 20 }} aria-label="Attested inscriptions">
              <h3 className="name-section-title">Attested inscriptions</h3>
              <div className="name-attestations">
                {result.inscriptions.map((c) => (
                  <div
                    key={`${c.inscription_id}-${c.token_index}`}
                    className="name-attestation-card"
                  >
                    <div className="name-attestation-head">
                      <Link to={inscriptionHref(c.inscription_id)}>{c.signum}</Link>
                      {[c.object, c.find_place, c.dating].filter(Boolean).join(", ")}
                    </div>
                    <div>
                      Carved: <strong>{c.carved_form}</strong>{" "}
                      <span className="runes">{c.carved_runes}</span>
                    </div>
                  </div>
                ))}
              </div>
              <InscriptionAttribution attributionText={result.inscriptions_attribution} />
            </div>
          )}

          <div style={{ marginTop: 22 }} aria-label="Name elements breakdown">
            <h3 className="name-section-title">Elements</h3>
            <div className="name-elements-list">
              {[
                { part: result.first, isFirst: true },
                { part: result.second, isFirst: false },
              ].map(({ part, isFirst }) => (
                <div key={isFirst ? "first" : "second"} className="name-element-card">
                  <div className="name-element-form">
                    {normalizeLemmaForDisplay(isFirst ? `${part.form}-` : `-${part.form}`)}
                  </div>
                  <div className="name-element-lemma">
                    <Link to={`/entry/${encodeURIComponent(part.entry_id)}`}>
                      *{normalizeLemmaForDisplay(part.lemma)}
                    </Link>
                    {part.gloss_preview ? ` "${part.gloss_preview}"` : ""}
                  </div>
                  <div className="name-element-origin">{originText(part, isFirst)}</div>
                  {part.variants.length > 0 && (
                    <div className="name-element-origin">
                      Variants: {part.variants.map((v) => `${v}-`).join(", ")}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {result.runes.trace.length > 0 && (
            <div style={{ marginTop: 22 }} aria-label="Spelling trace">
              <h3 className="name-section-title">Spelling trace</h3>
              <table className="name-trace-table">
                <tbody>
                  {result.runes.trace
                    .filter((t) => !t.rule.endsWith(".letters"))
                    .map((t, idx) => (
                      <tr key={idx}>
                        <td className="name-trace-rule">
                          {t.stage === "segment" ? t.after : t.rule}
                        </td>
                        <td>{t.note}</td>
                      </tr>
                    ))}
                  <tr>
                    <td className="name-trace-rule runes">
                      {Array.from(result.runes.text).join(" ")}
                    </td>
                    <td>letters</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {result.paradigm.length > 0 && (
            <div style={{ marginTop: 22 }} aria-label="Name paradigm">
              <h3 className="name-section-title">Paradigm</h3>
              <ParadigmTable rows={result.paradigm} />
            </div>
          )}
        </section>
      )}

      {(busy || status === "loading") && !result && <NameSkeleton />}

      {elements && !result && !busy && (
        <section className="card" aria-label="Attested name elements">
          <h2 className="name-section-title">
            Attested elements ({elements.first_elements.length} first,{" "}
            {elements.second_elements.length} second)
          </h2>
          <div className="name-browse-grid">
            <div>
              <p className="name-field-hint" style={{ marginTop: 0 }}>
                First elements
              </p>
              <div className="name-browse-list">
                {elements.first_elements.map((el) => (
                  <button
                    key={el.entry_id}
                    type="button"
                    className="name-chip"
                    title={el.gloss_preview}
                    onClick={() => setFirst(el.lemma)}
                  >
                    {el.forms[0]}- (*{el.lemma})
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="name-field-hint" style={{ marginTop: 0 }}>
                Second elements
              </p>
              <div className="name-browse-list">
                {elements.second_elements.map((el) => (
                  <button
                    key={el.entry_id}
                    type="button"
                    className="name-chip"
                    title={el.gloss_preview}
                    onClick={() => setSecond(el.lemma)}
                  >
                    -{el.ending_form} (*{el.lemma})
                  </button>
                ))}
              </div>
            </div>
          </div>
          {elements.inscriptions_attribution && (
            <InscriptionAttribution attributionText={elements.inscriptions_attribution} />
          )}
        </section>
      )}
        </>
      )}
    </div>
  );
}
