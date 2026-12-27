import type { DescendantNode, ParadigmForm, ParadigmRow } from "../wasm/pkg/web/types";

export interface ParadigmSummaryItem { label: string; forms: ParadigmForm[]; }
export interface ParadigmTableRow { label: string; cells: ParadigmForm[][]; }
export interface ParadigmTableBlock {
  id: string;
  title: string | null;
  cornerHeader: string;
  columns: string[];
  rows: ParadigmTableRow[];
}
export interface LeftoverSlotRow { slot: string; label: string; forms: ParadigmForm[]; }
export type ParadigmKind = "verb" | "adjective" | "gendered" | "nominal" | "other";
export interface ParadigmMediopassiveData {
  summary: ParadigmSummaryItem[];
  tables: ParadigmTableBlock[];
}
export interface ParadigmViewData {
  kind: ParadigmKind;
  summary: ParadigmSummaryItem[];
  tables: ParadigmTableBlock[];
  mediopassive?: ParadigmMediopassiveData;
  leftover: LeftoverSlotRow[];
}

const HUMAN_SLOT_TABLE: readonly (readonly [string, string, string])[] = [
  ["Strength", "Strong", "strong"], ["Strength", "Weak", "weak"],
  ["Degree", "Pos", "positive"], ["Degree", "Cmp", "comparative"], ["Degree", "Sup", "superlative"],
  ["Gender", "Masc", "masculine"], ["Gender", "Fem", "feminine"], ["Gender", "Neut", "neuter"],
  ["Case", "Nom", "nominative"], ["Case", "Voc", "vocative"], ["Case", "Acc", "accusative"],
  ["Case", "Gen", "genitive"], ["Case", "Dat", "dative"], ["Case", "Ins", "instrumental"],
  ["Person", "1", "1st person"], ["Person", "2", "2nd person"], ["Person", "3", "3rd person"],
  ["Number", "Sing", "singular"], ["Number", "Dual", "dual"], ["Number", "Plur", "plural"],
  ["Tense", "Pres", "present"], ["Tense", "Past", "past"],
  ["Mood", "Ind", "indicative"], ["Mood", "Sub", "subjunctive"], ["Mood", "Imp", "imperative"],
  ["Voice", "Act", "active"], ["Voice", "Pass", "passive"], ["Voice", "Mid", "mediopassive"],
  ["Definite", "Ind", "indefinite"], ["Definite", "Def", "definite"],
  ["VerbForm", "Inf", "infinitive"], ["VerbForm", "Part", "participle"],
];

const VERB_ROWS: readonly (readonly [string, string, string])[] = [
  ["1st sg", "1", "Sing"], ["2nd sg", "2", "Sing"], ["3rd sg", "3", "Sing"],
  ["1st du", "1", "Dual"], ["2nd du", "2", "Dual"],
  ["1st pl", "1", "Plur"], ["2nd pl", "2", "Plur"], ["3rd pl", "3", "Plur"],
  // Old English has one form for all persons of the plural and of the subjunctive.
  ["Singular", "", "Sing"], ["Plural", "", "Plur"],
];
const VERB_BLOCKS = [
  { id: "present-active", title: "Present active", tense: "Pres", voice: "Act", moods: ["Ind", "Sub", "Imp"], columns: ["Indicative", "Subjunctive", "Imperative"] },
  { id: "past-active", title: "Past active", tense: "Past", voice: "Act", moods: ["Ind", "Sub"], columns: ["Indicative", "Subjunctive"] },
  { id: "present-passive", title: "Present passive", tense: "Pres", voice: "Pass", moods: ["Ind", "Sub"], columns: ["Indicative", "Subjunctive"] },
] as const;
const VERB_MID_BLOCKS = [
  { id: "present-mid", title: "Present mediopassive (-sk)", tense: "Pres", voice: "Mid", moods: ["Ind", "Sub", "Imp"], columns: ["Indicative", "Subjunctive", "Imperative"] },
  { id: "past-mid", title: "Past mediopassive (-sk)", tense: "Past", voice: "Mid", moods: ["Ind", "Sub"], columns: ["Indicative", "Subjunctive"] },
] as const;

