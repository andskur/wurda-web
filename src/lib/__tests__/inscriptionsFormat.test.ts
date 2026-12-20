import { describe, expect, it } from "vitest";

import {
  countryName,
  formatCompactAttestationPlace,
  formatDatingEn,
  formatDetailFindPlace,
  formatMaterialEn,
  formatObjectTypeEn,
  formatReadingLabel,
  inscriptionHref,
  swedishProvinceFromSignum,
} from "../inscriptionsFormat";

describe("inscriptionsFormat", () => {
  it("maps country codes and Swedish province prefixes", () => {
    expect(countryName("DK")).toBe("Denmark");
    expect(countryName("SE")).toBe("Sweden");
    expect(countryName("NO")).toBe("Norway");
    expect(countryName("DE")).toBe("Germany");
    expect(countryName("IS")).toBe("IS");
    expect(swedishProvinceFromSignum("Bo KJ73")).toBe("Bohuslän");
    expect(swedishProvinceFromSignum("G 88")).toBe("Gotland");
    expect(swedishProvinceFromSignum("DR 207")).toBeNull();
  });

  it("formats compact and detail find places", () => {
    expect(formatCompactAttestationPlace("DR 207", "Vimose, Odense hd, Fyn, DK")).toBe(
      "Vimose, Fyn, Denmark",
    );
    expect(formatCompactAttestationPlace("Bo KJ73", "Rö, Tanums hd, SE")).toBe(
      "Rö, Bohuslän, Sweden",
    );
    expect(formatCompactAttestationPlace("DR 207", null)).toBeNull();
    expect(
      formatDetailFindPlace("Bo KJ73", {
        place: "Rö",
        parish: "Tanums sn",
        district: "Tanums hd",
        municipality: "Tanum",
        country: "SE",
      }),
    ).toEqual(["Rö", "Tanums sn", "Tanums hd", "Bohuslän", "Sweden"]);
  });

  it("translates Rundata dating codes and century shorthand into English", () => {
    expect(formatDatingEn("U")).toBe("Proto-Norse period");
    expect(formatDatingEn("U ca 160 (Imer 2007)")).toBe("Proto-Norse period, ca 160 (Imer 2007)");
    expect(formatDatingEn("U 160-375/400 (Imer 2007)")).toBe(
      "Proto-Norse period, 160\u2013375/400 (Imer 2007)",
    );
    expect(formatDatingEn("U 400-500-t")).toBe("Proto-Norse period, 400s\u2013500s");
    expect(formatDatingEn("U s 400-t - b 500-t")).toBe(
      "Proto-Norse period, late 400s\u2013early 500s",
    );
    expect(formatDatingEn("U/V 560/570-775/800 (Imer 2007)")).toBe(
      "Proto-Norse or Viking Age, 560/570\u2013775/800 (Imer 2007)",
    );
    expect(formatDatingEn("U? (oviss datering)")).toBe("Proto-Norse period? (uncertain dating)");
    expect(formatDatingEn("U eller sentida?")).toBe("Proto-Norse period or post-medieval?");
    expect(formatDatingEn("§A=U 375/400-560/570 (Imer 2007), §B=V")).toBe(
      "§A: Proto-Norse period, 375/400\u2013560/570 (Imer 2007), §B: Viking Age",
    );
  });

  it("formats reading labels, English-only object/material, and inscription links", () => {
    expect(formatReadingLabel("fornspr")).toBe("Normalisation (National Old Nordic)");
    expect(formatReadingLabel("fvn")).toBe("Normalisation (Old West Norse)");
    expect(formatReadingLabel("english")).toBe("Translation (English)");
    expect(
      formatObjectTypeEn({
        object_type: "kam",
        object_type_sv: "kam",
        object_type_en: "comb",
        material_type: "ben/horn",
        material_type_sv: "ben/horn",
        material_type_en: "bone/horn",
        material: "ben",
        material_sv: "ben",
        material_en: "bone",
        find_place: { place: null, parish: null, district: null, municipality: null, country: "DK" },
        current_location: null,
        lost: false,
      }),
    ).toBe("comb");
    expect(
      formatMaterialEn({
        object_type: "kam",
        object_type_sv: "kam",
        object_type_en: null,
        material_type: "ben/horn",
        material_type_sv: "ben/horn",
        material_type_en: "bone/horn",
        material: "ben",
        material_sv: "ben",
        material_en: null,
        find_place: { place: null, parish: null, district: null, municipality: null, country: "DK" },
        current_location: null,
        lost: false,
      }),
    ).toBe("bone/horn");
    expect(inscriptionHref("dr-207")).toBe("/inscription/dr-207");
    expect(inscriptionHref("DR 207")).toBe("/inscription/DR%20207");
  });
});
