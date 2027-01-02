import { describe, expect, it } from "vitest";

import type { EntryDetail, InscriptionResult, PackSummary } from "../../src/wasm/pkg/web/types";
import { FIXED_ROUTES, ROOT_ROUTE_META, fixedRouteCanonicalUrl } from "../staticPages/fixedRoutes";
import {
  applyHeadMeta,
  escapeHtml,
  escapeHtmlWithBreaks,
  extractReleaseDate,
  formatInscriptionDescription,
  formatInscriptionOgImageAlt,
  formatWordDescription,
  formatWordOgImageAlt,
  hasOwnMeaning,
  truncateAtWordBoundary,
} from "../staticPages/meta";
import {
  renderInscriptionPageBody,
  renderWordPageBody,
} from "../staticPages/renderHtml";
import {
  buildRobotsTxt,
  buildSitemapIndexXml,
  buildUrlSetXml,
  splitSitemapUrls,
} from "../staticPages/sitemap";
import { findOfsProtoMetaIssues } from "../staticPages/ofsCheck.mjs";
import { validateEntryIds, validateInscriptionIds } from "../staticPages/validate";

function mkEntry(overrides: Partial<EntryDetail> = {}): EntryDetail {
  return {
    id: "gem-pro/wulfaz-1",
    language: "gem-pro",
    lemma: "wulfaz",
    pos: "noun",
    affix: null,
    gender: "m",
    class: "a-stem",
    senses: [
      {
        id: "s1",
        tags: [],
        glosses: [
          {
            lang: "en",
            text: "wolf",
            source: { kind: "wiktionary", page: "Reconstruction:Proto-Germanic/wulfaz", url: "https://en.wiktionary.org/wiki/Reconstruction:Proto-Germanic/wulfaz" },
            review: { status: "unreviewed", by: null, date: null },
          },
        ],
      },
    ],
    sources: [
      { kind: "wiktionary", page: "Reconstruction:Proto-Germanic/wulfaz", dump_date: "2026-10-01" },
    ],
    review: { status: "unreviewed", by: null, date: null },
    etymology: {
      text: null,
      links: [],
      descendants: [],
    },
    runes: {
      text: "ᚹᚢᛚᚠᚨᛉ",
      transliteration: "wulfaz",
      direction: "ltr",
      glyphs: [],
      trace: [],
      alternatives: [],
      warnings: [],
      pairing: {
        id: "gem-pro.elder-futhark",
        phonology: { id: "gem-pro", version: "1" },
        orthography: { id: "elder-futhark", version: "1" },
        transliteration: { id: "elder-futhark", version: "1" },
      },
      basis: { kind: "rules", text_id: "t1", text: "draft" },
      rule_pack_version: "1",
      entry_id: "gem-pro/wulfaz-1",
      label: { kind: "reconstructed", inscriptions: [], checked_against: null },
    },
    label: { kind: "reconstructed", inscriptions: [], checked_against: null },
    ...overrides,
  };
}

function mkPackSummary(lang: string, name: string, licence = "CC BY-SA 4.0"): PackSummary {
  return {
    data_version: "2026.10.01-3",
    format_major: 1,
    format_minor: 0,
    languages: [lang],
    licence,
    attribution: `${name} (${licence})`,
    builder_version: "1",
    alphabet_rule_pack: null,
    morphology_table_pack: null,
    orthography_majors: {},
    counts: {
      entries: 1,
      senses: 1,
      forms: 0,
      names: 0,
      redirects: 0,
      etymology_links: 0,
      descendants: 0,
    },
    sources: [{ id: "src1", name, licence, url: "https://en.wiktionary.org/", attribution: name }],
  };
}