const GENDER_COLS: readonly (readonly [string, string])[] = [["Masc", "Masculine"], ["Fem", "Feminine"], ["Neut", "Neuter"]];
const GENDER_LABELS = GENDER_COLS.map(([, l]) => l);
const GENDERED_CASES: readonly (readonly [string, string])[] = [
  ["Nom", "Nominative"], ["Acc", "Accusative"], ["Gen", "Genitive"], ["Dat", "Dative"], ["Ins", "Instrumental"],
];
const GENDERED_ROWS: readonly (readonly [string, string, string])[] = (
  [["Sing", "sg"], ["Dual", "du"], ["Plur", "pl"]] as const
).flatMap(([nv, abbr]) => GENDERED_CASES.map(([cv, label]) => [`${label} ${abbr}`, cv, nv] as const));
const GENDERED_ROW_LABELS = GENDERED_ROWS.map(([l]) => l);

const NOMINAL_CASES: readonly (readonly [string, string])[] = [
  ["Nom", "Nominative"], ["Voc", "Vocative"], ["Acc", "Accusative"],
  ["Gen", "Genitive"], ["Dat", "Dative"], ["Ins", "Instrumental"],
];
const NOMINAL_NUMS: readonly (readonly [string, string])[] = [["Sing", "Singular"], ["Dual", "Dual"], ["Plur", "Plural"]];
const NOMINAL_DEF_COLS: readonly (readonly [string, string, string])[] = [
  ["Sing", "Ind", "Sg ind."],
  ["Sing", "Def", "Sg def."],
  ["Dual", "Ind", "Du ind."],
  ["Dual", "Def", "Du def."],
  ["Plur", "Ind", "Pl ind."],
  ["Plur", "Def", "Pl def."],
];

function parseUdPairs(slot: string): [string, string][] | null {
  if (!slot) return null;
  const pairs: [string, string][] = [];
  const seen = new Set<string>();
  for (const part of slot.split("|")) {
    const eq = part.indexOf("=");
    if (eq <= 0) return null;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (!key || !val || seen.has(key)) return null;
    seen.add(key);
    pairs.push([key, val]);
  }
  return pairs.length > 0 ? pairs : null;
}

export function parseSlotFeatures(slot: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of slot.split("|")) {
    const eq = part.indexOf("=");
    if (eq > 0) {
      const k = part.slice(0, eq).trim();
      const v = part.slice(eq + 1).trim();
      if (k && v) out[k] = v;
    }
  }
  return out;
}

export function humanSlot(slot: string): string {
  const pairs = parseUdPairs(slot);
  if (!pairs) {
    const parts = slot
      .split(/[|._\s]+/)
      .map((part) => {
        const eq = part.indexOf("=");
        return (eq >= 0 ? part.slice(eq + 1) : part).trim().toLowerCase().replace(/[_-]+/g, " ");
      })
      .filter(Boolean);
    return parts.length > 0 ? parts.join(" ") : "other form";
  }
  const map = new Map(pairs);
  const words: string[] = [];
  const used = new Set<string>();
  for (const [tk, tv, label] of HUMAN_SLOT_TABLE) {
    if (map.get(tk) === tv) { words.push(label); used.add(tk); }
  }
  for (const [k, v] of pairs) {
    if (used.has(k) || (k === "VerbForm" && v === "Fin")) continue;
    const cleaned = v.toLowerCase().replace(/[_-]+/g, " ").trim();
    if (cleaned) words.push(cleaned);
  }
  return words.length > 0 ? words.join(" ") : "other form";
}

function emptyGrid(r: number, c: number): ParadigmForm[][][] {
  return Array.from({ length: r }, () => Array.from({ length: c }, () => [] as ParadigmForm[]));
}

function finalizeTable(
  id: string, title: string | null, cornerHeader: string,
  columns: string[], rowLabels: readonly string[], grid: ParadigmForm[][][],
): ParadigmTableBlock | null {
  const rows: ParadigmTableRow[] = [];
  for (let i = 0; i < rowLabels.length; i++) {
    if (grid[i].some((c) => c.length > 0)) rows.push({ label: rowLabels[i], cells: grid[i] });
  }
  return rows.length > 0 ? { id, title, cornerHeader, columns, rows } : null;
}

function collectLeftover(rows: ParadigmRow[], used: boolean[]): LeftoverSlotRow[] {
  const out: LeftoverSlotRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (!used[i]) out.push({ slot: rows[i].slot, label: humanSlot(rows[i].slot), forms: [...rows[i].forms] });
  }
  return out;
}

