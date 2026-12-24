import type { RefObject } from "react";

export const OLD_NORSE_SPECIAL_CHARS = [
  "þ",
  "ð",
  "æ",
  "ø",
  "œ",
  "ǫ",
  "á",
  "é",
  "í",
  "ó",
  "ú",
  "ý",
] as const;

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
  label = "Insert Old Norse letter",
}: {
  inputRef: RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  value: string;
  onChange: (next: string) => void;
  label?: string;
}) {
  return (
    <div className="special-char-bar" role="group" aria-label={label}>
      <span className="special-char-label" aria-hidden="true">
        Letters:
      </span>
      <div className="special-char-list">
        {OLD_NORSE_SPECIAL_CHARS.map((ch) => (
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
