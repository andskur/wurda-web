#!/usr/bin/env node
// Generates committed 1200x630 Open Graph preview PNGs under public/og/ for
// attested Proto-Germanic words and featured words and inscriptions.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { chromium } from "@playwright/test";
import { build as viteBuild } from "vite";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wurda-og-previews-"));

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
          generate: path.join(rootDir, "scripts/ogPreviews/generate.ts"),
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

  const modUrl = pathToFileURL(path.join(tmpDir, "generate.mjs")).href;
  const { generateOgPreviews } = await import(modUrl);
  await generateOgPreviews({ rootDir, chromium });
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
