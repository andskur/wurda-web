import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import {
  RUNES_WRITE_EXAMPLE_BY_LANGUAGE,
  VERSE_EXAMPLES_BY_LANGUAGE,
  allFeaturedEntryIds,
  allFeaturedSignums,
} from "../../src/lib/featured";
import { displayLemma, formatPosLine } from "../../src/lib/format";
import { glossText } from "../../src/lib/glosses";
import {
  formatDatingWithYears,
  formatDetailFindPlace,
  formatObjectTypeEn,
  formatReadingLabel,
} from "../../src/lib/inscriptionsFormat";
import {
  GOTHIC_RUNES_PAIRING,
  isGothicPairing,
  languageLabel,
} from "../../src/lib/pairings";
import type { EntryDetail, InscriptionResult } from "../../src/wasm/pkg/web/types";
import { escapeHtml, truncateAtWordBoundary } from "../staticPages/meta";

const require = createRequire(import.meta.url);

const MAX_OG_IMAGES = 300;
const MAX_OG_BYTES = 15 * 1024 * 1024;

const TILE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="Wurda"><rect width="128" height="128" rx="0" fill="#9a3324"/><path fill="#f6f4ef" fill-rule="evenodd" transform="translate(16.64 16.64) scale(0.9108)" d="M39.10 0.00L28.00 0.00L26.00 1.50L26.00 12.78L26.00 15.35L26.00 22.78L26.00 25.35L26.00 33.28L26.00 35.85L26.00 43.78L26.00 46.35L26.00 54.28L26.00 56.85L26.00 64.78L26.00 67.35L26.00 75.78L26.00 78.35L26.00 87.28L26.00 89.85L26.00 97.28L26.07 98.16L26.27 99.02L26.61 99.85L27.07 100.64L27.65 101.37L28.34 102.03L29.13 102.61L30.00 103.10L30.94 103.49L31.93 103.77L32.96 103.94L34.00 104.00L35.04 103.94L36.07 103.77L37.06 103.49L38.00 103.10L38.87 102.61L39.10 102.44L39.66 102.03L40.35 101.37L40.93 100.64L41.39 99.85L41.73 99.02L41.93 98.16L42.00 97.28L42.00 83.78L42.00 82.50L42.00 72.28L42.00 71.00L42.00 61.28L42.00 60.00L42.00 59.00L56.91 46.58L58.77 45.02L65.73 39.22L65.96 39.03L78.00 29.00L72.47 22.95L70.81 21.13L65.60 15.43L64.99 14.76L64.54 14.27L63.90 13.57L58.83 8.02L57.54 6.61L56.89 5.90L52.50 1.09L51.50 0.00L50.27 0.00L42.00 0.00ZM42.00 2.90L49.67 2.90L46.92 16.19L42.00 12.31L42.00 9.28L42.00 8.00ZM39.10 7.82L28.90 11.68L28.90 2.95L28.97 2.90L39.10 2.90ZM39.10 10.38L39.10 17.82L28.90 21.68L28.90 14.25ZM39.10 20.38L39.10 28.32L28.90 32.18L28.90 24.25ZM39.10 30.88L39.10 38.82L28.90 42.68L28.90 34.75ZM39.10 41.38L39.10 48.61L39.10 49.32L28.90 53.18L28.90 45.25ZM39.10 51.88L39.10 57.64L39.10 57.64L39.10 59.82L28.90 63.68L28.90 55.75ZM39.10 62.38L39.10 70.82L28.90 74.68L28.90 66.25ZM39.10 73.38L39.10 82.32L28.90 86.18L28.90 77.25ZM39.10 84.88L39.10 97.17L39.06 97.71L38.96 98.14L38.78 98.57L38.53 99.00L38.20 99.41L37.79 99.81L37.29 100.17L36.73 100.49L36.11 100.75L35.43 100.94L34.72 101.06L34.00 101.10L33.28 101.06L32.57 100.94L31.89 100.75L31.27 100.49L30.71 100.17L30.21 99.81L29.80 99.41L29.47 99.00L29.22 98.57L29.04 98.14L28.94 97.71L28.90 97.17L28.90 88.75ZM42.00 50.78L42.00 49.50L42.00 45.94L45.35 42.86L48.46 49.84L42.00 55.23ZM42.00 40.28L42.00 39.00L42.00 29.78L42.00 28.50L42.00 19.28L42.00 18.00L42.00 16.00L46.27 19.37L46.80 19.79L48.09 20.81L48.37 21.03L52.37 24.18L53.94 25.43L54.01 25.48L54.43 25.82L56.25 27.25L56.30 27.29L57.20 28.00L56.27 28.86L55.55 29.52L51.72 33.05L51.51 33.24L45.97 38.34L44.11 40.06L42.00 42.00ZM56.05 9.28L53.13 21.09L49.03 17.86L51.77 4.60ZM62.41 16.23L57.68 24.68L55.20 22.73L58.00 11.41ZM73.81 28.72L64.19 36.74L59.43 30.60L69.91 24.45ZM59.59 26.19L64.11 18.10L68.25 22.63L60.70 27.07ZM50.37 48.25L47.22 41.14L51.42 37.27L55.41 44.05ZM57.28 42.49L53.22 35.60L57.34 31.82L62.34 38.27Z"/></svg>';

