import { describe, expect, it } from "vitest";

import type { EntryDetail, InscriptionResult } from "../../wasm/pkg/web/types";
import {
  DEFAULT_PAGE_TITLE,
  formatEntryPageTitle,
  formatInscriptionPageTitle,
  formatPageTitle,
} from "../usePageTitle";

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

  it("formats inscription titles with signum, object, and place", () => {
    const mk = (obj: string | null, place: string | null, unknown = false) =>
      ({
        id: "dr-207",
        signum: "DR 207",
        object: {
          object_type_en: obj,
          find_place: {
            place,
            parish: null,
            district: null,
            municipality: null,
            country: null,
            unknown_provenance: unknown,
          },
        },
      }) as unknown as InscriptionResult;

    expect(formatInscriptionPageTitle(mk("comb", "Vimose"))).toBe(
      "DR 207, comb from Vimose · Wurda",
    );
    expect(formatInscriptionPageTitle(mk("comb", null))).toBe("DR 207, comb · Wurda");
    expect(formatInscriptionPageTitle(mk("comb", "Vimose", true))).toBe("DR 207, comb · Wurda");
    expect(formatInscriptionPageTitle(mk(null, "Vimose"))).toBe("DR 207, Vimose · Wurda");
    expect(formatInscriptionPageTitle(mk(null, null))).toBe("DR 207 · Wurda");
  });
});
