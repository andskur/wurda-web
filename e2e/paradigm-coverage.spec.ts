import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { buildParadigmView } from "../src/lib/paradigmGrid";
import type { Envelope, InfoResult, ParadigmForm, ParadigmResult, SearchResult } from "../src/wasm/pkg/web/types";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

interface NodeWurdaInstance {
  info(): Envelope<InfoResult, "info">;
  search(req: { query: string; mode: "headword"; limit: number }): Envelope<SearchResult, "search">;
  paradigm(id: string): Envelope<ParadigmResult, "forms">;
  free(): void;
}

interface NodeWurdaModule {
  Wurda: new (packs: Uint8Array[]) => NodeWurdaInstance;
}

const require = createRequire(import.meta.url);

function loadPackMeta(): { file: string } {
  const metaPath = path.resolve(process.cwd(), "public/packs/pack-meta.json");
  return JSON.parse(fs.readFileSync(metaPath, "utf8")) as { file: string };
}

test("every form in every pack entry appears exactly once across tables and leftover", () => {
  test.setTimeout(120_000);
  const packFile = FULL_PACK
    ? "wurda-lexicon-gem-pro-2026.10.01-1.wpk"
    : loadPackMeta().file;
  const packPath = path.resolve(process.cwd(), "public/packs", packFile);
  expect(fs.existsSync(packPath), `Missing pack at ${packPath}`).toBe(true);

  const wasmPath = path.resolve(process.cwd(), "src/wasm/pkg/nodejs/wurda_wasm.js");
  const { Wurda } = require(wasmPath) as NodeWurdaModule;
  const bytes = fs.readFileSync(packPath);
  const core = new Wurda([new Uint8Array(bytes)]);

  try {
    const infoEnv = core.info();
    expect(infoEnv.ok).toBe(true);
    if (!infoEnv.ok) return;
    const expectedEntries = infoEnv.result.packs.reduce((sum, p) => sum + p.counts.entries, 0);

    const alphabet = "abcdefghijklmnopqrstuvwxyz-";
    const visited = new Set<string>();
    const queue = Array.from(alphabet);
    const ids = new Set<string>();

    while (queue.length > 0) {
      const q = queue.shift()!;
      if (visited.has(q)) continue;
      visited.add(q);
      const res = core.search({ query: q, mode: "headword", limit: 100 });
      if (!res.ok) continue;
      for (const hit of res.result.hits) {
        ids.add(hit.entry_id);
      }
      if (res.result.truncated && q.length < 5) {
        for (const ch of "abcdefghijklmnopqrstuvwxyz- ") {
          queue.push(q + ch);
        }
      }
    }

    expect(ids.size).toBe(expectedEntries);

    let withForms = 0;
    let totalForms = 0;
    const leftoverEntries: { id: string; lemma: string; slots: string[] }[] = [];
    const errors: string[] = [];
    const pushError = (msg: string) => {
      if (errors.length < 20) errors.push(msg);
    };

    for (const id of Array.from(ids).sort()) {
      const parEnv = core.paradigm(id);
      if (!parEnv.ok) {
        pushError(`paradigm failed for ${id}: ${parEnv.error.message}`);
        continue;
      }

      const rows = parEnv.result.rows;
      if (rows.length > 0) withForms++;

      const view = buildParadigmView(rows);

      const inputRefs = new Set<ParadigmForm>();
      for (const row of rows) {
        for (const form of row.forms) {
          if (inputRefs.has(form)) {
            pushError(`duplicate input ref in ${id} slot ${row.slot}`);
          }
          inputRefs.add(form);
        }
      }

      const seen = new Map<ParadigmForm, number>();
      const record = (form: ParadigmForm) => {
        seen.set(form, (seen.get(form) ?? 0) + 1);
      };

      for (const item of view.summary) {
        for (const form of item.forms) record(form);
      }
      for (const table of view.tables) {
        for (const row of table.rows) {
          for (const cell of row.cells) {
            for (const form of cell) record(form);
          }
        }
      }
      for (const row of view.leftover) {
        if (row.label.includes("=") || row.label.includes("|")) {
          pushError(`raw feature syntax in leftover label for ${id}: ${row.label}`);
        }
        for (const form of row.forms) record(form);
      }

      if (seen.size !== inputRefs.size) {
        pushError(`form count mismatch for ${id}: seen=${seen.size} input=${inputRefs.size}`);
      }
      for (const form of inputRefs) {
        const count = seen.get(form);
        if (count !== 1) {
          pushError(`form ${form.form} count=${String(count)} in ${id}`);
        }
      }

      totalForms += inputRefs.size;
      if (view.leftover.length > 0) {
        leftoverEntries.push({
          id,
          lemma: parEnv.result.lemma,
          slots: view.leftover.map((l) => l.label),
        });
      }
    }

    expect(errors).toEqual([]);
    console.log(
      `PARADIGM_COVERAGE: pack=${packFile} checked=${ids.size} withForms=${withForms} totalForms=${totalForms} entriesWithLeftover=${leftoverEntries.length} leftover=${JSON.stringify(leftoverEntries)}`,
    );
  } finally {
    core.free();
  }
});
