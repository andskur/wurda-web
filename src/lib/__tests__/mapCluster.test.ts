import { describe, expect, it } from "vitest";

import type { InscriptionSummary } from "../../wasm/pkg/web/types";
import { groupIntoSpots, isEarlierAge, layoutMapLabels, spotRadius } from "../mapCluster";
import { resolveInscriptionPoint, type MapPointsFile } from "../mapData";
import { projectLonLat } from "../mapProjection";

function makeIns(
  id: string,
  signum: string,
  corpus: string,
  place = "Lund",
  extra: Partial<InscriptionSummary["find_place"]> = {},
): InscriptionSummary {
  return {
    id,
    signum,
    corpus,
    find_place: {
      place,
      parish: null,
      district: null,
      municipality: null,
      country: "SE",
      ...extra,
    },
    object_type_sv: null,
    object_type_en: "Runestone",
    dating: { text: "V", period: "viking_age", year_from: 1000, year_to: 1050 },
    transliteration: "stain",
    runes: null,
    attests_count: 1,
  };
}

describe("mapData & mapCluster", () => {
  it("never resolves a point for unknown_provenance and prefers embedded RuneS coords", () => {
    const points: MapPointsFile = {
      format_version: 1,
      version: "2026.12.28-1",
      points: {
        "u-1": [59.5, 18.0, 0],
        "unk-1": [59.0, 18.0, 3],
      },
    };
    expect(
      resolveInscriptionPoint(makeIns("unk-1", "U 999", "viking-age", "?", { unknown_provenance: true }), points),
    ).toBeNull();

    const embedded = resolveInscriptionPoint(
      makeIns("sg-1", "SG 1", "continental", "Schleswig", {
        coordinates: { lat: 54.5, lon: 9.5 },
      }),
      points,
    );
    expect(embedded?.lat).toBe(54.5);
    expect(embedded?.origin).toBe(0);

    const fromFile = resolveInscriptionPoint(makeIns("u-1", "U 1", "viking-age"), points);
    expect(fromFile?.lat).toBe(59.5);
  });

  it("groups inscriptions at the same spot and tracks earlier ages and hand-placed spots", () => {
    const a = makeIns("dr-1", "DR 1", "viking-age", "Lund");
    const b = makeIns("dr-2", "DR 2", "viking-age", "Lund");
    const c = makeIns("n-kj91", "N KJ91", "scandinavia", "Tørvika");
    const d = makeIns("n-288", "N 288", "medieval", "Bergen");
    const xy1 = projectLonLat(13.19, 55.7);
    const xy2 = projectLonLat(6.17, 60.3);
    const xy3 = projectLonLat(5.32, 60.39);
    const map = new Map([
      ["dr-1", { lat: 55.7, lon: 13.19, x: xy1.x, y: xy1.y, origin: 0 as const }],
      ["dr-2", { lat: 55.7, lon: 13.19, x: xy1.x, y: xy1.y, origin: 0 as const }],
      ["n-kj91", { lat: 60.3, lon: 6.17, x: xy2.x, y: xy2.y, origin: 2 as const }],
      ["n-288", { lat: 60.39, lon: 5.32, x: xy3.x, y: xy3.y, origin: 3 as const }],
    ]);

    const spots = groupIntoSpots([a, b, c, d], [], map);
    expect(spots).toHaveLength(3);
    const lund = spots.find((s) => s.placeLabel === "Lund")!;
    expect(lund.activeIds).toEqual(["dr-1", "dr-2"]);
    expect(lund.allPlacedByHand).toBe(false);
    expect(lund.allPlacedBySite).toBe(false);
    const kj91 = spots.find((s) => s.placeLabel === "Tørvika")!;
    expect(kj91.allPlacedByHand).toBe(true);
    expect(kj91.hasPlacedBySite).toBe(false);
    const bergen = spots.find((s) => s.placeLabel === "Bergen")!;
    expect(bergen.hasPlacedBySite).toBe(true);
    expect(bergen.allPlacedBySite).toBe(true);
    expect(bergen.allPlacedByHand).toBe(false);

    expect(isEarlierAge(c, "viking")).toBe(true);
    expect(isEarlierAge(a, "viking")).toBe(false);
    expect(spotRadius(121)).toBeGreaterThan(spotRadius(1));
  });

  it("prevents overlapping labels", () => {
    const xy = projectLonLat(13.19, 55.7);
    const spots = [
      {
        key: "1",
        lat: 55.7,
        lon: 13.19,
        x: xy.x,
        y: xy.y,
        placeLabel: "Lund",
        activeIds: Array.from({ length: 121 }, (_, i) => `a${i}`),
        earlierIds: [],
        hasPlacedByHand: false,
        allPlacedByHand: false,
        hasPlacedBySite: false,
        allPlacedBySite: false,
      },
      {
        key: "2",
        lat: 55.701,
        lon: 13.191,
        x: xy.x + 1,
        y: xy.y + 1,
        placeLabel: "Lund nearby",
        activeIds: Array.from({ length: 10 }, (_, i) => `b${i}`),
        earlierIds: [],
        hasPlacedByHand: false,
        allPlacedByHand: false,
        hasPlacedBySite: false,
        allPlacedBySite: false,
      },
    ];
    const labels = layoutMapLabels(spots, { cx: xy.x, cy: xy.y, zoom: 2.0 }, 800, 600);
    const lundLabels = labels.filter((l) => l.kind === "place");
    expect(lundLabels).toHaveLength(1);
    expect(lundLabels[0].text).toBe("Lund (121)");
  });

  it("preserves origin 2 and 3 approximate flags on earlier/nearby-only spots", () => {
    const exact = makeIns("u-1", "U 1", "viking-age", "Stockholm");
    const hand = makeIns("n-kj91", "N KJ91", "scandinavia", "Tørvika");
    const site = makeIns("n-288", "N 288", "medieval", "Bergen");
    const xy1 = projectLonLat(18.06, 59.33);
    const xy2 = projectLonLat(6.17, 60.3);
    const xy3 = projectLonLat(5.32, 60.39);
    const map = new Map([
      ["u-1", { lat: 59.33, lon: 18.06, x: xy1.x, y: xy1.y, origin: 0 as const }],
      ["n-kj91", { lat: 60.3, lon: 6.17, x: xy2.x, y: xy2.y, origin: 2 as const }],
      ["n-288", { lat: 60.39, lon: 5.32, x: xy3.x, y: xy3.y, origin: 3 as const }],
    ]);

    const spots = groupIntoSpots([], [exact, hand, site], map);
    expect(spots).toHaveLength(3);
    const exactSpot = spots.find((s) => s.placeLabel === "Stockholm")!;
    expect(exactSpot.allPlacedByHand).toBe(false);
    expect(exactSpot.allPlacedBySite).toBe(false);
    const handSpot = spots.find((s) => s.placeLabel === "Tørvika")!;
    expect(handSpot.hasPlacedByHand).toBe(true);
    expect(handSpot.allPlacedByHand).toBe(true);
    const siteSpot = spots.find((s) => s.placeLabel === "Bergen")!;
    expect(siteSpot.hasPlacedBySite).toBe(true);
    expect(siteSpot.allPlacedBySite).toBe(true);
  });
});
