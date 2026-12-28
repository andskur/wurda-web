import type { ReactNode } from "react";

import "../styles/skeleton.css";

function Bars({
  widths,
  className,
}: {
  widths: readonly number[];
  className?: string;
}) {
  return widths.map((width, idx) => (
    <span
      key={idx}
      className={className ? `skeleton-bar ${className}` : "skeleton-bar"}
      style={{ width: `${width}%` }}
    />
  ));
}

function SkeletonRegion({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const classes = className ? `page-skeleton ${className}` : "page-skeleton";
  return (
    <div className={classes} aria-busy="true">
      <p className="sr-only" role="status">
        {label}
      </p>
      {children}
    </div>
  );
}

/** Outline of the Search empty state (Word of the day, Carved in runes, By meaning). */
export function SearchDiscoverSkeleton({ label = "Loading dictionary overview…" }: { label?: string }) {
  return (
    <SkeletonRegion label={label} className="skeleton-search-discover">
      <section className="card skeleton-card-section" aria-hidden="true">
        <span className="skeleton-bar skeleton-bar-heading" />
        <span className="skeleton-bar skeleton-bar-title" />
        <Bars widths={[42, 28]} />
        <div className="rune-panel skeleton-runes">
          <Bars widths={[82, 54]} />
        </div>
        <div className="skeleton-chips">
          <span className="skeleton-bar skeleton-bar-pill" style={{ width: "86px" }} />
          <span className="skeleton-bar skeleton-bar-pill" style={{ width: "102px" }} />
          <span className="skeleton-bar skeleton-bar-pill" style={{ width: "74px" }} />
          <span className="skeleton-bar skeleton-bar-pill" style={{ width: "92px" }} />
        </div>
      </section>

      <section className="card skeleton-card-section" aria-hidden="true">
        <span className="skeleton-bar skeleton-bar-heading" />
        <div className="skeleton-grid-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="skeleton-stack-tight">
              <span className="skeleton-bar skeleton-bar-lg" style={{ width: "76%" }} />
              <Bars widths={[62, 48, 84]} />
            </div>
          ))}
        </div>
      </section>

      <section className="card skeleton-card-section" aria-hidden="true">
        <span className="skeleton-bar skeleton-bar-heading" />
        <div className="skeleton-grid-2">
          {Array.from({ length: 2 }).map((_, idx) => (
            <div key={idx} className="skeleton-stack-tight">
              <Bars widths={[40, 72, 66, 78]} />
            </div>
          ))}
        </div>
      </section>
    </SkeletonRegion>
  );
}