function buildSummary(entries: [string, ParadigmForm[]][]): ParadigmSummaryItem[] {
  return entries.filter(([, forms]) => forms.length > 0).map(([label, forms]) => ({ label, forms }));
}

function buildVerbView(rows: ParadigmRow[], parsed: (Map<string, string> | null)[]): ParadigmViewData {
  const used = new Array<boolean>(rows.length).fill(false);
  const inf: ParadigmForm[] = [], datInf: ParadigmForm[] = [], presPart: ParadigmForm[] = [], pastPart: ParadigmForm[] = [];
  const midInf: ParadigmForm[] = [], midPresPart: ParadigmForm[] = [], midPastPart: ParadigmForm[] = [];
  const grids = VERB_BLOCKS.map((b) => emptyGrid(VERB_ROWS.length, b.moods.length));
  const midGrids = VERB_MID_BLOCKS.map((b) => emptyGrid(VERB_ROWS.length, b.moods.length));

  for (let i = 0; i < rows.length; i++) {
    const m = parsed[i];
    const forms = rows[i].forms;
    if (!m || forms.length === 0) continue;
    const vf = m.get("VerbForm");
    const voice = m.get("Voice");
    if (m.size === 1 && vf === "Inf") { inf.push(...forms); used[i] = true; continue; }
    if (m.size === 2 && vf === "Inf" && m.get("Case") === "Dat") { datInf.push(...forms); used[i] = true; continue; }
    if (m.size === 2 && vf === "Inf" && voice === "Mid") { midInf.push(...forms); used[i] = true; continue; }
    if (m.size === 2 && vf === "Part") {
      if (m.get("Tense") === "Pres") { presPart.push(...forms); used[i] = true; continue; }
      if (m.get("Tense") === "Past") { pastPart.push(...forms); used[i] = true; continue; }
    }
    if (m.size === 3 && vf === "Part" && voice === "Mid") {
      if (m.get("Tense") === "Pres") { midPresPart.push(...forms); used[i] = true; continue; }
      if (m.get("Tense") === "Past") { midPastPart.push(...forms); used[i] = true; continue; }
    }
    const person = m.get("Person") ?? "";
    if (m.size !== (person ? 6 : 5) || vf !== "Fin") continue;
    const rIdx = VERB_ROWS.findIndex(([, p, n]) => p === person && n === m.get("Number"));
    if (rIdx < 0) continue;
    const bIdx = VERB_BLOCKS.findIndex((b) => b.tense === m.get("Tense") && b.voice === voice);
    if (bIdx >= 0) {
      const cIdx = (VERB_BLOCKS[bIdx].moods as readonly string[]).indexOf(m.get("Mood") ?? "");
      if (cIdx >= 0) { grids[bIdx][rIdx][cIdx].push(...forms); used[i] = true; }
      continue;
    }
    const mbIdx = VERB_MID_BLOCKS.findIndex((b) => b.tense === m.get("Tense") && b.voice === voice);
    if (mbIdx >= 0) {
      const cIdx = (VERB_MID_BLOCKS[mbIdx].moods as readonly string[]).indexOf(m.get("Mood") ?? "");
      if (cIdx >= 0) { midGrids[mbIdx][rIdx][cIdx].push(...forms); used[i] = true; }
    }
  }

  const rowLabels = VERB_ROWS.map(([l]) => l);
  const tables = VERB_BLOCKS.flatMap((b, i) => {
    const t = finalizeTable(b.id, b.title, "", [...b.columns], rowLabels, grids[i]);
    return t ? [t] : [];
  });
  const midSummary = buildSummary([
    ["Infinitive", midInf],
    ["Present participle", midPresPart],
    ["Past participle", midPastPart],
  ]);
  const midTables = VERB_MID_BLOCKS.flatMap((b, i) => {
    const t = finalizeTable(b.id, b.title, "", [...b.columns], rowLabels, midGrids[i]);
    return t ? [t] : [];
  });
  const result: ParadigmViewData = {
    kind: "verb",
    summary: buildSummary([["Infinitive", inf], ["Inflected infinitive", datInf], ["Present participle", presPart], ["Past participle", pastPart]]),
    tables,
    leftover: collectLeftover(rows, used),
  };
  if (midSummary.length > 0 || midTables.length > 0) {
    result.mediopassive = { summary: midSummary, tables: midTables };
  }
  return result;
}

