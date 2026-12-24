#!/usr/bin/env node
// Builds a versioned word-index JSON file in public/packs/ from the loaded
// lexicon pack (and optional inscriptions pack) using the built Node wasm
// bindings, records its filename as `wordIndex` in pack-meta.json, and fails
// if the collected entry count does not match the pack header count.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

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
  console.error("Missing public/packs/pack-meta.json; run `npm run fetch-pack` or `npm run fixture-pack` first.");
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

const core =
  insBytesList.length > 0
    ? Wurda.withInscriptionsPacks([lexBytes], insBytesList)
    : new Wurda([lexBytes]);

function writeAtomic(dest, data) {
  const tmp = `${dest}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, dest);
}

function safeSlug(value) {
  return String(value).replace(/[^A-Za-z0-9._-]/g, "_");
}

function wordIndexFileName(packFile, lexiconRelease, inscriptionsRelease) {
  if (/^fixture\.wpk$/i.test(packFile)) {
    return "word-index-fixture.json";
  }
  const lexPart = safeSlug(lexiconRelease ?? "unknown");
  const insPart = inscriptionsRelease ? `--${safeSlug(inscriptionsRelease)}` : "--none";
  return `word-index-${lexPart}${insPart}.json`;
}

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

  const { entries, queries } = walkWordIndex((query, limit) => {
    const res = core.search({ query, mode: "headword", limit, typos: false });
    if (!res.ok) {
      throw new Error(`search("${query}") failed (${res.error.code}): ${res.error.message}`);
    }
    return res.result;
  }, expectedCount);

  const payload = {
    format: 1,
    lexiconRelease,
    inscriptionsRelease,
    count: entries.length,
    fields: ["id", "lemma", "pos", "class", "gloss", "attested"],
    entries: entries.map((e) => [e.id, e.lemma, e.pos, e.class, e.gloss, e.attested]),
  };

  const json = JSON.stringify(payload);
  const outName = wordIndexFileName(packMeta.file, lexiconRelease, inscriptionsRelease);
  const outPath = path.join(packsDir, outName);

  for (const name of fs.readdirSync(packsDir)) {
    if (/^word-index.*\.json$/i.test(name) && name !== outName) {
      fs.unlinkSync(path.join(packsDir, name));
    }
  }
  writeAtomic(outPath, json);

  const updatedMeta = { ...packMeta, wordIndex: outName };
  writeAtomic(metaPath, JSON.stringify(updatedMeta, null, 2) + "\n");

  const elapsedMs = Math.round(performance.now() - t0);
  const rawBytes = Buffer.byteLength(json, "utf8");
  const gzBytes = zlib.gzipSync(json).length;
  console.log(
    `Wrote public/packs/${outName}: ${entries.length} entries (${queries} queries, ${elapsedMs} ms, ${(rawBytes / 1024).toFixed(1)} KB raw, ${(gzBytes / 1024).toFixed(1)} KB gzip)`,
  );
  console.log(
    `Releases: lexicon=${lexiconRelease ?? "none"}, inscriptions=${inscriptionsRelease ?? "none"}`,
  );
} finally {
  core.free();
}
