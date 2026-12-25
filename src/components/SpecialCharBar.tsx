import type { RefObject } from "react";

import { languageSettings } from "../lib/pairings";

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
  language: string;
  labelSuffix?: string;
}) {
  const settings = languageSettings(language);
  if (!settings || settings.specialChars.length === 0) return null;
  const label = `Insert ${settings.label} letter${labelSuffix}`;
  return (
    <div className="special-char-bar" role="group" aria-label={label}>
      <span className="special-char-label" aria-hidden="true">
        Letters:
      </span>
      <div className="special-char-list">
        {settings.specialChars.map((ch) => (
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
