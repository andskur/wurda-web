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
    expect(formatEntryPageTitle(makeEntry("wulfaz", ""))).toBe(
      "*wulfaz, Proto-Germanic noun · Wurda",
    );
    expect(
      formatEntryPageTitle({
        lemma: "wulfaz",
        label: { kind: "reconstructed", inscriptions: [], checked_against: null },
        senses: [],
      }),
    ).toBe("*wulfaz · Wurda");
  });

  it("skips origin-note glosses in titles and never cuts inside quotation marks", () => {
    const mkOfs = (glosses: Array<{ lang: string; text: string }>, pos = "noun"): EntryDetail =>
      ({
        id: "ofs/test-1",
        language: "ofs",
        lemma: "bārna",
        pos,
        label: { kind: "attested", inscriptions: [], checked_against: null },
        senses: [
          {
            id: "s1",
            tags: [],
            glosses: glosses.map((g) => ({
              ...g,
              source: { kind: "wiktionary" },
              review: { status: "unreviewed", by: null, date: null },
            })),
          },
        ],
      }) as unknown as EntryDetail;

    // Origin note + own English meaning -> uses own English meaning.
    expect(
      formatEntryPageTitle(
        mkOfs([
          { lang: "en", text: "Proto-West Germanic *brannijan “to cause to burn, ignite”" },
          { lang: "en", text: "to burn" },
        ]),
      ),
    ).toBe("bārna, to burn · Wurda");

    // Origin note + Richthofen German meaning -> uses German meaning marked as German.
    expect(
      formatEntryPageTitle(
        mkOfs([
          { lang: "de", text: "die acht" },
          { lang: "en", text: "Proto-West Germanic *ą̄htu “persecution”" },
        ]),
      ),
    ).toBe("bārna, German: die acht · Wurda");

    // Origin note only (including multi-word reconstruction) -> language and part of speech.
    expect(
      formatEntryPageTitle(
        mkOfs([{ lang: "en", text: "Proto-West Germanic *fimf tigiwi “fifty”" }], "num"),
      ),
    ).toBe("bārna, Old Frisian numeral · Wurda");

    // Never splits at commas/semicolons inside quotes or cuts inside quotation marks.
    const curly = formatEntryPageTitle(
      makeEntry(
        "testa",
        "meaning with a very long introductory phrase “one, two; three, four”",
        true,
      ),
    );
    expect(curly).not.toMatch(/“[^”]*…/);
    expect(curly).toBe("testa, meaning with a very long introductory phrase… · Wurda");

    const curlyInside = formatEntryPageTitle(
      makeEntry(
        "testd",
        "meaning of the old word “one, two; three, four, five, six”",
        true,
      ),
    );
    expect(curlyInside).not.toMatch(/“[^”]*…/);
    expect(curlyInside).toBe("testd, meaning of the old word · Wurda");

    const straight = formatEntryPageTitle(
      makeEntry(
        "testb",
        'sense describing something called "alpha, beta; gamma, delta"',
        true,
      ),
    );
    expect(straight).not.toMatch(/"[^"]*…/);
    expect(straight).toBe("testb, sense describing something called · Wurda");

    const singleCurly = formatEntryPageTitle(
      makeEntry(
        "testc",
        "sense describing something called ‘alpha, beta; gamma, delta’",
        true,
      ),
    );
    expect(singleCurly).not.toMatch(/‘[^’]*…/);
    expect(singleCurly).toBe("testc, sense describing something called · Wurda");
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
