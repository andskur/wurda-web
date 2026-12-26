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
  width: 64px;
  height: 64px;
  border-radius: 16px;
  background: var(--wurda-color-rune-panel-bg);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--wurda-color-rune-panel-fg);
  font-family: var(--wurda-font-family-runic);
  font-size: 40px;
  line-height: 1;
}
.brand-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.brand-name {
  font-size: 38px;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.05;
}
.brand-runes {
  font-family: var(--wurda-font-family-runic);
  font-size: 20px;
  color: var(--wurda-color-accent);
  letter-spacing: 0.08em;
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
      <div class="brand-mark">ᚹ</div>
      <div class="brand-text">
        <div class="brand-name">Wurda</div>
        <div class="brand-runes">ᚹᚢᚱᛞᚨ</div>
      </div>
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

const faviconSvg = fs.readFileSync(path.join(rootDir, "public/favicon.svg"), "utf8");
const iconHtml = `<!doctype html><html><body style="margin:0;padding:0;width:180px;height:180px;overflow:hidden;">${faviconSvg.replace("<svg ", '<svg width="180" height="180" ')}</body></html>`;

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
    omitBackground: true,
  });
  await iconPage.close();
} finally {
  await browser.close();
}

console.log(
  `Generated public/og-image.png (1200x630, ${totalEntries} entries, ${wulfaz.lemma} [${wulfazLabel}], ${harjaz.lemma} [${harjazLabel}${harjazRef ? ` ${harjazRef}` : ""}]) and public/apple-touch-icon.png (180x180).`,
);
