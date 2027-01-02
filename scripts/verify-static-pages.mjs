#!/usr/bin/env node
// Verifies generated static pages, sitemaps, robots.txt, internal links, and
// engine labels inside dist/. Run after `npm run build` with fixture or full packs.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { findOfsProtoMetaIssues } from "./staticPages/ofsCheck.mjs";

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(rootDir, "dist");
const packsDir = path.join(rootDir, "public", "packs");
const metaPath = path.join(packsDir, "pack-meta.json");
const nodePkg = path.join(rootDir, "src", "wasm", "pkg", "nodejs", "wurda_wasm.js");

const config = JSON.parse(fs.readFileSync(path.join(rootDir, "wurda.config.json"), "utf8"));
const siteUrl = config.siteUrl.replace(/\/+$/, "");

const FIXED_INDEXED = [
  "",
  "entry",
  "inscriptions",
  "name",
  "runes",
  "runes/read",
  "runes/alphabets",
  "poem",
  "verse",
  "metre",
  "about",
  "licences",
];
const FIXED_NOINDEX = ["saved", "compare", "draft"];

function fail(msg) {
  console.error(`VERIFY FAILED: ${msg}`);
  process.exit(1);
}

function assertExists(filePath, label) {
  if (!fs.existsSync(filePath)) {
    fail(`Missing ${label}: ${filePath}`);
  }
}

function resolveInternalHrefToFile(rawHref) {
  const withoutHash = rawHref.split("#")[0];
  const withoutQuery = withoutHash.split("?")[0];
  if (!withoutQuery || !withoutQuery.startsWith("/")) return true;

  let decoded;
  try {
    decoded = decodeURIComponent(withoutQuery);
  } catch {
    return false;
  }
  const normalized = path.posix.normalize(decoded);
  const rel = normalized.replace(/^\/+/, "");
  if (!rel) return fs.existsSync(path.join(distDir, "index.html"));

  const candidate = path.resolve(distDir, rel);
  if (!candidate.startsWith(`${distDir}${path.sep}`)) return false;

  if (fs.existsSync(candidate)) {
    const stat = fs.statSync(candidate);
    if (stat.isFile()) return true;
    if (stat.isDirectory() && fs.existsSync(path.join(candidate, "index.html"))) return true;
  }
  if (!withoutQuery.endsWith("/") && fs.existsSync(`${candidate}.html`)) {
    return true;
  }
  return false;
}

// 1. Check robots.txt
const robotsPath = path.join(distDir, "robots.txt");
assertExists(robotsPath, "robots.txt");
const robotsTxt = fs.readFileSync(robotsPath, "utf8");
if (!robotsTxt.includes("Allow: /") || !robotsTxt.includes(`Sitemap: ${siteUrl}/sitemap.xml`)) {
  fail("robots.txt missing Allow or Sitemap directive");
}

// 2. Check 404.html has NO canonical link
const notFoundPath = path.join(distDir, "404.html");
assertExists(notFoundPath, "404.html");
const notFoundHtml = fs.readFileSync(notFoundPath, "utf8");
if (/rel="canonical"/i.test(notFoundHtml)) {
  fail("404.html must not contain a canonical link");
}

// 3. Check fixed pages have distinct titles, descriptions, canonical URLs, and noindex flags
const seenTitles = new Set();
for (const route of [...FIXED_INDEXED, ...FIXED_NOINDEX]) {
  const filePath = route ? path.join(distDir, route, "index.html") : path.join(distDir, "index.html");
  assertExists(filePath, `fixed route /${route}`);
  const html = fs.readFileSync(filePath, "utf8");
  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
  if (!titleMatch) fail(`Fixed route /${route} missing <title>`);
  const title = titleMatch[1];
  if (seenTitles.has(title)) fail(`Duplicate title "${title}" on /${route}`);
  seenTitles.add(title);

  if (!/<meta\s+name="description"\s+content="[^"]+"/i.test(html)) {
    fail(`Fixed route /${route} missing meta description`);
  }
  const expectedCanonical = route ? `${siteUrl}/${route}/` : `${siteUrl}/`;
  if (!html.includes(`<link rel="canonical" href="${expectedCanonical}"`)) {
    fail(`Fixed route /${route} missing canonical ${expectedCanonical}`);
  }
  const hasNoindex = /<meta\s+name="robots"\s+content="noindex"/i.test(html);
  const shouldNoindex = FIXED_NOINDEX.includes(route);
  if (hasNoindex !== shouldNoindex) {
    fail(`Fixed route /${route} noindex=${hasNoindex}, expected ${shouldNoindex}`);
  }
}

