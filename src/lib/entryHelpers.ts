import type { CrossLinkInfo, DescendantNode, SenseItem } from "../wasm/pkg/web/types";
import { isOptionalLanguage } from "./pairings";

export const ZOEGA_TRUNCATE_LIMIT = 240;

export function isZoegaSense(sense: SenseItem): boolean {
  if (sense.tags.includes("zoega-1910")) return true;
  return (
    sense.glosses.length > 0 &&
    sense.glosses.every((g) => g.source.kind === "work" && g.source.work === "zoega-1910")
  );
}

export function truncateGloss(text: string, limit = ZOEGA_TRUNCATE_LIMIT): string {
  if (text.length <= limit) return text;
  const slice = text.slice(0, limit);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > limit * 0.6 ? slice.slice(0, lastSpace) : slice;
  return `${cut.trimEnd()}…`;
}

export function foldOldNorseTerm(term: string): string {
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
    const folded = crossLinkKey(link.language, foldOldNorseTerm(link.lemma));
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
    linkMap.get(crossLinkKey(node.lang, foldOldNorseTerm(term))) ??
    null
  );
}
