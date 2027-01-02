#!/usr/bin/env node
// Builds versioned word-index JSON files in public/packs/:
// - Primary Proto-Germanic index saved as `packMeta.wordIndex`
// - Optional language indexes (Old Norse, Old English) saved separately as
//   `packMeta.optionalPacks.<lang>.wordIndex` so Proto-Germanic-only visitors
//   never download those word lists.

import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import zlib from "node:zlib";

import { build as viteBuild } from "vite";

import {
  buildInscriptionsThumbs,
  loadDefaultThumbnailRules,
} from "./defaultThumbnails.mjs";
import {
  buildInscriptionsFacets,
  loadLatinIds,
  loadObjectGroupsTable,
} from "./inscriptionFacets.mjs";
import { walkWordIndex } from "./word-index-walk.mjs";

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packsDir = path.join(rootDir, "public/packs");
const metaPath = path.join(packsDir, "pack-meta.json");
const nodePkg = path.join(rootDir, "src/wasm/pkg/nodejs/wurda_wasm.js");

if (!fs.existsSync(nodePkg)) {
  console.error("Missing src/wasm/pkg/nodejs/wurda_wasm.js; run `npm run wasm` first.");
  process.exit(1);
}
if (!fs.existsSync(metaPath)) {
  console.error(
    "Missing public/packs/pack-meta.json; run `npm run fetch-pack` or `npm run fixture-pack` first.",
  );
  process.exit(1);
}

const packMeta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
const lexPath = path.join(packsDir, packMeta.file);
if (!fs.existsSync(lexPath)) {
  console.error(`Missing lexicon pack at ${lexPath}.`);
  process.exit(1);
}

const insMetas =
  Array.isArray(packMeta.inscriptionsPacks) && packMeta.inscriptionsPacks.length > 0
    ? packMeta.inscriptionsPacks
    : packMeta.inscriptions?.file
      ? [packMeta.inscriptions]
      : [];
const insBytesList = insMetas
  .map((m) => path.join(packsDir, m.file))
  .filter((p) => fs.existsSync(p))
  .map((p) => new Uint8Array(fs.readFileSync(p)));

const { Wurda } = require(nodePkg);
const lexBytes = new Uint8Array(fs.readFileSync(lexPath));

