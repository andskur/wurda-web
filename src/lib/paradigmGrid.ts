import type { DescendantNode, ParadigmForm, ParadigmRow } from "../wasm/pkg/web/types";

export interface NominalGrid {
  kind: "grid";
  cases: string[];
  numbers: string[];
  cells: Record<string, Record<string, ParadigmForm[]>>;
}

export interface FlatRows {
  kind: "rows";
  rows: ParadigmRow[];
}

export type ParadigmViewData = NominalGrid | FlatRows;

export function parseSlotFeatures(slot: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of slot.split("|")) {
    const eq = part.indexOf("=");
    if (eq > 0) {
      out[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
    }
  }
  return out;
}

export function buildParadigmView(rows: ParadigmRow[]): ParadigmViewData {
  if (rows.length === 0) return { kind: "rows", rows };
  const parsed = rows.map((row) => ({ row, feats: parseSlotFeatures(row.slot) }));
  const allNominal = parsed.every(
    ({ feats }) => feats.Case && feats.Number && Object.keys(feats).length === 2,
  );
  if (!allNominal) {
    return { kind: "rows", rows };
  }

  const cases: string[] = [];
  const numbers: string[] = [];
  const cells: Record<string, Record<string, ParadigmForm[]>> = {};

  for (const { row, feats } of parsed) {
    const c = feats.Case;
    const n = feats.Number;
    if (!cases.includes(c)) cases.push(c);
    if (!numbers.includes(n)) numbers.push(n);
    cells[c] ??= {};
    cells[c][n] = row.forms;
  }

  return { kind: "grid", cases, numbers, cells };
}

export interface FlatDescendant {
  node: DescendantNode;
  depth: number;
  key: string;
}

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
      if (depth > options.maxDepth || items.length >= options.maxNodes) {
        truncated = true;
        continue;
      }
      const key = `${prefix}${i}`;
      items.push({ node, depth, key });
      if (node.children.length > 0) {
        walk(node.children, depth + 1, `${key}.`);
      }
    }
  }

  walk(nodes, 0, "");
  return { items, totalSeen, truncated };
}
