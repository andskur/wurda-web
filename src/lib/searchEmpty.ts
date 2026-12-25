import type {
  DescendantNode,
  EntryDetail,
  InscriptionResult,
  InscriptionSourceInfo,
  SearchHit,
} from "../wasm/pkg/web/types";
import { WOTD_ALLOWED_POS, WOTD_EXCLUDED_IDS } from "./featured";
import { formatSummaryFindPlace } from "./inscriptionsFormat";

const ALLOWED_POS_SET = new Set<string>(WOTD_ALLOWED_POS);
const EXCLUDED_ID_SET = new Set<string>(WOTD_EXCLUDED_IDS);

// Living Germanic languages accepted for the Word of the Day summary, in preference order.
// Dead, historical, proto, mixed, creole, and non-Germanic codes are intentionally excluded.
const LIVING_LANG_ORDER = [
  // Primary modern standard languages (kept first in original order).
  "en",
  "de",
  "nl",
  "sv",
  "da",
  "no",
  "nb",
  "nn",
  "is",
  "fo",
  "fy",
  // Additional living West Germanic languages occurring in the lexicon pack.
  "af",
  "sco",
  "yi",
  "lb",
  "nds",
  "nds-de",
  "nds-nl",
  "frr",
  "stq",
  "li",
  "vls",
  "zea",
  // Living High and Low German regional varieties.
  "gsw",
  "gsw-fr",
  "bar",
  "swg",
  "pfl",
  "vmf",
  "de-CH",
  "wae",
  "cim",
  "mhn",
  "pdc",
  "pdt",
  "hrx",
  "wym",
  "gmw-cfr",
  "gmw-rfr",
  "gmw-ecg",
  "gmw-bgh",
  "gmw-gts",
  "gmw-stm",
  "gmw-tsx",
  "gmw-vog",
  "gmw-zps",
  // Living North Germanic regional varieties.
  "ovd",
  "jut",
  "gmq-gut",
  "gmq-jmk",
  "gmq-scy",
  // Living English and Scots dialects.
  "scz",
  "en-geo",
] as const;

export const LIVING_GERMANIC_LANGS: readonly string[] = LIVING_LANG_ORDER;
const LIVING_LANG_RANK = new Map<string, number>(
  LIVING_LANG_ORDER.map((lang, idx) => [lang, idx]),
);

export function isLivingGermanicLang(lang: string): boolean {
  return LIVING_LANG_RANK.has(lang);
}

export function filterWordOfTheDayPool(hits: readonly SearchHit[]): SearchHit[] {
  const seen = new Set<string>();
  const pool: SearchHit[] = [];
  for (const hit of hits) {
    if (hit.label.kind !== "attested") continue;
    if (!ALLOWED_POS_SET.has(hit.pos)) continue;
    if (EXCLUDED_ID_SET.has(hit.entry_id)) continue;
    if (seen.has(hit.entry_id)) continue;
    seen.add(hit.entry_id);
    pool.push(hit);
  }
  pool.sort((a, b) => (a.entry_id < b.entry_id ? -1 : a.entry_id > b.entry_id ? 1 : 0));
  return pool;
}

export function localDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function pickWordOfTheDay<T>(pool: readonly T[], date: Date = new Date()): T | null {
  if (pool.length === 0) return null;
  const dayNumber = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000,
  );
  const idx = ((dayNumber % pool.length) + pool.length) % pool.length;
  return pool[idx] ?? null;
}

export interface SimpleDescendant {
  lang: string;
  term: string;
}

export function pickLivingDescendants(
  nodes: readonly DescendantNode[],
  max = 5,
): SimpleDescendant[] {
  const living = new Map<string, SimpleDescendant>();

  const walk = (list: readonly DescendantNode[]) => {
    for (const node of list) {
      if (node.lang && node.term && LIVING_LANG_RANK.has(node.lang) && !living.has(node.lang)) {
        living.set(node.lang, { lang: node.lang, term: node.term });
      }
      if (node.children.length > 0) {
        walk(node.children);
      }
    }
  };

  walk(nodes);

  return Array.from(living.values())
    .sort((a, b) => (LIVING_LANG_RANK.get(a.lang) ?? 999) - (LIVING_LANG_RANK.get(b.lang) ?? 999))
    .slice(0, max);
}

export interface ShorterPrefixResult {
  prefix: string;
  hits: SearchHit[];
}

export async function findShorterPrefixHits(
  query: string,
  searchPrefix: (prefix: string) => Promise<SearchHit[]>,
  maxHits = 5,
): Promise<ShorterPrefixResult | null> {
  const cleaned = query.trim().replace(/^\*+/, "");
  const chars = Array.from(cleaned);
  if (chars.length <= 2) return null;

  for (let len = chars.length - 1; len >= 2; len -= 1) {
    const prefix = chars.slice(0, len).join("").trim();
    if (Array.from(prefix).length < 2) continue;
    const hits = await searchPrefix(prefix);
    if (hits.length > 0) {
      return { prefix, hits: hits.slice(0, maxHits) };
    }
  }
  return null;
}

export interface CarvedEvidence {
  inscriptionId: string;
  signum: string;
  runes: string | null;
  transliteration: string;
  tokenSpan: { start: number; end: number } | null;
  tokenRunesSpan: { start: number; end: number } | null;
  matchedForm: string | null;
  place: string | null;
  objectType: string | null;
  dating: string;
  translation: string | null;
  source: InscriptionSourceInfo;
}

export function extractCarvedEvidence(
  detail: EntryDetail,
  inscription: InscriptionResult,
): CarvedEvidence {
  const att = detail.attestations?.find(
    (a) => a.inscription_id === inscription.id || a.signum === inscription.signum,
  );
  const token = inscription.tokens.find((t) =>
    t.links.some((link) => link.entry === detail.id),
  );
  const englishReading =
    att?.translation ??
    inscription.readings.find((r) => r.kind === "english")?.text ??
    null;
  const place = formatSummaryFindPlace(inscription.signum, inscription.object.find_place) || null;

  return {
    inscriptionId: inscription.id,
    signum: inscription.signum,
    runes: att?.runes ?? inscription.runes ?? null,
    transliteration: att?.transliteration ?? inscription.transliteration,
    tokenSpan: att?.token_span ?? token?.span ?? null,
    tokenRunesSpan: att?.token_runes_span ?? token?.runes_span ?? null,
    matchedForm: att?.token_raw ?? token?.raw ?? null,
    place,
    objectType: att?.object_type_en ?? inscription.object.object_type_en ?? null,
    dating: att?.dating ?? inscription.dating.text,
    translation: englishReading,
    source: att?.source ?? inscription.source,
  };
}

export function filterDefined<T>(items: ReadonlyArray<T | null | undefined>): T[] {
  const out: T[] = [];
  for (const item of items) {
    if (item !== null && item !== undefined) out.push(item);
  }
  return out;
}
