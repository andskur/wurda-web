#!/usr/bin/env node
// Downloads the published signed lexicon and inscriptions data release assets,
// verifies them in-memory using the built wasm bindings' verifyRelease function
// plus binary magic header checks, saves the packs, manifests, and .minisig
// files under non-colliding versioned names into public/packs/, and refuses to
// write anything on failure.
//
// For local Old Norse development before a signed Old Norse release exists,
// pass `--non-pack <path>` or set `WURDA_NON_PREVIEW_PACK=<path>` to attach an
// unsigned preview `.wpk` under `optionalPacks.non` (accepted only when built
// with `WURDA_FIXTURE_BUILD=1`).

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(fs.readFileSync(path.join(rootDir, "wurda.config.json"), "utf8"));

const LEXICON_MAGIC = Buffer.from("WURDAPK\0", "ascii");
const INSCRIPTIONS_MAGIC = Buffer.from("WURDAIP\0", "ascii");

const nodePkg = path.join(rootDir, "src/wasm/pkg/nodejs/wurda_wasm.js");
if (!fs.existsSync(nodePkg)) {
  console.error("Missing src/wasm/pkg/nodejs/wurda_wasm.js; run `npm run wasm` first.");
  process.exit(1);
}

const { verifyRelease, Wurda } = require(nodePkg);
const decoder = new TextDecoder("utf-8", { fatal: true });

function parseCliArgs(argv) {
  let nonPackPath = process.env.WURDA_NON_PREVIEW_PACK || null;
  let vikingPackPath = process.env.WURDA_VIKING_PREVIEW_PACK || null;
  let medievalPackPath = process.env.WURDA_MEDIEVAL_PREVIEW_PACK || null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--non-pack" && argv[i + 1]) {
      nonPackPath = argv[i + 1];
      i += 1;
    } else if (argv[i] === "--viking-pack" && argv[i + 1]) {
      vikingPackPath = argv[i + 1];
      i += 1;
    } else if (argv[i] === "--medieval-pack" && argv[i + 1]) {
      medievalPackPath = argv[i + 1];
      i += 1;
    }
  }
  return { nonPackPath, vikingPackPath, medievalPackPath };
}

