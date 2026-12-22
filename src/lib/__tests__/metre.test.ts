import { describe, expect, it } from "vitest";

import type { DraftItem } from "../draft";
import {
  METRE_EXAMPLES,
  annotateLineWords,
  draftToMetreWords,
  extractInscriptionSections,
  formatAssumptionLabel,
  formatLineRole,
  formatRhymeTag,
  formatRuleBadge,
  formatRuleCategory,
  formatRuleReasonLabel,
  formatStaveTag,
  formatSyllableCount,
  formatVerdictLabel,
  formatVerdictWord,
  groupMetreAssumptions,
  matchActiveExample,
  normalizeSectionParam,
  shouldOpenMetreByDefault,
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

  it("tracks active example only while text is unchanged", () => {
    const ex = METRE_EXAMPLES[0];
    expect(matchActiveExample(ex, ex.text)).toBe(ex);
    expect(matchActiveExample(ex, `${ex.text} `)).toBeNull();
    expect(matchActiveExample(null, ex.text)).toBeNull();
  });

  it("formats short-text verdicts with line counts", () => {
    const mkLines = (n: number) =>
      Array.from({ length: n }, (_, index) => ({
        index,
        role: "on_verse" as const,
        words: ["a"],
        raw_syllables: 1,
        resolved_syllables: 1,
        stressed_words: [0],
        staves: [],
        head_stave: null,
        rhymes: [],
        rules: [],
      }));
    expect(
      formatVerdictLabel({
        metre_id: "ljodahattr",
        verdict: "fits",
        fragment: true,
        lines: mkLines(2),
      }),
    ).toBe("Fits so far (2 of 6 lines)");
    expect(
      formatVerdictLabel({
        metre_id: "drottkvaett",
        verdict: "close",
        fragment: true,
        lines: mkLines(4),
      }),
    ).toBe("Close so far (4 of 8 lines)");
    expect(
      formatVerdictLabel({
        metre_id: "ljodahattr",
        verdict: "fits",
        fragment: false,
        lines: mkLines(6),
      }),
    ).toBe("Fits");
    expect(
      formatVerdictLabel({
        metre_id: "fornyrdislag",
        verdict: "does_not_fit",
        fragment: true,
        lines: mkLines(2),
      }),
    ).toBe("Does not fit");
    expect(
      formatVerdictLabel({
        metre_id: "fornyrdislag",
        verdict: "cannot_tell",
        fragment: true,
        lines: mkLines(2),
      }),
    ).toBe("Cannot tell");
    expect(
      formatVerdictLabel({
        metre_id: "custom_metre",
        verdict: "fits",
        fragment: true,
        lines: mkLines(2),
      }),
    ).toBe("Fits so far (incomplete)");
    expect(
      formatVerdictLabel(
        {
          metre_id: "custom_metre",
          verdict: "fits",
          fragment: true,
          lines: mkLines(2),
        },
        new Map([["custom_metre", 4]]),
      ),
    ).toBe("Fits so far (2 of 4 lines)");
  });

  it("maps internal codes to plain labels and distinguishes missing odd-line rhyme", () => {
    const assumptionCodes = [
      "rhythm_not_judged",
      "assumed_stressed",
      "unstressed_word_clash",
      "incomplete_stanza",
      "division_not_given",
      "division_search_budget_exhausted",
      "multiple_equal_divisions",
      "unmatched_text",
      "no_valid_division",
      "empty_input",
      "too_few_words",
      "galdralag_extra_full_line_missing",
      "stanza_ambiguous_fornyrdislag_malahattr",
      "stanza_rhythm_mismatch",
      "pronoun_or_particle_carries_stave",
      "verb_carries_stave",
      "rhyme_vowel_equivalence",
      "merged_words",
      "unexpected_future_code",
    ];
    for (const code of assumptionCodes) {
      const label = formatAssumptionLabel(code);
      expect(label).not.toContain("_");
      expect(label.length).toBeGreaterThan(0);
    }

    const reasonCodes = [
      "staves_match",
      "head_stave_matched",
      "missing_matching_stave",
      "head_stave_unmatched",
      "full_line_alliterates",
      "full_line_missing_alliteration",
      "unpaired_half_line",
      "rhythm_not_judged",
      "positions_in_range",
      "position_count_near",
      "positions_out_of_range",
      "stresses_out_of_range",
      "trochaic_cadence",
      "missing_trochaic_cadence",
      "bugge_cadence_ok",
      "bugge_heavy_trochee_ending",
      "adalhending_found",
      "skothending_found",
      "second_rhyme_not_penultimate",
      "missing_odd_line_rhyme",
      "missing_required_rhyme",
      "custom_reason_code",
    ];
    for (const code of reasonCodes) {
      const label = formatRuleReasonLabel(code);
      expect(label).not.toContain("_");
      expect(label.length).toBeGreaterThan(0);
    }

    expect(formatRuleCategory("alliteration")).toBe("Alliteration");
    expect(formatRuleCategory("positions")).toBe("Syllable count");
    expect(formatRuleCategory("cadence")).toBe("Line ending");
    expect(formatRuleCategory("rhyme")).toBe("Internal rhyme");
    expect(formatRuleCategory("custom_rule")).toBe("Custom rule");

    expect(formatRuleBadge({ status: "pass", reason_code: "missing_odd_line_rhyme" })).toEqual({
      label: "Allowed (missing)",
      variant: "allowed",
    });
    expect(formatRuleBadge({ status: "pass", reason_code: "staves_match" })).toEqual({
      label: "Pass",
      variant: "pass",
    });
    expect(formatRuleBadge({ status: "miss", reason_code: "missing_matching_stave" })).toEqual({
      label: "Miss",
      variant: "miss",
    });
    expect(formatRuleBadge({ status: "unknown", reason_code: "rhythm_not_judged" })).toEqual({
      label: "Not judged",
      variant: "unknown",
    });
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

  it("splits period forms from modern use and orders fits, close, cannot tell, does not fit", () => {
    const mk = (
      id: string,
      usage: MetreCheckItem["usage"],
      verdict: MetreCheckItem["verdict"] = "cannot_tell",
    ): MetreCheckItem => ({
      metre_id: id,
      metre_name: id,
      usage,
      usage_note: usage === "modern_use" ? "modern use of a later Norse metre" : null,
      review: "checked",
      review_note: null,
      verdict,
      fragment: true,
      division: "given",
      equally_good_divisions: 1,
      assumptions: [],
      lines: [],
    });

    const gemPro = splitMetreResults("gem-pro", [
      mk("germanic_long_line", "period_form", "fits"),
      mk("galdralag", "modern_use", "does_not_fit"),
      mk("fornyrdislag", "modern_use", "cannot_tell"),
      mk("drottkvaett", "modern_use", "close"),
      mk("ljodahattr", "modern_use", "fits"),
    ]);
    expect(gemPro.primary.map((m) => m.metre_id)).toEqual(["germanic_long_line"]);
    expect(gemPro.modern.map((m) => m.metre_id)).toEqual([
      "ljodahattr",
      "drottkvaett",
      "fornyrdislag",
      "galdralag",
    ]);

    const non = splitMetreResults("non", [
      mk("galdralag", "period_form", "does_not_fit"),
      mk("fornyrdislag", "period_form", "fits"),
      mk("drottkvaett", "period_form", "close"),
    ]);
    expect(non.primary.map((m) => m.metre_id)).toEqual([
      "fornyrdislag",
      "drottkvaett",
      "galdralag",
    ]);
    expect(non.modern).toEqual([]);

    expect(shouldOpenMetreByDefault({ verdict: "fits" }, 6)).toBe(true);
    expect(shouldOpenMetreByDefault({ verdict: "close" }, 6)).toBe(true);
    expect(shouldOpenMetreByDefault({ verdict: "cannot_tell" }, 6)).toBe(false);
    expect(shouldOpenMetreByDefault({ verdict: "does_not_fit" }, 6)).toBe(false);
    expect(shouldOpenMetreByDefault({ verdict: "does_not_fit" }, 1)).toBe(true);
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
