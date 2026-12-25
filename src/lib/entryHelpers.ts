import type { CrossLinkInfo, DescendantNode, SenseItem } from "../wasm/pkg/web/types";
import { isOptionalLanguage } from "./pairings";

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

/** Entries linked from this one, by language and spelling (with and without marks). */
export function buildCrossLinkMap(crossLinks?: CrossLinkInfo[]): Map<string, string> {
  const map = new Map<string, string>();
  if (!crossLinks) return map;
  for (const link of crossLinks) {
    if (!isOptionalLanguage(link.language)) continue;
    const lower = `${link.language} ${link.lemma.toLowerCase()}`;
    if (!map.has(lower)) map.set(lower, link.entry_id);
    const folded = `${link.language} ${foldTerm(link.lemma)}`;
    if (!map.has(folded)) map.set(folded, link.entry_id);
  }
  return map;
}

export function resolveDescendantTargetId(
  node: Pick<DescendantNode, "lang" | "term" | "target_id">,
  linkMap: ReadonlyMap<string, string>,
): string | null {
  if (node.target_id) return node.target_id;
  return (
    linkMap.get(`${node.lang} ${node.term.toLowerCase()}`) ??
    linkMap.get(`${node.lang} ${foldTerm(node.term)}`) ??
    null
  );
}
