import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_THUMB_ORDER,
  auditDefaultThumbnail,
  classifyDefaultThumbnail,
  loadDefaultThumbnailRules,
} from "./defaultThumbnails.mjs";

export {
  DEFAULT_THUMB_ORDER,
  auditDefaultThumbnail,
  classifyDefaultThumbnail,
  loadDefaultThumbnailRules,
};

const defaultRootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const FACET_FLAG_TRANSLATION = 1;
export const FACET_FLAG_LATIN = 2;
export const FACET_FLAG_LOST = 4;

export const REGION_ORDER = [
  "sweden",
  "norway",
  "denmark",
  "britain-and-ireland",
  "germany",
  "north-atlantic",
  "eastern-europe",
  "elsewhere",
  "not-known",
];

export const OBJECT_GROUP_ORDER = [
  "runestones",
  "sticks",
  "churches",
  "graves",
  "tools",
  "jewellery",
  "amulets",
  "bracteates",
  "coins",
  "weapons",
  "crosses",
  "other",
];

export const MATERIAL_GROUP_ORDER = [
  "stone",
  "wood",
  "bone",
  "silver",
  "other-metal",
  "plaster",
  "gold",
  "lead",
  "other",
];

const SE_PROVINCE_BY_PREFIX = {
  U: "Uppland",
  "Sö": "Södermanland",
  "Ög": "Östergötland",
  Vg: "Västergötland",
  Sm: "Småland",
  "Öl": "Öland",
  G: "Gotland",
  Vs: "Västmanland",
  "Nä": "Närke",
  Gs: "Gästrikland",
  Hs: "Hälsingland",
  M: "Medelpad",
  "Ån": "Ångermanland",
  J: "Jämtland",
  Bo: "Bohuslän",
  D: "Dalarna",
  Vr: "Värmland",
  Ds: "Dalsland",
  Lp: "Lappland",
  "Hä": "Härjedalen",
};

const SE_PROVINCE_VALUES = new Set([
  ...Object.values(SE_PROVINCE_BY_PREFIX),
  "Skåne",
  "Halland",
  "Blekinge",
]);

const DK_REGION_NAMES = {
  "Nørrejylland": "North Jutland",
  "Sjælland": "Zealand",
  Fyn: "Funen",
  "Sønderjylland": "South Jutland",
  Lolland: "Lolland-Falster",
  "Lolland-Falster": "Lolland-Falster",
  Bornholm: "Bornholm",
};

const COUNTRY_TO_GROUP_AND_SUB = {
  GB: ["britain-and-ireland", "Britain"],
  IM: ["britain-and-ireland", "Isle of Man"],
  IE: ["britain-and-ireland", "Ireland"],
  DE: ["germany", "Germany"],
  NL: ["germany", "Netherlands"],
  FR: ["germany", "France"],
  GL: ["north-atlantic", "Greenland"],
  IS: ["north-atlantic", "Iceland"],
  FO: ["north-atlantic", "Faroe Islands"],
  RU: ["eastern-europe", "Russia"],
  UA: ["eastern-europe", "Ukraine"],
  LV: ["eastern-europe", "Latvia"],
  PL: ["eastern-europe", "Poland"],
  FI: ["eastern-europe", "Finland"],
  TR: ["elsewhere", "Turkey"],
  IT: ["elsewhere", "Italy"],
};

const MATERIAL_RULES = [
  ["gold", /\bgold(?:en|ed)?\b/],
  ["silver", /\bsilver(?:ed)?\b/],
  ["lead", /\blead(?:en|ed)?\b/],
  ["other-metal", /\b(?:metal|bronze|iron|copper|brass|tin|pewter)(?:s|ic|ed)?\b/],
  ["bone", /\b(?:bone|antler|horn|ivory|tooth|teeth|tusk|whalebone|whale)(?:s|ed)?\b/],
  ["wood", /\b(?:wood(?:en|s)?|yew|pine|oak|ash|maple|birch|fir|spruce|juniper|alder|boxwood)\b/],
  ["plaster", /\b(?:plaster|lime)(?:ed)?\b/],
  ["stone", /\b(?:(?:sand|lime|soap|runic|rune|flag|field|grave)?stone|granite|slate|schist|marble|gneiss|dolomite|jet|steatite)s?\b/],
];

