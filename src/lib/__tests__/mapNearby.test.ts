import { describe, expect, it } from "vitest";

import type { InscriptionSummary } from "../../wasm/pkg/web/types";
import type { ResolvedInscriptionPoint } from "../mapData";
import { findNearbyInscriptions } from "../mapNearby";
import { projectLonLat } from "../mapProjection";

function makeIns(id: string, signum: string, unknown = false): InscriptionSummary {
  return {
    id,
    signum,
    corpus: "viking-age",
    find_place: {
      place: signum,
      parish: null,
      district: null,
      municipality: null,
      country: "SE",
      unknown_provenance: unknown,
    },
    object_type_sv: null,
    object_type_en: "Runestone",
    dating: { text: "V", period: "viking_age", year_from: 1000, year_to: 1050 },
    transliteration: "stain",
    runes: null,
    attests_count: 1,
  };
}

function pt(lon: number, lat: number): ResolvedInscriptionPoint {
  const xy = projectLonLat(lon, lat);
  return { lat, lon, x: xy.x, y: xy.y, origin: 0 };
}

describe("findNearbyInscriptions", () => {
  it("returns empty when self has no point", () => {
    expect(findNearbyInscriptions("u-344", null, [makeIns("u-1", "U 1")], new Map())).toEqual([]);
  });

  it("returns up to 4 closest finds excluding self and unknown provenance", () => {
    const selfPt = pt(18.1, 59.6);
    const items = [
      makeIns("u-344", "U 344"),
      makeIns("u-near1", "U 1"),
      makeIns("u-near2", "U 2"),
      makeIns("u-near3", "U 3"),
      makeIns("u-near4", "U 4"),
      makeIns("u-far", "U 5"),
      makeIns("u-unk", "U 6", true),
      makeIns("u-nopoint", "U 7"),
    ];
    const map = new Map<string, ResolvedInscriptionPoint>([
      ["u-344", selfPt],
      ["u-near1", pt(18.11, 59.6)],
      ["u-near2", pt(18.12, 59.61)],
      ["u-near3", pt(18.15, 59.62)],
      ["u-near4", pt(18.2, 59.65)],
      ["u-far", pt(13.19, 55.7)],
      ["u-unk", pt(18.101, 59.6)],
    ]);

    const nearby = findNearbyInscriptions("u-344", selfPt, items, map, 4);
    expect(nearby.map((n) => n.inscription.id)).toEqual([
      "u-near1",
      "u-near2",
      "u-near3",
      "u-near4",
    ]);
  });
});