interface PackFileEntry {
  file?: string;
}

interface OptionalPackMeta extends PackFileEntry {
  wordIndex?: string;
  inscriptionsPacks?: PackFileEntry[];
  deferredInscriptionsPacks?: PackFileEntry[];
}

interface PackMetaJson {
  file: string;
  wordIndex?: string;
  inscriptions?: PackFileEntry | null;
  inscriptionsPacks?: PackFileEntry[];
  optionalPacks?: Record<string, OptionalPackMeta>;
}

interface WasmCore {
  entry(req: { id_or_lemma: string; with_runes: boolean }):
    | { ok: true; result: { found: EntryDetail } | { ambiguous: unknown[] } }
    | { ok: false; error: { code: string; message: string } };
  inscription(id: string):
    | { ok: true; result: InscriptionResult }
    | { ok: false; error: { code: string; message: string } };
  free(): void;
}

function fontFaceCss(fontsDir: string, family: string, file: string, weight: number): string {
  const data = fs.readFileSync(path.join(fontsDir, file)).toString("base64");
  return `@font-face { font-family: "${family}"; font-style: normal; font-weight: ${weight}; src: url("data:font/woff2;base64,${data}") format("woff2"); }`;
}

function buildSharedStyleCss(rootDir: string): string {
  const tokensCss = fs.readFileSync(
    path.join(rootDir, "node_modules/@wurda/design/web/tokens.css"),
    "utf8",
  );
  const fontsDir = path.join(rootDir, "node_modules/@wurda/design/web/fonts");
  const fontsCss = [
    fontFaceCss(fontsDir, "Inter", "Inter-Regular.woff2", 400),
    fontFaceCss(fontsDir, "Inter", "Inter-Medium.woff2", 500),
    fontFaceCss(fontsDir, "Inter", "Inter-SemiBold.woff2", 600),
    fontFaceCss(fontsDir, "Source Serif 4", "SourceSerif4-Regular.woff2", 400),
    fontFaceCss(fontsDir, "Source Serif 4", "SourceSerif4-Semibold.woff2", 600),
    fontFaceCss(fontsDir, "Wurda Runes", "WurdaRunes-Regular.woff2", 400),
    fontFaceCss(fontsDir, "Wurda Runes", "WurdaRunes-Bold.woff2", 700),
    fontFaceCss(fontsDir, "Noto Sans Runic", "NotoSansRunic-Regular.woff2", 400),
    fontFaceCss(fontsDir, "Noto Sans Gothic", "NotoSansGothic-Regular.woff2", 400),
  ].join("\n");

  return `${tokensCss}
${fontsCss}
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
  padding: 52px 68px 44px;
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
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.brand-row {
  display: flex;
  align-items: center;
  gap: 16px;
}
.brand-mark {
  width: 60px;
  height: 60px;
  flex-shrink: 0;
  display: block;
}
.brand-name {
  font-size: 32px;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1;
}
.header-meta {
  display: flex;
  align-items: center;
  gap: 12px;
}
.lang-chip {
  font-size: 18px;
  font-weight: 500;
  color: var(--wurda-color-text-secondary);
}
.pill {
  padding: 5px 14px;
  border-radius: 999px;
  font-size: 16px;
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
.pill-mixed {
  background: var(--wurda-color-bg-card);
  color: var(--wurda-color-text-primary);
  border: 1.5px solid var(--wurda-color-border);
}
.main-word {
  display: flex;
  flex-direction: column;
  gap: 20px;
  margin-top: 8px;
}
.rune-panel {
  background: var(--wurda-color-rune-panel-bg);
  color: var(--wurda-color-rune-panel-fg);
  border-radius: 18px;
  padding: 26px 34px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.runes-large {
  font-family: var(--wurda-font-family-runic);
  font-size: 72px;
  line-height: 1.15;
  letter-spacing: 0.06em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.gothic-large {
  font-family: "Noto Sans Gothic", var(--wurda-font-family-ui), sans-serif;
  letter-spacing: 0.02em;
}
.runes-medium {
  font-size: 52px;
}
.runes-small {
  font-size: 38px;
  white-space: normal;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.rune-caption {
  font-size: 15px;
  color: var(--wurda-color-rune-panel-meta);
}
.lemma-row {
  display: flex;
  align-items: baseline;
  gap: 20px;
  flex-wrap: nowrap;
}
.lemma {
  margin: 0;
  font-family: var(--wurda-font-family-lemma);
  font-size: 64px;
  font-weight: 600;
  line-height: 1.05;
  color: var(--wurda-color-text-primary);
  white-space: nowrap;
}
.lemma-long {
  font-size: 50px;
}
.pos {
  font-size: 20px;
  color: var(--wurda-color-text-muted);
  white-space: nowrap;
}
.gloss {
  margin: 0;
  font-size: 30px;
  line-height: 1.3;
  color: var(--wurda-color-text-secondary);
}
.ins-place {
  font-size: 24px;
  color: var(--wurda-color-text-secondary);
  margin: 0;
}
.ins-translit {
  margin: 0;
  font-family: var(--wurda-font-family-lemma);
  font-size: 30px;
  font-weight: 600;
  color: var(--wurda-color-text-primary);
}
.ins-translation {
  margin: 0;
  font-size: 24px;
  line-height: 1.35;
  color: var(--wurda-color-text-secondary);
}
.footer {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  border-top: 1.5px solid var(--wurda-color-border);
  padding-top: 16px;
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
`;
}

