export const FACET_FLAG_TRANSLATION = 1;
export const FACET_FLAG_LATIN = 2;
export const FACET_FLAG_LOST = 4;

export type DefaultThumbKind = "stone" | "wood" | "metal" | "other";

const DEFAULT_THUMB_KINDS = new Set<string>(["stone", "wood", "metal", "other"]);

export interface InscriptionsFacetsFile {
  format: 1;
  regions: string[];
  subregions: string[];
  objects: string[];
  materials: string[];
  thumbs?: string[];
  entries: Record<string, [number, number, number, number, number, number?]>;
}

export function defaultThumbKindFor(
  facets: InscriptionsFacetsFile | null,
  inscriptionId: string,
): DefaultThumbKind {
  if (!facets?.thumbs || !Object.hasOwn(facets.entries, inscriptionId)) return "other";
  const idx = facets.entries[inscriptionId][5];
  const kind = typeof idx === "number" ? facets.thumbs[idx] : undefined;
  return kind && DEFAULT_THUMB_KINDS.has(kind) ? (kind as DefaultThumbKind) : "other";
}

export interface FacetChoiceDef {
  id: string;
  label: string;
  indent?: boolean;
  hint?: string;
}

export const MAIN_REGION_CHOICES: readonly FacetChoiceDef[] = [
  { id: "sweden", label: "Sweden" },
  { id: "norway", label: "Norway" },
  { id: "denmark", label: "Denmark" },
  { id: "britain-and-ireland", label: "Britain and Ireland" },
  { id: "germany", label: "Germany and neighbours" },
  { id: "north-atlantic", label: "North Atlantic" },
  { id: "eastern-europe", label: "Eastern Europe" },
  { id: "elsewhere", label: "Elsewhere" },
  { id: "not-known", label: "Not known" },
];

export const OBJECT_GROUP_CHOICES: readonly FacetChoiceDef[] = [
  { id: "runestones", label: "Runestones" },
  { id: "sticks", label: "Sticks and tags" },
  { id: "churches", label: "Churches" },
  { id: "graves", label: "Graves" },
  { id: "tools", label: "Tools and household" },
  { id: "jewellery", label: "Jewellery and dress" },
  { id: "amulets", label: "Amulets and plates" },
  { id: "bracteates", label: "Bracteates and medallions" },
  { id: "coins", label: "Coins" },
  { id: "weapons", label: "Weapons" },
  { id: "crosses", label: "Crosses" },
  { id: "other", label: "Other" },
];

export const MATERIAL_GROUP_CHOICES: readonly FacetChoiceDef[] = [
  { id: "stone", label: "Stone" },
  { id: "wood", label: "Wood" },
  { id: "bone", label: "Bone, antler and horn" },
  { id: "silver", label: "Silver" },
  { id: "other-metal", label: "Other metal" },
  { id: "plaster", label: "Plaster" },
  { id: "gold", label: "Gold" },
  { id: "lead", label: "Lead" },
  { id: "other", label: "Other or not known" },
];

export const RUNE_FILTER_CHOICES: readonly FacetChoiceDef[] = [
  { id: "elder-futhark", label: "Elder Futhark" },
  { id: "anglo-saxon", label: "Anglo-Saxon runes" },
  { id: "younger-futhark", label: "Younger Futhark" },
  { id: "short-twig", label: "Short-twig", indent: true, hint: "Named by the source" },
  { id: "staveless", label: "Staveless", indent: true, hint: "Named by the source" },
  { id: "medieval-runes", label: "Medieval runes" },
];

export const MORE_FILTER_CHOICES: readonly FacetChoiceDef[] = [
  { id: "photo", label: "With photo" },
  { id: "word", label: "Attests a word" },
  { id: "translation", label: "With English translation" },
  { id: "latin", label: "Text in Latin" },
  { id: "lost", label: "Now lost" },
];

export function slugifySubregion(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const MAIN_REGION_LABELS = new Map(MAIN_REGION_CHOICES.map((c) => [c.id, c.label]));
const OBJECT_LABELS = new Map(OBJECT_GROUP_CHOICES.map((c) => [c.id, c.label]));
const MATERIAL_LABELS = new Map(MATERIAL_GROUP_CHOICES.map((c) => [c.id, c.label]));
const RUNE_LABELS = new Map(RUNE_FILTER_CHOICES.map((c) => [c.id, c.label]));
const MORE_LABELS = new Map(MORE_FILTER_CHOICES.map((c) => [c.id, c.label]));

export function mainRegionLabel(id: string): string {
  return MAIN_REGION_LABELS.get(id) ?? id;
}

export function objectGroupLabel(id: string): string {
  return OBJECT_LABELS.get(id) ?? id;
}

export function materialGroupLabel(id: string): string {
  return MATERIAL_LABELS.get(id) ?? id;
}

export function runeFilterLabel(id: string): string {
  return RUNE_LABELS.get(id) ?? id;
}

export function moreFilterLabel(id: string): string {
  return MORE_LABELS.get(id) ?? id;
}

const facetsCache = new Map<string, Promise<InscriptionsFacetsFile | null>>();
const facetsValueCache = new Map<string, InscriptionsFacetsFile | null>();

export function peekInscriptionsFacets(
  fileName: string,
): { loaded: true; data: InscriptionsFacetsFile | null } | null {
  if (!facetsValueCache.has(fileName)) return null;
  return { loaded: true, data: facetsValueCache.get(fileName) ?? null };
}

export function loadInscriptionsFacets(
  fileName: string,
  fetchImpl: typeof fetch = fetch,
): Promise<InscriptionsFacetsFile | null> {
  const existing = facetsCache.get(fileName);
  if (existing) return existing;
  const url = `/packs/${encodeURIComponent(fileName)}`;
  const promise = fetchImpl(url)
    .then(async (res) => {
      if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) {
        facetsCache.delete(fileName);
        return null;
      }
      const data = (await res.json()) as Partial<InscriptionsFacetsFile>;
      if (
        !data ||
        data.format !== 1 ||
        !Array.isArray(data.regions) ||
        !Array.isArray(data.subregions) ||
        !Array.isArray(data.objects) ||
        !Array.isArray(data.materials) ||
        !data.entries ||
        typeof data.entries !== "object"
      ) {
        facetsCache.delete(fileName);
        return null;
      }
      const resolved = data as InscriptionsFacetsFile;
      facetsValueCache.set(fileName, resolved);
      return resolved;
    })
    .catch(() => {
      facetsCache.delete(fileName);
      return null;
    });
  facetsCache.set(fileName, promise);
  return promise;
}

export function resetInscriptionsFacetsCacheForTests(): void {
  facetsCache.clear();
  facetsValueCache.clear();
}
