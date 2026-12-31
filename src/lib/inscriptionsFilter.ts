import type { InscriptionSummary } from "../wasm/pkg/web/types";
import { countryName } from "./inscriptionsFormat";
import {
  FACET_FLAG_LATIN,
  FACET_FLAG_LOST,
  FACET_FLAG_TRANSLATION,
  MAIN_REGION_CHOICES,
  MATERIAL_GROUP_CHOICES,
  MORE_FILTER_CHOICES,
  OBJECT_GROUP_CHOICES,
  RUNE_FILTER_CHOICES,
  slugifySubregion,
  type InscriptionsFacetsFile,
} from "./inscriptionsFacets";

export type AgeId = "all" | "early" | "anglo-saxon" | "viking" | "medieval";

export type InscriptionsViewMode = "list" | "map";

export type RegionId =
  | "all"
  | "sweden"
  | "denmark"
  | "norway"
  | "british-isles"
  | "north-atlantic"
  | "germany"
  | "other";

export type FacetGroupKey = "region" | "object" | "material" | "runes" | "more";

export interface InscriptionsFilterState {
  age: AgeId;
  regions: string[];
  objects: string[];
  materials: string[];
  runes: string[];
  more: string[];
  q: string;
  view: InscriptionsViewMode;
  word: string | null;
}

export interface AgeDefinition {
  id: AgeId;
  label: string;
  description?: string;
  /** Collection IDs belonging to this age, or null for all collections. */
  collections: readonly string[] | null;
}

export interface RegionDefinition {
  id: RegionId;
  label: string;
  countries?: readonly string[];
  includesContinental?: boolean;
  catchAll?: boolean;
}

export const AGE_DEFINITIONS: readonly AgeDefinition[] = [
  { id: "all", label: "All ages", collections: null },
  {
    id: "early",
    label: "Early runes",
    description: "Proto-Norse and continental finds",
    collections: ["scandinavia", "continental"],
  },
  { id: "anglo-saxon", label: "Anglo-Saxon runes", collections: ["old-english"] },
  { id: "viking", label: "Viking Age", collections: ["viking-age"] },
  {
    id: "medieval",
    label: "Middle Ages",
    collections: ["medieval", "gotland-medieval"],
  },
];

export const REGION_DEFINITIONS: readonly RegionDefinition[] = [
  { id: "all", label: "All regions" },
  { id: "sweden", label: "Sweden", countries: ["SE"] },
  { id: "denmark", label: "Denmark", countries: ["DK"] },
  { id: "norway", label: "Norway", countries: ["NO"] },
  { id: "british-isles", label: "British Isles", countries: ["GB", "IE", "IM"] },
  { id: "north-atlantic", label: "North Atlantic", countries: ["IS", "GL", "FO"] },
  {
    id: "germany",
    label: "Germany and neighbours",
    countries: ["DE", "NL", "FR"],
    includesContinental: true,
  },
  { id: "other", label: "Elsewhere or not known", catchAll: true },
];

const AGE_IDS = new Set<AgeId>(AGE_DEFINITIONS.map((d) => d.id));
const REGION_IDS = new Set<RegionId>(REGION_DEFINITIONS.map((d) => d.id));
const MAIN_REGION_IDS = new Set(MAIN_REGION_CHOICES.map((c) => c.id));
const OBJECT_IDS = new Set(OBJECT_GROUP_CHOICES.map((c) => c.id));
const MATERIAL_IDS = new Set(MATERIAL_GROUP_CHOICES.map((c) => c.id));
const RUNE_IDS = new Set(RUNE_FILTER_CHOICES.map((c) => c.id));
const MORE_IDS = new Set(MORE_FILTER_CHOICES.map((c) => c.id));

const COLLECTION_TO_AGE = new Map<string, Exclude<AgeId, "all">>();
for (const def of AGE_DEFINITIONS) {
  if (def.id === "all" || !def.collections) continue;
  for (const col of def.collections) {
    COLLECTION_TO_AGE.set(col, def.id);
  }
}

