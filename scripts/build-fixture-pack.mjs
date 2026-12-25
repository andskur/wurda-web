#!/usr/bin/env node
// Builds deterministic fixture lexicon (Proto-Germanic and Old Norse) and
// inscriptions packs from WURDA_DIR (or .cache/wurda) into gitignored
// public/packs/ for CI and local fixture E2E runs.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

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
const outNonWpk = path.join(outDir, "fixture-non.wpk");
const outVikingWpk = path.join(outDir, "fixture-viking-age.wpk");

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

function buildNonFixture(destWpk) {
  const fixDir = path.join(rootDir, "scripts/fixtures/non");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wurda-web-non-fixture-"));
  try {
    const raw = fs.readFileSync(path.join(fixDir, "non-subset.jsonl"));
    const gzPath = path.join(tmpDir, "non-subset.jsonl.gz");
    fs.writeFileSync(gzPath, gzipSync(raw, { mtime: 0 }));

    const repoDir = path.join(tmpDir, "repo");
    fs.mkdirSync(path.join(repoDir, "config"), { recursive: true });
    fs.mkdirSync(path.join(repoDir, "ids"), { recursive: true });

    const zstPath = path.join(repoDir, "non-subset.jsonl.zst");
    const exOut = JSON.parse(
      execFileSync(
        cliBin,
        ["--json", "--lang", "non", "data", "extract", "--dump", gzPath, "--out", zstPath],
        { encoding: "utf8" },
      ),
    );
    const zstSha = exOut.result.extract_sha256;
    const contentSha = exOut.result.extract_content_sha256;

    const cfgRaw = fs.readFileSync(path.join(fixDir, "config/build.toml"), "utf8");
    const cfgPath = path.join(repoDir, "config/build.toml");
    const updatedCfg = cfgRaw
      .replace(/extract_sha256\s*=\s*"[^"]+"/, `extract_sha256 = "${zstSha}"`)
      .replace(/extract_content_sha256\s*=\s*"[^"]+"/, `extract_content_sha256 = "${contentSha}"`);
    fs.writeFileSync(cfgPath, updatedCfg, "utf8");

    const distDir = path.join(tmpDir, "dist");
    const buildOut = JSON.parse(
      execFileSync(
        cliBin,
        [
          "--json",
          "--lang",
          "non",
          "build",
          "lexicon",
          "--config",
          cfgPath,
          "--preview",
          "--data-version",
          "2026.12.24-1",
          "--build-date",
          "2026-12-24",
          "--out",
          distDir,
        ],
        { encoding: "utf8" },
      ),
    );
    fs.copyFileSync(buildOut.result.pack_path, destWpk);
    console.log(
      `Built fixture Old Norse pack: ${destWpk} (entries=${buildOut.result.entries}, forms=${buildOut.result.forms})`,
    );
    return {
      version: "2026.12.24-1",
      entryCount: buildOut.result.entries,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function buildVikingFixture(nonWpk, destWpk) {
  const fixDir = path.join(rootDir, "scripts/fixtures/viking-age");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wurda-web-viking-fixture-"));
  try {
    const buildOut = JSON.parse(
      execFileSync(
        cliBin,
        [
          "--json",
          "build",
          "inscriptions",
          "--corpus",
          fixDir,
          "--source-config",
          path.join(fixDir, "config/viking-age.json"),
          "--inscriptions-dir",
          "inscriptions-viking",
          "--lexicon",
          nonWpk,
          "--out",
          tmpDir,
          "--data-version",
          "2026.12.25-1",
          "--compress",
        ],
        { encoding: "utf8" },
      ),
    );
    fs.copyFileSync(buildOut.result.pack_path, destWpk);
    console.log(
      `Built fixture Viking Age inscriptions pack: ${destWpk} (inscriptions=${buildOut.result.inscriptions}, format=${buildOut.result.format})`,
    );
    return { version: "2026.12.25-1" };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const nonInfo = buildNonFixture(outNonWpk);
const vikingInfo = buildVikingFixture(outNonWpk, outVikingWpk);
const lexSize = fs.statSync(outWpk).size;
const insSize = fs.statSync(outInsWpk).size;
const nonSize = fs.statSync(outNonWpk).size;
const vikingSize = fs.statSync(outVikingWpk).size;

// Fixture mode is controlled exclusively at build time via WURDA_FIXTURE_BUILD=1,
// never by a field in pack-meta.json.
fs.writeFileSync(
  path.join(outDir, "pack-meta.json"),
  JSON.stringify(
    {
      file: "fixture.wpk",
      size: lexSize,
      inscriptions: {
        corpus: "scandinavia",
        label: "Scandinavia",
        file: "fixture-inscriptions.wpk",
        size: insSize,
      },
      optionalPacks: {
        non: {
          language: "non",
          file: "fixture-non.wpk",
          version: nonInfo.version,
          size: nonSize,
          entryCount: nonInfo.entryCount,
          inscriptionsPacks: [
            {
              corpus: "viking-age",
              label: "Scandinavia (Viking Age)",
              file: "fixture-viking-age.wpk",
              version: vikingInfo.version,
              size: vikingSize,
            },
          ],
        },
      },
    },
    null,
    2,
  ) + "\n",
);
console.log("Wrote public/packs/pack-meta.json (fixture packs with inscriptions, Old Norse, and Viking Age).");
