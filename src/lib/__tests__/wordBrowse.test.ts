import { describe, expect, it } from "vitest";

import { addRecentEntryToList, type RecentEntry } from "../recentEntries";
import {
  chunkEntries,
  countByWordKind,
  formatLetterHeading,
  groupEntriesByLetter,
  letterAriaLabel,
  letterHeadingId,
  parseWordKind,
} from "../wordBrowse";
import type { WordIndexEntry } from "../wordIndex";

const SAMPLE_ENTRIES: WordIndexEntry[] = [
  { id: "gem-pro/a-1", lemma: "aluz", pos: "noun", class: "a-stem", gloss: "ale", attested: true },
  { id: "gem-pro/b-1", lemma: "beraną", pos: "verb", class: "verb.st.4", gloss: "bear", attested: false },
  { id: "gem-pro/b-2", lemma: "beuganą", pos: "verb", class: "verb.st-j.5", gloss: "bend", attested: false },
  { id: "gem-pro/d-1", lemma: "dōmijaną", pos: "verb", class: "verb.wk.1", gloss: "judge", attested: false },
  { id: "gem-pro/d-2", lemma: "dōmōną", pos: "verb", class: "verb.wk.3-j", gloss: "rule", attested: false },
  { id: "gem-pro/k-1", lemma: "kunnaną", pos: "verb", class: "verb.pp", gloss: "know", attested: false },
  { id: "gem-pro/i-1", lemma: "isti", pos: "verb", class: "verb.irreg", gloss: "be", attested: true },
  { id: "gem-pro/g-1", lemma: "gōdaz", pos: "adj", class: "a-stem", gloss: "good", attested: false },
  { id: "gem-pro/h-1", lemma: "Harjaz", pos: "propn", class: null, gloss: "name", attested: true },
  { id: "gem-pro/n-1", lemma: "nu", pos: "adv", class: null, gloss: "now", attested: false },
  { id: "gem-pro/e-1", lemma: "ek", pos: "pron", class: null, gloss: "I", attested: true },
  { id: "gem-pro/t-1", lemma: "þrīz", pos: "num", class: null, gloss: "three", attested: true },
  { id: "gem-pro/s-1", lemma: "-az", pos: "x", class: null, gloss: "suffix", attested: false },
];

