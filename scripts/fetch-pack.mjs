#!/usr/bin/env node
// Downloads the published signed lexicon and inscriptions data release assets,
// verifies them in-memory using the built wasm bindings' verifyRelease function
// plus binary magic header checks, and refuses to write either pack on failure.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(fs.readFileSync(path.join(rootDir, "wurda.config.json"), "utf8"));

const LEXICON_MAGIC = Buffer.from("WURDAPK\0", "ascii");
const INSCRIPTIONS_MAGIC = Buffer.from("WURDAIP\0", "ascii");

const nodePkg = path.join(rootDir, "src/wasm/pkg/nodejs/wurda_wasm.js");
if (!fs.existsSync(nodePkg)) {
  console.error("Missing src/wasm/pkg/nodejs/wurda_wasm.js; run `npm run wasm` first.");
  process.exit(1);
}

const { verifyRelease } = require(nodePkg);
const decoder = new TextDecoder("utf-8", { fatal: true });

async function downloadBytes(baseUrl, filename) {
  const url = `${baseUrl}/${filename}`;
  console.log(`Downloading ${filename}...`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) {
    throw new Error(`Failed downloading ${url}: HTTP ${res.status} ${res.statusText}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

function hasMagic(bytes, expected) {
  if (bytes.length < expected.length) return false;
  for (let i = 0; i < expected.length; i += 1) {
    if (bytes[i] !== expected[i]) return false;
  }
  return true;
}

function writeAtomic(dest, data) {
  const tmp = `${dest}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, dest);
}

async function fetchAndVerify(label, release, expectedMagic) {
  const [manifestBytes, manifestSigBytes, packBytes, packSigBytes] = await Promise.all([
    downloadBytes(release.baseUrl, release.manifest),
    downloadBytes(release.baseUrl, release.manifestSig),
    downloadBytes(release.baseUrl, release.pack),
    downloadBytes(release.baseUrl, release.packSig),
  ]);

  if (!hasMagic(packBytes, expectedMagic)) {
    console.error(`${label} pack ${release.pack} has unexpected binary magic header.`);
    console.error("Refusing to write pack to disk.");
    process.exit(1);
  }

  const manifestSig = decoder.decode(manifestSigBytes);
  const packSig = decoder.decode(packSigBytes);
  const verification = verifyRelease(manifestBytes, manifestSig, packBytes, packSig);
  if (!verification.ok) {
    console.error(
      `${label} release verification FAILED (${verification.error.code}): ${verification.error.message}`,
    );
    console.error("Refusing to write pack to disk.");
    process.exit(1);
  }

  return { file: release.pack, bytes: packBytes, verification: verification.result };
}

const lexicon = await fetchAndVerify("Lexicon", config.dataRelease, LEXICON_MAGIC);
const inscriptions = config.inscriptionsRelease
  ? await fetchAndVerify("Inscriptions", config.inscriptionsRelease, INSCRIPTIONS_MAGIC)
  : null;

const outDir = path.join(rootDir, "public/packs");
fs.mkdirSync(outDir, { recursive: true });
writeAtomic(path.join(outDir, lexicon.file), lexicon.bytes);
if (inscriptions) {
  writeAtomic(path.join(outDir, inscriptions.file), inscriptions.bytes);
}

const meta = {
  file: lexicon.file,
  fixture: false,
  verification: lexicon.verification,
  inscriptions: inscriptions
    ? {
        file: inscriptions.file,
        verification: inscriptions.verification,
      }
    : null,
};
writeAtomic(path.join(outDir, "pack-meta.json"), JSON.stringify(meta, null, 2) + "\n");

console.log(
  `Verified and saved ${lexicon.file} (${lexicon.verification.data_version}, ${lexicon.verification.size} bytes, sha256 ${lexicon.verification.sha256})`,
);
if (inscriptions) {
  console.log(
    `Verified and saved ${inscriptions.file} (${inscriptions.verification.data_version}, ${inscriptions.verification.size} bytes, sha256 ${inscriptions.verification.sha256})`,
  );
}
