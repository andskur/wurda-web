import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import {
  CARVED_IN_RUNES_BY_LANGUAGE,
  NON_WORD_OF_THE_DAY,
  WORD_OF_THE_DAY_BY_LANGUAGE,
  allFeaturedEntryIds,
  allFeaturedSignums,
} from "../src/lib/featured";
import {
  extractCarvedEvidence,
  filterWordOfTheDayPool,
  isLivingGermanicLang,
  pickLivingDescendants,
} from "../src/lib/searchEmpty";
import type { EntryResult, Envelope, InscriptionResult, SearchResult } from "../src/wasm/pkg/web/types";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";
const require = createRequire(import.meta.url);

interface NodeWurdaInstance {
  search(req: {
    query: string;
    language?: string;
    attested_only: boolean;
    limit: number;
  }): Envelope<SearchResult, "search">;
  entry(req: { id_or_lemma: string }): Envelope<EntryResult, "entry">;
  inscription(id_or_signum: string): Envelope<InscriptionResult, "inscription">;
  free(): void;
}

interface NodeWurdaModule {
  Wurda: {
    withInscriptions(packs: Uint8Array[], inscriptionsPack: Uint8Array): NodeWurdaInstance;
    withInscriptionsPacks(packs: Uint8Array[], inscriptionsPacks: Uint8Array[]): NodeWurdaInstance;
  };
}

