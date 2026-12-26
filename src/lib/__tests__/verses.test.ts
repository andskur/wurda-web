import { describe, expect, it } from "vitest";

import type { ParadigmForm, TextOccurrence } from "../../wasm/pkg/web/types";
import { formatPlaces, shortVerse, summariseFormLabels, usedFits, verseTitle } from "../verses";

function occurrence(over: Partial<TextOccurrence> = {}): TextOccurrence {
  return { text: "Gothic Bible", verses: ["Luke 2:35"], places: 2, fit: "exact", ...over };
}

function form(text: string, kind: "attested" | "reconstructed", inText?: TextOccurrence) {
  return {
    form: text,
    origin: "wiktionary",
    label: { kind, inscriptions: [], checked_against: null },
    in_text: inText,
  } as unknown as ParadigmForm;
}

describe("verses", () => {
  it("counts the places that are not named", () => {
    expect(formatPlaces(occurrence())).toBe("Luke 2:35 and 1 more place");
    expect(formatPlaces(occurrence({ places: 1 }))).toBe("Luke 2:35");
    expect(formatPlaces(occurrence({ places: 1500 }))).toBe("Luke 2:35 and 1,499 more places");
  });

  it("marks a verse that does not settle the cell or the word", () => {
    expect(shortVerse(occurrence())).toBe("Luke 2:35");
    expect(shortVerse(occurrence({ fit: "several_cells" }))).toBe("(Luke 2:35)");
    expect(shortVerse(occurrence({ fit: "several_words" }))).toBe("Luke 2:35?");
    expect(verseTitle(occurrence({ fit: "several_words" }))).toContain("stays reconstructed");
  });

  it("labels a table by its different forms", () => {
    const a = form("dags", "attested", occurrence());
    const b = form("dagos", "reconstructed");
    expect(summariseFormLabels([b])).toEqual({ kind: "reconstructed", text: "reconstructed" });
    expect(summariseFormLabels([a, a])).toEqual({ kind: "attested", text: "attested" });
    expect(summariseFormLabels([a, a, b]).text).toBe("1 of 2 forms attested");
    expect(usedFits([a, b])).toEqual(new Set(["exact"]));
  });
});
