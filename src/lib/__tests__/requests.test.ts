import { describe, expect, it } from "vitest";

import {
  displayLemma,
  entryHref,
  formatInscriptions,
  formatPosLine,
  formatSlotChips,
  scriptFontClass,
} from "../format";
import {
  buildAlliterateRequest,
  buildAnalyseRequest,
  buildAttestsRequest,
  buildBindrunesRequest,
  buildEntryRequest,
  buildEtymologyRequest,
  buildParadigmRequest,
  buildReadRequest,
  buildRhymeRequest,
  buildSearchRequest,
  buildTranslitRequest,
  buildWriteRequest,
} from "../requests";

describe("request builders", () => {
  it("builds search, entry, etymology, paradigm, and analyse requests", () => {
    expect(buildSearchRequest({ query: "  wolf ", language: "  ", mode: "auto", typos: true })).toEqual({
      query: "wolf",
      mode: "auto",
      typos: true,
    });
    expect(buildSearchRequest({ query: "", limit: 100, attestedOnly: true })).toEqual({
      query: "",
      limit: 100,
      attested_only: true,
    });
    expect(buildEntryRequest({ idOrLemma: " gem-pro/wulfaz-1 ", language: "gem-pro", withRunes: true })).toEqual({
      id_or_lemma: "gem-pro/wulfaz-1",
      language: "gem-pro",
      with_runes: true,
    });
    expect(buildEtymologyRequest({ id: " gem-pro/a ", maxDepth: 3 })).toEqual({
      id: "gem-pro/a",
      max_depth: 3,
    });
    expect(buildParadigmRequest(" gem-pro/a ")).toEqual({ id: "gem-pro/a" });
    expect(buildAnalyseRequest({ form: " wulfōs ", language: "gem-pro" })).toEqual({
      form: "wulfōs",
      language: "gem-pro",
    });
    expect(
      buildAttestsRequest({
        idOrLemma: " non/steinn-1 ",
        language: "non",
        country: "NO",
        region: "Bergen",
        period: "medieval",
      }),
    ).toEqual({
      id_or_lemma: "non/steinn-1",
      language: "non",
      country: "NO",
      region: "Bergen",
      period: "medieval",
    });
  });

  it("builds write, read, transliterate, alliterate, and rhyme requests", () => {
    expect(
      buildWriteRequest({
        textOrId: " hundaz ",
        pairing: "gem-pro.ef",
        separator: "single-dot",
        direction: "ltr",
        maxAlternatives: 4,
        trace: true,
        bindrunes: true,
      }),
    ).toEqual({
      text_or_id: "hundaz",
      pairing: "gem-pro.ef",
      separator: "single-dot",
      direction: "ltr",
      max_alternatives: 4,
      trace: true,
      bindrunes: true,
    });
    expect(buildBindrunesRequest(" medieval-runes ")).toEqual({ script: "medieval-runes" });
    expect(buildReadRequest({ runes: " ᚺᛁᛚᛞᛁᛉ ", maxCandidates: 10 })).toEqual({
      runes: "ᚺᛁᛚᛞᛁᛉ",
      max_candidates: 10,
    });
    expect(buildTranslitRequest({ text: "fuþark", script: "ef", reverse: true })).toEqual({
      text: "fuþark",
      script: "ef",
      reverse: true,
    });
    expect(
      buildAlliterateRequest({
        word: "harjaz",
        pos: ["noun"],
        prefixSkip: true,
        sameVowel: false,
        norse: true,
      }),
    ).toEqual({
      word: "harjaz",
      pos: ["noun"],
      prefix_skip: true,
      same_vowel: false,
      norse: true,
    });
    expect(
      buildRhymeRequest({
        word: "harjaz",
        pos: [],
        half: true,
        loose: true,
        limit: 20,
      }),
    ).toEqual({
      word: "harjaz",
      half: true,
      loose: true,
      limit: 20,
    });
  });
});

describe("format helpers", () => {
  it("prefixes reconstructed lemmas without doubling asterisks", () => {
    const recon = { kind: "reconstructed" as const, inscriptions: [], checked_against: null };
    const attested = {
      kind: "attested" as const,
      inscriptions: ["KJ 12", { id: "DR 3", reading_id: "r1" }],
      checked_against: null,
    };
    expect(displayLemma("wulfaz", recon)).toBe("*wulfaz");
    expect(displayLemma("*wulfaz", recon)).toBe("*wulfaz");
    expect(displayLemma("hildiz", attested)).toBe("hildiz");
    expect(formatInscriptions(attested)).toEqual(["KJ 12", "DR 3 (r1)"]);
  });

  it("formats pos lines, slot chips, hrefs, and script font classes", () => {
    expect(formatPosLine("noun", "m", "a-stem")).toBe("noun, masculine · a-stem");
    expect(formatPosLine("verb", null, null)).toBe("verb");
    expect(formatSlotChips("nom.pl")).toEqual(["nom", "pl"]);
    expect(formatSlotChips("Case=Nom|Number=Sing")).toEqual(["nom", "sing"]);
    expect(entryHref("gem-pro/wulfaz-1")).toBe("/entry/gem-pro/wulfaz-1");
    expect(entryHref("swerdą")).toBe("/entry/swerd%C4%85");
    expect(scriptFontClass("got")).toBe("gothic");
    expect(scriptFontClass("gmq-pro")).toBe("runes");
    expect(scriptFontClass("ang")).toBe("lemma");
  });
});