function countTransliteratedWords(transliteration: string): number {
  const cleaned = transliteration.replace(/§[A-Za-z0-9]+/g, " ").replace(/[¶|]/g, " ");
  return cleaned.split(/[\s:·×÷+']+/).filter((part) => /\p{L}/u.test(part)).length;
}

function countRunicWords(runes: string): number {
  return runes
    .split(/[\s᛫᛬᛭×÷+']+/)
    .filter((part) => /[\u{16A0}-\u{16EA}\u{16EE}-\u{16F8}]/u.test(part)).length;
}

async function waitForPackReady(page: import("@playwright/test").Page) {
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/);
  await expect(page.locator("footer")).toContainText(/CC BY-SA/i);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

test("all featured entry IDs and signums exist in the full packs", () => {
  test.skip(!FULL_PACK, "Full pack validation runs only with WURDA_FULL_PACK=1");
  const packsDir = path.resolve(process.cwd(), "public/packs");
  const meta = JSON.parse(fs.readFileSync(path.join(packsDir, "pack-meta.json"), "utf8")) as {
    file: string;
    inscriptions?: { file: string } | null;
    inscriptionsPacks?: Array<{ corpus?: string; file: string }>;
    optionalPacks?: {
      non?: {
        file: string;
        inscriptionsPacks?: Array<{ corpus?: string; file: string }>;
      };
    };
  };
  expect(meta.inscriptions?.file).toBeTruthy();
  expect(meta.optionalPacks?.non?.file).toBeTruthy();
  const nonInsFiles = (meta.optionalPacks?.non?.inscriptionsPacks ?? []).map((p) => p.file);
  expect(nonInsFiles.length).toBeGreaterThan(0);

  const baseInsFiles =
    meta.inscriptionsPacks && meta.inscriptionsPacks.length > 0
      ? meta.inscriptionsPacks.map((p) => p.file)
      : [meta.inscriptions!.file];

  const { Wurda } = require(path.resolve(process.cwd(), "src/wasm/pkg/nodejs/wurda_wasm.js")) as NodeWurdaModule;
  const lexPacks = [
    new Uint8Array(fs.readFileSync(path.join(packsDir, meta.file))),
    new Uint8Array(fs.readFileSync(path.join(packsDir, meta.optionalPacks!.non!.file))),
  ];
  // Intentionally omit deferred medieval packs so we verify the cards need only Viking Age.
  const insPacks = [...baseInsFiles, ...nonInsFiles].map(
    (file) => new Uint8Array(fs.readFileSync(path.join(packsDir, file))),
  );
  const core = Wurda.withInscriptionsPacks(lexPacks, insPacks);

  try {
    const missingEntries: string[] = [];
    for (const id of allFeaturedEntryIds()) {
      const env = core.entry({ id_or_lemma: id });
      if (!env.ok || !("found" in env.result)) {
        missingEntries.push(id);
      }
    }
    const missingSignums: string[] = [];
    for (const signum of allFeaturedSignums()) {
      const env = core.inscription(signum);
      if (!env.ok) {
        missingSignums.push(signum);
      }
    }
    const pairIssues: string[] = [];
    const checkPairs = (
      kind: string,
      byLang: Readonly<Record<string, readonly { entryId: string; signum: string }[] | undefined>>,
    ) => {
      for (const [lang, items] of Object.entries(byLang)) {
        if (!items) continue;
        for (const item of items) {
          const entryEnv = core.entry({ id_or_lemma: item.entryId });
          const insEnv = core.inscription(item.signum);
          if (!entryEnv.ok || !("found" in entryEnv.result)) {
            pairIssues.push(`${kind}:${lang}:${item.entryId}@${item.signum} missing entry`);
            continue;
          }
          if (!insEnv.ok) {
            pairIssues.push(`${kind}:${lang}:${item.entryId}@${item.signum} missing inscription`);
            continue;
          }
          const detail = entryEnv.result.found;
          const ins = insEnv.result;
          if (!ins.tokens.some((t) => t.links.some((l) => l.entry === detail.id))) {
            pairIssues.push(`${kind}:${lang}:${item.entryId}@${item.signum} entry not linked in inscription`);
          }
          const ev = extractCarvedEvidence(detail, ins);
          if (!ev.runes) pairIssues.push(`${kind}:${lang}:${item.entryId}@${item.signum} missing runes`);
          if (!ev.transliteration) pairIssues.push(`${kind}:${lang}:${item.entryId}@${item.signum} missing transliteration`);
          if (!ev.tokenSpan) pairIssues.push(`${kind}:${lang}:${item.entryId}@${item.signum} missing tokenSpan`);
          if (lang === "non") {
            if (!ev.translation) pairIssues.push(`${kind}:${lang}:${item.entryId}@${item.signum} missing translation`);
            if (ev.tokenRunesSpan !== null) pairIssues.push(`${kind}:${lang}:${item.entryId}@${item.signum} unexpected tokenRunesSpan`);
            if (ev.runes && ev.transliteration) {
              const translitWords = countTransliteratedWords(ev.transliteration);
              const runicWords = countRunicWords(ev.runes);
              if (runicWords !== translitWords) {
                pairIssues.push(
                  `${kind}:${lang}:${item.entryId}@${item.signum} runic word count ${runicWords} !== transliterated word count ${translitWords}`,
                );
              }
            }
          }
        }
      }
    };
    checkPairs("carved", CARVED_IN_RUNES_BY_LANGUAGE);
    checkPairs("wotd", WORD_OF_THE_DAY_BY_LANGUAGE);

    expect(missingEntries).toEqual([]);
    expect(missingSignums).toEqual([]);
    expect(pairIssues).toEqual([]);
  } finally {
    core.free();
  }
});

const DEAD_OR_HISTORICAL_CODES = new Set([
  "gmq-pro",
  "non",
  "non-oen",
  "non-own",
  "gmq-osw",
  "gmq-osw-lat",
  "gmq-oda",
  "gmq-ogt",
  "gmq-mno",
  "nrn",
  "got",
  "gme-bur",
  "gme-cgo",
  "xvn",
  "ang",
  "enm",
  "enm-esc",
  "enm-nor",
  "gmw-msc",
  "gmw-fin",
  "yol",
  "osx",
  "gml",
  "odt",
  "dum",
  "gmw-jdt",
  "dcr",
  "skw",
  "brc",
  "ofs",
  "goh",
  "gmh",
  "frk",
  "lng",
  "gem-sue",
  "gem-pro",
  "gmw-pro",
  "gmq",
  "rmg",
]);

test("Word of the day pool lists only living Germanic descendants in the full pack", () => {
  test.skip(!FULL_PACK, "Full pack validation runs only with WURDA_FULL_PACK=1");
  const packsDir = path.resolve(process.cwd(), "public/packs");
  const meta = JSON.parse(fs.readFileSync(path.join(packsDir, "pack-meta.json"), "utf8")) as {
    file: string;
    inscriptions?: { file: string } | null;
    optionalPacks?: {
      non?: {
        file: string;
        inscriptionsPacks?: Array<{ file: string }>;
      };
    };
  };
  const { Wurda } = require(path.resolve(process.cwd(), "src/wasm/pkg/nodejs/wurda_wasm.js")) as NodeWurdaModule;
  const lexPacks = [new Uint8Array(fs.readFileSync(path.join(packsDir, meta.file)))];
  if (meta.optionalPacks?.non?.file) {
    lexPacks.push(new Uint8Array(fs.readFileSync(path.join(packsDir, meta.optionalPacks.non.file))));
  }
  const insPacks = [new Uint8Array(fs.readFileSync(path.join(packsDir, meta.inscriptions!.file)))];
  for (const p of meta.optionalPacks?.non?.inscriptionsPacks ?? []) {
    insPacks.push(new Uint8Array(fs.readFileSync(path.join(packsDir, p.file))));
  }
  const core = Wurda.withInscriptionsPacks(lexPacks, insPacks);

  try {
    const searchEnv = core.search({ query: "", language: "gem-pro", attested_only: true, limit: 100 });
    expect(searchEnv.ok).toBe(true);
    if (!searchEnv.ok) return;
    expect(searchEnv.result.truncated).toBe(false);
    const pool = filterWordOfTheDayPool(searchEnv.result.hits);
    expect(pool.length).toBeGreaterThan(0);

    const checkEntryIds = [
      ...pool.map((item) => item.entry_id),
      ...NON_WORD_OF_THE_DAY.map((item) => item.entryId),
    ];
    for (const entryId of checkEntryIds) {
      const env = core.entry({ id_or_lemma: entryId });
      expect(env.ok).toBe(true);
      if (!env.ok || !("found" in env.result)) continue;
      const descs = pickLivingDescendants(env.result.found.etymology.descendants, 5);
      for (const d of descs) {
        expect(
          isLivingGermanicLang(d.lang),
          `${entryId} returned non-living code "${d.lang}"`,
        ).toBe(true);
        expect(
          DEAD_OR_HISTORICAL_CODES.has(d.lang),
          `${entryId} returned dead/historical code "${d.lang}"`,
        ).toBe(false);
      }
      if (entryId === "gem-pro/talgijana-1") {
        expect(descs.map((d) => d.lang)).toEqual(["sv", "nb", "nn", "is"]);
      }
    }
  } finally {
    core.free();
  }
});

test("Word of the day for talgijaną excludes Proto-Norse from Living descendants", async ({
  page,
}) => {
  test.skip(!FULL_PACK, "Full pack validation runs only with WURDA_FULL_PACK=1");
  const packsDir = path.resolve(process.cwd(), "public/packs");
  const meta = JSON.parse(fs.readFileSync(path.join(packsDir, "pack-meta.json"), "utf8")) as {
    file: string;
    inscriptions?: { file: string } | null;
    inscriptionsPacks?: Array<{ file: string }>;
  };
  const insFiles =
    meta.inscriptionsPacks && meta.inscriptionsPacks.length > 0
      ? meta.inscriptionsPacks.map((p) => p.file)
      : meta.inscriptions?.file
        ? [meta.inscriptions.file]
        : [];
  const { Wurda } = require(path.resolve(process.cwd(), "src/wasm/pkg/nodejs/wurda_wasm.js")) as NodeWurdaModule;
  const lexBytes = new Uint8Array(fs.readFileSync(path.join(packsDir, meta.file)));
  const insBytesList = insFiles.map((file) => new Uint8Array(fs.readFileSync(path.join(packsDir, file))));
  const core = Wurda.withInscriptionsPacks([lexBytes], insBytesList);

  let targetDate: Date;
  try {
    const searchEnv = core.search({ query: "", language: "gem-pro", attested_only: true, limit: 100 });
    expect(searchEnv.ok).toBe(true);
    if (!searchEnv.ok) return;
    expect(searchEnv.result.truncated).toBe(false);
    const pool = filterWordOfTheDayPool(searchEnv.result.hits);
    const idx = pool.findIndex((item) => item.entry_id === "gem-pro/talgijana-1");
    expect(idx).toBeGreaterThanOrEqual(0);
    const baseDay = Math.floor(Date.UTC(2026, 11, 22) / 86_400_000);
    const targetDay = baseDay + ((idx - (baseDay % pool.length) + pool.length) % pool.length);
    targetDate = new Date(targetDay * 86_400_000 + 12 * 3_600_000);
  } finally {
    core.free();
  }

  await page.clock.setFixedTime(targetDate);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await waitForPackReady(page);

  const wotd = page.getByRole("region", { name: "Word of the day" });
  await expect(wotd).toBeVisible();
  await expect(wotd).toContainText("talgijaną");
  await expect(wotd).not.toContainText("gmq-pro");
  await expect(wotd.locator(".search-wotd-desc")).not.toContainText("ᛏᚨᛚᚷᛁᛞᚨᛁ");
  await expect(wotd.locator(".search-desc-chip")).toHaveCount(4);
});

test("Search empty screen shows Try chips, discovery cards, and does not fetch word-index.json", async ({
  page,
}) => {
  const indexRequests: string[] = [];
  page.on("request", (req) => {
    if (/word-index.*\.json/i.test(req.url())) {
      indexRequests.push(req.url());
    }
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await waitForPackReady(page);

  const tryGroup = page.getByLabel("Try searches");
  await expect(tryGroup).toContainText("wolf");
  await expect(tryGroup).toContainText("hurną");
  await expect(tryGroup).toContainText("gastimaz");
  await expect(page.locator("body")).not.toContainText("Examples from pack:");

  if (FULL_PACK) {
    const wotd = page.getByRole("region", { name: "Word of the day" });
    await expect(wotd).toBeVisible();
    await expect(wotd).toContainText("Samnordisk runtextdatabas").catch(async () => {
      await expect(wotd).toContainText("Scandinavian Runic-text Database");
    });

    const carved = page.getByRole("region", { name: "Carved in runes" });
    await expect(carved).toBeVisible();
    await expect(carved.locator(".search-carved-item")).toHaveCount(6);
    await expect(carved).toContainText("Scandinavian Runic-text Database");

    const meaning = page.getByRole("region", { name: "By meaning" });
    await expect(meaning).toBeVisible();
    await expect(meaning.locator(".search-meaning-group")).toHaveCount(6);
  } else {
    // Fixture pack still renders the groups whose entries exist, without crashing.
    await expect(page.getByRole("region", { name: "By meaning" })).toBeVisible();
  }

  expect(indexRequests).toEqual([]);

  // Check 390 px phone layout has zero sideways scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});

test("Nothing found screen shows close words by shorter prefix, tips, and word index link", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const query = FULL_PACK ? "wulfs" : "wulfx";
  await page.goto(`/?q=${encodeURIComponent(query)}`);
  await waitForPackReady(page);

  const emptyCard = page.getByRole("region", { name: "No results" });
  await expect(emptyCard).toBeVisible();
  await expect(emptyCard).toContainText(`No matching entries for “${query}”.`);

  const closeSection = emptyCard.getByLabel("Close words");
  await expect(closeSection).toBeVisible();
  await expect(closeSection).toContainText("wulfaz");
  const closeRows = await closeSection.locator(".search-close-row").count();
  expect(closeRows).toBeGreaterThanOrEqual(1);
  expect(closeRows).toBeLessThanOrEqual(5);

  if (FULL_PACK) {
    await expect(closeSection).toContainText("Wulfarīks");
    await expect(closeSection).toContainText("Wulfagaizaz");
  }

  await expect(emptyCard.getByRole("heading", { name: "Tips" })).toBeVisible();
  const indexLink = emptyCard.locator(".search-index-link");
  await expect(indexLink).toHaveAttribute("href", "/entry?letter=w");

  // Unmatchable query still shows tips and word-index link.
  await page.goto("/?q=zzzznoentryzzz");
  await expect(emptyCard).toContainText("No matching entries for “zzzznoentryzzz”.");
  await expect(emptyCard.locator(".search-index-link")).toHaveAttribute("href", "/entry?letter=z");

  // Phone layout: zero sideways scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/?q=${encodeURIComponent(query)}`);
  await expect(emptyCard).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});

for (const scheme of ["light", "dark"] as const) {
  test(`Search empty and nothing-found pass axe color-contrast in ${scheme} theme`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });

    await page.goto("/");
    await waitForPackReady(page);
    await expect(page.getByRole("region", { name: "By meaning" })).toBeVisible();
    const emptyAxe = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    expect(emptyAxe.violations, JSON.stringify(emptyAxe.violations, null, 2)).toHaveLength(0);

    const query = FULL_PACK ? "wulfs" : "wulfx";
    await page.goto(`/?q=${encodeURIComponent(query)}`);
    await expect(page.getByRole("region", { name: "No results" })).toBeVisible();
    await expect(page.getByLabel("Close words")).toBeVisible();
    const noResAxe = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    expect(noResAxe.violations, JSON.stringify(noResAxe.violations, null, 2)).toHaveLength(0);
  });
}
