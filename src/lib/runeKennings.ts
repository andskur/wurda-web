import type { LoreKenning, LoreWork, RuneBlock } from "../wasm/pkg/web/types";
import { inscriptionHref } from "./inscriptionsFormat";
import { poemHref } from "./runeRoutes";

export type KenningSourceLink =
  | { kind: "poem"; poemId: string; stanzaId: string; label: string; href: string }
  | { kind: "inscription"; id: string; label: string; href: string }
  | { kind: "manuscript"; url: string; label: string };

export interface PresentedKenningRow {
  id: string;
  phrase: string;
  meaning: string | null;
  kind: string;
  sourceKind: string;
  manuscript: string | null;
  sources: KenningSourceLink[];
  variants: PresentedKenningRow[];
}

export interface RuneKenningsPresentation {
  isElderOnlyRelated: boolean;
  kenningRows: PresentedKenningRow[];
  descriptionRows: PresentedKenningRow[];
  manuscriptRows: PresentedKenningRow[];
  totalManuscriptCount: number;
  isEmpty: boolean;
  hasPoemOrInscriptionRows: boolean;
}

export const LATER_MANUSCRIPTS_SUBTITLE =
  "From Icelandic manuscripts of the 17th to 19th century, long after the Viking Age.";
export const ELDER_LATER_FORMS_SUBTITLE = "About the later forms of this rune";

const POEM_ORDER = [
  "icelandic",
  "norwegian",
  "swedish",
  "old-english",
  "abecedarium-nordmannicum",
];

export function isNordicId(id: string): boolean {
  return id.startsWith("yf-") || id.startsWith("med.");
}

export function isNordicScript(scriptId: string): boolean {
  return scriptId.startsWith("younger-futhark") || scriptId === "medieval-runes";
}

export function isVariantId(id: string): boolean {
  return id.includes(".var.");
}

export function variantParentId(id: string): string | null {
  const idx = id.indexOf(".var.");
  return idx >= 0 ? id.slice(0, idx) : null;
}

export function poemIdFromStanzaId(stanzaId: string): string {
  const dot = stanzaId.indexOf(".");
  return dot >= 0 ? stanzaId.slice(0, dot) : stanzaId;
}

export function shortPoemLabel(poemId: string): string {
  switch (poemId) {
    case "icelandic":
      return "Icelandic";
    case "norwegian":
      return "Norwegian";
    case "swedish":
      return "Swedish";
    case "old-english":
      return "Old English";
    case "abecedarium-nordmannicum":
      return "Abecedarium";
    default:
      return poemId;
  }
}

