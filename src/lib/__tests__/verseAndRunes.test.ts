import { describe, expect, it } from "vitest";

import type { EntryDetail, ScriptSummary } from "../../wasm/pkg/web/types";
import { extractRuneNameMap, orderRunesByKylver } from "../runeNames";
import { markStaveWords } from "../verseEmpty";

function makeEntry(id: string, lemma: string, glossTexts: string[]): EntryDetail {
  return {
    id,
    language: "gem-pro",
    lemma,
    pos: "noun",
    affix: null,
    gender: null,
    class: null,
    senses: glossTexts.map((text, idx) => ({
      id: `s${idx}`,
      glosses: [
        {
          lang: "en",
          text,
          source: { kind: "wiktionary" },
          review: { status: "unreviewed", by: null, date: null },
        },
      ],
      tags: [],
    })),
    sources: [],
    review: { status: "unreviewed", by: null, date: null },
    etymology: { text: null, links: [], descendants: [] },
    runes: null,
    label: { kind: "reconstructed", inscriptions: [], checked_against: null },
  };
}

describe("markStaveWords", () => {
  it("marks h-words on DR 12 transliteration and runic text", () => {
    const latin = markStaveWords('Ek "Hlewagastiz "Holtijaz horna tawido.', ["h"]);
    expect(latin.filter((s) => s.marked).map((s) => s.text)).toEqual([
      "Hlewagastiz",
      "Holtijaz",
      "horna",
    ]);

    const runic = markStaveWords("ᛖᚲ ᚺᛚᛖᚹᚨᚷᚨᛊᛏᛁᛉ ᚺᛟᛚᛏᛁᛃᚨᛉ ᚺᛟᚱᚾᚨ ᛏᚨᚹᛁᛞᛟ", ["ᚺ"]);
    expect(runic.filter((s) => s.marked).map((s) => s.text)).toEqual([
      "ᚺᛚᛖᚹᚨᚷᚨᛊᛏᛁᛉ",
      "ᚺᛟᛚᛏᛁᛃᚨᛉ",
      "ᚺᛟᚱᚾᚨ",
    ]);
  });
});

describe("orderRunesByKylver", () => {
  it("orders runes by row_orders.kylver so dagaz precedes othala", () => {
    const script: ScriptSummary = {
      id: "elder-futhark",
      name: "Elder Futhark",
      rule_pack_version: "1",
      letters: [
        { id: "elder.fehu", char: "ᚠ", translit: "f", aett: 1, sounds: [], disputed: false },
        { id: "elder.othala", char: "ᛟ", translit: "o", aett: 3, sounds: [], disputed: false },
        { id: "elder.dagaz", char: "ᛞ", translit: "d", aett: 3, sounds: [], disputed: false },
      ],
      row_orders: {
        kylver: ["elder.fehu", "elder.dagaz", "elder.othala"],
        standard: ["elder.fehu", "elder.othala", "elder.dagaz"],
      },
    };
    expect(orderRunesByKylver(script).map((l) => l.char)).toEqual(["ᚠ", "ᛞ", "ᛟ"]);
  });
});

describe("extractRuneNameMap", () => {
  it("extracts single and comma-separated rune names and ignores unrelated glosses", () => {
    const entries = [
      makeEntry("gem-pro/fehu-1", "fehu", ["cattle", "name of the rune ᚠ (f)"]),
      makeEntry("gem-pro/hagla-1", "haglą", ["hail", "name of the rune ᚺ,ᚻ (h)"]),
      makeEntry("gem-pro/haglaz-1", "haglaz", ["hail", "name of the rune ᚺ,ᚻ (h)"]),
      makeEntry("gem-pro/inguz-1", "Inguz", ["name of the rune ᛜ, ᛝ (ng)"]),
      makeEntry("gem-pro/runo-1", "rūnō", ["inscription written with runes"]),
    ];

    const map = extractRuneNameMap(entries);
    expect(map.get("ᚠ")?.map((e) => e.id)).toEqual(["gem-pro/fehu-1"]);
    expect(map.get("ᚺ")?.map((e) => e.id)).toEqual(["gem-pro/hagla-1", "gem-pro/haglaz-1"]);
    expect(map.get("ᛜ")?.map((e) => e.id)).toEqual(["gem-pro/inguz-1"]);
    expect(map.has("ᚢ")).toBe(false);
    expect(map.has("ᚲ")).toBe(false);
    expect(map.has("ᛈ")).toBe(false);
  });
});
