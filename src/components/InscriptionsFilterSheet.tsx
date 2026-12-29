import { useEffect, useRef, useState } from "react";

import type {
  FacetCountsResult,
  FacetGroupKey,
  InscriptionsFilterState,
} from "../lib/inscriptionsFilter";
import {
  FILTER_GROUPS,
  FilterGroupOptions,
  formatFilterLabel,
  selectedForGroup,
} from "./InscriptionsFilterRow";
import "../styles/inscriptions-filters.css";

export interface InscriptionsFilterSheetProps {
  filters: Pick<InscriptionsFilterState, "regions" | "objects" | "materials" | "runes" | "more">;
  counts: FacetCountsResult;
  resultCount: number;
  hasAnyFilter: boolean;
  onToggle: (group: FacetGroupKey, value: string) => void;
  onClearAll: () => void;
  onClose: () => void;
}

export default function InscriptionsFilterSheet({
  filters,
  counts,
  resultCount,
  hasAnyFilter,
  onToggle,
  onClearAll,
  onClose,
}: InscriptionsFilterSheetProps) {
  const [openGroups, setOpenGroups] = useState<ReadonlySet<FacetGroupKey>>(
    () => new Set<FacetGroupKey>(["region"]),
  );
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), a[href], select:not(:disabled), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || active === dialogRef.current) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const toggleGroup = (key: FacetGroupKey) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const countText =
    resultCount === 1
      ? "Show 1 inscription"
      : `Show ${resultCount.toLocaleString("en-US")} inscriptions`;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="filter-sheet"
      role="dialog"
      aria-modal="true"
      aria-label="Filters"
    >
      <header className="filter-sheet-header">
        <h2 className="filter-sheet-title">Filters</h2>
        <div className="filter-sheet-actions">
          {hasAnyFilter && (
            <button type="button" className="filter-clear-link" onClick={onClearAll}>
              Clear all
            </button>
          )}
          <button type="button" className="filter-sheet-close" onClick={onClose}>
            Done
          </button>
        </div>
      </header>

      <div className="filter-sheet-body">
        {FILTER_GROUPS.map((group) => {
          const selected = selectedForGroup(filters, group.key);
          const isOpen = openGroups.has(group.key);
          const summary =
            selected.length > 0
              ? selected.map((v) => formatFilterLabel(group.key, v, counts)).join(", ")
              : "All";
          return (
            <section key={group.key} className="filter-sheet-section">
              <button
                type="button"
                className="filter-sheet-acc"
                aria-expanded={isOpen}
                onClick={() => toggleGroup(group.key)}
              >
                <span>{group.label}</span>
                <span className="filter-sheet-acc-summary">{summary}</span>
                <span className="filter-sheet-acc-chevron" aria-hidden="true">
                  {isOpen ? "▴" : "▾"}
                </span>
              </button>
              {isOpen && (
                <div className="filter-sheet-options">
                  <FilterGroupOptions
                    group={group.key}
                    selected={selected}
                    counts={counts}
                    onToggle={onToggle}
                  />
                </div>
              )}
            </section>
          );
        })}
      </div>

      <footer className="filter-sheet-footer">
        <button type="button" className="filter-sheet-apply" onClick={onClose}>
          {countText}
        </button>
      </footer>
    </div>
  );
}
