#!/usr/bin/env node
// Copies dist/index.html to dist/404.html (for dynamic deep links like /entry/*
// and /inscription/*) and to dist/<route>/index.html for every fixed route so
// GitHub Pages serves HTTP 200 on direct loads and reloads of fixed pages.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(rootDir, "dist");
const indexPath = path.join(distDir, "index.html");

if (!fs.existsSync(indexPath)) {
  console.error("Missing dist/index.html; run `vite build` first.");
  process.exit(1);
}

const FIXED_ROUTES = [
  "entry",
  "inscriptions",
  "name",
  "runes",
  "runes/read",
  "runes/alphabets",
  "verse",
  "metre",
  "saved",
  "compare",
  "draft",
  "about",
  "licences",
];

const indexHtml = fs.readFileSync(indexPath);
fs.writeFileSync(path.join(distDir, "404.html"), indexHtml);

for (const route of FIXED_ROUTES) {
  const dir = path.join(distDir, route);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), indexHtml);
}

// Without a photo collection, empty index files keep the pages free of 404 requests.
const photoIndex = path.join(distDir, "photos", "index.json");
if (!fs.existsSync(photoIndex)) {
  fs.mkdirSync(path.dirname(photoIndex), { recursive: true });
  const counts = { photos: 0, inscriptions_with_photos: 0, links: 0 };
  fs.writeFileSync(photoIndex, JSON.stringify({ version: "none", counts, shards: [] }));
}
const photoList = path.join(distDir, "photos", "list.json");
if (!fs.existsSync(photoList)) {
  fs.mkdirSync(path.dirname(photoList), { recursive: true });
  fs.writeFileSync(
    photoList,
    JSON.stringify({ version: "none", with_photo: [], with_thumb: [] }),
  );
}

// Without a points file, an empty meta file keeps pages free of 404 requests.
const mapMeta = path.join(distDir, "map", "meta.json");
if (!fs.existsSync(mapMeta)) {
  fs.mkdirSync(path.dirname(mapMeta), { recursive: true });
  fs.writeFileSync(
    mapMeta,
    JSON.stringify({ format_version: 1, version: "none", count: 0 }),
  );
}

console.log(
  `Wrote dist/404.html and ${FIXED_ROUTES.length} fixed-route index.html copies for GitHub Pages.`,
);
