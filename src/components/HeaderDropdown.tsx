import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";

import "../styles/dropdown.css";

export interface DropdownOption {
  value: string;
  label: string;
  description?: string;
  meta?: string;
  disabled?: boolean;
}

export interface HeaderDropdownProps {
  id?: string;
  label: string;
  ariaLabel?: string;
  triggerText: string;
  triggerMeta?: string;
  options: readonly DropdownOption[];
  value: string;
  onSelect: (value: string) => void;
  className?: string;
  align?: "start" | "end";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function findNextEnabledIndex(
  options: readonly DropdownOption[],
  startIndex: number,
  delta: 1 | -1,
): number {
  const len = options.length;
  if (len === 0) return -1;
  for (let step = 1; step <= len; step += 1) {
    const idx = (startIndex + delta * step + len * 2) % len;
    if (!options[idx]?.disabled) return idx;
  }
  return -1;
}

function findFirstEnabledIndex(options: readonly DropdownOption[]): number {
  return options.findIndex((o) => !o.disabled);
}

function findLastEnabledIndex(options: readonly DropdownOption[]): number {
  for (let i = options.length - 1; i >= 0; i -= 1) {
    if (!options[i]?.disabled) return i;
  }
  return -1;
}

export function HeaderDropdown({
  id,
  label,
  ariaLabel,
  triggerText,
  triggerMeta,
  options,
  value,
  onSelect,
  className,
  align = "start",
  open: controlledOpen,
  onOpenChange,
}: HeaderDropdownProps) {
  const generatedId = useId();
  const baseId = id ?? generatedId;
  const listboxId = `${baseId}-listbox`;
  const headingId = `${baseId}-heading`;

  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) setInternalOpen(next);
      onOpenChange?.(next);
    },
    [controlledOpen, onOpenChange],
  );
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const shouldRestoreFocusRef = useRef(false);

  const selectedIndex = useMemo(
    () => options.findIndex((o) => o.value === value),
    [options, value],
  );

  const openMenu = useCallback(
    (initialMode: "selected" | "first" | "last" = "selected") => {
      let nextIdx: number;
      if (initialMode === "first") {
        nextIdx = findFirstEnabledIndex(options);
      } else if (initialMode === "last") {
        nextIdx = findLastEnabledIndex(options);
      } else if (selectedIndex >= 0 && !options[selectedIndex]?.disabled) {
        nextIdx = selectedIndex;
      } else {
        nextIdx = findFirstEnabledIndex(options);
      }
      setActiveIndex(nextIdx);
      setOpen(true);
    },
    [options, selectedIndex, setOpen],
  );

  const closeMenu = useCallback(
    (restoreFocus = false) => {
      shouldRestoreFocusRef.current = restoreFocus;
      setOpen(false);
    },
    [setOpen],
  );

  // Move focus to the active option when the menu opens or activeIndex changes via keyboard.
  useEffect(() => {
    if (open) {
      if (activeIndex >= 0) {
        optionRefs.current[activeIndex]?.focus();
      }
    } else if (shouldRestoreFocusRef.current) {
      shouldRestoreFocusRef.current = false;
      triggerRef.current?.focus();
    }
  }, [open, activeIndex]);

  // Close on click outside or Escape anywhere while open.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        closeMenu(false);
      }
    };
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown, { passive: true });
    document.addEventListener("keydown", onWindowKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onWindowKeyDown);
    };
  }, [open, closeMenu]);

  function handleTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) openMenu("selected");
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) openMenu("last");
    } else if (event.key === "Home") {
      event.preventDefault();
      if (!open) openMenu("first");
    } else if (event.key === "End") {
      event.preventDefault();
      if (!open) openMenu("last");
    }
  }

  function handleOptionKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, idx: number) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = findNextEnabledIndex(options, idx, 1);
      if (next >= 0) setActiveIndex(next);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const prev = findNextEnabledIndex(options, idx, -1);
      if (prev >= 0) setActiveIndex(prev);
    } else if (event.key === "Home") {
      event.preventDefault();
      const first = findFirstEnabledIndex(options);
      if (first >= 0) setActiveIndex(first);
    } else if (event.key === "End") {
      event.preventDefault();
      const last = findLastEnabledIndex(options);
      if (last >= 0) setActiveIndex(last);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const opt = options[idx];
      if (opt && !opt.disabled) {
        onSelect(opt.value);
        closeMenu(true);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeMenu(true);
    } else if (event.key === "Tab") {
      closeMenu(false);
    }
  }

  return (
    <div
      ref={containerRef}
      className={className ? `header-dropdown ${className}` : "header-dropdown"}
    >
      <button
        ref={triggerRef}
        id={baseId}
        type="button"
        className={
          open
            ? "header-dropdown-trigger header-dropdown-trigger-open"
            : "header-dropdown-trigger"
        }
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel ?? `${label}: ${triggerText}`}
        onClick={() => (open ? closeMenu(false) : openMenu("selected"))}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="header-dropdown-trigger-text">{triggerText}</span>
        {triggerMeta && <span className="header-dropdown-trigger-meta">{triggerMeta}</span>}
        <svg
          className="header-dropdown-chevron"
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M4 6l4 4 4-4"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && (
        <>
          <div
            className="header-dropdown-backdrop"
            aria-hidden="true"
            onClick={() => closeMenu(false)}
          />
          <div
            className={
              align === "end"
                ? "header-dropdown-panel header-dropdown-panel-end"
                : "header-dropdown-panel"
            }
          >
            <div className="header-dropdown-sheet-head">
              <span id={headingId} className="header-dropdown-sheet-title">
                {label}
              </span>
              <button
                type="button"
                className="header-dropdown-sheet-close"
                aria-label={`Close ${label} menu`}
                onClick={() => closeMenu(true)}
              >
                Close
              </button>
            </div>
            <div
              id={listboxId}
              role="listbox"
              aria-label={label}
              className="header-dropdown-list"
            >
              {options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={opt.value}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={opt.disabled ? "true" : undefined}
                    disabled={opt.disabled}
                    tabIndex={isActive ? 0 : -1}
                    className={[
                      "header-dropdown-option",
                      isSelected ? "header-dropdown-option-selected" : "",
                      opt.disabled ? "header-dropdown-option-disabled" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => {
                      if (opt.disabled) return;
                      onSelect(opt.value);
                      closeMenu(true);
                    }}
                    onKeyDown={(e) => handleOptionKeyDown(e, idx)}
                    onMouseEnter={() => {
                      if (!opt.disabled) setActiveIndex(idx);
                    }}
                  >
                    <span className="header-dropdown-option-main">
                      <span className="header-dropdown-option-label">
                        {isSelected && (
                          <span className="header-dropdown-check" aria-hidden="true">
                            ✓
                          </span>
                        )}
                        {opt.label}
                      </span>
                      {opt.description && (
                        <span className="header-dropdown-option-desc">{opt.description}</span>
                      )}
                    </span>
                    {opt.meta && (
                      <span className="header-dropdown-option-meta">{opt.meta}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
