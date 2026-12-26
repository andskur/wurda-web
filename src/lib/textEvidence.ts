import type { SenseItem, TextEvidence } from "../wasm/pkg/web/types";

export interface TextFormGroup {
  form: string;
  slot: string | null;
  texts: { id: string; name: string; places: string[]; note: string | null }[];
}

/** Puts the same form in the same grammatical place on one line, whatever the text. */
export function groupTextForms(evidence: TextEvidence): TextFormGroup[] {
  const names = new Map(evidence.texts.map((t) => [t.id, t.name]));
  const groups = new Map<string, TextFormGroup>();
  for (const row of evidence.forms) {
    const slot = row.slot ?? null;
    const key = `${row.form}\0${slot ?? ""}`;
    let group = groups.get(key);
    if (!group) {
      group = { form: row.form, slot, texts: [] };
      groups.set(key, group);
    }
    const note = row.note ?? null;
    const same = group.texts.find((t) => t.id === row.text && t.note === note);
    if (same) {
      same.places.push(...row.places);
    } else {
      group.texts.push({
        id: row.text,
        name: names.get(row.text) ?? row.text,
        places: [...row.places],
        note,
      });
    }
  }
  return [...groups.values()];
}

/** The English meaning of a sense and the wording it was translated from. */
export function formatGlossPair(sense: SenseItem): { english: string; original: string | null } {
  const of = (lang: string) =>
    sense.glosses
      .filter((g) => g.lang === lang)
      .map((g) => g.text)
      .join("; ");
  return { english: of("en"), original: of("sv") || null };
}