async function loadGlossHelpers() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wurda-glosses-"));
  try {
    await viteBuild({
      configFile: false,
      logLevel: "error",
      root: rootDir,
      build: {
        outDir: tmpDir,
        emptyOutDir: true,
        target: "node22",
        ssr: true,
        minify: false,
        rollupOptions: {
          input: path.join(rootDir, "src/lib/glosses.ts"),
          output: { format: "es", entryFileNames: "glosses.mjs" },
        },
      },
      ssr: { noExternal: ["@wurda/design"] },
    });
    return await import(pathToFileURL(path.join(tmpDir, "glosses.mjs")).href);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const { isOriginNoteGloss, languagePosFallback, primaryMeaningOrFallback } =
  await loadGlossHelpers();

function writeAtomic(dest, data) {
  const tmp = `${dest}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, dest);
}

function safeSlug(value) {
  return String(value).replace(/[^A-Za-z0-9._-]/g, "_");
}

function wordIndexFileName(
  packFile,
  language,
  lexiconRelease,
  inscriptionsRelease,
  companionReleases = {},
) {
  if (language) {
    if (/fixture/i.test(packFile)) {
      return `word-index-${safeSlug(language)}-fixture.json`;
    }
    const lexPart = safeSlug(lexiconRelease ?? "unknown");
    const companionPart = Object.entries(companionReleases)
      .map(([code, version]) => `--${safeSlug(code)}-${safeSlug(version)}`)
      .join("");
    return `word-index-${safeSlug(language)}-${lexPart}${companionPart}.json`;
  }
  if (/^fixture\.wpk$/i.test(packFile)) {
    return "word-index-fixture.json";
  }
  const lexPart = safeSlug(lexiconRelease ?? "unknown");
  const insPart = inscriptionsRelease ? `--${safeSlug(inscriptionsRelease)}` : "--none";
  return `word-index-${lexPart}${insPart}.json`;
}

function buildPackIndex(bytes, extraInsBytesList, options) {
  const packs = [bytes, ...(options.companions ?? [])];
  const core =
    extraInsBytesList.length > 0
      ? Wurda.withInscriptionsPacks(packs, extraInsBytesList)
      : new Wurda(packs);
  const t0 = performance.now();
  try {
    const infoEnv = core.info();
    if (!infoEnv.ok) {
      throw new Error(`info failed (${infoEnv.error.code}): ${infoEnv.error.message}`);
    }
    const info = infoEnv.result;
    const expectedCount = info.packs.reduce((sum, p) => sum + p.counts.entries, 0);
    const lexiconRelease = info.packs[0]?.data_version ?? null;
    const inscriptionsVersions =
      Array.isArray(info.inscriptions_packs) && info.inscriptions_packs.length > 0
        ? info.inscriptions_packs.map((p) => p.data_version)
        : info.inscriptions_pack?.data_version
          ? [info.inscriptions_pack.data_version]
          : [];
    const inscriptionsRelease =
      inscriptionsVersions.length > 0 ? inscriptionsVersions.join("+") : null;

    const { entries, queries } = walkWordIndex(
      (query, limit) => {
        const res = core.search({ query, mode: "headword", limit, typos: false });
        if (!res.ok) {
          throw new Error(`search("${query}") failed (${res.error.code}): ${res.error.message}`);
        }
        return res.result;
      },
      expectedCount,
      { language: options.language },
    );

    const scrubbedEntries = entries.map((e) => {
      if (!e.gloss || !isOriginNoteGloss(e.gloss)) return e;
      const entryEnv = core.entry({ id_or_lemma: e.id, with_runes: false });
      const gloss =
        entryEnv.ok && "found" in entryEnv.result
          ? primaryMeaningOrFallback(entryEnv.result.found)
          : languagePosFallback(options.language, e.pos, e.lemma);
      return { ...e, gloss };
    });

    const companionReleases = Object.fromEntries(
      info.packs.slice(1).map((p) => [p.languages[0], p.data_version]),
    );
    const payload = {
      format: 1,
      language: options.language ?? info.packs[0]?.languages[0] ?? "gem-pro",
      lexiconRelease,
      inscriptionsRelease,
      ...(options.companions?.length ? { companionReleases } : {}),
      count: scrubbedEntries.length,
      fields: ["id", "lemma", "pos", "class", "gloss", "attested"],
      entries: scrubbedEntries.map((e) => [e.id, e.lemma, e.pos, e.class, e.gloss, e.attested]),
    };

    const json = JSON.stringify(payload);
    const outName = wordIndexFileName(
      options.packFile,
      options.optional ? options.language : null,
      lexiconRelease,
      inscriptionsRelease,
      companionReleases,
    );
    const outPath = path.join(packsDir, outName);
    writeAtomic(outPath, json);

    const elapsedMs = Math.round(performance.now() - t0);
    const rawBytes = Buffer.byteLength(json, "utf8");
    const gzBytes = zlib.gzipSync(json).length;
    console.log(
      `Wrote public/packs/${outName}: ${entries.length} entries (${queries} queries, ${elapsedMs} ms, ${(rawBytes / 1024).toFixed(1)} KB raw, ${(gzBytes / 1024).toFixed(1)} KB gzip)`,
    );
    return { outName, count: entries.length, lexiconRelease, inscriptionsRelease };
  } finally {
    core.free();
  }
}

const keepFiles = new Set();

const primary = buildPackIndex(lexBytes, insBytesList, {
  packFile: packMeta.file,
  language: "gem-pro",
  optional: false,
});
keepFiles.add(primary.outName);
console.log(
  `Primary releases: lexicon=${primary.lexiconRelease ?? "none"}, inscriptions=${primary.inscriptionsRelease ?? "none"}`,
);

function countInscriptionsInPack(fileName) {
  const packPath = path.join(packsDir, fileName);
  if (!fs.existsSync(packPath)) {
    throw new Error(`Missing inscriptions pack at ${packPath}.`);
  }
  const core = Wurda.withInscriptionsPacks([lexBytes], [new Uint8Array(fs.readFileSync(packPath))]);
  try {
    const infoEnv = core.info();
    if (!infoEnv.ok) {
      throw new Error(`info failed for ${fileName} (${infoEnv.error.code}): ${infoEnv.error.message}`);
    }
    const pack = infoEnv.result.inscriptions_packs?.[0] ?? infoEnv.result.inscriptions_pack;
    if (!pack) {
      throw new Error(`Inscriptions pack ${fileName} contained no metadata.`);
    }
    return pack.counts.inscriptions;
  } finally {
    core.free();
  }
}

function attachInscriptionCount(entry) {
  if (!entry?.file) return entry;
  return {
    ...entry,
    inscriptionCount: countInscriptionsInPack(entry.file),
  };
}

const updatedMeta = { ...packMeta, wordIndex: primary.outName };
let totalInscriptions = 0;
if (Array.isArray(updatedMeta.inscriptionsPacks) && updatedMeta.inscriptionsPacks.length > 0) {
  updatedMeta.inscriptionsPacks = updatedMeta.inscriptionsPacks.map(attachInscriptionCount);
  if (updatedMeta.inscriptions?.file === updatedMeta.inscriptionsPacks[0]?.file) {
    updatedMeta.inscriptions = updatedMeta.inscriptionsPacks[0];
  }
  totalInscriptions += updatedMeta.inscriptionsPacks.reduce(
    (sum, p) => sum + (p.inscriptionCount ?? 0),
    0,
  );
} else if (updatedMeta.inscriptions?.file) {
  updatedMeta.inscriptions = attachInscriptionCount(updatedMeta.inscriptions);
  totalInscriptions += updatedMeta.inscriptions.inscriptionCount ?? 0;
}

if (packMeta.optionalPacks && typeof packMeta.optionalPacks === "object") {
  updatedMeta.optionalPacks = { ...packMeta.optionalPacks };
  for (const [lang, optMeta] of Object.entries(packMeta.optionalPacks)) {
    // The words of a companion pack are listed with the language it belongs to.
    if (!optMeta?.file || optMeta.companionOf) continue;
    const readOptional = (code, meta) => {
      const optPath = path.join(packsDir, meta.file);
      if (!fs.existsSync(optPath)) {
        throw new Error(`Missing optional pack for ${code} at ${optPath}.`);
      }
      return new Uint8Array(fs.readFileSync(optPath));
    };
    const companions = Object.entries(packMeta.optionalPacks)
      .filter(
        ([, meta]) => meta?.file && meta.companionOf === lang,
      )
      .map(([code, meta]) => readOptional(code, meta));
    const built = buildPackIndex(readOptional(lang, optMeta), [], {
      companions,
      packFile: optMeta.file,
      language: lang,
      optional: true,
    });
    keepFiles.add(built.outName);
    const optIns = Array.isArray(optMeta.inscriptionsPacks)
      ? optMeta.inscriptionsPacks.map(attachInscriptionCount)
      : undefined;
    const optDeferred = Array.isArray(optMeta.deferredInscriptionsPacks)
      ? optMeta.deferredInscriptionsPacks.map(attachInscriptionCount)
      : undefined;
    totalInscriptions += (optIns ?? []).reduce((sum, p) => sum + (p.inscriptionCount ?? 0), 0);
    totalInscriptions += (optDeferred ?? []).reduce((sum, p) => sum + (p.inscriptionCount ?? 0), 0);
    updatedMeta.optionalPacks[lang] = {
      ...optMeta,
      ...(optIns ? { inscriptionsPacks: optIns } : {}),
      ...(optDeferred ? { deferredInscriptionsPacks: optDeferred } : {}),
      wordIndex: built.outName,
      entryCount: built.count,
      version: optMeta.version ?? built.lexiconRelease ?? undefined,
    };
  }
}

updatedMeta.totalInscriptions = totalInscriptions;
console.log(`Counted ${totalInscriptions} total inscriptions across all pinned packs.`);

function collectInscriptionRecords() {
  const allEntries = [
    ...(Array.isArray(updatedMeta.inscriptionsPacks) && updatedMeta.inscriptionsPacks.length > 0
      ? updatedMeta.inscriptionsPacks
      : updatedMeta.inscriptions?.file
        ? [updatedMeta.inscriptions]
        : []),
    ...Object.values(updatedMeta.optionalPacks ?? {}).flatMap((opt) => [
      ...(opt.inscriptionsPacks ?? []),
      ...(opt.deferredInscriptionsPacks ?? []),
    ]),
  ];
  const seenFiles = new Set();
  const records = [];
  const versions = [];

  for (const entry of allEntries) {
    if (!entry?.file || seenFiles.has(entry.file)) continue;
    seenFiles.add(entry.file);
    const packPath = path.join(packsDir, entry.file);
    if (!fs.existsSync(packPath)) continue;
    const core = Wurda.withInscriptionsPacks([lexBytes], [new Uint8Array(fs.readFileSync(packPath))]);
    try {
      const infoEnv = core.info();
      const packInfo = infoEnv.ok
        ? infoEnv.result.inscriptions_packs?.[0] ?? infoEnv.result.inscriptions_pack
        : null;
      if (packInfo?.data_version) versions.push(packInfo.data_version);
      const listEnv = core.inscriptions();
      if (!listEnv.ok) {
        throw new Error(`inscriptions() failed for ${entry.file}: ${listEnv.error.message}`);
      }
      for (const summary of listEnv.result.inscriptions) {
        const fullEnv = core.inscription(summary.id);
        if (!fullEnv.ok) {
          throw new Error(`inscription("${summary.id}") failed for ${entry.file}: ${fullEnv.error.message}`);
        }
        records.push({
          ...fullEnv.result,
          corpus: fullEnv.result.corpus ?? entry.corpus ?? summary.corpus ?? null,
        });
      }
    } finally {
      core.free();
    }
  }

  return { records, versions };
}

function writeInscriptionsFacets(records, versions) {
  const objectGroupsTable = loadObjectGroupsTable(rootDir);
  const latinIds = loadLatinIds(rootDir);
  const { payload, stats, unmappedObjectTypes } = buildInscriptionsFacets(records, {
    objectGroupsTable,
    latinIds,
  });
  if (unmappedObjectTypes.length > 0) {
    console.warn(
      `Warning: ${unmappedObjectTypes.length} unmapped object_type_en value(s) placed in "other": ${unmappedObjectTypes.join(", ")}`,
    );
  }

  const isFixture = /^fixture\.wpk$/i.test(packMeta.file);
  const json = JSON.stringify(payload);
  const hash = zlib.crc32 ? zlib.crc32(json).toString(16).padStart(8, "0") : String(records.length);
  const outName = isFixture
    ? "inscriptions-facets-fixture.json"
    : `inscriptions-facets-${safeSlug(versions.length ? hash : "all")}.json`;
  const outPath = path.join(packsDir, outName);
  writeAtomic(outPath, json);
  const rawBytes = Buffer.byteLength(json, "utf8");
  const gzBytes = zlib.gzipSync(json).length;
  console.log(
    `Wrote public/packs/${outName}: ${stats.count} inscriptions (${(rawBytes / 1024).toFixed(1)} KB raw, ${(gzBytes / 1024).toFixed(1)} KB gzip)`,
  );
  return outName;
}

function writeInscriptionsThumbs(records, versions) {
  const defaultThumbRules = loadDefaultThumbnailRules(rootDir);
  const { payload, stats, unknownMaterials, unknownStoneObjects } = buildInscriptionsThumbs(
    records,
    defaultThumbRules,
  );
  if (unknownMaterials.length > 0) {
    console.warn(
      `Warning: ${unknownMaterials.length} unknown default-thumbnail material(s) placed in "other": ${unknownMaterials.join(", ")}`,
    );
  }
  if (unknownStoneObjects.length > 0) {
    console.warn(
      `Warning: ${unknownStoneObjects.length} unknown default-thumbnail stone object(s) placed in "other": ${unknownStoneObjects.join(", ")}`,
    );
  }

  const isFixture = /^fixture\.wpk$/i.test(packMeta.file);
  const json = JSON.stringify(payload);
  const hash = zlib.crc32 ? zlib.crc32(json).toString(16).padStart(8, "0") : String(records.length);
  const outName = isFixture
    ? "inscriptions-thumbs-fixture.json"
    : `inscriptions-thumbs-${safeSlug(versions.length ? hash : "all")}.json`;
  const outPath = path.join(packsDir, outName);
  writeAtomic(outPath, json);
  const rawBytes = Buffer.byteLength(json, "utf8");
  const gzBytes = zlib.gzipSync(json).length;
  console.log(
    `Wrote public/packs/${outName}: ${stats.count} inscriptions (${(rawBytes / 1024).toFixed(1)} KB raw, ${(gzBytes / 1024).toFixed(1)} KB gzip; stone=${stats.stone} wood=${stats.wood} metal=${stats.metal} other=${stats.other})`,
  );
  return outName;
}

const { records: inscriptionRecords, versions: inscriptionVersions } = collectInscriptionRecords();
if (inscriptionRecords.length > 0) {
  const facetsFile = writeInscriptionsFacets(inscriptionRecords, inscriptionVersions);
  updatedMeta.inscriptionsFacets = facetsFile;
  keepFiles.add(facetsFile);

  const thumbsFile = writeInscriptionsThumbs(inscriptionRecords, inscriptionVersions);
  updatedMeta.inscriptionsThumbs = thumbsFile;
  keepFiles.add(thumbsFile);
}

for (const name of fs.readdirSync(packsDir)) {
  if (
    (/^word-index.*\.json$/i.test(name) ||
      /^inscriptions-facets.*\.json$/i.test(name) ||
      /^inscriptions-thumbs.*\.json$/i.test(name)) &&
    !keepFiles.has(name)
  ) {
    fs.unlinkSync(path.join(packsDir, name));
  }
}

writeAtomic(metaPath, JSON.stringify(updatedMeta, null, 2) + "\n");