describe("wordBrowse", () => {
  it("counts all eight word kinds without misclassifying verb.pp or verb.irreg", () => {
    const counts = Object.fromEntries(countByWordKind(SAMPLE_ENTRIES).map((k) => [k.id, k.count]));
    expect(counts).toEqual({
      noun: 1,
      "weak-verb": 2,
      adj: 1,
      "strong-verb": 2,
      propn: 1,
      adv: 1,
      pron: 1,
      num: 1,
    });
  });

  it("parses valid kind IDs and rejects unknown values", () => {
    expect(parseWordKind("noun")).toBe("noun");
    expect(parseWordKind("weak-verb")).toBe("weak-verb");
    expect(parseWordKind("strong-verb")).toBe("strong-verb");
    expect(parseWordKind("unknown")).toBeNull();
    expect(parseWordKind(null)).toBeNull();
  });

  it("keeps 0-count letters in allLetters while excluding empty sections", () => {
    const grouped = groupEntriesByLetter(SAMPLE_ENTRIES, "noun");
    expect(grouped.filteredCount).toBe(1);
    expect(grouped.allLetters).toContain("þ");
    expect(grouped.allLetters[grouped.allLetters.length - 1]).toBe("-");
    expect(grouped.letterCounts.get("a")).toBe(1);
    expect(grouped.letterCounts.get("þ")).toBe(0);
    expect(grouped.letterCounts.get("-")).toBe(0);
    expect(grouped.sections.map((s) => s.letter)).toEqual(["a"]);
  });

  it("chunks arrays cleanly and formats headings", () => {
    expect(chunkEntries([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(formatLetterHeading("-")).toBe("Suffixes (-)");
    expect(formatLetterHeading("þ")).toBe("Þ");
    expect(formatLetterHeading("ð")).toBe("Ð");
    expect(formatLetterHeading("ǫ")).toBe("Ǫ");
    expect(formatLetterHeading("a")).toBe("A");
  });

  it("orders Old Norse browse buckets with á, ð, þ, æ, ø, ǫ, suffixes, and Runes and signs", () => {
    const nonEntries: WordIndexEntry[] = [
      { id: "non/entry-9", lemma: "ᚢᛁᚦᛒᛁᛅᚱᚾ", pos: "propn", class: null, gloss: "a male given name", attested: false },
      { id: "non/entry-31", lemma: "ꝥ", pos: "pron", class: null, gloss: "abbreviation of þat", attested: false },
      { id: "non/ol-1", lemma: "ǫl", pos: "noun", class: null, gloss: "ale", attested: true },
      { id: "non/ox-1", lemma: "øx", pos: "noun", class: null, gloss: "axe", attested: true },
      { id: "non/aevi-1", lemma: "ævi", pos: "noun", class: null, gloss: "lifetime", attested: true },
      { id: "non/thegn-1", lemma: "þegn", pos: "noun", class: null, gloss: "thane", attested: true },
      { id: "non/a-1", lemma: "á", pos: "noun", class: null, gloss: "river", attested: true },
      { id: "non/dagr-1", lemma: "dagr", pos: "noun", class: null, gloss: "day", attested: true },
      { id: "non/ar-1", lemma: "arfr", pos: "noun", class: null, gloss: "inheritance", attested: true },
      { id: "non/suf-1", lemma: "-r", pos: "x", class: null, gloss: "suffix", attested: false },
    ];
    const grouped = groupEntriesByLetter(nonEntries, null, "non");
    expect(grouped.sections.map((s) => s.letter)).toEqual([
      "a",
      "á",
      "d",
      "þ",
      "æ",
      "ø",
      "ǫ",
      "-",
      "runes",
    ]);
    expect(grouped.letterCounts.get("runes")).toBe(2);
    expect(formatLetterHeading("runes")).toBe("Runes and signs");
    expect(letterHeadingId("runes")).toBe("word-letter-runes");
    expect(letterAriaLabel("runes", 8)).toBe("Runes and signs, 8 words");
    expect(letterAriaLabel("runes", 1)).toBe("Runes and signs, 1 word");
  });

  it("filters entries by folded lemma or gloss while keeping 0-count letters disabled", () => {
    const nonEntries: WordIndexEntry[] = [
      { id: "non/ulfr-1", lemma: "úlfr", pos: "noun", class: "a-stem", gloss: "wolf", attested: true },
      { id: "non/sverd-1", lemma: "sverð", pos: "noun", class: "a-stem", gloss: "sword", attested: true },
      { id: "non/thegn-1", lemma: "þegn", pos: "noun", class: "a-stem", gloss: "thane, the free man", attested: true },
      { id: "non/kalla-1", lemma: "kalla", pos: "verb", class: "verb.wk.2", gloss: "call", attested: true },
    ];
    expect(groupEntriesByLetter(nonEntries, null, "non", "ulfr").filteredCount).toBe(1);
    expect(groupEntriesByLetter(nonEntries, null, "non", "sverd").filteredCount).toBe(1);
    expect(groupEntriesByLetter(nonEntries, null, "non", "wolf").filteredCount).toBe(1);
    // Exact non-ASCII þ only matches þegn, not English "the"
    const thornMatch = groupEntriesByLetter(nonEntries, null, "non", "þ");
    expect(thornMatch.filteredCount).toBe(1);
    expect(thornMatch.sections.map((s) => s.letter)).toEqual(["þ"]);
    expect(thornMatch.letterCounts.get("ú")).toBe(0);
    expect(thornMatch.allLetters).toContain("ú");
    // Combined kind + filter
    expect(groupEntriesByLetter(nonEntries, "weak-verb", "non", "call").filteredCount).toBe(1);
    expect(groupEntriesByLetter(nonEntries, "noun", "non", "call").filteredCount).toBe(0);
  });
});

describe("addRecentEntryToList", () => {
  it("prepends, deduplicates by id, and caps the list length", () => {
    const make = (id: string): RecentEntry => ({ id, lemma: id, gloss: id, attested: false });
    let list: RecentEntry[] = [];
    list = addRecentEntryToList(list, make("a"), 3);
    list = addRecentEntryToList(list, make("b"), 3);
    list = addRecentEntryToList(list, make("c"), 3);
    list = addRecentEntryToList(list, make("b"), 3);
    expect(list.map((x) => x.id)).toEqual(["b", "c", "a"]);

    list = addRecentEntryToList(list, make("d"), 3);
    expect(list.map((x) => x.id)).toEqual(["d", "b", "c"]);
  });
});
