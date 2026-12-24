import { describe, expect, it } from "vitest";

import {
  buildParadigmView,
  flattenDescendants,
  formatLeftoverAsTsv,
  formatTableAsTsv,
  humanSlot,
  parseSlotFeatures,
  type ParadigmViewData,
} from "../paradigmGrid";
import type { DescendantNode, Label, ParadigmForm, ParadigmResult, ParadigmRow } from "../../wasm/pkg/web/types";

import berganaFixture from "./fixtures/bergana.json";
import ekFixture from "./fixtures/ek.json";
import farnonaFixture from "./fixtures/farnona.json";
import godazFixture from "./fixtures/godaz.json";
import hwarjazFixture from "./fixtures/hwarjaz.json";
import saFixture from "./fixtures/sa.json";
import wulfazFixture from "./fixtures/wulfaz.json";

const recon: Label = { kind: "reconstructed", inscriptions: [], checked_against: null };
const makeRow = (slot: string, form: string): ParadigmRow => ({
  slot,
  forms: [{ form, origin: "generated", rune_keys: [], label: recon }],
});
const makeDesc = (lang: string, term: string, children: DescendantNode[] = []): DescendantNode => ({
  lang, term, target_id: null, uncertain: false,
  source: { kind: "wiktionary" }, review: { status: "imported", by: null, date: null }, children,
});
const fixtureRows = (f: { result: ParadigmResult }): ParadigmRow[] => f.result.rows;

function rowText(view: ParadigmViewData, tableId: string, rowLabel: string): string[] {
  const row = view.tables.find((t) => t.id === tableId)?.rows.find((r) => r.label === rowLabel);
  if (!row) throw new Error(`Missing row ${rowLabel} in ${tableId}`);
  return row.cells.map((c) => (c.length === 0 ? "–" : c.map((f) => f.form).join(", ")));
}

function assertExactlyOnce(rows: ParadigmRow[], view: ParadigmViewData): void {
  const inputs = new Set<ParadigmForm>();
  for (const r of rows) for (const f of r.forms) { expect(inputs.has(f)).toBe(false); inputs.add(f); }
  const seen = new Map<ParadigmForm, number>();
  const add = (f: ParadigmForm) => seen.set(f, (seen.get(f) ?? 0) + 1);
  for (const s of view.summary) for (const f of s.forms) add(f);
  for (const t of view.tables) for (const r of t.rows) for (const c of r.cells) for (const f of c) add(f);
  for (const l of view.leftover) {
    expect(l.label).not.toMatch(/[=|]/);
    for (const f of l.forms) add(f);
  }
  expect(seen.size).toBe(inputs.size);
  for (const f of inputs) expect(seen.get(f)).toBe(1);
}