export function sameRuneIds(
  letterId: string,
  blocksById: Readonly<Record<string, RuneBlock>>,
): Set<string> {
  const adjacency = new Map<string, Set<string>>();
  const addEdge = (a: string, b: string) => {
    let sa = adjacency.get(a);
    if (!sa) {
      sa = new Set();
      adjacency.set(a, sa);
    }
    sa.add(b);
    let sb = adjacency.get(b);
    if (!sb) {
      sb = new Set();
      adjacency.set(b, sb);
    }
    sb.add(a);
  };

  for (const [id, blk] of Object.entries(blocksById)) {
    for (const rel of blk.related_runes) {
      if (rel.kind === "same") {
        addEdge(id, rel.letter_id);
      }
    }
  }

  const visited = new Set<string>([letterId]);
  const queue: string[] = [letterId];
  let idx = 0;
  while (idx < queue.length) {
    const cur = queue[idx++];
    for (const next of adjacency.get(cur) ?? []) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return visited;
}

function normKey(s: string): string {
  return s.trim().toLowerCase();
}

function sourceLinkKey(s: KenningSourceLink): string {
  if (s.kind === "poem") return `poem:${s.poemId}:${s.stanzaId}:${s.label}`;
  if (s.kind === "inscription") return `ins:${s.id}:${s.label}`;
  return `ms:${s.url}:${s.label}`;
}

function sourceLinkFor(
  k: LoreKenning,
  worksById: Readonly<Record<string, LoreWork>>,
): KenningSourceLink | null {
  if (k.source_kind === "manuscript") {
    const ms = k.manuscript?.trim();
    const firstWork = k.sources.map((s) => worksById[s.work_id]).find(Boolean);
    const label = ms || firstWork?.title || "Manuscript";
    const url = k.sources.map((s) => worksById[s.work_id]?.url).find(Boolean) ?? "";
    return { kind: "manuscript", url, label };
  }
  if (k.source_kind === "inscription" && k.inscription_id) {
    const label = k.inscription_signum || k.inscription_id.toUpperCase();
    return {
      kind: "inscription",
      id: k.inscription_id,
      label,
      href: inscriptionHref(k.inscription_id),
    };
  }
  if (k.stanza_id) {
    const pid = poemIdFromStanzaId(k.stanza_id);
    return {
      kind: "poem",
      poemId: pid,
      stanzaId: k.stanza_id,
      label: shortPoemLabel(pid),
      href: poemHref(pid, k.stanza_id),
    };
  }
  return null;
}

function poemRank(k: LoreKenning): number {
  if (k.source_kind === "inscription") return 50;
  if (!k.stanza_id) return 99;
  const pid = poemIdFromStanzaId(k.stanza_id);
  const idx = POEM_ORDER.indexOf(pid);
  return idx >= 0 ? idx : 40;
}

function compareNatural(a: string, b: string): number {
  return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
}

function groupRows(
  subset: readonly LoreKenning[],
  variantsByParent: ReadonlyMap<string, LoreKenning[]>,
  worksById: Readonly<Record<string, LoreWork>>,
): PresentedKenningRow[] {
  const order: string[] = [];
  const byPhrase = new Map<
    string,
    {
      first: LoreKenning;
      sources: KenningSourceLink[];
      sourceIds: Set<string>;
      variants: LoreKenning[];
    }
  >();

  for (const k of subset) {
    const key = normKey(k.normalised);
    const src = sourceLinkFor(k, worksById);
    const vars = variantsByParent.get(k.id) ?? [];
    const existing = byPhrase.get(key);
    if (existing) {
      if (src) {
        const sk = sourceLinkKey(src);
        if (!existing.sourceIds.has(sk)) {
          existing.sourceIds.add(sk);
          existing.sources.push(src);
        }
      }
      existing.variants.push(...vars);
    } else {
      const sourceIds = new Set<string>();
      const sources: KenningSourceLink[] = [];
      if (src) {
        sourceIds.add(sourceLinkKey(src));
        sources.push(src);
      }
      byPhrase.set(key, { first: k, sources, sourceIds, variants: [...vars] });
      order.push(key);
    }
  }

  return order.map((key) => {
    const entry = byPhrase.get(key)!;
    const seenVar = new Set<string>();
    const variants: PresentedKenningRow[] = entry.variants
      .filter((v) => {
        if (seenVar.has(v.id)) return false;
        seenVar.add(v.id);
        return true;
      })
      .sort((a, b) => compareNatural(a.id, b.id))
      .map((v) => {
        const vSrc = sourceLinkFor(v, worksById);
        return {
          id: v.id,
          phrase: v.normalised,
          meaning: v.translations.en?.literal ?? null,
          kind: v.kind,
          sourceKind: v.source_kind,
          manuscript: v.manuscript,
          sources: vSrc ? [vSrc] : [],
          variants: [],
        };
      });
    return {
      id: entry.first.id,
      phrase: entry.first.normalised,
      meaning: entry.first.translations.en?.literal ?? null,
      kind: entry.first.kind,
      sourceKind: entry.first.source_kind,
      manuscript: entry.first.manuscript,
      sources: entry.sources,
      variants,
    };
  });
}

function buildManuscriptRows(
  items: readonly LoreKenning[],
  worksById: Readonly<Record<string, LoreWork>>,
): PresentedKenningRow[] {
  const sorted = [...items].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "kenning" ? -1 : 1;
    return compareNatural(a.id, b.id);
  });
  const order: string[] = [];
  const byPhrase = new Map<
    string,
    { first: LoreKenning; sources: KenningSourceLink[]; sourceIds: Set<string> }
  >();

  for (const k of sorted) {
    const key = normKey(k.normalised);
    const src = sourceLinkFor(k, worksById);
    const existing = byPhrase.get(key);
    if (existing) {
      if (src) {
        const sk = sourceLinkKey(src);
        if (!existing.sourceIds.has(sk)) {
          existing.sourceIds.add(sk);
          existing.sources.push(src);
        }
      }
    } else {
      const sourceIds = new Set<string>();
      const sources: KenningSourceLink[] = [];
      if (src) {
        sourceIds.add(sourceLinkKey(src));
        sources.push(src);
      }
      byPhrase.set(key, { first: k, sources, sourceIds });
      order.push(key);
    }
  }

  return order.map((key) => {
    const entry = byPhrase.get(key)!;
    return {
      id: entry.first.id,
      phrase: entry.first.normalised,
      meaning: entry.first.translations.en?.literal ?? null,
      kind: entry.first.kind,
      sourceKind: entry.first.source_kind,
      manuscript: entry.first.manuscript,
      sources: entry.sources,
      variants: [],
    };
  });
}

