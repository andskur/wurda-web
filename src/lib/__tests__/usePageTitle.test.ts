import { describe, expect, it } from "vitest";

import type { EntryDetail } from "../../wasm/pkg/web/types";
import { DEFAULT_PAGE_TITLE, formatEntryPageTitle, formatPageTitle } from "../usePageTitle";

function makeEntry(lemma: string, gloss: string, attested = false): EntryDetail {
  return {
    id: "gem-pro/test-1",
    language: "gem-pro",
    lemma,
    pos: "noun",
    class: "a-stem",
    gender: "m",
    label: {
      kind: attested ? "attested" : "reconstructed",
      inscriptions: [],
      checked_against: null,
    },
    senses: [
      {
        index: 1,
        glosses: [{ text: gloss, source: { kind: "wiktionary" }, review: { status: "reviewed" } }],
        examples: [],
      },
    ],
    forms: [],
    stems: {},
    notes: [],
    etymology: [],
    descendants: [],
    sources: [],
    review: { status: "reviewed" },
  } as unknown as EntryDetail;
}

describe("page title helpers", () => {
  it("formats section titles and falls back to the default title", () => {
    expect(DEFAULT_PAGE_TITLE).toBe("Wurda · Old Germanic dictionary and runes");
    expect(formatPageTitle("")).toBe(DEFAULT_PAGE_TITLE);
    expect(formatPageTitle("Runes")).toBe("Runes · Wurda");
  });

  it("formats entry titles with leading asterisk and short first gloss", () => {
    expect(formatEntryPageTitle(makeEntry("wulfaz", "wolf"))).toBe("*wulfaz, wolf · Wurda");
    expect(formatEntryPageTitle(makeEntry("*harjaz", "army, host; warband", true))).toBe(
      "*harjaz, army · Wurda",
    );
    expect(formatEntryPageTitle(makeEntry("wulfaz", ""))).toBe("*wulfaz · Wurda");
  });
});