describe("paradigmGrid", () => {
  it("parses UD slot features and formats human-readable labels", () => {
    expect(parseSlotFeatures("Case=Nom|Number=Sing")).toEqual({ Case: "Nom", Number: "Sing" });
    expect(parseSlotFeatures("nom.sg")).toEqual({});
    expect(humanSlot("Mood=Ind|Number=Sing|Person=1|Tense=Pres|VerbForm=Fin|Voice=Act")).toBe("1st person singular present indicative active");
    expect(humanSlot("Mood=Ind|Number=Sing|Person=1|Tense=Past|VerbForm=Fin|Voice=Pass")).toBe("1st person singular past indicative passive");
    expect(humanSlot("Case=Acc")).toBe("accusative");
    expect(humanSlot("Case=Nom|Gender=Masc|Number=Sing|Strength=Strong")).toBe("strong masculine nominative singular");
    expect(humanSlot("VerbForm=Inf")).toBe("infinitive");
    expect(humanSlot("VerbForm=Part|Tense=Pres")).toBe("present participle");
    expect(humanSlot("Degree=Cmp")).toBe("comparative");
    expect(humanSlot("Degree=Sup")).toBe("superlative");
    expect(humanSlot("Case=Loc|CustomFeat=Special_Val")).toBe("loc special val");
  });

  it("builds verb tables for farnōną and berganą", () => {
    const fRows = fixtureRows(farnonaFixture as { result: ParadigmResult });
    const f = buildParadigmView(fRows);
    expect(f.kind).toBe("verb");
    expect(f.leftover).toHaveLength(0);
    expect(f.summary.map((s) => `${s.label} ${s.forms.map((x) => x.form).join(", ")}`)).toEqual([
      "Infinitive farnōną", "Present participle farnōndz", "Past participle farnōdaz",
    ]);
    expect(f.tables.map((t) => [t.title, t.columns])).toEqual([
      ["Present active", ["Indicative", "Subjunctive", "Imperative"]],
      ["Past active", ["Indicative", "Subjunctive"]],
      ["Present passive", ["Indicative", "Subjunctive"]],
    ]);
    expect(f.tables[0].rows.map((r) => [r.label, ...rowText(f, "present-active", r.label)])).toEqual([
      ["1st sg", "farnō", "farnǭ", "–"], ["2nd sg", "farnōsi", "farnōs", "farnō"],
      ["3rd sg", "farnōþi", "farnō", "farnōþau"], ["1st du", "farnōs", "farnōw", "–"],
      ["2nd du", "farnōþiz", "farnōþiz", "farnōþiz"], ["1st pl", "farnōmaz", "farnōm", "–"],
      ["2nd pl", "farnōþ", "farnōþ", "farnōþ"], ["3rd pl", "farnōnþi", "farnōn", "farnōnþau"],
    ]);
    expect(rowText(f, "past-active", "1st sg")).toEqual(["farnōdǭ", "farnōdēdį̄"]);
    expect(rowText(f, "present-passive", "1st sg")).toEqual(["farnōi", "–"]);
    expect(rowText(f, "present-passive", "2nd sg")).toEqual(["farnōsai", "farnōsau"]);
    assertExactlyOnce(fRows, f);

    const bRows = fixtureRows(berganaFixture as { result: ParadigmResult });
    const b = buildParadigmView(bRows);
    expect(b.kind).toBe("verb");
    expect(b.tables.map((t) => t.title)).toEqual(["Present active", "Past active", "Present passive"]);
    expect(b.leftover).toHaveLength(0);
    assertExactlyOnce(bRows, b);
  });

  it("builds Strong/Weak tables for gōdaz and determiner hwarjaz", () => {
    const gRows = fixtureRows(godazFixture as { result: ParadigmResult });
    const g = buildParadigmView(gRows);
    expect(g.kind).toBe("adjective");
    expect(g.leftover).toHaveLength(0);
    expect(g.summary.map((s) => `${s.label} ${s.forms.map((x) => x.form).join(", ")}`)).toEqual([
      "Comparative batizô", "Superlative batistaz",
    ]);
    expect(g.tables.map((t) => t.title)).toEqual(["Strong", "Weak"]);
    expect(g.tables[0].columns).toEqual(["Masculine", "Feminine", "Neuter"]);
    expect(g.tables[0].rows).toHaveLength(10);
    expect(g.tables[1].rows).toHaveLength(10);
    assertExactlyOnce(gRows, g);

    const hRows = fixtureRows(hwarjazFixture as { result: ParadigmResult });
    const h = buildParadigmView(hRows);
    expect(h.kind).toBe("adjective");
    expect(h.leftover).toHaveLength(0);
    expect(rowText(h, "strong", "Accusative sg")[2]).toBe("hwarją, hwarjat, hwarjatō");
    assertExactlyOnce(hRows, h);
  });

  it("builds gendered table for sa and ordered nominal tables for ek and wulfaz", () => {
    const saRows = fixtureRows(saFixture as { result: ParadigmResult });
    const sa = buildParadigmView(saRows);
    expect(sa.kind).toBe("gendered");
    expect(sa.summary).toHaveLength(0);
    expect(sa.leftover).toHaveLength(0);
    expect(sa.tables).toHaveLength(1);
    expect(sa.tables[0].title).toBeNull();
    expect(sa.tables[0].columns).toEqual(["Masculine", "Feminine", "Neuter"]);
    expect(rowText(sa, "gendered", "Nominative sg")).toEqual(["sa", "sō", "þat"]);
    assertExactlyOnce(saRows, sa);

    const ekRows = fixtureRows(ekFixture as { result: ParadigmResult });
    const ek = buildParadigmView(ekRows);
    expect(ek.kind).toBe("nominal");
    expect(ek.tables[0].columns).toEqual(["Singular", "Dual", "Plural"]);
    expect(ek.tables[0].rows.map((r) => r.label)).toEqual(["Nominative", "Accusative", "Dative", "Instrumental"]);
    assertExactlyOnce(ekRows, ek);

    const wRows = fixtureRows(wulfazFixture as { result: ParadigmResult });
    const w = buildParadigmView(wRows);
    expect(w.kind).toBe("nominal");
    expect(w.tables[0].columns).toEqual(["Singular", "Plural"]);
    expect(w.tables[0].rows.map((r) => r.label)).toEqual([
      "Nominative", "Vocative", "Accusative", "Genitive", "Dative", "Instrumental",
    ]);
    expect(rowText(w, "nominal", "Nominative")).toEqual(["wulfaz", "wulfōz, wulfōs"]);
    assertExactlyOnce(wRows, w);
  });

  it("handles empty drops, optional dual, nominal ordering, and leftover rows", () => {
    const vRows = [
      makeRow("VerbForm=Inf", "testaną"),
      makeRow("Mood=Ind|Number=Sing|Person=1|Tense=Pres|VerbForm=Fin|Voice=Act", "testō"),
      makeRow("Mood=Ind|Number=Sing|Person=1|Tense=Past|VerbForm=Fin|Voice=Pass", "testa-extra"),
    ];
    const v = buildParadigmView(vRows);
    expect(v.tables).toHaveLength(1);
    expect(v.tables[0].rows.map((r) => r.label)).toEqual(["1st sg"]);
    expect(v.leftover.map((l) => l.label)).toEqual(["1st person singular past indicative passive"]);
    assertExactlyOnce(vRows, v);

    const aRows = [
      makeRow("Case=Nom|Gender=Masc|Number=Sing|Strength=Strong", "mīnaz"),
      makeRow("Case=Nom|Gender=Masc|Number=Dual|Strength=Strong", "mīnad"),
    ];
    const a = buildParadigmView(aRows);
    expect(a.tables.map((t) => t.title)).toEqual(["Strong"]);
    expect(a.tables[0].rows.map((r) => r.label)).toEqual(["Nominative sg", "Nominative du"]);
    assertExactlyOnce(aRows, a);

    const nRows = [
      makeRow("Case=Ins|Number=Sing", "wulfō"), makeRow("Case=Acc|Number=Sing", "wulfą"),
      makeRow("Case=Voc|Number=Sing", "wulf"), makeRow("Case=Nom|Number=Sing", "wulfaz"),
    ];
    const n = buildParadigmView(nRows);
    expect(n.tables[0].rows.map((r) => r.label)).toEqual(["Nominative", "Vocative", "Accusative", "Instrumental"]);
    assertExactlyOnce(nRows, n);

    const cRows = [makeRow("Case=Acc", "sek")];
    const c = buildParadigmView(cRows);
    expect(c.kind).toBe("other");
    expect(c.leftover.map((l) => l.label)).toEqual(["accusative"]);
    assertExactlyOnce(cRows, c);
    expect(buildParadigmView([])).toEqual({ kind: "other", summary: [], tables: [], leftover: [] });
  });

  it("formats tables and leftover rows as TSV", () => {
    const f = buildParadigmView(fixtureRows(farnonaFixture as { result: ParadigmResult }));
    const tsv = formatTableAsTsv(f.tables[0]).split("\n");
    expect(tsv[0]).toBe("\tIndicative\tSubjunctive\tImperative");
    expect(tsv[1]).toBe("1st sg\tfarnō\tfarnǭ\t–");
    expect(tsv[2]).toBe("2nd sg\tfarnōsi\tfarnōs\tfarnō");

    const w = buildParadigmView(fixtureRows(wulfazFixture as { result: ParadigmResult }));
    const wTsv = formatTableAsTsv(w.tables[0]).split("\n");
    expect(wTsv[0]).toBe("Case\tSingular\tPlural");
    expect(wTsv[1]).toBe("Nominative\twulfaz\twulfōz, wulfōs");

    expect(formatLeftoverAsTsv([{ slot: "Case=Acc", label: "accusative", forms: makeRow("Case=Acc", "sek").forms }]))
      .toBe("Slot\tForms\naccusative\tsek");
  });

  it("caps descendants tree by depth and node count", () => {
    const tree = [makeDesc("ang", "wulf", [makeDesc("enm", "wolf", [makeDesc("en", "wolf")])]), makeDesc("non", "úlfr")];
    const capped = flattenDescendants(tree, { maxDepth: 1, maxNodes: 2 });
    expect(capped.items.map((x) => `${x.depth}:${x.node.term}`)).toEqual(["0:wulf", "1:wolf"]);
    expect(capped.truncated).toBe(true);
    const full = flattenDescendants(tree, { maxDepth: 5, maxNodes: 20 });
    expect(full.items).toHaveLength(4);
    expect(full.truncated).toBe(false);
  });

  it("builds 4-column Old Norse definite noun tables and omits empty rows", () => {
    const rows = [
      makeRow("Case=Nom|Definite=Ind|Number=Sing", "dagr"),
      makeRow("Case=Nom|Definite=Def|Number=Sing", "dagrinn"),
      makeRow("Case=Nom|Definite=Ind|Number=Plur", "dagar"),
      makeRow("Case=Nom|Definite=Def|Number=Plur", "dagarnir"),
      makeRow("Case=Dat|Definite=Ind|Number=Sing", "degi"),
      makeRow("Case=Dat|Definite=Ind|Number=Plur", "dǫgum"),
    ];
    expect(humanSlot("Case=Nom|Definite=Def|Number=Sing")).toBe("nominative singular definite");
    const view = buildParadigmView(rows);
    expect(view.kind).toBe("nominal");
    expect(view.leftover).toHaveLength(0);
    expect(view.tables).toHaveLength(1);
    expect(view.tables[0].id).toBe("nominal-definite");
    expect(view.tables[0].columns).toEqual(["Sg ind.", "Sg def.", "Pl ind.", "Pl def."]);
    expect(view.tables[0].rows.map((r) => r.label)).toEqual(["Nominative", "Dative"]);
    expect(rowText(view, "nominal-definite", "Nominative")).toEqual([
      "dagr", "dagrinn", "dagar", "dagarnir",
    ]);
    expect(rowText(view, "nominal-definite", "Dative")).toEqual([
      "degi", "–", "dǫgum", "–",
    ]);
    assertExactlyOnce(rows, view);
  });

  it("separates Old Norse mediopassive (-sk) verb forms into mediopassive block", () => {
    const rows = [
      makeRow("VerbForm=Inf", "bera"),
      makeRow("Mood=Ind|Number=Sing|Person=1|Tense=Pres|VerbForm=Fin|Voice=Act", "ber"),
      makeRow("VerbForm=Inf|Voice=Mid", "berask"),
      makeRow("Tense=Past|VerbForm=Part|Voice=Mid", "borizk"),
      makeRow("Mood=Ind|Number=Sing|Person=3|Tense=Pres|VerbForm=Fin|Voice=Mid", "bersk"),
      makeRow("Mood=Ind|Number=Plur|Person=1|Tense=Past|VerbForm=Fin|Voice=Mid", "bǫ́rumsk"),
    ];
    expect(humanSlot("VerbForm=Inf|Voice=Mid")).toBe("mediopassive infinitive");
    const view = buildParadigmView(rows);
    expect(view.kind).toBe("verb");
    expect(view.leftover).toHaveLength(0);
    expect(view.tables.map((t) => t.id)).toEqual(["present-active"]);
    expect(view.mediopassive).toBeDefined();
    expect(view.mediopassive!.summary.map((s) => `${s.label} ${s.forms[0].form}`)).toEqual([
      "Infinitive berask",
      "Past participle borizk",
    ]);
    expect(view.mediopassive!.tables.map((t) => t.id)).toEqual(["present-mid", "past-mid"]);
    expect(view.mediopassive!.tables[0].rows[0].label).toBe("3rd sg");
    expect(view.mediopassive!.tables[1].rows[0].cells[0][0].form).toBe("bǫ́rumsk");
  });
});