const COUNTRY_TO_REGION = new Map<string, Exclude<RegionId, "all">>();
for (const def of REGION_DEFINITIONS) {
  if (def.id === "all" || !def.countries) continue;
  for (const code of def.countries) {
    COUNTRY_TO_REGION.set(code, def.id);
  }
}

export function recordCorpus(ins: InscriptionSummary): string {
  if (ins.corpus) return ins.corpus;
  const db = ins.source?.database?.toLowerCase() ?? "";
  if (db.includes("runesdb")) return "continental";
  return "scandinavia";
}

/** Returns the known age for a collection ID, or null for unknown collections. */
export function ageForCollection(corpus: string): Exclude<AgeId, "all"> | null {
  return COLLECTION_TO_AGE.get(corpus) ?? null;
}

export function regionForInscription(ins: InscriptionSummary): Exclude<RegionId, "all"> {
  if (recordCorpus(ins) === "continental") {
    return "germany";
  }
  const code = ins.find_place.country?.trim().toUpperCase() ?? "";
  if (code) {
    const mapped = COUNTRY_TO_REGION.get(code);
    if (mapped) return mapped;
  }
  return "other";
}

export function matchesAge(ins: InscriptionSummary, age: AgeId): boolean {
  if (age === "all") return true;
  return ageForCollection(recordCorpus(ins)) === age;
}

export function matchesRegion(ins: InscriptionSummary, region: RegionId): boolean {
  if (region === "all") return true;
  return regionForInscription(ins) === region;
}

export function countByAge(inscriptions: readonly InscriptionSummary[]): Record<AgeId, number> {
  const counts: Record<AgeId, number> = {
    all: inscriptions.length,
    early: 0,
    "anglo-saxon": 0,
    viking: 0,
    medieval: 0,
  };
  for (const ins of inscriptions) {
    const age = ageForCollection(recordCorpus(ins));
    if (age) counts[age] += 1;
  }
  return counts;
}

export function countByRegion(
  inscriptions: readonly InscriptionSummary[],
  age: AgeId,
): Record<RegionId, number> {
  const counts: Record<RegionId, number> = {
    all: 0,
    sweden: 0,
    denmark: 0,
    norway: 0,
    "british-isles": 0,
    "north-atlantic": 0,
    germany: 0,
    other: 0,
  };
  for (const ins of inscriptions) {
    if (!matchesAge(ins, age)) continue;
    counts.all += 1;
    counts[regionForInscription(ins)] += 1;
  }
  return counts;
}

export function parseAgeParam(raw: string | null): AgeId | null {
  if (!raw) return null;
  const norm = raw.trim().toLowerCase() as AgeId;
  return AGE_IDS.has(norm) ? norm : null;
}

export function parseRegionParam(raw: string | null): RegionId | null {
  if (!raw) return null;
  const norm = raw.trim().toLowerCase() as RegionId;
  return REGION_IDS.has(norm) ? norm : null;
}

export function parseViewParam(raw: string | null): InscriptionsViewMode {
  if (!raw) return "list";
  return raw.trim().toLowerCase() === "map" ? "map" : "list";
}

