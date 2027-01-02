import fs from "node:fs";
import path from "node:path";

export interface DeployPackAsset {
  corpus?: string;
  file?: string;
  packSig?: string;
  manifest?: string;
  manifestSig?: string;
  sha256?: string;
}

export interface DeployOptionalPackMeta extends DeployPackAsset {
  language?: string;
  companionOf?: string;
  wordIndex?: string;
  inscriptionsPacks?: DeployPackAsset[];
  deferredInscriptionsPacks?: DeployPackAsset[];
}

export interface DeployPackMeta {
  file?: string;
  packSig?: string;
  manifest?: string;
  manifestSig?: string;
  wordIndex?: string;
  inscriptions?: DeployPackAsset | null;
  inscriptionsPacks?: DeployPackAsset[];
  runeLore?: DeployPackAsset | null;
  optionalPacks?: Record<string, DeployOptionalPackMeta>;
}

export interface DeployReleaseEntry {
  pack?: string;
  packSig?: string;
  manifest?: string;
  manifestSig?: string;
  sha256?: string;
}

export interface DeployConfig {
  inscriptionsRelease?: unknown;
  oldNorseDataRelease?: DeployReleaseEntry | null;
  oldGutnishDataRelease?: DeployReleaseEntry | null;
  gothicDataRelease?: DeployReleaseEntry | null;
  oldEnglishDataRelease?: DeployReleaseEntry | null;
  oldFrisianDataRelease?: DeployReleaseEntry | null;
  oldEnglishInscriptionsRelease?: DeployReleaseEntry | null;
  vikingInscriptionsRelease?: DeployReleaseEntry | null;
  medievalInscriptionsRelease?: DeployReleaseEntry | null;
  gotlandInscriptionsRelease?: DeployReleaseEntry | null;
  runeLoreRelease?: DeployReleaseEntry | null;
}

function assertSignedReleaseEntry(
  label: string,
  entry: DeployReleaseEntry | null | undefined,
): void {
  if (!entry || !entry.pack || !entry.packSig || !entry.manifest || !entry.manifestSig) {
    throw new Error(
      `Deploy build requires a signed and pinned ${label} release in wurda.config.json.`,
    );
  }
  for (const name of [entry.pack, entry.packSig, entry.manifest, entry.manifestSig]) {
    if (/fixture|preview/i.test(name)) {
      throw new Error(`Deploy build refuses non-release ${label} asset "${name}".`);
    }
  }
}

function assertSignedPackAsset(
  packsDir: string,
  label: string,
  asset: DeployPackAsset | null | undefined,
): void {
  if (!asset || !asset.file || !asset.packSig || !asset.manifest || !asset.manifestSig) {
    throw new Error(
      `Deploy build requires signed assets (file, packSig, manifest, manifestSig) for ${label}.`,
    );
  }
  const files = [asset.file, asset.packSig, asset.manifest, asset.manifestSig];
  for (const name of files) {
    if (/fixture|preview/i.test(name)) {
      throw new Error(`Deploy build refuses non-release ${label} asset "${name}".`);
    }
    if (!fs.existsSync(path.join(packsDir, name))) {
      throw new Error(`Deploy build is missing required ${label} asset: public/packs/${name}`);
    }
  }
}

/** Checks the signed release, pack and word index of a dictionary that downloads on demand. */
function assertSignedDictionary(
  label: string,
  release: DeployReleaseEntry | null | undefined,
  meta: DeployPackMeta,
  language: string,
  packsDir: string,
): DeployOptionalPackMeta {
  assertSignedReleaseEntry(label, release);
  const packMeta = meta.optionalPacks?.[language];
  if (!packMeta) {
    throw new Error(
      `Deploy build requires a signed and pinned ${label} release in public/packs/pack-meta.json.`,
    );
  }
  assertSignedPackAsset(packsDir, `${label} dictionary pack`, packMeta);
  if (!packMeta.wordIndex || !fs.existsSync(path.join(packsDir, packMeta.wordIndex))) {
    throw new Error(
      `Deploy build requires a built ${label} wordIndex file referenced by public/packs/pack-meta.json.`,
    );
  }
  if (/fixture|preview/i.test(packMeta.wordIndex)) {
    throw new Error(`Deploy build refuses non-release ${label} word index "${packMeta.wordIndex}".`);
  }
  return packMeta;
}

function findNonInscriptionPack(
  nonMeta: DeployOptionalPackMeta,
  corpus: string,
): DeployPackAsset | undefined {
  return [
    ...(nonMeta.inscriptionsPacks ?? []),
    ...(nonMeta.deferredInscriptionsPacks ?? []),
  ].find((ins) => ins.corpus === corpus);
}

