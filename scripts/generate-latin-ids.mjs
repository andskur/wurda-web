#!/usr/bin/env node
// Regenerates scripts/data/latin-inscriptions.json from a wurda-inscriptions checkout.
// Reads `language` ("latin" or "mixed") from inscriptions-medieval/*.json because
// released .wpk packs do not currently serialize that field.
//
// Usage: node scripts/generate-latin-ids.mjs /path/to/wurda-inscriptions

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoDir = process.argv[2];
if (!repoDir) {
  console.error("Usage: node scripts/generate-latin-ids.mjs /path/to/wurda-inscriptions");
  process.exit(1);
}

const dirs = ["inscriptions", "inscriptions-viking", "inscriptions-medieval", "inscriptions-gotland"];
const ids = new Set();
for (const dir of dirs) {
  const full = path.join(repoDir, dir);
  if (!fs.existsSync(full)) continue;
  for (const name of fs.readdirSync(full)) {
    if (!name.endsWith(".json")) continue;
    const rec = JSON.parse(fs.readFileSync(path.join(full, name), "utf8"));
    const lang = String(rec.language ?? "").trim().toLowerCase();
    if (lang === "latin" || lang === "mixed") {
      ids.add(rec.id);
    }
  }
}

const sorted = Array.from(ids).sort();
const outPath = path.join(rootDir, "scripts", "data", "latin-inscriptions.json");
fs.writeFileSync(outPath, `${JSON.stringify(sorted, null, 2)}\n`, "utf8");
console.log(`Wrote ${sorted.length} Latin/mixed inscription IDs to ${outPath}`);
