import { describe, expect, it } from "vitest";

import type { DescendantNode, SearchHit } from "../../wasm/pkg/web/types";
import {
  filterDefined,
  filterWordOfTheDayPool,
  findShorterPrefixHits,
  localDateKey,
  pickLivingDescendants,
  pickWordOfTheDay,
} from "../searchEmpty";

function makeHit(
  id: string,
  lemma: string,
  pos: string,
  attested: boolean,
): SearchHit {
  return {
    entry_id: id,
    language: "gem-pro",
    lemma,
    pos,
    gender: null,
    class: null,
    gloss_preview: lemma,
    matched: { kind: "headword" },
    score: 1000,
    label: {
      kind: attested ? "attested" : "reconstructed",
      inscriptions: [],
      checked_against: null,
    },
  };
}

function makeDesc(lang: string, term: string, children: DescendantNode[] = []): DescendantNode {
  return {
    lang,
    term,
    target_id: null,
    uncertain: false,
    source: { kind: "wiktionary" },
    review: { status: "unreviewed", by: null, date: null },
    children,
  };
}

describe("filterWordOfTheDayPool", () => {
  it("keeps attested content words, excludes isti-1 and was-1, dedupes, and sorts", () => {
    const hits = [
      makeHit("gem-pro/wulfaz-1", "wulfaz", "noun", false),
      makeHit("gem-pro/harjaz-1", "harjaz", "noun", true),
      makeHit("gem-pro/harjaz-1", "harjaz", "noun", true),
      makeHit("gem-pro/isti-1", "isti", "verb", true),
      makeHit("gem-pro/was-1", "was", "verb", true),
      makeHit("gem-pro/ek-1", "ek", "pron", true),
      makeHit("gem-pro/after-2", "after", "adp", true),
      makeHit("gem-pro/alu-1", "alu", "noun", true),
      makeHit("gem-pro/gastiz-1", "gastiz", "noun", true),
    ];
    const pool = filterWordOfTheDayPool(hits);
    expect(pool.map((h) => h.entry_id)).toEqual([
      "gem-pro/alu-1",
      "gem-pro/gastiz-1",
      "gem-pro/harjaz-1",
    ]);
  });
});

describe("pickWordOfTheDay", () => {
  it("returns the same item all local day and rotates across days", () => {
    const pool = Array.from({ length: 60 }, (_, i) => `word-${i}`);
    const morning = new Date(2026, 11, 22, 0, 15, 0);
    const night = new Date(2026, 11, 22, 23, 45, 0);
    const nextDay = new Date(2026, 11, 23, 0, 5, 0);

    expect(localDateKey(morning)).toBe("2026-12-22");
    expect(localDateKey(night)).toBe("2026-12-22");
    expect(pickWordOfTheDay(pool, morning)).toBe(pickWordOfTheDay(pool, night));
    expect(pickWordOfTheDay(pool, morning)).not.toBe(pickWordOfTheDay(pool, nextDay));
    expect(pickWordOfTheDay([], morning)).toBeNull();
  });
});

describe("pickLivingDescendants", () => {
  it("prefers modern living languages and deduplicates by language", () => {
    const tree: DescendantNode[] = [
      makeDesc("ang", "horn", [makeDesc("en", "horn"), makeDesc("en", "horny")]),
      makeDesc("goh", "horn", [makeDesc("de", "Horn")]),
      makeDesc("non", "horn", [makeDesc("sv", "horn"), makeDesc("is", "horn")]),
      makeDesc("got", "haurn"),
    ];
    const picked = pickLivingDescendants(tree, 3);
    expect(picked).toEqual([
      { lang: "en", term: "horn" },
      { lang: "de", term: "Horn" },
      { lang: "sv", term: "horn" },
    ]);
  });
});

describe("findShorterPrefixHits", () => {
  it("shortens one character at a time down to 2 and caps at 5 hits", async () => {
    const calls: string[] = [];
    const corpus = [
      makeHit("gem-pro/wulfaz-1", "wulfaz", "noun", false),
      makeHit("gem-pro/wulfariks-1", "Wulfarīks", "propn", false),
      makeHit("gem-pro/wulfagaizaz-1", "Wulfagaizaz", "propn", false),
      makeHit("gem-pro/wulfaharduz-1", "Wulfaharduz", "propn", false),
      makeHit("gem-pro/wulfaherjaz-1", "Wulfaharjaz", "propn", false),
      makeHit("gem-pro/wulfamunduz-1", "Wulfamunduz", "propn", false),
    ];

    const res = await findShorterPrefixHits("*wulfs", async (prefix) => {
      calls.push(prefix);
      return corpus.filter((h) => h.lemma.toLowerCase().startsWith(prefix.toLowerCase()));
    }, 5);

    expect(calls).toEqual(["wulf"]);
    expect(res?.prefix).toBe("wulf");
    expect(res?.hits).toHaveLength(5);
    expect(res?.hits.map((h) => h.lemma)).toContain("wulfaz");
  });

  it("stops at 2 characters and returns null when nothing matches", async () => {
    const calls: string[] = [];
    const res = await findShorterPrefixHits("zzzzq", async (prefix) => {
      calls.push(prefix);
      return [];
    });
    expect(calls).toEqual(["zzzz", "zzz", "zz"]);
    expect(res).toBeNull();
  });
});

describe("filterDefined", () => {
  it("omits null and undefined entries cleanly", () => {
    expect(filterDefined(["a", null, "b", undefined, "c"])).toEqual(["a", "b", "c"]);
  });
});
