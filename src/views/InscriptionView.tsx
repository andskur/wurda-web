import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { CopyButton } from "../components/CopyButton";
import { ErrorBanner } from "../components/ErrorBanner";
import { RundataAttribution } from "../components/RundataAttribution";
import { useTabs } from "../context/TabsContext";
import { useWurda } from "../context/WurdaContext";
import { displayLemma, entryHref, normalizeLemmaForDisplay } from "../lib/format";
import {
  formatDatingEn,
  formatDetailFindPlace,
  formatMaterialEn,
  formatObjectTypeEn,
  formatReadingLabel,
  splitByLinkedSpans,
} from "../lib/inscriptionsFormat";
import { buildEntryRequest } from "../lib/requests";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/inscription.css";
import type { EntryDetail, InscriptionResult } from "../wasm/pkg/web/types";

interface InscriptionState {
  key: string;
  detail: InscriptionResult | null;
  entryLabels: Record<string, string>;
  error: { code: string; message: string } | null;
}

function formatEntryLabel(detail: EntryDetail): string {
  return displayLemma(detail.lemma, detail.label);
}

export function InscriptionView() {
  const navigate = useNavigate();
  const params = useParams();
  const { status, client } = useWurda();
  const { setActiveTabTitle } = useTabs();

  const rawSplat = params["*"] ?? "";
  let target = rawSplat;
  try {
    target = rawSplat ? decodeURIComponent(rawSplat) : "";
  } catch {
    target = rawSplat;
  }

  const [state, setState] = useState<InscriptionState | null>(null);
  const loadedSignum = state?.key === target ? state.detail?.signum : null;
  usePageTitle(
    loadedSignum
      ? formatPageTitle(loadedSignum)
      : target
        ? formatPageTitle(target.toUpperCase())
        : formatPageTitle("Inscription"),
  );

  useEffect(() => {
    if (!target || status !== "ready" || !client) return;
    let active = true;

    async function load() {
      let env = await client!.inscription(target);
      if (!env.ok && env.error.code === "not_found" && target.includes("-")) {
        env = await client!.inscription(target.replace(/-/g, " "));
      }
      if (!active) return;
      if (!env.ok) {
        setState({ key: target, detail: null, entryLabels: {}, error: env.error });
        return;
      }

      const detail = env.result;
      setActiveTabTitle(detail.signum);
      const uniqueIds = Array.from(
        new Set(detail.tokens.flatMap((tok) => tok.links.map((link) => link.entry))),
      );
      const entryLabels: Record<string, string> = {};
      await Promise.all(
        uniqueIds.map(async (id) => {
          const eEnv = await client!.entry(buildEntryRequest({ idOrLemma: id, withRunes: false }));
          if (eEnv.ok && "found" in eEnv.result) {
            entryLabels[id] = formatEntryLabel(eEnv.result.found);
          }
        }),
      );
      if (!active) return;
      setState({ key: target, detail, entryLabels, error: null });
    }

    load().catch((err: unknown) => {
      if (!active) return;
      setState({
        key: target,
        detail: null,
        entryLabels: {},
        error: {
          code: "worker_error",
          message: err instanceof Error ? err.message : String(err),
        },
      });
    });

    return () => {
      active = false;
    };
  }, [status, client, target, setActiveTabTitle]);

  const current = state?.key === target ? state : null;
  const detail = current?.detail ?? null;

  const linkedRows = detail
    ? detail.tokens.flatMap((tok) =>
        tok.links.map((link, lidx) => ({
          key: `${tok.index}-${link.entry}-${lidx}`,
          raw: tok.raw,
          runes: tok.runes,
          entry: link.entry,
          lemmaLabel: current?.entryLabels[link.entry] ?? link.entry,
          kind: link.kind,
          matchedForm: link.matched_form,
          basis: link.basis,
        })),
      )
    : [];

  const objectEn = detail ? formatObjectTypeEn(detail.object) : null;
  const materialEn = detail ? formatMaterialEn(detail.object) : null;
  const objectDisplay = detail
    ? [objectEn, detail.object.lost ? "lost" : null].filter(Boolean).join(", ")
    : "";
  const findPlaceParts = detail ? formatDetailFindPlace(detail.signum, detail.object.find_place) : [];

  const linkedTranslitSegments = detail
    ? splitByLinkedSpans(
        detail.transliteration,
        detail.tokens.flatMap((tok) =>
          tok.links.length > 0 && tok.span
            ? [{ start: tok.span.start, end: tok.span.end, data: tok }]
            : [],
        ),
      )
    : [];
  const linkedRuneSegments =
    detail && detail.runes
      ? splitByLinkedSpans(
          detail.runes,
          detail.tokens.flatMap((tok) =>
            tok.links.length > 0 && tok.runes_span
              ? [{ start: tok.runes_span.start, end: tok.runes_span.end, data: tok }]
              : [],
          ),
        )
      : [];

  return (
    <div className="inscription-page">
      <div className="inscription-nav-row">
        <Link to="/inscriptions" className="inscription-back">
          ← Back to all inscriptions
        </Link>
        <Link to="/" className="inscription-back-secondary">
          Search dictionary
        </Link>
      </div>

      {!target && (
        <section className="card">
          <p className="inscription-muted">Specify an inscription signum or ID in the URL.</p>
        </section>
      )}

      {current?.error && <ErrorBanner code={current.error.code} message={current.error.message} />}

      {target && !current && status === "ready" && (
        <p className="inscription-muted" role="status">
          Loading inscription…
        </p>
      )}

      {detail && (
        <>
          <header className="inscription-hero">
            <div className="inscription-hero-left">
              <div className="inscription-title-row">
                <h1 className="inscription-signum">{detail.signum}</h1>
                <CopyButton
                  label="Copy"
                  ariaLabel="Copy signum and transliteration"
                  text={`${detail.signum} (${detail.transliteration})`}
                />
                <button
                  type="button"
                  className="inscription-metre-btn"
                  onClick={() =>
                    navigate(`/metre?inscription=${encodeURIComponent(detail.signum)}`)
                  }
                >
                  Check metre
                </button>
              </div>
              <div className="inscription-sub">{detail.rundata_signum}</div>
              {detail.other_signa.length > 0 && (
                <div className="inscription-other-signa">
                  Other signa: {detail.other_signa.join(", ")}
                </div>
              )}
            </div>

            <div className="rune-panel inscription-rune-panel" aria-label="Inscription text">
              {detail.runes && (
                <div className="inscription-runes-row">
                  <div className="inscription-runes-large">
                    {linkedRuneSegments.map((seg, idx) =>
                      seg.data ? (
                        <Link
                          key={`rune-${idx}`}
                          to={entryHref(seg.data.links[0].entry)}
                          className="inscription-token-link"
                          title={seg.data.links
                            .map((l) => current?.entryLabels[l.entry] ?? l.entry)
                            .join(", ")}
                        >
                          {seg.text}
                        </Link>
                      ) : (
                        <span key={`rune-${idx}`}>{seg.text}</span>
                      ),
                    )}
                  </div>
                  <CopyButton
                    label="Copy runes"
                    ariaLabel="Copy runes"
                    text={detail.runes}
                    variant="dark"
                  />
                </div>
              )}
              <div className="inscription-translit-row">
                <div className="inscription-translit">
                  {linkedTranslitSegments.map((seg, idx) =>
                    seg.data ? (
                      <Link
                        key={`tr-${idx}`}
                        to={entryHref(seg.data.links[0].entry)}
                        className="inscription-token-link"
                        title={seg.data.links
                          .map((l) => current?.entryLabels[l.entry] ?? l.entry)
                          .join(", ")}
                      >
                        {seg.text}
                      </Link>
                    ) : (
                      <span key={`tr-${idx}`}>{seg.text}</span>
                    ),
                  )}
                </div>
                <CopyButton
                  label="Copy"
                  ariaLabel="Copy transliteration"
                  text={detail.transliteration}
                  variant="dark"
                />
              </div>
            </div>
          </header>

          <div className="inscription-grid">
            <section className="card" aria-label="Object and context">
              <h2 className="section-heading">Object and context</h2>
              <dl className="inscription-dl">
                {objectDisplay && (
                  <>
                    <dt>Object</dt>
                    <dd>{objectDisplay}</dd>
                  </>
                )}
                {materialEn && (
                  <>
                    <dt>Material</dt>
                    <dd>{materialEn}</dd>
                  </>
                )}
                {findPlaceParts.length > 0 && (
                  <>
                    <dt>Find place</dt>
                    <dd>{findPlaceParts.join(", ")}</dd>
                  </>
                )}
                {detail.object.current_location && (
                  <>
                    <dt>Current location</dt>
                    <dd>{detail.object.current_location}</dd>
                  </>
                )}
                <dt>Dating</dt>
                <dd>{formatDatingEn(detail.dating.text)}</dd>
              </dl>
            </section>

            <section className="card" aria-label="Readings and translation">
              <h2 className="section-heading">Readings and translation</h2>
              {detail.readings.length === 0 ? (
                <p className="inscription-muted">No readings or translations recorded.</p>
              ) : (
                <div className="inscription-readings-list">
                  {detail.readings.map((reading, idx) => (
                    <div key={`${reading.kind}-${idx}`} className="inscription-reading-item">
                      <span className="inscription-reading-label">
                        {formatReadingLabel(reading.kind)}
                      </span>
                      <p className="inscription-reading-text">{normalizeLemmaForDisplay(reading.text)}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="card" aria-label="Linked words">
            <h2 className="section-heading">Linked words</h2>
            {linkedRows.length === 0 ? (
              <p className="inscription-muted">No accepted links to dictionary entries.</p>
            ) : (
              <div className="paradigm-scroll">
                <table className="inscription-tokens-table">
                  <thead>
                    <tr>
                      <th scope="col">Token</th>
                      <th scope="col">Runes</th>
                      <th scope="col">Dictionary entry</th>
                      <th scope="col">Match</th>
                      <th scope="col">Basis</th>
                    </tr>
                  </thead>
                  <tbody>
                    {linkedRows.map((row) => (
                      <tr key={row.key}>
                        <td className="lemma">{normalizeLemmaForDisplay(row.raw)}</td>
                        <td className="runes">{row.runes ?? "—"}</td>
                        <td>
                          <Link to={entryHref(row.entry)} className="lemma">
                            {normalizeLemmaForDisplay(row.lemmaLabel)}
                          </Link>
                        </td>
                        <td>
                          <span
                            className={
                              row.kind === "direct"
                                ? "inscription-kind-pill inscription-kind-direct"
                                : "inscription-kind-pill"
                            }
                          >
                            {row.kind === "compound"
                              ? `compound · in ${row.matchedForm}`
                              : "direct"}
                          </span>
                        </td>
                        <td className="inscription-muted">{row.basis}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <RundataAttribution source={detail.source} />
          </section>
        </>
      )}
    </div>
  );
}
