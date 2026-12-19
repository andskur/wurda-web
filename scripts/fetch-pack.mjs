#!/usr/bin/env node
// Downloads the published signed data release assets, verifies them in-memory using
// the built wasm bindings' verifyRelease function, and refuses to write on failure.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(fs.readFileSync(path.join(rootDir, "wurda.config.json"), "utf8"));
const release = config.dataRelease;

const nodePkg = path.join(rootDir, "src/wasm/pkg/nodejs/wurda_wasm.js");
if (!fs.existsSync(nodePkg)) {
  console.error("Missing src/wasm/pkg/nodejs/wurda_wasm.js; run `npm run wasm` first.");
  process.exit(1);
}

async function downloadBytes(filename) {
  const url = `${release.baseUrl}/${filename}`;
  console.log(`Downloading ${filename}...`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) {
    throw new Error(`Failed downloading ${url}: HTTP ${res.status} ${res.statusText}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

function writeAtomic(dest, data) {
  const tmp = `${dest}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, dest);
}

const [manifestBytes, manifestSigBytes, packBytes, packSigBytes] = await Promise.all([
  downloadBytes(release.manifest),
  downloadBytes(release.manifestSig),
  downloadBytes(release.pack),
  downloadBytes(release.packSig),
]);

const decoder = new TextDecoder("utf-8", { fatal: true });
const manifestSig = decoder.decode(manifestSigBytes);
const packSig = decoder.decode(packSigBytes);

const { verifyRelease } = require(nodePkg);
const verification = verifyRelease(manifestBytes, manifestSig, packBytes, packSig);
if (!verification.ok) {
  console.error(
    `Release verification FAILED (${verification.error.code}): ${verification.error.message}`,
  );
  console.error("Refusing to write pack to disk.");
  process.exit(1);
}

const outDir = path.join(rootDir, "public/packs");
fs.mkdirSync(outDir, { recursive: true });
writeAtomic(path.join(outDir, release.pack), packBytes);
writeAtomic(
  path.join(outDir, "pack-meta.json"),
  JSON.stringify(
    {
      file: release.pack,
      fixture: false,
      verification: verification.result,
    },
    null,
    2,
  ) + "\n",
);

console.log(
  `Verified and saved ${release.pack} (${verification.result.data_version}, ${verification.result.size} bytes, sha256 ${verification.result.sha256})`,
);
