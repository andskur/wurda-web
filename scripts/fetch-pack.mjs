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
// with `WURDA_FIXTURE_BUILD=1`). `--ogt-pack <path>` or
// `WURDA_OGT_PREVIEW_PACK=<path>` attaches the words from Gotland (Old Gutnish)
// beside it in the same way. `--viking-pack <path>`
// (`WURDA_VIKING_PREVIEW_PACK`) and `--gotland-pack <path>`
// (`WURDA_GOTLAND_PREVIEW_PACK`) attach the Viking Age inscriptions and
// Gotland's medieval ones, which are also downloaded only with Old Norse. `--got-pack
// <path>` (`WURDA_GOT_PREVIEW_PACK`) attaches the Gothic dictionary and `--ang-pack <path>`
// (`WURDA_ANG_PREVIEW_PACK`) the Old English one. `--ang-finds-pack <path>`
// (`WURDA_ANG_FINDS_PREVIEW_PACK`) attaches the inscriptions of the Old English finds, which
// load with the other inscriptions. `--ofs-pack <path>` (`WURDA_OFS_PREVIEW_PACK`) attaches the
// Old Frisian dictionary.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(fs.readFileSync(path.join(rootDir, "wurda.config.json"), "utf8"));

const LEXICON_MAGIC = Buffer.from("WURDAPK\0", "ascii");
const INSCRIPTIONS_MAGIC = Buffer.from("WURDAIP\0", "ascii");
const RUNE_LORE_MAGIC = Buffer.from("WURDARL\0", "ascii");

const nodePkg = path.join(rootDir, "src/wasm/pkg/nodejs/wurda_wasm.js");
if (!fs.existsSync(nodePkg)) {
  console.error("Missing src/wasm/pkg/nodejs/wurda_wasm.js; run `npm run wasm` first.");
  process.exit(1);
}

const { openWithLore, verifyPack, verifyRelease, Wurda } = require(nodePkg);
const decoder = new TextDecoder("utf-8", { fatal: true });

const PREVIEW_FLAGS = {
  "--non-pack": "WURDA_NON_PREVIEW_PACK",
  "--ogt-pack": "WURDA_OGT_PREVIEW_PACK",
  "--viking-pack": "WURDA_VIKING_PREVIEW_PACK",
  "--medieval-pack": "WURDA_MEDIEVAL_PREVIEW_PACK",
  "--gotland-pack": "WURDA_GOTLAND_PREVIEW_PACK",
  "--got-pack": "WURDA_GOT_PREVIEW_PACK",
  "--ang-pack": "WURDA_ANG_PREVIEW_PACK",
  "--ang-finds-pack": "WURDA_ANG_FINDS_PREVIEW_PACK",
  "--ofs-pack": "WURDA_OFS_PREVIEW_PACK",
  "--rune-lore-pack": "WURDA_RUNE_LORE_PREVIEW_PACK",
};

/** Paths of preview packs by flag, from the command line or the environment. */
function parseCliArgs(argv) {
  const paths = Object.fromEntries(
    Object.entries(PREVIEW_FLAGS).map(([flag, env]) => [flag, process.env[env] || null]),
  );
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] in paths && argv[i + 1]) {
      paths[argv[i]] = argv[i + 1];
      i += 1;
    }
  }
  return paths;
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

