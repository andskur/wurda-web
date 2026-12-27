import { describe, expect, it } from "vitest";

import {
  choiceFromLangParam,
  formatMatchReason,
  getAvailableLanguages,
  langParamForChoice,
  otherLanguages,
  parseSearchParams,
  toSearchParams,
} from "../searchHelpers";

describe("searchHelpers", () => {
  it("formats every match reason", () => {
    expect(formatMatchReason({ kind: "headword" })).toBe("headword");
    expect(formatMatchReason({ kind: "headword_exact" })).toBe("headword (exact)");
    expect(formatMatchReason({ kind: "headword_variant" })).toBe("headword (variant)");
    expect(formatMatchReason({ kind: "headword_prefix" })).toBe("headword (prefix)");
    expect(formatMatchReason({ kind: "headword_typo", edits: 1 })).toBe("headword (1 edit)");
    expect(formatMatchReason({ kind: "headword_typo", edits: 2 })).toBe("headword (2 edits)");
    expect(formatMatchReason({ kind: "gloss", sense: "s1" })).toBe("gloss (s1)");
    expect(formatMatchReason({ kind: "form", slot: "Case=Nom|Number=Plur" })).toBe(
      "form (Case=Nom|Number=Plur)",
    );
  });

  it("round-trips URL query params", () => {
    const parsed = parseSearchParams(
      new URLSearchParams("q=wolf&mode=gloss&lang=gem-pro&typos=0&attested=1"),
    );
    expect(parsed).toEqual({
      q: "wolf",
      mode: "gloss",
      lang: "gem-pro",
      typos: false,
      attestedOnly: true,
    });
    expect(toSearchParams(parsed).toString()).toBe(
      "q=wolf&mode=gloss&lang=gem-pro&typos=0&attested=1",
    );

    const defaults = parseSearchParams(new URLSearchParams("q=swerd"));
    expect(defaults).toEqual({
      q: "swerd",
      mode: "auto",
      lang: "",
      typos: true,
      attestedOnly: false,
    });
    expect(toSearchParams(defaults).toString()).toBe("q=swerd");
  });

  it("deduplicates and sorts languages across packs", () => {
    const info = {
      sdk_version: "0.1.0",
      alphabet_version: "0.1.0",
      morphology_version: "0.1.0",
      prosody_version: "0.1.0",
      lexicon_version: "0.1.0",
      alphabet_rule_pack_version: "1",
      morphology_table_pack_version: "1",
      prosody_rule_pack_version: "1",
      packs: [
        {
          data_version: "1",
          format_major: 2,
          format_minor: 0,
          languages: ["non", "gem-pro"],
          licence: "CC BY-SA 4.0",
          attribution: "",
          builder_version: "0.1.0",
          alphabet_rule_pack: null,
          morphology_table_pack: null,
          orthography_majors: {},
          counts: { entries: 0, senses: 0, forms: 0, names: 0, redirects: 0, etymology_links: 0, descendants: 0 },
          sources: [],
        },
        {
          data_version: "1",
          format_major: 2,
          format_minor: 0,
          languages: ["gem-pro", "ang"],
          licence: "CC BY-SA 4.0",
          attribution: "",
          builder_version: "0.1.0",
          alphabet_rule_pack: null,
          morphology_table_pack: null,
          orthography_majors: {},
          counts: { entries: 0, senses: 0, forms: 0, names: 0, redirects: 0, etymology_links: 0, descendants: 0 },
          sources: [],
        },
      ],
      warnings: [],
      licences: [],
      attribution: [],
    };
    expect(getAvailableLanguages(info)).toEqual(["ang", "gem-pro", "non"]);
    expect(getAvailableLanguages(null)).toEqual([]);
  });

  it("maps language choices to one dictionary and falls back from both or empty", () => {
    expect(langParamForChoice("gem-pro")).toBe("gem-pro");
    expect(langParamForChoice("non")).toBe("non");
    expect(choiceFromLangParam("non")).toBe("non");
    expect(choiceFromLangParam("gem-pro")).toBe("gem-pro");
    expect(choiceFromLangParam("got")).toBe("got");
    expect(otherLanguages("got")).toEqual(["gem-pro", "non", "ang", "ofs"]);
    expect(choiceFromLangParam("ang")).toBe("ang");
    expect(otherLanguages("")).toEqual([]);
    expect(choiceFromLangParam("both")).toBe("gem-pro");
    expect(choiceFromLangParam("")).toBe("gem-pro");
  });
});
