import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { ErrorBanner } from "../components/ErrorBanner";
import { InscriptionAttribution } from "../components/InscriptionAttribution";
import { useLanguage } from "../context/LanguageContext";
import { useWurda } from "../context/WurdaContext";
import {
  countryName,
  formatDatingEn,
  formatSummaryFindPlace,
  inscriptionHref,
  objectTypeGroup,
} from "../lib/inscriptionsFormat";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/inscriptions.css";
import type { InscriptionsListResult, InscriptionSummary } from "../wasm/pkg/web/types";

type SortMode = "signature" | "dating";

/** Tabs in this order. Other collections follow with the name from their pack. */
const CORPUS_LABELS = new Map([
  ["scandinavia", "Scandinavia (Proto-Norse)"],
  ["viking-age", "Viking Age"],
  ["medieval", "Middle Ages"],
  ["gotland-medieval", "Gotland (Middle Ages)"],
  ["continental", "Germany and neighbours"],
  ["old-english", "Old English finds"],
]);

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

function recordCorpus(ins: InscriptionSummary): string {
  if (ins.corpus) return ins.corpus;
  const db = ins.source?.database?.toLowerCase() ?? "";
  if (db.includes("runesdb")) return "continental";
  return "scandinavia";
}

function formatRowPlace(ins: InscriptionSummary): string {
  const place = formatSummaryFindPlace(ins.signum, ins.find_place);
  if (place) return place;
  if (ins.find_place.unknown_provenance) return "Unknown find place";
  return "-";
}

export function InscriptionsView() {
  usePageTitle(formatPageTitle("Inscriptions"));
  const { status, client, meta, retry, inscriptionsRevision, deferredInscriptionsLoading } =
    useWurda();
  const { packs, loadLanguage } = useLanguage();
  const oldNorsePack = packs.non;
  const hasPack =
    (meta?.info.inscriptions_packs?.length ?? 0) > 0 || Boolean(meta?.info.inscriptions_pack);
  const hasVikingAvailable =
    !oldNorsePack.loaded &&
    Boolean(meta?.packMeta.optionalPacks?.non?.inscriptionsPacks?.length);

  const [data, setData] = useState<InscriptionsListResult | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);

  const [corpus, setCorpus] = useState("all");
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [objectType, setObjectType] = useState("");
  const [sort, setSort] = useState<SortMode>("signature");
  const [onlyAttesting, setOnlyAttesting] = useState(false);
  const [page, setPage] = useState(0);

  const loading = status === "ready" && hasPack && !data && !error;
  const loadedPackCount =
    meta?.info.inscriptions_packs?.length ?? (meta?.info.inscriptions_pack ? 1 : 0);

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
  }, [status, client, hasPack, loadedPackCount, inscriptionsRevision]);

  const availableCorpora = useMemo(() => {
    if (!data) return [];
    const labels = new Map<string, string>();
    for (const ins of data.inscriptions) {
      const id = recordCorpus(ins);
      if (!labels.has(id)) labels.set(id, CORPUS_LABELS.get(id) ?? ins.corpus_label ?? id);
    }
    const order = [...CORPUS_LABELS.keys()];
    const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
    return [...labels].sort(([a], [b]) => rank(a) - rank(b));
  }, [data]);

  const corpusScoped = useMemo(() => {
    if (!data) return [];
    if (corpus === "all" || availableCorpora.length <= 1) return data.inscriptions;
    return data.inscriptions.filter((ins) => recordCorpus(ins) === corpus);
  }, [data, corpus, availableCorpora.length]);

  const hasNorthAtlantic = availableCorpora.some(([id]) => id === "medieval");
  const hasMedieval =
    hasNorthAtlantic || availableCorpora.some(([id]) => id === "gotland-medieval");
  const hasOldEnglish = availableCorpora.some(([id]) => id === "old-english");

  const countries = useMemo(() => {
    const codes = new Set<string>();
    for (const ins of corpusScoped) {
      if (ins.find_place.country) codes.add(ins.find_place.country);
    }
    return Array.from(codes).sort((a, b) =>
      NATURAL_COLLATOR.compare(countryName(a), countryName(b)),
    );
  }, [corpusScoped]);

  const objectTypes = useMemo(() => {
    const types = new Set<string>();
    for (const ins of corpusScoped) {
      if (ins.object_type_en) types.add(objectTypeGroup(ins.object_type_en));
    }
    return Array.from(types).sort((a, b) => NATURAL_COLLATOR.compare(a, b));
  }, [corpusScoped]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = corpusScoped.filter((ins) => {
      if (onlyAttesting && ins.attests_count === 0) return false;
      if (country && ins.find_place.country !== country) return false;
      if (
        objectType &&
        (!ins.object_type_en || objectTypeGroup(ins.object_type_en) !== objectType)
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
  }, [corpusScoped, query, country, objectType, sort, onlyAttesting]);

  const visibleSources = useMemo(() => {
    if (!data) return [];
    const perRow = filtered.map((ins) => ins.source).filter((s): s is NonNullable<typeof s> => Boolean(s));
    if (perRow.length > 0) return perRow;
    if (filtered.length === 0) return [];
    return data.sources ?? (data.source ? [data.source] : []);
  }, [data, filtered]);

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
          neighbouring regions{hasOldEnglish ? ", and Old English finds" : ""}.
        </p>
      </header>

      {hasVikingAvailable && (
        <section className="card inscriptions-viking-prompt" aria-label="Viking Age and medieval inscriptions">
          <div className="inscriptions-viking-prompt-row">
            <p className="inscriptions-empty-copy">
              Viking Age and medieval inscriptions download after the Old Norse dictionary.
            </p>
            <button
              type="button"
              className="btn-secondary"
              disabled={oldNorsePack.state.status === "loading"}
              onClick={() => void loadLanguage("non")}
            >
              {oldNorsePack.state.status === "loading"
                ? "Loading Old Norse..."
                : "Load Old Norse and inscriptions"}
            </button>
          </div>
        </section>
      )}

      {deferredInscriptionsLoading && (
        <p className="inscriptions-muted" role="status">
          Loading medieval inscriptions...
        </p>
      )}

      {error && error.code !== "not_available" && (
        <ErrorBanner code={error.code} message={error.message} />
      )}

      <section className="card inscriptions-controls" aria-label="Filter inscriptions">
        {availableCorpora.length > 1 && (
          <div className="inscriptions-corpus-tabs" role="group" aria-label="Region">
            {[["all", "All"], ...availableCorpora].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={
                    corpus === value
                      ? "inscriptions-corpus-btn active"
                      : "inscriptions-corpus-btn"
                  }
                  aria-pressed={corpus === value}
                  onClick={() => {
                    setCorpus(value);
                    setCountry("");
                    setPage(0);
                  }}
                >
                  {label}
                </button>
            ))}
          </div>
        )}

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

          {countries.length > 0 && (
            <label className="inscriptions-field">
              <span className="inscriptions-field-label">Country</span>
              <select
                className="inscriptions-select"
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value);
                  setPage(0);
                }}
              >
                <option value="">All countries</option>
                {countries.map((code) => (
                  <option key={code} value={code}>
                    {countryName(code)}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="inscriptions-field">
            <span className="inscriptions-field-label">Object type</span>
            <select
              className="inscriptions-select"
              value={objectType}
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
            Loading inscriptions...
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

        {data && filtered.length > PAGE_SIZE && (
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

        {data && <InscriptionAttribution sources={visibleSources} />}
      </section>
    </div>
  );
}