export function loadObjectGroupsTable(rootDir) {
  const filePath = path.join(rootDir, "scripts", "data", "object-groups.json");
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

export function loadLatinIds(rootDir) {
  const filePath = path.join(rootDir, "scripts", "data", "latin-inscriptions.json");
  return new Set(JSON.parse(fs.readFileSync(filePath, "utf8")));
}

export function classifyRegion(record, corpusOverride = null) {
  const corpus = corpusOverride || record.corpus || "";
  const fp = record.object?.find_place ?? record.find_place ?? {};
  const country = (fp.country ?? "").trim().toUpperCase();
  const rawDist = (fp.district ?? "").split(",").pop()?.trim() ?? "";
  const muni = String(fp.municipality ?? "").trim();

  if (corpus === "continental") {
    return { region: "germany", subregion: "" };
  }
  if (corpus === "old-english") {
    return { region: "britain-and-ireland", subregion: "England" };
  }
  if (country === "SE") {
    const prefix = String(record.signum ?? "").split(/\s+/)[0] ?? "";
    const sub =
      SE_PROVINCE_BY_PREFIX[prefix] ??
      (SE_PROVINCE_VALUES.has(rawDist) ? rawDist : "");
    return { region: "sweden", subregion: sub };
  }
  if (country === "NO") {
    let sub = "";
    if (rawDist && rawDist !== "?") {
      sub = rawDist
        .replace(/\s*\(.*$/, "")
        .replace(/ fylke$/i, "")
        .replace(/^Aust-agder$/i, "Aust-Agder")
        .trim();
    } else if (muni.includes("Bergen")) {
      sub = "Bergen";
    } else if (muni && muni !== "?" && muni !== "Norge") {
      sub = muni;
    }
    if (sub === "?" || sub === "Norge") sub = "";
    return { region: "norway", subregion: sub };
  }
  if (country === "DK") {
    const clean = rawDist && rawDist !== "?" ? rawDist : "";
    return { region: "denmark", subregion: DK_REGION_NAMES[clean] ?? clean };
  }
  if (country && COUNTRY_TO_GROUP_AND_SUB[country]) {
    const [region, subregion] = COUNTRY_TO_GROUP_AND_SUB[country];
    return { region, subregion };
  }
  if (country) {
    return { region: "elsewhere", subregion: country };
  }
  return { region: "not-known", subregion: "" };
}

export function classifyObjectGroup(objectTypeEn, objectGroupsTable) {
  const raw = typeof objectTypeEn === "string" ? objectTypeEn.trim() : "";
  if (!raw) {
    return { group: "other", unmapped: null };
  }
  const key = raw.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(objectGroupsTable, key)) {
    return { group: objectGroupsTable[key], unmapped: null };
  }
  return { group: "other", unmapped: raw };
}

export function classifyMaterial(materialEn, materialTypeEn) {
  const combined = `${materialEn ?? ""} ${materialTypeEn ?? ""}`.toLowerCase();
  for (const [slug, pattern] of MATERIAL_RULES) {
    if (pattern.test(combined)) return slug;
  }
  return "other";
}

export function hasEnglishTranslation(readings) {
  if (!Array.isArray(readings)) return false;
  return readings.some(
    (r) =>
      (r.kind === "english" || r.kind === "translation_en") &&
      typeof r.text === "string" &&
      /[\p{L}\p{N}_]{2}/u.test(r.text),
  );
}

/**
 * Build compact dictionary-encoded facets JSON payload from full inscription records.
 * Each entry is [regionIdx, subregionIdx, objectIdx, materialIdx, flags, thumbIdx].
 */
export function buildInscriptionsFacets(
  records,
  { objectGroupsTable, latinIds, defaultThumbRules },
) {
  const thumbRules = defaultThumbRules ?? loadDefaultThumbnailRules(defaultRootDir);
  const subregionIdx = new Map([["", 0]]);
  const subregions = [""];

  const getSubIdx = (name) => {
    if (!name) return 0;
    const existing = subregionIdx.get(name);
    if (existing !== undefined) return existing;
    const next = subregions.length;
    subregions.push(name);
    subregionIdx.set(name, next);
    return next;
  };

  const regionIdxMap = new Map(REGION_ORDER.map((r, i) => [r, i]));
  const objIdxMap = new Map(OBJECT_GROUP_ORDER.map((o, i) => [o, i]));
  const matIdxMap = new Map(MATERIAL_GROUP_ORDER.map((m, i) => [m, i]));
  const thumbIdxMap = new Map(DEFAULT_THUMB_ORDER.map((t, i) => [t, i]));

  const entries = {};
  const unmappedObjectTypes = new Set();
  const unknownThumbMaterials = new Set();
  const unknownThumbStoneObjects = new Set();
  const stats = {
    count: 0,
    region: {},
    object: {},
    material: {},
    thumb: { stone: 0, wood: 0, metal: 0, other: 0 },
    translation: 0,
    latin: 0,
    lost: 0,
  };

  const sorted = [...records].sort((a, b) => a.id.localeCompare(b.id));
  for (const rec of sorted) {
    const { region, subregion } = classifyRegion(rec, rec.corpus);
    const { group: objGroup, unmapped } = classifyObjectGroup(
      rec.object?.object_type_en,
      objectGroupsTable,
    );
    if (unmapped) unmappedObjectTypes.add(unmapped);
    const matGroup = classifyMaterial(
      rec.object?.material_en,
      rec.object?.material_type_en,
    );
    const thumbAudit = auditDefaultThumbnail(
      rec.object?.material_type_en,
      rec.object?.material_en,
      rec.object?.object_type_en,
      thumbRules,
    );
    if (thumbAudit.unknownMaterial) unknownThumbMaterials.add(thumbAudit.unknownMaterial);
    if (thumbAudit.unknownStoneObject) {
      unknownThumbStoneObjects.add(thumbAudit.unknownStoneObject);
    }

    let flags = 0;
    if (hasEnglishTranslation(rec.readings)) {
      flags |= FACET_FLAG_TRANSLATION;
      stats.translation += 1;
    }
    if (latinIds.has(rec.id)) {
      flags |= FACET_FLAG_LATIN;
      stats.latin += 1;
    }
    if (rec.object?.lost) {
      flags |= FACET_FLAG_LOST;
      stats.lost += 1;
    }

    const rIdx = regionIdxMap.get(region) ?? regionIdxMap.get("not-known");
    const sIdx = getSubIdx(subregion);
    const oIdx = objIdxMap.get(objGroup) ?? objIdxMap.get("other");
    const mIdx = matIdxMap.get(matGroup) ?? matIdxMap.get("other");
    const tIdx = thumbIdxMap.get(thumbAudit.kind) ?? thumbIdxMap.get("other");

    entries[rec.id] = [rIdx, sIdx, oIdx, mIdx, flags, tIdx];
    stats.count += 1;
    stats.region[region] = (stats.region[region] ?? 0) + 1;
    stats.object[objGroup] = (stats.object[objGroup] ?? 0) + 1;
    stats.material[matGroup] = (stats.material[matGroup] ?? 0) + 1;
    stats.thumb[thumbAudit.kind] = (stats.thumb[thumbAudit.kind] ?? 0) + 1;
  }

  return {
    payload: {
      format: 1,
      regions: REGION_ORDER,
      subregions,
      objects: OBJECT_GROUP_ORDER,
      materials: MATERIAL_GROUP_ORDER,
      thumbs: DEFAULT_THUMB_ORDER,
      entries,
    },
    stats,
    unmappedObjectTypes: Array.from(unmappedObjectTypes).sort(),
    unknownThumbMaterials: Array.from(unknownThumbMaterials).sort(),
    unknownThumbStoneObjects: Array.from(unknownThumbStoneObjects).sort(),
  };
}
