import { compareIndexLetters, indexLetterForLemma, type WordIndexEntry } from "./wordIndex";

export type WordKindId =
  | "noun"
  | "weak-verb"
  | "adj"
  | "strong-verb"
  | "propn"
  | "adv"
  | "pron"
  | "num";

export interface WordKindDef {
  id: WordKindId;
  label: string;
  matches: (entry: WordIndexEntry) => boolean;
}

export const WORD_KINDS: readonly WordKindDef[] = [
  { id: "noun", label: "Nouns", matches: (e) => e.pos === "noun" },
  {
    id: "weak-verb",
    label: "Weak verbs",
    matches: (e) => e.pos === "verb" && Boolean(e.class?.startsWith("verb.wk")),
  },
  { id: "adj", label: "Adjectives", matches: (e) => e.pos === "adj" },
  {
    id: "strong-verb",
    label: "Strong verbs",
    matches: (e) => e.pos === "verb" && Boolean(e.class?.startsWith("verb.st")),
  },
  { id: "propn", label: "Names", matches: (e) => e.pos === "propn" },
  { id: "adv", label: "Adverbs", matches: (e) => e.pos === "adv" },
  { id: "pron", label: "Pronouns", matches: (e) => e.pos === "pron" },
  { id: "num", label: "Numbers", matches: (e) => e.pos === "num" },
];

const KIND_BY_ID = new Map<string, WordKindDef>(WORD_KINDS.map((k) => [k.id, k]));

export function parseWordKind(raw: string | null): WordKindId | null {
  if (!raw) return null;
  const def = KIND_BY_ID.get(raw);
  return def ? def.id : null;
}

export function getWordKindLabel(id: WordKindId): string {
  return KIND_BY_ID.get(id)?.label ?? id;
}

export interface WordKindCount {
  id: WordKindId;
  label: string;
  count: number;
}

export function countByWordKind(entries: readonly WordIndexEntry[]): WordKindCount[] {
  return WORD_KINDS.map((def) => {
    let count = 0;
    for (const entry of entries) {
      if (def.matches(entry)) count += 1;
    }
    return { id: def.id, label: def.label, count };
  });
}

export interface LetterSection {
  letter: string;
  entries: WordIndexEntry[];
}

export interface GroupedWordIndex {
  allLetters: string[];
  letterCounts: Map<string, number>;
  sections: LetterSection[];
  filteredCount: number;
}

export function groupEntriesByLetter(
  allEntries: readonly WordIndexEntry[],
  activeKind: WordKindId | null,
  language?: string,
): GroupedWordIndex {
  const letterSet = new Set<string>();
  const buckets = new Map<string, WordIndexEntry[]>();
  const matcher = activeKind ? KIND_BY_ID.get(activeKind)?.matches ?? null : null;
  let filteredCount = 0;

  for (const entry of allEntries) {
    const entryLang =
      language === "both" ? (entry.id.startsWith("non/") ? "non" : "gem-pro") : language;
    const letter = indexLetterForLemma(entry.lemma, entryLang);
    letterSet.add(letter);
    if (matcher && !matcher(entry)) {
      continue;
    }
    filteredCount += 1;
    let list = buckets.get(letter);
    if (!list) {
      list = [];
      buckets.set(letter, list);
    }
    list.push(entry);
  }

  const sortLang = language === "both" ? "non" : language;
  const allLetters = Array.from(letterSet).sort((a, b) => compareIndexLetters(a, b, sortLang));
  const letterCounts = new Map<string, number>();
  const sections: LetterSection[] = [];

  for (const letter of allLetters) {
    const list = buckets.get(letter) ?? [];
    letterCounts.set(letter, list.length);
    if (list.length > 0) {
      sections.push({ letter, entries: list });
    }
  }

  return {
    allLetters,
    letterCounts,
    sections,
    filteredCount,
  };
}

export function chunkEntries<T>(items: readonly T[], size: number): T[][] {
  if (size <= 0) return [items.slice()];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export function formatLetterHeading(letter: string): string {
  if (letter === "-") return "Suffixes (-)";
  if (letter === "þ") return "Þ";
  if (letter === "ð") return "Ð";
  if (letter === "æ") return "Æ";
  if (letter === "ø") return "Ø";
  if (letter === "ǫ") return "Ǫ";
  return letter.toUpperCase();
}

export function letterHeadingId(letter: string): string {
  if (letter === "-") return "word-letter-suffix";
  if (letter === "þ") return "word-letter-thorn";
  if (letter === "ð") return "word-letter-eth";
  return `word-letter-${encodeURIComponent(letter)}`;
}

export function letterAriaLabel(letter: string, count: number): string {
  const noun = count === 1 ? "word" : "words";
  if (letter === "-") return `Suffixes, ${count.toLocaleString()} ${noun}`;
  return `Letter ${letter}, ${count.toLocaleString()} ${noun}`;
}
