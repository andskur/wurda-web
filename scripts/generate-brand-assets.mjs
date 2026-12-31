#!/usr/bin/env node
// Generates public/apple-touch-icon.png (180x180) and public/og-image.png
// (1200x630) from @wurda/design tokens, bundled fonts, and verified pack data
// via the Node wasm bindings. Every word shown keeps its attested or
// reconstructed label, and Rundata is credited for inscription data.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(fs.readFileSync(path.join(rootDir, "wurda.config.json"), "utf8"));
const siteHost = new URL(config.siteUrl).host;
const packsDir = path.join(rootDir, "public/packs");
const metaPath = path.join(packsDir, "pack-meta.json");
const nodePkg = path.join(rootDir, "src/wasm/pkg/nodejs/wurda_wasm.js");

if (!fs.existsSync(nodePkg) || !fs.existsSync(metaPath)) {
  console.error("Missing wasm build or pack-meta.json; run `npm run setup` first.");
  process.exit(1);
}

const packMeta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
const lexBytes = new Uint8Array(fs.readFileSync(path.join(packsDir, packMeta.file)));
const insFile = packMeta.inscriptions?.file;
const insBytes = insFile ? new Uint8Array(fs.readFileSync(path.join(packsDir, insFile))) : null;

const { Wurda } = require(nodePkg);
const core = insBytes ? Wurda.withInscriptions([lexBytes], insBytes) : new Wurda([lexBytes]);