export function presentRuneKennings(
  block: RuneBlock,
  blocksById: Readonly<Record<string, RuneBlock>>,
  kenningsByLetterId: Readonly<Record<string, readonly LoreKenning[]>>,
  worksById: Readonly<Record<string, LoreWork>>,
): RuneKenningsPresentation {
  const isElder = block.script_id === "elder-futhark";
  const isAnglo = block.script_id === "anglo-frisian-futhorc";
  const isNordic = isNordicScript(block.script_id);

  let targetIds: string[];
  if (isElder) {
    targetIds = Array.from(sameRuneIds(block.letter_id, blocksById)).sort();
  } else if (isNordic) {
    targetIds = Array.from(sameRuneIds(block.letter_id, blocksById))
      .filter((id) => isNordicId(id))
      .sort();
  } else {
    targetIds = [block.letter_id];
  }

  const collected = new Map<string, LoreKenning>();
  let ownCount = 0;

  for (const lid of targetIds) {
    for (const k of kenningsByLetterId[lid] ?? []) {
      if (isAnglo && (k.source_kind === "manuscript" || (k.letter_id && isNordicId(k.letter_id)))) {
        continue;
      }
      if (isNordic && k.source_kind === "poem_stanza" && k.stanza_id?.startsWith("old-english.")) {
        continue;
      }
      if (!collected.has(k.id)) {
        collected.set(k.id, k);
        if (lid === block.letter_id) ownCount += 1;
      }
    }
  }

  const allItems = Array.from(collected.values()).sort((a, b) => {
    const ra = poemRank(a);
    const rb = poemRank(b);
    if (ra !== rb) return ra - rb;
    return compareNatural(a.id, b.id);
  });

  const isElderOnlyRelated = isElder && ownCount === 0 && allItems.length > 0;
  const primaryItems = allItems.filter((k) => k.source_kind !== "manuscript");
  const manuscriptItems = isAnglo ? [] : allItems.filter((k) => k.source_kind === "manuscript");

  const variantsByParent = new Map<string, LoreKenning[]>();
  const mains: LoreKenning[] = [];
  for (const k of primaryItems) {
    if (isVariantId(k.id)) {
      const parent = variantParentId(k.id);
      if (parent) {
        const list = variantsByParent.get(parent) ?? [];
        list.push(k);
        variantsByParent.set(parent, list);
        continue;
      }
    }
    mains.push(k);
  }
  const mainIds = new Set(mains.map((m) => m.id));
  for (const [parent, vars] of variantsByParent.entries()) {
    if (!mainIds.has(parent)) {
      mains.push(...vars);
    }
  }

  const kenningRows = groupRows(
    mains.filter((k) => k.kind === "kenning"),
    variantsByParent,
    worksById,
  );
  const descriptionRows = groupRows(
    mains.filter((k) => k.kind !== "kenning"),
    variantsByParent,
    worksById,
  );
  const manuscriptRows = buildManuscriptRows(manuscriptItems, worksById);

  return {
    isElderOnlyRelated,
    kenningRows,
    descriptionRows,
    manuscriptRows,
    totalManuscriptCount: manuscriptRows.length,
    isEmpty:
      kenningRows.length === 0 && descriptionRows.length === 0 && manuscriptRows.length === 0,
    hasPoemOrInscriptionRows: kenningRows.length > 0 || descriptionRows.length > 0,
  };
}
