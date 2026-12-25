import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import {
  countryName,
  extractCountryCodeFromFindPlace,
  formatCompactAttestationPlace,
  formatDatingEn,
  inscriptionHref,
  matchesAttestationFilter,
  splitBySpan,
} from "../lib/inscriptionsFormat";
import { normalizeLemmaForDisplay } from "../lib/format";
import { isStavelessPairing } from "../lib/pairings";
import { buildAttestsRequest } from "../lib/requests";
import { useWurda } from "../context/WurdaContext";
import { InscriptionAttribution } from "./InscriptionAttribution";
import type { AttestsResult, CarvedOnSummary } from "../wasm/pkg/web/types";

const PAGE_SIZE = 10;

export interface CarvedOnSectionProps {
  entryId: string;
  language: string;
  summary: CarvedOnSummary;
}

function formatPairingLabel(pairing: string): string {
  if (pairing === "non.younger-futhark.long-branch") return "long-branch Younger Futhark";
  if (pairing === "non.younger-futhark.short-twig") return "short-twig Younger Futhark";
  if (pairing === "non.younger-futhark.staveless") return "staveless Younger Futhark";
  return pairing;
}

export function CarvedOnSection({ entryId, language, summary }: CarvedOnSectionProps) {
  const { status, client } = useWurda();

  const [expanded, setExpanded] = useState(false);
  const [country, setCountry] = useState("");
  const [region, setRegion] = useState("");
  const [appliedRegion, setAppliedRegion] = useState("");
  const [offset, setOffset] = useState(0);
  const [fetchState, setFetchState] = useState<{
    key: string;
    data: AttestsResult | null;
    error: string | null;
  } | null>(null);
  const [regionState, setRegionState] = useState<{
    key: string;
    ids: Set<string>;
  } | null>(null);

  const queryKey = `${entryId}\0${language}`;
  const current = fetchState?.key === queryKey ? fetchState : null;
  const allData = current?.data ?? null;
  const error = current?.error ?? null;

  const regionKey = `${entryId}\0${language}\0${country}\0${appliedRegion}`;
  const currentRegion = appliedRegion ? (regionState?.key === regionKey ? regionState : null) : null;
  const regionLoading = Boolean(appliedRegion) && expanded && status === "ready" && !currentRegion;
  const loading = (expanded && status === "ready" && !current) || regionLoading;

  useEffect(() => {
    if (!expanded || status !== "ready" || !client) return;
    let active = true;
    client
      .attestations(
        buildAttestsRequest({
          idOrLemma: entryId,
          language,
        }),
      )
      .then((env) => {
        if (!active) return;
        if (!env.ok) {
          setFetchState({ key: queryKey, data: null, error: env.error.message });
          return;
        }
        setFetchState({ key: queryKey, data: env.result, error: null });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setFetchState({
          key: queryKey,
          data: null,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    return () => {
      active = false;
    };
  }, [expanded, status, client, entryId, language, queryKey]);

  useEffect(() => {
    if (!expanded || status !== "ready" || !client || !appliedRegion) return;
    let active = true;
    client
      .attestations(
        buildAttestsRequest({
          idOrLemma: entryId,
          language,
          country: country || undefined,
          region: appliedRegion,
        }),
      )
      .then((env) => {
        if (!active) return;
        const ids = env.ok
          ? new Set(env.result.attestations.map((a) => a.inscription_id))
          : new Set<string>();
        setRegionState({ key: regionKey, ids });
      })
      .catch(() => {
        if (!active) return;
        setRegionState({ key: regionKey, ids: new Set<string>() });
      });
    return () => {
      active = false;
    };
  }, [expanded, status, client, entryId, language, country, appliedRegion, regionKey]);

  const availableCountries = useMemo(() => {
    if (!allData) return [];
    const codes = new Set<string>();
    for (const att of allData.attestations) {
      const code = extractCountryCodeFromFindPlace(att.find_place);
      if (code) codes.add(code);
    }
    return Array.from(codes).sort((a, b) => countryName(a).localeCompare(countryName(b)));
  }, [allData]);

  const filteredAttestations = useMemo(() => {
    if (!allData) return [];
    const engineMatchedIds = currentRegion?.ids;
    return allData.attestations.filter((att) =>
      matchesAttestationFilter(att, country, appliedRegion, engineMatchedIds),
    );
  }, [allData, country, appliedRegion, currentRegion]);

  const countLabel = summary.count === 1 ? "1 inscription" : `${summary.count} inscriptions`;
  const computed = summary.computed_spelling ?? null;
  const computedIsStaveless = computed ? isStavelessPairing(computed.pairing) : false;

  const totalMatching = allData ? filteredAttestations.length : summary.count;
  const pageAttestations = filteredAttestations.slice(offset, offset + PAGE_SIZE);
  const hasMore = offset + PAGE_SIZE < filteredAttestations.length;
  const nextOffset = offset + PAGE_SIZE;

  return (
    <section className="card attested-in-card carved-on-card" aria-label="Carved on">
      <div className="carved-on-header">
        <div>
          <h2 className="section-heading">Carved on: {countLabel}</h2>
          <p className="carved-on-note">{summary.count_note}</p>
        </div>
        <button
          type="button"
          className="btn-secondary carved-on-toggle-btn"
          aria-expanded={expanded}
          onClick={() => {
            setExpanded((prev) => !prev);
            setOffset(0);
          }}
        >
          {expanded ? "Hide full list" : "Browse and filter"}
        </button>
      </div>

      {(summary.carved_spellings && summary.carved_spellings.length > 0) || computed ? (
        <div className="carved-spellings-box" aria-label="Carved and computed spellings">
          {summary.carved_spellings && summary.carved_spellings.length > 0 && (
            <div className="carved-spellings-row">
              <span className="carved-origin-badge carved-origin-carved">Carved</span>
              <span className="carved-spellings-list">
                {summary.carved_spellings.map((item, idx) => (
                  <span key={`${item.spelling}-${idx}`}>
                    {idx > 0 && ", "}
                    <span className="lemma">{item.spelling}</span> ({item.count})
                  </span>
                ))}
              </span>
            </div>
          )}
          {computed && (
            <div className="carved-spellings-row">
              <span className="carved-origin-badge carved-origin-computed">Computed</span>
              <span className="carved-spellings-list">
                <span className="lemma">{computed.text}</span>{" "}
                <span className={computedIsStaveless ? "runes runes-staveless" : "runes"}>
                  {computed.runes}
                </span>{" "}
                <span className="entry-muted">({formatPairingLabel(computed.pairing)})</span>
              </span>
            </div>
          )}
        </div>
      ) : null}

      {!expanded && summary.sample.length > 0 && (
        <div className="attestation-list">
          {summary.sample.map((sample) => {
            const place = formatCompactAttestationPlace(sample.signum, sample.find_place);
            const metaParts = [place, formatDatingEn(sample.dating)].filter(Boolean);
            return (
              <article key={sample.inscription_id} className="attestation-card">
                <header className="attestation-card-head">
                  <div className="attestation-card-title">
                    <Link
                      to={inscriptionHref(sample.inscription_id)}
                      className="attestation-signum"
                    >
                      {sample.signum}
                    </Link>
                    {metaParts.length > 0 && (
                      <span className="attestation-meta">{metaParts.join(" · ")}</span>
                    )}
                  </div>
                  <span className="attestation-form-pill">
                    {normalizeLemmaForDisplay(sample.token_raw)}
                  </span>
                </header>
              </article>
            );
          })}
        </div>
      )}

      {expanded && (
        <div className="carved-browser">
          <form
            className="inscriptions-filter-row"
            onSubmit={(e) => {
              e.preventDefault();
              setAppliedRegion(region.trim());
              setOffset(0);
            }}
          >
            <label className="inscriptions-field">
              <span className="inscriptions-field-label">Country</span>
              <select
                className="inscriptions-select"
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value);
                  setOffset(0);
                }}
              >
                <option value="">All countries</option>
                {availableCountries.map((code) => (
                  <option key={code} value={code}>
                    {countryName(code)}
                  </option>
                ))}
              </select>
            </label>

            <label className="inscriptions-field inscriptions-field-grow">
              <span className="inscriptions-field-label">Region or place</span>
              <input
                type="search"
                className="inscriptions-input"
                placeholder="For example Uppland, Jutland, or Gotland"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
              />
            </label>

            <button type="submit" className="btn-secondary">
              Filter
            </button>
          </form>

          {loading && (
            <p className="entry-muted" role="status">
              Loading inscriptions...
            </p>
          )}
          {error && <p className="entry-muted">{error}</p>}

          {allData && !loading && (
            <>
              <p className="entry-muted" role="status">
                Showing {pageAttestations.length === 0 ? 0 : offset + 1} to{" "}
                {offset + pageAttestations.length} of {totalMatching} inscriptions
              </p>

              {pageAttestations.length === 0 ? (
                <p className="entry-muted">No linked inscriptions match these filters.</p>
              ) : (
                <div className="attestation-list">
                  {pageAttestations.map((att, idx) => {
                    const place = formatCompactAttestationPlace(att.signum, att.find_place);
                    const metaParts = [att.object_type_en, place, formatDatingEn(att.dating)].filter(
                      Boolean,
                    );
                    const translitParts = att.transliteration
                      ? splitBySpan(att.transliteration, att.token_span)
                      : null;
                    return (
                      <article
                        key={`${att.inscription_id}-${att.token_raw}-${idx}`}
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
                          </div>
                          <span className="attestation-form-pill">
                            {normalizeLemmaForDisplay(att.token_raw)}
                          </span>
                        </header>
                        {att.transliteration && (
                          <div className="rune-panel attestation-runestone">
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
                          </div>
                        )}
                        {att.translation && (
                          <p className="attestation-translation">{att.translation}</p>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              {(offset > 0 || hasMore) && (
                <div className="carved-pagination">
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={offset === 0}
                    onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={!hasMore}
                    onClick={() => setOffset(nextOffset)}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}

          {allData && (
            <InscriptionAttribution
              source={allData.source}
              sources={allData.sources}
            />
          )}
        </div>
      )}

      {!expanded && (
        <p className="rundata-attribution-line">
          Based on the Scandinavian Runic-text Database, Uppsala University (ODbL),{" "}
          <a
            href="https://www.uu.se/institution/nordiska-sprak/forskning/projekt/samnordisk-runtextdatabas"
            target="_blank"
            rel="noreferrer"
          >
            https://www.uu.se/institution/nordiska-sprak/forskning/projekt/samnordisk-runtextdatabas
          </a>
        </p>
      )}
    </section>
  );
}
