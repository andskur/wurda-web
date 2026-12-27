import { describe, expect, it } from "vitest";

import {
  COMPANIONS,
  LANGUAGES,
  LANGUAGE_SETTINGS,
  OPTIONAL_LANGUAGES,
  PGMC_PAIRING,
  buildPairingOptions,
  formatBytesMb,
  formatDictionarySource,
  isLanguageCode,
  isOptionalLanguage,
  isStavelessPairing,
  languageForEntryId,
  languageForPairing,
  languageForPath,
  languageLabel,
  languageSettings,
  orthographyKeyFamily,
  pairingForLanguage,
  scriptClassForPairing,
  scriptLangForPairing,
  scriptFontNote,
  scriptForPairing,
  settingsForWordsIn,
  signNoun,
  yfVariantFromPairing,
} from "../pairings";

describe("pairings", () => {
  it("knows both Gothic scripts and which tools Gothic has", () => {
    expect(pairingForLanguage("got")).toBe("got.gothic");
    expect(languageForPairing("got.elder-futhark")).toBe("got");
    expect(scriptForPairing("got.gothic")).toBe("gothic");
    expect(scriptForPairing("got.elder-futhark")).toBe("elder-futhark");
    expect(scriptClassForPairing("got.gothic")).toBe("gothic-script");
    expect(scriptClassForPairing("got.elder-futhark")).toBe("");
    expect(scriptLangForPairing("got.gothic")).toBe("got");
    expect(scriptLangForPairing("got.elder-futhark")).toBeUndefined();
    expect(signNoun("got.gothic", 2)).toBe("letters");
    expect(signNoun("got.elder-futhark", 1)).toBe("rune");
    expect(languageSettings("got")?.hasProsody).toBe(false);
    expect(languageSettings("non")?.hasProsody).toBe(true);
    expect(buildPairingOptions().map((p) => p.id)).toContain("got.gothic");
  });

  it("maps entry IDs, paths, and pairings without defaulting across languages", () => {
    expect(languageForEntryId("gem-pro/wulfaz-1")).toBe("gem-pro");
    expect(languageForEntryId("non/ulfr-1")).toBe("non");
    expect(languageForEntryId("gmq-ogt/dagr-1")).toBe("non");
    expect(languageForEntryId("got/wulfs-1")).toBe("got");
    expect(languageForEntryId("ang/wulf-1")).toBe("ang");
    expect(languageForEntryId("ofs/kening-1")).toBe("ofs");
    expect(languageForPairing("ofs.anglo-frisian-futhorc")).toBe("ofs");
    expect(pairingForLanguage("ofs")).toBe("ofs.anglo-frisian-futhorc");
    expect(scriptForPairing("ofs.anglo-frisian-futhorc")).toBe("anglo-frisian-futhorc");
    expect(languageSettings("ofs")?.hasProsody).toBe(false);
    expect(languageForEntryId("osx/wulf-1")).toBeNull();
    expect(languageForPairing("ang.futhorc")).toBe("ang");
    expect(pairingForLanguage("ang")).toBe("ang.futhorc");
    expect(languageForEntryId("constructor/x")).toBeNull();
    expect(languageForPath("/entry/non%2Fulfr-1")).toBe("non");
    expect(languageForPath("/entry/gmq-ogt%2Fdagr-1")).toBe("non");
    expect(languageForPath("/entry/gem-pro%2Fwulfaz-1")).toBe("gem-pro");
    expect(languageForPath("/entry/got%2Fwulfs-1")).toBe("got");
    expect(languageForPath("/runes")).toBeNull();

    expect(LANGUAGES.map((l) => l.code)).toEqual(["gem-pro", "non", "got", "ang", "ofs"]);
    expect(OPTIONAL_LANGUAGES).toEqual(["non", "got", "ang", "ofs"]);
    expect(LANGUAGE_SETTINGS["gem-pro"].scriptLabel).toBe("Elder Futhark");
    expect(LANGUAGE_SETTINGS.non.scriptLabel).toBe("Younger Futhark and medieval runes");
    expect(LANGUAGE_SETTINGS.got.scriptLabel).toBe("Gothic alphabet and Elder Futhark");
    expect(LANGUAGE_SETTINGS.ang.scriptLabel).toBe("Anglo-Saxon runes");
    expect(LANGUAGE_SETTINGS.ofs.scriptLabel).toBe("Anglo-Frisian runes (convention)");
    expect(LANGUAGE_SETTINGS.non.carvedIn).toEqual(["viking-age", "medieval", "gotland-medieval"]);
    expect(COMPANIONS["gmq-ogt"]).toEqual({ language: "non", label: "Old Gutnish" });
    expect(isLanguageCode("gem-pro")).toBe(true);
    expect(isLanguageCode("non")).toBe(true);
    expect(isLanguageCode("gmq-ogt")).toBe(false);
    expect(isOptionalLanguage("non")).toBe(true);
    expect(isOptionalLanguage("gem-pro")).toBe(false);
    expect(languageSettings("gmq-ogt")).toBeNull();
    expect(settingsForWordsIn("gmq-ogt")?.code).toBe("non");

    expect(pairingForLanguage("gem-pro", "staveless")).toBe(PGMC_PAIRING);
    expect(pairingForLanguage("non", "long-branch")).toBe("non.younger-futhark.long-branch");
    expect(pairingForLanguage("non", "short-twig")).toBe("non.younger-futhark.short-twig");
    expect(pairingForLanguage("non", "staveless")).toBe("non.younger-futhark.staveless");
    expect(pairingForLanguage("non", "medieval")).toBe("non.medieval-runes");
    expect(pairingForLanguage("unknown")).toBeUndefined();

    expect(languageForPairing("non.younger-futhark.short-twig")).toBe("non");
    expect(languageForPairing("non.medieval-runes")).toBe("non");
    expect(languageForPairing(PGMC_PAIRING)).toBe("gem-pro");
    expect(scriptForPairing("non.younger-futhark.staveless")).toBe("younger-futhark.staveless");
    expect(scriptForPairing("non.medieval-runes")).toBe("medieval-runes");
    expect(isStavelessPairing("non.younger-futhark.staveless")).toBe(true);
    expect(isStavelessPairing("non.younger-futhark.short-twig")).toBe(false);
    expect(yfVariantFromPairing("non.younger-futhark.short-twig")).toBe("short-twig");
    expect(yfVariantFromPairing("non.medieval-runes")).toBe("medieval");
    expect(yfVariantFromPairing(PGMC_PAIRING)).toBeNull();
    expect(languageLabel("non")).toBe("Old Norse");
    expect(languageLabel("gem-pro")).toBe("Proto-Germanic");
    expect(formatBytesMb(20_480)).toBe("20 KB");
    expect(formatBytesMb(4_946_554)).toBe("4.7 MB");
    expect(formatDictionarySource("Zoega (1910)")).toBe("Zoëga (1910)");
    expect(formatDictionarySource("English Wiktionary")).toBe("English Wiktionary");

    const mockMeta = {
      scripts: [
        {
          id: "elder-futhark",
          name: "Elder Futhark",
          rule_pack_version: "1",
          letters: [],
          row_orders: {},
        },
        {
          id: "younger-futhark.staveless",
          name: "Younger Futhark, staveless (Hälsinge runes)",
          rule_pack_version: "1",
          letters: [],
          row_orders: {},
          font_note: "Staveless font required",
        },
      ],
      pairings: [
        {
          id: "gem-pro.elder-futhark",
          phonology: { id: "gem-pro.early", version: "1" },
          orthography: { id: "elder-futhark.early", version: "1" },
          transliteration: { id: "elder-futhark.std", version: "1" },
          default_separator: "space",
          default_direction: "ltr",
          default_max_alternatives: 4,
          basis: { kind: "draft", text_id: "t", text: "t" },
        },
        {
          id: "non.younger-futhark.staveless",
          phonology: { id: "non.viking", version: "1" },
          orthography: { id: "younger-futhark.staveless", version: "1" },
          transliteration: { id: "younger-futhark.std", version: "1" },
          default_separator: "space",
          default_direction: "ltr",
          default_max_alternatives: 4,
          basis: { kind: "draft", text_id: "t", text: "t" },
        },
      ],
      orthography: [
        {
          id: "elder-futhark.early",
          version: "1",
          target: "elder-futhark",
          sources: ["rundata"],
        },
        {
          id: "younger-futhark.staveless",
          version: "1",
          target: "younger-futhark.staveless",
          sources: ["rundata"],
          key_family: "younger-futhark",
        },
      ],
    };
    const opts = buildPairingOptions(mockMeta);
    expect(opts).toHaveLength(2);
    expect(opts[0].scriptId).toBe("elder-futhark");
    expect(opts[1].fontNote).toBe("Staveless font required");
    expect(opts[1].keyFamily).toBe("younger-futhark");
    expect(scriptFontNote(mockMeta, "younger-futhark.staveless")).toBe("Staveless font required");
    expect(orthographyKeyFamily(mockMeta, "non.younger-futhark.staveless")).toBe("younger-futhark");
    expect(orthographyKeyFamily(mockMeta, "gem-pro.elder-futhark")).toBeNull();
  });
});