function validateRuneLoreManifest(manifestBytes, expectedFile, expectedVersion, expectedSize, expectedSha256) {
  let manifest;
  try {
    manifest = JSON.parse(decoder.decode(manifestBytes));
  } catch (err) {
    throw new Error(`Rune-lore manifest is not valid JSON: ${err instanceof Error ? err.message : String(err)}`, {
      cause: err,
    });
  }
  if (!manifest || typeof manifest !== "object") {
    throw new Error("Rune-lore manifest must be a JSON object.");
  }
  if (manifest.format_version !== 1) {
    throw new Error(`Unsupported rune-lore manifest format_version: ${String(manifest.format_version)}`);
  }
  if (manifest.pack_type !== "rune-lore") {
    throw new Error(`Unexpected rune-lore manifest pack_type: ${String(manifest.pack_type)}`);
  }
  if (manifest.data_version !== expectedVersion) {
    throw new Error(`Rune-lore manifest data_version "${String(manifest.data_version)}" does not match expected "${expectedVersion}".`);
  }
  if (manifest.file !== expectedFile) {
    throw new Error(`Rune-lore manifest file "${String(manifest.file)}" does not match expected "${expectedFile}".`);
  }
  if (manifest.size_bytes !== expectedSize) {
    throw new Error(`Rune-lore manifest size_bytes ${String(manifest.size_bytes)} does not match pack size ${expectedSize}.`);
  }
  if (typeof manifest.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(manifest.sha256)) {
    throw new Error("Rune-lore manifest sha256 is missing or malformed.");
  }
  if (manifest.sha256 !== expectedSha256) {
    throw new Error(`Rune-lore manifest sha256 "${manifest.sha256}" does not match pack sha256 "${expectedSha256}".`);
  }
  return manifest;
}

async function fetchAndVerifyRuneLore(release) {
  if (!release.manifest || !release.manifestSig || !release.packSig) {
    console.error("Rune-lore release config must specify manifest, manifestSig, and packSig.");
    console.error("Refusing to write pack to disk.");
    process.exit(1);
  }
  if (typeof release.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(release.sha256)) {
    console.error("Rune-lore release config must specify a 64-character lowercase hex sha256 pin.");
    console.error("Refusing to write pack to disk.");
    process.exit(1);
  }

  const [packBytes, packSigBytes, manifestBytes, manifestSigBytes] = await Promise.all([
    downloadBytes(release.baseUrl, release.pack),
    downloadBytes(release.baseUrl, release.packSig),
    downloadBytes(release.baseUrl, release.manifest),
    downloadBytes(release.baseUrl, release.manifestSig),
  ]);

  if (!hasMagic(packBytes, RUNE_LORE_MAGIC)) {
    console.error(`Rune-lore pack ${release.pack} has unexpected binary magic header.`);
    console.error("Refusing to write pack to disk.");
    process.exit(1);
  }

  const manifestSig = decoder.decode(manifestSigBytes);
  const manifestVerification = verifyPack(manifestBytes, manifestSig);
  if (!manifestVerification.ok) {
    console.error(
      `Rune-lore manifest signature verification FAILED (${manifestVerification.error.code}): ${manifestVerification.error.message}`,
    );
    console.error("Refusing to write pack to disk.");
    process.exit(1);
  }

  const packSig = decoder.decode(packSigBytes);
  const verification = verifyPack(packBytes, packSig);
  if (!verification.ok) {
    console.error(
      `Rune-lore release verification FAILED (${verification.error.code}): ${verification.error.message}`,
    );
    console.error("Refusing to write pack to disk.");
    process.exit(1);
  }

  if (verification.result.sha256 !== release.sha256) {
    console.error(
      `Rune-lore pack sha256 mismatch: got ${verification.result.sha256}, pinned ${release.sha256}.`,
    );
    console.error("Refusing to write pack to disk.");
    process.exit(1);
  }

  let manifest;
  try {
    manifest = validateRuneLoreManifest(
      manifestBytes,
      release.pack,
      release.tag,
      packBytes.byteLength,
      verification.result.sha256,
    );
  } catch (err) {
    console.error(`Rune-lore manifest check FAILED: ${err instanceof Error ? err.message : String(err)}`);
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
    version: manifest.data_version,
    sha256: verification.result.sha256,
    verification: verification.result,
  };
}

function saveReleaseAssets(outDir, rel) {
  writeAtomic(path.join(outDir, rel.file), rel.bytes);
  writeAtomic(path.join(outDir, rel.packSigFile), rel.packSigBytes);
  if (rel.manifestBytes && rel.manifestFile) {
    writeAtomic(path.join(outDir, rel.manifestFile), rel.manifestBytes);
  }
  if (rel.manifestSigBytes && rel.manifestSigFile) {
    writeAtomic(path.join(outDir, rel.manifestSigFile), rel.manifestSigBytes);
  }
}

