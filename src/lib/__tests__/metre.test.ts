import { describe, expect, it } from "vitest";

import type { DraftItem } from "../draft";
import {
  METRE_EXAMPLES,
  annotateLineWords,
  draftToMetreWords,
  extractInscriptionSections,
  formatLineRole,
  formatRhymeTag,
  formatStaveTag,
  formatSyllableCount,
  formatVerdictWord,
  groupMetreAssumptions,
  normalizeSectionParam,
  splitMetreResults,
} from "../metre";
import type {
  InscriptionResult,
  MetreCheckItem,
  MetreLine,
} from "../../wasm/pkg/web/types";

describe("metre helpers", () => {
  it("defines the four cleared example texts without em dashes", () => {
    expect(METRE_EXAMPLES.map((e) => e.id)).toEqual([
      "gallehus",
      "voluspa-3",
      "havamal-77",
      "karlevi",
    ]);
    for (const ex of METRE_EXAMPLES) {
      expect(ex.text).not.toContain("—");
      expect(ex.source).not.toContain("—");
    }
  });

  it("formats verdict words, line roles, and syllable counts", () => {
    expect(formatVerdictWord("fits")).toBe("Fits");
    expect(formatVerdictWord("close")).toBe("Close");
    expect(formatVerdictWord("does_not_fit")).toBe("Does not fit");
    expect(formatVerdictWord("cannot_tell")).toBe("Cannot tell");

    expect(formatLineRole("on_verse")).toBe("on-verse");
    expect(formatLineRole("off_verse")).toBe("off-verse");
    expect(formatLineRole("full_line")).toBe("full line");

    expect(formatSyllableCount(4, 4)).toBe("4 raw / 4 resolved");
    expect(formatSyllableCount(7, 6)).toBe("7 raw -> 6 resolved");
  });

  it("groups assumed_stressed notes onto one line while keeping other notes", () => {
    const grouped = groupMetreAssumptions([
      {
        line_index: null,
        code: "rhythm_not_judged",
        detail: "Rhythm was not judged.",
      },
      {
        line_index: 0,
        code: "assumed_stressed",
        detail: "No part of speech given for 'Holtijaz'; assumed stressed.",
      },
      {
        line_index: 1,
        code: "assumed_stressed",
        detail: "No part of speech given for 'horna'; assumed stressed.",
      },
      {
        line_index: 1,
        code: "assumed_stressed",
        detail: "No part of speech given for 'Holtijaz'; assumed stressed.",
      },
      {
        line_index: 0,
        code: "verb_carries_stave",
        detail: "Verb 'Wurte' carries a stave.",
      },
    ]);

    expect(grouped).toEqual([
      { code: "rhythm_not_judged", lineIndex: null, detail: "Rhythm was not judged." },
      { code: "verb_carries_stave", lineIndex: 0, detail: "Verb 'Wurte' carries a stave." },
      {
        code: "assumed_stressed",
        lineIndex: null,
        detail: "No part of speech given; assumed stressed: Holtijaz, horna",
      },
    ]);
  });

  it("splits Proto-Germanic period forms from modern use of later Norse metres", () => {
    const mk = (id: string, usage: MetreCheckItem["usage"]): MetreCheckItem => ({
      metre_id: id,
      metre_name: id,
      usage,
      usage_note: usage === "modern_use" ? "modern use of a later Norse metre" : null,
      review: "checked",
      review_note: null,
      verdict: "cannot_tell",
      fragment: true,
      division: "given",
      equally_good_divisions: 1,
      assumptions: [],
      lines: [],
    });

    const gemPro = splitMetreResults("gem-pro", [
      mk("germanic_long_line", "period_form"),
      mk("fornyrdislag", "modern_use"),
    ]);
    expect(gemPro.primary.map((m) => m.metre_id)).toEqual(["germanic_long_line"]);
    expect(gemPro.modern.map((m) => m.metre_id)).toEqual(["fornyrdislag"]);

    const non = splitMetreResults("non", [
      mk("fornyrdislag", "period_form"),
      mk("drottkvaett", "period_form"),
    ]);
    expect(non.primary).toHaveLength(2);
    expect(non.modern).toEqual([]);
  });

  it("converts draft items to ordered MetreWordInput values without separators", () => {
    const items: DraftItem[] = [
      {
        id: "1",
        kind: "entry",
        entryId: "gem-pro/harjaz-1",
        form: "harjaz",
        slot: null,
        lineBreakAfter: true,
      },
      {
        id: "2",
        kind: "free",
        text: "hlewagastiz",
        lineBreakAfter: false,
      },
    ];

    expect(draftToMetreWords(items)).toEqual([
      { form: "harjaz", entry_id: "gem-pro/harjaz-1", line_break_after: true },
      { form: "hlewagastiz", entry_id: null, line_break_after: false },
    ]);
  });

  it("annotates words with non-colour stave and rhyme tags", () => {
    const line: MetreLine = {
      index: 0,
      role: "on_verse",
      words: ["Folginn", "liggr", "hinns", "fylgðu"],
      raw_syllables: 6,
      resolved_syllables: 6,
      stressed_words: [0, 3],
      staves: [
        { word_index: 0, word: "Folginn", stave: "f", is_head_stave: false, promoted: false },
        { word_index: 3, word: "fylgðu", stave: "f", is_head_stave: true, promoted: true },
      ],
      head_stave: "f",
      rhymes: [
        {
          kind: "half",
          first_word_index: 0,
          first_word: "Folginn",
          first_syllable: 0,
          first_segment: "olg",
          second_word_index: 3,
          second_word: "fylgðu",
          second_syllable: 0,
          second_segment: "ylg",
          second_is_penultimate: true,
          used_vowel_equivalence: false,
        },
      ],
      rules: [],
    };

    const annotated = annotateLineWords(line);
    expect(annotated[0].stave && formatStaveTag(annotated[0].stave)).toBe("stave: f");
    expect(annotated[0].rhymes.map(formatRhymeTag)).toEqual(["half: olg"]);
    expect(annotated[1].stave).toBeNull();
    expect(annotated[3].stave && formatStaveTag(annotated[3].stave)).toBe("head: f, promoted");
    expect(annotated[3].rhymes.map(formatRhymeTag)).toEqual(["half: ylg"]);
  });

  it("extracts section previews for multi-reading inscriptions", () => {
    const fakeInscription = {
      id: "dr-261",
      signum: "DR 261",
      rundata_signum: "DR 261 $U",
      other_signa: [],
      object: {
        object_type: null,
        material_type: null,
        material: null,
        find_place: { place: null, parish: null, district: null, municipality: null, country: "SE" },
        current_location: null,
        lost: false,
      },
      dating: { text: "", period: "proto_norse", year_from: null, year_to: null },
      transliteration: "§AP ek erilaz sa wilagaz hateka §AQ ek erilaz sawilagaz hateka §B alu",
      runes: null,
      readings: [
        {
          kind: "fornspr",
          language_label: "urnordisk",
          text: "§AP Ek erilaz sa Wilagaz haite'ka §AQ Ek erilaz Sawilagaz haite'ka §B ... alu",
          source_file: "FORNSPR",
          source_signum: "DR 261 $U",
        },
      ],
      tokens: [],
      source: {
        database: "Rundata 3.1",
        version: "3.1",
        url: "https://example.invalid",
        licence: "ODbL-1.0 AND DbCL-1.0",
        attribution: "Rundata",
      },
    } as unknown as InscriptionResult;

    const sections = extractInscriptionSections(fakeInscription);
    expect(sections.get("§AP")).toBe("Ek erilaz sa Wilagaz haite'ka");
    expect(sections.get("§AQ")).toBe("Ek erilaz Sawilagaz haite'ka");
    expect(sections.get("§B")).toBe("... alu");
    expect(normalizeSectionParam("ap")).toBe("§AP");
    expect(normalizeSectionParam("§aq")).toBe("§AQ");
  });
});