function mkInscription(overrides: Partial<InscriptionResult> = {}): InscriptionResult {
  return {
    id: "dr-207",
    signum: "DR 207",
    rundata_signum: "DR 207",
    other_signa: [],
    object: {
      object_type: "kam",
      object_type_en: "comb",
      material_type: "ben",
      material_type_en: "bone",
      material: null,
      find_place: {
        place: "Vimose",
        parish: null,
        district: "Fyn",
        municipality: "Odense",
        country: "DK",
      },
      current_location: "Nationalmuseet",
      lost: false,
    },
    dating: {
      text: "U ca 160 (Imer 2007)",
      period: "proto_norse",
      year_from: 160,
      year_to: 160,
    },
    transliteration: "harja",
    runes: "ᚺᚨᚱᛃᚨ",
    readings: [
      {
        kind: "fornspr",
        language_label: "Old Nordic",
        text: "Harja.",
        source_file: "srd",
        source_signum: "DR 207",
      },
      {
        kind: "english",
        language_label: "English",
        text: "Harja.",
        source_file: "srd",
        source_signum: "DR 207",
      },
    ],
    tokens: [
      {
        index: 0,
        section: "A",
        raw: "harja",
        normalised: "harja",
        runes: "ᚺᚨᚱᛃᚨ",
        links: [
          {
            entry: "gem-pro/harjaz-1",
            kind: "direct",
            basis: "translated_word_list",
            matched_form: "harja",
            sources: [],
          },
        ],
      },
    ],
    source: {
      database: "Samnordisk runtextdatabas (Scandinavian Runic-text Database), Uppsala University",
      version: "Rundata 3.1",
      archive: "srd2014.zip",
      sha256: "abc",
      downloaded: "2026-12-19",
      url: "https://www.uu.se/institution/nordiska-sprak/forskning/projekt/samnordisk-runtextdatabas",
      licence: "ODbL-1.0 AND DbCL-1.0",
      attribution: "Based on the Scandinavian Runic-text Database, Uppsala University (ODbL)",
    },
    ...overrides,
  };
}

describe("static page validation", () => {
  it("accepts valid entry and inscription IDs", () => {
    expect(() => validateEntryIds(["gem-pro/harjaz-1", "gmq-ogt/kexi-1", "non/a-2"])).not.toThrow();
    expect(() => validateInscriptionIds(["dr-207", "g-88", "so-179"])).not.toThrow();
  });

  it("rejects IDs violating naming rules or colliding by case", () => {
    expect(() => validateEntryIds(["gem-pro/Harjaz-1"])).toThrow(/Invalid entry ID/);
    expect(() => validateEntryIds(["gem-pro/a/b"])).toThrow(/Invalid entry ID/);
    expect(() => validateEntryIds(["harjaz-1"])).toThrow(/Invalid entry ID/);
    expect(() => validateEntryIds(["../secret/x"])).toThrow(/Invalid entry ID/);
    expect(() => validateInscriptionIds(["DR 207"])).toThrow(/Invalid inscription ID/);
    expect(() => validateInscriptionIds(["dr/207"])).toThrow(/Invalid inscription ID/);
  });
});