/** Opens a pack and returns what pack-meta.json says about it. */
function inspectOptionalPack(bytes, label, kind) {
  const isInscriptions = kind === "inscriptions";
  if (!hasMagic(bytes, isInscriptions ? INSCRIPTIONS_MAGIC : LEXICON_MAGIC)) {
    throw new Error(`${label} pack has unexpected binary magic header.`);
  }
  const core = isInscriptions
    ? Wurda.withInscriptionsPacks([lexicon.bytes], [bytes])
    : new Wurda([bytes]);
  try {
    const infoEnv = core.info();
    if (!infoEnv.ok) {
      throw new Error(`${label} pack failed to open (${infoEnv.error.code}): ${infoEnv.error.message}`);
    }
    const pack = isInscriptions
      ? infoEnv.result.inscriptions_packs?.[0]
      : infoEnv.result.packs[0];
    if (!pack) {
      throw new Error(`${label} pack contained no metadata.`);
    }
    return {
      version: pack.data_version,
      entryCount: isInscriptions ? pack.counts.inscriptions : pack.counts.entries,
      holds: isInscriptions ? [pack.corpus_id] : pack.languages,
    };
  } finally {
    core.free();
  }
}

const previewPaths = parseCliArgs(process.argv.slice(2));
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
const optionalLanguages = [
  { language: "non", label: "Old Norse", release: config.oldNorseDataRelease, preview: previewPaths["--non-pack"] },
  {
    language: "gmq-ogt",
    label: "Old Gutnish",
    companionOf: "non",
    release: config.oldGutnishDataRelease,
    preview: previewPaths["--ogt-pack"],
  },
  {
    language: "viking-age",
    label: "Viking Age Scandinavia",
    kind: "inscriptions",
    release: config.vikingInscriptionsRelease,
    preview: previewPaths["--viking-pack"],
  },
  {
    language: "medieval",
    label: "Medieval Scandinavia and North Atlantic",
    kind: "inscriptions",
    deferred: true,
    release: config.medievalInscriptionsRelease,
    preview: previewPaths["--medieval-pack"],
  },
  {
    language: "gotland-medieval",
    label: "Gotland (Middle Ages)",
    kind: "inscriptions",
    deferred: true,
    release: config.gotlandInscriptionsRelease,
    preview: previewPaths["--gotland-pack"],
  },
  { language: "got", label: "Gothic", release: config.gothicDataRelease, preview: previewPaths["--got-pack"] },
  {
    language: "ang",
    label: "Old English",
    release: config.oldEnglishDataRelease,
    preview: previewPaths["--ang-pack"],
  },
  {
    language: "ofs",
    label: "Old Frisian",
    release: config.oldFrisianDataRelease,
    preview: previewPaths["--ofs-pack"],
  },
];
for (const opt of optionalLanguages) {
  const magic = opt.kind === "inscriptions" ? INSCRIPTIONS_MAGIC : LEXICON_MAGIC;
  opt.signed = opt.release ? await fetchAndVerify(opt.label, opt.release, magic) : null;
}
const runeLoreSigned =
  config.runeLoreRelease && !previewPaths["--rune-lore-pack"]
    ? await fetchAndVerifyRuneLore(config.runeLoreRelease)
    : null;

const outDir = path.join(rootDir, "public/packs");
fs.mkdirSync(outDir, { recursive: true });
saveReleaseAssets(outDir, lexicon);
for (const entry of inscriptionsReleases) {
  saveReleaseAssets(outDir, entry.release);
}