function buildAdjectiveView(rows: ParadigmRow[], parsed: (Map<string, string> | null)[]): ParadigmViewData {
  const used = new Array<boolean>(rows.length).fill(false);
  const cmp: ParadigmForm[] = [], sup: ParadigmForm[] = [];
  const strong = emptyGrid(GENDERED_ROWS.length, GENDER_COLS.length);
  const weak = emptyGrid(GENDERED_ROWS.length, GENDER_COLS.length);

  for (let i = 0; i < rows.length; i++) {
    const m = parsed[i];
    const forms = rows[i].forms;
    if (!m || forms.length === 0) continue;
    if (m.size === 1) {
      if (m.get("Degree") === "Cmp") { cmp.push(...forms); used[i] = true; continue; }
      if (m.get("Degree") === "Sup") { sup.push(...forms); used[i] = true; continue; }
    }
    if (m.size !== 4) continue;
    const rIdx = GENDERED_ROWS.findIndex(([, cv, nv]) => cv === m.get("Case") && nv === m.get("Number"));
    const cIdx = GENDER_COLS.findIndex(([gv]) => gv === m.get("Gender"));
    if (rIdx < 0 || cIdx < 0) continue;
    if (m.get("Strength") === "Strong") { strong[rIdx][cIdx].push(...forms); used[i] = true; }
    else if (m.get("Strength") === "Weak") { weak[rIdx][cIdx].push(...forms); used[i] = true; }
  }

  const tables = ([["strong", "Strong", strong], ["weak", "Weak", weak]] as const).flatMap(([id, title, g]) => {
    const t = finalizeTable(id, title, "", GENDER_LABELS, GENDERED_ROW_LABELS, g);
    return t ? [t] : [];
  });
  return { kind: "adjective", summary: buildSummary([["Comparative", cmp], ["Superlative", sup]]), tables, leftover: collectLeftover(rows, used) };
}

function buildGenderedView(rows: ParadigmRow[], parsed: (Map<string, string> | null)[]): ParadigmViewData {
  const used = new Array<boolean>(rows.length).fill(false);
  const grid = emptyGrid(GENDERED_ROWS.length, GENDER_COLS.length);
  for (let i = 0; i < rows.length; i++) {
    const m = parsed[i];
    const forms = rows[i].forms;
    if (!m || m.size !== 3 || forms.length === 0) continue;
    const rIdx = GENDERED_ROWS.findIndex(([, cv, nv]) => cv === m.get("Case") && nv === m.get("Number"));
    const cIdx = GENDER_COLS.findIndex(([gv]) => gv === m.get("Gender"));
    if (rIdx >= 0 && cIdx >= 0) { grid[rIdx][cIdx].push(...forms); used[i] = true; }
  }
  const table = finalizeTable("gendered", null, "", GENDER_LABELS, GENDERED_ROW_LABELS, grid);
  return { kind: "gendered", summary: [], tables: table ? [table] : [], leftover: collectLeftover(rows, used) };
}

