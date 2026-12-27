import { describe, expect, it } from "vitest";

import {
  buildCrossLinkMap,
  carvedOnSources,
  foldTerm,
  isSenseFromWork,
  printedDictionaryOf,
  resolveDescendantTargetId,
  truncateGloss,
} from "../entryHelpers";
import type { CrossLinkInfo, SenseItem } from "../../wasm/pkg/web/types";

const importedReview = { status: "imported", by: null, date: null };

function makeSense(id: string, tags: string[], source: SenseItem["glosses"][number]["source"]): SenseItem {
  return {
    id,
    tags,
    glosses: [{ lang: "en", text: "gloss", source, review: importedReview }],
  };
}

describe("entryHelpers", () => {
  it("distinguishes Wiktionary and Zoëga (1910) senses", () => {
    const wiki = makeSense("s1", ["masculine"], {
      kind: "wiktionary",
      page: "dagr",
      url: "https://en.wiktionary.org/wiki/dagr",
      dump_date: "2026-10-01",
    });
    const zoegaByTag = makeSense("s2", ["zoega-1910"], { kind: "work", work: "zoega-1910" });
    const zoegaBySource = makeSense("s3", [], { kind: "work", work: "zoega-1910", locator: "1910" });

    expect(isSenseFromWork(wiki, "zoega-1910")).toBe(false);
    expect(isSenseFromWork(zoegaByTag, "zoega-1910")).toBe(true);
    expect(isSenseFromWork(zoegaBySource, "zoega-1910")).toBe(true);
    expect(printedDictionaryOf(wiki)).toBeNull();
    expect(printedDictionaryOf(zoegaByTag)?.label).toBe("Zoëga (1910)");
    const clarkHall = makeSense("s4", [], { kind: "work", work: "clark-hall-1916" });
    expect(printedDictionaryOf(clarkHall)?.label).toBe("Clark Hall (1916)");
  });

  it("truncates long Zoëga glosses at a word boundary", () => {
    expect(truncateGloss("short text", 240)).toBe("short text");

    const long =
      "day; at kveldi skal dag leyfa, at eventide shall the day be praised; dagr kemr upp í austri, sezt í vestri, the day rises in the east, sets in the west; fara at degi, set out by day; um daginn, during the day; dags brún, the break of day; kominn at degi, daybreak.";
    const cut = truncateGloss(long, 240);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(241);
    expect(long.startsWith(cut.slice(0, -1))).toBe(true);
    // Word boundary check: character right after cut in original should be whitespace
    expect(long[cut.length - 1]).toBe(" ");
  });

  it("folds Old Norse terms and resolves non descendants via cross_links", () => {
    expect(foldTerm("úlfr")).toBe("ulfr");
    expect(foldTerm("þegn")).toBe("thegn");
    expect(foldTerm("maðr")).toBe("madr");
    expect(foldTerm("hǫnd")).toBe("hond");
    expect(foldTerm("ævi")).toBe("aevi");

    const crossLinks: CrossLinkInfo[] = [
      {
        entry_id: "non/ulfr-1",
        language: "non",
        lemma: "ulfr",
        pos: "noun",
        gloss_preview: "wolf",
        direction: "incoming",
        relation: "inherited",
      },
      {
        entry_id: "gem-pro/wulfaz-1",
        language: "gem-pro",
        lemma: "wulfaz",
        pos: "noun",
        gloss_preview: "wolf",
        direction: "outgoing",
        relation: "inherited",
      },
    ];
    const map = buildCrossLinkMap(crossLinks);

    expect(resolveDescendantTargetId({ lang: "non", term: "ulfr", target_id: null }, map)).toBe(
      "non/ulfr-1",
    );
    expect(resolveDescendantTargetId({ lang: "non", term: "úlfr", target_id: null }, map)).toBe(
      "non/ulfr-1",
    );
    expect(
      resolveDescendantTargetId({ lang: "non", term: "ulfr", target_id: "non/custom-1" }, map),
    ).toBe("non/custom-1");
    expect(resolveDescendantTargetId({ lang: "got", term: "𐍅𐌿𐌻𐍆𐍃", target_id: null }, map)).toBeNull();
    const withGothic = buildCrossLinkMap([
      { ...crossLinks[0], entry_id: "got/wulfs-1", language: "got", lemma: "wulfs" },
    ]);
    expect(
      resolveDescendantTargetId(
        { lang: "got", term: "𐍅𐌿𐌻𐍆𐍃", roman: "wulfs", target_id: null },
        withGothic,
      ),
    ).toBe("got/wulfs-1");
    expect(
      resolveDescendantTargetId({ lang: "non", term: "wulfs", target_id: null }, withGothic),
    ).toBeNull();
    expect(resolveDescendantTargetId({ lang: "non", term: "wulfaz", target_id: null }, map)).toBeNull();
  });
});

describe("carvedOnSources", () => {
  const source = (database: string) => ({
    database,
    version: "1",
    archive: "test",
    sha256: "test",
    downloaded: "2026-12-26",
    licence: "test",
    attribution: database,
    url: "https://example.org",
  });
  const packs = [
    { source: source("elder") },
    { corpus_id: "viking-age", source: source("viking") },
    { corpus_id: "old-english", source: source("english") },
  ];

  it("credits the databases of the listed inscriptions", () => {
    const entry = { language: "non", attestations: [{ source: source("listed") }] };
    expect(carvedOnSources(entry, packs).map((s) => s.database)).toEqual(["listed"]);
  });

  it("falls back to the open packs of the language when only counts are known", () => {
    expect(carvedOnSources({ language: "non", attestations: [] }, packs).map((s) => s.database)).toEqual(["viking"]);
    expect(carvedOnSources({ language: "gem-pro" }, packs).map((s) => s.database)).toEqual(["elder"]);
    expect(carvedOnSources({ language: "got" }, packs)).toEqual([]);
  });
});
