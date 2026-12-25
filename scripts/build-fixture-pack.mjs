#!/usr/bin/env node
// Builds deterministic fixture lexicon (Proto-Germanic, Old Norse and Old
// Frisian) and inscriptions packs from WURDA_DIR (or .cache/wurda) into gitignored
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

// Fixture packs of the optional dictionaries, from scripts/fixtures/<code>.
const OPTIONAL_FIXTURES = [
  { code: "non", label: "Old Norse", version: "2026.12.24-1", buildDate: "2026-12-24" },
  { code: "ofs", label: "Old Frisian", version: "2026.12.25-1", buildDate: "2026-12-25" },
];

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

function buildOptionalFixture({ code, label, version, buildDate }) {
  const destWpk = path.join(outDir, `fixture-${code}.wpk`);
  const fixDir = path.join(rootDir, "scripts/fixtures", code);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `wurda-web-${code}-fixture-`));
  try {
    const raw = fs.readFileSync(path.join(fixDir, `${code}-subset.jsonl`));
    const gzPath = path.join(tmpDir, `${code}-subset.jsonl.gz`);
    fs.writeFileSync(gzPath, gzipSync(raw, { mtime: 0 }));

    const repoDir = path.join(tmpDir, "repo");
    fs.mkdirSync(path.join(repoDir, "config"), { recursive: true });
    fs.mkdirSync(path.join(repoDir, "ids"), { recursive: true });
    for (const dir of ["data", "sources"]) {
      const from = path.join(fixDir, dir);
      if (fs.existsSync(from)) fs.cpSync(from, path.join(repoDir, dir), { recursive: true });
    }

    const zstPath = path.join(repoDir, `${code}-subset.jsonl.zst`);
    const exOut = JSON.parse(
      execFileSync(
        cliBin,
        ["--json", "--lang", code, "data", "extract", "--dump", gzPath, "--out", zstPath],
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
          code,
          "build",
          "lexicon",
          "--config",
          cfgPath,
          "--preview",
          "--data-version",
          version,
          "--build-date",
          buildDate,
          "--out",
          distDir,
        ],
        { encoding: "utf8" },
      ),
    );
    fs.copyFileSync(buildOut.result.pack_path, destWpk);
    console.log(
      `Built fixture ${label} pack: ${destWpk} (entries=${buildOut.result.entries}, forms=${buildOut.result.forms})`,
    );
    return {
      language: code,
      file: path.basename(destWpk),
      version,
      size: fs.statSync(destWpk).size,
      entryCount: buildOut.result.entries,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const optionalPacks = Object.fromEntries(
  OPTIONAL_FIXTURES.map((fixture) => [fixture.code, buildOptionalFixture(fixture)]),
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
      optionalPacks,
    },
    null,
    2,
  ) + "\n",
);
console.log("Wrote public/packs/pack-meta.json (fixture packs with inscriptions, Old Norse and Old Frisian).");
