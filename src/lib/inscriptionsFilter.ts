import type { InscriptionSummary } from "../wasm/pkg/web/types";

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
  /** ISO country codes belonging to this region. */
  countries?: readonly string[];
  /** True if all continental collection records belong here regardless of country. */
  includesContinental?: boolean;
  /** True for the catch-all region (other countries and missing country). */
  catchAll?: boolean;
}

export const AGE_DEFINITIONS: readonly AgeDefinition[] = [
  {
    id: "all",
    label: "All ages",
    collections: null,
  },
  {
    id: "early",
    label: "Early runes",
    description: "Proto-Norse and continental finds",
    collections: ["scandinavia", "continental"],
  },
  {
    id: "anglo-saxon",
    label: "Anglo-Saxon runes",
    collections: ["old-english"],
  },
  {
    id: "viking",
    label: "Viking Age",
    collections: ["viking-age"],
  },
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
    if (age) {
      counts[age] += 1;
    }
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
  // Allow stable entry IDs like "non/steinn-1", "gem-pro/harjaz", "ang/stan-1".
  if (!/^[a-z0-9-]+\/[^\s?#]+$/i.test(trimmed)) return null;
  return trimmed;
}

export function buildInscriptionsUrl(
  age: AgeId,
  region: RegionId,
  options: { view?: InscriptionsViewMode; word?: string | null } = {},
): string {
  const params = new URLSearchParams();
  params.set("age", age);
  if (region !== "all") {
    params.set("region", region);
  }
  if (options.view === "map") {
    params.set("view", "map");
  }
  if (options.word) {
    params.set("word", options.word);
  }
  return `/inscriptions?${params.toString()}`;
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
}: {
  age: AgeId;
  region: RegionId;
  query: string;
  objectType: string;
  sort: string;
  onlyAttesting: boolean;
  withPhoto: boolean;
  wordFilter?: string | null;
}): string {
  return `${age}|${region}|${query.trim()}|${objectType}|${sort}|${onlyAttesting ? 1 : 0}|${withPhoto ? 1 : 0}|${wordFilter ?? ""}`;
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

export function formatInscriptionsEmptyMessage(withPhotoOnly: boolean): string {
  return withPhotoOnly
    ? "No inscription with a photo matches."
    : "No inscriptions match the current filters.";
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