export function validateDeployPacksFromDir(rootDir: string, fixtureBuild: boolean): void {
  if (fixtureBuild) {
    throw new Error("Refusing to create a deploy build with WURDA_FIXTURE_BUILD=1.");
  }
  const packsDir = path.join(rootDir, "public/packs");
  const metaPath = path.join(packsDir, "pack-meta.json");
  if (!fs.existsSync(metaPath)) {
    throw new Error(
      "Deploy build requires public/packs/pack-meta.json. Run npm run fetch-pack first.",
    );
  }
  const config = JSON.parse(
    fs.readFileSync(path.join(rootDir, "wurda.config.json"), "utf8"),
  ) as DeployConfig;
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as DeployPackMeta;

  assertSignedPackAsset(packsDir, "primary lexicon pack", meta);

  if (!meta.wordIndex || !fs.existsSync(path.join(packsDir, meta.wordIndex))) {
    throw new Error(
      "Deploy build requires a built wordIndex file referenced by public/packs/pack-meta.json. Run npm run build-index first.",
    );
  }
  if (/fixture|preview/i.test(meta.wordIndex)) {
    throw new Error(`Deploy build refuses non-release word index "${meta.wordIndex}".`);
  }

  if (config.inscriptionsRelease || meta.inscriptions) {
    assertSignedPackAsset(packsDir, "inscriptions pack", meta.inscriptions);
  }
  for (const ins of meta.inscriptionsPacks ?? []) {
    assertSignedPackAsset(
      packsDir,
      `inscriptions pack "${ins.corpus ?? ins.file ?? "unknown"}"`,
      ins,
    );
  }

  const nonMeta = assertSignedDictionary("Old Norse", config.oldNorseDataRelease, meta, "non", packsDir);
  assertSignedDictionary("Gothic", config.gothicDataRelease, meta, "got", packsDir);
  assertSignedDictionary("Old English", config.oldEnglishDataRelease, meta, "ang", packsDir);
  assertSignedDictionary("Old Frisian", config.oldFrisianDataRelease, meta, "ofs", packsDir);
  assertSignedReleaseEntry("Old English inscriptions", config.oldEnglishInscriptionsRelease);
  if (!meta.inscriptionsPacks?.some((ins) => ins.corpus === "old-english")) {
    throw new Error(
      'Deploy build requires a signed and pinned Old English inscriptions pack ("old-english") in public/packs/pack-meta.json.',
    );
  }

  if (config.runeLoreRelease) {
    assertSignedReleaseEntry("rune-lore", config.runeLoreRelease);
    if (!config.runeLoreRelease.sha256 || !/^[0-9a-f]{64}$/.test(config.runeLoreRelease.sha256)) {
      throw new Error(
        "Deploy build requires a 64-character lowercase hex sha256 pin for runeLoreRelease in wurda.config.json.",
      );
    }
    if (!meta.runeLore) {
      throw new Error(
        "Deploy build requires a signed and pinned rune-lore pack in public/packs/pack-meta.json.",
      );
    }
    assertSignedPackAsset(packsDir, "rune-lore pack", meta.runeLore);
    if (meta.runeLore.sha256 !== config.runeLoreRelease.sha256) {
      throw new Error(
        `Deploy build rune-lore sha256 mismatch: pack-meta has "${meta.runeLore.sha256 ?? ""}", expected "${config.runeLoreRelease.sha256}".`,
      );
    }
  }

  assertSignedReleaseEntry("Old Gutnish", config.oldGutnishDataRelease);
  const ogtMeta = meta.optionalPacks?.["gmq-ogt"];
  if (!ogtMeta) {
    throw new Error(
      "Deploy build requires a signed and pinned Old Gutnish release in public/packs/pack-meta.json.",
    );
  }
  assertSignedPackAsset(packsDir, "Old Gutnish pack", ogtMeta);

  const requiredInscriptions: ReadonlyArray<{
    label: string;
    corpus: string;
    release: DeployReleaseEntry | null | undefined;
  }> = [
    {
      label: "Viking Age inscriptions",
      corpus: "viking-age",
      release: config.vikingInscriptionsRelease,
    },
    {
      label: "medieval inscriptions",
      corpus: "medieval",
      release: config.medievalInscriptionsRelease,
    },
    {
      label: "Gotland medieval inscriptions",
      corpus: "gotland-medieval",
      release: config.gotlandInscriptionsRelease,
    },
  ];
  for (const req of requiredInscriptions) {
    assertSignedReleaseEntry(req.label, req.release);
    const insMeta = findNonInscriptionPack(nonMeta, req.corpus);
    if (!insMeta) {
      throw new Error(
        `Deploy build requires a signed and pinned ${req.label} pack ("${req.corpus}") in public/packs/pack-meta.json.`,
      );
    }
    assertSignedPackAsset(packsDir, `${req.label} pack`, insMeta);
  }

  // Validate EVERY entry in optionalPacks (primary optional packs, companion packs
  // such as Old Gutnish, and every entry of inscriptionsPacks and deferredInscriptionsPacks).
  for (const [key, opt] of Object.entries(meta.optionalPacks ?? {})) {
    assertSignedPackAsset(packsDir, `optional pack "${key}"`, opt);
    if (opt.wordIndex !== undefined) {
      if (!opt.wordIndex || /fixture|preview/i.test(opt.wordIndex)) {
        throw new Error(
          `Deploy build refuses non-release word index "${opt.wordIndex}" for optional pack "${key}".`,
        );
      }
      if (!fs.existsSync(path.join(packsDir, opt.wordIndex))) {
        throw new Error(
          `Deploy build is missing required word index for optional pack "${key}": public/packs/${opt.wordIndex}`,
        );
      }
    }
    for (const ins of opt.inscriptionsPacks ?? []) {
      assertSignedPackAsset(
        packsDir,
        `optional pack "${key}" inscriptions pack "${ins.corpus ?? ins.file ?? "unknown"}"`,
        ins,
      );
    }
    for (const ins of opt.deferredInscriptionsPacks ?? []) {
      assertSignedPackAsset(
        packsDir,
        `optional pack "${key}" deferred inscriptions pack "${ins.corpus ?? ins.file ?? "unknown"}"`,
        ins,
      );
    }
  }
}
