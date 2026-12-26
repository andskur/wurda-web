import { afterEach, describe, expect, it, vi } from "vitest";

import {
  indexLetterForLemma as walkIndexLetter,
  nonIndexLetterForLemma as walkNonIndexLetter,
  sortWordIndexEntries,
  walkWordIndex,
  type RawWordIndexHit,
} from "../../../scripts/word-index-walk.mjs";
import type { InfoResult } from "../../wasm/pkg/web/types";
import {
  NON_INDEX_LETTER_ORDER,
  compareIndexLetters,
  foldForFilter,
  getCachedWordIndex,
  indexLetterForLemma,
  loadWordIndex,
  nonIndexLetterForLemma,
  parseAndValidateWordIndex,
  resetWordIndexCache,
} from "../wordIndex";

function foldMock(input: string): string {
  return input
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[-*₀-₉]/g, "")
    .toLowerCase()
    .replace(/þ/g, "th")
    .replace(/ƕ/g, "hw")
    .replace(/æ/g, "ae")
    .replace(/ǫ/g, "o");
}

function makeMockSearch(entries: RawWordIndexHit[]) {
  return (query: string, limit: number) => {
    const folded = foldMock(query);
    if (!folded) {
      return { hits: [], truncated: false };
    }
    const exact: RawWordIndexHit[] = [];
    const prefix: RawWordIndexHit[] = [];
    for (const entry of entries) {
      const key = foldMock(entry.lemma);
      if (key === folded) {
        exact.push(entry);
      } else if (key.startsWith(folded)) {
        prefix.push(entry);
      }
    }
    exact.sort((a, b) => a.entry_id.localeCompare(b.entry_id));
    prefix.sort((a, b) => a.lemma.length - b.lemma.length || a.entry_id.localeCompare(b.entry_id));
    const all = [...exact, ...prefix];
    const truncated = all.length > limit;
    return {
      hits: all.slice(0, limit),
      truncated,
    };
  };
}

function makeInfo(lexiconVersion: string, inscriptionsVersion: string | null): InfoResult {
  return {
    sdk_version: "0.4.0",
    alphabet_version: "0.1.0",
    morphology_version: "0.1.0",
    prosody_version: "0.1.0",
    lexicon_version: "0.1.0",
    alphabet_rule_pack_version: "1",
    morphology_table_pack_version: "1",
    prosody_rule_pack_version: "1",
    packs: [
      {
        data_version: lexiconVersion,
        format_major: 2,
        format_minor: 1,
        languages: ["gem-pro"],
        licence: "CC-BY-SA-4.0",
        attribution: "Wiktionary",
        builder_version: "0.1.0",
        alphabet_rule_pack: null,
        morphology_table_pack: null,
        orthography_majors: {},
        counts: {
          entries: 2,
          senses: 2,
          forms: 2,
          names: 0,
          redirects: 0,
          etymology_links: 0,
          descendants: 0,
        },
        sources: [],
      },
    ],
    inscriptions_pack: inscriptionsVersion
      ? {
          data_version: inscriptionsVersion,
          format_major: 1,
          format_minor: 0,
          lexicon_version: lexiconVersion,
          alphabet_rule_pack: "1",
          builder_version: "0.1.0",
          source: {
            database: "Rundata",
            version: "1",
            archive: "a",
            sha256: "0",
            downloaded: "2026-12-20",
            url: "https://example.com",
            licence: "ODbL",
            attribution: "Rundata",
          },
          counts: {
            inscriptions: 1,
            tokens: 1,
            accepted_direct: 1,
            accepted_compound: 0,
            attested_entries: 1,
          },
        }
      : null,
    warnings: [],
    licences: [],
    attribution: [],
  };
}

