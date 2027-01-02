import { describe, expect, it } from "vitest";

import type { EntryDetail } from "../../wasm/pkg/web/types";
import {
  glossText,
  isOriginNoteGloss,
  languagePosFallback,
  primaryGloss,
  primaryMeaningOrFallback,
} from "../glosses";

function entry(
  ...glosses: [lang: string, text: string][]
): Pick<EntryDetail, "senses"> & Partial<Pick<EntryDetail, "language" | "pos" | "lemma">> {
  return {
    senses: glosses.map(([lang, text], i) => ({
      id: `s${i + 1}`,
      glosses: [{ lang, text }],
      tags: [],
    })),
  } as unknown as Pick<EntryDetail, "senses">;
}

describe("glosses", () => {
  it("prefers an English meaning wherever it stands", () => {
    expect(primaryGloss(entry(["de", "könig"], ["en", "king"]))).toBe("king");
  });

  it("names the language when no meaning is English", () => {
    expect(primaryGloss(entry(["de", "schwert"], ["de", "waffe"]))).toBe("German: schwert");
    expect(glossText({ lang: "sv", text: "lamm" })).toBe("Swedish: lamm");
  });

  it("has nothing to show for an entry without meanings", () => {
    expect(primaryGloss(entry())).toBe("");
  });

  it("detects origin notes and falls back to own meaning, non-English, or language and pos", () => {
    expect(isOriginNoteGloss("Proto-West Germanic *ą̄htu “persecution”")).toBe(true);
    expect(isOriginNoteGloss("Proto-West Germanic *fimf tigiwi “fifty”")).toBe(true);
    expect(isOriginNoteGloss("Proto-Germanic *adalaz")).toBe(true);
    expect(isOriginNoteGloss("German: die acht")).toBe(false);
    expect(isOriginNoteGloss("to burn")).toBe(false);

    expect(languagePosFallback("ofs", "noun", "ā")).toBe("Old Frisian noun");
    expect(languagePosFallback("ofs", "num", "fīftich")).toBe("Old Frisian numeral");
    expect(languagePosFallback("ofs", "x", "-hed")).toBe("Old Frisian affix");

    expect(
      primaryMeaningOrFallback({
        ...entry(
          ["en", "Proto-West Germanic *brannijan “to cause to burn”"],
          ["en", "to burn"],
        ),
        language: "ofs",
        pos: "verb",
        lemma: "bārna",
      }),
    ).toBe("to burn");

    expect(
      primaryMeaningOrFallback({
        ...entry(
          ["de", "die acht"],
          ["en", "Proto-West Germanic *ą̄htu “persecution”"],
        ),
        language: "ofs",
        pos: "noun",
        lemma: "achte",
      }),
    ).toBe("German: die acht");

    expect(
      primaryMeaningOrFallback({
        ...entry(["en", "Proto-West Germanic *ahu “river; water”"]),
        language: "ofs",
        pos: "noun",
        lemma: "ā",
      }),
    ).toBe("Old Frisian noun");
  });
});