function compactSourceCredit(src: { database?: string; version?: string; licence?: string; attribution?: string }): string {
  const raw = `${src.database ?? ""} ${src.version ?? ""} ${src.attribution ?? ""}`.toLowerCase();
  if (raw.includes("runes")) return `RuneS (${src.licence || "CC BY-SA 4.0"})`;
  if (raw.includes("rundata") || raw.includes("samnordisk")) {
    return `${src.version || "Rundata 3.1"} (ODbL)`;
  }
  return truncateAtWordBoundary(src.attribution || src.database || "", 60);
}

function renderWordCardHtml(
  entry: EntryDetail,
  siteHost: string,
  sharedCss: string,
  insCredits: string[],
): string {
  const headword = displayLemma(entry.lemma, entry.label);
  const lang = languageLabel(entry.language);
  const labelKind = entry.label.kind;
  const pillClass =
    labelKind === "attested"
      ? "pill pill-attested"
      : labelKind === "reconstructed"
        ? "pill pill-reconstructed"
        : "pill pill-mixed";
  const rawRef = entry.label.inscriptions?.[0];
  const firstRef =
    entry.attestations?.[0]?.signum ??
    (typeof rawRef === "string" ? rawRef : (rawRef?.id ?? null));
  const pillText = labelKind === "attested" && firstRef ? `attested (${firstRef})` : labelKind;

  const posLine = formatPosLine(entry.pos, entry.gender, entry.class, entry.lemma);
  const glosses: string[] = [];
  const seenGloss = new Set<string>();
  for (const s of entry.senses) {
    for (const g of s.glosses) {
      const t = glossText(g).replace(/\s+/g, " ").trim();
      if (!t || seenGloss.has(t)) continue;
      seenGloss.add(t);
      glosses.push(t);
      if (glosses.length >= 3) break;
    }
    if (glosses.length >= 3) break;
  }
  const glossLine = truncateAtWordBoundary(glosses.join("; "), 96);

  let runeText = entry.runes?.text?.trim() ?? "";
  let runeCaption = "";
  let useGothicFont = false;
  if (runeText && entry.runes) {
    if (isGothicPairing(entry.runes.pairing.id)) {
      const conv = entry.runes.variants?.find((v) => v.pairing_id === GOTHIC_RUNES_PAIRING);
      if (conv?.text) {
        runeText = conv.text;
        runeCaption = `Runic spelling: convention (${entry.runes.text})`;
      } else {
        runeCaption = "Gothic letters";
        useGothicFont = true;
      }
    } else if (entry.language === "ofs") {
      runeCaption = "Runic spelling: convention";
    } else {
      runeCaption = `Runic spelling: ${entry.runes.label?.kind ?? labelKind}`;
    }
  }

  const runeLen = Array.from(runeText).length;
  const baseRuneCls =
    runeLen > 16 ? "runes-large runes-small" : runeLen > 10 ? "runes-large runes-medium" : "runes-large";
  const runeSizeCls = useGothicFont ? `${baseRuneCls} gothic-large` : baseRuneCls;
  const lemmaCls = Array.from(headword).length > 14 ? "lemma lemma-long" : "lemma";

  const usedWorks = new Set<string>();
  let usedWiktionary = false;
  for (const s of entry.sources) {
    if (s.kind === "wiktionary") usedWiktionary = true;
    if (s.work) usedWorks.add(s.work);
  }
  for (const sense of entry.senses) {
    for (const tag of sense.tags) usedWorks.add(tag);
    for (const g of sense.glosses) {
      if (g.source.kind === "wiktionary") usedWiktionary = true;
      if (g.source.work) usedWorks.add(g.source.work);
    }
  }
  const credits: string[] = [];
  if (usedWiktionary) credits.push("Wiktionary (CC BY-SA 4.0)");
  if (usedWorks.has("zoega-1910")) credits.push("Zoëga 1910 (public domain)");
  if (usedWorks.has("clark-hall-1916")) credits.push("Clark Hall 1916 (public domain)");
  if (usedWorks.has("richthofen-1840")) credits.push("Richthofen 1840 (public domain)");
  if (usedWorks.has("pipping-1905")) credits.push("Pipping 1905-1907 (public domain)");
  for (const c of insCredits) {
    if (c && !credits.includes(c)) credits.push(c);
  }
  if (credits.length === 0) credits.push("Wiktionary (CC BY-SA 4.0)");
  const credit = credits.join(" · ");

  const runeSection = runeText
    ? `<div class="rune-panel">
        <div class="${runeSizeCls}">${escapeHtml(runeText)}</div>
        <div class="rune-caption">${escapeHtml(runeCaption)}</div>
      </div>`
    : "";

  return `<!doctype html>
<html lang="en" data-theme="light">
<head><meta charset="utf-8" /><style>${sharedCss}</style></head>
<body>
  <div class="canvas">
    <div class="top-bar"></div>
    <div class="header">
      <div class="brand-row">
        <div class="brand-mark">${TILE_SVG.replace("<svg ", '<svg width="60" height="60" ')}</div>
        <div class="brand-name">Wurda</div>
      </div>
      <div class="header-meta">
        <span class="lang-chip">${escapeHtml(lang)}</span>
        <span class="${pillClass}">${escapeHtml(pillText)}</span>
      </div>
    </div>
    <div class="main-word">
      ${runeSection}
      <div class="lemma-row">
        <h1 class="${lemmaCls}">${escapeHtml(headword)}</h1>
        ${posLine ? `<span class="pos">${escapeHtml(posLine)}</span>` : ""}
      </div>
      ${glossLine ? `<p class="gloss">${escapeHtml(glossLine)}</p>` : ""}
    </div>
    <div class="footer">
      <span class="url">${escapeHtml(siteHost)}/entry/${escapeHtml(entry.id)}</span>
      <span class="credit">${escapeHtml(credit)}</span>
    </div>
  </div>
</body>
</html>`;
}

