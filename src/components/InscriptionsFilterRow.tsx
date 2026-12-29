import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";

import {
  MAIN_REGION_CHOICES,
  MATERIAL_GROUP_CHOICES,
  MORE_FILTER_CHOICES,
  OBJECT_GROUP_CHOICES,
  RUNE_FILTER_CHOICES,
  mainRegionLabel,
  materialGroupLabel,
  moreFilterLabel,
  objectGroupLabel,
  runeFilterLabel,
} from "../lib/inscriptionsFacets";
import type {
  FacetCountsResult,
  FacetGroupKey,
  InscriptionsFilterState,
} from "../lib/inscriptionsFilter";
import "../styles/inscriptions-filters.css";

export interface GroupOptionItem {
  value: string;
  label: string;
  count: number;
  selected: boolean;
  indent?: boolean;
  hint?: string;
}

export const FILTER_GROUPS: readonly { key: FacetGroupKey; label: string }[] = [
  { key: "region", label: "Region" },
  { key: "object", label: "Object" },
  { key: "material", label: "Material" },
  { key: "runes", label: "Runes" },
  { key: "more", label: "More" },
];

export function formatFilterLabel(group: FacetGroupKey, value: string, counts?: FacetCountsResult): string {
  if (group === "region") {
    const slash = value.indexOf("/");
    if (slash > 0) {
      const main = value.slice(0, slash);
      const found = counts?.subregionsByMain[main]?.find((s) => s.key === value);
      if (found) return found.label;
      const tail = value.slice(slash + 1);
      return tail.charAt(0).toUpperCase() + tail.slice(1).replace(/-/g, " ");
    }
    return mainRegionLabel(value);
  }
  if (group === "object") return objectGroupLabel(value);
  if (group === "material") return materialGroupLabel(value);
  if (group === "runes") return runeFilterLabel(value);
  return moreFilterLabel(value);
}

export function getGroupTriggerText(
  group: FacetGroupKey,
  baseLabel: string,
  selected: readonly string[],
  counts?: FacetCountsResult,
): string {
  if (selected.length === 0) return baseLabel;
  if (selected.length === 1 && group !== "more") {
    return formatFilterLabel(group, selected[0], counts);
  }
  return `${baseLabel} (${selected.length})`;
}

export function selectedForGroup(
  filters: Pick<InscriptionsFilterState, "regions" | "objects" | "materials" | "runes" | "more">,
  group: FacetGroupKey,
): readonly string[] {
  if (group === "region") return filters.regions;
  if (group === "object") return filters.objects;
  if (group === "material") return filters.materials;
  if (group === "runes") return filters.runes;
  return filters.more;
}