export function parseWordParam(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 160) return null;
  if (!/^[a-z0-9-]+\/[^\s?#]+$/i.test(trimmed)) return null;
  return trimmed;
}

function parseListParam(raw: string | null, allowed: ReadonlySet<string>): string[] {
  if (!raw) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const piece of raw.split(",")) {
    const id = piece.trim().toLowerCase();
    if (!id || !allowed.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Parse multi-select region param, supporting legacy single-value links:
 * - "british-isles" -> "britain-and-ireland"
 * - "other" -> ["elsewhere", "not-known"]
 * - "all" -> []
 * - "sweden/Uppland" or "sweden/uppland" -> "sweden/uppland"
 */
export function parseRegionsParam(raw: string | null): string[] {
  if (!raw) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (val: string) => {
    if (!seen.has(val)) {
      seen.add(val);
      out.push(val);
    }
  };
  for (const piece of raw.split(",")) {
    const token = piece.trim().toLowerCase();
    if (!token || token === "all") continue;
    if (token === "british-isles") {
      add("britain-and-ireland");
      continue;
    }
    if (token === "other") {
      add("eastern-europe");
      add("elsewhere");
      add("not-known");
      continue;
    }
    const slash = token.indexOf("/");
    if (slash > 0) {
      const main = token.slice(0, slash);
      const sub = slugifySubregion(token.slice(slash + 1));
      if (MAIN_REGION_IDS.has(main) && sub) {
        add(`${main}/${sub}`);
      }
      continue;
    }
    if (MAIN_REGION_IDS.has(token)) {
      add(token);
    }
  }
  // If both a parent and its child appear, keep only the child.
  return out.filter((val) => val.includes("/") || !out.some((o) => o.startsWith(`${val}/`)));
}

export function parseFiltersFromSearch(search: string): InscriptionsFilterState {
  const params = new URLSearchParams(search);
  return {
    age: parseAgeParam(params.get("age")) ?? "early",
    regions: parseRegionsParam(params.get("region")),
    objects: parseListParam(params.get("object"), OBJECT_IDS),
    materials: parseListParam(params.get("material"), MATERIAL_IDS),
    runes: parseListParam(params.get("runes"), RUNE_IDS),
    more: parseListParam(params.get("more"), MORE_IDS),
    q: params.get("q") ?? "",
    view: parseViewParam(params.get("view")),
    word: parseWordParam(params.get("word")),
  };
}

export function buildInscriptionsUrlFromFilters(filters: InscriptionsFilterState): string {
  const params = new URLSearchParams();
  params.set("age", filters.age);
  if (filters.regions.length > 0) params.set("region", filters.regions.join(","));
  if (filters.objects.length > 0) params.set("object", filters.objects.join(","));
  if (filters.materials.length > 0) params.set("material", filters.materials.join(","));
  if (filters.runes.length > 0) params.set("runes", filters.runes.join(","));
  if (filters.more.length > 0) params.set("more", filters.more.join(","));
  const qTrim = filters.q.trim();
  if (qTrim) params.set("q", qTrim);
  if (filters.view === "map") params.set("view", "map");
  if (filters.word) params.set("word", filters.word);
  return `/inscriptions?${params.toString()}`;
}

export function buildInscriptionsUrl(
  age: AgeId,
  region: RegionId,
  options: { view?: InscriptionsViewMode; word?: string | null } = {},
): string {
  const regions =
    region === "all"
      ? []
      : region === "british-isles"
        ? ["britain-and-ireland"]
        : region === "other"
          ? ["eastern-europe", "elsewhere", "not-known"]
          : [region];
  return buildInscriptionsUrlFromFilters({
    age,
    regions,
    objects: [],
    materials: [],
    runes: [],
    more: [],
    q: "",
    view: options.view ?? "list",
    word: options.word ?? null,
  });
}

/**
 * Toggle a region or subregion selection with parent/child narrowing:
 * - Choosing "sweden/uppland" drops "sweden".
 * - Choosing "sweden" drops all "sweden/*".
 */
export function toggleRegionSelection(current: readonly string[], value: string): string[] {
  const norm = value.trim().toLowerCase();
  const next = new Set(current);
  if (next.has(norm)) {
    next.delete(norm);
    return Array.from(next);
  }
  next.add(norm);
  const slash = norm.indexOf("/");
  if (slash > 0) {
    next.delete(norm.slice(0, slash));
  } else {
    for (const existing of Array.from(next)) {
      if (existing.startsWith(`${norm}/`)) next.delete(existing);
    }
  }
  return Array.from(next);
}

export function toggleFacetSelection(
  group: FacetGroupKey,
  current: readonly string[],
  value: string,
): string[] {
  if (group === "region") return toggleRegionSelection(current, value);
  const next = new Set(current);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return Array.from(next);
}

export const RUNE_BIT_ELDER = 1;
export const RUNE_BIT_ANGLO = 2;
export const RUNE_BIT_YOUNGER = 4;
export const RUNE_BIT_SHORT_TWIG = 8;
export const RUNE_BIT_STAVELESS = 16;
export const RUNE_BIT_MEDIEVAL = 32;

const RUNE_SLUG_TO_BIT: Record<string, number> = {
  "elder-futhark": RUNE_BIT_ELDER,
  "anglo-saxon": RUNE_BIT_ANGLO,
  "younger-futhark": RUNE_BIT_YOUNGER,
  "short-twig": RUNE_BIT_SHORT_TWIG,
  staveless: RUNE_BIT_STAVELESS,
  "medieval-runes": RUNE_BIT_MEDIEVAL,
};

export const MORE_BIT_PHOTO = 1;
export const MORE_BIT_WORD = 2;
export const MORE_BIT_TRANSLATION = 4;
export const MORE_BIT_LATIN = 8;
export const MORE_BIT_LOST = 16;

const MORE_SLUG_TO_BIT: Record<string, number> = {
  photo: MORE_BIT_PHOTO,
  word: MORE_BIT_WORD,
  translation: MORE_BIT_TRANSLATION,
  latin: MORE_BIT_LATIN,
  lost: MORE_BIT_LOST,
};

export interface PreparedInscription {
  ins: InscriptionSummary;
  age: Exclude<AgeId, "all"> | null;
  region: string;
  subregionKey: string;
  subregionName: string;
  object: string;
  material: string;
  runeMask: number;
  moreMask: number;
  haystack: string;
}

const FALLBACK_COUNTRY_REGION = new Map<string, string>([
  ["SE", "sweden"],
  ["NO", "norway"],
  ["DK", "denmark"],
  ["GB", "britain-and-ireland"],
  ["IE", "britain-and-ireland"],
  ["IM", "britain-and-ireland"],
  ["DE", "germany"],
  ["NL", "germany"],
  ["FR", "germany"],
  ["GL", "north-atlantic"],
  ["IS", "north-atlantic"],
  ["FO", "north-atlantic"],
  ["RU", "eastern-europe"],
  ["UA", "eastern-europe"],
  ["LV", "eastern-europe"],
  ["PL", "eastern-europe"],
  ["FI", "eastern-europe"],
  ["TR", "elsewhere"],
  ["IT", "elsewhere"],
]);

function fallbackMainRegion(ins: InscriptionSummary): string {
  const corpus = recordCorpus(ins);
  if (corpus === "continental") return "germany";
  if (corpus === "old-english") return "britain-and-ireland";
  const code = ins.find_place.country?.trim().toUpperCase() ?? "";
  if (code) return FALLBACK_COUNTRY_REGION.get(code) ?? "elsewhere";
  return "not-known";
}

function buildRuneMask(ins: InscriptionSummary, age: Exclude<AgeId, "all"> | null): number {
  let mask = 0;
  if (age === "early") mask |= RUNE_BIT_ELDER;
  else if (age === "anglo-saxon") mask |= RUNE_BIT_ANGLO;
  else if (age === "viking") mask |= RUNE_BIT_YOUNGER;
  else if (age === "medieval") mask |= RUNE_BIT_MEDIEVAL;
  const variants = ins.rune_variant;
  if (variants) {
    for (const v of variants) {
      const low = v.toLowerCase();
      if (low === "short-twig") mask |= RUNE_BIT_SHORT_TWIG;
      else if (low === "staveless") mask |= RUNE_BIT_STAVELESS;
    }
  }
  return mask;
}

export function prepareInscriptions(
  inscriptions: readonly InscriptionSummary[],
  facets: InscriptionsFacetsFile | null,
  photoIds: ReadonlySet<string> | null,
): PreparedInscription[] {
  const subSlugs = facets ? facets.subregions.map((s) => (s ? slugifySubregion(s) : "")) : [];
  const out = new Array<PreparedInscription>(inscriptions.length);
  for (let i = 0; i < inscriptions.length; i += 1) {
    const ins = inscriptions[i];
    const age = ageForCollection(recordCorpus(ins));
    const entry = facets?.entries[ins.id];

    let region: string;
    let subregionName = "";
    let subregionKey = "";
    let object = "other";
    let material = "other";
    let moreMask = 0;

    if (facets && entry) {
      region = facets.regions[entry[0]] ?? "not-known";
      subregionName = facets.subregions[entry[1]] ?? "";
      const subSlug = subSlugs[entry[1]] ?? "";
      subregionKey = subSlug ? `${region}/${subSlug}` : "";
      object = facets.objects[entry[2]] ?? "other";
      material = facets.materials[entry[3]] ?? "other";
      const f = entry[4];
      if (f & FACET_FLAG_TRANSLATION) moreMask |= MORE_BIT_TRANSLATION;
      if (f & FACET_FLAG_LATIN) moreMask |= MORE_BIT_LATIN;
      if (f & FACET_FLAG_LOST) moreMask |= MORE_BIT_LOST;
    } else {
      region = fallbackMainRegion(ins);
    }

    if (photoIds?.has(ins.id)) moreMask |= MORE_BIT_PHOTO;
    if (ins.attests_count > 0) moreMask |= MORE_BIT_WORD;

    const fp = ins.find_place;
    const haystack = [
      ins.signum,
      fp.place,
      fp.parish,
      fp.district,
      fp.municipality,
      fp.country ? countryName(fp.country) : "",
      subregionName,
      ins.object_type_en,
      ins.title_en,
      ins.title_de,
      ins.region_label,
      ins.transliteration,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    out[i] = {
      ins,
      age,
      region,
      subregionKey,
      subregionName,
      object,
      material,
      runeMask: buildRuneMask(ins, age),
      moreMask,
      haystack,
    };
  }
  return out;
}

export interface SubregionCountEntry {
  key: string;
  label: string;
  count: number;
}

export interface FacetCountsResult {
  age: Record<AgeId, number>;
  region: Record<string, number>;
  subregionsByMain: Record<string, SubregionCountEntry[]>;
  object: Record<string, number>;
  material: Record<string, number>;
  runes: Record<string, number>;
  more: Record<string, number>;
}

export interface FilterEvaluationResult {
  nonAgeMatches: InscriptionSummary[];
  filtered: InscriptionSummary[];
  counts: FacetCountsResult;
}

function emptyFacetCounts(): FacetCountsResult {
  return {
    age: { all: 0, early: 0, "anglo-saxon": 0, viking: 0, medieval: 0 },
    region: {},
    subregionsByMain: {},
    object: {},
    material: {},
    runes: {},
    more: {},
  };
}

export function evaluateInscriptionsFilters(
  prepared: readonly PreparedInscription[],
  state: Pick<
    InscriptionsFilterState,
    "age" | "regions" | "objects" | "materials" | "runes" | "more" | "q" | "word"
  >,
  wordIds: ReadonlySet<string> | null,
): FilterEvaluationResult {
  const qNorm = state.q.replace(/\u200D/g, "").trim().toLowerCase();
  const hasWord = Boolean(state.word);
  const regionSet = state.regions.length > 0 ? new Set(state.regions) : null;
  const objectSet = state.objects.length > 0 ? new Set(state.objects) : null;
  const materialSet = state.materials.length > 0 ? new Set(state.materials) : null;

  let requiredRuneAny = 0;
  for (const r of state.runes) requiredRuneAny |= RUNE_SLUG_TO_BIT[r] ?? 0;

  let requiredMoreAll = 0;
  for (const m of state.more) requiredMoreAll |= MORE_SLUG_TO_BIT[m] ?? 0;

  const nonAgeMatches: InscriptionSummary[] = [];
  const filtered: InscriptionSummary[] = [];
  const counts = emptyFacetCounts();
  const subLabels = new Map<string, string>();
  const subCounts = new Map<string, number>();

  for (let i = 0; i < prepared.length; i += 1) {
    const p = prepared[i];
    if (hasWord && (!wordIds || !wordIds.has(p.ins.id))) continue;
    if (qNorm && !p.haystack.includes(qNorm)) continue;

    const okReg =
      !regionSet || regionSet.has(p.region) || (p.subregionKey !== "" && regionSet.has(p.subregionKey));
    const okObj = !objectSet || objectSet.has(p.object);
    const okMat = !materialSet || materialSet.has(p.material);
    const okRun = requiredRuneAny === 0 || (p.runeMask & requiredRuneAny) !== 0;
    const okMore = requiredMoreAll === 0 || (p.moreMask & requiredMoreAll) === requiredMoreAll;

    if (okReg && okObj && okMat && okRun && okMore) {
      nonAgeMatches.push(p.ins);
      counts.age.all += 1;
      if (p.age) counts.age[p.age] += 1;
    }

    const okAge = state.age === "all" || p.age === state.age;
    if (!okAge) continue;

    // Disjunctive counts for Region, Object, Material, Runes (skip only own group)
    if (okObj && okMat && okRun && okMore) {
      counts.region[p.region] = (counts.region[p.region] ?? 0) + 1;
      if (p.subregionKey) {
        subLabels.set(p.subregionKey, p.subregionName);
        subCounts.set(p.subregionKey, (subCounts.get(p.subregionKey) ?? 0) + 1);
      }
    }
    if (okReg && okMat && okRun && okMore) {
      counts.object[p.object] = (counts.object[p.object] ?? 0) + 1;
    }
    if (okReg && okObj && okRun && okMore) {
      counts.material[p.material] = (counts.material[p.material] ?? 0) + 1;
    }
    if (okReg && okObj && okMat && okMore) {
      if (p.runeMask & RUNE_BIT_ELDER) counts.runes["elder-futhark"] = (counts.runes["elder-futhark"] ?? 0) + 1;
      if (p.runeMask & RUNE_BIT_ANGLO) counts.runes["anglo-saxon"] = (counts.runes["anglo-saxon"] ?? 0) + 1;
      if (p.runeMask & RUNE_BIT_YOUNGER) counts.runes["younger-futhark"] = (counts.runes["younger-futhark"] ?? 0) + 1;
      if (p.runeMask & RUNE_BIT_SHORT_TWIG) counts.runes["short-twig"] = (counts.runes["short-twig"] ?? 0) + 1;
      if (p.runeMask & RUNE_BIT_STAVELESS) counts.runes.staveless = (counts.runes.staveless ?? 0) + 1;
      if (p.runeMask & RUNE_BIT_MEDIEVAL) counts.runes["medieval-runes"] = (counts.runes["medieval-runes"] ?? 0) + 1;
    }

    if (okReg && okObj && okMat && okRun && okMore) {
      filtered.push(p.ins);
      // Conjunctive counts for More (matches ui.py: base includes all active filters)
      if (p.moreMask & MORE_BIT_PHOTO) counts.more.photo = (counts.more.photo ?? 0) + 1;
      if (p.moreMask & MORE_BIT_WORD) counts.more.word = (counts.more.word ?? 0) + 1;
      if (p.moreMask & MORE_BIT_TRANSLATION) counts.more.translation = (counts.more.translation ?? 0) + 1;
      if (p.moreMask & MORE_BIT_LATIN) counts.more.latin = (counts.more.latin ?? 0) + 1;
      if (p.moreMask & MORE_BIT_LOST) counts.more.lost = (counts.more.lost ?? 0) + 1;
    }
  }

  // Group subregions under their parent main region
  const allSubKeys = new Set<string>(subCounts.keys());
  for (const r of state.regions) {
    if (r.includes("/")) {
      allSubKeys.add(r);
      if (!subLabels.has(r)) {
        const tail = r.slice(r.indexOf("/") + 1);
        subLabels.set(r, tail.charAt(0).toUpperCase() + tail.slice(1).replace(/-/g, " "));
      }
    }
  }
  for (const key of allSubKeys) {
    const main = key.slice(0, key.indexOf("/"));
    const list = (counts.subregionsByMain[main] ??= []);
    list.push({
      key,
      label: subLabels.get(key) ?? key,
      count: subCounts.get(key) ?? 0,
    });
  }
  for (const list of Object.values(counts.subregionsByMain)) {
    list.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }

  return { nonAgeMatches, filtered, counts };
}

export function ageRequiresOptionalPack(age: AgeId): boolean {
  return age !== "early" && age !== "anglo-saxon";
}

export function ageDefinition(age: AgeId): AgeDefinition {
  return AGE_DEFINITIONS.find((d) => d.id === age) ?? AGE_DEFINITIONS[0];
}

export function regionDefinition(region: RegionId): RegionDefinition {
  return REGION_DEFINITIONS.find((d) => d.id === region) ?? REGION_DEFINITIONS[0];
}

export interface InscriptionsCountDisplay {
  summary: string;
  showAllCount: number | null;
}

export function formatInscriptionsCount({
  filteredCount,
  scopedCount,
  totalCount,
  age,
  region,
  hasActiveFilter,
}: {
  filteredCount: number;
  scopedCount: number;
  totalCount: number | null;
  age: AgeId;
  region: RegionId;
  hasActiveFilter: boolean;
}): InscriptionsCountDisplay {
  const ageLabel = ageDefinition(age).label;
  const regionLabel = regionDefinition(region).label;
  const scopeSuffix =
    age !== "all" || region !== "all"
      ? ` (${ageLabel}${region !== "all" ? `, ${regionLabel}` : ""})`
      : "";
  const summary = hasActiveFilter
    ? `Showing ${filteredCount.toLocaleString("en-US")} of ${scopedCount.toLocaleString("en-US")} inscriptions${scopeSuffix}`
    : `Showing ${filteredCount.toLocaleString("en-US")} ${filteredCount === 1 ? "inscription" : "inscriptions"}${scopeSuffix}`;
  const showAllCount =
    age !== "all" && totalCount !== null && totalCount > scopedCount ? totalCount : null;
  return { summary, showAllCount };
}

export function matchesPhotoFilter(
  ins: Pick<InscriptionSummary, "id">,
  withPhotoOnly: boolean,
  photoIds: ReadonlySet<string> | null,
): boolean {
  if (!withPhotoOnly) return true;
  return Boolean(photoIds?.has(ins.id));
}

export function buildInscriptionsScopeKey({
  age,
  region,
  query,
  objectType,
  sort,
  onlyAttesting,
  withPhoto,
  wordFilter,
  facetsKey,
}: {
  age: AgeId;
  region: string;
  query: string;
  objectType: string;
  sort: string;
  onlyAttesting: boolean;
  withPhoto: boolean;
  wordFilter?: string | null;
  facetsKey?: string;
}): string {
  return `${age}|${region}|${query.trim()}|${objectType}|${sort}|${onlyAttesting ? 1 : 0}|${withPhoto ? 1 : 0}|${wordFilter ?? ""}|${facetsKey ?? ""}`;
}

export function countActiveMobileFilters({
  query,
  objectType,
  onlyAttesting,
  withPhoto,
  sort,
  wordFilter,
}: {
  query: string;
  objectType: string;
  onlyAttesting: boolean;
  withPhoto: boolean;
  sort: string;
  wordFilter?: string | null;
}): number {
  return (
    (query.trim() ? 1 : 0) +
    (objectType ? 1 : 0) +
    (onlyAttesting ? 1 : 0) +
    (withPhoto ? 1 : 0) +
    (sort !== "signature" ? 1 : 0) +
    (wordFilter ? 1 : 0)
  );
}

export function countSelectedFilterTags(
  state: Pick<InscriptionsFilterState, "regions" | "objects" | "materials" | "runes" | "more">,
): number {
  return (
    state.regions.length +
    state.objects.length +
    state.materials.length +
    state.runes.length +
    state.more.length
  );
}

export function formatInscriptionsEmptyMessage(withPhotoOnly: boolean): string {
  return withPhotoOnly
    ? "No inscription with a photo matches."
    : "No inscriptions match.";
}

export function formatNarrowRowMeta(
  objectType: string | null | undefined,
  place: string | null | undefined,
  dating: string | null | undefined,
): string {
  const parts: string[] = [];
  for (const raw of [objectType, place, dating]) {
    const value = raw?.trim();
    if (!value || value === "-" || value === "Unknown find place") continue;
    parts.push(value);
  }
  return parts.join(" · ");
}
