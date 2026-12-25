import fs from "node:fs";
import path from "node:path";

export interface DeployPackAsset {
  corpus?: string;
  file?: string;
  packSig?: string;
  manifest?: string;
  manifestSig?: string;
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
  optionalPacks?: Record<string, DeployOptionalPackMeta>;
}

export interface DeployConfig {
  inscriptionsRelease?: unknown;
  oldNorseDataRelease?: {
    pack?: string;
    packSig?: string;
    manifest?: string;
    manifestSig?: string;
  } | null;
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

  const nonRel = config.oldNorseDataRelease;
  const nonMeta = meta.optionalPacks?.non;
  if (!nonRel || !nonRel.pack || !nonRel.packSig || !nonRel.manifest || !nonRel.manifestSig || !nonMeta) {
    throw new Error(
      "Deploy build requires a signed and pinned Old Norse release in wurda.config.json and public/packs/pack-meta.json.",
    );
  }
  if (!nonMeta.wordIndex || !fs.existsSync(path.join(packsDir, nonMeta.wordIndex))) {
    throw new Error(
      "Deploy build requires a built Old Norse wordIndex file referenced by public/packs/pack-meta.json.",
    );
  }
  if (/fixture|preview/i.test(nonMeta.wordIndex)) {
    throw new Error(
      `Deploy build refuses non-release Old Norse word index "${nonMeta.wordIndex}".`,
    );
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
