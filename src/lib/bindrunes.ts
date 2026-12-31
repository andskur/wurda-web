import type { BindruneCombination } from "../wasm/pkg/web/types";

export const ZWJ = "\u200D";

export interface BindruneTextRun {
  kind: "text" | "bindrune";
  text: string;
}

export interface BindruneNote {
  drawn: boolean;
  sign: string;
  heading: string;
  body: string;
}

const BINDRUNE_RE = /[\u16A0-\u16EA](?:\u200D[\u16A0-\u16EA])+/g;

function isRuneCodeUnit(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return code >= 0x16a0 && code <= 0x16ea;
}

/**
 * Splits rune text into plain text runs and maximal contiguous bindrune runs
 * (2+ Unicode Runic letters joined by U+200D).
 * Never splits a bindrune across runs.
 */
export function splitBindruneRuns(text: string): BindruneTextRun[] {
  if (!text.includes(ZWJ)) {
    return [{ kind: "text", text }];
  }

  const runs: BindruneTextRun[] = [];
  let cursor = 0;

  for (const match of text.matchAll(BINDRUNE_RE)) {
    const idx = match.index ?? 0;
    const raw = match[0];
    if (idx > cursor) {
      runs.push({ kind: "text", text: text.slice(cursor, idx) });
    }
    runs.push({ kind: "bindrune", text: raw });
    cursor = idx + raw.length;
  }

  if (cursor < text.length) {
    runs.push({ kind: "text", text: text.slice(cursor) });
  }
  return runs.length > 0 ? runs : [{ kind: "text", text }];
}

/** Returns true if the text contains a rune-ZWJ-rune bindrune sequence. */
export function hasBindrune(text: string | null | undefined): boolean {
  if (!text || !text.includes(ZWJ)) return false;
  for (let i = 1; i < text.length - 1; i += 1) {
    if (text[i] === ZWJ && isRuneCodeUnit(text[i - 1]) && isRuneCodeUnit(text[i + 1])) {
      return true;
    }
  }
  return false;
}

/** Removes all U+200D joiners from a string. */
export function stripZwj(text: string): string {
  return text.replace(/\u200D/g, "");
}

function formatEnglishList(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/**
 * Formats the accessible note shown when a user clicks or taps a bindrune on a find.
 */
export function formatBindruneNote(
  raw: string,
  combinations: ReadonlyArray<BindruneCombination> | null | undefined,
): BindruneNote {
  const runesParts = raw.split(ZWJ).filter(Boolean);
  const plainKey = runesParts.join("");
  const combo = combinations?.find((c) => c.runes === plainKey);

  if (combo?.drawn) {
    const letters = Array.from(combo.letters);
    const runesJoined = runesParts.join(" + ");
    const lettersJoined = formatEnglishList(letters);
    return {
      drawn: true,
      sign: raw,
      heading: "Bindrune",
      body: `${runesJoined}, ${lettersJoined} on one stave`,
    };
  }

  return {
    drawn: false,
    sign: raw,
    heading: "Bindrune",
    body: "The carver joined these runes. Our font has no shape for them yet.",
  };
}