/** Outline of Search result cards while a query runs. */
export function SearchResultsSkeleton({ label = "Searching dictionary…" }: { label?: string }) {
  return (
    <SkeletonRegion label={label} className="skeleton-search-results">
      <div className="skeleton-stack" aria-hidden="true">
        <span className="skeleton-bar" style={{ width: "180px" }} />
        {Array.from({ length: 5 }).map((_, idx) => (
          <div key={idx} className="card skeleton-hit-card">
            <div className="skeleton-hit-head">
              <span
                className="skeleton-bar skeleton-bar-lg"
                style={{ width: `${30 + ((idx * 13) % 25)}%` }}
              />
              <span className="skeleton-bar skeleton-bar-pill" style={{ width: "84px" }} />
            </div>
            <Bars widths={[68 + ((idx * 11) % 24), 40 + ((idx * 7) % 20)]} />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** Outline of a dictionary entry page. */
export function EntrySkeleton({ label = "Loading entry…" }: { label?: string }) {
  return (
    <SkeletonRegion label={label}>
      <div aria-hidden="true">
        <div className="skeleton-entry-hero">
          <span className="skeleton-bar skeleton-entry-name" />
          <Bars widths={[32, 48]} />
        </div>
        <div className="rune-panel skeleton-runes skeleton-entry-runes">
          <Bars widths={[68, 42]} />
        </div>
        <div className="skeleton-entry-grid">
          <div className="card skeleton-stack">
            <span className="skeleton-bar skeleton-bar-heading" />
            <Bars widths={[92, 84, 72, 88, 60]} />
          </div>
          <div className="card skeleton-stack">
            <span className="skeleton-bar skeleton-bar-heading" />
            <Bars widths={[78, 66, 82, 54]} />
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

const SKELETON_ALPHA_COUNT = 12;
const SKELETON_ROW_COUNT = 10;

/** Fixed-height outline for the All words browse page. */
export function WordBrowseSkeleton({
  title,
  label = "Loading word list…",
  lookupSlot,
}: {
  title: string;
  label?: string;
  lookupSlot: ReactNode;
}) {
  return (
    <div className="entry-page word-browse-page page-skeleton" aria-busy="true">
      <h1 className="page-title word-browse-title">{title}</h1>
      {lookupSlot}
      <p className="sr-only" role="status">
        {label}
      </p>

      <div className="word-browse-layout word-skeleton" aria-hidden="true">
        <div className="word-browse-content">
          <div className="word-alpha-nav word-skeleton-alpha">
            {Array.from({ length: SKELETON_ALPHA_COUNT }).map((_, idx) => (
              <span key={idx} className="skeleton-bar word-skeleton-alpha-pill" />
            ))}
          </div>

          <div className="card word-list-card">
            <div className="word-skeleton-heading">
              <span className="skeleton-bar word-skeleton-heading-char" />
              <span className="skeleton-bar word-skeleton-heading-count" />
            </div>
            <div className="word-skeleton-rows">
              {Array.from({ length: SKELETON_ROW_COUNT }).map((_, idx) => (
                <div key={idx} className="word-skeleton-row">
                  <span
                    className="skeleton-bar word-skeleton-lemma"
                    style={{ width: `${55 + ((idx * 17) % 35)}%` }}
                  />
                  <span
                    className="skeleton-bar word-skeleton-gloss"
                    style={{ width: `${38 + ((idx * 23) % 48)}%` }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        <aside className="word-browse-aside">
          <div className="card word-skeleton-aside">
            <span className="skeleton-bar word-skeleton-aside-title" />
            {Array.from({ length: 6 }).map((_, idx) => (
              <span key={idx} className="skeleton-bar word-skeleton-kind-pill" />
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Outline of an inscription detail page. */
export function InscriptionSkeleton({ label = "Loading inscription…" }: { label?: string }) {
  return (
    <SkeletonRegion label={label} className="inscription-skeleton">
      <div className="inscription-layout" aria-hidden="true">
        <div className="inscription-column">
          <div className="inscription-skeleton-title">
            <span className="skeleton-bar inscription-skeleton-name" />
            <Bars widths={[42, 30]} />
          </div>
          <div className="card inscription-skeleton-lines">
            <span className="skeleton-bar inscription-skeleton-photo" />
            <Bars widths={[70]} />
          </div>
        </div>
        <div className="inscription-column">
          <div className="rune-panel inscription-skeleton-lines skeleton-runes">
            <Bars widths={[88, 94, 76, 58]} />
          </div>
          <div className="card inscription-skeleton-lines">
            <Bars widths={[42, 96, 90, 64, 38, 94, 72]} />
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/** Rows for the fixed-height inscriptions list while it loads. */
export function InscriptionListSkeleton({ label = "Loading inscriptions…" }: { label?: string }) {
  return (
    <SkeletonRegion label={label} className="inscription-skeleton inscription-skeleton-list">
      <div aria-hidden="true">
        <div className="inscription-skeleton-head">
          <span className="inscription-skeleton-thumb-spacer" />
          <Bars widths={[52, 46, 48, 58]} />
        </div>
        {Array.from({ length: 10 }).map((_, idx) => (
          <div key={idx} className="inscription-skeleton-row">
            <span className="skeleton-bar inscription-skeleton-thumb" />
            <Bars
              widths={[
                60 + ((idx * 17) % 30),
                70 + ((idx * 11) % 25),
                55,
                80 - ((idx * 13) % 35),
              ]}
            />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** Outline for the active output section of Runes (write, read, or alphabets). */
export function RunesSkeleton({
  variant = "write",
  label = "Loading runes…",
}: {
  variant?: "write" | "read" | "alphabets";
  label?: string;
}) {
  if (variant === "alphabets") {
    return (
      <SkeletonRegion label={label} className="skeleton-stack">
        <div className="card skeleton-stack" aria-hidden="true">
          <Bars widths={[78, 54]} />
        </div>
        <div className="card skeleton-stack" aria-hidden="true">
          <span className="skeleton-bar skeleton-bar-heading" />
          <div className="skeleton-futhark-grid">
            {Array.from({ length: 16 }).map((_, idx) => (
              <div key={idx} className="skeleton-futhark-tile">
                <span className="skeleton-bar skeleton-bar-lg" style={{ width: "36px" }} />
                <span className="skeleton-bar" style={{ width: "60%" }} />
              </div>
            ))}
          </div>
        </div>
      </SkeletonRegion>
    );
  }

  if (variant === "read") {
    return (
      <SkeletonRegion label={label} className="skeleton-stack">
        <div className="card skeleton-stack" aria-hidden="true">
          <Bars widths={[48, 86, 72, 64]} />
        </div>
      </SkeletonRegion>
    );
  }

  return (
    <SkeletonRegion label={label} className="skeleton-stack">
      <div className="rune-panel skeleton-runes" aria-hidden="true">
        <Bars widths={[64, 42]} />
      </div>
      <div className="skeleton-stack-tight" aria-hidden="true">
        <Bars widths={[52, 36]} />
      </div>
    </SkeletonRegion>
  );
}

/** Compact inline outline for an unresolved row on Saved. */
export function SavedRowSkeleton({ label = "Loading saved entry…" }: { label?: string }) {
  return (
    <SkeletonRegion label={label} className="skeleton-saved-row">
      <div className="skeleton-stack-tight" aria-hidden="true">
        <span className="skeleton-bar" style={{ width: "54%" }} />
        <span className="skeleton-bar" style={{ width: "82%" }} />
      </div>
    </SkeletonRegion>
  );
}

/** Table outline for the Compare page. */
export function CompareSkeleton({
  columns = 2,
  label = "Comparing words…",
}: {
  columns?: number;
  label?: string;
}) {
  const colCount = Math.max(2, Math.min(5, columns)) + 1;
  const gridTemplateColumns = `minmax(110px, 140px) repeat(${colCount - 1}, minmax(0, 1fr))`;

  return (
    <SkeletonRegion label={label}>
      <section className="card" aria-hidden="true">
        <div className="skeleton-table">
          {Array.from({ length: 6 }).map((_, rIdx) => (
            <div key={rIdx} className="skeleton-table-row" style={{ gridTemplateColumns }}>
              {Array.from({ length: colCount }).map((__, cIdx) => (
                <span
                  key={cIdx}
                  className="skeleton-bar"
                  style={{ width: `${55 + (((rIdx + 1) * (cIdx + 3) * 11) % 38)}%` }}
                />
              ))}
            </div>
          ))}
        </div>
      </section>
    </SkeletonRegion>
  );
}

/** Outline for the Draft preview runes panel while dictionary entries load. */
export function DraftSkeleton({ label = "Loading draft…" }: { label?: string }) {
  return (
    <SkeletonRegion label={label}>
      <div className="rune-panel skeleton-runes" aria-hidden="true">
        <Bars widths={[74, 46]} />
      </div>
    </SkeletonRegion>
  );
}

/** Outline for the Verse result grid or discover cards. */
export function VerseSkeleton({ label = "Finding verse matches…" }: { label?: string }) {
  return (
    <SkeletonRegion label={label} className="verse-grid">
      {Array.from({ length: 2 }).map((_, col) => (
        <section key={col} className="card skeleton-card-section" aria-hidden="true">
          <span className="skeleton-bar skeleton-bar-heading" />
          <div className="skeleton-stack">
            {Array.from({ length: 5 }).map((__, row) => (
              <Bars key={row} widths={[62 + (((col + 1) * (row + 2) * 13) % 30)]} />
            ))}
          </div>
        </section>
      ))}
    </SkeletonRegion>
  );
}

/** Outline for the Metre scansion summary and rows. */
export function MetreSkeleton({ label = "Checking metre…" }: { label?: string }) {
  return (
    <SkeletonRegion label={label}>
      <section className="card skeleton-card-section" aria-hidden="true">
        <span className="skeleton-bar skeleton-bar-heading" />
        <div className="skeleton-table">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="skeleton-table-row"
              style={{ gridTemplateColumns: "1.4fr 1fr 0.6fr" }}
            >
              <Bars widths={[78 - idx * 6, 56, 68]} />
            </div>
          ))}
        </div>
      </section>
    </SkeletonRegion>
  );
}

/** Outline for the Names result card while building a name. */
export function NameSkeleton({ label = "Building name…" }: { label?: string }) {
  return (
    <SkeletonRegion label={label}>
      <section className="card skeleton-card-section" aria-hidden="true">
        <span className="skeleton-bar skeleton-bar-title" />
        <div className="rune-panel skeleton-runes">
          <Bars widths={[56]} />
        </div>
        <div className="skeleton-grid-2">
          <div className="skeleton-stack-tight">
            <Bars widths={[44, 80, 62]} />
          </div>
          <div className="skeleton-stack-tight">
            <Bars widths={[48, 76, 58]} />
          </div>
        </div>
      </section>
    </SkeletonRegion>
  );
}

/** Outline for the About engine and pack verification grid. */
export function AboutSkeleton({ label = "Loading build details…" }: { label?: string }) {
  return (
    <SkeletonRegion label={label} className="about-grid">
      {Array.from({ length: 2 }).map((_, idx) => (
        <section key={idx} className="card skeleton-card-section" aria-hidden="true">
          <span className="skeleton-bar skeleton-bar-heading" />
          <div className="skeleton-stack">
            <Bars widths={[76, 64, 88, 58, 82]} />
          </div>
        </section>
      ))}
    </SkeletonRegion>
  );
}

/** Outline for the Licences page while its chunk loads. */
export function LicencesSkeleton({ label = "Loading licences…" }: { label?: string }) {
  return (
    <SkeletonRegion label={label} className="skeleton-stack">
      <section className="card skeleton-card-section" aria-hidden="true">
        <span className="skeleton-bar skeleton-bar-title" />
        <Bars widths={[90, 82, 68]} />
      </section>
      <section className="card skeleton-card-section" aria-hidden="true">
        <span className="skeleton-bar skeleton-bar-heading" />
        <Bars widths={[94, 86, 78, 62, 88]} />
      </section>
    </SkeletonRegion>
  );
}

/** Outline for Carved on inscription cards while filtering. */
export function CarvedOnSkeleton({ label = "Loading inscriptions…" }: { label?: string }) {
  return (
    <SkeletonRegion label={label} className="skeleton-carved-list">
      <div className="skeleton-carved-list" aria-hidden="true">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div key={idx} className="skeleton-carved-card">
            <span className="skeleton-bar skeleton-carved-thumb" />
            <div className="skeleton-carved-lines">
              <Bars widths={[38 + idx * 8, 82 - idx * 6]} />
            </div>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
