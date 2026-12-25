import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { allFeaturedEntryIds, allFeaturedSignums } from "../src/lib/featured";
import { filterWordOfTheDayPool, isLivingGermanicLang, pickLivingDescendants } from "../src/lib/searchEmpty";
import type { EntryResult, Envelope, InscriptionResult, SearchResult } from "../src/wasm/pkg/web/types";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";
const require = createRequire(import.meta.url);

interface NodeWurdaInstance {
  search(req: {
    query: string;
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
  };
  expect(meta.inscriptions?.file).toBeTruthy();

  const { Wurda } = require(path.resolve(process.cwd(), "src/wasm/pkg/nodejs/wurda_wasm.js")) as NodeWurdaModule;
  const lexBytes = new Uint8Array(fs.readFileSync(path.join(packsDir, meta.file)));
  const insBytes = new Uint8Array(fs.readFileSync(path.join(packsDir, meta.inscriptions!.file)));
  const core = Wurda.withInscriptions([lexBytes], insBytes);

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
    expect(missingEntries).toEqual([]);
    expect(missingSignums).toEqual([]);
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
  };
  const { Wurda } = require(path.resolve(process.cwd(), "src/wasm/pkg/nodejs/wurda_wasm.js")) as NodeWurdaModule;
  const lexBytes = new Uint8Array(fs.readFileSync(path.join(packsDir, meta.file)));
  const insBytes = new Uint8Array(fs.readFileSync(path.join(packsDir, meta.inscriptions!.file)));
  const core = Wurda.withInscriptions([lexBytes], insBytes);

  try {
    const searchEnv = core.search({ query: "", attested_only: true, limit: 100 });
    expect(searchEnv.ok).toBe(true);
    if (!searchEnv.ok) return;
    expect(searchEnv.result.truncated).toBe(false);
    const pool = filterWordOfTheDayPool(searchEnv.result.hits);
    expect(pool.length).toBeGreaterThan(0);

    for (const item of pool) {
      const env = core.entry({ id_or_lemma: item.entry_id });
      expect(env.ok).toBe(true);
      if (!env.ok || !("found" in env.result)) continue;
      const descs = pickLivingDescendants(env.result.found.etymology.descendants, 5);
      for (const d of descs) {
        expect(
          isLivingGermanicLang(d.lang),
          `${item.entry_id} returned non-living code "${d.lang}"`,
        ).toBe(true);
        expect(
          DEAD_OR_HISTORICAL_CODES.has(d.lang),
          `${item.entry_id} returned dead/historical code "${d.lang}"`,
        ).toBe(false);
      }
      if (item.entry_id === "gem-pro/talgijana-1") {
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
    const searchEnv = core.search({ query: "", attested_only: true, limit: 100 });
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