let runeLoreMeta = null;
const runeLorePreviewPath = previewPaths["--rune-lore-pack"];
if (runeLorePreviewPath) {
  const absPath = path.resolve(rootDir, runeLorePreviewPath);
  if (!fs.existsSync(absPath)) {
    console.error(`Missing rune-lore preview pack at ${absPath}.`);
    process.exit(1);
  }
  const bytes = new Uint8Array(fs.readFileSync(absPath));
  if (!hasMagic(bytes, RUNE_LORE_MAGIC)) {
    console.error(`${absPath} is not a rune-lore pack.`);
    process.exit(1);
  }
  const core = openWithLore([lexicon.bytes], [], bytes);
  let rlVersion;
  try {
    const infoEnv = core.info();
    if (!infoEnv.ok) {
      throw new Error(`Rune-lore preview failed to open (${infoEnv.error.code}): ${infoEnv.error.message}`);
    }
    rlVersion = infoEnv.result.rune_lore_pack?.data_version ?? "preview";
  } finally {
    core.free();
  }
  const file = path.basename(absPath).includes("preview")
    ? path.basename(absPath)
    : `preview-${path.basename(absPath)}`;
  writeAtomic(path.join(outDir, file), bytes);
  runeLoreMeta = { file, version: rlVersion, size: bytes.byteLength };
  console.log(
    `Attached UNSIGNED rune-lore preview pack ${file} (${rlVersion}, ${bytes.byteLength} bytes). Only WURDA_FIXTURE_BUILD=1 will open it.`,
  );
} else if (runeLoreSigned) {
  const core = openWithLore([lexicon.bytes], [], runeLoreSigned.bytes);
  let rlVersion;
  try {
    const infoEnv = core.info();
    if (!infoEnv.ok) {
      throw new Error(`Rune-lore pack failed to open (${infoEnv.error.code}): ${infoEnv.error.message}`);
    }
    rlVersion = infoEnv.result.rune_lore_pack?.data_version;
    if (rlVersion !== runeLoreSigned.version) {
      throw new Error(
        `Rune-lore pack internal data_version "${String(rlVersion)}" does not match manifest data_version "${runeLoreSigned.version}".`,
      );
    }
  } finally {
    core.free();
  }
  saveReleaseAssets(outDir, runeLoreSigned);
  runeLoreMeta = {
    file: runeLoreSigned.file,
    packSig: runeLoreSigned.packSigFile,
    manifest: runeLoreSigned.manifestFile,
    manifestSig: runeLoreSigned.manifestSigFile,
    version: rlVersion,
    size: runeLoreSigned.bytes.byteLength,
    sha256: runeLoreSigned.sha256,
  };
}

const inscriptionsPacks = inscriptionsReleases.map(({ corpus, label, release }) => {
  const inspected = inspectOptionalPack(release.bytes, label, "inscriptions");
  return {
    corpus,
    label,
    file: release.file,
    packSig: release.packSigFile,
    manifest: release.manifestFile,
    manifestSig: release.manifestSigFile,
    version: release.verification.data_version,
    size: release.bytes.byteLength,
    inscriptionCount: inspected.entryCount,
  };
});

const findsPath = previewPaths["--ang-finds-pack"];
if (findsPath && !config.oldEnglishInscriptionsRelease) {
  const absPath = path.resolve(rootDir, findsPath);
  const bytes = new Uint8Array(fs.readFileSync(absPath));
  if (!hasMagic(bytes, INSCRIPTIONS_MAGIC)) {
    console.error(`${absPath} is not an inscriptions pack.`);
    process.exit(1);
  }
  const inspectedFinds = inspectOptionalPack(bytes, "Old English finds preview", "inscriptions");
  const file = `preview-${path.basename(absPath)}`;
  writeAtomic(path.join(outDir, file), bytes);
  inscriptionsPacks.push({
    corpus: "old-english",
    label: "Old English finds",
    file,
    version: "preview",
    size: bytes.byteLength,
    inscriptionCount: inspectedFinds.entryCount,
  });
  console.log(
    `Attached UNSIGNED Old English finds pack ${file} (${bytes.byteLength} bytes). Only WURDA_FIXTURE_BUILD=1 will open it.`,
  );
}

const optionalPacks = {};
/**
 * Adds a pack to pack-meta.json. Inscriptions are listed under Old Norse and load with it, or
 * right after it when they are deferred.
 */
