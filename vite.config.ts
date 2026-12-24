import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

function validateDeployPacks(fixtureBuild: boolean): void {
  if (fixtureBuild) {
    throw new Error("Refusing to create a deploy build with WURDA_FIXTURE_BUILD=1.");
  }
  const packsDir = path.join(rootDir, "public/packs");
  const metaPath = path.join(packsDir, "pack-meta.json");
  if (!fs.existsSync(metaPath)) {
    throw new Error("Deploy build requires public/packs/pack-meta.json. Run npm run fetch-pack first.");
  }
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
    file?: string;
    packSig?: string;
    manifest?: string;
    manifestSig?: string;
  };
  if (!meta.file || !meta.packSig || !meta.manifest || !meta.manifestSig) {
    throw new Error(
      "Deploy build requires signed lexicon assets (file, packSig, manifest, manifestSig) in public/packs/pack-meta.json.",
    );
  }
  if (/fixture/i.test(meta.file)) {
    throw new Error(`Deploy build refuses fixture pack "${meta.file}".`);
  }
  for (const name of [meta.file, meta.packSig, meta.manifest, meta.manifestSig]) {
    if (!fs.existsSync(path.join(packsDir, name))) {
      throw new Error(`Deploy build is missing required pack asset: public/packs/${name}`);
    }
  }
}

export default defineConfig(({ command }) => {
  const fixtureBuild = process.env.WURDA_FIXTURE_BUILD === "1";
  const deployBuild = process.env.WURDA_DEPLOY_BUILD === "1";

  if (deployBuild && fixtureBuild) {
    throw new Error("Refusing to create a deploy build with WURDA_FIXTURE_BUILD=1.");
  }
  if (deployBuild && command === "build") {
    validateDeployPacks(fixtureBuild);
  }

  return {
    plugins: [react()],
    define: {
      __WURDA_FIXTURE_BUILD__: JSON.stringify(fixtureBuild),
    },
    worker: {
      format: "es",
    },
    server: {
      port: 5173,
      strictPort: false,
    },
    preview: {
      port: 4173,
      strictPort: true,
    },
  };
});
