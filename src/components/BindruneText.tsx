import { useEffect, useId, useRef, type RefObject } from "react";
import { Link } from "react-router-dom";

import { formatBindruneNote, splitBindruneRuns } from "../lib/bindrunes";
import type { BindruneCombination } from "../wasm/pkg/web/types";

export interface ActiveBindruneSelection {
  id: string;
  raw: string;
}

/**
 * Renders rune text where each bindrune (2+ runes joined by U+200D) is an inline
 * keyboard- and screen-reader-accessible span[role="button"] so browsers never
 * insert a line break inside a word around the bindrune.
 */
export function BindruneRuns({
  text,
  keyPrefix,
  activeId,
  noteId,
  onSelect,
  triggerRefs,
  linkedClass,
}: {
  text: string;
  keyPrefix: string;
  activeId: string | null;
  noteId: string;
  onSelect: (selection: ActiveBindruneSelection) => void;
  triggerRefs?: RefObject<Map<string, HTMLElement>>;
  linkedClass?: boolean;
}) {
  const runs = splitBindruneRuns(text);
  return (
    <>
      {runs.map((run, idx) => {
        if (run.kind === "text") {
          return <span key={`${keyPrefix}-t-${idx}`}>{run.text}</span>;
        }
        const id = `${keyPrefix}-b-${idx}`;
        const isActive = activeId === id;
        const classes = [
          "bindrune-trigger",
          linkedClass ? "bindrune-trigger-linked" : "",
          isActive ? "bindrune-trigger-active" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <span
            key={id}
            ref={(el) => {
              if (!triggerRefs) return;
              if (el) {
                triggerRefs.current.set(id, el);
              } else {
                triggerRefs.current.delete(id);
              }
            }}
            role="button"
            tabIndex={0}
            className={classes}
            aria-expanded={isActive}
            aria-controls={isActive ? noteId : undefined}
            aria-label={`Bindrune ${run.text}`}
            onClick={() => onSelect({ id, raw: run.text })}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect({ id, raw: run.text });
              }
            }}
          >
            {run.text}
          </span>
        );
      })}
    </>
  );
}

/**
 * Renders a linked rune token segment without nesting interactive elements.
 * If the token has no bindrune, renders a single `<Link className="inscription-token-link">`.
 * If it contains bindrunes, renders sibling `<Link>` and inline `<span role="button">`
 * chunks inside a group span so browsers never break lines inside a word.
 */
export function LinkedRuneSegment({
  text,
  to,
  title,
  keyPrefix,
  activeId,
  noteId,
  onSelect,
  triggerRefs,
}: {
  text: string;
  to: string;
  title: string;
  keyPrefix: string;
  activeId: string | null;
  noteId: string;
  onSelect: (selection: ActiveBindruneSelection) => void;
  triggerRefs?: RefObject<Map<string, HTMLElement>>;
}) {
  const runs = splitBindruneRuns(text);
  const hasBindrune = runs.some((r) => r.kind === "bindrune");
  if (!hasBindrune) {
    return (
      <Link to={to} className="inscription-token-link" title={title}>
        {text}
      </Link>
    );
  }
  return (
    <span className="inscription-token-link-group" title={title}>
      {runs.map((run, idx) => {
        if (run.kind === "text") {
          return (
            <Link
              key={`${keyPrefix}-l-${idx}`}
              to={to}
              className="inscription-token-link inscription-token-link-part"
              title={title}
            >
              {run.text}
            </Link>
          );
        }
        const id = `${keyPrefix}-lb-${idx}`;
        const isActive = activeId === id;
        const classes = [
          "bindrune-trigger",
          "bindrune-trigger-linked",
          isActive ? "bindrune-trigger-active" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <span
            key={id}
            ref={(el) => {
              if (!triggerRefs) return;
              if (el) {
                triggerRefs.current.set(id, el);
              } else {
                triggerRefs.current.delete(id);
              }
            }}
            role="button"
            tabIndex={0}
            className={classes}
            aria-expanded={isActive}
            aria-controls={isActive ? noteId : undefined}
            aria-label={`Bindrune ${run.text}`}
            onClick={() => onSelect({ id, raw: run.text })}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect({ id, raw: run.text });
              }
            }}
          >
            {run.text}
          </span>
        );
      })}
    </span>
  );
}

/**
 * Accessible note panel describing the selected bindrune on an inscription find.
 */
export function BindruneNoteCard({
  id,
  raw,
  combinations,
  onClose,
}: {
  id: string;
  raw: string;
  combinations: ReadonlyArray<BindruneCombination> | null | undefined;
  onClose: () => void;
}) {
  const note = formatBindruneNote(raw, combinations);
  const headingId = useId();
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    cardRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [raw]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      id={id}
      ref={cardRef}
      className="bindrune-note-card"
      role="region"
      aria-labelledby={headingId}
    >
      <div className="bindrune-note-glyph" aria-hidden="true">
        {note.sign}
      </div>
      <div className="bindrune-note-copy">
        <div id={headingId} className="bindrune-note-title">
          {note.heading}
        </div>
        <p className="bindrune-note-body">{note.body}</p>
      </div>
      <button
        type="button"
        className="bindrune-note-close"
        aria-label="Close bindrune note"
        onClick={onClose}
      >
        ×
      </button>
    </div>
  );
}
