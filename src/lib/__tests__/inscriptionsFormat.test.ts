import { describe, expect, it } from "vitest";

import {
  countryName,
  extractCountryCodeFromFindPlace,
  formatCompactAttestationPlace,
  formatCoordinates,
  formatDatingEn,
  formatDatingWithYears,
  formatDetailFindPlace,
  formatMaterialEn,
  formatNoRunesReason,
  formatObjectTypeEn,
  formatReadingLabel,
  formatSummaryFindPlace,
  groupCarvedAttestations,
  inscriptionHref,
  isContinentalRecord,
  matchesAttestationFilter,
  objectTypeGroup,
  splitByLinkedSpans,
  splitBySpan,
  swedishProvinceFromSignum,
  utf8ByteOffsetToUtf16,
} from "../inscriptionsFormat";

describe("inscriptionsFormat", () => {
  it("maps country codes and Swedish province prefixes", () => {
    expect(countryName("DK")).toBe("Denmark");
    expect(countryName("SE")).toBe("Sweden");
    expect(countryName("NO")).toBe("Norway");
    expect(countryName("DE")).toBe("Germany");
    expect(countryName("IS")).toBe("Iceland");
    expect(countryName("IM")).toBe("Isle of Man");
    expect(countryName("GB")).toBe("United Kingdom");
    expect(countryName("FI")).toBe("Finland");
    expect(countryName("FO")).toBe("Faroe Islands");
    expect(countryName("GL")).toBe("Greenland");
    expect(countryName("IE")).toBe("Ireland");
    expect(countryName("LV")).toBe("Latvia");
    expect(countryName("PL")).toBe("Poland");
    expect(countryName("TR")).toBe("Turkey");
    expect(countryName("ZZ")).toBe("ZZ");
    expect(extractCountryCodeFromFindPlace("Frötuna, Rasbo hd, SE")).toBe("SE");
    expect(extractCountryCodeFromFindPlace("Kirk Michael, IM")).toBe("IM");
    expect(extractCountryCodeFromFindPlace(null)).toBeNull();
    expect(swedishProvinceFromSignum("Bo KJ73")).toBe("Bohuslän");
    expect(swedishProvinceFromSignum("G 88")).toBe("Gotland");
    expect(swedishProvinceFromSignum("Gs 11")).toBe("Gästrikland");
    expect(swedishProvinceFromSignum("Vs 1")).toBe("Västmanland");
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

  it("matches region filters by Swedish province prefix, Jutland/Jylland, and engine IDs", () => {
    const upplandStone = {
      inscription_id: "u-344",
      signum: "U 344",
      find_place: "Frötuna, Rasbo hd, SE",
    };
    const sodermanlandStone = {
      inscription_id: "so-1",
      signum: "Sö 1",
      find_place: "Tystberga, Rönö hd, SE",
    };
    const vastmanlandStone = {
      inscription_id: "vs-1",
      signum: "Vs 1",
      find_place: "Stora Rytterne, SE",
    };
    const gastriklandStone = {
      inscription_id: "gs-11",
      signum: "Gs 11",
      find_place: "Järvsta, SE",
    };
    const jellingStone = {
      inscription_id: "dr-42",
      signum: "DR 42",
      find_place: "Jelling 2, Tørrild hd, Nørrejylland, DK",
    };
    const manxCross = {
      inscription_id: "im-mm130",
      signum: "IM MM130",
      find_place: "Kirk Michael, IM",
    };

    expect(matchesAttestationFilter(upplandStone, "", "Uppland")).toBe(true);
    expect(matchesAttestationFilter(upplandStone, "SE", "uppland")).toBe(true);
    expect(matchesAttestationFilter(upplandStone, "DK", "Uppland")).toBe(false);
    expect(matchesAttestationFilter(sodermanlandStone, "", "Södermanland")).toBe(true);
    expect(matchesAttestationFilter(vastmanlandStone, "", "Västmanland")).toBe(true);
    expect(matchesAttestationFilter(gastriklandStone, "", "Gästrikland")).toBe(true);
    expect(matchesAttestationFilter(jellingStone, "", "Jutland")).toBe(true);
    expect(matchesAttestationFilter(jellingStone, "DK", "jylland")).toBe(true);
    expect(matchesAttestationFilter(manxCross, "IM", "Isle of Man")).toBe(true);
    expect(matchesAttestationFilter(manxCross, "SE", "")).toBe(false);
    // Parish/municipality omitted from compact find_place matches via engine IDs while respecting country.
    const orkestaIds = new Set(["u-344"]);
    expect(matchesAttestationFilter(upplandStone, "", "Orkesta")).toBe(false);
    expect(matchesAttestationFilter(upplandStone, "", "Orkesta", orkestaIds)).toBe(true);
    expect(matchesAttestationFilter(upplandStone, "SE", "Orkesta", orkestaIds)).toBe(true);
    expect(matchesAttestationFilter(upplandStone, "DK", "Orkesta", orkestaIds)).toBe(false);
  });

  it("translates Rundata dating codes and century shorthand into English", () => {
    expect(formatDatingEn("V efter-Jelling")).toBe("Viking Age, after Jelling");
    expect(formatDatingEn("undated")).toBe("Undated");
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
    expect(formatDatingEn("M andra hälften av 1200-t")).toBe(
      "Medieval period, second half of the 1200s",
    );
    expect(formatDatingEn("M trol. s 1200-t")).toBe(
      "Medieval period, probably late 1200s",
    );
    expect(formatDatingEn("M m 1100-t - 1200")).toBe(
      "Medieval period, mid-1100s - 1200",
    );
    expect(formatDatingEn("M 1200-t möjl. äldre (D) el. yngre (F)")).toBe(
      "Medieval period, 1200s possibly older (D) or younger (F)",
    );
    expect(formatDatingEn("M? Ej äldre än 1500-t")).toBe(
      "Medieval period?, not older than 1500s",
    );
    expect(formatDatingEn("§A=U 375/400-560/570 (Imer 2007), §B=V")).toBe(
      "§A: Proto-Norse period, 375/400\u2013560/570 (Imer 2007), §B: Viking Age",
    );
    expect(formatDatingEn("M ca 1200 eller lite senare")).toBe(
      "Medieval period, ca 1200 or slightly later",
    );
    expect(formatDatingEn("M 1100-talets mitt")).toBe("Medieval period, mid-1100s");
    expect(
      formatDatingEn("M 1200-talets mitt eller något tidigare (stratigr.) (Fv 1972:98)"),
    ).toBe("Medieval period, mid-1200s or somewhat earlier (stratigraphic) (Fv 1972:98)");
    expect(formatDatingEn("M 16 juli 1345")).toBe("Medieval period, 16 July 1345");
    expect(formatDatingEn("M början av 1100-t")).toBe("Medieval period, early 1100s");
    expect(formatDatingEn("M, funnet i ett 1300-talslager")).toBe(
      "Medieval period, found in a 1300s layer",
    );
    expect(formatDatingEn("V/M 1000-1200-tal")).toBe(
      "Viking Age or medieval period, 1000s\u20131200s",
    );
    expect(formatDatingEn("V kristen efter-Jelling")).toBe("Viking Age, Christian after Jelling");
    expect(formatDatingEn("V för-Jelling")).toBe("Viking Age, pre-Jelling");
    expect(formatDatingEn("M går ej att tidfästa närmare")).toBe(
      "Medieval period, cannot be dated more closely",
    );
    expect(formatDatingEn("V 990-1003 (myntet) 1000-1050 (runinskriften) (Imer 2007)")).toBe(
      "Viking Age, 990\u20131003 (coin) 1000\u20131050 (runic inscription) (Imer 2007)",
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

  it("converts UTF-8 byte offsets to UTF-16 indices across astral-plane runes", () => {
    // Each Elder Futhark rune (U+16A0..U+16FF) is 3 bytes in UTF-8 and 1 code unit in UTF-16.
    // Let's also test a 4-byte UTF-8 / 2-code-unit surrogate-pair character (Gothic U+10330).
    const runes = "ᛖᚲ ᚺᚱᚨᛉᚨᛉ";
    // "ᛖᚲ" = 6 bytes (2 UTF-16 units), " " = 1 byte (1 UTF-16 unit) => start of second word is byte 7, UTF-16 index 3.
    expect(utf8ByteOffsetToUtf16(runes, 0)).toBe(0);
    expect(utf8ByteOffsetToUtf16(runes, 7)).toBe(3);
    expect(utf8ByteOffsetToUtf16(runes, 25)).toBe(runes.length);
    expect(utf8ByteOffsetToUtf16(runes, 999)).toBe(runes.length);
    expect(utf8ByteOffsetToUtf16(runes, -5)).toBe(0);

    const astral = "𐌰ᛒ ᚲ";
    // "𐌰" (U+10330) is 4 UTF-8 bytes, 2 UTF-16 code units; "ᛒ" is 3 UTF-8 bytes, 1 UTF-16 unit; " " is 1 byte.
    expect(utf8ByteOffsetToUtf16(astral, 4)).toBe(2);
    expect(utf8ByteOffsetToUtf16(astral, 8)).toBe(4);

    // Split a single highlight span on Bo KJ73-style multi-byte transliteration & runes.
    const tr = "ek hra(z)az ¶ swabaharjaz";
    const startByte = new TextEncoder().encode("ek hra(z)az ¶ ").length;
    const endByte = startByte + "swabaharjaz".length;
    expect(splitBySpan(tr, { start: startByte, end: endByte })).toEqual({
      before: "ek hra(z)az ¶ ",
      match: "swabaharjaz",
      after: "",
    });
    expect(splitBySpan(runes, { start: 7, end: 25 })).toEqual({
      before: "ᛖᚲ ",
      match: "ᚺᚱᚨᛉᚨᛉ",
      after: "",
    });
    expect(splitBySpan(tr, null)).toBeNull();
  });

  it("splits text into non-overlapping linked segments", () => {
    const text = "ek harja fahido";
    const segs = splitByLinkedSpans(text, [
      { start: 9, end: 15, data: "faihijana" },
      { start: 0, end: 2, data: "ek" },
      { start: 3, end: 8, data: "harjaz" },
      { start: 4, end: 7, data: "overlap-ignored" },
    ]);
    expect(segs).toEqual([
      { text: "ek", data: "ek" },
      { text: " ", data: null },
      { text: "harja", data: "harjaz" },
      { text: " ", data: null },
      { text: "fahido", data: "faihijana" },
    ]);
  });

  it("formats summary find places concisely", () => {
    expect(
      formatSummaryFindPlace("Bo KJ73", {
        place: "Rö",
        parish: "Tanums sn",
        district: "Tanums hd",
        municipality: "Tanum",
        country: "SE",
      }),
    ).toBe("Rö, Bohuslän, Sweden");
    expect(
      formatSummaryFindPlace("DR 207", {
        place: "Vimose",
        parish: "Næsbyhoved Broby sn",
        district: "Odense hd",
        municipality: null,
        country: "DK",
      }),
    ).toBe("Vimose, Denmark");
  });

  it("groups carved attestations by kind and form, dedupes inscriptions, and caps at 3 signums", () => {
    expect(groupCarvedAttestations([])).toEqual([]);

    const harjaz = groupCarvedAttestations([
      {
        kind: "direct",
        token_raw: "harja",
        matched_form: "harja",
        inscription_id: "dr-207",
        signum: "DR 207",
      },
      {
        kind: "compound",
        token_raw: "swabaharjaz",
        matched_form: "swabaharjaz",
        inscription_id: "bo-kj73",
        signum: "Bo KJ73",
      },
    ]);
    expect(harjaz).toEqual([
      {
        isCompound: false,
        form: "harja",
        inscriptions: [{ inscriptionId: "dr-207", signum: "DR 207" }],
        overflowCount: 0,
      },
      {
        isCompound: true,
        form: "swabaharjaz",
        inscriptions: [{ inscriptionId: "bo-kj73", signum: "Bo KJ73" }],
        overflowCount: 0,
      },
    ]);

    const many = groupCarvedAttestations([
      { kind: "direct", token_raw: "alu", matched_form: "alu", inscription_id: "dr-1", signum: "DR 1" },
      { kind: "direct", token_raw: "alu", matched_form: "alu", inscription_id: "dr-1", signum: "DR 1" },
      { kind: "direct", token_raw: "alu", matched_form: "alu", inscription_id: "dr-2", signum: "DR 2" },
      { kind: "direct", token_raw: "alu", matched_form: "alu", inscription_id: "dr-3", signum: "DR 3" },
      { kind: "direct", token_raw: "alu", matched_form: "alu", inscription_id: "dr-4", signum: "DR 4" },
      { kind: "direct", token_raw: "alu", matched_form: "alu", inscription_id: "dr-5", signum: "DR 5" },
      { kind: "direct", token_raw: "Alu", matched_form: "Alu", inscription_id: "n-kj1", signum: "N KJ1" },
    ]);
    expect(many).toEqual([
      {
        isCompound: false,
        form: "alu",
        inscriptions: [
          { inscriptionId: "dr-1", signum: "DR 1" },
          { inscriptionId: "dr-2", signum: "DR 2" },
          { inscriptionId: "dr-3", signum: "DR 3" },
        ],
        overflowCount: 2,
      },
      {
        isCompound: false,
        form: "Alu",
        inscriptions: [{ inscriptionId: "n-kj1", signum: "N KJ1" }],
        overflowCount: 0,
      },
    ]);
  });

  it("formats continental reading labels, coordinates, and corpus detection", () => {
    expect(formatReadingLabel("translation_en")).toBe("Translation (English)");
    expect(formatReadingLabel("translation_de")).toBe("Translation (German)");
    expect(formatReadingLabel("note_en")).toBe("Note (English)");
    expect(formatReadingLabel("note_de")).toBe("Note (German)");
    expect(formatCoordinates(47.933333, 10.616667)).toBe("47.9333° N, 10.6167° E");
    expect(isContinentalRecord({ corpus: "continental" })).toBe(true);
    expect(
      isContinentalRecord({
        source: {
          database: "RunesDB.de find data",
          url: "https://zenodo.org/records/17531311",
        },
      }),
    ).toBe(true);
    expect(
      isContinentalRecord({
        corpus: "scandinavia",
        source: {
          database: "Rundata 3.1",
          url: "https://www.uu.se/institution/nordiska-sprak/forskning/projekt/samnordisk-runtextdatabas",
        },
      }),
    ).toBe(false);
  });

  it("maps FR and IT country codes to names", () => {
    expect(countryName("FR")).toBe("France");
    expect(countryName("IT")).toBe("Italy");
  });

  it("groups fragmentary and counted object types under base object", () => {
    expect(objectTypeGroup("2 joining fragments of a grave slab")).toBe("grave slab");
    expect(objectTypeGroup("3 joining fragments of a runestone")).toBe("runestone");
    expect(objectTypeGroup("4 carved fragments of grave slabs, 1 with runes")).toBe("grave slab");
    expect(objectTypeGroup("fragment of a runestone in picture-stone form")).toBe("runestone");
    expect(objectTypeGroup("wooden object")).toBe("wooden object");
  });

  it("formats dating with parsed years alongside wording", () => {
    expect(
      formatDatingWithYears({
        text: "M s 1200-t",
        period: "medieval",
        year_from: 1267,
        year_to: 1299,
      }),
    ).toBe("1267\u20131299 (Medieval period, late 1200s)");
    expect(
      formatDatingWithYears({
        text: "M ca 1200",
        period: "medieval",
        year_from: 1200,
        year_to: 1200,
      }),
    ).toBe("1200 (Medieval period, ca 1200)");
    expect(
      formatDatingWithYears({ text: "M", period: "medieval", year_from: null, year_to: null }),
    ).toBe("Medieval period");
    expect(
      formatDatingWithYears({
        text: "U 375/400–460/470 (Imer 2007)",
        period: "proto_norse",
        year_from: 375,
        year_to: 470,
      }),
    ).toBe("Proto-Norse period, 375/400–460/470 (Imer 2007)");
    expect(
      formatDatingWithYears({
        text: "410-440",
        period: "early_runic",
        year_from: 410,
        year_to: 440,
      }),
    ).toBe("410\u2013440");
  });

  it("labels Norwegian-only readings clearly", () => {
    expect(formatReadingLabel("english", "[Norska] Gud signe Dem")).toBe(
      "Translation (Norwegian only; no English translation in source)",
    );
    expect(formatReadingLabel("english", "May God bless you")).toBe("Translation (English)");
  });

  it("maps every engine runes_reason code to reader-facing copy", () => {
    const codes = [
      "contains_latin_letters",
      "frisian_or_non_elder_futhark_runes",
      "letter_without_rune",
      "no_certain_runes",
      "rune_shapes_disputed",
    ];
    for (const code of codes) {
      const label = formatNoRunesReason(code);
      expect(label).not.toBe(code);
      expect(label).not.toBe("-");
      expect(label.length).toBeGreaterThan(5);
    }
    expect(formatNoRunesReason(null)).toBe("No readable runes.");
    expect(formatNoRunesReason(undefined)).toBe("No readable runes.");
  });
});