describe("static page metadata and escaping", () => {
  it("escapes HTML special characters and preserves line breaks", () => {
    expect(escapeHtml(`<script>"a" & 'b'</script>`)).toBe(
      "&lt;script&gt;&quot;a&quot; &amp; &#39;b&#39;&lt;/script&gt;",
    );
    expect(escapeHtmlWithBreaks("line <1>\nline \"2\"")).toBe(
      "line &lt;1&gt;<br>line &quot;2&quot;",
    );
  });

  it("truncates descriptions at a word boundary around 160 characters", () => {
    const long = "word ".repeat(50);
    const cut = truncateAtWordBoundary(long, 160);
    expect(cut.length).toBeLessThanOrEqual(160);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut).not.toContain("wor…");
  });

  it("extracts release dates without falling back to today", () => {
    expect(extractReleaseDate("2026.10.01-3")).toBe("2026-10-01");
    expect(extractReleaseDate("non-2026.12.25-4")).toBe("2026-12-25");
    expect(extractReleaseDate("fixture")).toBeNull();
    expect(extractReleaseDate(null)).toBeNull();
  });

  it("filters pure redirect/form-of glosses from sitemap while keeping real meanings", () => {
    const gloss = (text: string) => ({
      senses: [
        {
          id: "s1",
          tags: [],
          glosses: [
            {
              lang: "en",
              text,
              source: { kind: "wiktionary" },
              review: { status: "unreviewed", by: null, date: null },
            },
          ],
        },
      ],
    });
    expect(hasOwnMeaning(gloss(""))).toBe(false);
    expect(hasOwnMeaning(gloss("= alhenda."))).toBe(false);
    expect(hasOwnMeaning(gloss("see alaðsfestr."))).toBe(false);
    expect(hasOwnMeaning(gloss("alternative form of abboddōm"))).toBe(false);
    expect(hasOwnMeaning(gloss("alternative spelling of 𐌰𐌺𐌴𐌹𐍄 (akeit)"))).toBe(false);
    expect(hasOwnMeaning(gloss("past participle of *abagebaną"))).toBe(false);
    expect(hasOwnMeaning(gloss("genitive plural of abbod"))).toBe(false);

    // Real meanings that start with similar words MUST stay in the sitemap
    expect(hasOwnMeaning(gloss("pasture, grazing"))).toBe(true);
    expect(hasOwnMeaning(gloss("former, earlier"))).toBe(true);
    expect(hasOwnMeaning(gloss("seed, crop, sowing"))).toBe(true);
    expect(hasOwnMeaning(gloss("short of strength"))).toBe(true);
    expect(hasOwnMeaning(gloss("present, at home"))).toBe(true);
    expect(hasOwnMeaning(gloss("strong of mind."))).toBe(true);
    expect(hasOwnMeaning(gloss("gen. of that kind."))).toBe(true);
    expect(hasOwnMeaning(gloss("comparative degree of *nēhw (“near”): closer, nearer."))).toBe(true);
    expect(
      hasOwnMeaning({
        senses: [
          ...gloss("alternative form of foo").senses,
          ...gloss("wolf").senses,
        ],
      }),
    ).toBe(true);
  });

  it("formats word descriptions across languages and preserves convention notes", () => {
    const pgmc = mkEntry();
    expect(formatWordDescription(pgmc)).toBe(
      "Proto-Germanic noun, masculine · a-stem. wolf. Runes: ᚹᚢᛚᚠᚨᛉ",
    );

    const noRunes = mkEntry({ runes: null });
    expect(formatWordDescription(noRunes)).toBe("Proto-Germanic noun, masculine · a-stem. wolf");

    const gothic = mkEntry({
      id: "got/dags-1",
      language: "got",
      lemma: "dags",
      senses: [
        {
          id: "s1",
          tags: [],
          glosses: [
            {
              lang: "en",
              text: "day",
              source: { kind: "wiktionary" },
              review: { status: "unreviewed", by: null, date: null },
            },
          ],
        },
      ],
      runes: {
        ...mkEntry().runes!,
        text: "𐌳𐌰𐌲𐍃",
        pairing: { ...mkEntry().runes!.pairing, id: "got.gothic" },
        variants: [
          {
            pairing_id: "got.elder-futhark",
            script_id: "elder-futhark",
            script_name: "Elder Futhark",
            text: "ᛞᚨᚷᛊ",
            transliteration: "dags",
          },
        ],
      },
      label: { kind: "attested", inscriptions: [], checked_against: null },
    });
    expect(formatWordDescription(gothic)).toContain("Gothic: 𐌳𐌰𐌲𐍃");
    expect(formatWordDescription(gothic)).toContain("runes (convention): ᛞᚨᚷᛊ");

    const ofs = mkEntry({
      id: "ofs/kening-1",
      language: "ofs",
      lemma: "kening",
      runes: {
        ...mkEntry().runes!,
        text: "ᚳᛖᚾᛁᛝ",
        pairing: { ...mkEntry().runes!.pairing, id: "ofs.anglo-frisian-futhorc" },
      },
      label: { kind: "attested", inscriptions: [], checked_against: null },
    });
    expect(formatWordDescription(ofs)).toContain("Runes (convention): ᚳᛖᚾᛁᛝ");
  });

  it("formats inscription descriptions with and without English translation", () => {
    expect(formatInscriptionDescription(mkInscription())).toBe(
      'Transliteration: harja. "Harja.". Dated: Proto-Norse period, ca 160 (Imer 2007)',
    );
    const noTrans = mkInscription({
      readings: [],
      dating: { text: "undated", period: "unknown", year_from: null, year_to: null },
    });
    expect(formatInscriptionDescription(noTrans)).toBe("Transliteration: harja");
  });

  it("updates head meta, removes canonical on 404, and sets noindex", () => {
    const template = `<!doctype html><html><head><title>Old</title><meta name="description" content="Old" /><link rel="canonical" href="https://app.wurda.net/" /><meta property="og:title" content="Old" /><meta property="og:description" content="Old" /><meta property="og:url" content="https://app.wurda.net/" /><meta name="twitter:title" content="Old" /><meta name="twitter:description" content="Old" /></head><body><div id="root"></div></body></html>`;
    const notFound = applyHeadMeta(template, {
      title: "Page not found · Wurda",
      description: "Not found",
      canonicalUrl: null,
      ogUrl: null,
      noindex: true,
    });
    expect(notFound).not.toContain('rel="canonical"');
    expect(notFound).not.toContain('property="og:url"');
    expect(notFound).toContain('<meta name="robots" content="noindex" />');
    expect(notFound).toContain("<title>Page not found · Wurda</title>");
  });
});

