import type { EntryDetail, GlossItem } from "../wasm/pkg/web/types";
import { formatPosLabel } from "./format";
import { languageLabel } from "./pairings";

const GLOSS_LANGUAGE_NAMES: Readonly<Record<string, string>> = {
  de: "German",
  sv: "Swedish",
};

/** Name of the language of a meaning, or null for English. */
export function glossLanguageName(gloss: Pick<GlossItem, "lang">): string | null {
  if (!gloss.lang || gloss.lang === "en") return null;
  return GLOSS_LANGUAGE_NAMES[gloss.lang] ?? gloss.lang;
}

/** Text of a meaning; one that is not English starts with the name of its language. */
export function glossText(gloss: Pick<GlossItem, "lang" | "text">): string {
  const name = glossLanguageName(gloss);
  return name ? `${name}: ${gloss.text}` : gloss.text;
}

const ORIGIN_NOTE_RE = /^Proto-[A-Za-z-]+(?:\s+[A-Za-z-]+)*\s+\*[^“"]+(?:[“"]|$)/;

/** Returns true when a gloss is an etymological origin note rather than the word's own meaning. */
export function isOriginNoteGloss(text: string): boolean {
  return ORIGIN_NOTE_RE.test(text.trim());
}

/**
 * Gloss items representing the word's own meaning: non-origin-note English glosses
 * first, otherwise non-origin-note non-English glosses (for example, German).
 */
export function ownGlossItems(entry: Pick<EntryDetail, "senses">): GlossItem[] {
  const usable = entry.senses
    .flatMap((s) => s.glosses)
    .filter((g) => g.text.trim().length > 0 && !isOriginNoteGloss(g.text));
  const english = usable.filter((g) => glossLanguageName(g) === null);
  return english.length > 0 ? english : usable;
}

/** The first English meaning of an entry, or its first meaning when none is English. */
export function primaryGloss(entry: Pick<EntryDetail, "senses">): string {
  const all = entry.senses.flatMap((s) => s.glosses);
  const best = all.find((g) => glossLanguageName(g) === null) ?? all[0];
  return best ? glossText(best) : "";
}

/** The first own meaning (skipping origin notes), or empty string when none exists. */
export function primaryMeaningGloss(entry: Pick<EntryDetail, "senses">): string {
  const best = ownGlossItems(entry)[0];
  return best ? glossText(best) : "";
}

/** Language and part of speech label used when a word has no own meaning to display. */
export function languagePosFallback(
  language?: string | null,
  pos?: string | null,
  lemma?: string | null,
): string {
  const lang = language ? languageLabel(language) : "";
  const posLabel = pos ? (formatPosLabel(pos, lemma) ?? "") : "";
  return [lang, posLabel].filter(Boolean).join(" ");
}

/** The first own meaning (skipping origin notes), or language and part of speech when none exists. */
export function primaryMeaningOrFallback(
  entry: Pick<EntryDetail, "senses"> & Partial<Pick<EntryDetail, "language" | "pos" | "lemma">>,
): string {
  const meaning = primaryMeaningGloss(entry);
  if (meaning) return meaning;
  return languagePosFallback(entry.language, entry.pos, entry.lemma);
}
