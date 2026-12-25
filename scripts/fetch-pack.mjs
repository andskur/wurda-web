#!/usr/bin/env node
// Downloads the published signed lexicon and inscriptions data release assets,
// verifies them in-memory using the built wasm bindings' verifyRelease function
// plus binary magic header checks, saves the packs, manifests, and .minisig
// files under non-colliding versioned names into public/packs/, and refuses to
// write anything on failure.
//
// Before a signed release of Old Norse, Gothic or Old English exists, pass
// `--non-pack <path>`, `--got-pack <path>` or `--ang-pack <path>` (or set
// `WURDA_NON_PREVIEW_PACK`, `WURDA_GOT_PREVIEW_PACK` or `WURDA_ANG_PREVIEW_PACK`) to
// attach an unsigned preview `.wpk` under `optionalPacks` (accepted only when built with
// `WURDA_FIXTURE_BUILD=1`). `--ang-finds-pack <path>` (`WURDA_ANG_FINDS_PREVIEW_PACK`) does the
// same for the inscriptions pack of the Old English finds.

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

const OPTIONAL_DICTIONARIES = [
  { language: "non", label: "Old Norse", release: config.oldNorseDataRelease },
  { language: "got", label: "Gothic", release: config.gothicDataRelease },
  { language: "ang", label: "Old English", release: config.oldEnglishDataRelease },
];

function previewPackPath(language) {
  const flag = process.argv.indexOf(`--${language}-pack`);
  return (
    (flag > 0 && process.argv[flag + 1]) ||
    process.env[`WURDA_${language.toUpperCase().replaceAll("-", "_")}_PREVIEW_PACK`] ||
    null
  );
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
if (config.oldEnglishInscriptionsRelease) {
  inscriptionsReleases.push({
    corpus: "old-english",
    label: "Old English finds",
    release: await fetchAndVerify(
      "Inscriptions (Old English finds)",
      config.oldEnglishInscriptionsRelease,
      INSCRIPTIONS_MAGIC,
    ),
  });
}
const optionalReleases = [];
for (const dictionary of OPTIONAL_DICTIONARIES) {
  const signed = dictionary.release
    ? await fetchAndVerify(dictionary.label, dictionary.release, LEXICON_MAGIC)
    : null;
  optionalReleases.push({ ...dictionary, signed });
}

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

const findsPath = previewPackPath("ang-finds");
if (findsPath && !config.oldEnglishInscriptionsRelease) {
  const absPath = path.resolve(rootDir, findsPath);
  const bytes = new Uint8Array(fs.readFileSync(absPath));
  if (!hasMagic(bytes, INSCRIPTIONS_MAGIC)) {
    console.error(`${absPath} is not an inscriptions pack.`);
    process.exit(1);
  }
  const file = `preview-${path.basename(absPath)}`;
  writeAtomic(path.join(outDir, file), bytes);
  inscriptionsPacks.push({
    corpus: "old-english",
    label: "Old English finds",
    file,
    version: "preview",
    size: bytes.byteLength,
  });
  console.log(
    `Attached UNSIGNED Old English finds pack ${file} (${bytes.byteLength} bytes). Only WURDA_FIXTURE_BUILD=1 will open it.`,
  );
}

function attachPreview(language, label, packPath) {
  const absPath = path.resolve(rootDir, packPath);
  if (!fs.existsSync(absPath)) {
    console.error(`Missing ${label} preview pack at ${absPath}.`);
    process.exit(1);
  }
  const bytes = new Uint8Array(fs.readFileSync(absPath));
  const inspected = inspectOptionalPack(bytes, `${label} preview`);
  if (!inspected.languages.includes(language)) {
    console.error(
      `${label} preview pack ${absPath} does not declare language "${language}" (found ${inspected.languages.join(", ")}).`,
    );
    process.exit(1);
  }
  const base = path.basename(absPath);
  const destName = base.includes("preview") ? base : `preview-${base}`;
  writeAtomic(path.join(outDir, destName), bytes);
  console.log(
    `Attached UNSIGNED ${label} preview pack ${destName} (${inspected.version}, ${inspected.entryCount} entries, ${bytes.byteLength} bytes). Only WURDA_FIXTURE_BUILD=1 will open it.`,
  );
  return {
    language,
    file: destName,
    version: inspected.version,
    size: bytes.byteLength,
    entryCount: inspected.entryCount,
  };
}

const optionalPacks = {};
for (const { language, label, signed } of optionalReleases) {
  const previewPath = previewPackPath(language);
  if (signed) {
    saveReleaseAssets(outDir, signed);
    optionalPacks[language] = {
      language,
      file: signed.file,
      packSig: signed.packSigFile,
      manifest: signed.manifestFile,
      manifestSig: signed.manifestSigFile,
      version: signed.verification.data_version,
      size: signed.bytes.byteLength,
      entryCount: inspectOptionalPack(signed.bytes, label).entryCount,
    };
  } else if (previewPath) {
    optionalPacks[language] = attachPreview(language, label, previewPath);
  }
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
for (const { signed } of optionalReleases) {
  if (!signed) continue;
  console.log(
    `Verified and saved ${signed.file} + manifest + signatures (${signed.verification.data_version}, ${signed.bytes.byteLength} bytes, sha256 ${signed.verification.sha256})`,
  );
}
