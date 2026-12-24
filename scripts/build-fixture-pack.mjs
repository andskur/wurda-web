#!/usr/bin/env node
// Builds the deterministic fixture lexicon and inscriptions packs from WURDA_DIR
// (or .cache/wurda) into gitignored public/packs/ for CI and local fixture E2E runs.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wurdaDir = process.env.WURDA_DIR
  ? path.resolve(rootDir, process.env.WURDA_DIR)
  : path.join(rootDir, ".cache/wurda");

if (!fs.existsSync(path.join(wurdaDir, "wasm/tests/build-fixture.mjs"))) {
  console.error(`Missing wurda checkout at ${wurdaDir}; run \`npm run wasm\` first.`);
  process.exit(1);
}

const cliName = process.platform === "win32" ? "wurda.exe" : "wurda";
const cliBin = path.join(wurdaDir, "target/release", cliName);
if (!fs.existsSync(cliBin)) {
  execFileSync(
    "cargo",
    [
      "build",
      "--manifest-path",
      path.join(wurdaDir, "Cargo.toml"),
      "--target-dir",
      path.join(wurdaDir, "target"),
      "--locked",
      "--release",
      "--features",
      "authoring",
      "--bin",
      "wurda",
    ],
    { stdio: "inherit" },
  );
}

const outDir = path.join(rootDir, "public/packs");
fs.mkdirSync(outDir, { recursive: true });
const outWpk = path.join(outDir, "fixture.wpk");
const outInsWpk = path.join(outDir, "fixture-inscriptions.wpk");
const outV20Wpk = path.join(outDir, "fixture-v20.wpk");
execFileSync(
  process.execPath,
  [
    path.join(wurdaDir, "wasm/tests/build-fixture.mjs"),
    cliBin,
    outWpk,
    "--with-inscriptions",
    outInsWpk,
  ],
  { stdio: "inherit" },
);
execFileSync(
  process.execPath,
  [path.join(wurdaDir, "wasm/tests/build-fixture.mjs"), cliBin, outV20Wpk],
  { stdio: "inherit" },
);
const lexSize = fs.statSync(outWpk).size;
const insSize = fs.statSync(outInsWpk).size;
// Fixture mode is controlled exclusively at build time via WURDA_FIXTURE_BUILD=1,
// never by a field in pack-meta.json.
fs.writeFileSync(
  path.join(outDir, "pack-meta.json"),
  JSON.stringify(
    {
      file: "fixture.wpk",
      size: lexSize,
      inscriptions: {
        file: "fixture-inscriptions.wpk",
        size: insSize,
      },
    },
    null,
    2,
  ) + "\n",
);
console.log("Wrote public/packs/pack-meta.json (fixture packs with inscriptions).");