// 4. Load pack metadata and word indexes
assertExists(metaPath, "pack-meta.json");
assertExists(nodePkg, "wurda_wasm.js");
const packMeta = JSON.parse(fs.readFileSync(metaPath, "utf8"));

const expectedByLang = new Map();
const indexFiles = new Set();
if (packMeta.wordIndex) indexFiles.add(packMeta.wordIndex);
for (const opt of Object.values(packMeta.optionalPacks ?? {})) {
  if (opt?.wordIndex) indexFiles.add(opt.wordIndex);
}
for (const idxFile of indexFiles) {
  const data = JSON.parse(fs.readFileSync(path.join(packsDir, idxFile), "utf8"));
  for (const row of data.entries) {
    const id = row[0];
    const lang = id.slice(0, id.indexOf("/"));
    expectedByLang.set(lang, (expectedByLang.get(lang) ?? 0) + 1);
  }
}

const actualByLang = new Map();
const entryRoot = path.join(distDir, "entry");
for (const ent of fs.readdirSync(entryRoot, { withFileTypes: true })) {
  if (!ent.isDirectory()) continue;
  const files = fs.readdirSync(path.join(entryRoot, ent.name)).filter((f) => f.endsWith(".html"));
  actualByLang.set(ent.name, files.length);
}

for (const [lang, expected] of expectedByLang.entries()) {
  const actual = actualByLang.get(lang) ?? 0;
  if (actual !== expected) {
    fail(`Entry count mismatch for ${lang}: actual ${actual}, expected ${expected}`);
  }
}
for (const [lang, actual] of actualByLang.entries()) {
  if (!expectedByLang.has(lang)) {
    fail(`Unexpected entry language directory dist/entry/${lang} (${actual} files)`);
  }
}

// 5. Count inscriptions against engine
const lexFiles = [
  packMeta.file,
  ...Object.values(packMeta.optionalPacks ?? {})
    .map((o) => o?.file)
    .filter(Boolean),
].filter((v, i, a) => a.indexOf(v) === i);
const insFiles = [
  ...(packMeta.inscriptionsPacks?.map((p) => p.file) ?? (packMeta.inscriptions?.file ? [packMeta.inscriptions.file] : [])),
  ...Object.values(packMeta.optionalPacks ?? {}).flatMap((o) => [
    ...(o?.inscriptionsPacks?.map((p) => p.file) ?? []),
    ...(o?.deferredInscriptionsPacks?.map((p) => p.file) ?? []),
  ]),
].filter((v, i, a) => v && a.indexOf(v) === i);

const { Wurda } = require(nodePkg);
const core = insFiles.length > 0
  ? Wurda.withInscriptionsPacks(
      lexFiles.map((f) => new Uint8Array(fs.readFileSync(path.join(packsDir, f)))),
      insFiles.map((f) => new Uint8Array(fs.readFileSync(path.join(packsDir, f)))),
    )
  : new Wurda(lexFiles.map((f) => new Uint8Array(fs.readFileSync(path.join(packsDir, f)))));

const insDir = path.join(distDir, "inscription");
const insHtmlFiles = fs.existsSync(insDir)
  ? fs.readdirSync(insDir).filter((f) => f.endsWith(".html"))
  : [];

