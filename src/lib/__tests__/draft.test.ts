import { describe, expect, it } from "vitest";

import {
  appendDraftItem,
  buildDraftStaveGroups,
  countRunesWithoutSeparators,
  createDraftRecord,
  draftItemWriteArgs,
  findSharedInscriptions,
  formatDraftTransliteration,
  groupDraftIntoLines,
  MEDIEVAL_PAIRING_ID,
  moveDraftItem,
  needsRunicResolution,
  removeDraftItem,
  replaceDraftItem,
  toggleDraftLineBreak,
} from "../draft";

describe("draft model", () => {
  it("appends, moves, replaces, toggles line breaks, and removes items cleanly", () => {
    let draft = createDraftRecord("d1", "Horn");
    draft = appendDraftItem(draft, {
      id: "i1",
      kind: "entry",
      entryId: "gem-pro/ek-1",
      form: "ek",
      slot: null,
      lineBreakAfter: false,
    });
    draft = appendDraftItem(draft, {
      id: "i2",
      kind: "entry",
      entryId: "gem-pro/hurna-1",
      form: "hurną",
      slot: null,
      lineBreakAfter: false,
    });
    draft = appendDraftItem(draft, {
      id: "i3",
      kind: "free",
      text: "hlewagastiz",
      lineBreakAfter: false,
    });

    expect(draft.items.map((i) => i.id)).toEqual(["i1", "i2", "i3"]);
    draft = moveDraftItem(draft, "i3", -1);
    expect(draft.items.map((i) => i.id)).toEqual(["i1", "i3", "i2"]);
    draft = toggleDraftLineBreak(draft, "i3");
    expect(groupDraftIntoLines(draft.items)).toHaveLength(2);
    expect(formatDraftTransliteration(draft.items)).toBe("ek hlewagastiz\nhurną");

    draft = replaceDraftItem(draft, "i2", {
      id: "ignored",
      kind: "entry",
      entryId: "gem-pro/hrabnaz-1",
      form: "hrabnaz",
      slot: "nom.sg",
      lineBreakAfter: false,
    });
    expect(draft.items[2].id).toBe("i2");
    expect(draft.items[2].kind).toBe("entry");
    if (draft.items[2].kind === "entry") {
      expect(draft.items[2].form).toBe("hrabnaz");
    }

    draft = removeDraftItem(draft, "i1");
    expect(draft.items).toHaveLength(2);
  });

  it("counts Elder Futhark runes excluding runic punctuation and separators", () => {
    // Runic single dot U+16EB, double dot U+16EC, cross U+16ED are excluded.
    expect(countRunesWithoutSeparators("ᛖᚲ᛫ᚺᚱᚨᛒᚾᚨᛉ᛬ᚺᚢᚱᚾᚨ᛭ᛏᚨᚹᛁᛞᛟ")).toBe(20);
    expect(countRunesWithoutSeparators("𐍅𐌿𐌻𐍆𐍃᛫𐌳𐌰𐌲𐍃")).toBe(9);
    expect(countRunesWithoutSeparators("ᛖᚲ ᚺᚱᚨᛒᚾᚨᛉ ᚺᚢᚱᚾᚨ ᛏᚨᚹᛁᛞᛟ")).toBe(20);
  });

  it("groups shared staves including vowels together and finds inscriptions sharing 2+ words", () => {
    const items = [
      { id: "1", kind: "entry" as const, entryId: "e1", form: "ek", slot: null, lineBreakAfter: false },
      { id: "2", kind: "entry" as const, entryId: "e2", form: "hrabnaz", slot: null, lineBreakAfter: false },
      { id: "3", kind: "entry" as const, entryId: "e3", form: "hurną", slot: null, lineBreakAfter: false },
      { id: "4", kind: "free" as const, text: "aluz", lineBreakAfter: false },
    ];
    const staves = new Map([
      ["1", { kind: "vowel" as const, value: "e" }],
      ["2", { kind: "consonant" as const, value: "h" }],
      ["3", { kind: "consonant" as const, value: "h" }],
      ["4", { kind: "vowel" as const, value: "a" }],
    ]);
    const groups = buildDraftStaveGroups(items, staves);
    expect(groups).toHaveLength(2);
    expect(groups.find((g) => g.isVowel)?.items.map((x) => x.text)).toEqual(["ek", "aluz"]);
    expect(groups.find((g) => g.label === "h")?.items.map((x) => x.text)).toEqual([
      "hrabnaz",
      "hurną",
    ]);

    const shared = findSharedInscriptions(
      new Map([
        [
          "gem-pro/ek-1",
          {
            label: "ek",
            attestations: [
              { inscription_id: "dr-12", signum: "DR 12" },
              { inscription_id: "vr-1", signum: "Vr 1" },
            ],
          },
        ],
        [
          "gem-pro/hrabnaz-1",
          {
            label: "hrabnaz",
            attestations: [{ inscription_id: "vr-1", signum: "Vr 1" }],
          },
        ],
        [
          "gem-pro/hurna-1",
          {
            label: "hurną",
            attestations: [
              { inscription_id: "dr-12", signum: "DR 12" },
              { inscription_id: "n-kj50", signum: "N KJ50" },
            ],
          },
        ],
      ]),
    );
    expect(shared.map((m) => m.signum)).toEqual(["DR 12", "Vr 1"]);
    expect(shared[0].matchedWords).toEqual(["ek", "hurną"]);
  });

  it("uses runicText or entry slot for dictionary draft items while keeping legacy drafts working", () => {
    expect(
      draftItemWriteArgs({
        id: "1",
        kind: "entry",
        entryId: "non/ulfr-1",
        form: "ulfar",
        runicText: "ulfaʀ",
        slot: "Case=Nom|Definite=Ind|Number=Plur",
        lineBreakAfter: false,
      }),
    ).toEqual({ textOrId: "ulfaʀ" });

    expect(
      draftItemWriteArgs({
        id: "2",
        kind: "entry",
        entryId: "non/ulfr-1",
        form: "ulfr",
        slot: "Case=Nom|Definite=Ind|Number=Sing",
        lineBreakAfter: false,
      }),
    ).toEqual({ textOrId: "non/ulfr-1", slot: "Case=Nom|Definite=Ind|Number=Sing" });

    expect(
      draftItemWriteArgs({
        id: "3",
        kind: "entry",
        entryId: "gem-pro/ek-1",
        form: "ek",
        slot: null,
        lineBreakAfter: false,
      }),
    ).toEqual({ textOrId: "gem-pro/ek-1" });

    expect(
      draftItemWriteArgs({
        id: "4",
        kind: "free",
        text: "ulfar",
        lineBreakAfter: false,
      }),
    ).toEqual({ textOrId: "ulfar" });

    // Under medieval runes, write uses entryId + slot or plain form (never Younger Futhark runicText).
    expect(
      draftItemWriteArgs(
        {
          id: "5",
          kind: "entry",
          entryId: "non/ulfr-1",
          form: "ulfr",
          runicText: "ulfʀ",
          slot: "Case=Nom|Definite=Ind|Number=Sing",
          lineBreakAfter: false,
        },
        MEDIEVAL_PAIRING_ID,
      ),
    ).toEqual({ textOrId: "non/ulfr-1", slot: "Case=Nom|Definite=Ind|Number=Sing" });
  });

  it("flags Old Norse draft items saved without runicText and without a paradigm slot", () => {
    expect(
      needsRunicResolution({
        id: "1",
        kind: "entry",
        entryId: "non/ulfr-1",
        form: "ulfr",
        runicText: null,
        slot: "nominative",
        lineBreakAfter: false,
      }),
    ).toBe(true);
    expect(
      needsRunicResolution({
        id: "2",
        kind: "entry",
        entryId: "non/ulfr-1",
        form: "ulfr",
        runicText: "ulfʀ",
        slot: "nominative",
        lineBreakAfter: false,
      }),
    ).toBe(false);
    expect(
      needsRunicResolution({
        id: "3",
        kind: "entry",
        entryId: "non/ulfr-1",
        form: "ulfr",
        runicText: null,
        slot: "Case=Nom|Definite=Ind|Number=Sing",
        lineBreakAfter: false,
      }),
    ).toBe(false);
    expect(
      needsRunicResolution({
        id: "4",
        kind: "entry",
        entryId: "non/ulfr-1",
        form: "ulfr",
        runicText: null,
        slot: null,
        lineBreakAfter: false,
      }),
    ).toBe(false);
    expect(
      needsRunicResolution({
        id: "5",
        kind: "entry",
        entryId: "gem-pro/wulfaz-1",
        form: "wulfaz",
        runicText: null,
        slot: "nominative",
        lineBreakAfter: false,
      }),
    ).toBe(false);
  });
});
