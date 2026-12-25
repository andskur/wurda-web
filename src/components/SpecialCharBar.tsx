import type { RefObject } from "react";

import { languageLabel, type OptionalLanguage } from "../lib/pairings";

// Letters that are hard to type, by language. The search also finds words without them.
export const SPECIAL_CHARS: Readonly<Record<OptionalLanguage, readonly string[]>> = {
  non: ["þ", "ð", "æ", "ø", "œ", "ǫ", "á", "é", "í", "ó", "ú", "ý"],
  ang: ["þ", "ð", "æ", "ǣ", "ā", "ē", "ī", "ō", "ū", "ȳ", "ċ", "ġ"],
};

export function insertCharAtCaret(
  input: HTMLInputElement | HTMLTextAreaElement | null,
  char: string,
  currentValue: string,
  onChange: (next: string) => void,
): void {
  if (!input) {
    onChange(currentValue + char);
    return;
  }
  const start = input.selectionStart ?? currentValue.length;
  const end = input.selectionEnd ?? currentValue.length;
  const next = currentValue.slice(0, start) + char + currentValue.slice(end);
  onChange(next);
  requestAnimationFrame(() => {
    input.focus();
    const caret = start + char.length;
    try {
      input.setSelectionRange(caret, caret);
    } catch {
      // Some input types may not support setSelectionRange.
    }
  });
}

export function SpecialCharBar({
  inputRef,
  value,
  onChange,
  language,
  labelSuffix = "",
}: {
  inputRef: RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  value: string;
  onChange: (next: string) => void;
  language: OptionalLanguage;
  /** Added to the accessible name, for example " into search". */
  labelSuffix?: string;
}) {
  const label = `Insert ${languageLabel(language)} letter${labelSuffix}`;
  return (
    <div className="special-char-bar" role="group" aria-label={label}>
      <span className="special-char-label" aria-hidden="true">
        Letters:
      </span>
      <div className="special-char-list">
        {SPECIAL_CHARS[language].map((ch) => (
          <button
            key={ch}
            type="button"
            className="special-char-btn"
            aria-label={`Insert ${ch}`}
            title={`Insert ${ch}`}
            onClick={() => insertCharAtCaret(inputRef.current, ch, value, onChange)}
          >
            {ch}
          </button>
        ))}
      </div>
    </div>
  );
}