let expectedInsCount = 0;
try {
  if (insFiles.length > 0) {
    const insEnv = core.inscriptions();
    if (!insEnv.ok) fail(`core.inscriptions() failed: ${insEnv.error.message}`);
    expectedInsCount = insEnv.result.inscriptions.length;
  }
  if (insHtmlFiles.length !== expectedInsCount) {
    fail(`Inscription count mismatch: actual ${insHtmlFiles.length}, expected ${expectedInsCount}`);
  }

  // 6. Verify sitemap.xml and every child sitemap
  const sitemapIndexPath = path.join(distDir, "sitemap.xml");
  assertExists(sitemapIndexPath, "sitemap.xml");
  const sitemapIndexXml = fs.readFileSync(sitemapIndexPath, "utf8");
  const childLocs = Array.from(sitemapIndexXml.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1]);
  if (childLocs.length === 0) fail("sitemap.xml contains no child sitemaps");

  let totalSitemapUrls = 0;
  for (const childLoc of childLocs) {
    if (!childLoc.startsWith(`${siteUrl}/`)) fail(`Unexpected sitemap loc: ${childLoc}`);
    const childFile = path.join(distDir, childLoc.slice(siteUrl.length + 1));
    assertExists(childFile, `child sitemap ${childLoc}`);
    const xml = fs.readFileSync(childFile, "utf8");
    const locs = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1]);
    if (locs.length > 50_000) fail(`${childFile} has ${locs.length} URLs (> 50,000 limit)`);
    for (const lastmodMatch of xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(lastmodMatch[1])) {
        fail(`Invalid lastmod "${lastmodMatch[1]}" in ${childFile}`);
      }
    }
    for (const loc of locs) {
      if (!loc.startsWith(`${siteUrl}/`)) fail(`Unexpected URL in sitemap: ${loc}`);
      const relPath = loc.slice(siteUrl.length);
      for (const noindexRoute of FIXED_NOINDEX) {
        if (relPath === `/${noindexRoute}` || relPath === `/${noindexRoute}/`) {
          fail(`noindex route ${relPath} appeared in ${childFile}`);
        }
      }
      if (!resolveInternalHrefToFile(relPath)) {
        fail(`Sitemap URL does not resolve to a file: ${loc}`);
      }
    }
    totalSitemapUrls += locs.length;
  }

  // 7. Scan every generated entry and inscription page: internal links, CSP-clean markup, and exact label match
  const hrefCache = new Map();
  let checkedPages = 0;
  let checkedLinks = 0;
  let brokenLinks = 0;
  const brokenSample = [];
  let inlineStyleViolations = 0;
  let labelMismatches = 0;
  const labelMismatchSample = [];
  let ofsProtoIssues = 0;
  const ofsProtoSample = [];

  function checkLinksAndStyles(html, fileLabel) {
    const bodyIdx = html.indexOf('<div id="root">');
    if (bodyIdx === -1) fail(`${fileLabel} missing <div id="root">`);
    const body = html.slice(bodyIdx);
    if (/\sstyle="/i.test(body) || /<style\b/i.test(html)) {
      inlineStyleViolations += 1;
    }
    for (const match of body.matchAll(/href="(\/[^"]*)"/g)) {
      const href = match[1].replaceAll("&amp;", "&");
      checkedLinks += 1;
      let ok = hrefCache.get(href);
      if (ok === undefined) {
        ok = resolveInternalHrefToFile(href);
        hrefCache.set(href, ok);
      }
      if (!ok) {
        brokenLinks += 1;
        if (brokenSample.length < 10) brokenSample.push(`${fileLabel} -> ${href}`);
      }
    }
  }

  for (const [lang] of actualByLang.entries()) {
    const langDir = path.join(entryRoot, lang);
    for (const fileName of fs.readdirSync(langDir)) {
      if (!fileName.endsWith(".html")) continue;
      const slug = fileName.slice(0, -".html".length);
      const id = `${lang}/${slug}`;
      const html = fs.readFileSync(path.join(langDir, fileName), "utf8");
      checkLinksAndStyles(html, `/entry/${id}`);

      const pillMatch = html.match(
        /<div class="entry-label-row">(?:<span class="pill-wrap">)?<span class="pill pill-(?:attested|reconstructed|mixed)">([^<]+)<\/span>/,
      );
      if (!pillMatch) fail(`Missing label pill on /entry/${id}`);
      const renderedLabel = pillMatch[1];

      const eEnv = core.entry({ id_or_lemma: id, with_runes: false });
      if (!eEnv.ok || !("found" in eEnv.result)) {
        fail(`Engine could not load /entry/${id}`);
      }
      const expectedLabel = eEnv.result.found.label.kind;
      if (renderedLabel !== expectedLabel) {
        labelMismatches += 1;
        if (labelMismatchSample.length < 10) {
          labelMismatchSample.push(`${id}: rendered="${renderedLabel}" engine="${expectedLabel}"`);
        }
      }
      if (lang === "ofs") {
        const issues = findOfsProtoMetaIssues(html);
        if (issues.length > 0) {
          ofsProtoIssues += issues.length;
          if (ofsProtoSample.length < 10) {
            ofsProtoSample.push(`${id}: ${issues.join("; ")}`);
          }
        }
      }
      checkedPages += 1;
    }
  }

  for (const fileName of insHtmlFiles) {
    const id = fileName.slice(0, -".html".length);
    const html = fs.readFileSync(path.join(insDir, fileName), "utf8");
    checkLinksAndStyles(html, `/inscription/${id}`);
    checkedPages += 1;
  }

  if (inlineStyleViolations > 0) {
    fail(`Found ${inlineStyleViolations} page(s) with inline style attributes or <style> tags`);
  }
  if (brokenLinks > 0) {
    fail(`Found ${brokenLinks} broken internal link(s). Sample:\n  ${brokenSample.join("\n  ")}`);
  }
  if (labelMismatches > 0) {
    fail(`Found ${labelMismatches} label mismatch(es). Sample:\n  ${labelMismatchSample.join("\n  ")}`);
  }
  if (ofsProtoIssues > 0) {
    fail(`Found ${ofsProtoIssues} Old Frisian title/description meaning(s) starting with "Proto-". Sample:\n  ${ofsProtoSample.join("\n  ")}`);
  }

  // 8. Verify OG preview images under dist/og/ (count < 300, total size < 15 MB, every image referenced)
  const ogRoot = path.join(distDir, "og");
  let ogCount = 0;
  let ogBytes = 0;
  const ogFiles = [];
  if (fs.existsSync(ogRoot)) {
    const walkOg = (cur, relPrefix) => {
      for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
        const full = path.join(cur, ent.name);
        const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
        if (ent.isDirectory()) {
          walkOg(full, rel);
        } else if (ent.isFile() && ent.name.endsWith(".png")) {
          ogCount += 1;
          ogBytes += fs.statSync(full).size;
          ogFiles.push(rel);
        }
      }
    };
    walkOg(ogRoot, "");
    if (ogCount >= 300) {
      fail(`OG preview image count ${ogCount} must be under 300`);
    }
    const maxOgBytes = 15 * 1024 * 1024;
    if (ogBytes >= maxOgBytes) {
      fail(`OG preview images total ${(ogBytes / (1024 * 1024)).toFixed(2)} MB (must be under 15 MB)`);
    }
    const isFixturePack =
      process.env.WURDA_FIXTURE_BUILD === "1" ||
      Boolean(packMeta.version?.includes("fixture")) ||
      Boolean(packMeta.file?.includes("fixture"));
    let checkedOgPages = 0;
    for (const rel of ogFiles) {
      const htmlPath = path.join(distDir, rel.replace(/\.png$/, ".html"));
      if (isFixturePack && !fs.existsSync(htmlPath)) {
        continue;
      }
      assertExists(htmlPath, `static page for OG image ${rel}`);
      const pageHtml = fs.readFileSync(htmlPath, "utf8");
      const expectedImgUrl = `${siteUrl}/og/${rel}`;
      if (!pageHtml.includes(`<meta property="og:image" content="${expectedImgUrl}"`)) {
        fail(`Page for ${rel} missing og:image ${expectedImgUrl}`);
      }
      if (!pageHtml.includes(`<meta name="twitter:image" content="${expectedImgUrl}"`)) {
        fail(`Page for ${rel} missing twitter:image ${expectedImgUrl}`);
      }
      if (!/<meta property="og:image:alt" content="[^"]+"/i.test(pageHtml)) {
        fail(`Page for ${rel} missing og:image:alt`);
      }
      checkedOgPages += 1;
    }
    if (ogCount > 0 && checkedOgPages === 0) {
      fail("Found OG preview images in dist/og/ but none matched a generated static page");
    }
  }

  const ogSummary =
    ogCount > 0 ? `, ${ogCount} OG previews (${(ogBytes / (1024 * 1024)).toFixed(2)} MB)` : "";
  console.log(
    `Verified ${checkedPages} static pages (${Array.from(actualByLang.entries()).map(([l, c]) => `${l}=${c}`).join(", ")}, inscriptions=${insHtmlFiles.length}), ${childLocs.length} sitemap(s) (${totalSitemapUrls} URLs), ${checkedLinks} internal links, 0 broken links, 0 label mismatches, 0 inline styles${ogSummary}.`,
  );
} finally {
  core.free();
}
