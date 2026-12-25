import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { indexLetterForLemma } from "../src/lib/wordIndex";
import type { Envelope, InfoResult } from "../src/wasm/pkg/web/types";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";
const require = createRequire(import.meta.url);

interface NodeWurdaInstance {
  info(): Envelope<InfoResult, "info">;
  free(): void;
}

interface NodeWurdaModule {
  Wurda: {
    new (packs: Uint8Array[]): NodeWurdaInstance;
    withInscriptions(packs: Uint8Array[], inscriptionsPack: Uint8Array): NodeWurdaInstance;
    withInscriptionsPacks(packs: Uint8Array[], inscriptionsPacks: Uint8Array[]): NodeWurdaInstance;
  };
}

interface RawWordIndex {
  format: number;
  lexiconRelease: string | null;
  inscriptionsRelease: string | null;
  count: number;
  fields: string[];
  entries: Array<[string, string, string, string | null, string, boolean]>;
}

const EXPECTED_FULL_COUNTS: Record<string, number> = {
  a: 434,
  b: 394,
  d: 218,
  e: 64,
  f: 435,
  g: 337,
  h: 601,
  i: 50,
  j: 43,
  k: 311,
  l: 240,
  m: 268,
  n: 117,
  o: 7,
  p: 35,
  r: 173,
  s: 938,
  t: 212,
  "þ": 192,
  u: 124,
  w: 447,
  "-": 124,
};

test("word-index.json matches open pack count, releases, and letter buckets", () => {
  const packsDir = path.resolve(process.cwd(), "public/packs");
  const metaPath = path.join(packsDir, "pack-meta.json");

  expect(fs.existsSync(metaPath), `Missing ${metaPath}`).toBe(true);

  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
    file: string;
    wordIndex?: string;
    inscriptions?: { file: string } | null;
    inscriptionsPacks?: Array<{ file: string }>;
  };
  const indexPath = path.join(packsDir, meta.wordIndex ?? "word-index.json");
  expect(fs.existsSync(indexPath), `Missing ${indexPath}`).toBe(true);
  const index = JSON.parse(fs.readFileSync(indexPath, "utf8")) as RawWordIndex;

  const { Wurda } = require(path.resolve(process.cwd(), "src/wasm/pkg/nodejs/wurda_wasm.js")) as NodeWurdaModule;
  const lexBytes = new Uint8Array(fs.readFileSync(path.join(packsDir, meta.file)));
  const insFiles =
    meta.inscriptionsPacks && meta.inscriptionsPacks.length > 0
      ? meta.inscriptionsPacks.map((p) => p.file)
      : meta.inscriptions?.file
        ? [meta.inscriptions.file]
        : [];
  const insBytesList = insFiles
    .map((file) => path.join(packsDir, file))
    .filter((p) => fs.existsSync(p))
    .map((p) => new Uint8Array(fs.readFileSync(p)));
  const core =
    insBytesList.length > 0
      ? Wurda.withInscriptionsPacks([lexBytes], insBytesList)
      : new Wurda([lexBytes]);

  try {
    const infoEnv = core.info();
    expect(infoEnv.ok).toBe(true);
    if (!infoEnv.ok) return;

    const expectedEntries = infoEnv.result.packs.reduce((sum, p) => sum + p.counts.entries, 0);
    const expectedLexicon = infoEnv.result.packs[0]?.data_version ?? null;
    const expectedInscriptions =
      infoEnv.result.inscriptions_packs && infoEnv.result.inscriptions_packs.length > 0
        ? infoEnv.result.inscriptions_packs.map((p) => p.data_version).join("+")
        : (infoEnv.result.inscriptions_pack?.data_version ?? null);

    expect(index.format).toBe(1);
    expect(index.lexiconRelease).toBe(expectedLexicon);
    expect(index.inscriptionsRelease).toBe(expectedInscriptions);
    expect(index.count).toBe(expectedEntries);
    expect(index.entries).toHaveLength(expectedEntries);

    const seenIds = new Set<string>();
    const countsByLetter: Record<string, number> = {};
    const errors: string[] = [];
    for (const row of index.entries) {
      if (row.length !== 6) {
        if (errors.length < 20) errors.push(`Expected 6 fields, got ${row.length}`);
        continue;
      }
      const [id, lemma, pos, cls, gloss, attested] = row;
      if (typeof id !== "string" || seenIds.has(id)) {
        if (errors.length < 20) errors.push(`Invalid or duplicate id: ${String(id)}`);
      } else {
        seenIds.add(id);
      }
      if (
        typeof lemma !== "string" ||
        typeof pos !== "string" ||
        (cls !== null && typeof cls !== "string") ||
        typeof gloss !== "string" ||
        typeof attested !== "boolean"
      ) {
        if (errors.length < 20) errors.push(`Malformed row for ${String(id)}`);
      }

      const letter = indexLetterForLemma(lemma);
      countsByLetter[letter] = (countsByLetter[letter] ?? 0) + 1;
    }
    expect(errors).toEqual([]);

    if (FULL_PACK) {
      expect(index.count).toBe(5764);
      expect(countsByLetter).toEqual(EXPECTED_FULL_COUNTS);
    }
  } finally {
    core.free();
  }
});

test("initial Search page load does not fetch word-index.json", async ({ page }) => {
  const indexRequests: string[] = [];
  page.on("request", (req) => {
    if (/word-index.*\.json/i.test(req.url())) {
      indexRequests.push(req.url());
    }
  });

  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/);
  await expect(page.locator("footer")).toContainText(/CC BY-SA/i);
  expect(indexRequests).toEqual([]);
});
