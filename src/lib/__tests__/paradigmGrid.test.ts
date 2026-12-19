import { describe, expect, it } from "vitest";

import { buildParadigmView, flattenDescendants, parseSlotFeatures } from "../paradigmGrid";
import type { DescendantNode, Label, ParadigmRow } from "../../wasm/pkg/web/types";

const recon: Label = { kind: "reconstructed", inscriptions: [], checked_against: null };

function makeRow(slot: string, form: string): ParadigmRow {
  return { slot, forms: [{ form, origin: "pack", rune_keys: [], label: recon }] };
}

function makeDesc(lang: string, term: string, children: DescendantNode[] = []): DescendantNode {
  return {
    lang,
    term,
    target_id: null,
    uncertain: false,
    source: { kind: "wiktionary" },
    review: { status: "imported", by: null, date: null },
    children,
  };
}

describe("paradigmGrid", () => {
  it("parses UD slot features", () => {
    expect(parseSlotFeatures("Case=Nom|Number=Sing")).toEqual({ Case: "Nom", Number: "Sing" });
    expect(parseSlotFeatures("nom.sg")).toEqual({});
  });

  it("builds a Case x Number grid for nominal rows and preserves non-nominal rows", () => {
    const grid = buildParadigmView([
      makeRow("Case=Nom|Number=Sing", "wulfaz"),
      makeRow("Case=Nom|Number=Plur", "wulfōs"),
      makeRow("Case=Acc|Number=Sing", "wulfą"),
    ]);
    expect(grid.kind).toBe("grid");
    if (grid.kind === "grid") {
      expect(grid.cases).toEqual(["Nom", "Acc"]);
      expect(grid.numbers).toEqual(["Sing", "Plur"]);
      expect(grid.cells.Nom.Plur[0].form).toBe("wulfōs");
      expect(grid.cells.Acc.Plur).toBeUndefined();
    }

    const flat = buildParadigmView([makeRow("Mood=Ind|Tense=Pres|Number=Sing|Person=1", "berō")]);
    expect(flat.kind).toBe("rows");
  });

  it("caps descendants tree by depth and node count", () => {
    const tree = [
      makeDesc("ang", "wulf", [makeDesc("enm", "wolf", [makeDesc("en", "wolf")])]),
      makeDesc("non", "úlfr"),
    ];
    const capped = flattenDescendants(tree, { maxDepth: 1, maxNodes: 2 });
    expect(capped.items.map((x) => `${x.depth}:${x.node.term}`)).toEqual(["0:wulf", "1:wolf"]);
    expect(capped.truncated).toBe(true);

    const full = flattenDescendants(tree, { maxDepth: 5, maxNodes: 20 });
    expect(full.items).toHaveLength(4);
    expect(full.truncated).toBe(false);
  });
});
