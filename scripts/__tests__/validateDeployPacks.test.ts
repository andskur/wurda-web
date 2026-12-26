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

function makeDeployTree(
  mutateMeta?: (meta: DeployPackMeta, packsDir: string) => void,
  mutateConfig?: (config: Record<string, unknown>) => void,
): string {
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
  const gothic = touchAsset(packsDir, "got-2026.12.26-1");
  fs.writeFileSync(path.join(packsDir, "word-index-got.json"), "{}", "utf8");
  const oldEnglish = touchAsset(packsDir, "ang-2026.12.26-1");
  fs.writeFileSync(path.join(packsDir, "word-index-ang.json"), "{}", "utf8");
  const oldFrisian = touchAsset(packsDir, "ofs-2026.12.26-1");
  fs.writeFileSync(path.join(packsDir, "word-index-ofs.json"), "{}", "utf8");
  const oldEnglishFinds = touchAsset(packsDir, "old-english-2026.12.26-1", {
    corpus: "old-english",
  });
  const med = touchAsset(packsDir, "medieval-2026.12.25-3", { corpus: "medieval" });

  const meta: DeployPackMeta = {
    ...gemPro,
    wordIndex: "word-index-gem-pro.json",
    inscriptions: ins,
    inscriptionsPacks: [{ ...oldEnglishFinds }],
    optionalPacks: {
      non: {
        language: "non",
        ...non,
        wordIndex: "word-index-non.json",
        inscriptionsPacks: [{ ...va }, { ...got }],
        deferredInscriptionsPacks: [{ ...med }],
      },
      "gmq-ogt": {
        language: "gmq-ogt",
        companionOf: "non",
        ...ogt,
      },
      got: { language: "got", ...gothic, wordIndex: "word-index-got.json" },
      ang: { language: "ang", ...oldEnglish, wordIndex: "word-index-ang.json" },
      ofs: { language: "ofs", ...oldFrisian, wordIndex: "word-index-ofs.json" },
    },
  };

  if (mutateMeta) {
    mutateMeta(meta, packsDir);
  }

  const config: Record<string, unknown> = {
    siteUrl: "https://app.wurda.net",
    inscriptionsRelease: { tag: "2026.12.20-1" },
    oldNorseDataRelease: {
      pack: non.file,
      packSig: non.packSig,
      manifest: non.manifest,
      manifestSig: non.manifestSig,
    },
    oldGutnishDataRelease: {
      pack: ogt.file,
      packSig: ogt.packSig,
      manifest: ogt.manifest,
      manifestSig: ogt.manifestSig,
    },
    gothicDataRelease: {
      pack: gothic.file,
      packSig: gothic.packSig,
      manifest: gothic.manifest,
      manifestSig: gothic.manifestSig,
    },
    oldEnglishDataRelease: {
      pack: oldEnglish.file,
      packSig: oldEnglish.packSig,
      manifest: oldEnglish.manifest,
      manifestSig: oldEnglish.manifestSig,
    },
    oldFrisianDataRelease: {
      pack: oldFrisian.file,
      packSig: oldFrisian.packSig,
      manifest: oldFrisian.manifest,
      manifestSig: oldFrisian.manifestSig,
    },
    oldEnglishInscriptionsRelease: {
      pack: oldEnglishFinds.file,
      packSig: oldEnglishFinds.packSig,
      manifest: oldEnglishFinds.manifest,
      manifestSig: oldEnglishFinds.manifestSig,
    },
    vikingInscriptionsRelease: {
      pack: va.file,
      packSig: va.packSig,
      manifest: va.manifest,
      manifestSig: va.manifestSig,
    },
    medievalInscriptionsRelease: {
      pack: med.file,
      packSig: med.packSig,
      manifest: med.manifest,
      manifestSig: med.manifestSig,
    },
    gotlandInscriptionsRelease: {
      pack: got.file,
      packSig: got.packSig,
      manifest: got.manifest,
      manifestSig: got.manifestSig,
    },
  };

  if (mutateConfig) {
    mutateConfig(config);
  }

  fs.writeFileSync(path.join(root, "wurda.config.json"), JSON.stringify(config), "utf8");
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

  for (const [label, configKey, removeFromMeta] of [
    [
      "Old Norse",
      "oldNorseDataRelease",
      (meta: DeployPackMeta) => {
        delete meta.optionalPacks!.non;
      },
    ],
    [
      "Old Gutnish",
      "oldGutnishDataRelease",
      (meta: DeployPackMeta) => {
        delete meta.optionalPacks!["gmq-ogt"];
      },
    ],
    [
      "Gothic",
      "gothicDataRelease",
      (meta: DeployPackMeta) => {
        delete meta.optionalPacks!.got;
      },
    ],
    [
      "Old English",
      "oldEnglishDataRelease",
      (meta: DeployPackMeta) => {
        delete meta.optionalPacks!.ang;
      },
    ],
    [
      "Old Frisian",
      "oldFrisianDataRelease",
      (meta: DeployPackMeta) => {
        delete meta.optionalPacks!.ofs;
      },
    ],
    [
      "Old English inscriptions",
      "oldEnglishInscriptionsRelease",
      (meta: DeployPackMeta) => {
        meta.inscriptionsPacks = [];
      },
    ],
    [
      "Viking Age inscriptions",
      "vikingInscriptionsRelease",
      (meta: DeployPackMeta) => {
        meta.optionalPacks!.non.inscriptionsPacks = meta.optionalPacks!.non.inscriptionsPacks!.filter(
          (ins) => ins.corpus !== "viking-age",
        );
      },
    ],
    [
      "medieval inscriptions",
      "medievalInscriptionsRelease",
      (meta: DeployPackMeta) => {
        meta.optionalPacks!.non.deferredInscriptionsPacks =
          meta.optionalPacks!.non.deferredInscriptionsPacks!.filter(
            (ins) => ins.corpus !== "medieval",
          );
      },
    ],
    [
      "Gotland medieval inscriptions",
      "gotlandInscriptionsRelease",
      (meta: DeployPackMeta) => {
        meta.optionalPacks!.non.inscriptionsPacks = meta.optionalPacks!.non.inscriptionsPacks!.filter(
          (ins) => ins.corpus !== "gotland-medieval",
        );
      },
    ],
  ] as const) {
    it(`refuses missing ${label} config entry`, () => {
      const root = makeDeployTree(undefined, (cfg) => {
        cfg[configKey] = null;
      });
      expect(() => validateDeployPacksFromDir(root, false)).toThrow(/signed and pinned/i);
    });

    it(`refuses missing ${label} pack in pack-meta.json`, () => {
      const root = makeDeployTree((meta) => removeFromMeta(meta));
      expect(() => validateDeployPacksFromDir(root, false)).toThrow(/signed and pinned/i);
    });
  }

  for (const [label, makeUnsigned] of [
    [
      "Old Norse",
      (meta: DeployPackMeta) => {
        delete meta.optionalPacks!.non.packSig;
      },
    ],
    [
      "Old Gutnish",
      (meta: DeployPackMeta) => {
        delete meta.optionalPacks!["gmq-ogt"].packSig;
      },
    ],
    [
      "Gothic",
      (meta: DeployPackMeta) => {
        delete meta.optionalPacks!.got.packSig;
      },
    ],
    [
      "Old English",
      (meta: DeployPackMeta) => {
        delete meta.optionalPacks!.ang.packSig;
      },
    ],
    [
      "Old English inscriptions",
      (meta: DeployPackMeta) => {
        delete meta.inscriptionsPacks![0].packSig;
      },
    ],
    [
      "Viking Age inscriptions",
      (meta: DeployPackMeta) => {
        const va = meta.optionalPacks!.non.inscriptionsPacks!.find((p) => p.corpus === "viking-age")!;
        delete va.packSig;
      },
    ],
    [
      "medieval inscriptions",
      (meta: DeployPackMeta) => {
        const med = meta.optionalPacks!.non.deferredInscriptionsPacks!.find(
          (p) => p.corpus === "medieval",
        )!;
        delete med.packSig;
      },
    ],
    [
      "Gotland medieval inscriptions",
      (meta: DeployPackMeta) => {
        const got = meta.optionalPacks!.non.inscriptionsPacks!.find(
          (p) => p.corpus === "gotland-medieval",
        )!;
        delete got.packSig;
      },
    ],
  ] as const) {
    it(`refuses unsigned ${label} pack`, () => {
      const root = makeDeployTree(makeUnsigned);
      expect(() => validateDeployPacksFromDir(root, false)).toThrow(/signed assets/i);
    });
  }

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

  it("refuses a preview Gothic pack", () => {
    const root = makeDeployTree((meta, packsDir) => {
      const prev = touchAsset(packsDir, "got-preview-2026.12.26-1");
      Object.assign(meta.optionalPacks!.got, prev);
    });
    expect(() => validateDeployPacksFromDir(root, false)).toThrow(/non-release/i);
  });

  it("refuses a preview Viking Age pack", () => {
    const root = makeDeployTree((meta, packsDir) => {
      const prev = touchAsset(packsDir, "viking-age-preview-2026.12.25-3", {
        corpus: "viking-age",
      });
      meta.optionalPacks!.non.inscriptionsPacks = meta.optionalPacks!.non.inscriptionsPacks!.map(
        (p) => (p.corpus === "viking-age" ? prev : p),
      );
    });
    expect(() => validateDeployPacksFromDir(root, false)).toThrow(/non-release/i);
  });

  it("refuses a preview Gotland pack in inscriptionsPacks", () => {
    const root = makeDeployTree((meta, packsDir) => {
      const prev = touchAsset(packsDir, "gotland-preview-2026.12.25-3", {
        corpus: "gotland-medieval",
      });
      meta.optionalPacks!.non.inscriptionsPacks = meta.optionalPacks!.non.inscriptionsPacks!.map(
        (p) => (p.corpus === "gotland-medieval" ? prev : p),
      );
    });
    expect(() => validateDeployPacksFromDir(root, false)).toThrow(/non-release/i);
  });

  it("refuses a preview deferred medieval inscriptions pack", () => {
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