describe("static HTML rendering", () => {
  const baseCtx = {
    validEntryIds: new Set([
      "gem-pro/wulfaz-1",
      "gem-pro/harjaz-1",
      "non/konungr-1",
      "got/dags-1",
      "ang/cyning-1",
      "ofs/kening-1",
      "gmq-ogt/kexi-1",
    ]),
    validInscriptionIds: new Set(["dr-207"]),
    packByLang: new Map([
      ["gem-pro", mkPackSummary("gem-pro", "Wiktionary")],
      ["non", mkPackSummary("non", "Wiktionary")],
      ["got", mkPackSummary("got", "Wiktionary")],
      ["ang", mkPackSummary("ang", "Wiktionary")],
      ["ofs", mkPackSummary("ofs", "Wiktionary")],
      ["gmq-ogt", mkPackSummary("gmq-ogt", "Pipping (1905–1907)", "public domain")],
    ]),
    inscriptionSourceByCorpus: new Map([["scandinavia", mkInscription().source]]),
  };

  it("renders reconstructed and attested words, escapes etymology, and omits inline styles", () => {
    const recon = renderWordPageBody(
      mkEntry({
        etymology: {
          text: 'From <PIE> "wlkwos"\nnext line',
          links: [],
          descendants: [],
        },
      }),
      baseCtx,
    );
    expect(recon).toContain("*wulfaz");
    expect(recon).toContain(">reconstructed<");
    expect(recon).toContain("From &lt;PIE&gt; &quot;wlkwos&quot;<br>next line");
    expect(recon).not.toContain('style="');
    expect(recon).toContain('data-static-kind="entry"');
    expect(recon).toContain('data-static-id="gem-pro/wulfaz-1"');

    const attested = renderWordPageBody(
      mkEntry({
        id: "gem-pro/harjaz-1",
        lemma: "harjaz",
        label: { kind: "attested", inscriptions: ["DR 207"], checked_against: null },
        attestations: [
          {
            inscription_id: "dr-207",
            signum: "DR 207",
            object_type: "kam",
            object_type_en: "comb",
            find_place: "Vimose, DK",
            dating: "U ca 160",
            token_raw: "harja",
            token_normalised: "harja",
            kind: "direct",
            matched_form: "harja",
            reading: "Harja.",
            translation: "Harja.",
            basis: "translated_word_list",
            sources: [],
            transliteration: "harja",
            runes: "ᚺᚨᚱᛃᚨ",
          },
        ],
      }),
      baseCtx,
    );
    expect(attested).toContain(">attested<");
    expect(attested).toContain('href="/inscription/dr-207"');
    expect(attested).toContain("Scandinavian Runic-text Database");
    expect(attested).toContain("ODbL");
  });

  it("renders Old Norse (Zoëga), Gothic (convention), Old English, Old Frisian, and Old Gutnish words", () => {
    const nonHtml = renderWordPageBody(
      mkEntry({
        id: "non/konungr-1",
        language: "non",
        lemma: "konungr",
        label: { kind: "attested", inscriptions: [], checked_against: null },
        senses: [
          {
            id: "s1",
            tags: [],
            glosses: [
              { lang: "en", text: "king", source: { kind: "wiktionary" }, review: { status: "unreviewed", by: null, date: null } },
            ],
          },
          {
            id: "s2",
            tags: ["zoega-1910"],
            glosses: [
              { lang: "en", text: "king, ruler", source: { kind: "work", work: "zoega-1910" }, review: { status: "unreviewed", by: null, date: null } },
            ],
          },
        ],
      }),
      baseCtx,
    );
    expect(nonHtml).toContain("Zoëga (1910)");
    expect(nonHtml).toContain("king, ruler");

    const gotHtml = renderWordPageBody(
      mkEntry({
        id: "got/dags-1",
        language: "got",
        lemma: "dags",
        label: { kind: "attested", inscriptions: [], checked_against: null },
        runes: {
          ...mkEntry().runes!,
          text: "𐌳𐌰𐌲𐍃",
          pairing: { ...mkEntry().runes!.pairing, id: "got.gothic" },
          variants: [
            {
              pairing_id: "got.elder-futhark",
              script_id: "elder-futhark",
              script_name: "Elder Futhark",
              text: "ᛞᚨᚷᛊ",
              transliteration: "dags",
            },
          ],
        },
      }),
      baseCtx,
    );
    expect(gotHtml).toContain("𐌳𐌰𐌲𐍃");
    expect(gotHtml).toContain("ᛞᚨᚷᛊ");
    expect(gotHtml).toContain(">convention<");

    const angHtml = renderWordPageBody(
      mkEntry({
        id: "ang/cyning-1",
        language: "ang",
        lemma: "cyning",
        label: { kind: "attested", inscriptions: [], checked_against: null },
      }),
      baseCtx,
    );
    expect(angHtml).toContain("cyning");
    expect(angHtml).toContain("Old English");

    const ofsHtml = renderWordPageBody(
      mkEntry({
        id: "ofs/kening-1",
        language: "ofs",
        lemma: "kening",
        label: { kind: "attested", inscriptions: [], checked_against: null },
      }),
      baseCtx,
    );
    expect(ofsHtml).toContain("Old Frisian");
    expect(ofsHtml).toContain("convention of Wurda");

    const ogtHtml = renderWordPageBody(
      mkEntry({
        id: "gmq-ogt/kexi-1",
        language: "gmq-ogt",
        lemma: "kexi",
        label: { kind: "attested", inscriptions: [], checked_against: null },
        senses: [
          {
            id: "s1",
            tags: [],
            glosses: [
              { lang: "sv", text: "spjut", source: { kind: "work", work: "pipping-1905", locator: "p. 1" }, review: { status: "unreviewed", by: null, date: null } },
            ],
          },
        ],
      }),
      baseCtx,
    );
    expect(ogtHtml).toContain("Swedish:");
    expect(ogtHtml).toContain("Pipping");
  });

  it("renders inscriptions with links to dictionary words and source attribution", () => {
    const html = renderInscriptionPageBody(mkInscription(), {
      validEntryIds: baseCtx.validEntryIds,
      validInscriptionIds: baseCtx.validInscriptionIds,
      entryLabels: { "gem-pro/harjaz-1": "*harjaz" },
    });
    expect(html).toContain("DR 207");
    expect(html).toContain("Vimose");
    expect(html).toContain('href="/entry/gem-pro/harjaz-1"');
    expect(html).toContain("Scandinavian Runic-text Database");
    expect(html).toContain("ODbL");
    expect(html).not.toContain('style="');
  });
});

