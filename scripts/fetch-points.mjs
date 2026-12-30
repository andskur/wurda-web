#!/usr/bin/env node
// Installs the inscription find-place points file into gitignored public/map/.
//
//   npm run fetch-points                  the release pinned in wurda.config.json
//   npm run fetch-points -- --from FILE   a points.json file on this machine
//
// The pinned file is checked against its byte size and SHA-256 in
// wurda.config.json. Nothing is installed when a check fails. Without a
// pinned release the app is built without the map switch.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FORMAT_VERSION = 1;
const ID_PATTERN = /^[a-z0-9-]+$/;

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function validatePointsBytes(bytes, expected = null) {
  if (expected !== null) {
    if (
      typeof expected.bytes !== "number" ||
      !Number.isInteger(expected.bytes) ||
      expected.bytes <= 0
    ) {
      throw new Error("Pinned pointsRelease must define a positive integer bytes value.");
    }
    if (typeof expected.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(expected.sha256)) {
      throw new Error("Pinned pointsRelease must define a 64-character lowercase hex sha256.");
    }
    if (bytes.length !== expected.bytes) {
      throw new Error(`Points file size mismatch: got ${bytes.length}, expected ${expected.bytes}.`);
    }
    const digest = sha256(bytes);
    if (digest !== expected.sha256) {
      throw new Error(`Points file SHA-256 mismatch: got ${digest}, expected ${expected.sha256}.`);
    }
  }
  const data = JSON.parse(bytes.toString("utf8"));
  if (!data || typeof data !== "object") {
    throw new Error("Points file must be a JSON object.");
  }
  if (data.format_version !== FORMAT_VERSION) {
    throw new Error(`Points format ${data.format_version} is not supported.`);
  }
  if (typeof data.version !== "string" || !data.version.trim()) {
    throw new Error("Points file must define a non-empty version string.");
  }
  if (!data.points || typeof data.points !== "object" || Array.isArray(data.points)) {
    throw new Error("Points file must define a points object.");
  }
  let count = 0;
  for (const [id, entry] of Object.entries(data.points)) {
    if (!ID_PATTERN.test(id)) {
      throw new Error(`Bad inscription id in points file: ${id}`);
    }
    if (!Array.isArray(entry) || entry.length !== 3) {
      throw new Error(`Bad point tuple for ${id}.`);
    }
    const [lat, lon, origin] = entry;
    if (
      typeof lat !== "number" ||
      typeof lon !== "number" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      throw new Error(`Out-of-range coordinates for ${id}.`);
    }
    if (origin !== 0 && origin !== 2 && origin !== 3) {
      throw new Error(`Bad origin code for ${id}: ${origin}`);
    }
    count += 1;
  }
  return { version: data.version, count };
}

function installBytes(bytes, outDir, expected = null) {
  const { version, count } = validatePointsBytes(bytes, expected);
  const tmpDir = `${outDir}.tmp.${process.pid}`;
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });
  try {
    const meta = { format_version: FORMAT_VERSION, version, count };
    const outlinePath = path.join(outDir, "outline.json");
    if (fs.existsSync(outlinePath)) {
      meta.outline_sha256 = sha256(fs.readFileSync(outlinePath)).slice(0, 12);
    }
    fs.writeFileSync(path.join(tmpDir, "points.json"), bytes);
    fs.writeFileSync(path.join(tmpDir, "meta.json"), JSON.stringify(meta));
    fs.mkdirSync(outDir, { recursive: true });
    fs.renameSync(path.join(tmpDir, "points.json"), path.join(outDir, "points.json"));
    fs.renameSync(path.join(tmpDir, "meta.json"), path.join(outDir, "meta.json"));
    console.log(`Checked and installed ${count} map points (${version}) into ${outDir}.`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function downloadPinned(release) {
  const url = `${release.baseUrl}/${release.file}`;
  console.log(`Downloading ${release.file}...`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) {
    throw new Error(`Failed downloading ${url}: HTTP ${res.status}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

export async function main(argv = process.argv.slice(2), options = {}) {
  const baseDir = options.rootDir ?? rootDir;
  const outDir = options.outDir ?? path.join(baseDir, "public/map");
  const fetchImpl = options.fetchImpl ?? fetch;

  let fromFile = null;
  if (argv.length === 2 && argv[0] === "--from") {
    fromFile = path.resolve(argv[1]);
  } else if (argv.length > 0) {
    throw new Error("Usage: node scripts/fetch-points.mjs [--from FILE]");
  }

  if (fromFile) {
    const bytes = fs.readFileSync(fromFile);
    installBytes(bytes, outDir, null);
    return;
  }

  const config = JSON.parse(fs.readFileSync(path.join(baseDir, "wurda.config.json"), "utf8"));
  const release = config.pointsRelease;
  if (!release) {
    console.log("No pointsRelease in wurda.config.json; the app will be built without the map.");
    return;
  }
  if (typeof release.baseUrl !== "string" || !release.baseUrl.trim()) {
    throw new Error("Pinned pointsRelease must define a non-empty baseUrl string.");
  }
  if (typeof release.file !== "string" || !release.file.trim()) {
    throw new Error("Pinned pointsRelease must define a non-empty file string.");
  }
  if (
    typeof release.bytes !== "number" ||
    !Number.isInteger(release.bytes) ||
    release.bytes <= 0
  ) {
    throw new Error("Pinned pointsRelease must define a positive integer bytes value.");
  }
  if (typeof release.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(release.sha256)) {
    throw new Error("Pinned pointsRelease must define a 64-character lowercase hex sha256.");
  }
  const bytes =
    fetchImpl === fetch
      ? await downloadPinned(release)
      : Buffer.from(
          await (async () => {
            const url = `${release.baseUrl}/${release.file}`;
            const res = await fetchImpl(url, { redirect: "follow" });
            if (!res.ok) throw new Error(`Failed downloading ${url}: HTTP ${res.status}`);
            return res.arrayBuffer();
          })(),
        );
  installBytes(bytes, outDir, { bytes: release.bytes, sha256: release.sha256 });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
