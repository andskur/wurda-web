import type { ParadigmForm, TextOccurrence } from "../wasm/pkg/web/types";

/** "Luke 2:35 and 1 more place", for a sentence. */
export function formatPlaces(occurrence: TextOccurrence): string {
  const verses = occurrence.verses.join(", ");
  const more = occurrence.places - occurrence.verses.length;
  if (more <= 0) return verses;
  return `${verses} and ${more.toLocaleString()} more ${more === 1 ? "place" : "places"}`;
}

/**
 * The first verse in the notation of the tables: plain when the spelling fits this
 * cell only, in brackets when it fits several cells of the word, and with a question
 * mark when another word has the same spelling.
 */
export function shortVerse(occurrence: TextOccurrence): string {
  const verse = occurrence.verses[0] ?? "";
  if (occurrence.fit === "several_cells") return `(${verse})`;
  if (occurrence.fit === "several_words") return `${verse}?`;
  return verse;
}

export function verseTitle(occurrence: TextOccurrence): string {
  const places = `${occurrence.text}: ${formatPlaces(occurrence)}.`;
  if (occurrence.fit === "several_cells") {
    return `${places} The same spelling fits other cells of this word too.`;
  }
  if (occurrence.fit === "several_words") {
    return `${places} Another word has the same spelling, so this form stays reconstructed.`;
  }
  return places;
}

export interface FormLabelSummary {
  kind: "attested" | "reconstructed";
  text: string;
}

/** The label of a table: how many of its different forms are attested. */
export function summariseFormLabels(forms: Iterable<ParadigmForm>): FormLabelSummary {
  const all = new Set<string>();
  const attested = new Set<string>();
  for (const form of forms) {
    all.add(form.form);
    if (form.label.kind === "attested") attested.add(form.form);
  }
  if (attested.size === 0) return { kind: "reconstructed", text: "reconstructed" };
  if (attested.size === all.size) return { kind: "attested", text: "attested" };
  return { kind: "attested", text: `${attested.size} of ${all.size} forms attested` };
}

/** Which verse notations the forms use, so that the legend explains only those. */
export function usedFits(forms: Iterable<ParadigmForm>): Set<TextOccurrence["fit"]> {
  const fits = new Set<TextOccurrence["fit"]>();
  for (const form of forms) {
    if (form.in_text) fits.add(form.in_text.fit);
  }
  return fits;
}
