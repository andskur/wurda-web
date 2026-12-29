import { describe, expect, it } from "vitest";

import type { InscriptionSummary } from "../../wasm/pkg/web/types";
import {
  ageForCollection,
  ageRequiresOptionalPack,
  buildInscriptionsScopeKey,
  buildInscriptionsUrl,
  countActiveMobileFilters,
  countByAge,
  countByRegion,
  formatInscriptionsCount,
  formatInscriptionsEmptyMessage,
  formatNarrowRowMeta,
  matchesAge,
  matchesPhotoFilter,
  matchesRegion,
  parseAgeParam,
  parseRegionParam,
  parseViewParam,
  parseWordParam,
  regionForInscription,
} from "../inscriptionsFilter";

function makePlace(country: string | null) {
  return {
    place: null,
    parish: null,
    district: null,
    municipality: null,
    country,
    unknown_provenance: false,
  };
}

function makeIns(overrides: Partial<InscriptionSummary> = {}): InscriptionSummary {
  return {
    id: overrides.id ?? "test-1",
    signum: overrides.signum ?? "DR 1",
    corpus: overrides.corpus ?? "scandinavia",
    corpus_label: overrides.corpus_label ?? null,
    title_en: overrides.title_en ?? null,
    title_de: overrides.title_de ?? null,
    region_label: overrides.region_label ?? null,
    find_place: overrides.find_place ?? makePlace(null),
    object_type_sv: overrides.object_type_sv ?? null,
    object_type_en: overrides.object_type_en ?? null,
    dating: overrides.dating ?? {
      period: "",
      text: "",
      year_from: null,
      year_to: null,
    },
    transliteration: overrides.transliteration ?? "",
    runes: overrides.runes ?? null,
    attests_count: overrides.attests_count ?? 0,
    ...(overrides.rune_variant ? { rune_variant: overrides.rune_variant } : {}),
    ...(overrides.source ? { source: overrides.source } : {}),
  };
}

