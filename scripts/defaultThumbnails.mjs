import fs from "node:fs";
import path from "node:path";

export const DEFAULT_THUMB_ORDER = ["stone", "wood", "metal", "other"];

function clean(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function loadDefaultThumbnailRules(rootDir) {
  const filePath = path.join(rootDir, "scripts", "data", "default-thumbnail-rules.json");
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

/**
 * Classifies an inscription's default drawing kind ("stone", "wood", "metal", or "other")
 * from its material and object type. Never guesses: missing or unclear values use "other".
 */
export function auditDefaultThumbnail(materialTypeEn, materialEn, objectTypeEn, rules) {
  const mat = clean(materialTypeEn) || clean(materialEn);
  const obj = clean(objectTypeEn);

  if (!mat) {
    return { kind: "other", unknownMaterial: null, unknownStoneObject: null };
  }

  if (Object.hasOwn(rules.materials, mat)) {
    return { kind: rules.materials[mat], unknownMaterial: null, unknownStoneObject: null };
  }

  const stoneMaterials = rules.stone_materials ?? ["stone"];
  if (!stoneMaterials.includes(mat)) {
    return { kind: "other", unknownMaterial: mat, unknownStoneObject: null };
  }

  if (!obj) {
    return { kind: "other", unknownMaterial: null, unknownStoneObject: null };
  }

  const stoneRules = rules.stone_objects;
  if (stoneRules.other_overrides.some((token) => obj.includes(token))) {
    return { kind: "other", unknownMaterial: null, unknownStoneObject: null };
  }
  if (stoneRules.stone_exact.includes(obj)) {
    return { kind: "stone", unknownMaterial: null, unknownStoneObject: null };
  }
  if (stoneRules.stone_substrings.some((token) => obj.includes(token))) {
    return { kind: "stone", unknownMaterial: null, unknownStoneObject: null };
  }
  if (stoneRules.other_substrings.some((token) => obj.includes(token))) {
    return { kind: "other", unknownMaterial: null, unknownStoneObject: null };
  }

  return { kind: "other", unknownMaterial: null, unknownStoneObject: obj };
}

export function classifyDefaultThumbnail(materialTypeEn, materialEn, objectTypeEn, rules) {
  return auditDefaultThumbnail(materialTypeEn, materialEn, objectTypeEn, rules).kind;
}

/**
 * Builds the compact sibling JSON mapping each sorted inscription id to its
 * default drawing index (0=stone, 1=wood, 2=metal, 3=other).
 */
export function buildInscriptionsThumbs(records, rules) {
  const idxMap = new Map(DEFAULT_THUMB_ORDER.map((k, i) => [k, i]));
  const entries = {};
  const unknownMaterials = new Set();
  const unknownStoneObjects = new Set();
  const stats = { count: 0, stone: 0, wood: 0, metal: 0, other: 0 };

  const sorted = [...records].sort((a, b) => a.id.localeCompare(b.id));
  for (const rec of sorted) {
    const audit = auditDefaultThumbnail(
      rec.object?.material_type_en,
      rec.object?.material_en,
      rec.object?.object_type_en,
      rules,
    );
    if (audit.unknownMaterial) unknownMaterials.add(audit.unknownMaterial);
    if (audit.unknownStoneObject) unknownStoneObjects.add(audit.unknownStoneObject);

    entries[rec.id] = idxMap.get(audit.kind) ?? idxMap.get("other");
    stats.count += 1;
    stats[audit.kind] += 1;
  }

  return {
    payload: {
      format: 1,
      kinds: DEFAULT_THUMB_ORDER,
      entries,
    },
    stats,
    unknownMaterials: Array.from(unknownMaterials).sort(),
    unknownStoneObjects: Array.from(unknownStoneObjects).sort(),
  };
}
