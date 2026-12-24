import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { ErrorBanner } from "../components/ErrorBanner";
import { RundataAttribution } from "../components/RundataAttribution";
import { useWurda } from "../context/WurdaContext";
import {
  countryName,
  formatDatingEn,
  formatSummaryFindPlace,
  inscriptionHref,
} from "../lib/inscriptionsFormat";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/inscriptions.css";
import type { InscriptionsListResult, InscriptionSummary } from "../wasm/pkg/web/types";

type SortMode = "signature" | "dating";

const NATURAL_COLLATOR = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function compareByDating(a: InscriptionSummary, b: InscriptionSummary): number {
  const ay = a.dating.year_from ?? a.dating.year_to ?? Number.POSITIVE_INFINITY;
  const by = b.dating.year_from ?? b.dating.year_to ?? Number.POSITIVE_INFINITY;
  if (ay !== by) return ay - by;
  const ay2 = a.dating.year_to ?? a.dating.year_from ?? Number.POSITIVE_INFINITY;
  const by2 = b.dating.year_to ?? b.dating.year_from ?? Number.POSITIVE_INFINITY;
  if (ay2 !== by2) return ay2 - by2;
  return NATURAL_COLLATOR.compare(a.signum, b.signum);
}

export function InscriptionsView() {
  usePageTitle(formatPageTitle("Inscriptions"));
  const { status, client, meta, retry } = useWurda();
  const hasPack = Boolean(meta?.info.inscriptions_pack);

  const [data, setData] = useState<InscriptionsListResult | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);

  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [objectType, setObjectType] = useState("");
  const [sort, setSort] = useState<SortMode>("signature");
  const [onlyAttesting, setOnlyAttesting] = useState(false);

  const loading = status === "ready" && hasPack && !data && !error;

  useEffect(() => {
    if (status !== "ready" || !client || !hasPack) return;
    let active = true;
    client
      .inscriptions()
      .then((env) => {
        if (!active) return;
        if (!env.ok) {
          setError(env.error);
          return;
        }
        setError(null);
        setData(env.result);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError({
          code: "worker_error",
          message: err instanceof Error ? err.message : String(err),
        });
      });
    return () => {
      active = false;
    };
  }, [status, client, hasPack]);

  const countries = useMemo(() => {
    if (!data) return [];
    const codes = new Set<string>();
    for (const ins of data.inscriptions) {
      if (ins.find_place.country) codes.add(ins.find_place.country);
    }
    return Array.from(codes).sort((a, b) =>
      NATURAL_COLLATOR.compare(countryName(a), countryName(b)),
    );
  }, [data]);

  const objectTypes = useMemo(() => {
    if (!data) return [];
    const types = new Set<string>();
    for (const ins of data.inscriptions) {
      if (ins.object_type_en) types.add(ins.object_type_en);
    }
    return Array.from(types).sort((a, b) => NATURAL_COLLATOR.compare(a, b));
  }, [data]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const list = data.inscriptions.filter((ins) => {
      if (onlyAttesting && ins.attests_count === 0) return false;
      if (country && ins.find_place.country !== country) return false;
      if (objectType && ins.object_type_en !== objectType) return false;
      if (q) {
        const place = formatSummaryFindPlace(ins.signum, ins.find_place).toLowerCase();
        const rawPlace = [
          ins.find_place.place,
          ins.find_place.parish,
          ins.find_place.district,
          ins.find_place.municipality,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        const hay = `${ins.signum} ${place} ${rawPlace} ${ins.transliteration}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const sorted = [...list];
    if (sort === "dating") {
      sorted.sort(compareByDating);
    } else {
      sorted.sort((a, b) => NATURAL_COLLATOR.compare(a.signum, b.signum));
    }
    return sorted;
  }, [data, query, country, objectType, sort, onlyAttesting]);

  if (status === "ready" && (!hasPack || error?.code === "not_available")) {
    return (
      <div className="inscriptions-page">
        <header className="inscriptions-header">
          <h1 className="inscriptions-title">Inscriptions</h1>
          <p className="inscriptions-sub">
            Browse Proto-Norse runic inscriptions linked to the dictionary.
          </p>
        </header>
        <section className="card" aria-label="Inscriptions pack not loaded">
          <h2 className="section-heading">Inscriptions unavailable</h2>
          <p className="inscriptions-empty-copy">
            {meta?.inscriptionsWarning ??
              "The inscriptions data is not available right now, so inscription browsing and dictionary attestations cannot be shown."}
          </p>
          {import.meta.env.DEV && (
            <p className="inscriptions-empty-copy inscriptions-dev-copy">
              Developer note: run <code>npm run fetch-pack</code> to download the signed inscriptions
              release and its <code>.minisig</code> files.
            </p>
          )}
          <div className="error-actions">
            <button type="button" className="btn-primary error-retry-btn" onClick={retry}>
              Try again
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="inscriptions-page">
      <header className="inscriptions-header">
        <h1 className="inscriptions-title">Inscriptions</h1>
        <p className="inscriptions-sub">
          Browse Proto-Norse runic inscriptions from the loaded inscriptions pack.
        </p>
      </header>

      {error && error.code !== "not_available" && (
        <ErrorBanner code={error.code} message={error.message} />
      )}

      <section className="card inscriptions-controls" aria-label="Filter inscriptions">
        <div className="inscriptions-filter-row">
          <label className="inscriptions-field inscriptions-field-grow">
            <span className="inscriptions-field-label">Filter</span>
            <input
              type="search"
              className="inscriptions-input"
              placeholder="Signature, find place, or word in transliteration…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>

          <label className="inscriptions-field">
            <span className="inscriptions-field-label">Country</span>
            <select
              className="inscriptions-select"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
            >
              <option value="">All countries</option>
              {countries.map((code) => (
                <option key={code} value={code}>
                  {countryName(code)}
                </option>
              ))}
            </select>
          </label>

          <label className="inscriptions-field">
            <span className="inscriptions-field-label">Object type</span>
            <select
              className="inscriptions-select"
              value={objectType}
              onChange={(e) => setObjectType(e.target.value)}
            >
              <option value="">All objects</option>
              {objectTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>

          <label className="inscriptions-field">
            <span className="inscriptions-field-label">Sort</span>
            <select
              className="inscriptions-select"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortMode)}
            >
              <option value="signature">Signature</option>
              <option value="dating">Dating (oldest first)</option>
            </select>
          </label>
        </div>

        <div className="inscriptions-filter-footer">
          <label className="inscriptions-toggle">
            <input
              type="checkbox"
              checked={onlyAttesting}
              onChange={(e) => setOnlyAttesting(e.target.checked)}
            />
            <span>Only those that attest a word</span>
          </label>
          {data && (
            <span className="inscriptions-count" role="status">
              Showing {filtered.length} of {data.inscriptions.length} inscriptions
            </span>
          )}
        </div>
      </section>

      <section className="card" aria-label="Inscriptions list">
        {loading && !data && (
          <p className="inscriptions-muted" role="status">
            Loading inscriptions…
          </p>
        )}

        {data && filtered.length === 0 && (
          <p className="inscriptions-muted">No inscriptions match the current filters.</p>
        )}

        {data && filtered.length > 0 && (
          <div className="paradigm-scroll">
            <table className="inscriptions-table">
              <thead>
                <tr>
                  <th scope="col">Signature</th>
                  <th scope="col">Find place</th>
                  <th scope="col">Object</th>
                  <th scope="col">Dating</th>
                  <th scope="col">Runes</th>
                  <th scope="col">Words</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((ins) => (
                  <tr key={ins.id} className="inscriptions-row">
                    <td>
                      <Link to={inscriptionHref(ins.id)} className="inscription-row-signum">
                        {ins.signum}
                      </Link>
                    </td>
                    <td>{formatSummaryFindPlace(ins.signum, ins.find_place) || "—"}</td>
                    <td>{ins.object_type_en ?? "—"}</td>
                    <td>{formatDatingEn(ins.dating.text)}</td>
                    <td className="runes inscription-row-runes">{ins.runes ?? "—"}</td>
                    <td className="inscription-row-count">{ins.attests_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && <RundataAttribution source={data.source} />}
      </section>
    </div>
  );
}
