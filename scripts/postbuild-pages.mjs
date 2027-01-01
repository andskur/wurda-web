#!/usr/bin/env node
// Post-build step run by `npm run build`:
// - Writes dist/404.html (no canonical link) and fixed route index.html pages
//   with per-page title, description, canonical link, and noindex where needed
// - When packs and wasm bindings are present, generates one HTML file per word
//   (dist/entry/<lang>/<slug>.html) and per inscription (dist/inscription/<id>.html),
//   plus robots.txt, sitemap.xml, and per-language/inscriptions/pages sitemaps
// - Enforces the 850 MB tar size safety limit for GitHub Pages

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { build as viteBuild } from "vite";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wurda-static-pages-"));

try {
  await viteBuild({
    configFile: false,
    logLevel: "error",
    root: rootDir,
    build: {
      outDir: tmpDir,
      emptyOutDir: true,
      target: "node22",
      ssr: true,
      minify: false,
      rollupOptions: {
        input: {
          build: path.join(rootDir, "scripts/staticPages/build.ts"),
          worker: path.join(rootDir, "scripts/staticPages/worker.ts"),
        },
        output: {
          format: "es",
          entryFileNames: "[name].mjs",
          chunkFileNames: "chunks/[name]-[hash].mjs",
        },
      },
    },
    ssr: {
      noExternal: ["@wurda/design"],
    },
  });

  const buildModuleUrl = pathToFileURL(path.join(tmpDir, "build.mjs")).href;
  const workerPath = path.join(tmpDir, "worker.mjs");
  const { generateStaticSite } = await import(buildModuleUrl);
  await generateStaticSite({ rootDir, workerPath });
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