describe("sitemaps and fixed routes", () => {
  it("builds robots.txt, splits long sitemaps, and gives trailing-slash canonicals", () => {
    expect(buildRobotsTxt("https://app.wurda.net")).toBe(
      "User-agent: *\nAllow: /\n\nSitemap: https://app.wurda.net/sitemap.xml\n",
    );
    expect(fixedRouteCanonicalUrl("https://app.wurda.net", "")).toBe("https://app.wurda.net/");
    expect(fixedRouteCanonicalUrl("https://app.wurda.net", "runes")).toBe(
      "https://app.wurda.net/runes/",
    );
    expect(ROOT_ROUTE_META.title).toBe("Wurda · Old Germanic dictionary and runes");
    for (const route of ["saved", "compare", "draft"]) {
      expect(FIXED_ROUTES.find((r) => r.route === route)?.noindex).toBe(true);
    }

    const many = Array.from({ length: 50_001 }, (_, i) => ({
      loc: `https://app.wurda.net/entry/ang/w-${i}`,
      lastmod: "2026-12-26",
    }));
    const split = splitSitemapUrls("sitemap-ang", many);
    expect(split).toHaveLength(2);
    expect(split[0].fileName).toBe("sitemap-ang-1.xml");
    expect(split[0].urls).toHaveLength(50_000);
    expect(split[1].fileName).toBe("sitemap-ang-2.xml");
    expect(split[1].urls).toHaveLength(1);

    const xml = buildUrlSetXml(split[1].urls);
    expect(xml).toContain("<lastmod>2026-12-26</lastmod>");
    const indexXml = buildSitemapIndexXml([{ loc: "https://app.wurda.net/sitemap-ang-1.xml" }]);
    expect(indexXml).toContain("<sitemapindex");
  });

  it("formats OG preview image alt text for words and inscriptions", () => {
    const wordAlt = formatWordOgImageAlt(mkEntry());
    expect(wordAlt).toBe("*wulfaz (ᚹᚢᛚᚠᚨᛉ): wolf. Proto-Germanic, reconstructed.");
    const attestedAlt = formatWordOgImageAlt(
      mkEntry({
        id: "gem-pro/harjaz-1",
        lemma: "harjaz",
        label: { kind: "attested", inscriptions: [], checked_against: null },
        senses: [
          {
            id: "s1",
            tags: [],
            glosses: [
              {
                lang: "en",
                text: "army, host",
                source: { kind: "wiktionary" },
                review: { status: "unreviewed", by: null, date: null },
              },
            ],
          },
        ],
        runes: { ...mkEntry().runes!, text: "ᚺᚨᚱᛃᚨᛉ" },
      }),
    );
    expect(attestedAlt).toBe("harjaz (ᚺᚨᚱᛃᚨᛉ): army, host. Proto-Germanic, attested.");

    const insAlt = formatInscriptionOgImageAlt(mkInscription());
    expect(insAlt).toContain("DR 207");
    expect(insAlt).toContain("Transliteration:");
  });

  it("preserves literal dollar replacement patterns in title, description, and body", () => {
    const template =
      '<!doctype html><html><head><title>Old</title><meta name="description" content="Old" /><meta property="og:title" content="Old" /><meta property="og:description" content="Old" /><meta name="twitter:title" content="Old" /><meta name="twitter:description" content="Old" /><link rel="canonical" href="https://app.wurda.net/" /></head><body><div id="root"></div></body></html>';
    const tricky = "Price $& and $` and $' and $$ literal";
    const head = applyHeadMeta(template, {
      title: tricky,
      description: tricky,
      canonicalUrl: "https://app.wurda.net/entry/gem-pro/test-1",
      ogUrl: "https://app.wurda.net/entry/gem-pro/test-1",
      noindex: true,
    });
    const escapedTricky = escapeHtml(tricky);
    expect(head).toContain(`<title>${escapedTricky}</title>`);
    expect(head).toContain(`<meta name="description" content="${escapedTricky}" />`);
    expect(head).toContain(`<meta property="og:title" content="${escapedTricky}" />`);
    expect(head).toContain(`<meta name="robots" content="noindex" />`);
    expect(head).not.toContain('content="Old"');
    const bodyInjected = head.replace(
      '<div id="root"></div>',
      () => `<div id="root"><p>${escapedTricky}</p></div>`,
    );
    expect(bodyInjected).toContain(`<div id="root"><p>${escapedTricky}</p></div>`);
    expect(bodyInjected.match(/<head>/g)).toHaveLength(1);
    expect(bodyInjected.match(/<title>/g)).toHaveLength(1);
  });

  it("excludes Old Frisian origin notes from descriptions and OG alt while keeping them in the body", () => {
    const withGerman = mkEntry({
      id: "ofs/achte-1",
      language: "ofs",
      lemma: "achte",
      pos: "noun",
      gender: "f",
      class: null,
      label: { kind: "attested", inscriptions: [], checked_against: null },
      senses: [
        {
          id: "s1",
          tags: [],
          glosses: [
            {
              lang: "de",
              text: "die acht",
              source: { kind: "work", work: "richthofen-1840", locator: "p. 588" },
              review: { status: "unreviewed", by: null, date: null },
            },
          ],
        },
        {
          id: "s2",
          tags: [],
          glosses: [
            {
              lang: "en",
              text: "Proto-West Germanic *ą̄htu “persecution”",
              source: { kind: "wiktionary", page: "Reconstruction:Proto-West Germanic/ą̄htu" },
              review: { status: "unreviewed", by: null, date: null },
            },
          ],
        },
      ],
    });
    const descDe = formatWordDescription(withGerman);
    expect(descDe).toContain("German: die acht");
    expect(descDe).not.toContain("Proto-West Germanic");
    const altDe = formatWordOgImageAlt(withGerman);
    expect(altDe).toContain("German: die acht");
    expect(altDe).not.toContain("Proto-West Germanic");

    const onlyOrigin = mkEntry({
      id: "ofs/a-6",
      language: "ofs",
      lemma: "ā",
      pos: "noun",
      gender: "f",
      class: null,
      label: { kind: "attested", inscriptions: [], checked_against: null },
      senses: [
        {
          id: "s1",
          tags: [],
          glosses: [
            {
              lang: "en",
              text: "Proto-West Germanic *ahu “river; water”",
              source: { kind: "wiktionary", page: "Reconstruction:Proto-West Germanic/ahu" },
              review: { status: "unreviewed", by: null, date: null },
            },
          ],
        },
      ],
    });
    const descOnly = formatWordDescription(onlyOrigin);
    expect(descOnly).toContain("Old Frisian noun");
    expect(descOnly).not.toContain("Proto-West Germanic");
    const altOnly = formatWordOgImageAlt(onlyOrigin);
    expect(altOnly).not.toContain("Proto-West Germanic");

    const bodyHtml = renderWordPageBody(onlyOrigin, {
      validEntryIds: new Set(["ofs/a-6"]),
      validInscriptionIds: new Set(),
      packByLang: new Map(),
      inscriptionSourceByCorpus: new Map(),
    });
    expect(bodyHtml).toContain("Proto-West Germanic *ahu");
  });

  it("flags Old Frisian titles and descriptions whose meaning starts with Proto-", () => {
    const cleanHtml =
      '<html><head><title>achte, German: die acht · Wurda</title><meta name="description" content="Old Frisian noun, feminine. German: die acht. Runes (convention): ᚨ" /></head></html>';
    expect(findOfsProtoMetaIssues(cleanHtml)).toEqual([]);

    const fallbackHtml =
      '<html><head><title>ā, Old Frisian noun · Wurda</title><meta name="description" content="Old Frisian noun, feminine. Runes (convention): ᚨ" /></head></html>';
    expect(findOfsProtoMetaIssues(fallbackHtml)).toEqual([]);

    const badTitleHtml =
      '<html><head><title>ā, Proto-West Germanic *ahu “river” · Wurda</title><meta name="description" content="Old Frisian noun, feminine." /></head></html>';
    expect(findOfsProtoMetaIssues(badTitleHtml)).toEqual([
      'title meaning starts with "Proto-": "Proto-West Germanic *ahu “river”"',
    ]);

    const badDescHtml =
      '<html><head><title>ā, Old Frisian noun · Wurda</title><meta name="description" content="Old Frisian noun, feminine. Proto-West Germanic *ahu &quot;river&quot;." /></head></html>';
    expect(findOfsProtoMetaIssues(badDescHtml)).toEqual([
      'description meaning starts with "Proto-": "Proto-West Germanic *ahu "river"."',
    ]);
  });
});
