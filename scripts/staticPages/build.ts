import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { Worker } from "node:worker_threads";

import {
  FIXED_ROUTES,
  ROOT_ROUTE_META,
  fixedRouteCanonicalUrl,
} from "./fixedRoutes";
import { applyHeadMeta, extractReleaseDate, minifyHeadTemplate } from "./meta";
import {
  isRuneScript,
  letterSlug,
  primaryRuneName,
  scriptDisplayLabel,
} from "../../src/lib/runeRoutes";
import {
  buildRobotsTxt,
  buildSitemapIndexXml,
  buildUrlSetXml,
  splitSitemapUrls,
  type SitemapUrl,
} from "./sitemap";
import { validateEntryIds, validateInscriptionIds } from "./validate";
import type { WorkerInput, WorkerOutput } from "./worker";

const require = createRequire(import.meta.url);

export const MAX_TAR_BYTES = 850 * 1024 * 1024;

interface PackFileEntry {
  file?: string;
  corpus?: string;
  version?: string;
}

interface OptionalPackMeta extends PackFileEntry {
  language?: string;
  companionOf?: string;
  wordIndex?: string;
  inscriptionsPacks?: PackFileEntry[];
  deferredInscriptionsPacks?: PackFileEntry[];
}

interface PackMetaJson {
  file: string;
  version?: string;
  wordIndex?: string;
  inscriptions?: PackFileEntry | null;
  inscriptionsPacks?: PackFileEntry[];
  runeLore?: PackFileEntry | null;
  optionalPacks?: Record<string, OptionalPackMeta>;
}

interface WordIndexJson {
  language: string;
  lexiconRelease?: string | null;
  entries: Array<[string, ...unknown[]]>;
}

function listFilesRelative(dir: string, suffix: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  const walk = (cur: string, relPrefix: string) => {
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, ent.name);
      const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
      if (ent.isDirectory()) {
        walk(full, rel);
      } else if (ent.isFile() && ent.name.endsWith(suffix)) {
        out.push(rel.slice(0, -suffix.length));
      }
    }
  };
  walk(dir, "");
  return out;
}

function writeFallbackJsonFiles(distDir: string): void {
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
  const mapMeta = path.join(distDir, "map", "meta.json");
  if (!fs.existsSync(mapMeta)) {
    fs.mkdirSync(path.dirname(mapMeta), { recursive: true });
    fs.writeFileSync(
      mapMeta,
      JSON.stringify({ format_version: 1, version: "none", count: 0 }),
    );
  }
}

function measureDirContentBytes(dir: string): { bytes: number; files: number } {
  let bytes = 0;
  let files = 0;
  const walk = (cur: string) => {
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else if (ent.isFile()) {
        bytes += fs.statSync(full).size;
        files += 1;
      }
    }
  };
  walk(dir);
  return { bytes, files };
}

function measureTarBytes(dir: string): number {
  let tar = 0;
  const walk = (cur: string, relPrefix: string) => {
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, ent.name);
      const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
      const relBytes = Buffer.byteLength(rel, "utf8");
      const longLinkOverhead = relBytes > 100 ? 512 + Math.ceil((relBytes + 1) / 512) * 512 : 0;
      if (ent.isDirectory()) {
        tar += longLinkOverhead + 512;
        walk(full, rel);
      } else if (ent.isFile()) {
        const size = fs.statSync(full).size;
        tar += longLinkOverhead + 512 + Math.ceil(size / 512) * 512;
      }
    }
  };
  walk(dir, "");
  // Two 512-byte EOF blocks, rounded up to standard 10,240-byte tar blocking factor.
  tar += 1024;
  return Math.ceil(tar / 10240) * 10240;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function runWorkerThread(workerPath: string, data: WorkerInput): Promise<WorkerOutput> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerPath, { workerData: data });
    let settled = false;
    worker.on("message", (msg: WorkerOutput) => {
      settled = true;
      resolve(msg);
    });
    worker.on("error", (err) => {
      settled = true;
      reject(err);
    });
    worker.on("exit", (code) => {
      if (!settled) {
        reject(new Error(`Static page worker exited with code ${code} before reporting results.`));
      }
    });
  });
}

