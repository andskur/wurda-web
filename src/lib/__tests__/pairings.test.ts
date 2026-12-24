import { describe, expect, it } from "vitest";

import {
  PGMC_PAIRING,
  formatBytesMb,
  formatDictionarySource,
  isStavelessPairing,
  languageForEntryId,
  languageForPairing,
  languageForPath,
  languageLabel,
  pairingForLanguage,
  scriptForPairing,
  yfVariantFromPairing,
} from "../pairings";

describe("pairings", () => {
  it("maps entry IDs, paths, and pairings without defaulting across languages", () => {
    expect(languageForEntryId("gem-pro/wulfaz-1")).toBe("gem-pro");
    expect(languageForEntryId("non/ulfr-1")).toBe("non");
    expect(languageForEntryId("got/wulfs-1")).toBeNull();
    expect(languageForPath("/entry/non%2Fulfr-1")).toBe("non");
    expect(languageForPath("/entry/gem-pro%2Fwulfaz-1")).toBe("gem-pro");
    expect(languageForPath("/runes")).toBeNull();

    expect(pairingForLanguage("gem-pro", "staveless")).toBe(PGMC_PAIRING);
    expect(pairingForLanguage("non", "long-branch")).toBe("non.younger-futhark.long-branch");
    expect(pairingForLanguage("non", "short-twig")).toBe("non.younger-futhark.short-twig");
    expect(pairingForLanguage("non", "staveless")).toBe("non.younger-futhark.staveless");
    expect(pairingForLanguage("unknown")).toBeUndefined();

    expect(languageForPairing("non.younger-futhark.short-twig")).toBe("non");
    expect(languageForPairing(PGMC_PAIRING)).toBe("gem-pro");
    expect(scriptForPairing("non.younger-futhark.staveless")).toBe("younger-futhark.staveless");
    expect(isStavelessPairing("non.younger-futhark.staveless")).toBe(true);
    expect(isStavelessPairing("non.younger-futhark.short-twig")).toBe(false);
    expect(yfVariantFromPairing("non.younger-futhark.short-twig")).toBe("short-twig");
    expect(yfVariantFromPairing(PGMC_PAIRING)).toBeNull();
    expect(languageLabel("non")).toBe("Old Norse");
    expect(languageLabel("gem-pro")).toBe("Proto-Germanic");
    expect(formatBytesMb(20_480)).toBe("20 KB");
    expect(formatBytesMb(4_946_554)).toBe("4.7 MB");
    expect(formatDictionarySource("Zoega (1910)")).toBe("Zoëga (1910)");
    expect(formatDictionarySource("English Wiktionary")).toBe("English Wiktionary");
  });
});