describe("walkWordIndex", () => {
  it("retains a whole-word prefix that returns the full limit and collects all children", () => {
    const entries: RawWordIndexHit[] = [
      { entry_id: "gem-pro/an-1", lemma: "an", pos: "adp", gloss_preview: "on", label: { kind: "reconstructed" } },
      { entry_id: "gem-pro/ana-1", lemma: "ana", pos: "adv", gloss_preview: "onto", label: { kind: "reconstructed" } },
      { entry_id: "gem-pro/anb-1", lemma: "anbō", pos: "noun", gloss_preview: "b", label: { kind: "reconstructed" } },
      { entry_id: "gem-pro/anc-1", lemma: "ancą", pos: "noun", gloss_preview: "c", label: { kind: "reconstructed" } },
      { entry_id: "gem-pro/and-1", lemma: "andaz", pos: "noun", gloss_preview: "end", label: { kind: "attested" } },
      { entry_id: "gem-pro/anf-1", lemma: "anfō", pos: "noun", gloss_preview: "f", label: { kind: "reconstructed" } },
      { entry_id: "gem-pro/ang-1", lemma: "angulaz", pos: "noun", gloss_preview: "hook", label: { kind: "reconstructed" } },
      { entry_id: "gem-pro/az-1", lemma: "-az", pos: "suffix", gloss_preview: "noun suffix", label: { kind: "reconstructed" } },
    ];

    const result = walkWordIndex(makeMockSearch(entries), entries.length, { limit: 3 });
    expect(result.entries).toHaveLength(entries.length);
    expect(result.entries.map((e) => e.id)).toContain("gem-pro/an-1");
    expect(result.entries.map((e) => e.id)).toContain("gem-pro/ang-1");
    expect(result.entries.map((e) => e.id)).toContain("gem-pro/az-1");
    expect(result.entries.find((e) => e.id === "gem-pro/and-1")?.attested).toBe(true);
    expect(result.entries.find((e) => e.id === "gem-pro/an-1")?.attested).toBe(false);
    // Suffixes sort after all letters.
    expect(result.entries[result.entries.length - 1]?.id).toBe("gem-pro/az-1");
  });

  it("drops duplicates and terminates with folded diacritics and thorn", () => {
    const entries: RawWordIndexHit[] = [
      { entry_id: "gem-pro/a-1", lemma: "ā", pos: "noun", gloss_preview: "long a", label: { kind: "reconstructed" } },
      { entry_id: "gem-pro/a-2", lemma: "ą̄", pos: "noun", gloss_preview: "nasal a", label: { kind: "reconstructed" } },
      { entry_id: "gem-pro/a-3", lemma: "anō", pos: "noun", gloss_preview: "a3", label: { kind: "reconstructed" } },
      { entry_id: "gem-pro/a-4", lemma: "apō", pos: "noun", gloss_preview: "a4", label: { kind: "reconstructed" } },
      { entry_id: "gem-pro/th-1", lemma: "þurisaz", pos: "noun", gloss_preview: "giant", label: { kind: "reconstructed" } },
      { entry_id: "gem-pro/th-2", lemma: "þeudanaz", pos: "noun", gloss_preview: "king", label: { kind: "reconstructed" } },
      { entry_id: "gem-pro/hw-1", lemma: "ƕaz", pos: "pron", gloss_preview: "who", label: { kind: "reconstructed" } },
    ];

    const result = walkWordIndex(makeMockSearch(entries), entries.length, { limit: 2 });
    expect(result.entries).toHaveLength(entries.length);
    const ids = new Set(result.entries.map((e) => e.id));
    expect(ids.size).toBe(entries.length);
  });

  it("throws when collected count differs from expected pack count", () => {
    const entries: RawWordIndexHit[] = [
      { entry_id: "gem-pro/wulfaz-1", lemma: "wulfaz", pos: "noun", gloss_preview: "wolf", label: { kind: "reconstructed" } },
    ];
    expect(() => walkWordIndex(makeMockSearch(entries), 2, { limit: 100 })).toThrow(
      /found 1 unique entries, expected 2/,
    );
  });
});

