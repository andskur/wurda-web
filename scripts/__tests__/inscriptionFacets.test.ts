import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  buildInscriptionsFacets,
  classifyMaterial,
  classifyObjectGroup,
  classifyRegion,
  hasEnglishTranslation,
  loadLatinIds,
  loadObjectGroupsTable,
  OBJECT_GROUP_ORDER,
} from "../inscriptionFacets.mjs";

const rootDir = path.resolve(import.meta.dirname, "../..");

describe("inscriptionFacets", () => {
  it("loads a valid object-groups table with only known group slugs", () => {
    const table = loadObjectGroupsTable(rootDir);
    const allowed = new Set(OBJECT_GROUP_ORDER);
    const entries = Object.entries(table);
    expect(entries.length).toBeGreaterThan(700);
    for (const [key, group] of entries) {
      expect(key).toBe(key.toLowerCase());
      expect(allowed.has(group), `Unknown group "${group}" for "${key}"`).toBe(true);
    }
    // Spot-check bug fixes from rough trial regexes
    expect(classifyObjectGroup("bowl", table).group).toBe("tools");
    expect(classifyObjectGroup("weaving sword", table).group).toBe("tools");
    expect(classifyObjectGroup("bridge of a rote (stringed instrument)", table).group).toBe("tools");
    expect(classifyObjectGroup("staved bowl bottom [1]", table).group).toBe("tools");
    expect(classifyObjectGroup("runestone, dressed as building stone", table).group).toBe("runestones");
    expect(classifyObjectGroup("runestone, triangular in cross-section", table).group).toBe("runestones");
    expect(classifyObjectGroup("door ring", table).group).toBe("churches");
    expect(classifyObjectGroup("box brooch", table).group).toBe("jewellery");
    expect(classifyObjectGroup("plaster inscription scratched with a knife", table).group).toBe("churches");
    expect(classifyObjectGroup("personal adornment", table).group).toBe("jewellery");
    // Unmapped future type falls into "other" and reports its name
    const unknown = classifyObjectGroup("mystery future widget", table);
    expect(unknown).toEqual({ group: "other", unmapped: "mystery future widget" });
  });

  it("loads 250 sorted latin/mixed inscription IDs", () => {
    const ids = Array.from(loadLatinIds(rootDir));
    expect(ids.length).toBe(250);
    expect(ids).toEqual([...ids].sort());
  });

  it("classifies regions, second-level divisions, materials, and Unicode English translations", () => {
    expect(
      classifyRegion({ signum: "U 123", object: { find_place: { country: "SE" } } }),
    ).toEqual({ region: "sweden", subregion: "Uppland" });
    expect(
      classifyRegion({ signum: "N B149", object: { find_place: { country: "NO", district: "?", municipality: "Bergen" } } }),
    ).toEqual({ region: "norway", subregion: "Bergen" });
    expect(
      classifyRegion({ signum: "DR 42", object: { find_place: { country: "DK", district: "Tørring hd, Nørrejylland" } } }),
    ).toEqual({ region: "denmark", subregion: "North Jutland" });
    expect(
      classifyRegion({ signum: "RU Melnikova2001;196", object: { find_place: { country: "RU" } } }),
    ).toEqual({ region: "eastern-europe", subregion: "Russia" });
    expect(
      classifyRegion({ signum: "SG 97", corpus: "continental", object: { find_place: { country: null } } }),
    ).toEqual({ region: "germany", subregion: "" });
    expect(
      classifyRegion({ signum: "OE F 3", corpus: "old-english", object: { find_place: { country: null } } }),
    ).toEqual({ region: "britain-and-ireland", subregion: "England" });
    expect(
      classifyRegion({ signum: "DR M1", object: { find_place: { country: null } } }),
    ).toEqual({ region: "not-known", subregion: "" });

    expect(classifyMaterial("gold", "metal")).toBe("gold");
    expect(classifyMaterial("oak wood", "wood")).toBe("wood");
    expect(classifyMaterial("antler", null)).toBe("bone");
    expect(classifyMaterial(null, "metal")).toBe("other-metal");
    expect(classifyMaterial(null, null)).toBe("other");

    // Unicode letters must count as translations (e.g. "Jón", "I, Æhæ.")
    expect(hasEnglishTranslation([{ kind: "english", text: "§A Jón §B Jón" }])).toBe(true);
    expect(hasEnglishTranslation([{ kind: "translation_en", text: "I, Æhæ." }])).toBe(true);
    expect(hasEnglishTranslation([{ kind: "english", text: "..." }])).toBe(false);
    expect(hasEnglishTranslation([{ kind: "fornspr", text: "stain" }])).toBe(false);
  });

  it("reports every unmapped object_type_en and unknown default thumbnail inputs in buildInscriptionsFacets", () => {
    const table = loadObjectGroupsTable(rootDir);
    const {
      payload,
      stats,
      unmappedObjectTypes,
      unknownThumbMaterials,
      unknownThumbStoneObjects,
    } = buildInscriptionsFacets(
      [
        {
          id: "x-1",
          signum: "U 1",
          corpus: "viking-age",
          object: {
            object_type_en: "unseen-object-alpha",
            material_type_en: "unseen-material",
            find_place: { country: "SE" },
            lost: true,
          },
          readings: [{ kind: "english", text: "Hello" }],
        },
        {
          id: "x-2",
          signum: "U 2",
          corpus: "viking-age",
          object: {
            object_type_en: "mystery relic",
            material_type_en: "stone",
            find_place: { country: "SE" },
          },
          readings: [],
        },
        {
          id: "x-3",
          signum: "U 3",
          corpus: "viking-age",
          object: {
            object_type_en: "runestone",
            material_type_en: "stone",
            find_place: { country: "SE" },
          },
          readings: [],
        },
      ],
      { objectGroupsTable: table, latinIds: new Set(["x-1"]) },
    );
    expect(unmappedObjectTypes).toEqual(["mystery relic", "unseen-object-alpha"]);
    expect(unknownThumbMaterials).toEqual(["unseen-material"]);
    expect(unknownThumbStoneObjects).toEqual(["mystery relic"]);
    expect(payload.thumbs).toEqual(["stone", "wood", "metal", "other"]);
    expect(payload.entries["x-1"]).toEqual([0, 1, 11, 8, 7, 3]);
    expect(payload.entries["x-2"]).toEqual([0, 1, 11, 0, 0, 3]);
    expect(payload.entries["x-3"]).toEqual([0, 1, 0, 0, 0, 0]);
    expect(stats.thumb).toEqual({ stone: 1, wood: 0, metal: 0, other: 2 });
  });

  it("covers all object types in fixture inscriptions when fixture JSON files exist", () => {
    const table = loadObjectGroupsTable(rootDir);
    const fixtureDirs = [
      path.join(rootDir, "scripts/fixtures/viking-age/inscriptions-viking"),
      path.join(rootDir, "scripts/fixtures/gotland-finds/inscriptions-gotland"),
    ];
    const unmapped = new Set<string>();
    for (const dir of fixtureDirs) {
      if (!fs.existsSync(dir)) continue;
      for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json"))) {
        const rec = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as {
          object?: { object_type_en?: string | null };
        };
        const res = classifyObjectGroup(rec.object?.object_type_en, table);
        if (res.unmapped) unmapped.add(res.unmapped);
      }
    }
    expect(Array.from(unmapped)).toEqual([]);
  });
});