function chunkList<T>(items: readonly T[], count: number): T[][] {
  if (count <= 1 || items.length === 0) return items.length > 0 ? [[...items]] : [];
  const buckets: T[][] = Array.from({ length: Math.min(count, items.length) }, () => []);
  for (let i = 0; i < items.length; i += 1) {
    buckets[i % buckets.length].push(items[i]);
  }
  return buckets;
}

export async function generateStaticSite(options: {
  rootDir: string;
  workerPath: string;
}): Promise<void> {
  const t0 = performance.now();
  const { rootDir, workerPath } = options;
  const distDir = path.join(rootDir, "dist");
  const indexPath = path.join(distDir, "index.html");
  if (!fs.existsSync(indexPath)) {
    throw new Error("Missing dist/index.html; run `vite build` first.");
  }

  const config = JSON.parse(fs.readFileSync(path.join(rootDir, "wurda.config.json"), "utf8")) as {
    siteUrl?: string;
  };
  const siteUrl = config.siteUrl?.trim().replace(/\/+$/, "");
  if (!siteUrl) {
    throw new Error("wurda.config.json must define siteUrl.");
  }

  const rawTemplateHtml = fs.readFileSync(indexPath, "utf8");
  const templateHtml = minifyHeadTemplate(rawTemplateHtml);

  // 1. Write 404.html with NO canonical link and NO og:url.
  const notFoundHtml = applyHeadMeta(templateHtml, {
    title: "Page not found · Wurda",
    description: ROOT_ROUTE_META.description,
    canonicalUrl: null,
    ogUrl: null,
    noindex: true,
  });
  fs.writeFileSync(path.join(distDir, "404.html"), notFoundHtml);

  // 2. Write fixed route index.html pages with their own title, description, canonical, and robots meta.
  const fixedSitemapUrls: SitemapUrl[] = [
    { loc: fixedRouteCanonicalUrl(siteUrl, "") },
  ];
  for (const fixed of FIXED_ROUTES) {
    const canonical = fixedRouteCanonicalUrl(siteUrl, fixed.route);
    const html = applyHeadMeta(templateHtml, {
      title: fixed.title,
      description: fixed.description,
      canonicalUrl: canonical,
      ogUrl: canonical,
      noindex: Boolean(fixed.noindex),
    });
    const dir = path.join(distDir, fixed.route);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "index.html"), html);
    if (!fixed.noindex) {
      fixedSitemapUrls.push({ loc: canonical });
    }
  }

  // Update root dist/index.html only if needed (keep title/canonical consistent).
  const rootCanonical = fixedRouteCanonicalUrl(siteUrl, "");
  fs.writeFileSync(
    indexPath,
    applyHeadMeta(templateHtml, {
      title: ROOT_ROUTE_META.title,
      description: ROOT_ROUTE_META.description,
      canonicalUrl: rootCanonical,
      ogUrl: rootCanonical,
    }),
  );

  // 3. Fallback photo/map JSON files.
  writeFallbackJsonFiles(distDir);

  // 4. Discover packs dynamically from public/packs/pack-meta.json (zero hardcoded language names).
  const packsDir = path.join(rootDir, "public", "packs");
  const metaPath = path.join(packsDir, "pack-meta.json");
  const nodePkg = path.join(rootDir, "src", "wasm", "pkg", "nodejs", "wurda_wasm.js");
  const isDeploy = process.env.WURDA_DEPLOY_BUILD === "1";
  const isFixture = process.env.WURDA_FIXTURE_BUILD === "1";

  const hasPacks = fs.existsSync(metaPath) && fs.existsSync(nodePkg);
  if (!hasPacks) {
    if (isDeploy || isFixture) {
      throw new Error(
        `Missing packs or wasm bindings (pack-meta.json=${fs.existsSync(metaPath)}, wurda_wasm.js=${fs.existsSync(nodePkg)}).`,
      );
    }
    // Plain CI lint-test-build runs without fetched packs: write fixed pages, robots.txt, and pages sitemap.
    fs.writeFileSync(path.join(distDir, "robots.txt"), buildRobotsTxt(siteUrl));
    fs.writeFileSync(path.join(distDir, "sitemap-pages.xml"), buildUrlSetXml(fixedSitemapUrls));
    fs.writeFileSync(
      path.join(distDir, "sitemap.xml"),
      buildSitemapIndexXml([{ loc: `${siteUrl}/sitemap-pages.xml` }]),
    );
    const { bytes, files } = measureDirContentBytes(distDir);
    console.log(
      `Wrote dist/404.html, ${FIXED_ROUTES.length} fixed routes, robots.txt, and sitemap.xml (no packs present; ${files} files, ${formatMb(bytes)}).`,
    );
    return;
  }

  const packMeta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as PackMetaJson;
  const requirePackFile = (file: string, label: string) => {
    const full = path.join(packsDir, file);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing ${label} listed in pack-meta.json: ${file}`);
    }
    return full;
  };
  const lexFiles: string[] = [];
  const seenLex = new Set<string>();
  const addLex = (file: string | undefined, label: string) => {
    if (!file || seenLex.has(file)) return;
    requirePackFile(file, label);
    seenLex.add(file);
    lexFiles.push(file);
  };
  addLex(packMeta.file, "lexicon pack");

  const insEntries: PackFileEntry[] = [
    ...(Array.isArray(packMeta.inscriptionsPacks) && packMeta.inscriptionsPacks.length > 0
      ? packMeta.inscriptionsPacks
      : packMeta.inscriptions?.file
        ? [packMeta.inscriptions]
        : []),
  ];

  const indexFiles: string[] = [];
  const seenIndex = new Set<string>();
  const addIndex = (file: string | undefined, label: string) => {
    if (!file || seenIndex.has(file)) return;
    requirePackFile(file, label);
    seenIndex.add(file);
    indexFiles.push(file);
  };
  addIndex(packMeta.wordIndex, "word index");

  if (packMeta.optionalPacks && typeof packMeta.optionalPacks === "object") {
    for (const [key, opt] of Object.entries(packMeta.optionalPacks)) {
      if (!opt) continue;
      addLex(opt.file, `optional lexicon pack (${key})`);
      addIndex(opt.wordIndex, `optional word index (${key})`);
      if (Array.isArray(opt.inscriptionsPacks)) {
        insEntries.push(...opt.inscriptionsPacks);
      }
      if (Array.isArray(opt.deferredInscriptionsPacks)) {
        insEntries.push(...opt.deferredInscriptionsPacks);
      }
    }
  }

  const insFiles: string[] = [];
  const seenInsFile = new Set<string>();
  for (const entry of insEntries) {
    if (!entry?.file || seenInsFile.has(entry.file)) continue;
    requirePackFile(entry.file, "inscriptions pack");
    seenInsFile.add(entry.file);
    insFiles.push(entry.file);
  }

  // Gather all entry IDs from every word index file.
  const entryIdSet = new Set<string>();
  for (const idxFile of indexFiles) {
    const payload = JSON.parse(
      fs.readFileSync(path.join(packsDir, idxFile), "utf8"),
    ) as WordIndexJson;
    for (const row of payload.entries) {
      if (typeof row[0] === "string") {
        entryIdSet.add(row[0]);
      }
    }
  }
  const allEntryIds = Array.from(entryIdSet).sort();
  validateEntryIds(allEntryIds);

  // Gather all inscription IDs and release dates via the Node wasm bindings.
  const { openWithLore, Wurda } = require(nodePkg) as {
    openWithLore(packs: Uint8Array[], insPacks: Uint8Array[], runeLore: Uint8Array): {
      info(): { ok: true; result: { packs: Array<{ languages: string[]; data_version: string }>; inscriptions_packs?: Array<{ corpus_id?: string; data_version: string }>; inscriptions_pack?: { corpus_id?: string; data_version: string } | null; rune_lore_pack?: { data_version: string } | null } } | { ok: false; error: { message: string } };
      scripts(): { ok: true; result: Array<{ id: string; name: string; letters: Array<{ id: string; char: string | null; translit: string; sounds: string[]; names?: Array<{ name: string; language: string; source: string; uncertain?: boolean; description?: boolean }> }> }> } | { ok: false; error: { message: string } };
      poem(req: { id?: string | null }): { ok: true; result: { poems: Array<{ id: string; name: string; language: string; date: string; stanza_count: number }> } } | { ok: false; error: { message: string } };
      inscriptions(): { ok: true; result: { inscriptions: Array<{ id: string }> } } | { ok: false; error: { message: string } };
      free(): void;
    };
    Wurda: {
      new (packs: Uint8Array[]): {
        info(): { ok: true; result: { packs: Array<{ languages: string[]; data_version: string }>; inscriptions_packs?: Array<{ corpus_id?: string; data_version: string }>; inscriptions_pack?: { corpus_id?: string; data_version: string } | null; rune_lore_pack?: { data_version: string } | null } } | { ok: false; error: { message: string } };
        scripts(): { ok: true; result: Array<{ id: string; name: string; letters: Array<{ id: string; char: string | null; translit: string; sounds: string[]; names?: Array<{ name: string; language: string; source: string; uncertain?: boolean; description?: boolean }> }> }> } | { ok: false; error: { message: string } };
        poem(req: { id?: string | null }): { ok: true; result: { poems: Array<{ id: string; name: string; language: string; date: string; stanza_count: number }> } } | { ok: false; error: { message: string } };
        inscriptions(): { ok: true; result: { inscriptions: Array<{ id: string }> } } | { ok: false; error: { message: string } };
        free(): void;
      };
      withInscriptionsPacks(packs: Uint8Array[], insPacks: Uint8Array[]): {
        info(): { ok: true; result: { packs: Array<{ languages: string[]; data_version: string }>; inscriptions_packs?: Array<{ corpus_id?: string; data_version: string }>; inscriptions_pack?: { corpus_id?: string; data_version: string } | null; rune_lore_pack?: { data_version: string } | null } } | { ok: false; error: { message: string } };
        scripts(): { ok: true; result: Array<{ id: string; name: string; letters: Array<{ id: string; char: string | null; translit: string; sounds: string[]; names?: Array<{ name: string; language: string; source: string; uncertain?: boolean; description?: boolean }> }> }> } | { ok: false; error: { message: string } };
        poem(req: { id?: string | null }): { ok: true; result: { poems: Array<{ id: string; name: string; language: string; date: string; stanza_count: number }> } } | { ok: false; error: { message: string } };
        inscriptions(): { ok: true; result: { inscriptions: Array<{ id: string }> } } | { ok: false; error: { message: string } };
        free(): void;
      };
    };
  };

  const lexBytes = lexFiles.map((f) => new Uint8Array(fs.readFileSync(path.join(packsDir, f))));
  const insBytes = insFiles.map((f) => new Uint8Array(fs.readFileSync(path.join(packsDir, f))));
  const rlFile = packMeta.runeLore?.file ? requirePackFile(packMeta.runeLore.file, "rune-lore pack") : null;
  const rlBytes = rlFile ? new Uint8Array(fs.readFileSync(rlFile)) : null;
  const probe = rlBytes
    ? openWithLore(lexBytes, insBytes, rlBytes)
    : insBytes.length > 0
      ? Wurda.withInscriptionsPacks(lexBytes, insBytes)
      : new Wurda(lexBytes);
  const langLastmod = new Map<string, string | null>();
  const corpusLastmod = new Map<string, string | null>();
  let allInscriptionIds: string[] = [];
  let runePagesMeta: Array<{ scriptId: string; slug: string; title: string; description: string }> = [];
  let poemPagesMeta: Array<{ id: string; title: string; description: string }> = [];
  let runeLoreLastmod: string | null = null;
  let maxReleaseDate: string | null = null;
  const noteDate = (d: string | null) => {
    if (d && (!maxReleaseDate || d > maxReleaseDate)) {
      maxReleaseDate = d;
    }
  };

  try {
    const infoEnv = probe.info();
    if (!infoEnv.ok) throw new Error(`info() failed: ${infoEnv.error.message}`);
    for (const pack of infoEnv.result.packs) {
      const date = extractReleaseDate(pack.data_version);
      noteDate(date);
      for (const lang of pack.languages) {
        langLastmod.set(lang, date);
      }
    }
    const insPacksInfo = infoEnv.result.inscriptions_packs ?? (infoEnv.result.inscriptions_pack ? [infoEnv.result.inscriptions_pack] : []);
    for (const insInfo of insPacksInfo) {
      const date = extractReleaseDate(insInfo.data_version);
      noteDate(date);
      if (insInfo.corpus_id) {
        corpusLastmod.set(insInfo.corpus_id, date);
      }
    }
    if (infoEnv.result.rune_lore_pack?.data_version) {
      runeLoreLastmod = extractReleaseDate(infoEnv.result.rune_lore_pack.data_version);
      noteDate(runeLoreLastmod);
    }
    const scriptsEnv = probe.scripts();
    if (scriptsEnv.ok) {
      runePagesMeta = scriptsEnv.result
        .filter((s) => isRuneScript(s.id))
        .flatMap((s) =>
          s.letters.map((l) => {
            const name = primaryRuneName(l);
            const scriptLabel = scriptDisplayLabel(s.id);
            const sound = l.sounds.length > 0 ? l.sounds.join(", ") : l.translit;
            return {
              scriptId: s.id,
              slug: letterSlug(l.id),
              title: `${name}, ${scriptLabel} · Wurda`,
              description: `The rune ${l.char ? `${l.char} ` : ""}${name} in ${scriptLabel} (sound: ${sound}), with inscriptions, rune poem stanzas, kennings, and related alphabets.`,
            };
          }),
        );
    }
    if (rlBytes) {
      const poemEnv = probe.poem({});
      if (poemEnv.ok) {
        poemPagesMeta = poemEnv.result.poems.map((p) => ({
          id: p.id,
          title: `${p.name} · Wurda`,
          description: `${p.name} (${p.language}, ${p.date}): ${p.stanza_count} stanzas with linked runes and English translations.`,
        }));
      }
    }
    if (insBytes.length > 0) {
      const listEnv = probe.inscriptions();
      if (!listEnv.ok) throw new Error(`inscriptions() failed: ${listEnv.error.message}`);
      allInscriptionIds = Array.from(new Set(listEnv.result.inscriptions.map((i) => i.id))).sort();
    }
  } finally {
    probe.free();
  }
  validateInscriptionIds(allInscriptionIds);

  // Discover any pre-generated OG preview pictures under dist/og/.
  const existingOgEntries = listFilesRelative(path.join(distDir, "og", "entry"), ".png");
  const existingOgInscriptions = listFilesRelative(
    path.join(distDir, "og", "inscription"),
    ".png",
  );

  // Pre-create output directories for every language and inscriptions.
  const langs = new Set(allEntryIds.map((id) => id.slice(0, id.indexOf("/"))));
  for (const lang of langs) {
    fs.mkdirSync(path.join(distDir, "entry", lang), { recursive: true });
  }
  if (allInscriptionIds.length > 0) {
    fs.mkdirSync(path.join(distDir, "inscription"), { recursive: true });
  }

  // Generate pages in parallel using worker threads.
  const totalPages = allEntryIds.length + allInscriptionIds.length;
  const maxWorkers = totalPages < 500 ? 1 : Math.min(Math.max(1, os.availableParallelism() - 1), 6);
  const workerCount = Math.max(1, Math.min(maxWorkers, totalPages));
  const entryBuckets = chunkList(allEntryIds, workerCount);
  const insBuckets = chunkList(allInscriptionIds, workerCount);

  const workerPromises: Promise<WorkerOutput>[] = [];
  for (let i = 0; i < workerCount; i += 1) {
    const entryChunk = entryBuckets[i] ?? [];
    const insChunk = insBuckets[i] ?? [];
    if (entryChunk.length === 0 && insChunk.length === 0) continue;
    workerPromises.push(
      runWorkerThread(workerPath, {
        nodePkg,
        packsDir,
        lexFiles,
        insFiles,
        distDir,
        templateHtml,
        siteUrl,
        entryIds: entryChunk,
        inscriptionIds: insChunk,
        allEntryIds,
        allInscriptionIds,
        existingOgEntries,
        existingOgInscriptions,
      }),
    );
  }

  const results = await Promise.all(workerPromises);
  const allEntries = results.flatMap((r) => r.entries);
  const allInscriptions = results.flatMap((r) => r.inscriptions);
  const allUnmapped = results.flatMap((r) => r.unmappedFallbackIds).sort();

  // Remove any previously written sitemap XML files in dist before emitting fresh ones.
  for (const name of fs.readdirSync(distDir)) {
    if (/^sitemap.*\.xml$/i.test(name)) {
      fs.unlinkSync(path.join(distDir, name));
    }
  }

  // Build sitemaps.
  const sitemapIndexEntries: SitemapUrl[] = [];
  const fixedWithLastmod = fixedSitemapUrls.map((u) => ({
    ...u,
    lastmod: maxReleaseDate,
  }));
  fs.writeFileSync(path.join(distDir, "sitemap-pages.xml"), buildUrlSetXml(fixedWithLastmod));
  sitemapIndexEntries.push({
    loc: `${siteUrl}/sitemap-pages.xml`,
    lastmod: maxReleaseDate,
  });

  const byLangTotal = new Map<string, number>();
  const byLangExcluded = new Map<string, number>();
  const byLangSitemap = new Map<string, SitemapUrl[]>();

  for (const rec of allEntries.sort((a, b) => a.id.localeCompare(b.id))) {
    byLangTotal.set(rec.lang, (byLangTotal.get(rec.lang) ?? 0) + 1);
    if (!rec.hasOwnMeaning) {
      byLangExcluded.set(rec.lang, (byLangExcluded.get(rec.lang) ?? 0) + 1);
      continue;
    }
    const list = byLangSitemap.get(rec.lang) ?? [];
    list.push({
      loc: `${siteUrl}/entry/${rec.id}`,
      lastmod: langLastmod.get(rec.lang) ?? null,
    });
    byLangSitemap.set(rec.lang, list);
  }

  for (const lang of Array.from(byLangTotal.keys()).sort()) {
    const urls = byLangSitemap.get(lang) ?? [];
    const splitFiles = splitSitemapUrls(`sitemap-${lang}`, urls);
    for (const file of splitFiles) {
      fs.writeFileSync(path.join(distDir, file.fileName), buildUrlSetXml(file.urls));
      sitemapIndexEntries.push({
        loc: `${siteUrl}/${file.fileName}`,
        lastmod: langLastmod.get(lang) ?? null,
      });
    }
  }

  if (allInscriptions.length > 0) {
    let insMaxDate: string | null = null;
    const insUrls: SitemapUrl[] = allInscriptions
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((rec) => {
        const lastmod = (rec.corpus ? corpusLastmod.get(rec.corpus) : null) ?? null;
        if (lastmod && (!insMaxDate || lastmod > insMaxDate)) insMaxDate = lastmod;
        return {
          loc: `${siteUrl}/inscription/${rec.id}`,
          lastmod,
        };
      });
    const splitIns = splitSitemapUrls("sitemap-inscriptions", insUrls);
    for (const file of splitIns) {
      fs.writeFileSync(path.join(distDir, file.fileName), buildUrlSetXml(file.urls));
      sitemapIndexEntries.push({
        loc: `${siteUrl}/${file.fileName}`,
        lastmod: insMaxDate,
      });
    }
  }

  // Write static rune and poem pages (no OG preview images).
  const runeSitemapUrls: SitemapUrl[] = [];
  for (const r of runePagesMeta) {
    const outDir = path.join(distDir, "rune", r.scriptId);
    fs.mkdirSync(outDir, { recursive: true });
    const canonical = `${siteUrl}/rune/${r.scriptId}/${r.slug}`;
    const html = applyHeadMeta(templateHtml, {
      title: r.title,
      description: r.description,
      canonicalUrl: canonical,
      ogUrl: canonical,
    });
    fs.writeFileSync(path.join(outDir, `${r.slug}.html`), html);
    runeSitemapUrls.push({ loc: canonical, lastmod: runeLoreLastmod ?? maxReleaseDate });
  }
  if (runeSitemapUrls.length > 0) {
    fs.writeFileSync(path.join(distDir, "sitemap-runes.xml"), buildUrlSetXml(runeSitemapUrls));
    sitemapIndexEntries.push({
      loc: `${siteUrl}/sitemap-runes.xml`,
      lastmod: runeLoreLastmod ?? maxReleaseDate,
    });
  }

  const poemSitemapUrls: SitemapUrl[] = [];
  if (poemPagesMeta.length > 0) {
    const poemDir = path.join(distDir, "poem");
    fs.mkdirSync(poemDir, { recursive: true });
    for (const p of poemPagesMeta) {
      const canonical = `${siteUrl}/poem/${p.id}`;
      const html = applyHeadMeta(templateHtml, {
        title: p.title,
        description: p.description,
        canonicalUrl: canonical,
        ogUrl: canonical,
      });
      fs.writeFileSync(path.join(poemDir, `${p.id}.html`), html);
      poemSitemapUrls.push({ loc: canonical, lastmod: runeLoreLastmod ?? maxReleaseDate });
    }
    fs.writeFileSync(path.join(distDir, "sitemap-poems.xml"), buildUrlSetXml(poemSitemapUrls));
    sitemapIndexEntries.push({
      loc: `${siteUrl}/sitemap-poems.xml`,
      lastmod: runeLoreLastmod ?? maxReleaseDate,
    });
  }

  fs.writeFileSync(path.join(distDir, "sitemap.xml"), buildSitemapIndexXml(sitemapIndexEntries));
  fs.writeFileSync(path.join(distDir, "robots.txt"), buildRobotsTxt(siteUrl));

  const elapsedSec = ((performance.now() - t0) / 1000).toFixed(1);
  const { bytes: contentBytes, files: totalFiles } = measureDirContentBytes(distDir);
  const tarBytes = measureTarBytes(distDir);

  console.log(
    `Generated ${allEntries.length} word pages, ${allInscriptions.length} inscription pages, ${runePagesMeta.length} rune pages, ${poemPagesMeta.length} poem pages, ${FIXED_ROUTES.length + 1} fixed pages, ${sitemapIndexEntries.length} sitemap file(s), and robots.txt in ${elapsedSec}s (${workerCount} worker(s)).`,
  );
  for (const lang of Array.from(byLangTotal.keys()).sort()) {
    const total = byLangTotal.get(lang) ?? 0;
    const excluded = byLangExcluded.get(lang) ?? 0;
    console.log(`  ${lang}: ${total} pages (${excluded} excluded from sitemap)`);
  }
  if (allUnmapped.length > 0) {
    console.log(
      `  unmapped_input rune fallback: ${allUnmapped.length} word(s) (sample: ${allUnmapped.slice(0, 5).join(", ")})`,
    );
  }
  console.log(
    `dist size: ${totalFiles} files, ${formatMb(contentBytes)} content, ${formatMb(tarBytes)} tar (limit: ${formatMb(MAX_TAR_BYTES)}).`,
  );

  if (tarBytes > MAX_TAR_BYTES) {
    throw new Error(
      `dist tar size ${formatMb(tarBytes)} exceeds the ${formatMb(MAX_TAR_BYTES)} GitHub Pages safety limit.`,
    );
  }
}
