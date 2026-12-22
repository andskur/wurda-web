import type { EntryDetail, ScriptLetter, ScriptSummary } from "../wasm/pkg/web/types";

export const NO_RUNE_NAME_TEXT = "no entry names it";

const RUNE_NAME_GLOSS_RE = /name of the rune\s+([\u16A0-\u16FF][\u16A0-\u16FF,\s]*)/i;
const RUNIC_CHAR_RE = /[\u16A0-\u16FF]/g;

/**
 * Orders a script's letters using its Kylver stone (G 88) row order when
 * available, filtering to letters that carry a Unicode glyph character.
 */
export function orderRunesByKylver(script: ScriptSummary | undefined): ScriptLetter[] {
  if (!script) return [];
  const withChar = script.letters.filter((l) => Boolean(l.char));
  const kylver = script.row_orders.kylver;
  if (!kylver || kylver.length === 0) {
    return withChar;
  }

  const byId = new Map<string, ScriptLetter>(withChar.map((l) => [l.id, l]));
  const ordered: ScriptLetter[] = [];
  const seen = new Set<string>();
  for (const id of kylver) {
    const letter = byId.get(id);
    if (letter && !seen.has(id)) {
      seen.add(id);
      ordered.push(letter);
    }
  }
  for (const letter of withChar) {
    if (!seen.has(letter.id)) {
      ordered.push(letter);
    }
  }
  return ordered;
}

/**
 * Extracts rune-character to lexicon-entry mappings exclusively from entries
 * whose gloss explicitly says "name of the rune <glyph>". Never invents names
 * for runes without such an entry (for example ᚢ, ᚲ, and ᛈ).
 */
export function extractRuneNameMap(entries: readonly EntryDetail[]): Map<string, EntryDetail[]> {
  const byRune = new Map<string, Map<string, EntryDetail>>();

  for (const entry of entries) {
    const matchedRunes = new Set<string>();
    for (const sense of entry.senses) {
      for (const gloss of sense.glosses) {
        const match = RUNE_NAME_GLOSS_RE.exec(gloss.text);
        if (!match?.[1]) continue;
        const glyphs = match[1].match(RUNIC_CHAR_RE);
        if (!glyphs) continue;
        for (const glyph of glyphs) {
          matchedRunes.add(glyph);
        }
      }
    }

    for (const glyph of matchedRunes) {
      let bucket = byRune.get(glyph);
      if (!bucket) {
        bucket = new Map<string, EntryDetail>();
        byRune.set(glyph, bucket);
      }
      if (!bucket.has(entry.id)) {
        bucket.set(entry.id, entry);
      }
    }
  }

  const out = new Map<string, EntryDetail[]>();
  for (const [glyph, bucket] of byRune.entries()) {
    const list = Array.from(bucket.values()).sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
    out.set(glyph, list);
  }
  return out;
}