function renderInscriptionCardHtml(
  detail: InscriptionResult,
  siteHost: string,
  sharedCss: string,
): string {
  const obj = formatObjectTypeEn(detail.object)?.trim() ?? "";
  const fp = detail.object.find_place;
  const place = fp.unknown_provenance
    ? ""
    : (formatDetailFindPlace(detail.signum, fp)[0]?.trim() ?? "");
  const datingRaw = formatDatingWithYears(detail.dating).replace(/\s+/g, " ").trim();
  const dating = datingRaw.toLowerCase() === "undated" ? "" : datingRaw;
  const where = obj && place ? `${obj} from ${place}` : obj || place;

  const runeText = detail.runes?.trim() ?? "";
  const runeLen = Array.from(runeText).length;
  const runeSizeCls =
    runeLen > 18 ? "runes-large runes-small" : runeLen > 11 ? "runes-large runes-medium" : "runes-large";
  const translit = truncateAtWordBoundary(detail.transliteration.replace(/\s+/g, " ").trim(), 70);
  const englishReading = detail.readings.find(
    (r) =>
      (r.kind === "english" || r.kind === "translation_en") &&
      !formatReadingLabel(r.kind, r.text).includes("Norwegian only"),
  );
  const translation = englishReading
    ? truncateAtWordBoundary(englishReading.text.replace(/\s+/g, " ").trim(), 96)
    : "";

  const runeCaption =
    detail.rune_variant && detail.rune_variant.length > 0
      ? detail.rune_variant.join(", ")
      : "Runic inscription";
  const runeSection = runeText
    ? `<div class="rune-panel">
        <div class="${runeSizeCls}">${escapeHtml(runeText)}</div>
        <div class="rune-caption">${escapeHtml(runeCaption)}</div>
      </div>`
    : "";

  let credit = "Based on Rundata 3.1, Uppsala University (ODbL)";
  if (detail.source) {
    const raw = `${detail.source.database ?? ""} ${detail.source.version ?? ""} ${detail.source.attribution ?? ""}`.toLowerCase();
    if (raw.includes("runes")) {
      credit = `RuneS (${detail.source.licence || "CC BY-SA 4.0"})`;
    } else if (raw.includes("rundata") || raw.includes("samnordisk")) {
      credit = `Based on ${detail.source.version || "Rundata 3.1"}, Uppsala University (ODbL)`;
    } else {
      credit = truncateAtWordBoundary(detail.source.attribution || detail.source.database, 90);
    }
  }

  return `<!doctype html>
<html lang="en" data-theme="light">
<head><meta charset="utf-8" /><style>${sharedCss}</style></head>
<body>
  <div class="canvas">
    <div class="top-bar"></div>
    <div class="header">
      <div class="brand-row">
        <div class="brand-mark">${TILE_SVG.replace("<svg ", '<svg width="60" height="60" ')}</div>
        <div class="brand-name">Wurda</div>
      </div>
      <div class="header-meta">
        <span class="lang-chip">Inscription</span>
        ${dating ? `<span class="pill pill-mixed">${escapeHtml(dating)}</span>` : ""}
      </div>
    </div>
    <div class="main-word">
      ${runeSection}
      <div class="lemma-row">
        <h1 class="lemma">${escapeHtml(detail.signum)}</h1>
        ${where ? `<span class="pos">${escapeHtml(truncateAtWordBoundary(where, 56))}</span>` : ""}
      </div>
      ${translit ? `<p class="ins-translit">${escapeHtml(translit)}</p>` : ""}
      ${translation ? `<p class="ins-translation">"${escapeHtml(translation)}"</p>` : ""}
    </div>
    <div class="footer">
      <span class="url">${escapeHtml(siteHost)}/inscription/${escapeHtml(detail.id)}</span>
      <span class="credit">${escapeHtml(credit)}</span>
    </div>
  </div>
</body>
</html>`;
}