function buildNominalView(rows: ParadigmRow[], parsed: (Map<string, string> | null)[]): ParadigmViewData {
  const used = new Array<boolean>(rows.length).fill(false);
  const hasDefinite = parsed.some((m) => m?.has("Definite"));
  if (hasDefinite) {
    const raw = emptyGrid(NOMINAL_CASES.length, NOMINAL_DEF_COLS.length);
    const active = new Array<boolean>(NOMINAL_DEF_COLS.length).fill(false);
    for (let i = 0; i < rows.length; i++) {
      const m = parsed[i];
      const forms = rows[i].forms;
      if (!m || m.size !== 3 || forms.length === 0) continue;
      const rIdx = NOMINAL_CASES.findIndex(([cv]) => cv === m.get("Case"));
      const cIdx = NOMINAL_DEF_COLS.findIndex(
        ([nv, dv]) => nv === m.get("Number") && dv === m.get("Definite"),
      );
      if (rIdx >= 0 && cIdx >= 0) { raw[rIdx][cIdx].push(...forms); active[cIdx] = true; used[i] = true; }
    }
    const idxs = NOMINAL_DEF_COLS.map((_, j) => j).filter((j) => active[j]);
    const table = finalizeTable(
      "nominal-definite",
      null,
      "Case",
      idxs.map((j) => NOMINAL_DEF_COLS[j][2]),
      NOMINAL_CASES.map(([, l]) => l),
      raw.map((row) => idxs.map((j) => row[j])),
    );
    return { kind: "nominal", summary: [], tables: table ? [table] : [], leftover: collectLeftover(rows, used) };
  }
  const raw = emptyGrid(NOMINAL_CASES.length, NOMINAL_NUMS.length);
  const active = new Array<boolean>(NOMINAL_NUMS.length).fill(false);
  for (let i = 0; i < rows.length; i++) {
    const m = parsed[i];
    const forms = rows[i].forms;
    if (!m || m.size !== 2 || forms.length === 0) continue;
    const rIdx = NOMINAL_CASES.findIndex(([cv]) => cv === m.get("Case"));
    const cIdx = NOMINAL_NUMS.findIndex(([nv]) => nv === m.get("Number"));
    if (rIdx >= 0 && cIdx >= 0) { raw[rIdx][cIdx].push(...forms); active[cIdx] = true; used[i] = true; }
  }
  const idxs = NOMINAL_NUMS.map((_, j) => j).filter((j) => active[j]);
  const table = finalizeTable(
    "nominal", null, "Case", idxs.map((j) => NOMINAL_NUMS[j][1]),
    NOMINAL_CASES.map(([, l]) => l), raw.map((row) => idxs.map((j) => row[j])),
  );
  return { kind: "nominal", summary: [], tables: table ? [table] : [], leftover: collectLeftover(rows, used) };
}

export function buildParadigmView(rows: ParadigmRow[]): ParadigmViewData {
  if (rows.length === 0) return { kind: "other", summary: [], tables: [], leftover: [] };
  const parsed = rows.map((row) => {
    const pairs = parseUdPairs(row.slot);
    return pairs ? new Map(pairs) : null;
  });
  if (parsed.some((m) => m?.has("VerbForm"))) return buildVerbView(rows, parsed);
  if (parsed.some((m) => m?.has("Strength") || m?.has("Degree"))) return buildAdjectiveView(rows, parsed);
  if (parsed.some((m) => m?.size === 3 && m.has("Case") && m.has("Gender") && m.has("Number"))) {
    return buildGenderedView(rows, parsed);
  }
  if (
    parsed.some(
      (m) =>
        (m?.size === 2 && m.has("Case") && m.has("Number")) ||
        (m?.size === 3 && m.has("Case") && m.has("Number") && m.has("Definite")),
    )
  ) {
    return buildNominalView(rows, parsed);
  }
  return {
    kind: "other",
    summary: [],
    tables: [],
    leftover: rows.map((row) => ({ slot: row.slot, label: humanSlot(row.slot), forms: [...row.forms] })),
  };
}

export function formatTableAsTsv(table: ParadigmTableBlock): string {
  const header = [table.cornerHeader, ...table.columns].join("\t");
  const lines = table.rows.map((row) =>
    [row.label, ...row.cells.map((cell) => (cell.length === 0 ? "–" : cell.map((f) => f.form).join(", ")))].join("\t"),
  );
  return [header, ...lines].join("\n");
}

export function formatLeftoverAsTsv(rows: LeftoverSlotRow[]): string {
  const lines = rows.map((row) =>
    [row.label, row.forms.length === 0 ? "–" : row.forms.map((f) => f.form).join(", ")].join("\t"),
  );
  return ["Slot\tForms", ...lines].join("\n");
}

export interface FlatDescendant { node: DescendantNode; depth: number; key: string; }

export function flattenDescendants(
  nodes: DescendantNode[],
  options: { maxDepth: number; maxNodes: number },
): { items: FlatDescendant[]; totalSeen: number; truncated: boolean } {
  const items: FlatDescendant[] = [];
  let totalSeen = 0;
  let truncated = false;
  function walk(list: DescendantNode[], depth: number, prefix: string): void {
    for (let i = 0; i < list.length; i++) {
      const node = list[i];
      totalSeen++;
      if (depth > options.maxDepth || items.length >= options.maxNodes) { truncated = true; continue; }
      const key = `${prefix}${i}`;
      items.push({ node, depth, key });
      if (node.children.length > 0) walk(node.children, depth + 1, `${key}.`);
    }
  }
  walk(nodes, 0, "");
  return { items, totalSeen, truncated };
}
