import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  type DeployPackAsset,
  type DeployPackMeta,
  validateDeployPacksFromDir,
} from "../validateDeployPacks";

const tempDirs: string[] = [];

function touchAsset(packsDir: string, stem: string, extra?: Partial<DeployPackAsset>): DeployPackAsset {
  const asset: DeployPackAsset = {
    file: `${stem}.wpk`,
    packSig: `${stem}.wpk.minisig`,
    manifest: `${stem}-manifest.json`,
    manifestSig: `${stem}-manifest.json.minisig`,
    ...extra,
  };
  for (const name of [asset.file, asset.packSig, asset.manifest, asset.manifestSig]) {
    if (name) {
      fs.writeFileSync(path.join(packsDir, name), "ok", "utf8");
    }
  }
  return asset;
}

function makeDeployTree(mutateMeta?: (meta: DeployPackMeta, packsDir: string) => void): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "wurda-deploy-guard-"));
  tempDirs.push(root);
  const packsDir = path.join(root, "public/packs");
  fs.mkdirSync(packsDir, { recursive: true });

  const gemPro = touchAsset(packsDir, "gem-pro-2026.10.01-3");
  fs.writeFileSync(path.join(packsDir, "word-index-gem-pro.json"), "{}", "utf8");
  const ins = touchAsset(packsDir, "inscriptions-2026.12.20-1");
  const non = touchAsset(packsDir, "non-2026.12.25-3");
  fs.writeFileSync(path.join(packsDir, "word-index-non.json"), "{}", "utf8");
  const ogt = touchAsset(packsDir, "gmq-ogt-2026.12.25-3");
  const va = touchAsset(packsDir, "viking-age-2026.12.25-3", { corpus: "viking-age" });
  const got = touchAsset(packsDir, "gotland-medieval-2026.12.25-3", {
    corpus: "gotland-medieval",
  });
  const med = touchAsset(packsDir, "medieval-2026.12.25-3", { corpus: "medieval" });

  const meta: DeployPackMeta = {
    ...gemPro,
    wordIndex: "word-index-gem-pro.json",
    inscriptions: ins,
    optionalPacks: {
      non: {
        language: "non",
        ...non,
        wordIndex: "word-index-non.json",
        inscriptionsPacks: [va, got],
        deferredInscriptionsPacks: [med],
      },
      "gmq-ogt": {
        language: "gmq-ogt",
        companionOf: "non",
        ...ogt,
      },
    },
  };

  if (mutateMeta) {
    mutateMeta(meta, packsDir);
  }

  fs.writeFileSync(
    path.join(root, "wurda.config.json"),
    JSON.stringify({
      siteUrl: "https://app.wurda.net",
      inscriptionsRelease: { tag: "2026.12.20-1" },
      oldNorseDataRelease: {
        pack: non.file,
        packSig: non.packSig,
        manifest: non.manifest,
        manifestSig: non.manifestSig,
      },
    }),
    "utf8",
  );
  fs.writeFileSync(path.join(packsDir, "pack-meta.json"), JSON.stringify(meta), "utf8");
  return root;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("validateDeployPacksFromDir", () => {
  it("accepts a complete signed release layout", () => {
    const root = makeDeployTree();
    expect(() => validateDeployPacksFromDir(root, false)).not.toThrow();
  });

  it("refuses fixture builds", () => {
    const root = makeDeployTree();
    expect(() => validateDeployPacksFromDir(root, true)).toThrow(/WURDA_FIXTURE_BUILD=1/);
  });

  it("refuses a preview Old Norse pack", () => {
    const root = makeDeployTree((meta, packsDir) => {
      const prev = touchAsset(packsDir, "non-preview-2026.12.25-3");
      Object.assign(meta.optionalPacks!.non, prev);
    });
    expect(() => validateDeployPacksFromDir(root, false)).toThrow(/non-release/i);
  });

  it("refuses a preview Old Gutnish companion pack", () => {
    const root = makeDeployTree((meta, packsDir) => {
      const prev = touchAsset(packsDir, "gmq-ogt-preview-2026.12.25-3");
      Object.assign(meta.optionalPacks!["gmq-ogt"], prev);
    });
    expect(() => validateDeployPacksFromDir(root, false)).toThrow(/non-release/i);
  });

  it("refuses a preview Gotland pack in inscriptionsPacks", () => {
    const root = makeDeployTree((meta, packsDir) => {
      const prev = touchAsset(packsDir, "gotland-preview-2026.12.25-3", {
        corpus: "gotland-medieval",
      });
      meta.optionalPacks!.non.inscriptionsPacks!.push(prev);
    });
    expect(() => validateDeployPacksFromDir(root, false)).toThrow(/non-release/i);
  });

  it("refuses a preview deferred inscriptions pack", () => {
    const root = makeDeployTree((meta, packsDir) => {
      const prev = touchAsset(packsDir, "medieval-preview-2026.12.25-3", { corpus: "medieval" });
      meta.optionalPacks!.non.deferredInscriptionsPacks = [prev];
    });
    expect(() => validateDeployPacksFromDir(root, false)).toThrow(/non-release/i);
  });

  it("refuses an unsigned non-companion optional pack", () => {
    const root = makeDeployTree((meta) => {
      meta.optionalPacks!.extra = {
        language: "got",
        file: "got-preview.wpk",
      };
    });
    expect(() => validateDeployPacksFromDir(root, false)).toThrow(/signed assets/i);
  });

  it("refuses a preview pack inside another optional pack's deferredInscriptionsPacks", () => {
    const root = makeDeployTree((meta, packsDir) => {
      const extra = touchAsset(packsDir, "extra-2026.12.25-3");
      const prev = touchAsset(packsDir, "extra-deferred-preview-2026.12.25-3", { corpus: "extra" });
      meta.optionalPacks!.extra = {
        language: "extra",
        ...extra,
        deferredInscriptionsPacks: [prev],
      };
    });
    expect(() => validateDeployPacksFromDir(root, false)).toThrow(/non-release/i);
  });
});