function measureDir(dir: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  const walk = (cur: string) => {
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile() && ent.name.endsWith(".png")) {
        files += 1;
        bytes += fs.statSync(full).size;
      }
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return { files, bytes };
}

interface ChromiumLauncher {
  launch(): Promise<{
    newPage(options: { viewport: { width: number; height: number } }): Promise<{
      setContent(html: string, options: { waitUntil: "load" }): Promise<void>;
      evaluate(fn: () => Promise<void>): Promise<void>;
      screenshot(options: { path: string; type: "png" }): Promise<Buffer>;
      close(): Promise<void>;
    }>;
    close(): Promise<void>;
  }>;
}

export async function generateOgPreviews(options: {
  rootDir: string;
  chromium: ChromiumLauncher;
}): Promise<void> {
  const { rootDir, chromium } = options;
  const packsDir = path.join(rootDir, "public", "packs");
  const metaPath = path.join(packsDir, "pack-meta.json");
  const nodePkg = path.join(rootDir, "src", "wasm", "pkg", "nodejs", "wurda_wasm.js");
  if (!fs.existsSync(metaPath) || !fs.existsSync(nodePkg)) {
    throw new Error("Missing packs or wasm bindings; restore full packs before running.");
  }

  const config = JSON.parse(fs.readFileSync(path.join(rootDir, "wurda.config.json"), "utf8")) as {
    siteUrl: string;
  };
  const siteHost = new URL(config.siteUrl).host;
  const packMeta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as PackMetaJson;

  const lexFiles = Array.from(
    new Set(
      [
        packMeta.file,
        ...Object.values(packMeta.optionalPacks ?? {}).map((o) => o?.file),
      ].filter((f): f is string => Boolean(f) && fs.existsSync(path.join(packsDir, f!))),
    ),
  );
  const insFiles = Array.from(
    new Set(
      [
        ...(packMeta.inscriptionsPacks?.map((p) => p.file) ??
          (packMeta.inscriptions?.file ? [packMeta.inscriptions.file] : [])),
        ...Object.values(packMeta.optionalPacks ?? {}).flatMap((o) => [
          ...(o?.inscriptionsPacks?.map((p) => p.file) ?? []),
          ...(o?.deferredInscriptionsPacks?.map((p) => p.file) ?? []),
        ]),
      ].filter((f): f is string => Boolean(f) && fs.existsSync(path.join(packsDir, f!))),
    ),
  );

  const { Wurda } = require(nodePkg) as {
    Wurda: {
      withInscriptionsPacks(packs: Uint8Array[], insPacks: Uint8Array[]): WasmCore;
    };
  };
  const core = Wurda.withInscriptionsPacks(
    lexFiles.map((f) => new Uint8Array(fs.readFileSync(path.join(packsDir, f)))),
    insFiles.map((f) => new Uint8Array(fs.readFileSync(path.join(packsDir, f)))),
  );

  const ogRoot = path.join(rootDir, "public", "og");
  fs.rmSync(ogRoot, { recursive: true, force: true });

  const sharedCss = buildSharedStyleCss(rootDir);
  const entriesToRender: Array<{ entry: EntryDetail; insCredits: string[] }> = [];
  const inscriptionsToRender: InscriptionResult[] = [];
  const insCreditCache = new Map<string, string>();
  const getInsCredit = (idOrSignum: string): string | null => {
    const cached = insCreditCache.get(idOrSignum);
    if (cached !== undefined) return cached;
    const env = core.inscription(idOrSignum);
    if (!env.ok || !env.result.source) return null;
    const credit = compactSourceCredit(env.result.source);
    insCreditCache.set(idOrSignum, credit);
    return credit;
  };

  try {
    const entryIdSet = new Set<string>(allFeaturedEntryIds());
    for (const id of Object.values(RUNES_WRITE_EXAMPLE_BY_LANGUAGE)) {
      if (id) entryIdSet.add(id);
    }
    for (const ex of Object.values(VERSE_EXAMPLES_BY_LANGUAGE)) {
      if (ex?.entryId) entryIdSet.add(ex.entryId);
    }
    if (packMeta.wordIndex) {
      const idx = JSON.parse(
        fs.readFileSync(path.join(packsDir, packMeta.wordIndex), "utf8"),
      ) as { entries: Array<[string, ...unknown[]]> };
      for (const row of idx.entries) {
        const id = row[0];
        if (typeof id !== "string") continue;
        const env = core.entry({ id_or_lemma: id, with_runes: false });
        if (env.ok && "found" in env.result && env.result.found.label.kind === "attested") {
          entryIdSet.add(id);
        }
      }
    }

    for (const id of Array.from(entryIdSet).sort()) {
      let env = core.entry({ id_or_lemma: id, with_runes: true });
      if (!env.ok && env.error.code === "unmapped_input") {
        env = core.entry({ id_or_lemma: id, with_runes: false });
      }
      if (!env.ok || !("found" in env.result)) {
        throw new Error(`Could not load featured/attested entry "${id}".`);
      }
      const found = env.result.found;
      const insCredits: string[] = [];
      const seenIns = new Set<string>();
      for (const att of found.attestations ?? []) {
        const c = getInsCredit(att.inscription_id);
        if (c && !seenIns.has(c)) {
          seenIns.add(c);
          insCredits.push(c);
        }
      }
      if (found.carved_on && found.carved_on.count > 0) {
        const sampleId = found.carved_on.sample?.[0]?.inscription_id;
        const c = sampleId ? getInsCredit(sampleId) : "Rundata 3.1 (ODbL)";
        if (c && !seenIns.has(c)) {
          seenIns.add(c);
          insCredits.push(c);
        }
      }
      entriesToRender.push({ entry: found, insCredits });
    }

    const insIdSet = new Set<string>();
    for (const signum of allFeaturedSignums()) {
      const env = core.inscription(signum);
      if (!env.ok) {
        throw new Error(`Could not load featured inscription "${signum}": ${env.error.message}`);
      }
      if (!insIdSet.has(env.result.id)) {
        insIdSet.add(env.result.id);
        inscriptionsToRender.push(env.result);
      }
    }
  } finally {
    core.free();
  }

  const totalTargets = entriesToRender.length + inscriptionsToRender.length;
  if (totalTargets >= MAX_OG_IMAGES) {
    throw new Error(`Preview image count ${totalTargets} must stay under ${MAX_OG_IMAGES}.`);
  }

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });

    for (const { entry, insCredits } of entriesToRender) {
      const slash = entry.id.indexOf("/");
      const lang = entry.id.slice(0, slash);
      const slug = entry.id.slice(slash + 1);
      const outPath = path.join(ogRoot, "entry", lang, `${slug}.png`);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      await page.setContent(renderWordCardHtml(entry, siteHost, sharedCss, insCredits), {
        waitUntil: "load",
      });
      await page.evaluate(async () => {
        await globalThis.document.fonts.ready;
      });
      await page.screenshot({ path: outPath, type: "png" });
    }

    for (const detail of inscriptionsToRender) {
      const outPath = path.join(ogRoot, "inscription", `${detail.id}.png`);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      await page.setContent(renderInscriptionCardHtml(detail, siteHost, sharedCss), {
        waitUntil: "load",
      });
      await page.evaluate(async () => {
        await globalThis.document.fonts.ready;
      });
      await page.screenshot({ path: outPath, type: "png" });
    }

    await page.close();
  } finally {
    await browser.close();
  }

  const { files, bytes } = measureDir(ogRoot);
  if (files >= MAX_OG_IMAGES) {
    throw new Error(`Generated ${files} OG previews (must be under ${MAX_OG_IMAGES}).`);
  }
  if (bytes >= MAX_OG_BYTES) {
    throw new Error(
      `Generated OG previews total ${(bytes / (1024 * 1024)).toFixed(2)} MB (must be under 15 MB).`,
    );
  }

  console.log(
    `Generated ${files} OG preview images (${entriesToRender.length} words, ${inscriptionsToRender.length} inscriptions), ${(bytes / (1024 * 1024)).toFixed(2)} MB total.`,
  );
}