describe("inscriptionsFilter", () => {
  it("maps known collections to ages and leaves unknown collections unmapped", () => {
    expect(ageForCollection("scandinavia")).toBe("early");
    expect(ageForCollection("continental")).toBe("early");
    expect(ageForCollection("old-english")).toBe("anglo-saxon");
    expect(ageForCollection("viking-age")).toBe("viking");
    expect(ageForCollection("medieval")).toBe("medieval");
    expect(ageForCollection("gotland-medieval")).toBe("medieval");
    expect(ageForCollection("unknown-future-pack")).toBeNull();
  });

  it("maps old-english to Anglo-Saxon runes and includes unknown collections under All ages only", () => {
    const oe = makeIns({ id: "oe-1", corpus: "old-english" });
    expect(matchesAge(oe, "all")).toBe(true);
    expect(matchesAge(oe, "anglo-saxon")).toBe(true);
    expect(matchesAge(oe, "early")).toBe(false);
    expect(matchesAge(oe, "viking")).toBe(false);
    expect(matchesAge(oe, "medieval")).toBe(false);

    const unknown = makeIns({ id: "x-1", corpus: "unknown-future-pack" });
    expect(matchesAge(unknown, "all")).toBe(true);
    expect(matchesAge(unknown, "anglo-saxon")).toBe(false);
    expect(matchesAge(unknown, "early")).toBe(false);
    expect(matchesAge(unknown, "viking")).toBe(false);
    expect(matchesAge(unknown, "medieval")).toBe(false);

    const counts = countByAge([oe, unknown, makeIns({ id: "sc-1", corpus: "scandinavia" })]);
    expect(counts).toEqual({ all: 3, early: 1, "anglo-saxon": 1, viking: 0, medieval: 0 });
  });

  it("maps countries and continental records to regions", () => {
    const place = makePlace;

    expect(regionForInscription(makeIns({ find_place: place("SE") }))).toBe("sweden");
    expect(regionForInscription(makeIns({ find_place: place("DK") }))).toBe("denmark");
    expect(regionForInscription(makeIns({ find_place: place("NO") }))).toBe("norway");
    expect(regionForInscription(makeIns({ find_place: place("GB") }))).toBe("british-isles");
    expect(regionForInscription(makeIns({ find_place: place("IE") }))).toBe("british-isles");
    expect(regionForInscription(makeIns({ find_place: place("IM") }))).toBe("british-isles");
    expect(regionForInscription(makeIns({ find_place: place("IS") }))).toBe("north-atlantic");
    expect(regionForInscription(makeIns({ find_place: place("GL") }))).toBe("north-atlantic");
    expect(regionForInscription(makeIns({ find_place: place("FO") }))).toBe("north-atlantic");
    expect(regionForInscription(makeIns({ find_place: place("DE") }))).toBe("germany");
    expect(regionForInscription(makeIns({ find_place: place("NL") }))).toBe("germany");
    expect(regionForInscription(makeIns({ find_place: place("FR") }))).toBe("germany");
    expect(
      regionForInscription(makeIns({ corpus: "continental", find_place: place(null) })),
    ).toBe("germany");
    expect(regionForInscription(makeIns({ find_place: place("PL") }))).toBe("other");
    expect(regionForInscription(makeIns({ find_place: place(null) }))).toBe("other");
  });

  it("counts regions scoped to the chosen age and matches correctly", () => {
    const place = makePlace;
    const list = [
      makeIns({ id: "1", corpus: "scandinavia", find_place: place("SE") }),
      makeIns({ id: "2", corpus: "continental", find_place: place(null) }),
      makeIns({ id: "3", corpus: "viking-age", find_place: place("GB") }),
      makeIns({ id: "4", corpus: "medieval", find_place: place("NO") }),
      makeIns({ id: "5", corpus: "gotland-medieval", find_place: place("SE") }),
    ];

    expect(countByRegion(list, "early")).toEqual({
      all: 2,
      sweden: 1,
      denmark: 0,
      norway: 0,
      "british-isles": 0,
      "north-atlantic": 0,
      germany: 1,
      other: 0,
    });
    expect(countByRegion(list, "medieval").sweden).toBe(1);
    expect(countByRegion(list, "medieval").norway).toBe(1);
    expect(matchesRegion(list[1], "germany")).toBe(true);
    expect(matchesRegion(list[1], "other")).toBe(false);
  });

  it("parses and builds inscription filter URLs", () => {
    expect(parseAgeParam("viking")).toBe("viking");
    expect(parseAgeParam("  EARLY ")).toBe("early");
    expect(parseAgeParam("bogus")).toBeNull();
    expect(parseRegionParam("north-atlantic")).toBe("north-atlantic");
    expect(parseRegionParam("unknown")).toBeNull();

    expect(buildInscriptionsUrl("viking", "norway")).toBe("/inscriptions?age=viking&region=norway");
    expect(buildInscriptionsUrl("early", "all")).toBe("/inscriptions?age=early");
    expect(buildInscriptionsUrl("viking", "all", { view: "map" })).toBe(
      "/inscriptions?age=viking&view=map",
    );
    expect(buildInscriptionsUrl("all", "all", { view: "map", word: "non/steinn-1" })).toBe(
      "/inscriptions?age=all&view=map&word=non%2Fsteinn-1",
    );
    expect(parseViewParam("map")).toBe("map");
    expect(parseViewParam("MAP")).toBe("map");
    expect(parseViewParam("list")).toBe("list");
    expect(parseViewParam(null)).toBe("list");
    expect(parseViewParam("other")).toBe("list");
    expect(parseWordParam("non/steinn-1")).toBe("non/steinn-1");
    expect(parseWordParam("gem-pro/harjaz")).toBe("gem-pro/harjaz");
    expect(parseWordParam("bad")).toBeNull();
    expect(parseWordParam(null)).toBeNull();

    expect(ageRequiresOptionalPack("early")).toBe(false);
    expect(ageRequiresOptionalPack("anglo-saxon")).toBe(false);
    expect(ageRequiresOptionalPack("viking")).toBe(true);
    expect(ageRequiresOptionalPack("medieval")).toBe(true);
    expect(ageRequiresOptionalPack("all")).toBe(true);
  });

  it("formats inscription count lines with Show all total when scoped to one age", () => {
    expect(
      formatInscriptionsCount({
        filteredCount: 429,
        scopedCount: 429,
        totalCount: 6686,
        age: "early",
        region: "all",
        hasActiveFilter: false,
      }),
    ).toEqual({
      summary: "Showing 429 inscriptions (Early runes)",
      showAllCount: 6686,
    });

    expect(
      formatInscriptionsCount({
        filteredCount: 7,
        scopedCount: 429,
        totalCount: 6686,
        age: "early",
        region: "all",
        hasActiveFilter: true,
      }),
    ).toEqual({
      summary: "Showing 7 of 429 inscriptions (Early runes)",
      showAllCount: 6686,
    });

    expect(
      formatInscriptionsCount({
        filteredCount: 126,
        scopedCount: 126,
        totalCount: 6686,
        age: "early",
        region: "denmark",
        hasActiveFilter: false,
      }),
    ).toEqual({
      summary: "Showing 126 inscriptions (Early runes, Denmark)",
      showAllCount: 6686,
    });

    expect(
      formatInscriptionsCount({
        filteredCount: 6686,
        scopedCount: 6686,
        totalCount: 6686,
        age: "all",
        region: "all",
        hasActiveFilter: false,
      }),
    ).toEqual({
      summary: "Showing 6,686 inscriptions",
      showAllCount: null,
    });

    expect(
      formatInscriptionsCount({
        filteredCount: 1,
        scopedCount: 1,
        totalCount: 1,
        age: "early",
        region: "all",
        hasActiveFilter: false,
      }),
    ).toEqual({
      summary: "Showing 1 inscription (Early runes)",
      showAllCount: null,
    });
  });

  it("filters by photo ids and updates scopeKey, mobile filter count, empty copy, and narrow meta", () => {
    const photoIds = new Set(["dr-207", "u-933"]);
    expect(matchesPhotoFilter({ id: "dr-207" }, false, null)).toBe(true);
    expect(matchesPhotoFilter({ id: "dr-207" }, true, null)).toBe(false);
    expect(matchesPhotoFilter({ id: "dr-207" }, true, photoIds)).toBe(true);
    expect(matchesPhotoFilter({ id: "u-933" }, true, photoIds)).toBe(true);
    expect(matchesPhotoFilter({ id: "n-10" }, true, photoIds)).toBe(false);

    const offKey = buildInscriptionsScopeKey({
      age: "viking",
      region: "denmark",
      query: "jelling",
      objectType: "Runestone",
      sort: "dating",
      onlyAttesting: true,
      withPhoto: false,
    });
    const onKey = buildInscriptionsScopeKey({
      age: "viking",
      region: "denmark",
      query: "jelling",
      objectType: "Runestone",
      sort: "dating",
      onlyAttesting: true,
      withPhoto: true,
    });
    const wordKey = buildInscriptionsScopeKey({
      age: "viking",
      region: "denmark",
      query: "jelling",
      objectType: "Runestone",
      sort: "dating",
      onlyAttesting: true,
      withPhoto: true,
      wordFilter: "non/steinn-1",
    });
    expect(offKey).not.toBe(onKey);
    expect(onKey).toContain("|1|1|");
    expect(wordKey).not.toBe(onKey);
    expect(wordKey).toContain("|non/steinn-1");

    expect(
      countActiveMobileFilters({
        query: "",
        objectType: "",
        onlyAttesting: false,
        withPhoto: false,
        sort: "signature",
      }),
    ).toBe(0);
    expect(
      countActiveMobileFilters({
        query: "dr",
        objectType: "Comb",
        onlyAttesting: true,
        withPhoto: true,
        sort: "dating",
        wordFilter: "non/steinn-1",
      }),
    ).toBe(6);

    expect(formatInscriptionsEmptyMessage(false)).toBe("No inscriptions match the current filters.");
    expect(formatInscriptionsEmptyMessage(true)).toBe("No inscription with a photo matches.");

    expect(formatNarrowRowMeta("Runestone", "Jelling, Denmark", "Viking Age")).toBe(
      "Runestone · Jelling, Denmark · Viking Age",
    );
    expect(formatNarrowRowMeta(null, "Unknown find place", "Viking Age")).toBe("Viking Age");
    expect(formatNarrowRowMeta("Comb", "-", "")).toBe("Comb");
  });
});
