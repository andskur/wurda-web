import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_THUMB_ORDER,
  auditDefaultThumbnail,
  buildInscriptionsThumbs,
  classifyDefaultThumbnail,
  loadDefaultThumbnailRules,
} from "../defaultThumbnails.mjs";

const rootDir = path.resolve(import.meta.dirname, "../..");
const rules = loadDefaultThumbnailRules(rootDir);

describe("defaultThumbnails", () => {
  it("loads a valid, normalized rule table", () => {
    const valid = new Set(DEFAULT_THUMB_ORDER);
    for (const [mat, kind] of Object.entries(rules.materials)) {
      expect(mat).toBe(mat.trim().toLowerCase());
      expect(valid.has(kind), `Invalid kind "${kind}" for "${mat}"`).toBe(true);
    }
    expect(Array.isArray(rules.stone_materials)).toBe(true);
    for (const mat of rules.stone_materials) {
      expect(mat).toBe(mat.trim().toLowerCase());
    }
    for (const key of ["other_overrides", "stone_exact", "stone_substrings", "other_substrings"]) {
      const items = rules.stone_objects[key];
      expect(Array.isArray(items)).toBe(true);
      expect(items.length).toBeGreaterThan(0);
      for (const item of items) {
        expect(item).toBe(item.trim().toLowerCase());
      }
    }
  });

  it("maps material_type_en and falls back to material_en when material_type_en is empty", () => {
    expect(classifyDefaultThumbnail("wood", null, "stick", rules)).toBe("wood");
    expect(classifyDefaultThumbnail("bone/horn", null, "comb", rules)).toBe("wood");
    expect(classifyDefaultThumbnail("metal", null, "brooch", rules)).toBe("metal");
    expect(classifyDefaultThumbnail("plaster", null, "wall inscription", rules)).toBe("other");
    expect(classifyDefaultThumbnail("other", null, "brick", rules)).toBe("other");
    expect(classifyDefaultThumbnail("unknown", null, "unknown", rules)).toBe("other");

    // Continental and Old English packs populate material_en only.
    expect(classifyDefaultThumbnail(null, "yew", "tool/implement", rules)).toBe("wood");
    expect(classifyDefaultThumbnail("", "ivory", "other object", rules)).toBe("wood");
    expect(classifyDefaultThumbnail(null, "silver", "personal adornment", rules)).toBe("metal");
    expect(classifyDefaultThumbnail(null, "copper alloy", "other object", rules)).toBe("metal");
    expect(classifyDefaultThumbnail(null, "gold alloy", null, rules)).toBe("metal");
    expect(classifyDefaultThumbnail(null, "amber", "personal adornment", rules)).toBe("other");
    expect(classifyDefaultThumbnail(null, "lime", "edifice", rules)).toBe("other");
    expect(classifyDefaultThumbnail(null, "sandstone", "stone", rules)).toBe("other");
    expect(classifyDefaultThumbnail(null, "sandstone", "runestone", rules)).toBe("stone");
    expect(classifyDefaultThumbnail(null, "marble", "edifice", rules)).toBe("other");
    expect(classifyDefaultThumbnail(null, "limestone", "tool/implement", rules)).toBe("other");
  });

  it("classifies stone monuments and crosses as stone, and other/ambiguous stone objects as other", () => {
    for (const obj of [
      "runestone",
      "fragment of runestone",
      "2 fragments of runestone",
      "picture stone with runes",
      "runestone in picture-stone form",
      "bedrock",
      "rock face",
      "vertical rock face",
      "runic rock surface",
      "grounded boulder",
      "earth-fast boulder",
      "erratic boulder",
      "stone cross",
      "fragment of stone cross",
      "memorial cross",
      "ring cross",
      "broken cross",
      "cross",
      "memorial stone",
      "monolith",
    ]) {
      expect(auditDefaultThumbnail("stone", null, obj, rules), obj).toEqual({
        kind: "stone",
        unknownMaterial: null,
        unknownStoneObject: null,
      });
    }

    for (const obj of [
      "grave slab",
      "fragment of grave slab",
      "wall stone",
      "ashlar",
      "baptismal font",
      "spindle whorl",
      "whetstone",
      "loom weight",
      "stone axe",
      "runestone, possibly a grave slab",
      "fragment of runestone or grave slab",
      "fragment of runestone, net sinker?",
      "cross meant to lie flat",
      "five-sided prism",
      "burial mound",
      "piece of slate",
      "edifice",
      "tool/implement",
    ]) {
      expect(auditDefaultThumbnail("stone", null, obj, rules), obj).toEqual({
        kind: "other",
        unknownMaterial: null,
        unknownStoneObject: null,
      });
    }
  });

  it("falls back to other and reports unknown materials and unknown stone objects", () => {
    expect(auditDefaultThumbnail(null, null, null, rules)).toEqual({
      kind: "other",
      unknownMaterial: null,
      unknownStoneObject: null,
    });
    expect(auditDefaultThumbnail("", "", "runestone", rules)).toEqual({
      kind: "other",
      unknownMaterial: null,
      unknownStoneObject: null,
    });
    expect(auditDefaultThumbnail("stone", null, null, rules)).toEqual({
      kind: "other",
      unknownMaterial: null,
      unknownStoneObject: null,
    });
    expect(auditDefaultThumbnail("obsidian", null, "blade", rules)).toEqual({
      kind: "other",
      unknownMaterial: "obsidian",
      unknownStoneObject: null,
    });
    expect(auditDefaultThumbnail("stone", null, "mystery relic", rules)).toEqual({
      kind: "other",
      unknownMaterial: null,
      unknownStoneObject: "mystery relic",
    });
  });

  it("covers all materials and stone objects in fixture inscriptions", () => {
    const fixtureDirs = [
      path.join(rootDir, "scripts/fixtures/viking-age/inscriptions-viking"),
      path.join(rootDir, "scripts/fixtures/gotland-finds/inscriptions-gotland"),
    ];
    const unknownMaterials = new Set<string>();
    const unknownStoneObjects = new Set<string>();
    for (const dir of fixtureDirs) {
      if (!fs.existsSync(dir)) continue;
      for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json"))) {
        const rec = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as {
          object?: {
            material_type_en?: string | null;
            material_en?: string | null;
            object_type_en?: string | null;
          };
        };
        const res = auditDefaultThumbnail(
          rec.object?.material_type_en,
          rec.object?.material_en,
          rec.object?.object_type_en,
          rules,
        );
        if (res.unknownMaterial) unknownMaterials.add(res.unknownMaterial);
        if (res.unknownStoneObject) unknownStoneObjects.add(res.unknownStoneObject);
      }
    }
    expect(Array.from(unknownMaterials)).toEqual([]);
    expect(Array.from(unknownStoneObjects)).toEqual([]);
  });

  it("builds a sorted sibling thumbs payload and reports unknown inputs", () => {
    const built = buildInscriptionsThumbs(
      [
        {
          id: "x-3",
          object: { material_type_en: "stone", object_type_en: "runestone" },
        },
        {
          id: "x-1",
          object: { material_type_en: "unseen-material", object_type_en: "amulet" },
        },
        {
          id: "x-2",
          object: { material_type_en: "stone", object_type_en: "mystery relic" },
        },
        {
          id: "x-4",
          object: { material_type_en: "wood", object_type_en: "stick" },
        },
        {
          id: "x-5",
          object: { material_type_en: "metal", object_type_en: "brooch" },
        },
      ],
      rules,
    );
    expect(built.payload.format).toBe(1);
    expect(built.payload.kinds).toEqual(["stone", "wood", "metal", "other"]);
    expect(Object.keys(built.payload.entries)).toEqual(["x-1", "x-2", "x-3", "x-4", "x-5"]);
    expect(built.payload.entries).toEqual({
      "x-1": 3,
      "x-2": 3,
      "x-3": 0,
      "x-4": 1,
      "x-5": 2,
    });
    expect(built.stats).toEqual({ count: 5, stone: 1, wood: 1, metal: 1, other: 2 });
    expect(built.unknownMaterials).toEqual(["unseen-material"]);
    expect(built.unknownStoneObjects).toEqual(["mystery relic"]);
  });
});
