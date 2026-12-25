import { describe, expect, it } from "vitest";

import { EXAMPLES_BY_LANGUAGE } from "../featured";
import { glossText, primaryGloss } from "../glosses";
import {
  LANGUAGES,
  OPTIONAL_LANGUAGES,
  isLanguageCode,
  joinNames,
  languageForEntryId,
  otherLanguages,
  verseLanguage,
} from "../languages";
import { ALL_PAIRINGS, SCRIPT_DESCRIPTIONS, pairingForLanguage } from "../pairings";
import type { GlossItem } from "../../wasm/pkg/web/types";

function gloss(lang: string, text: string): GlossItem {
  return {
    lang,
    text,
    source: { kind: "work", work: "richthofen-1840" },
    review: { status: "imported", by: null, date: null },
  };
}

describe("languages", () => {
  it("has a pairing, a script description and examples for every language", () => {
    for (const { code } of LANGUAGES) {
      const pairing = ALL_PAIRINGS.find((p) => p.id === pairingForLanguage(code));
      expect(pairing?.language).toBe(code);
      expect(SCRIPT_DESCRIPTIONS[pairing?.scriptId ?? ""]?.source).toBeTruthy();
      const examples = EXAMPLES_BY_LANGUAGE[code];
      const ids = [examples.runesWriteId, ...examples.meaningGroups.flatMap((g) => g.entryIds)];
      expect(ids.filter((id) => languageForEntryId(id) !== code)).toEqual([]);
    }
  });

  it("knows its codes and keeps Proto-Germanic as the main dictionary", () => {
    expect(OPTIONAL_LANGUAGES.map((l) => l.code)).toEqual(["non", "ofs"]);
    expect(isLanguageCode("ofs")).toBe(true);
    expect(isLanguageCode("got")).toBe(false);
    expect(isLanguageCode(undefined)).toBe(false);
    expect(otherLanguages("ofs")).toEqual(["gem-pro", "non"]);
  });

  it("falls back to Proto-Germanic for verse where a language has no verse rules", () => {
    expect(verseLanguage("non")).toBe("non");
    expect(verseLanguage("ofs")).toBe("gem-pro");
    expect(verseLanguage(null)).toBe("gem-pro");
  });

  it("joins names for a sentence", () => {
    expect(joinNames(["A"])).toBe("A");
    expect(joinNames(["A", "B"])).toBe("A and B");
    expect(joinNames(["A", "B", "C"])).toBe("A, B and C");
  });
});

describe("glosses", () => {
  const sense = (id: string, ...glosses: GlossItem[]) => ({ id, tags: [], glosses });

  it("names the language of a meaning that is not English", () => {
    expect(glossText(gloss("de", "schwert"))).toBe("German: schwert");
    expect(glossText(gloss("en", "king"))).toBe("king");
  });

  it("prefers the first English meaning", () => {
    expect(
      primaryGloss({ senses: [sense("s1", gloss("de", "könig")), sense("s2", gloss("en", "king"))] }),
    ).toBe("king");
    expect(primaryGloss({ senses: [sense("s1", gloss("de", "schwert"))] })).toBe("German: schwert");
    expect(primaryGloss({ senses: [] })).toBe("");
  });
});
