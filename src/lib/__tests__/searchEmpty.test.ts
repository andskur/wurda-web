import { describe, expect, it } from "vitest";

import type { DescendantNode, SearchHit } from "../../wasm/pkg/web/types";
import {
  filterDefined,
  filterWordOfTheDayPool,
  findShorterPrefixHits,
  isLivingGermanicLang,
  localDateKey,
  pickLivingDescendants,
  pickWordOfTheDay,
} from "../searchEmpty";

const DEAD_OR_HISTORICAL_CODES = [
  "gmq-pro",
  "non",
  "non-oen",
  "non-own",
  "gmq-osw",
  "gmq-osw-lat",
  "gmq-oda",
  "gmq-ogt",
  "gmq-mno",
  "nrn",
  "got",
  "gme-bur",
  "gme-cgo",
  "xvn",
  "ang",
  "enm",
  "enm-esc",
  "enm-nor",
  "gmw-msc",
  "gmw-fin",
  "yol",
  "osx",
  "gml",
  "odt",
  "dum",
  "gmw-jdt",
  "dcr",
  "skw",
  "brc",
  "ofs",
  "goh",
  "gmh",
  "frk",
  "lng",
  "gem-sue",
  "gem-pro",
  "gmw-pro",
  "gmq",
  "rmg",
];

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

  it("never pads with dead or historical languages when fewer than max living exist", () => {
    const talgijanaTree: DescendantNode[] = [
      makeDesc("gmq-pro", "ᛏᚨᛚᚷᛁᛞᚨᛁ", [
        makeDesc("non", "telgja", [
          makeDesc("is", "telgja"),
          makeDesc("nn", "telgja"),
          makeDesc("nn", "tægje"),
          makeDesc("nb", "telgje"),
          makeDesc("gmq-osw", "tælghia"),
          makeDesc("sv", "tälja"),
        ]),
      ]),
    ];
    const picked = pickLivingDescendants(talgijanaTree, 5);
    expect(picked).toEqual([
      { lang: "sv", term: "tälja" },
      { lang: "nb", term: "telgje" },
      { lang: "nn", term: "telgja" },
      { lang: "is", term: "telgja" },
    ]);
    expect(picked.some((d) => d.lang === "gmq-pro" || d.lang === "non" || d.lang === "gmq-osw")).toBe(
      false,
    );
  });

  it("returns an empty list when only dead, historical, or non-Germanic descendants exist", () => {
    const tree: DescendantNode[] = [
      makeDesc("gmq-pro", "ᚺᛚᛖᚹᚨᛉ", [makeDesc("non", "hlé")]),
      makeDesc("gmw-pro", "*alhs", [makeDesc("ang", "ealh"), makeDesc("goh", "alah")]),
      makeDesc("got", "𐌰𐌻𐌷𐍃"),
      makeDesc("la", "alcis"),
    ];
    expect(pickLivingDescendants(tree, 5)).toEqual([]);
  });

  it("includes additional living Germanic languages and excludes dead/historical codes", () => {
    const tree: DescendantNode[] = [
      makeDesc("af", "af"),
      makeDesc("sco", "aff"),
      makeDesc("yi", "עק"),
      makeDesc("nds", "af"),
      makeDesc("ovd", "atter"),
      makeDesc("gmq-gut", "atar"),
      makeDesc("li", "aaf"),
      makeDesc("frr", "ebe"),
      makeDesc("stq", "oawe"),
      makeDesc("gsw", "Äli"),
      makeDesc("bar", "Adel"),
      makeDesc("lb", "ofginn"),
      makeDesc("gmq-pro", "ᛏᚨᛚᚷᛁᛞᚨᛁ"),
      makeDesc("yol", "ov"),
      makeDesc("gmw-msc", "wirk"),
      makeDesc("dcr", "lee af"),
    ];
    const picked = pickLivingDescendants(tree, 20);
    expect(picked.map((d) => d.lang)).toEqual([
      "af",
      "sco",
      "yi",
      "lb",
      "nds",
      "frr",
      "stq",
      "li",
      "gsw",
      "bar",
      "ovd",
      "gmq-gut",
    ]);
    for (const code of DEAD_OR_HISTORICAL_CODES) {
      expect(isLivingGermanicLang(code), `dead/historical code ${code} must be excluded`).toBe(false);
    }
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
