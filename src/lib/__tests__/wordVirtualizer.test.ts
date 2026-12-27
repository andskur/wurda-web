import { describe, expect, it } from "vitest";

import type { LetterSection } from "../wordBrowse";
import {
  BinaryIndexedTree,
  computeVisibleRange,
  flattenSections,
  readBrowsePosition,
  resetBrowsePositionsForTests,
  saveBrowsePosition,
  sliceVisibleSections,
} from "../wordVirtualizer";
import type { WordIndexEntry } from "../wordIndex";

function makeEntry(id: string, lemma: string): WordIndexEntry {
  return { id, lemma, pos: "noun", class: "a-stem", gloss: `gloss ${id}`, attested: false };
}

describe("BinaryIndexedTree", () => {
  it("computes prefix sums, updates heights, and locates indices by offset", () => {
    const bit = new BinaryIndexedTree(new Float64Array([10, 20, 30, 40, 50]));
    expect(bit.total()).toBe(150);
    expect(bit.prefixSum(0)).toBe(0);
    expect(bit.prefixSum(1)).toBe(10);
    expect(bit.prefixSum(3)).toBe(60);
    expect(bit.prefixSum(5)).toBe(150);

    expect(bit.findIndexForOffset(-5)).toBe(0);
    expect(bit.findIndexForOffset(0)).toBe(0);
    expect(bit.findIndexForOffset(9.9)).toBe(0);
    expect(bit.findIndexForOffset(10)).toBe(1);
    expect(bit.findIndexForOffset(29.9)).toBe(1);
    expect(bit.findIndexForOffset(30)).toBe(2);
    expect(bit.findIndexForOffset(149)).toBe(4);
    expect(bit.findIndexForOffset(999)).toBe(4);

    const delta = bit.set(2, 50);
    expect(delta).toBe(20);
    expect(bit.get(2)).toBe(50);
    expect(bit.total()).toBe(170);
    expect(bit.prefixSum(3)).toBe(80);
    expect(bit.findIndexForOffset(79)).toBe(2);
    expect(bit.findIndexForOffset(80)).toBe(3);
  });
});

describe("wordVirtualizer slicing", () => {
  const sections: LetterSection[] = [
    {
      letter: "a",
      entries: Array.from({ length: 10 }, (_, i) => makeEntry(`non/a-${i}`, `a${i}`)),
    },
    {
      letter: "b",
      entries: Array.from({ length: 15 }, (_, i) => makeEntry(`non/b-${i}`, `b${i}`)),
    },
    {
      letter: "d",
      entries: Array.from({ length: 5 }, (_, i) => makeEntry(`non/d-${i}`, `d${i}`)),
    },
  ];

  it("flattens sections and maps letters and entry IDs to virtual indices", () => {
    const flat = flattenSections(sections);
    expect(flat.rows.length).toBe(3 + 30);
    expect(flat.sectionStartByLetter.get("a")).toBe(0);
    expect(flat.sectionStartByLetter.get("b")).toBe(11);
    expect(flat.sectionEndByLetter.get("b")).toBe(26);
    expect(flat.indexByEntryId.get("non/b-0")).toBe(12);
    expect(flat.indexByEntryId.get("non/d-4")).toBe(32);
  });

  it("conserves exact total height when slicing mid-section and preserves sticky heading", () => {
    const flat = flattenSections(sections);
    const heights = new Float64Array(
      flat.rows.map((row, idx) => (row.kind === "heading" ? 45 : 40 + (idx % 3) * 12)),
    );
    const bit = new BinaryIndexedTree(heights);

    // Slice starting in the middle of "b" and ending in the middle of "d"
    const sliced = sliceVisibleSections(flat.rows, bit, 16, 29);
    expect(sliced.slices.map((s) => s.letter)).toEqual(["b", "d"]);
    expect(sliced.slices[0].headingIndex).toBe(11);
    expect(sliced.slices[0].entries[0].vIndex).toBe(16);
    expect(sliced.slices[0].innerTopSpacerPx).toBeGreaterThan(0);
    expect(sliced.slices[0].innerBottomSpacerPx).toBe(0);
    expect(sliced.slices[1].innerTopSpacerPx).toBe(0);
    expect(sliced.slices[1].innerBottomSpacerPx).toBeGreaterThan(0);

    let sum = sliced.outerTopSpacerPx + sliced.outerBottomSpacerPx;
    for (const slice of sliced.slices) {
      sum += bit.get(slice.headingIndex) + slice.innerTopSpacerPx + slice.innerBottomSpacerPx;
      for (const item of slice.entries) {
        sum += bit.get(item.vIndex);
      }
    }
    expect(sum).toBe(bit.total());
  });

  it("computes bounded visible range with overscan", () => {
    const flat = flattenSections(sections);
    const bit = new BinaryIndexedTree(new Float64Array(flat.rows.length).fill(44));
    const range = computeVisibleRange(bit, flat.rows.length, 44 * 15, 220, 2, 3);
    expect(range.startIndex).toBe(13);
    expect(range.endIndex).toBe(23);
  });
});

describe("browse position persistence", () => {
  it("saves and restores positions across calls", () => {
    resetBrowsePositionsForTests();
    saveBrowsePosition("k1", {
      language: "non",
      kind: "noun",
      filter: "stein",
      scrollY: 1234,
      anchorEntryId: "non/steinn-1",
      anchorLetter: "s",
      anchorViewportTop: 180,
    });
    expect(readBrowsePosition("k1")).toEqual({
      language: "non",
      kind: "noun",
      filter: "stein",
      scrollY: 1234,
      anchorEntryId: "non/steinn-1",
      anchorLetter: "s",
      anchorViewportTop: 180,
    });
    expect(readBrowsePosition("missing")).toBeNull();
  });
});