async function downloadBytes(baseUrl, filename) {
  const url = `${baseUrl}/${filename}`;
  console.log(`Downloading ${filename}...`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) {
    throw new Error(`Failed downloading ${url}: HTTP ${res.status} ${res.statusText}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

function hasMagic(bytes, expected) {
  if (bytes.length < expected.length) return false;
  for (let i = 0; i < expected.length; i += 1) {
    if (bytes[i] !== expected[i]) return false;
  }
  return true;
}

function writeAtomic(dest, data) {
  const tmp = `${dest}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, dest);
}

function manifestFileNames(packFile) {
  const stem = packFile.replace(/\.wpk$/i, "");
  return {
    manifest: `${stem}.manifest.json`,
    manifestSig: `${stem}.manifest.json.minisig`,
  };
}

async function fetchAndVerify(label, release, expectedMagic) {
  const [manifestBytes, manifestSigBytes, packBytes, packSigBytes] = await Promise.all([
    downloadBytes(release.baseUrl, release.manifest),
    downloadBytes(release.baseUrl, release.manifestSig),
    downloadBytes(release.baseUrl, release.pack),
    downloadBytes(release.baseUrl, release.packSig),
  ]);

  if (!hasMagic(packBytes, expectedMagic)) {
    console.error(`${label} pack ${release.pack} has unexpected binary magic header.`);
    console.error("Refusing to write pack to disk.");
    process.exit(1);
  }

  const manifestSig = decoder.decode(manifestSigBytes);
  const packSig = decoder.decode(packSigBytes);
  const verification = verifyRelease(manifestBytes, manifestSig, packBytes, packSig);
  if (!verification.ok) {
    console.error(
      `${label} release verification FAILED (${verification.error.code}): ${verification.error.message}`,
    );
    console.error("Refusing to write pack to disk.");
    process.exit(1);
  }

  const manifestNames = manifestFileNames(release.pack);
  return {
    file: release.pack,
    packSigFile: release.packSig,
    manifestFile: manifestNames.manifest,
    manifestSigFile: manifestNames.manifestSig,
    bytes: packBytes,
    packSigBytes,
    manifestBytes,
    manifestSigBytes,
    verification: verification.result,
  };
}

function saveReleaseAssets(outDir, rel) {
  writeAtomic(path.join(outDir, rel.file), rel.bytes);
  writeAtomic(path.join(outDir, rel.packSigFile), rel.packSigBytes);
  writeAtomic(path.join(outDir, rel.manifestFile), rel.manifestBytes);
  writeAtomic(path.join(outDir, rel.manifestSigFile), rel.manifestSigBytes);
}

function inspectOptionalPack(bytes, label) {
  if (!hasMagic(bytes, LEXICON_MAGIC)) {
    throw new Error(`${label} pack has unexpected binary magic header.`);
  }
  const core = new Wurda([bytes]);
  try {
    const infoEnv = core.info();
    if (!infoEnv.ok) {
      throw new Error(`${label} pack failed to open (${infoEnv.error.code}): ${infoEnv.error.message}`);
    }
    const pack = infoEnv.result.packs[0];
    if (!pack) {
      throw new Error(`${label} pack contained no lexicon metadata.`);
    }
    return {
      version: pack.data_version,
      entryCount: pack.counts.entries,
      languages: pack.languages,
    };
  } finally {
    core.free();
  }
}

const { nonPackPath, vikingPackPath, medievalPackPath } = parseCliArgs(process.argv.slice(2));
const lexicon = await fetchAndVerify("Lexicon", config.dataRelease, LEXICON_MAGIC);
const inscriptionsReleases = [];
if (config.inscriptionsRelease) {
  inscriptionsReleases.push({
    corpus: "scandinavia",
    label: "Scandinavia",
    release: await fetchAndVerify(
      "Inscriptions (Scandinavia)",
      config.inscriptionsRelease,
      INSCRIPTIONS_MAGIC,
    ),
  });
}
if (config.continentalInscriptionsRelease) {
  inscriptionsReleases.push({
    corpus: "continental",
    label: "Germany and neighbours",
    release: await fetchAndVerify(
      "Inscriptions (Germany and neighbours)",
      config.continentalInscriptionsRelease,
      INSCRIPTIONS_MAGIC,
    ),
  });
}
const oldNorseSigned = config.oldNorseDataRelease
  ? await fetchAndVerify("Old Norse", config.oldNorseDataRelease, LEXICON_MAGIC)
  : null;

const outDir = path.join(rootDir, "public/packs");
fs.mkdirSync(outDir, { recursive: true });
saveReleaseAssets(outDir, lexicon);
for (const entry of inscriptionsReleases) {
  saveReleaseAssets(outDir, entry.release);
}

const inscriptionsPacks = inscriptionsReleases.map(({ corpus, label, release }) => ({
  corpus,
  label,
  file: release.file,
  packSig: release.packSigFile,
  manifest: release.manifestFile,
  manifestSig: release.manifestSigFile,
  version: release.verification.data_version,
  size: release.bytes.byteLength,
}));

const optionalPacks = {};
if (oldNorseSigned) {
  saveReleaseAssets(outDir, oldNorseSigned);
  const inspected = inspectOptionalPack(oldNorseSigned.bytes, "Old Norse");
  optionalPacks.non = {
    language: "non",
    file: oldNorseSigned.file,
    packSig: oldNorseSigned.packSigFile,
    manifest: oldNorseSigned.manifestFile,
    manifestSig: oldNorseSigned.manifestSigFile,
    version: oldNorseSigned.verification.data_version,
    size: oldNorseSigned.bytes.byteLength,
    entryCount: inspected.entryCount,
  };
} else if (nonPackPath) {
  const absPath = path.resolve(rootDir, nonPackPath);
  if (!fs.existsSync(absPath)) {
    console.error(`Missing Old Norse preview pack at ${absPath}.`);
    process.exit(1);
  }
  const nonBytes = new Uint8Array(fs.readFileSync(absPath));
  const inspected = inspectOptionalPack(nonBytes, "Old Norse preview");
  if (!inspected.languages.includes("non")) {
    console.error(
      `Old Norse preview pack ${absPath} does not declare language "non" (found ${inspected.languages.join(", ")}).`,
    );
    process.exit(1);
  }
  const destName = path.basename(absPath).includes("preview")
    ? path.basename(absPath)
    : `preview-${path.basename(absPath)}`;
  writeAtomic(path.join(outDir, destName), nonBytes);
  optionalPacks.non = {
    language: "non",
    file: destName,
    version: inspected.version,
    size: nonBytes.byteLength,
    entryCount: inspected.entryCount,
  };
  console.log(
    `Attached UNSIGNED Old Norse preview pack ${destName} (${inspected.version}, ${inspected.entryCount} entries, ${nonBytes.byteLength} bytes). Only WURDA_FIXTURE_BUILD=1 will open it.`,
  );
}

if (vikingPackPath) {
  if (!optionalPacks.non) {
    console.error("Cannot attach --viking-pack without an Old Norse lexicon pack (--non-pack).");
    process.exit(1);
  }
  const absViking = path.resolve(rootDir, vikingPackPath);
  if (!fs.existsSync(absViking)) {
    console.error(`Missing Viking Age inscriptions preview pack at ${absViking}.`);
    process.exit(1);
  }
  const vikingBytes = new Uint8Array(fs.readFileSync(absViking));
  if (!hasMagic(vikingBytes, INSCRIPTIONS_MAGIC)) {
    console.error(`Viking Age inscriptions pack ${absViking} has unexpected binary magic header.`);
    process.exit(1);
  }
  const destViking = path.basename(absViking).includes("preview")
    ? path.basename(absViking)
    : `preview-${path.basename(absViking)}`;
  writeAtomic(path.join(outDir, destViking), vikingBytes);
  optionalPacks.non.inscriptionsPacks = [
    {
      corpus: "viking-age",
      label: "Viking Age Scandinavia",
      file: destViking,
      size: vikingBytes.byteLength,
    },
  ];
  console.log(
    `Attached UNSIGNED Viking Age inscriptions preview pack ${destViking} (${vikingBytes.byteLength} bytes) under optionalPacks.non.inscriptionsPacks.`,
  );
}

if (medievalPackPath) {
  if (!optionalPacks.non) {
    console.error("Cannot attach --medieval-pack without an Old Norse lexicon pack (--non-pack).");
    process.exit(1);
  }
  const absMedieval = path.resolve(rootDir, medievalPackPath);
  if (!fs.existsSync(absMedieval)) {
    console.error(`Missing medieval inscriptions preview pack at ${absMedieval}.`);
    process.exit(1);
  }
  const medievalBytes = new Uint8Array(fs.readFileSync(absMedieval));
  if (!hasMagic(medievalBytes, INSCRIPTIONS_MAGIC)) {
    console.error(`Medieval inscriptions pack ${absMedieval} has unexpected binary magic header.`);
    process.exit(1);
  }
  const destMedieval = path.basename(absMedieval).includes("preview")
    ? path.basename(absMedieval)
    : `preview-${path.basename(absMedieval)}`;
  writeAtomic(path.join(outDir, destMedieval), medievalBytes);
  optionalPacks.non.deferredInscriptionsPacks = [
    {
      corpus: "medieval",
      label: "Medieval Scandinavia and North Atlantic",
      file: destMedieval,
      size: medievalBytes.byteLength,
    },
  ];
  console.log(
    `Attached UNSIGNED medieval inscriptions preview pack ${destMedieval} (${medievalBytes.byteLength} bytes) under optionalPacks.non.deferredInscriptionsPacks.`,
  );
}

// pack-meta.json lists versioned filenames and byte sizes only.
// Signature verification is always performed in the browser worker (unless
// explicitly built with WURDA_FIXTURE_BUILD=1 for offline fixture tests).
const meta = {
  file: lexicon.file,
  packSig: lexicon.packSigFile,
  manifest: lexicon.manifestFile,
  manifestSig: lexicon.manifestSigFile,
  version: lexicon.verification.data_version,
  size: lexicon.bytes.byteLength,
  inscriptions: inscriptionsPacks[0] ?? null,
  inscriptionsPacks,
  ...(Object.keys(optionalPacks).length > 0 ? { optionalPacks } : {}),
};
writeAtomic(path.join(outDir, "pack-meta.json"), JSON.stringify(meta, null, 2) + "\n");

console.log(
  `Verified and saved ${lexicon.file} + manifest + signatures (${lexicon.verification.data_version}, ${lexicon.bytes.byteLength} bytes, sha256 ${lexicon.verification.sha256})`,
);
for (const { label, release } of inscriptionsReleases) {
  console.log(
    `Verified and saved ${release.file} [${label}] + manifest + signatures (${release.verification.data_version}, ${release.bytes.byteLength} bytes, sha256 ${release.verification.sha256})`,
  );
}
if (oldNorseSigned) {
  console.log(
    `Verified and saved ${oldNorseSigned.file} + manifest + signatures (${oldNorseSigned.verification.data_version}, ${oldNorseSigned.bytes.byteLength} bytes, sha256 ${oldNorseSigned.verification.sha256})`,
  );
}