export function FilterGroupOptions({
  group,
  selected,
  counts,
  onToggle,
}: {
  group: FacetGroupKey;
  selected: readonly string[];
  counts: FacetCountsResult;
  onToggle: (group: FacetGroupKey, value: string) => void;
}) {
  const [expandedRegions, setExpandedRegions] = useState<ReadonlySet<string>>(() => new Set());
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const toggleExpand = (mainId: string) => {
    setExpandedRegions((prev) => {
      const next = new Set(prev);
      if (next.has(mainId)) next.delete(mainId);
      else next.add(mainId);
      return next;
    });
  };

  if (group === "region") {
    return (
      <>
        {MAIN_REGION_CHOICES.map((main) => {
          const count = counts.region[main.id] ?? 0;
          const isChecked = selectedSet.has(main.id);
          const isZero = count === 0 && !isChecked;
          const subs = (counts.subregionsByMain[main.id] ?? []).filter(
            (s) => s.count > 0 || selectedSet.has(s.key),
          );
          const hasActiveSub = subs.some((s) => selectedSet.has(s.key));
          const isOpen = expandedRegions.has(main.id) || hasActiveSub;
          return (
            <div key={main.id}>
              <div className="filter-region-row">
                <label className={isZero ? "filter-option is-zero" : "filter-option"}>
                  <input
                    type="checkbox"
                    checked={isChecked}
                    disabled={isZero}
                    onChange={() => onToggle("region", main.id)}
                  />
                  <span className="filter-option-main">
                    <span className="filter-option-label">{main.label}</span>
                  </span>{" "}
                  <em className="filter-option-count">{count.toLocaleString("en-US")}</em>
                </label>
                {subs.length > 0 && (
                  <button
                    type="button"
                    className="filter-disclosure"
                    aria-expanded={isOpen}
                    aria-label={`Parts of ${main.label}`}
                    onClick={() => toggleExpand(main.id)}
                  >
                    <span aria-hidden="true">{isOpen ? "▴" : "▾"}</span>
                  </button>
                )}
              </div>
              {isOpen &&
                subs.map((sub) => {
                  const subChecked = selectedSet.has(sub.key);
                  const subZero = sub.count === 0 && !subChecked;
                  return (
                    <label
                      key={sub.key}
                      className={`filter-option is-indented${subZero ? " is-zero" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={subChecked}
                        disabled={subZero}
                        onChange={() => onToggle("region", sub.key)}
                      />
                      <span className="filter-option-main">
                        <span className="filter-option-label">{sub.label}</span>
                      </span>{" "}
                      <em className="filter-option-count">{sub.count.toLocaleString("en-US")}</em>
                    </label>
                  );
                })}
            </div>
          );
        })}
      </>
    );
  }

  let items: GroupOptionItem[];
  if (group === "object") {
    items = OBJECT_GROUP_CHOICES.map((c) => ({
      value: c.id,
      label: c.label,
      count: counts.object[c.id] ?? 0,
      selected: selectedSet.has(c.id),
    })).sort((a, b) => {
      const aOther = a.value === "other" ? 1 : 0;
      const bOther = b.value === "other" ? 1 : 0;
      return aOther - bOther || b.count - a.count || a.label.localeCompare(b.label);
    });
  } else if (group === "material") {
    items = MATERIAL_GROUP_CHOICES.map((c) => ({
      value: c.id,
      label: c.label,
      count: counts.material[c.id] ?? 0,
      selected: selectedSet.has(c.id),
    })).sort((a, b) => {
      const aOther = a.value === "other" ? 1 : 0;
      const bOther = b.value === "other" ? 1 : 0;
      return aOther - bOther || b.count - a.count || a.label.localeCompare(b.label);
    });
  } else if (group === "runes") {
    items = RUNE_FILTER_CHOICES.map((c) => ({
      value: c.id,
      label: c.label,
      count: counts.runes[c.id] ?? 0,
      selected: selectedSet.has(c.id),
      indent: c.indent,
      hint: c.hint,
    }));
  } else {
    items = MORE_FILTER_CHOICES.map((c) => ({
      value: c.id,
      label: c.label,
      count: counts.more[c.id] ?? 0,
      selected: selectedSet.has(c.id),
    }));
  }

  return (
    <>
      {items.map((item) => {
        const isZero = item.count === 0 && !item.selected;
        return (
          <label
            key={item.value}
            className={`filter-option${item.indent ? " is-indented" : ""}${isZero ? " is-zero" : ""}`}
          >
            <input
              type="checkbox"
              checked={item.selected}
              disabled={isZero}
              onChange={() => onToggle(group, item.value)}
            />
            <span className="filter-option-main">
              <span className="filter-option-label">{item.label}</span>
              {item.hint && (
                <>
                  {" "}
                  <span className="filter-option-hint">{item.hint}</span>
                </>
              )}
            </span>{" "}
            <em className="filter-option-count">{item.count.toLocaleString("en-US")}</em>
          </label>
        );
      })}
    </>
  );
}

export interface InscriptionsFilterRowProps {
  filters: Pick<InscriptionsFilterState, "regions" | "objects" | "materials" | "runes" | "more">;
  counts: FacetCountsResult;
  openMenuId: string | null;
  onOpenMenuChange: (id: string | null) => void;
  onToggle: (group: FacetGroupKey, value: string) => void;
}

export default function InscriptionsFilterRow({
  filters,
  counts,
  openMenuId,
  onOpenMenuChange,
  onToggle,
}: InscriptionsFilterRowProps) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [alignEnd, setAlignEnd] = useState(false);

  useEffect(() => {
    if (!openMenuId) return;
    const isFilterMenu = FILTER_GROUPS.some((g) => g.key === openMenuId);
    if (!isFilterMenu) return;

    const onPointerDown = (e: MouseEvent) => {
      if (rowRef.current && !rowRef.current.contains(e.target as Node)) {
        onOpenMenuChange(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        const key = openMenuId;
        onOpenMenuChange(null);
        triggerRefs.current[key]?.focus();
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenuId, onOpenMenuChange]);

  useEffect(() => {
    if (!openMenuId || !popoverRef.current) return;
    const rect = popoverRef.current.getBoundingClientRect();
    setAlignEnd(rect.right > window.innerWidth - 12);
    const first = popoverRef.current.querySelector<HTMLElement>(
      'input:not(:disabled), button:not(:disabled)',
    );
    first?.focus();
  }, [openMenuId]);

  const handlePopoverKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const panel = popoverRef.current;
    if (!panel) return;
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") {
      return;
    }
    const items = Array.from(
      panel.querySelectorAll<HTMLElement>('input:not(:disabled), button:not(:disabled)'),
    );
    if (items.length === 0) return;
    e.preventDefault();
    const cur = items.indexOf(document.activeElement as HTMLElement);
    let nextIdx = 0;
    if (e.key === "ArrowDown") nextIdx = cur < 0 ? 0 : (cur + 1) % items.length;
    else if (e.key === "ArrowUp") nextIdx = cur < 0 ? items.length - 1 : (cur - 1 + items.length) % items.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = items.length - 1;
    items[nextIdx]?.focus();
  };

  return (
    <div ref={rowRef} className="inscriptions-filter-row-groups" role="group" aria-label="Inscription filters">
      {FILTER_GROUPS.map((group) => {
        const selected = selectedForGroup(filters, group.key);
        const isOpen = openMenuId === group.key;
        const isActive = selected.length > 0;
        const label = getGroupTriggerText(group.key, group.label, selected, counts);
        return (
          <div
            key={group.key}
            className="filter-group"
            onBlur={(e) => {
              // Ignore null relatedTarget (e.g. Safari/clicking padding inside popover);
              // outside clicks are handled by the window mousedown listener.
              if (isOpen && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) {
                onOpenMenuChange(null);
              }
            }}
          >
            <button
              ref={(el) => {
                triggerRefs.current[group.key] = el;
              }}
              type="button"
              className={`filter-trigger${isOpen ? " is-open" : ""}${isActive ? " is-active" : ""}`}
              aria-expanded={isOpen}
              aria-haspopup="dialog"
              aria-label={isActive ? `${group.label}: ${label}` : group.label}
              onClick={() => {
                setAlignEnd(false);
                onOpenMenuChange(isOpen ? null : group.key);
              }}
              onKeyDown={(e) => {
                if ((e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") && !isOpen) {
                  e.preventDefault();
                  setAlignEnd(false);
                  onOpenMenuChange(group.key);
                }
              }}
            >
              <span className="filter-trigger-text">{label}</span>
              <span className="filter-trigger-chevron" aria-hidden="true">
                ▾
              </span>
            </button>

            {isOpen && (
              <div
                ref={popoverRef}
                role="dialog"
                aria-label={`${group.label} filter`}
                className={`filter-popover${alignEnd ? " is-align-end" : ""}`}
                onKeyDown={handlePopoverKeyDown}
              >
                <FilterGroupOptions
                  group={group.key}
                  selected={selected}
                  counts={counts}
                  onToggle={onToggle}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