describe("indexLetterForLemma", () => {
  it("matches between node walker and browser loader", () => {
    const cases: Array<[string, string]> = [
      ["*wulfaz", "w"],
      ["-az", "-"],
      ["*-az", "-"],
      ["ā", "a"],
      ["ǫ", "o"],
      ["þurisaz", "þ"],
      ["ƕaz", "h"],
      ["ǣr", "a"],
      ["hurną", "h"],
      ["", "-"],
    ];
    for (const [input, expected] of cases) {
      expect(walkIndexLetter(input)).toBe(expected);
      expect(indexLetterForLemma(input)).toBe(expected);
    }
  });

  it("sorts Old Norse letters in traditional order with þ, æ, ø, ǫ at the end", () => {
    const cases: Array<[string, string]> = [
      ["armr", "a"],
      ["á", "á"],
      ["dagr", "d"],
      ["ð", "ð"],
      ["eldr", "e"],
      ["þegn", "þ"],
      ["ævi", "æ"],
      ["øx", "ø"],
      ["œx", "ø"],
      ["ǫl", "ǫ"],
      ["öx", "ǫ"],
      ["-ligr", "-"],
      ["ᚢᛁᚦᛒᛁᛅᚱᚾ", "runes"],
      ["-ᚱ", "runes"],
      ["ꝥ", "runes"],
      ["ꝧ", "runes"],
    ];
    for (const [input, expected] of cases) {
      expect(walkNonIndexLetter(input)).toBe(expected);
      expect(nonIndexLetterForLemma(input)).toBe(expected);
    }
    expect(NON_INDEX_LETTER_ORDER.slice(-6)).toEqual(["þ", "æ", "ø", "ǫ", "-", "runes"]);

    const sorted = sortWordIndexEntries(
      [
        { id: "non/ol-1", lemma: "ǫl", pos: "noun", class: null, gloss: "ale", attested: true },
        { id: "non/ox-1", lemma: "øx", pos: "noun", class: null, gloss: "axe", attested: true },
        { id: "non/aevi-1", lemma: "ævi", pos: "noun", class: null, gloss: "life", attested: true },
        { id: "non/thegn-1", lemma: "þegn", pos: "noun", class: null, gloss: "thane", attested: true },
        { id: "non/a-1", lemma: "á", pos: "noun", class: null, gloss: "river", attested: true },
        { id: "non/armr-1", lemma: "armr", pos: "noun", class: null, gloss: "arm", attested: true },
        { id: "non/ligr-1", lemma: "-ligr", pos: "suffix", class: null, gloss: "-ly", attested: true },
      ],
      { language: "non" },
    );
    expect(sorted.map((e) => e.lemma)).toEqual(["armr", "á", "þegn", "ævi", "øx", "ǫl", "-ligr"]);
  });
});

describe("Gothic letter order", () => {
  it("keeps ƕ after h and þ after t, in the walk and in the app", () => {
    const lemmas = ["þiudans", "ƕas", "tagl", "hairus", "iudaius", "ūt", "-isks"];
    const entries = lemmas.map((lemma) => ({
      id: `got/${lemma}`,
      lemma,
      pos: "noun",
      class: null,
      gloss: "",
      attested: true,
    }));
    const sorted = sortWordIndexEntries(entries, { language: "got" }).map((e) => e.lemma);
    expect(sorted).toEqual(["hairus", "ƕas", "iudaius", "tagl", "þiudans", "ūt", "-isks"]);
    const letters = sorted.map((lemma) => indexLetterForLemma(lemma, "got"));
    expect(letters).toEqual(["h", "ƕ", "i", "t", "þ", "u", "-"]);
    expect([...letters].sort((a, b) => compareIndexLetters(a, b, "got"))).toEqual(letters);
  });
});

