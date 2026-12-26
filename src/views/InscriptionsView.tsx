import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { ErrorBanner } from "../components/ErrorBanner";
import { InscriptionAttribution } from "../components/InscriptionAttribution";
import { useInscriptions } from "../context/InscriptionsContext";
import { useWurda } from "../context/WurdaContext";
import {
  ageDefinition,
  matchesAge,
  matchesRegion,
  regionDefinition,
} from "../lib/inscriptionsFilter";
import {
  formatDatingEn,
  formatSummaryFindPlace,
  inscriptionHref,
  objectTypeGroup,
} from "../lib/inscriptionsFormat";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/inscriptions.css";
import type { InscriptionSummary } from "../wasm/pkg/web/types";

type SortMode = "signature" | "dating";

const PAGE_SIZE = 50;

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

function formatRowPlace(ins: InscriptionSummary): string {
  const place = formatSummaryFindPlace(ins.signum, ins.find_place);
  if (place) return place;
  if (ins.find_place.unknown_provenance) return "Unknown find place";
  return "-";
}

export function InscriptionsView() {
  usePageTitle(formatPageTitle("Inscriptions"));
  const { status, meta, retry, deferredInscriptionsLoading } = useWurda();
  const {
    data,
    loading,
    isAgeLoading,
    error,
    hasPack,
    age,
    region,
  } = useInscriptions();

  const [query, setQuery] = useState("");
  const [objectType, setObjectType] = useState("");
  const [sort, setSort] = useState<SortMode>("signature");
  const [onlyAttesting, setOnlyAttesting] = useState(false);
  const [page, setPage] = useState(0);
  const scopeKey = `${age}|${region}`;
  const [lastScopeKey, setLastScopeKey] = useState(scopeKey);
  if (lastScopeKey !== scopeKey) {
    setLastScopeKey(scopeKey);
    if (page !== 0) setPage(0);
  }

  const ageAndRegionScoped = useMemo(() => {
    if (!data) return [];
    return data.inscriptions.filter((ins) => matchesAge(ins, age) && matchesRegion(ins, region));
  }, [data, age, region]);

  const objectTypes = useMemo(() => {
    const types = new Set<string>();
    for (const ins of ageAndRegionScoped) {
      if (ins.object_type_en) types.add(objectTypeGroup(ins.object_type_en));
    }
    return Array.from(types).sort((a, b) => NATURAL_COLLATOR.compare(a, b));
  }, [ageAndRegionScoped]);

  const effectiveObjectType =
    objectType && objectTypes.includes(objectType) ? objectType : "";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = ageAndRegionScoped.filter((ins) => {
      if (onlyAttesting && ins.attests_count === 0) return false;
      if (
        effectiveObjectType &&
        (!ins.object_type_en || objectTypeGroup(ins.object_type_en) !== effectiveObjectType)
      ) {
        return false;
      }
      if (q) {
        const place = formatSummaryFindPlace(ins.signum, ins.find_place).toLowerCase();
        const rawPlace = [
          ins.find_place.place,
          ins.find_place.parish,
          ins.find_place.district,
          ins.find_place.municipality,
          ins.title_en,
          ins.title_de,
          ins.region_label,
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
  }, [ageAndRegionScoped, query, effectiveObjectType, sort, onlyAttesting]);

  const visibleSources = useMemo(() => {
    if (!data) return [];
    const perRow = filtered.map((ins) => ins.source).filter((s): s is NonNullable<typeof s> => Boolean(s));
    if (perRow.length > 0) return perRow;
    if (filtered.length === 0) return [];
    return data.sources ?? (data.source ? [data.source] : []);
  }, [data, filtered]);

  const hasNorthAtlantic = Boolean(data?.inscriptions.some((ins) => ins.corpus === "medieval"));
  const hasMedieval =
    hasNorthAtlantic ||
    Boolean(data?.inscriptions.some((ins) => ins.corpus === "gotland-medieval"));
  const ageLabel = ageDefinition(age).label;
  const regionLabel = regionDefinition(region).label;

  if (status === "ready" && (!hasPack || error?.code === "not_available")) {
    return (
      <div className="inscriptions-page">
        <header className="inscriptions-header">
          <h1 className="inscriptions-title">Inscriptions</h1>
          <p className="inscriptions-sub">
            Browse early runic inscriptions from Scandinavia, Germany, and neighbouring regions.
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
              releases and their <code>.minisig</code> files.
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
          Browse {hasMedieval ? "early, Viking Age, and medieval" : "early and Viking Age"} runic
          inscriptions from Scandinavia, {hasNorthAtlantic ? "the North Atlantic, " : ""}Germany, and
          neighbouring regions.
        </p>
      </header>

      {deferredInscriptionsLoading && !isAgeLoading && (
        <p className="inscriptions-muted" role="status">
          Loading medieval inscriptions...
        </p>
      )}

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
              placeholder="Signature, find place, title, or word in reading..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </label>

          <label className="inscriptions-field">
            <span className="inscriptions-field-label">Object type</span>
            <select
              className="inscriptions-select"
              value={effectiveObjectType}
              onChange={(e) => {
                setObjectType(e.target.value);
                setPage(0);
              }}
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
              onChange={(e) => {
                setOnlyAttesting(e.target.checked);
                setPage(0);
              }}
            />
            <span>Only those that attest a word</span>
          </label>
          {data && !isAgeLoading && (
            <span className="inscriptions-count" role="status">
              Showing {filtered.length} of {ageAndRegionScoped.length} inscriptions
              {age !== "all" || region !== "all"
                ? ` (${ageLabel}${region !== "all" ? `, ${regionLabel}` : ""})`
                : ""}
            </span>
          )}
        </div>
      </section>

      <section className="card" aria-label="Inscriptions list">
        {(loading || isAgeLoading) && (
          <p className="inscriptions-muted" role="status">
            {isAgeLoading ? `Loading ${ageLabel.toLowerCase()} inscriptions...` : "Loading inscriptions..."}
          </p>
        )}

        {!isAgeLoading && data && filtered.length === 0 && (
          <p className="inscriptions-muted">No inscriptions match the current filters.</p>
        )}

        {!isAgeLoading && data && filtered.length > 0 && (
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
                {filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((ins) => (
                  <tr key={ins.id} className="inscriptions-row">
                    <td>
                      <Link to={inscriptionHref(ins.id)} className="inscription-row-signum">
                        {ins.signum}
                      </Link>
                      {ins.title_en && <div className="inscription-row-title">{ins.title_en}</div>}
                    </td>
                    <td>{formatRowPlace(ins)}</td>
                    <td>{ins.object_type_en ?? "-"}</td>
                    <td>{formatDatingEn(ins.dating.text)}</td>
                    <td
                      className={
                        ins.rune_variant?.includes("staveless")
                          ? "runes runes-staveless inscription-row-runes"
                          : "runes inscription-row-runes"
                      }
                    >
                      {ins.runes ?? "-"}
                    </td>
                    <td className="inscription-row-count">{ins.attests_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!isAgeLoading && data && filtered.length > PAGE_SIZE && (
          <div className="carved-pagination">
            <button
              type="button"
              className="btn-secondary"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Previous
            </button>
            <span className="inscriptions-count">
              Page {page + 1} of {Math.ceil(filtered.length / PAGE_SIZE)}
            </span>
            <button
              type="button"
              className="btn-secondary"
              disabled={(page + 1) * PAGE_SIZE >= filtered.length}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        )}

        {!isAgeLoading && data && <InscriptionAttribution sources={visibleSources} />}
      </section>
    </div>
  );
}
