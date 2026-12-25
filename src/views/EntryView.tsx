import { Fragment, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { CopyButton } from "../components/CopyButton";
import { DescendantsTree } from "../components/DescendantsTree";
import { ErrorBanner } from "../components/ErrorBanner";
import { EtymologyTree } from "../components/EtymologyTree";
import { LabelPill } from "../components/LabelPill";
import { ParadigmTable } from "../components/ParadigmTable";
import { InscriptionAttribution } from "../components/InscriptionAttribution";
import { WordBrowseView } from "../components/WordBrowseView";
import { useDraft } from "../context/DraftContext";
import { useSaved } from "../context/SavedContext";
import { useTabs } from "../context/TabsContext";
import { useWurda } from "../context/WurdaContext";
import { displayLemma, entryHref, formatPosLine, normalizeLemmaForDisplay, renderLemma } from "../lib/format";
import {
  formatCompactAttestationPlace,
  formatDatingEn,
  groupCarvedAttestations,
  inscriptionHref,
  splitBySpan,
} from "../lib/inscriptionsFormat";
import { recordRecentEntry } from "../lib/recentEntries";
import { buildEntryRequest, buildEtymologyRequest, buildParadigmRequest } from "../lib/requests";
import { formatEntryPageTitle, formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/entry.css";
import type {
  EntryDetail,
  EntrySummary,
  EtymologyResult,
  ParadigmResult,
  SourceInfo,
} from "../wasm/pkg/web/types";

const LAST_ENTRY_KEY = "wurda.lastEntryId";

function writeLastEntry(id: string): void {
  try {
    window.sessionStorage.setItem(LAST_ENTRY_KEY, id);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function SourceRef({ source }: { source: SourceInfo }) {
  const label = source.page ?? source.work ?? source.citation ?? source.inscription ?? source.kind;
  if (source.url) {
    return (
      <a href={source.url} target="_blank" rel="noreferrer">
        {label}
      </a>
    );
  }
  return <span>{label}</span>;
}

interface EntryState {
  key: string;
  found: EntryDetail | null;
  ambiguous: EntrySummary[] | null;
  paradigm: ParadigmResult | null;
  error: { code: string; message: string } | null;
}

interface EtymologyState {
  key: string;
  result: EtymologyResult | null;
}

export function EntryView() {
  const params = useParams();
  const navigate = useNavigate();
  const { status, client } = useWurda();
  const { setActiveTabTitle } = useTabs();
  const { isSaved, toggleSavedWord } = useSaved();
  const { addEntryItem } = useDraft();

  const rawSplat = params["*"] ?? "";
  let targetId = rawSplat;
  try {
    targetId = rawSplat ? decodeURIComponent(rawSplat) : "";
  } catch {
    targetId = rawSplat;
  }

  const [depth, setDepth] = useState(2);
  const [lookup, setLookup] = useState("");
  const [entryState, setEntryState] = useState<EntryState | null>(null);
  const [etymState, setEtymState] = useState<EtymologyState | null>(null);
  const stateKey = targetId;

  useEffect(() => {
    if (!targetId || status !== "ready" || !client) return;
    let active = true;

    client
      .entry(buildEntryRequest({ idOrLemma: targetId, withRunes: true }))
      .then(async (env) => {
        if (!active) return;
        if (!env.ok) {
          setEntryState({
            key: stateKey,
            found: null,
            ambiguous: null,
            paradigm: null,
            error: env.error,
          });
          return;
        }
        if ("ambiguous" in env.result) {
          setEntryState({
            key: stateKey,
            found: null,
            ambiguous: env.result.ambiguous,
            paradigm: null,
            error: null,
          });
          return;
        }
        const detail = env.result.found;
        writeLastEntry(detail.id);
        recordRecentEntry({
          id: detail.id,
          lemma: detail.lemma,
          gloss: detail.senses[0]?.glosses[0]?.text ?? "",
          attested: detail.label.kind === "attested",
        });
        setActiveTabTitle(renderLemma(detail.lemma, detail.label));
        const parEnv = await client.paradigm(buildParadigmRequest(detail.id));
        if (!active) return;
        setEntryState({
          key: stateKey,
          found: detail,
          ambiguous: null,
          paradigm: parEnv.ok ? parEnv.result : null,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setEntryState({
          key: stateKey,
          found: null,
          ambiguous: null,
          paradigm: null,
          error: {
            code: "worker_error",
            message: err instanceof Error ? err.message : String(err),
          },
        });
      });

    return () => {
      active = false;
    };
  }, [status, client, targetId, stateKey, setActiveTabTitle]);

  const current = entryState?.key === stateKey ? entryState : null;
  const foundId = current?.found?.id ?? null;
  const etymKey = foundId ? `${foundId}\0${depth}` : "";

  usePageTitle(
    !targetId
      ? formatPageTitle("All words")
      : current?.found
        ? formatEntryPageTitle(current.found)
        : formatPageTitle(targetId),
  );

  useEffect(() => {
    if (!foundId || status !== "ready" || !client) return;
    let active = true;
    void client
      .etymology(buildEtymologyRequest({ id: foundId, maxDepth: depth }))
      .then((env) => {
        if (!active) return;
        setEtymState({
          key: etymKey,
          result: env.ok ? env.result : null,
        });
      })
      .catch(() => {
        if (!active) return;
        setEtymState({ key: etymKey, result: null });
      });
    return () => {
      active = false;
    };
  }, [status, client, foundId, depth, etymKey]);

  const currentEtym = etymState?.key === etymKey ? etymState.result : null;

  function handleLookup(event: FormEvent) {
    event.preventDefault();
    const q = lookup.trim();
    if (q) navigate(entryHref(q));
  }

  if (!targetId) {
    return (
      <WordBrowseView
        lookup={lookup}
        onLookupChange={setLookup}
        onLookupSubmit={handleLookup}
      />
    );
  }

  return (
    <div className="entry-page">
      <Link to="/" className="entry-back">
        ← Back to Search
      </Link>

      {current?.error && <ErrorBanner code={current.error.code} message={current.error.message} />}

      {!current && status === "ready" && (
        <p className="entry-muted" role="status">
          Loading entry…
        </p>
      )}

      {current?.ambiguous && (
        <section className="card">
          <h1 className="section-heading">Multiple entries matched “{targetId}”</h1>
          <ul className="ambiguous-list">
            {current.ambiguous.map((item) => (
              <li key={item.id}>
                <Link to={entryHref(item.id)} className="lemma">
                  {renderLemma(item.lemma, item.label)}
                </Link>{" "}
                <span className="entry-muted">
                  {formatPosLine(item.pos, item.gender, item.class)} · {item.gloss_preview}
                </span>{" "}
                <LabelPill label={item.label} showInscriptions={false} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {current?.found && (
        <>
          <header className="entry-hero">
            <div className="entry-hero-left">
              <div className="entry-headword-row">
                <h1 className="entry-headword">
                  {renderLemma(current.found.lemma, current.found.label)}
                </h1>
                <CopyButton
                  label="Copy"
                  ariaLabel="Copy headword and runes"
                  text={
                    current.found.runes
                      ? `${displayLemma(current.found.lemma, current.found.label)} ${current.found.runes.text}`
                      : displayLemma(current.found.lemma, current.found.label)
                  }
                />
                <button
                  type="button"
                  className="entry-save-btn"
                  aria-pressed={isSaved(current.found.id)}
                  onClick={() => toggleSavedWord(current.found!.id)}
                >
                  {isSaved(current.found.id) ? "Saved" : "Save"}
                </button>
                <button
                  type="button"
                  className="entry-save-btn"
                  onClick={() =>
                    addEntryItem({
                      entryId: current.found!.id,
                      form: current.found!.lemma,
                      slot: null,
                    })
                  }
                >
                  Add to draft
                </button>
              </div>
              <LabelPill label={current.found.label} showInscriptions={false} />
              <div className="entry-class-line">
                {formatPosLine(current.found.pos, current.found.gender, current.found.class)}
              </div>
              <div className="entry-id">{current.found.id}</div>
            </div>

            {current.found.runes && (
              <div className="rune-panel entry-rune-panel" aria-label="Runic spelling">
                <div className="entry-runes-large">{current.found.runes.text}</div>
                <div className="entry-translit">{current.found.runes.transliteration}</div>
                <div className="entry-rune-meta">
                  <LabelPill label={current.found.runes.label} showInscriptions={false} />
                  <span>basis: {current.found.runes.basis.kind} (draft spelling rules)</span>
                </div>
                {current.found.label.kind === "attested" &&
                  current.found.runes.label.kind === "reconstructed" && (
                    <p className="entry-rune-note">
                      Headword spelling (see Attested in for what is carved).
                    </p>
                  )}
                {current.found.runes.warnings.length > 0 && (
                  <ul className="entry-rune-warnings">
                    {current.found.runes.warnings.map((w, idx) => (
                      <li key={`${w.kind}-${idx}`}>{w.message}</li>
                    ))}
                  </ul>
                )}
                <Link
                  to={`/runes?write=${encodeURIComponent(current.found.id)}`}
                  className="entry-rune-link"
                >
                  Open in Runes →
                </Link>
              </div>
            )}
          </header>

          {current.found.attestations && current.found.attestations.length > 0 && (
            <section className="card attested-in-card" aria-label="Attested in">
              <h2 className="section-heading">Attested in</h2>
              <div className="attestation-list">
                {current.found.attestations.map((att, idx) => {
                  const place = formatCompactAttestationPlace(att.signum, att.find_place);
                  const metaParts = [att.object_type_en, place, formatDatingEn(att.dating)].filter(
                    Boolean,
                  );
                  const runeParts = att.runes
                    ? splitBySpan(att.runes, att.token_runes_span)
                    : null;
                  const translitParts = att.transliteration
                    ? splitBySpan(att.transliteration, att.token_span)
                    : null;
                  return (
                    <article
                      key={`${att.inscription_id}-${att.kind}-${att.token_raw}-${idx}`}
                      className="attestation-card"
                    >
                      <header className="attestation-card-head">
                        <div className="attestation-card-title">
                          <Link
                            to={inscriptionHref(att.inscription_id)}
                            className="attestation-signum"
                          >
                            {att.signum}
                          </Link>
                          <span className="attestation-meta">{metaParts.join(" · ")}</span>
                          {att.region_label && (
                            <span className="attestation-region-pill">{att.region_label}</span>
                          )}
                        </div>
                        <span className="attestation-form-pill">
                          {att.kind === "compound" ? (
                            <>
                              <span className="attestation-compound-prefix">in </span>
                              {normalizeLemmaForDisplay(att.matched_form)}
                            </>
                          ) : (
                            normalizeLemmaForDisplay(att.token_raw)
                          )}
                        </span>
                      </header>

                      <div className="rune-panel attestation-runestone">
                        {att.runes && (
                          <div className="attestation-runes">
                            {runeParts ? (
                              <>
                                {runeParts.before}
                                <mark className="inscription-highlight">{runeParts.match}</mark>
                                {runeParts.after}
                              </>
                            ) : (
                              att.runes
                            )}
                          </div>
                        )}
                        {att.transliteration && (
                          <div className="attestation-translit">
                            {translitParts ? (
                              <>
                                {translitParts.before}
                                <mark className="inscription-highlight">{translitParts.match}</mark>
                                {translitParts.after}
                              </>
                            ) : (
                              att.transliteration
                            )}
                          </div>
                        )}
                      </div>

                      {att.translation && (
                        <p className="attestation-translation">{att.translation}</p>
                      )}
                    </article>
                  );
                })}
              </div>
              <InscriptionAttribution
                sources={current.found.attestations.map((att) => att.source)}
              />
            </section>
          )}

          <div className="entry-grid">
            <div className="entry-main">
              <section className="card">
                <h2 className="section-heading">Meaning</h2>
                {current.found.senses.length === 0 ? (
                  <p className="entry-muted">No senses recorded.</p>
                ) : (
                  <ol className="sense-list">
                    {current.found.senses.map((sense) => (
                      <li key={sense.id}>
                        {sense.tags.length > 0 && (
                          <div className="sense-tags">
                            {sense.tags.map((tag) => (
                              <span key={tag} className="sense-tag">
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                        {sense.glosses.map((g, gidx) => (
                          <div key={`${sense.id}-${gidx}`} className="gloss-row">
                            <span className="gloss-text">{g.text}</span>
                            <span className="gloss-source">
                              <SourceRef source={g.source} />
                            </span>
                          </div>
                        ))}
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              <section className="card">
                <h2 className="section-heading">Etymology</h2>
                {current.found.etymology.text ? (
                  <p className="etym-text">{current.found.etymology.text}</p>
                ) : (
                  <p className="entry-muted" style={{ marginBottom: "10px" }}>
                    No etymology prose recorded.
                  </p>
                )}

                {current.found.etymology.links.length > 0 && (
                  <ul className="etym-links">
                    {current.found.etymology.links.map((link, idx) => (
                      <li key={`${link.relation}-${link.lang}-${idx}`}>
                        <span className="entry-muted">{link.relation} · {link.lang} </span>
                        {link.target_id ? (
                          <Link to={entryHref(link.target_id)} className="lemma">
                            {normalizeLemmaForDisplay(link.term ?? link.target_id)}
                          </Link>
                        ) : (
                          <span className="lemma">{normalizeLemmaForDisplay(link.term ?? "—")}</span>
                        )}
                        {link.gloss && <span className="entry-muted"> “{link.gloss}”</span>}
                      </li>
                    ))}
                  </ul>
                )}

                {currentEtym && (
                  <EtymologyTree etym={currentEtym} depth={depth} onDepthChange={setDepth} />
                )}
              </section>

              <section className="card">
                <h2 className="section-heading">Forms</h2>
                {current.found.attestations && current.found.attestations.length > 0 && (() => {
                  const carvedGroups = groupCarvedAttestations(current.found.attestations);
                  if (carvedGroups.length === 0) return null;
                  return (
                    <p className="forms-carved-line" aria-label="Carved forms">
                      Carved:{" "}
                      {carvedGroups.map((group, gIdx) => (
                        <Fragment key={`${group.isCompound ? "c" : "d"}\0${group.form}`}>
                          {gIdx > 0 && ", "}
                          {group.isCompound ? (
                            <>in {normalizeLemmaForDisplay(group.form)}</>
                          ) : (
                            normalizeLemmaForDisplay(group.form)
                          )}{" "}
                          (
                          {group.inscriptions.map((ins, iIdx) => (
                            <Fragment key={ins.inscriptionId}>
                              {iIdx > 0 && ", "}
                              <Link to={inscriptionHref(ins.inscriptionId)}>{ins.signum}</Link>
                            </Fragment>
                          ))}
                          {group.overflowCount > 0 && `, and ${group.overflowCount} more`})
                        </Fragment>
                      ))}
                    </p>
                  );
                })()}
                <ParadigmTable
                  rows={current.paradigm?.rows ?? []}
                  entryId={current.found.id}
                />
              </section>
            </div>

            <aside className="entry-aside">
              <section className="card">
                <h2 className="section-heading">Descendants</h2>
                <DescendantsTree nodes={current.found.etymology.descendants} />
              </section>

              <section className="card">
                <h2 className="section-heading">Source</h2>
                {current.found.sources.length === 0 ? (
                  <p className="entry-muted">No sources recorded.</p>
                ) : (
                  <ul className="source-list">
                    {current.found.sources.map((src, idx) => (
                      <li key={`${src.kind}-${idx}`}>
                        <SourceRef source={src} />
                        {src.dump_date && (
                          <div className="entry-muted">Dump date: {src.dump_date}</div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="entry-muted" style={{ marginTop: "10px" }}>
                  Review: {current.found.review.status}
                  {current.found.review.by ? ` · ${current.found.review.by}` : ""}
                  {current.found.review.date ? ` (${current.found.review.date})` : ""}
                </p>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
