import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { parentPort, workerData } from "node:worker_threads";

import { displayLemma } from "../../src/lib/format";
import {
  formatEntryPageTitle,
  formatInscriptionPageTitle,
} from "../../src/lib/pageTitle";
import { languageLabel } from "../../src/lib/pairings";
import type {
  EntryDetail,
  InfoResult,
  InscriptionResult,
  InscriptionSourceInfo,
  PackSummary,
} from "../../src/wasm/pkg/web/types";
import {
  applyHeadMeta,
  formatInscriptionDescription,
  formatWordDescription,
} from "./meta";
import {
  renderInscriptionPageBody,
  renderWordPageBody,
} from "./renderHtml";

const require = createRequire(import.meta.url);

export interface WorkerInput {
  nodePkg: string;
  packsDir: string;
  lexFiles: string[];
  insFiles: string[];
  distDir: string;
  templateHtml: string;
  siteUrl: string;
  entryIds: string[];
  inscriptionIds: string[];
  allEntryIds: string[];
  allInscriptionIds: string[];
  existingOgEntries: string[];
  existingOgInscriptions: string[];
}

export interface EntryPageResult {
  id: string;
  lang: string;
  hasOwnMeaning: boolean;
  labelKind: string;
  withoutRunesFallback: boolean;
}

export interface InscriptionPageResult {
  id: string;
  corpus: string | null;
}

export interface WorkerOutput {
  entries: EntryPageResult[];
  inscriptions: InscriptionPageResult[];
  unmappedFallbackIds: string[];
}

function injectBody(html: string, bodyHtml: string): string {
  return html.replace('<div id="root"></div>', () => `<div id="root">${bodyHtml}</div>`);
}

