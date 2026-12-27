import { describe, expect, it } from "vitest";

import { formatCompareClass } from "../compare";
import { formatGenderLabel, formatPosFilterLabel, formatPosLabel, formatPosLine } from "../format";

const ALL_POS_TAGS = [
  "noun",
  "propn",
  "verb",
  "adj",
  "adv",
  "pron",
  "det",
  "num",
  "adp",
  "cconj",
  "part",
  "intj",
  "x",
] as const;

const FORBIDDEN_RAW_TAGS = new Set([
  "propn",
  "adj",
  "adv",
  "pron",
  "det",
  "num",
  "adp",
  "cconj",
  "part",
  "intj",
  "x",
  "masc",
  "fem",
  "neut",
]);

describe("human-readable grammar labels", () => {
  it("maps every one of the 13 POS tags to plain English without leaking raw tags", () => {
    expect(formatPosLabel("noun")).toBe("noun");
    expect(formatPosLabel("propn")).toBe("name");
    expect(formatPosLabel("verb")).toBe("verb");
    expect(formatPosLabel("adj")).toBe("adjective");
    expect(formatPosLabel("adv")).toBe("adverb");
    expect(formatPosLabel("pron")).toBe("pronoun");
    expect(formatPosLabel("det")).toBe("determiner");
    expect(formatPosLabel("num")).toBe("numeral");
    expect(formatPosLabel("adp")).toBe("preposition");
    expect(formatPosLabel("cconj")).toBe("conjunction");
    expect(formatPosLabel("part")).toBe("particle");
    expect(formatPosLabel("intj")).toBe("interjection");
    expect(formatPosLabel("x", "aba-")).toBe("affix");
    expect(formatPosLabel("x", "-az")).toBe("affix");
    expect(formatPosLabel("x", "*-az")).toBe("affix");
    expect(formatPosLabel("x", "ek")).toBeNull();
    expect(formatPosLabel("x", null)).toBeNull();

    for (const tag of ALL_POS_TAGS) {
      const label = formatPosLabel(tag, "word");
      if (label !== null) {
        expect(FORBIDDEN_RAW_TAGS.has(label)).toBe(false);
      }
      const filterLabel = formatPosFilterLabel(tag);
      expect(FORBIDDEN_RAW_TAGS.has(filterLabel)).toBe(false);
      const line = formatPosLine(tag, null, null, "word");
      expect(FORBIDDEN_RAW_TAGS.has(line)).toBe(false);
      const compareLine = formatCompareClass({ pos: tag, gender: null, class: null, lemma: "word" });
      expect(FORBIDDEN_RAW_TAGS.has(compareLine)).toBe(false);
    }
  });

  it("maps masc, fem, and neut to full words", () => {
    expect(formatGenderLabel("masc")).toBe("masculine");
    expect(formatGenderLabel("fem")).toBe("feminine");
    expect(formatGenderLabel("neut")).toBe("neuter");
    expect(formatPosLine("noun", "masc", "noun.a.m")).toBe("noun, masculine · noun.a.m");
    expect(formatPosLine("noun", "fem", null)).toBe("noun, feminine");
    expect(formatPosLine("noun", "neut", null)).toBe("noun, neuter");
    expect(formatPosLine("x", null, null, "ek")).toBe("");
    expect(formatPosLine("x", null, null, "-az")).toBe("affix");
    expect(formatCompareClass({ pos: "adp", gender: null, class: null, lemma: "an" })).toBe(
      "preposition",
    );
    expect(formatCompareClass({ pos: "x", gender: null, class: null, lemma: "ek" })).toBe("–");
  });
});
