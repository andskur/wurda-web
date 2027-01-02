import { describe, expect, it } from "vitest";

import { presentRuneKennings } from "../runeKennings";
import {
  cleanRuneGloss,
  findLetterBySlug,
  isRuneNameUncertain,
  poemHref,
  primaryRuneName,
  runeHref,
} from "../runeRoutes";
import type { LoreKenning, LoreWork, RuneBlock, ScriptSummary } from "../../wasm/pkg/web/types";

const works: Record<string, LoreWork> = {
  "js-43-4to": {
    id: "js-43-4to",
    title: "JS 43 4to",
    author: "Unknown",
    year: "1660-1680",
    publication: "National and University Library of Iceland",
    url: "https://handrit.is/manuscript/view/is/JS04-0043",
    licence: "Public domain",
    opened: true,
    notes: null,
  },
  "ibr-23-8vo": {
    id: "ibr-23-8vo",
    title: "ÍBR 23 8vo",
    author: "Unknown",
    year: "18th-19th c.",
    publication: "National and University Library of Iceland",
    url: "https://handrit.is/manuscript/view/is/IBR08-0023",
    licence: "Public domain",
    opened: true,
    notes: null,
  },
};

function makeKenning(overrides: Partial<LoreKenning> & { id: string; normalised: string }): LoreKenning {
  return {
    source_kind: "poem_stanza",
    stanza_id: null,
    inscription_id: null,
    inscription_signum: null,
    letter_id: "med.fe",
    unmapped_reason: null,
    rune_value_note: null,
    edition: overrides.normalised,
    manuscript: null,
    kind: "kenning",
    kind_doubtful: false,
    kind_note: null,
    reading_uncertain: false,
    uncertainty_note: null,
    translations: {
      en: {
        literal: "meaning",
        status: "unreviewed_wurda_translation",
        reviewed_by: null,
        reviewed_date: null,
        note: null,
      },
    },
    words: [],
    sources: [],
    ...overrides,
  };
}

function makeBlock(
  letter_id: string,
  script_id: string,
  related_runes: RuneBlock["related_runes"] = [],
): RuneBlock {
  return {
    script_id,
    script_name: script_id,
    letter_id,
    char: "ᚠ",
    forms: [],
    translit: "f",
    sounds: ["f"],
    names: [],
    meaning: null,
    meaning_script_id: null,
    stanzas: [],
    kennings: [],
    inscriptions: [],
    related_runes,
  };
}

describe("runeRoutes", () => {
  it("builds canonical rune and poem URLs", () => {
    expect(runeHref("elder-futhark", "elder.fehu")).toBe("/rune/elder-futhark/fehu");
    expect(runeHref("anglo-frisian-futhorc", "fu.eoh")).toBe("/rune/anglo-frisian-futhorc/eoh");
    expect(poemHref("icelandic")).toBe("/poem/icelandic");
    expect(poemHref("icelandic", "icelandic.1")).toBe("/poem/icelandic#icelandic.1");
  });

  it("finds letters by slug and detects uncertain names", () => {
    const scripts: ScriptSummary[] = [
      {
        id: "elder-futhark",
        name: "Elder Futhark",
        rule_pack_version: "1",
        row_orders: {},
        letters: [
          {
            id: "elder.pertho",
            char: "ᛈ",
            translit: "p",
            aett: 2,
            sounds: ["p"],
            disputed: false,
            names: [{ name: "*perþō", language: "gem-pro", source: "x", uncertain: true }],
          },
        ],
      },
    ];
    const found = findLetterBySlug(scripts, "elder-futhark", "pertho");
    expect(found?.letter.id).toBe("elder.pertho");
    expect(primaryRuneName(found!.letter)).toBe("*perþō");
    expect(isRuneNameUncertain(found!.letter)).toBe(true);
    expect(cleanRuneGloss("wealth (disputed)")).toBe("wealth");
  });
});

