import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

function validateDeployPacks(fixtureBuild: boolean): void {
  if (fixtureBuild) {
    throw new Error("Refusing to create a deploy build with WURDA_FIXTURE_BUILD=1.");
  }
  const packsDir = path.join(rootDir, "public/packs");
  const metaPath = path.join(packsDir, "pack-meta.json");
  if (!fs.existsSync(metaPath)) {
    throw new Error("Deploy build requires public/packs/pack-meta.json. Run npm run fetch-pack first.");
  }
  const config = JSON.parse(fs.readFileSync(path.join(rootDir, "wurda.config.json"), "utf8")) as {
    inscriptionsRelease?: unknown;
    oldNorseDataRelease?: {
      repo?: string;
      tag?: string;
      baseUrl?: string;
      manifest?: string;
      manifestSig?: string;
      pack?: string;
      packSig?: string;
    } | null;
  };
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
    file?: string;
    packSig?: string;
    manifest?: string;
    manifestSig?: string;
    wordIndex?: string;
    inscriptions?: {
      file?: string;
      packSig?: string;
      manifest?: string;
      manifestSig?: string;
    } | null;
    optionalPacks?: Record<
      string,
      {
        language?: string;
        companionOf?: string;
        file?: string;
        packSig?: string;
        manifest?: string;
        manifestSig?: string;
        wordIndex?: string;
        inscriptionsPacks?: Array<{
          corpus?: string;
          file?: string;
          packSig?: string;
          manifest?: string;
          manifestSig?: string;
        }>;
        deferredInscriptionsPacks?: Array<{
          corpus?: string;
          file?: string;
          packSig?: string;
          manifest?: string;
          manifestSig?: string;
        }>;
      }
    >;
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
  if (!meta.wordIndex || !fs.existsSync(path.join(packsDir, meta.wordIndex))) {
    throw new Error(
      "Deploy build requires a built wordIndex file referenced by public/packs/pack-meta.json. Run npm run build-index first.",
    );
  }
  if (/fixture/i.test(meta.wordIndex)) {
    throw new Error(`Deploy build refuses fixture word index "${meta.wordIndex}".`);
  }
  if (config.inscriptionsRelease || meta.inscriptions) {
    const ins = meta.inscriptions;
    if (!ins?.file || !ins.packSig || !ins.manifest || !ins.manifestSig) {
      throw new Error(
        "Deploy build requires signed inscriptions assets (file, packSig, manifest, manifestSig) in public/packs/pack-meta.json.",
      );
    }
    if (/fixture/i.test(ins.file)) {
      throw new Error(`Deploy build refuses fixture inscriptions pack "${ins.file}".`);
    }
    for (const name of [ins.file, ins.packSig, ins.manifest, ins.manifestSig]) {
      if (!fs.existsSync(path.join(packsDir, name))) {
        throw new Error(`Deploy build is missing required inscriptions asset: public/packs/${name}`);
      }
    }
  }
  const nonRel = config.oldNorseDataRelease;
  const nonMeta = meta.optionalPacks?.non;
  if (
    !nonRel ||
    !nonRel.pack ||
    !nonRel.packSig ||
    !nonRel.manifest ||
    !nonRel.manifestSig ||
    !nonMeta ||
    !nonMeta.file ||
    !nonMeta.packSig ||
    !nonMeta.manifest ||
    !nonMeta.manifestSig
  ) {
    throw new Error(
      "Deploy build requires a signed and pinned Old Norse release in wurda.config.json and public/packs/pack-meta.json.",
    );
  }
  if (/fixture|preview/i.test(nonMeta.file)) {
    throw new Error(`Deploy build refuses non-release Old Norse pack "${nonMeta.file}".`);
  }
  for (const name of [nonMeta.file, nonMeta.packSig, nonMeta.manifest, nonMeta.manifestSig]) {
    if (!fs.existsSync(path.join(packsDir, name))) {
      throw new Error(`Deploy build is missing required Old Norse pack asset: public/packs/${name}`);
    }
  }
  for (const [name, companion] of Object.entries(meta.optionalPacks ?? {})) {
    if (!companion.companionOf) continue;
    const files = [companion.file, companion.packSig, companion.manifest, companion.manifestSig];
    if (files.some((f) => !f || /fixture|preview/i.test(f))) {
      throw new Error(`Deploy build refuses the pack "${name}", because it is not a signed release.`);
    }
    for (const f of files) {
      if (!fs.existsSync(path.join(packsDir, f!))) {
        throw new Error(`Deploy build is missing required pack asset: public/packs/${f}`);
      }
    }
  }
  if (!nonMeta.wordIndex || !fs.existsSync(path.join(packsDir, nonMeta.wordIndex))) {
    throw new Error(
      "Deploy build requires a built Old Norse wordIndex file referenced by public/packs/pack-meta.json.",
    );
  }
  if (/fixture|preview/i.test(nonMeta.wordIndex)) {
    throw new Error(`Deploy build refuses non-release Old Norse word index "${nonMeta.wordIndex}".`);
  }
  for (const ins of [
    ...(nonMeta.inscriptionsPacks ?? []),
    ...(nonMeta.deferredInscriptionsPacks ?? []),
  ]) {
    if (!ins.file || !ins.packSig || !ins.manifest || !ins.manifestSig) {
      throw new Error(
        `Deploy build requires signed assets (file, packSig, manifest, manifestSig) for Old Norse inscriptions pack "${ins.corpus ?? ins.file ?? "unknown"}".`,
      );
    }
    if (/fixture|preview/i.test(ins.file)) {
      throw new Error(
        `Deploy build refuses non-release Old Norse inscriptions pack "${ins.file}".`,
      );
    }
    for (const name of [ins.file, ins.packSig, ins.manifest, ins.manifestSig]) {
      if (!fs.existsSync(path.join(packsDir, name))) {
        throw new Error(
          `Deploy build is missing required Old Norse inscriptions pack asset: public/packs/${name}`,
        );
      }
    }
  }
}

function loadSiteUrl(): string {
  const config = JSON.parse(fs.readFileSync(path.join(rootDir, "wurda.config.json"), "utf8")) as {
    siteUrl?: string;
  };
  const raw = config.siteUrl?.trim();
  if (!raw) {
    throw new Error("wurda.config.json must define siteUrl.");
  }
  return raw.replace(/\/+$/, "");
}

function htmlTransformPlugin(siteUrl: string, injectCsp: boolean) {
  return {
    name: "wurda-html-transform",
    transformIndexHtml(html: string) {
      const replaced = html.replaceAll("%WURDA_SITE_URL%", siteUrl);
      if (!injectCsp) {
        return replaced;
      }
      return {
        html: replaced,
        tags: [
          {
            tag: "meta",
            attrs: {
              "http-equiv": "Content-Security-Policy",
              content: PRODUCTION_CSP,
            },
            injectTo: "head-prepend" as const,
          },
        ],
      };
    },
  };
}

export default defineConfig(({ command }) => {
  const fixtureBuild = process.env.WURDA_FIXTURE_BUILD === "1";
  const deployBuild = process.env.WURDA_DEPLOY_BUILD === "1";
  const siteUrl = loadSiteUrl();

  if (deployBuild && fixtureBuild) {
    throw new Error("Refusing to create a deploy build with WURDA_FIXTURE_BUILD=1.");
  }
  if (deployBuild && command === "build") {
    validateDeployPacks(fixtureBuild);
  }

  return {
    plugins: [react(), htmlTransformPlugin(siteUrl, command === "build")],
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