function loadEntry(id) {
  const env = core.entry({ id_or_lemma: id, with_runes: true });
  if (!env.ok || !("found" in env.result)) {
    throw new Error(`Could not load entry ${id} for OG preview image.`);
  }
  return env.result.found;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatLemma(entry) {
  const bare = entry.lemma.replace(/^\*+/, "");
  return entry.label.kind === "attested" ? bare : `*${bare}`;
}

let wulfaz;
let harjaz;
let info;
try {
  const infoEnv = core.info();
  if (!infoEnv.ok) throw new Error(infoEnv.error.message);
  info = infoEnv.result;
  wulfaz = loadEntry("gem-pro/wulfaz-1");
  harjaz = loadEntry("gem-pro/harjaz-1");
} finally {
  core.free();
}

const tokensCss = fs.readFileSync(
  path.join(rootDir, "node_modules/@wurda/design/web/tokens.css"),
  "utf8",
);
const designFontsDir = path.join(rootDir, "node_modules/@wurda/design/web/fonts");

function fontFaceCss(family, file, weight, style = "normal") {
  const data = fs.readFileSync(path.join(designFontsDir, file)).toString("base64");
  return `@font-face { font-family: "${family}"; font-style: ${style}; font-weight: ${weight}; src: url("data:font/woff2;base64,${data}") format("woff2"); }`;
}

const inlineFontsCss = [
  fontFaceCss("Inter", "Inter-Regular.woff2", 400),
  fontFaceCss("Inter", "Inter-Medium.woff2", 500),
  fontFaceCss("Inter", "Inter-SemiBold.woff2", 600),
  fontFaceCss("Source Serif 4", "SourceSerif4-Regular.woff2", 400),
  fontFaceCss("Source Serif 4", "SourceSerif4-Semibold.woff2", 600),
  fontFaceCss("Wurda Runes", "WurdaRunes-Regular.woff2", 400),
  fontFaceCss("Wurda Runes", "WurdaRunes-Bold.woff2", 700),
  fontFaceCss("Noto Sans Runic", "NotoSansRunic-Regular.woff2", 400),
].join("\n");

const totalEntries = info.packs.reduce((sum, p) => sum + p.counts.entries, 0);
const wulfazRunes = wulfaz.runes?.text ?? "ᚹᚢᛚᚠᚨᛉ";
const harjazRunes = harjaz.runes?.text ?? "ᚺᚨᚱᛃᚨᛉ";
const wulfazLabel = wulfaz.label.kind === "attested" ? "attested" : "reconstructed";
const harjazLabel = harjaz.label.kind === "attested" ? "attested" : "reconstructed";
const wulfazGloss = (wulfaz.senses[0]?.glosses[0]?.text ?? "wolf").split(/[;,]/)[0].trim();
const harjazGloss = (harjaz.senses[0]?.glosses[0]?.text ?? "army").split(/[;,]/)[0].trim();
const harjazRef = harjaz.label.inscriptions?.[0]?.signum ?? null;
const harjazRunesLabel = harjaz.runes?.label?.kind === "attested" ? "attested" : "reconstructed";
const wulfazRunesLabel = wulfaz.runes?.label?.kind === "attested" ? "attested" : "reconstructed";
const harjazAttestedForm = harjaz.label.inscriptions?.[0]?.form ?? null;

const TILE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="Wurda"><rect width="128" height="128" rx="0" fill="#9a3324"/><path fill="#f6f4ef" fill-rule="evenodd" transform="translate(16.64 16.64) scale(0.9108)" d="M39.10 0.00L28.00 0.00L26.00 1.50L26.00 12.78L26.00 15.35L26.00 22.78L26.00 25.35L26.00 33.28L26.00 35.85L26.00 43.78L26.00 46.35L26.00 54.28L26.00 56.85L26.00 64.78L26.00 67.35L26.00 75.78L26.00 78.35L26.00 87.28L26.00 89.85L26.00 97.28L26.07 98.16L26.27 99.02L26.61 99.85L27.07 100.64L27.65 101.37L28.34 102.03L29.13 102.61L30.00 103.10L30.94 103.49L31.93 103.77L32.96 103.94L34.00 104.00L35.04 103.94L36.07 103.77L37.06 103.49L38.00 103.10L38.87 102.61L39.10 102.44L39.66 102.03L40.35 101.37L40.93 100.64L41.39 99.85L41.73 99.02L41.93 98.16L42.00 97.28L42.00 83.78L42.00 82.50L42.00 72.28L42.00 71.00L42.00 61.28L42.00 60.00L42.00 59.00L56.91 46.58L58.77 45.02L65.73 39.22L65.96 39.03L78.00 29.00L72.47 22.95L70.81 21.13L65.60 15.43L64.99 14.76L64.54 14.27L63.90 13.57L58.83 8.02L57.54 6.61L56.89 5.90L52.50 1.09L51.50 0.00L50.27 0.00L42.00 0.00ZM42.00 2.90L49.67 2.90L46.92 16.19L42.00 12.31L42.00 9.28L42.00 8.00ZM39.10 7.82L28.90 11.68L28.90 2.95L28.97 2.90L39.10 2.90ZM39.10 10.38L39.10 17.82L28.90 21.68L28.90 14.25ZM39.10 20.38L39.10 28.32L28.90 32.18L28.90 24.25ZM39.10 30.88L39.10 38.82L28.90 42.68L28.90 34.75ZM39.10 41.38L39.10 48.61L39.10 49.32L28.90 53.18L28.90 45.25ZM39.10 51.88L39.10 57.64L39.10 57.64L39.10 59.82L28.90 63.68L28.90 55.75ZM39.10 62.38L39.10 70.82L28.90 74.68L28.90 66.25ZM39.10 73.38L39.10 82.32L28.90 86.18L28.90 77.25ZM39.10 84.88L39.10 97.17L39.06 97.71L38.96 98.14L38.78 98.57L38.53 99.00L38.20 99.41L37.79 99.81L37.29 100.17L36.73 100.49L36.11 100.75L35.43 100.94L34.72 101.06L34.00 101.10L33.28 101.06L32.57 100.94L31.89 100.75L31.27 100.49L30.71 100.17L30.21 99.81L29.80 99.41L29.47 99.00L29.22 98.57L29.04 98.14L28.94 97.71L28.90 97.17L28.90 88.75ZM42.00 50.78L42.00 49.50L42.00 45.94L45.35 42.86L48.46 49.84L42.00 55.23ZM42.00 40.28L42.00 39.00L42.00 29.78L42.00 28.50L42.00 19.28L42.00 18.00L42.00 16.00L46.27 19.37L46.80 19.79L48.09 20.81L48.37 21.03L52.37 24.18L53.94 25.43L54.01 25.48L54.43 25.82L56.25 27.25L56.30 27.29L57.20 28.00L56.27 28.86L55.55 29.52L51.72 33.05L51.51 33.24L45.97 38.34L44.11 40.06L42.00 42.00ZM56.05 9.28L53.13 21.09L49.03 17.86L51.77 4.60ZM62.41 16.23L57.68 24.68L55.20 22.73L58.00 11.41ZM73.81 28.72L64.19 36.74L59.43 30.60L69.91 24.45ZM59.59 26.19L64.11 18.10L68.25 22.63L60.70 27.07ZM50.37 48.25L47.22 41.14L51.42 37.27L55.41 44.05ZM57.28 42.49L53.22 35.60L57.34 31.82L62.34 38.27Z"/></svg>';

const ogHtml = `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8" />
<style>
${tokensCss}
${inlineFontsCss}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  width: 1200px;
  height: 630px;
  overflow: hidden;
  background: var(--wurda-color-bg-page);
  color: var(--wurda-color-text-primary);
  font-family: var(--wurda-font-family-ui);
}
.canvas {
  width: 1200px;
  height: 630px;
  padding: 58px 68px 50px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  position: relative;
}
.top-bar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 10px;
  background: var(--wurda-color-accent);
}
.brand-row {
  display: flex;
  align-items: center;
  gap: 18px;
}
.brand-mark {
  width: 80px;
  height: 80px;
  flex-shrink: 0;
  display: block;
}
.brand-name {
  font-size: 38px;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.05;
}
.main {
  display: grid;
  grid-template-columns: 1.15fr 0.85fr;
  gap: 44px;
  align-items: center;
}
.headline {
  margin: 0 0 18px;
  font-family: var(--wurda-font-family-lemma);
  font-size: 54px;
  font-weight: 600;
  line-height: 1.08;
  color: var(--wurda-color-text-primary);
}
.sub {
  margin: 0;
  font-size: 22px;
  line-height: 1.45;
  color: var(--wurda-color-text-secondary);
}
.cards {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.entry-card {
  background: var(--wurda-color-rune-panel-bg);
  color: var(--wurda-color-rune-panel-fg);
  border-radius: 16px;
  padding: 22px 26px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.entry-card-light {
  background: var(--wurda-color-bg-card);
  color: var(--wurda-color-text-primary);
  border: 1.5px solid var(--wurda-color-border);
}
.entry-runes {
  font-family: var(--wurda-font-family-runic);
  font-size: 40px;
  line-height: 1.15;
  letter-spacing: 0.06em;
}
.entry-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.entry-lemma {
  font-family: var(--wurda-font-family-lemma);
  font-size: 24px;
  font-weight: 600;
}
.entry-gloss {
  font-size: 18px;
  opacity: 0.85;
}
.pill {
  padding: 3px 11px;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
}
.pill-reconstructed {
  background: var(--wurda-color-label-reconstructed-bg);
  color: var(--wurda-color-label-reconstructed-fg);
}
.pill-attested {
  background: var(--wurda-color-label-attested-bg);
  color: var(--wurda-color-label-attested-fg);
}
.footer {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  border-top: 1.5px solid var(--wurda-color-border);
  padding-top: 18px;
  font-size: 16px;
  color: var(--wurda-color-text-secondary);
}
.url {
  font-weight: 600;
  color: var(--wurda-color-accent);
}
.credit {
  font-size: 14px;
  color: var(--wurda-color-text-muted);
}
</style>
</head>
<body>
  <div class="canvas">
    <div class="top-bar"></div>
    <div class="brand-row">
      <div class="brand-mark">${TILE_SVG.replace("<svg ", '<svg width="80" height="80" ')}</div>
      <div class="brand-name">Wurda</div>
    </div>

    <div class="main">
      <div>
        <h1 class="headline">Old Germanic dictionary and runes</h1>
        <p class="sub">
          ${totalEntries.toLocaleString()} entries, runic alphabets, inflections, etymology, verse metre, and inscriptions. Runs locally in your browser.
        </p>
      </div>

      <div class="cards">
        <div class="entry-card">
          <div class="entry-runes">${escapeHtml(wulfazRunes)}</div>
          <div class="entry-meta-row">
            <span class="entry-lemma">${escapeHtml(formatLemma(wulfaz))} · <span class="entry-gloss">${escapeHtml(wulfazGloss)}</span></span>
            <span class="pill pill-${wulfazLabel}">${wulfazLabel}</span>
          </div>
          <div style="font-size: 13px; color: var(--wurda-color-rune-panel-meta);">Runic spelling: ${wulfazRunesLabel}</div>
        </div>
        <div class="entry-card entry-card-light">
          <div class="entry-runes" style="color: var(--wurda-color-accent)">${escapeHtml(harjazRunes)}</div>
          <div class="entry-meta-row">
            <span class="entry-lemma">${escapeHtml(formatLemma(harjaz))} · <span class="entry-gloss">${escapeHtml(harjazGloss)}</span></span>
            <span class="pill pill-${harjazLabel}">${escapeHtml(harjazLabel)}${harjazRef ? ` (${escapeHtml(harjazRef)}${harjazAttestedForm ? `: ${escapeHtml(harjazAttestedForm)}` : ""})` : ""}</span>
          </div>
          <div style="font-size: 13px; color: var(--wurda-color-text-muted);">Runic spelling: ${harjazRunesLabel}</div>
        </div>
      </div>
    </div>

    <div class="footer">
      <span class="url">${escapeHtml(siteHost)}</span>
      <span class="credit">Wiktionary (CC BY-SA 4.0) · Based on Rundata 3.1, Uppsala University (ODbL)</span>
    </div>
  </div>
</body>
</html>`;

const iconHtml = `<!doctype html><html><body style="margin:0;padding:0;width:180px;height:180px;overflow:hidden;">${TILE_SVG.replace("<svg ", '<svg width="180" height="180" ')}</body></html>`;

const browser = await chromium.launch();
try {
  const ogPage = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await ogPage.setContent(ogHtml, { waitUntil: "networkidle" });
  await ogPage.evaluate(async () => {
    await globalThis.document.fonts.ready;
  });
  await ogPage.screenshot({ path: path.join(rootDir, "public/og-image.png") });
  await ogPage.close();

  const iconPage = await browser.newPage({ viewport: { width: 180, height: 180 } });
  await iconPage.setContent(iconHtml);
  await iconPage.screenshot({
    path: path.join(rootDir, "public/apple-touch-icon.png"),
  });
  await iconPage.close();
} finally {
  await browser.close();
}

console.log(
  `Generated public/og-image.png (1200x630, ${totalEntries} entries, ${wulfaz.lemma} [${wulfazLabel}], ${harjaz.lemma} [${harjazLabel}${harjazRef ? ` ${harjazRef}` : ""}]) and public/apple-touch-icon.png (180x180).`,
);