describe("presentRuneKennings", () => {
  const feElder = makeBlock("elder.fehu", "elder-futhark", [
    {
      letter_id: "med.fe",
      script_id: "medieval-runes",
      char: "ᚠ",
      name: "fé",
      kind: "same",
      direction: "outgoing",
      sources: [],
      note: null,
    },
    {
      letter_id: "fu.feoh",
      script_id: "anglo-frisian-futhorc",
      char: "ᚠ",
      name: "feoh",
      kind: "same",
      direction: "outgoing",
      sources: [],
      note: null,
    },
  ]);
  const feMed = makeBlock("med.fe", "medieval-runes", [
    {
      letter_id: "elder.fehu",
      script_id: "elder-futhark",
      char: "ᚠ",
      name: "*fehu",
      kind: "same",
      direction: "incoming",
      sources: [],
      note: null,
    },
  ]);
  const feAnglo = makeBlock("fu.feoh", "anglo-frisian-futhorc", [
    {
      letter_id: "elder.fehu",
      script_id: "elder-futhark",
      char: "ᚠ",
      name: "*fehu",
      kind: "same",
      direction: "incoming",
      sources: [],
      note: null,
    },
  ]);
  const blocks = {
    "elder.fehu": feElder,
    "med.fe": feMed,
    "fu.feoh": feAnglo,
  };

  it("deduplicates phrases across poems, preserves variant manuscript, and includes Anglo-Saxon on Elder", () => {
    const kenningsMap = {
      "med.fe": [
        makeKenning({ id: "icelandic.1.1", normalised: "frænda róg", stanza_id: "icelandic.1" }),
        makeKenning({ id: "norwegian.1.1", normalised: "frænda róg", stanza_id: "norwegian.1" }),
        makeKenning({
          id: "icelandic.1.1.var.1",
          normalised: "fyrða gaman",
          stanza_id: "icelandic.1",
          manuscript: "JOb",
        }),
        makeKenning({
          id: "js43.1",
          source_kind: "manuscript",
          normalised: "hesta högg",
          manuscript: "JS 43 4to, 194v",
          sources: [{ work_id: "js-43-4to", locator: "194v", cited_via: null, note: null }],
        }),
        makeKenning({
          id: "ibr23.1",
          source_kind: "manuscript",
          normalised: "hesta högg",
          manuscript: "ÍBR 23 8vo, p. 131",
          sources: [{ work_id: "ibr-23-8vo", locator: "p. 131", cited_via: null, note: null }],
        }),
        makeKenning({
          id: "js43.2",
          source_kind: "manuscript",
          normalised: "aura tala",
          manuscript: "JS 43 4to, 194v",
          sources: [{ work_id: "js-43-4to", locator: "194v", cited_via: null, note: null }],
        }),
      ],
      "fu.feoh": [
        makeKenning({
          id: "old-english.1.1",
          letter_id: "fu.feoh",
          normalised: "frōfur fīra gehwylcum",
          stanza_id: "old-english.1",
        }),
      ],
    };

    const elder = presentRuneKennings(feElder, blocks, kenningsMap, works);
    expect(elder.isElderOnlyRelated).toBe(true);
    expect(elder.kenningRows.filter((r) => r.phrase === "frænda róg")).toHaveLength(1);
    expect(elder.kenningRows[0].sources.map((s) => s.label)).toEqual(["Icelandic", "Norwegian"]);
    expect(elder.kenningRows[0].variants).toHaveLength(1);
    expect(elder.kenningRows[0].variants[0].manuscript).toBe("JOb");
    expect(elder.kenningRows.some((r) => r.phrase === "frōfur fīra gehwylcum")).toBe(true);
    expect(elder.manuscriptRows).toHaveLength(2);
    expect(elder.manuscriptRows.find((r) => r.phrase === "hesta högg")?.sources).toHaveLength(2);

    const anglo = presentRuneKennings(feAnglo, blocks, kenningsMap, works);
    expect(anglo.kenningRows.map((r) => r.phrase)).toEqual(["frōfur fīra gehwylcum"]);
    expect(anglo.manuscriptRows).toHaveLength(0);
  });

  it("merges shared manuscript phrases with both handrit.is links and supports dotted-i runes with only manuscript phrases", () => {
    const eBlock = makeBlock("med.e", "medieval-runes");
    const feMed = makeBlock("med.fe", "medieval-runes");
    const blocks = { "med.e": eBlock, "med.fe": feMed };
    const kenningsMap = {
      "med.fe": [
        makeKenning({
          id: "js43.fe.4",
          source_kind: "manuscript",
          letter_id: "med.fe",
          normalised: "metorð manna",
          manuscript: "JS 43 4to, 194v",
          sources: [{ work_id: "js-43-4to", locator: "194v", cited_via: null, note: null }],
        }),
        makeKenning({
          id: "ibr23.fe.3",
          source_kind: "manuscript",
          letter_id: "med.fe",
          normalised: "metorð manna",
          manuscript: "ÍBR 23 8vo, p. 131",
          sources: [{ work_id: "ibr-23-8vo", locator: "p. 131", cited_via: null, note: null }],
        }),
      ],
      "med.e": [
        makeKenning({
          id: "js43.e.1",
          source_kind: "manuscript",
          letter_id: "med.e",
          normalised: "vök silunga",
          manuscript: "JS 43 4to, 198r",
          sources: [{ work_id: "js-43-4to", locator: "198r", cited_via: null, note: null }],
        }),
        makeKenning({
          id: "ibr23.e.1",
          source_kind: "manuscript",
          letter_id: "med.e",
          normalised: "vök silunga",
          manuscript: "ÍBR 23 8vo, p. 130",
          sources: [{ work_id: "ibr-23-8vo", locator: "p. 130", cited_via: null, note: null }],
        }),
        makeKenning({
          id: "js43.e.2",
          source_kind: "manuscript",
          letter_id: "med.e",
          normalised: "fiska uppdráttur",
          manuscript: "JS 43 4to, 198r",
          sources: [{ work_id: "js-43-4to", locator: "198r", cited_via: null, note: null }],
        }),
        makeKenning({
          id: "js43.e.3",
          source_kind: "manuscript",
          letter_id: "med.e",
          kind: "description",
          normalised: "brotið borð vatna",
          manuscript: "JS 43 4to, 198r",
          sources: [{ work_id: "js-43-4to", locator: "198r", cited_via: null, note: null }],
        }),
        makeKenning({
          id: "js43.e.4",
          source_kind: "manuscript",
          letter_id: "med.e",
          kind: "description",
          normalised: "þil lamað ósa",
          manuscript: "JS 43 4to, 198r",
          sources: [{ work_id: "js-43-4to", locator: "198r", cited_via: null, note: null }],
        }),
      ],
    };

    const fe = presentRuneKennings(feMed, blocks, kenningsMap, works);
    expect(fe.manuscriptRows).toHaveLength(1);
    expect(fe.manuscriptRows[0].phrase).toBe("metorð manna");
    expect(fe.manuscriptRows[0].sources).toEqual([
      {
        kind: "manuscript",
        url: "https://handrit.is/manuscript/view/is/IBR08-0023",
        label: "ÍBR 23 8vo, p. 131",
      },
      {
        kind: "manuscript",
        url: "https://handrit.is/manuscript/view/is/JS04-0043",
        label: "JS 43 4to, 194v",
      },
    ]);

    const e = presentRuneKennings(eBlock, blocks, kenningsMap, works);
    expect(e.hasPoemOrInscriptionRows).toBe(false);
    expect(e.isEmpty).toBe(false);
    expect(e.totalManuscriptCount).toBe(4);
    expect(e.manuscriptRows.find((r) => r.phrase === "vök silunga")?.sources).toHaveLength(2);
  });

  it("omits empty sections when a rune has no phrases", () => {
    const emptyBlock = makeBlock("fu.thorn", "anglo-frisian-futhorc");
    const res = presentRuneKennings(emptyBlock, { "fu.thorn": emptyBlock }, {}, works);
    expect(res.isEmpty).toBe(true);
  });

  it("findLetterBySlug accepts only slug form on rune scripts", () => {
    const scripts: ScriptSummary[] = [
      {
        id: "elder-futhark",
        name: "Elder Futhark",
        rule_pack_version: "1",
        row_orders: {},
        letters: [
          {
            id: "elder.fehu",
            char: "ᚠ",
            translit: "f",
            aett: 1,
            sounds: ["f"],
            disputed: false,
            names: [{ name: "*fehu", language: "gem-pro", source: "x" }],
          },
        ],
      },
      {
        id: "gothic",
        name: "Gothic",
        rule_pack_version: "1",
        row_orders: {},
        letters: [
          {
            id: "gothic.a",
            char: "𐌰",
            translit: "a",
            aett: 1,
            sounds: ["a"],
            disputed: false,
            names: [{ name: "ahsa", language: "got", source: "x" }],
          },
        ],
      },
    ];
    expect(findLetterBySlug(scripts, "elder-futhark", "fehu")?.letter.id).toBe("elder.fehu");
    expect(findLetterBySlug(scripts, "elder-futhark", "elder.fehu")).toBeNull();
    expect(findLetterBySlug(scripts, "gothic", "a")).toBeNull();
  });
});
