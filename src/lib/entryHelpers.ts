import type {
  CrossLinkInfo,
  DescendantNode,
  InscriptionSourceInfo,
  SenseItem,
} from "../wasm/pkg/web/types";
import { isOptionalLanguage, languageSettings } from "./pairings";

export const LONG_GLOSS_LIMIT = 240;

/** A printed dictionary whose senses stand in their own section below those of Wiktionary. */
export interface PrintedDictionary {
  work: string;
  label: string;
  note: string;
}

export const PRINTED_DICTIONARIES: readonly PrintedDictionary[] = [
  {
    work: "zoega-1910",
    label: "Zoëga (1910)",
    note: "A Concise Dictionary of Old Icelandic (public domain)",
  },
  {
    work: "clark-hall-1916",
    label: "Clark Hall (1916)",
    note: "A Concise Anglo-Saxon Dictionary, second edition (public domain)",
  },
  {
    work: "richthofen-1840",
    label: "Richthofen (1840)",
    note: "Altfriesisches Wörterbuch (public domain), with meanings in German",
  },
];

export function isSenseFromWork(sense: SenseItem, work: string): boolean {
  if (sense.tags.includes(work)) return true;
  return (
    sense.glosses.length > 0 &&
    sense.glosses.every((g) => g.source.kind === "work" && g.source.work === work)
  );
}

export function printedDictionaryOf(sense: SenseItem): PrintedDictionary | null {
  return PRINTED_DICTIONARIES.find((d) => isSenseFromWork(sense, d.work)) ?? null;
}

export function truncateGloss(text: string, limit = LONG_GLOSS_LIMIT): string {
  if (text.length <= limit) return text;
  const slice = text.slice(0, limit);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > limit * 0.6 ? slice.slice(0, lastSpace) : slice;
  return `${cut.trimEnd()}…`;
}

export function foldTerm(term: string): string {
  return term
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^\*/, "")
    .toLowerCase()
    .replace(/þ/g, "th")
    .replace(/ð/g, "d")
    .replace(/æ/g, "ae")
    .replace(/ǫ/g, "o");
}

function crossLinkKey(language: string, term: string): string {
  return `${language}\0${term}`;
}

/** Entries of the other dictionaries by language and spelling, for the family tree. */
export function buildCrossLinkMap(crossLinks?: CrossLinkInfo[]): Map<string, string> {
  const map = new Map<string, string>();
  if (!crossLinks) return map;
  for (const link of crossLinks) {
    if (!isOptionalLanguage(link.language)) continue;
    const lower = crossLinkKey(link.language, link.lemma.toLowerCase());
    if (!map.has(lower)) map.set(lower, link.entry_id);
    const folded = crossLinkKey(link.language, foldTerm(link.lemma));
    if (!map.has(folded)) map.set(folded, link.entry_id);
  }
  return map;
}

export function resolveDescendantTargetId(
  node: Pick<DescendantNode, "lang" | "term" | "target_id"> & { roman?: string | null },
  linkMap: ReadonlyMap<string, string>,
): string | null {
  if (node.target_id) return node.target_id;
  // The tree gives Gothic in Gothic letters with its Latin spelling beside it.
  const term = node.roman ?? node.term;
  return (
    linkMap.get(crossLinkKey(node.lang, term.toLowerCase())) ??
    linkMap.get(crossLinkKey(node.lang, foldTerm(term))) ??
    null
  );
}

/**
 * The databases to credit for the carvings of a word: those of the listed inscriptions, or, when
 * only counts came with the word, those of every open pack that links to its language.
 */
export function carvedOnSources(
  entry: { language: string; attestations?: readonly { source?: InscriptionSourceInfo }[] | null },
  packs: readonly { corpus_id?: string; source: InscriptionSourceInfo }[],
): InscriptionSourceInfo[] {
  const listed = (entry.attestations ?? []).flatMap((att) => (att.source ? [att.source] : []));
  if (listed.length > 0) return listed;
  const carvedIn = languageSettings(entry.language)?.carvedIn ?? [];
  return packs
    .filter((pack) => carvedIn.includes(pack.corpus_id ?? "scandinavia"))
    .map((pack) => pack.source);
}
