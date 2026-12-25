import type { CrossLinkInfo, DescendantNode, SenseItem } from "../wasm/pkg/web/types";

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

/** Spelling of a term without marks and special letters, for comparing it with a headword. */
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

/** Entry IDs of the cross links by language and term, for the descendants of a word. */
export function buildCrossLinkMap(crossLinks?: CrossLinkInfo[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const link of crossLinks ?? []) {
    for (const term of [link.lemma.toLowerCase(), foldTerm(link.lemma)]) {
      const key = `${link.language}\0${term}`;
      if (!map.has(key)) map.set(key, link.entry_id);
    }
  }
  return map;
}

export function resolveDescendantTargetId(
  node: Pick<DescendantNode, "lang" | "term" | "target_id">,
  linkMap: ReadonlyMap<string, string>,
): string | null {
  if (node.target_id) return node.target_id;
  return (
    linkMap.get(`${node.lang}\0${node.term.toLowerCase()}`) ??
    linkMap.get(`${node.lang}\0${foldTerm(node.term)}`) ??
    null
  );
}
