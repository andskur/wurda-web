import type { EntryDetail, GlossItem } from "../wasm/pkg/web/types";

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

/** The first English meaning of an entry, or its first meaning when none is English. */
export function primaryGloss(entry: Pick<EntryDetail, "senses">): string {
  const all = entry.senses.flatMap((s) => s.glosses);
  const best = all.find((g) => glossLanguageName(g) === null) ?? all[0];
  return best ? glossText(best) : "";
}
