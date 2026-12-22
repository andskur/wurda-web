import { describe, expect, it } from "vitest";

import type { CompareWord } from "../../wasm/pkg/web/types";
import {
  MAX_COMPARE_WORDS,
  addCompareWord,
  buildSharedStaveMap,
  formatAlliterationGroupLine,
  formatAttestationText,
  formatCompareClass,
  formatCompareRime,
  parseCompareWordsParam,
  removeCompareWord,
  replaceCompareWord,
  serializeCompareWordsParam,
} from "../compare";

function makeWord(partial: Partial<CompareWord> & Pick<CompareWord, "entry_id" | "lemma">): CompareWord {
  return {
    language: "gem-pro",
    label: { kind: "attested", inscriptions: [], checked_against: null },
    runes: "ᚺᚨᚱᛃᚨᛉ",
    rune_count: 6,
    meaning: "army",
    pos: "noun",
    gender: "masc",
    class: "ja-stem",
    stave: { kind: "consonant", value: "h" },
    rime: { nucleus: "a", coda: "rj", total: 18 },
    attestations: [],
    cases: {
      scope: "singular",
      nominative: ["harjaz"],
      accusative: ["harją"],
      genitive: ["harjas", "haris"],
      dative: ["harjai"],
    },
    ...partial,
  };
}

describe("compare helpers", () => {
  it("parses, deduplicates, caps, and serializes URL words param", () => {
    expect(parseCompareWordsParam(null)).toEqual([]);
    expect(parseCompareWordsParam(" harjaz , hrabnaz , harjaz , wulfaz ")).toEqual([
      "harjaz",
      "hrabnaz",
      "wulfaz",
    ]);
    const ten = Array.from({ length: 10 }, (_, i) => `w${i}`).join(",");
    expect(parseCompareWordsParam(ten)).toHaveLength(MAX_COMPARE_WORDS);
    expect(serializeCompareWordsParam(["harjaz", "hrabnaz", "harjaz"])).toBe("harjaz,hrabnaz");
  });

  it("supports add, remove, and ambiguous replacement without exceeding bounds", () => {
    let list = addCompareWord([], "harjaz");
    list = addCompareWord(list, "hrabnaz");
    list = addCompareWord(list, "harjaz");
    expect(list).toEqual(["harjaz", "hrabnaz"]);

    list = replaceCompareWord(list, "hrabnaz", "gem-pro/hrabnaz-1");
    expect(list).toEqual(["harjaz", "gem-pro/hrabnaz-1"]);

    list = removeCompareWord(list, "harjaz");
    expect(list).toEqual(["gem-pro/hrabnaz-1"]);

    const full = Array.from({ length: MAX_COMPARE_WORDS }, (_, i) => `w${i}`);
    expect(addCompareWord(full, "extra")).toHaveLength(MAX_COMPARE_WORDS);
  });

  it("formats class, rime, attestations, and shared stave groups", () => {
    const w1 = makeWord({ entry_id: "gem-pro/harjaz-1", lemma: "harjaz", class: "noun.ja.m" });
    const w2 = makeWord({
      entry_id: "gem-pro/hrabnaz-1",
      lemma: "hrabnaz",
      class: "noun.a.m",
      rime: { nucleus: "a", coda: "bn", total: 6 },
    });
    const w3 = makeWord({
      entry_id: "gem-pro/wulfaz-1",
      lemma: "wulfaz",
      label: { kind: "reconstructed", inscriptions: [], checked_against: null },
      gender: null,
      class: null,
      pos: "verb",
      stave: { kind: "consonant", value: "w" },
      rime: null,
    });

    expect(formatCompareClass(w1)).toBe("masculine, ja-stem");
    expect(formatCompareClass(w3)).toBe("verb");
    expect(formatCompareRime(w1.rime)).toBe("-arj- (18)");
    expect(formatCompareRime(w3.rime)).toBe("–");
    expect(formatAttestationText("swabaharjaz", "compound")).toBe("in swabaharjaz");
    expect(formatAttestationText("harjaz", "direct")).toBe("harjaz");

    const shared = buildSharedStaveMap({
      words: [w1, w2, w3],
      alliteration_groups: [
        { stave: "h", is_vowel: false, entry_ids: ["gem-pro/harjaz-1", "gem-pro/hrabnaz-1"] },
      ],
    });
    expect(shared.get("gem-pro/harjaz-1")?.peers).toEqual(["hrabnaz"]);
    expect(shared.get("gem-pro/hrabnaz-1")?.peers).toEqual(["harjaz"]);
    expect(shared.get("gem-pro/wulfaz-1")).toBeUndefined();

    const byId = new Map([
      [w1.entry_id, w1],
      [w2.entry_id, w2],
    ]);
    expect(
      formatAlliterationGroupLine(
        { stave: "h", is_vowel: false, entry_ids: [w1.entry_id, w2.entry_id] },
        byId,
      ),
    ).toBe("Alliterate together on h: harjaz, hrabnaz");
  });
});