describe("parseAndValidateWordIndex and loadWordIndex", () => {
  afterEach(() => {
    resetWordIndexCache();
    vi.restoreAllMocks();
  });

  const validPayload = {
    format: 1,
    lexiconRelease: "2026.10.01-2",
    inscriptionsRelease: "2026.12.20-1",
    count: 2,
    fields: ["id", "lemma", "pos", "class", "gloss", "attested"],
    entries: [
      ["gem-pro/harjaz-1", "harjaz", "noun", "ja-stem", "army", true],
      ["gem-pro/wulfaz-1", "wulfaz", "noun", "a-stem", "wolf", false],
    ],
  };

  it("accepts matching lexicon and inscriptions releases", () => {
    const info = makeInfo("2026.10.01-2", "2026.12.20-1");
    const res = parseAndValidateWordIndex(validPayload, info);
    expect(res.status).toBe("ready");
    if (res.status === "ready") {
      expect(res.data.count).toBe(2);
      expect(res.data.entries[0]).toEqual({
        id: "gem-pro/harjaz-1",
        lemma: "harjaz",
        pos: "noun",
        class: "ja-stem",
        gloss: "army",
        attested: true,
      });
    }
  });

  it("accepts when both inscriptions releases are null", () => {
    const info = makeInfo("2026.10.01-2", null);
    const res = parseAndValidateWordIndex({ ...validPayload, inscriptionsRelease: null }, info);
    expect(res.status).toBe("ready");
  });

  it("keeps words of a companion pack only while that pack is open", () => {
    const info = makeInfo("2026.10.01-2", "2026.12.20-1");
    const payload = {
      ...validPayload,
      companionReleases: { "gmq-ogt": "2026.12.25-1" },
      count: 3,
      entries: [
        ...validPayload.entries,
        ["gmq-ogt/kexi-1", "kexi", "noun", null, "boathook", true],
      ],
    };
    const without = parseAndValidateWordIndex(payload, info);
    expect(without.status === "ready" && without.data.count).toBe(2);

    const companion = (version: string): InfoResult => ({
      ...info,
      packs: [
        ...info.packs,
        { ...info.packs[0], languages: ["gmq-ogt"], data_version: version },
      ],
    });
    const withPack = parseAndValidateWordIndex(payload, companion("2026.12.25-1"));
    expect(withPack.status === "ready" && withPack.data.count).toBe(3);
    const other = parseAndValidateWordIndex(payload, companion("2026.12.26-1"));
    expect(other.status === "unavailable" && other.reason).toBe("stale");
  });

  it("rejects mismatched lexicon release with dev and visitor messages", () => {
    const info = makeInfo("2026.10.01-3", "2026.12.20-1");
    const devRes = parseAndValidateWordIndex(validPayload, info, true);
    expect(devRes.status).toBe("unavailable");
    if (devRes.status === "unavailable") {
      expect(devRes.reason).toBe("stale");
      expect(devRes.message).toMatch(/npm run setup/);
    }
    const visitorRes = parseAndValidateWordIndex(validPayload, info, false);
    expect(visitorRes.status).toBe("unavailable");
    if (visitorRes.status === "unavailable") {
      expect(visitorRes.reason).toBe("stale");
      expect(visitorRes.message).not.toMatch(/npm run/i);
      expect(visitorRes.message).toMatch(/try again/i);
    }
  });

  it("rejects mismatched inscriptions release", () => {
    const info = makeInfo("2026.10.01-2", null);
    const res = parseAndValidateWordIndex(validPayload, info);
    expect(res.status).toBe("unavailable");
    if (res.status === "unavailable") {
      expect(res.reason).toBe("stale");
    }
  });

  it("reports missing when fetch returns 404 without dev hints for visitors", async () => {
    const info = makeInfo("2026.10.01-2", "2026.12.20-1");
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue({
      ok: false,
      status: 404,
    } as Response);
    const res = await loadWordIndex(info, fetchMock, { isDev: false });
    expect(res.status).toBe("unavailable");
    if (res.status === "unavailable") {
      expect(res.reason).toBe("missing");
      expect(res.message).not.toMatch(/npm run/i);
      expect(res.message).toMatch(/try again/i);
    }
    const devRes = await loadWordIndex(info, fetchMock, { forceReload: true, isDev: true });
    expect(devRes.status).toBe("unavailable");
    if (devRes.status === "unavailable") {
      expect(devRes.message).toMatch(/npm run setup/);
    }
  });

  it("reports invalid when payload shape is malformed", () => {
    const info = makeInfo("2026.10.01-2", "2026.12.20-1");
    const res = parseAndValidateWordIndex({ format: 99, entries: "bad" }, info);
    expect(res.status).toBe("unavailable");
    if (res.status === "unavailable") {
      expect(res.reason).toBe("invalid");
    }
  });

  it("folds diacritics and runes for filtering and caches ready index synchronously", async () => {
    expect(foldForFilter("úlfr")).toBe("ulfr");
    expect(foldForFilter("sverð")).toBe("sverd");
    expect(foldForFilter("þegn")).toBe("thegn");
    expect(foldForFilter("ǫl")).toBe("ol");
    expect(foldForFilter("ævi")).toBe("aevi");
    expect(foldForFilter("ƕas")).toBe("hwas");
    expect(foldForFilter("𐍈𐌰𐍃")).toBe("hwas");
    expect(foldForFilter("𐌸𐌹𐌿𐌳𐌰𐌽𐍃")).toBe(foldForFilter("þiudans"));
    expect(foldForFilter("ascii")).toBe("ascii");

    const info = makeInfo("2026.10.01-2", "2026.12.20-1");
    expect(getCachedWordIndex(info)).toBeNull();
    const raw = JSON.stringify(validPayload);
    const encoded = new TextEncoder().encode(raw);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const mid = Math.floor(encoded.byteLength / 2);
        controller.enqueue(encoded.slice(0, mid));
        controller.enqueue(encoded.slice(mid));
        controller.close();
      },
    });
    const events: Array<{ loadedBytes: number; totalBytes: number }> = [];
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(stream, {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": String(encoded.byteLength),
        },
      }),
    );

    const res = await loadWordIndex(info, fetchMock, {
      onProgress: (p) => events.push(p),
    });
    expect(res.status).toBe("ready");
    expect(events.length).toBeGreaterThanOrEqual(2);
    expect(events[events.length - 1]).toEqual({
      loadedBytes: encoded.byteLength,
      totalBytes: encoded.byteLength,
    });
    expect(getCachedWordIndex(info)?.count).toBe(2);
  });

  it("accepts Proto-Germanic word index and keeps cache when Old Norse and its inscription packs are open", async () => {
    const baseInfo = makeInfo("2026.10.01-3", "2026.12.20-1");
    const scandinaviaIns = {
      ...baseInfo.inscriptions_pack!,
      corpus_id: "scandinavia",
      data_version: "2026.12.20-1",
    };
    const continentalIns = {
      ...baseInfo.inscriptions_pack!,
      corpus_id: "continental",
      data_version: "2026.12.25-1",
    };
    const vikingIns = {
      ...baseInfo.inscriptions_pack!,
      corpus_id: "viking-age",
      data_version: "2026.12.25-4",
    };
    const medievalIns = {
      ...baseInfo.inscriptions_pack!,
      corpus_id: "medieval",
      data_version: "2026.12.25-4",
    };
    const gotlandIns = {
      ...baseInfo.inscriptions_pack!,
      corpus_id: "gotland-medieval",
      data_version: "2026.12.25-4",
    };

    const packMeta = {
      inscriptionsPacks: [
        { corpus: "scandinavia", version: "2026.12.20-1" },
        { corpus: "continental", version: "2026.12.25-1" },
      ],
      optionalPacks: {
        non: { language: "non" },
        "gmq-ogt": { language: "gmq-ogt", companionOf: "non" },
      },
    };
    const pgmcOnlyInfo: InfoResult = {
      ...baseInfo,
      inscriptions_packs: [scandinaviaIns, continentalIns],
    };
    const withOldNorseInfo: InfoResult = {
      ...baseInfo,
      packs: [
        ...baseInfo.packs,
        { ...baseInfo.packs[0], languages: ["non"], data_version: "2026.12.25-4" },
        { ...baseInfo.packs[0], languages: ["gmq-ogt"], data_version: "2026.12.25-4" },
      ],
      inscriptions_packs: [scandinaviaIns, continentalIns, gotlandIns, medievalIns, vikingIns],
    };
    const pgmcPayload = {
      ...validPayload,
      language: "gem-pro",
      lexiconRelease: "2026.10.01-3",
      inscriptionsRelease: "2026.12.20-1+2026.12.25-1",
    };

    const parsed = parseAndValidateWordIndex(pgmcPayload, withOldNorseInfo, false, "gem-pro", packMeta);
    expect(parsed.status).toBe("ready");

    // Still rejects wrong dictionary release.
    const wrongDictInfo: InfoResult = {
      ...withOldNorseInfo,
      packs: [
        { ...withOldNorseInfo.packs[0], data_version: "2026.10.01-9" },
        ...withOldNorseInfo.packs.slice(1),
      ],
    };
    const wrongDictRes = parseAndValidateWordIndex(pgmcPayload, wrongDictInfo, false, "gem-pro", packMeta);
    expect(wrongDictRes.status === "unavailable" && wrongDictRes.reason).toBe("stale");

    // Still rejects wrong Proto-Germanic inscription release.
    const wrongInsInfo: InfoResult = {
      ...withOldNorseInfo,
      inscriptions_packs: [
        { ...scandinaviaIns, data_version: "2026.12.99-1" },
        continentalIns,
        gotlandIns,
        medievalIns,
        vikingIns,
      ],
    };
    const wrongInsRes = parseAndValidateWordIndex(pgmcPayload, wrongInsInfo, false, "gem-pro", packMeta);
    expect(wrongInsRes.status === "unavailable" && wrongInsRes.reason).toBe("stale");

    // Still rejects when no base inscription pack is loaded even if viking-age is open.
    const noBaseInsRes = parseAndValidateWordIndex(
      pgmcPayload,
      { ...withOldNorseInfo, inscriptions_packs: [vikingIns], inscriptions_pack: null },
      false,
      "gem-pro",
      packMeta,
    );
    expect(noBaseInsRes.status === "unavailable" && noBaseInsRes.reason).toBe("stale");

    // Cached Proto-Germanic list survives opening Old Norse, Old Gutnish, and their inscription packs.
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(pgmcPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const loaded = await loadWordIndex(pgmcOnlyInfo, fetchMock, {
      language: "gem-pro",
      packMeta,
    });
    expect(loaded.status).toBe("ready");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getCachedWordIndex(withOldNorseInfo, { language: "gem-pro", packMeta })?.count).toBe(2);
    const cached = await loadWordIndex(withOldNorseInfo, fetchMock, {
      language: "gem-pro",
      packMeta,
    });
    expect(cached.status).toBe("ready");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Companion pack (Old Gutnish) on Old Norse still filters missing, rejects stale, and keys cache.
    const nonPayload = {
      format: 1,
      language: "non",
      lexiconRelease: "2026.12.25-4",
      inscriptionsRelease: null,
      companionReleases: { "gmq-ogt": "2026.12.25-4" },
      count: 2,
      fields: ["id", "lemma", "pos", "class", "gloss", "attested"],
      entries: [
        ["non/ulfr-1", "ulfr", "noun", null, "wolf", false],
        ["gmq-ogt/kexi-1", "kexi", "noun", null, "boathook", true],
      ],
    };
    const nonWithoutCompanion: InfoResult = {
      ...baseInfo,
      packs: [
        baseInfo.packs[0],
        { ...baseInfo.packs[0], languages: ["non"], data_version: "2026.12.25-4" },
      ],
      inscriptions_packs: [scandinaviaIns, continentalIns, vikingIns],
    };
    const nonFiltered = parseAndValidateWordIndex(nonPayload, nonWithoutCompanion, false, "non", packMeta);
    expect(nonFiltered.status === "ready" && nonFiltered.data.count).toBe(1);
    const nonStaleCompanion = parseAndValidateWordIndex(
      nonPayload,
      {
        ...withOldNorseInfo,
        packs: [
          withOldNorseInfo.packs[0],
          withOldNorseInfo.packs[1],
          { ...withOldNorseInfo.packs[2], data_version: "2026.12.26-1" },
        ],
      },
      false,
      "non",
      packMeta,
    );
    expect(nonStaleCompanion.status === "unavailable" && nonStaleCompanion.reason).toBe("stale");

    const nonFetchMock = vi.fn<typeof fetch>().mockImplementation(async () =>
      new Response(JSON.stringify(nonPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const nonLoadedWithout = await loadWordIndex(nonWithoutCompanion, nonFetchMock, {
      file: "word-index-non.json",
      language: "non",
      packMeta,
    });
    expect(nonLoadedWithout.status === "ready" && nonLoadedWithout.data.count).toBe(1);
    expect(
      getCachedWordIndex(withOldNorseInfo, {
        file: "word-index-non.json",
        language: "non",
        packMeta,
      }),
    ).toBeNull();
    const nonLoadedWith = await loadWordIndex(withOldNorseInfo, nonFetchMock, {
      file: "word-index-non.json",
      language: "non",
      packMeta,
    });
    expect(nonLoadedWith.status === "ready" && nonLoadedWith.data.count).toBe(2);
    expect(nonFetchMock).toHaveBeenCalledTimes(2);
  });
});