function runWorker(): void {
  const data = workerData as WorkerInput;
  const { Wurda } = require(data.nodePkg) as {
    Wurda: {
      new (packs: Uint8Array[]): WasmCore;
      withInscriptionsPacks(packs: Uint8Array[], insPacks: Uint8Array[]): WasmCore;
    };
  };

  interface WasmCore {
    info(): { ok: true; result: InfoResult } | { ok: false; error: { code: string; message: string } };
    entry(req: { id_or_lemma: string; with_runes: boolean }):
      | { ok: true; result: { found: EntryDetail } | { ambiguous: unknown[] } }
      | { ok: false; error: { code: string; message: string } };
    inscription(id: string):
      | { ok: true; result: InscriptionResult }
      | { ok: false; error: { code: string; message: string } };
    free(): void;
  }

  const lexBytes = data.lexFiles.map((f) => new Uint8Array(fs.readFileSync(path.join(data.packsDir, f))));
  const insBytes = data.insFiles.map((f) => new Uint8Array(fs.readFileSync(path.join(data.packsDir, f))));
  const core = insBytes.length > 0 ? Wurda.withInscriptionsPacks(lexBytes, insBytes) : new Wurda(lexBytes);

  try {
    const infoEnv = core.info();
    if (!infoEnv.ok) {
      throw new Error(`info() failed in worker: ${infoEnv.error.message}`);
    }
    const packByLang = new Map<string, PackSummary>();
    for (const pack of infoEnv.result.packs) {
      for (const lang of pack.languages) {
        packByLang.set(lang, pack);
      }
    }
    const inscriptionSourceByCorpus = new Map<string, InscriptionSourceInfo>();
    const insPacks =
      (infoEnv.result as InfoResult & { inscriptions_packs?: Array<{ corpus_id?: string; source: InscriptionSourceInfo }> })
        .inscriptions_packs ?? [];
    for (const p of insPacks) {
      if (p.corpus_id) {
        inscriptionSourceByCorpus.set(p.corpus_id, p.source);
      }
    }
    if (infoEnv.result.inscriptions_pack?.source) {
      const legacyCorpus =
        (infoEnv.result.inscriptions_pack as { corpus_id?: string }).corpus_id ?? "scandinavia";
      if (!inscriptionSourceByCorpus.has(legacyCorpus)) {
        inscriptionSourceByCorpus.set(legacyCorpus, infoEnv.result.inscriptions_pack.source);
      }
    }

    const validEntryIds = new Set(data.allEntryIds);
    const validInscriptionIds = new Set(data.allInscriptionIds);
    const ogEntrySet = new Set(data.existingOgEntries);
    const ogInscriptionSet = new Set(data.existingOgInscriptions);
    const siteBase = data.siteUrl.replace(/\/+$/, "");

    const wordCtx = {
      validEntryIds,
      validInscriptionIds,
      packByLang,
      inscriptionSourceByCorpus,
    };

    const entries: EntryPageResult[] = [];
    const unmappedFallbackIds: string[] = [];

    const { hasOwnMeaning } = requireHasOwnMeaning();

    for (const id of data.entryIds) {
      let env = core.entry({ id_or_lemma: id, with_runes: true });
      let withoutRunesFallback = false;
      if (!env.ok && env.error.code === "unmapped_input") {
        env = core.entry({ id_or_lemma: id, with_runes: false });
        withoutRunesFallback = true;
        unmappedFallbackIds.push(id);
      }
      if (!env.ok || !("found" in env.result)) {
        const reason = env.ok ? "ambiguous" : `${env.error.code}: ${env.error.message}`;
        throw new Error(`Failed to load entry "${id}": ${reason}`);
      }
      const detail = env.result.found;
      const slash = id.indexOf("/");
      const lang = id.slice(0, slash);
      const slug = id.slice(slash + 1);
      const title = formatEntryPageTitle(detail);
      const description = formatWordDescription(detail);
      const canonicalUrl = `${siteBase}/entry/${id}`;
      const ogImage = ogEntrySet.has(id) ? `${siteBase}/og/entry/${id}.png` : undefined;
      const ogImageAlt = ogImage
        ? `${displayLemma(detail.lemma, detail.label)} (${languageLabel(detail.language)}, ${detail.label.kind})`
        : undefined;

      const entryHasMeaning = hasOwnMeaning(detail);
      const headHtml = applyHeadMeta(data.templateHtml, {
        title,
        description,
        canonicalUrl,
        ogUrl: canonicalUrl,
        noindex: !entryHasMeaning,
        ogImage,
        ogImageAlt,
      });
      const bodyHtml = renderWordPageBody(detail, wordCtx);
      const pageHtml = injectBody(headHtml, bodyHtml);
      fs.writeFileSync(path.join(data.distDir, "entry", lang, `${slug}.html`), pageHtml);

      entries.push({
        id,
        lang,
        hasOwnMeaning: entryHasMeaning,
        labelKind: detail.label.kind,
        withoutRunesFallback,
      });
    }

    const inscriptions: InscriptionPageResult[] = [];
    const labelCache = new Map<string, string>();

    for (const id of data.inscriptionIds) {
      const env = core.inscription(id);
      if (!env.ok) {
        throw new Error(`Failed to load inscription "${id}": ${env.error.code}: ${env.error.message}`);
      }
      const detail = env.result;
      const entryLabels: Record<string, string> = {};
      for (const tok of detail.tokens) {
        for (const link of tok.links) {
          if (link.entry in entryLabels) continue;
          const cached = labelCache.get(link.entry);
          if (cached !== undefined) {
            entryLabels[link.entry] = cached;
            continue;
          }
          const eEnv = core.entry({ id_or_lemma: link.entry, with_runes: false });
          if (eEnv.ok && "found" in eEnv.result) {
            const label = displayLemma(eEnv.result.found.lemma, eEnv.result.found.label);
            labelCache.set(link.entry, label);
            entryLabels[link.entry] = label;
          }
        }
      }

      const title = formatInscriptionPageTitle(detail);
      const description = formatInscriptionDescription(detail);
      const canonicalUrl = `${siteBase}/inscription/${id}`;
      const ogImage = ogInscriptionSet.has(id)
        ? `${siteBase}/og/inscription/${id}.png`
        : undefined;
      const ogImageAlt = ogImage
        ? `${detail.signum}${detail.object.object_type_en ? `, ${detail.object.object_type_en}` : ""}`
        : undefined;

      const headHtml = applyHeadMeta(data.templateHtml, {
        title,
        description,
        canonicalUrl,
        ogUrl: canonicalUrl,
        ogImage,
        ogImageAlt,
      });
      const bodyHtml = renderInscriptionPageBody(detail, {
        validEntryIds,
        validInscriptionIds,
        entryLabels,
      });
      const pageHtml = injectBody(headHtml, bodyHtml);
      fs.writeFileSync(path.join(data.distDir, "inscription", `${id}.html`), pageHtml);

      inscriptions.push({
        id,
        corpus: detail.corpus ?? null,
      });
    }

    const output: WorkerOutput = {
      entries,
      inscriptions,
      unmappedFallbackIds,
    };
    parentPort?.postMessage(output);
  } finally {
    core.free();
  }
}

import { hasOwnMeaning as hasOwnMeaningFn } from "./meta";
function requireHasOwnMeaning() {
  return { hasOwnMeaning: hasOwnMeaningFn };
}

runWorker();