function addOptionalPack({ language, label, companionOf, kind, deferred }, meta, entryCount) {
  if (kind !== "inscriptions") {
    optionalPacks[language] = {
      language,
      ...(companionOf ? { companionOf } : {}),
      ...meta,
      entryCount,
    };
    return;
  }
  if (!optionalPacks.non) {
    console.error(`Cannot attach the ${label} inscriptions without an Old Norse lexicon pack (--non-pack).`);
    process.exit(1);
  }
  const list = deferred ? "deferredInscriptionsPacks" : "inscriptionsPacks";
  (optionalPacks.non[list] ??= []).push({
    corpus: language,
    label,
    ...meta,
    inscriptionCount: entryCount,
  });
}

for (const opt of optionalLanguages) {
  const { language, label, kind, signed, preview } = opt;
  if (signed) {
    saveReleaseAssets(outDir, signed);
    const inspected = inspectOptionalPack(signed.bytes, label, kind);
    addOptionalPack(
      opt,
      {
        file: signed.file,
        packSig: signed.packSigFile,
        manifest: signed.manifestFile,
        manifestSig: signed.manifestSigFile,
        version: signed.verification.data_version,
        size: signed.bytes.byteLength,
      },
      inspected.entryCount,
    );
  } else if (preview) {
    const absPath = path.resolve(rootDir, preview);
    if (!fs.existsSync(absPath)) {
      console.error(`Missing ${label} preview pack at ${absPath}.`);
      process.exit(1);
    }
    const bytes = new Uint8Array(fs.readFileSync(absPath));
    const inspected = inspectOptionalPack(bytes, `${label} preview`, kind);
    if (!inspected.holds.includes(language)) {
      console.error(
        `${label} preview pack ${absPath} does not hold "${language}" (found ${inspected.holds.join(", ")}).`,
      );
      process.exit(1);
    }
    const destName = path.basename(absPath).includes("preview")
      ? path.basename(absPath)
      : `preview-${path.basename(absPath)}`;
    writeAtomic(path.join(outDir, destName), bytes);
    addOptionalPack(
      opt,
      { file: destName, version: inspected.version, size: bytes.byteLength },
      inspected.entryCount,
    );
    console.log(
      `Attached UNSIGNED ${label} preview pack ${destName} (${inspected.version}, ${inspected.entryCount} entries, ${bytes.byteLength} bytes). Only WURDA_FIXTURE_BUILD=1 will open it.`,
    );
  }
}

const allInscriptionsPacks = [
  ...inscriptionsPacks,
  ...Object.values(optionalPacks).flatMap((opt) => [
    ...(opt.inscriptionsPacks ?? []),
    ...(opt.deferredInscriptionsPacks ?? []),
  ]),
];
const totalInscriptions = allInscriptionsPacks.reduce(
  (sum, pack) => sum + (pack.inscriptionCount ?? 0),
  0,
);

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
  totalInscriptions,
  ...(runeLoreMeta ? { runeLore: runeLoreMeta } : {}),
  ...(Object.keys(optionalPacks).length > 0 ? { optionalPacks } : {}),
};
writeAtomic(path.join(outDir, "pack-meta.json"), JSON.stringify(meta, null, 2) + "\n");

console.log(
  `Verified and saved ${lexicon.file} + manifest + signatures (${lexicon.verification.data_version}, ${lexicon.bytes.byteLength} bytes, sha256 ${lexicon.verification.sha256})`,
);
if (runeLoreSigned) {
  console.log(
    `Verified and saved ${runeLoreSigned.file} + signature (${runeLoreMeta.version}, ${runeLoreSigned.bytes.byteLength} bytes, sha256 ${runeLoreSigned.verification.sha256})`,
  );
}
for (const { label, release } of inscriptionsReleases) {
  console.log(
    `Verified and saved ${release.file} [${label}] + manifest + signatures (${release.verification.data_version}, ${release.bytes.byteLength} bytes, sha256 ${release.verification.sha256})`,
  );
}
for (const { signed } of optionalLanguages) {
  if (!signed) continue;
  console.log(
    `Verified and saved ${signed.file} + manifest + signatures (${signed.verification.data_version}, ${signed.bytes.byteLength} bytes, sha256 ${signed.verification.sha256})`,
  );
}
