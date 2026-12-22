// Pure helpers for the Metre checker view, draft conversion, and non-colour annotations.

import { draftItemText, type DraftItem } from "./draft";
import type {
  InscriptionResult,
  MetreAssumption,
  MetreCheckItem,
  MetreLine,
  MetreLineRole,
  MetreRhyme,
  MetreStave,
  MetreVerdict,
  MetreWordInput,
} from "../wasm/pkg/web/types";

export const METRE_LANGUAGES = [
  { value: "gem-pro", label: "Proto-Germanic" },
  { value: "non", label: "Old Norse" },
] as const;

export type MetreLanguage = (typeof METRE_LANGUAGES)[number]["value"];

export interface MetreExample {
  id: string;
  title: string;
  subtitle: string;
  language: MetreLanguage;
  metre: string;
  source: string;
  text: string;
}

// Texts and editions match wurda-prosody/docs/verse.md (public domain or CC BY-SA 4.0).
export const METRE_EXAMPLES: readonly MetreExample[] = [
  {
    id: "gallehus",
    title: "Gallehus horn",
    subtitle: "Germanic long line (DR 12)",
    language: "gem-pro",
    metre: "",
    source: "Normalised reading of DR 12 (Marold 2011)",
    text: "ek hlewagastiz holtijaz\nhorna tawido",
  },
  {
    id: "voluspa-3",
    title: "Vǫluspá 3",
    subtitle: "Fornyrðislag",
    language: "non",
    metre: "fornyrdislag",
    source: "Sophus Bugge (ed.), Norrœn fornkvæði (1867), p. 1 (public domain)",
    text: [
      "Ár var alda",
      "þar er Ymir bygði",
      "vara sandr né sær",
      "né svalar unnir",
      "jǫrð fannsk æva",
      "né upphiminn",
      "gap var ginnunga",
      "en gras hvergi",
    ].join("\n"),
  },
  {
    id: "havamal-77",
    title: "Hávamál 77",
    subtitle: "Ljóðaháttr",
    language: "non",
    metre: "ljodahattr",
    source: "Sophus Bugge (ed.), Norrœn fornkvæði (1867), pp. 51-52 (public domain)",
    text: [
      "Deyr fé",
      "deyja frændr",
      "deyr sjálfr it sama",
      "ek veit einn",
      "at aldri deyr",
      "dómr um dauðan hvern",
    ].join("\n"),
  },
  {
    id: "karlevi",
    title: "Karlevi stanza (Öl 1)",
    subtitle: "Dróttkvætt",
    language: "non",
    metre: "drottkvaett",
    source: "Söderberg & Brate (1900-1906, public domain) / O'Donoghue (2023, CC BY-SA 4.0)",
    text: [
      "Folginn liggr hinns fylgðu",
      "flestr vissi þat mestar",
      "dæðir dolga Þrúðar",
      "draugr í þeimsi haugi",
      "Munat reið-Viðurr ráða",
      "rógstarkr í Danmörku",
      "Endils jörmungrundar",
      "ørgrandari landi",
    ].join("\n"),
  },
];

export function formatVerdictWord(verdict: MetreVerdict): string {
  switch (verdict) {
    case "fits":
      return "Fits";
    case "close":
      return "Close";
    case "does_not_fit":
      return "Does not fit";
    case "cannot_tell":
      return "Cannot tell";
  }
}

export function formatLineRole(role: MetreLineRole): string {
  switch (role) {
    case "on_verse":
      return "on-verse";
    case "off_verse":
      return "off-verse";
    case "full_line":
      return "full line";
  }
}

export function formatSyllableCount(raw: number, resolved: number): string {
  if (raw === resolved) {
    return `${raw} raw / ${resolved} resolved`;
  }
  return `${raw} raw -> ${resolved} resolved`;
}

export interface GroupedAssumption {
  code: string;
  lineIndex: number | null;
  detail: string;
}

function extractAssumedStressedWord(detail: string): string | null {
  const prefix = "No part of speech given for '";
  const suffix = "'; assumed stressed.";
  if (detail.startsWith(prefix) && detail.endsWith(suffix)) {
    return detail.slice(prefix.length, detail.length - suffix.length);
  }
  return null;
}

// Mirrors the CLI grouping: assumed_stressed entries combine onto one line while
// every other assumption stays separate with its line index.
export function groupMetreAssumptions(
  assumptions: readonly MetreAssumption[],
): GroupedAssumption[] {
  const grouped: GroupedAssumption[] = [];
  const assumedWords: string[] = [];
  const seen = new Set<string>();

  for (const a of assumptions) {
    if (a.code === "assumed_stressed") {
      const word = extractAssumedStressedWord(a.detail) ?? a.detail;
      if (!seen.has(word)) {
        seen.add(word);
        assumedWords.push(word);
      }
      continue;
    }
    grouped.push({
      code: a.code,
      lineIndex: a.line_index,
      detail: a.detail,
    });
  }

  if (assumedWords.length > 0) {
    grouped.push({
      code: "assumed_stressed",
      lineIndex: null,
      detail: `No part of speech given; assumed stressed: ${assumedWords.join(", ")}`,
    });
  }

  return grouped;
}

export interface SplitMetreResults {
  primary: MetreCheckItem[];
  modern: MetreCheckItem[];
}

export function splitMetreResults(
  language: string,
  metres: readonly MetreCheckItem[],
): SplitMetreResults {
  if (language === "gem-pro") {
    return {
      primary: metres.filter((m) => m.usage === "period_form"),
      modern: metres.filter((m) => m.usage === "modern_use"),
    };
  }
  return {
    primary: [...metres],
    modern: [],
  };
}

// Converts ordered draft items for Wurda.metre({ words }), ignoring the visual separator.
export function draftToMetreWords(items: readonly DraftItem[]): MetreWordInput[] {
  return items.map((item) => ({
    form: draftItemText(item),
    entry_id: item.kind === "entry" ? item.entryId : null,
    line_break_after: item.lineBreakAfter,
  }));
}

export interface WordRhymeBadge {
  kind: "full" | "half";
  segment: string;
}

export interface AnnotatedWord {
  index: number;
  word: string;
  stave: MetreStave | null;
  rhymes: WordRhymeBadge[];
}

export function annotateLineWords(line: MetreLine): AnnotatedWord[] {
  const stavesByWord = new Map<number, MetreStave>();
  for (const s of line.staves) {
    stavesByWord.set(s.word_index, s);
  }

  const rhymesByWord = new Map<number, WordRhymeBadge[]>();
  const addRhyme = (idx: number, kind: MetreRhyme["kind"], segment: string) => {
    const existing = rhymesByWord.get(idx) ?? [];
    existing.push({ kind, segment });
    rhymesByWord.set(idx, existing);
  };

  for (const r of line.rhymes) {
    addRhyme(r.first_word_index, r.kind, r.first_segment);
    addRhyme(r.second_word_index, r.kind, r.second_segment);
  }

  return line.words.map((word, index) => ({
    index,
    word,
    stave: stavesByWord.get(index) ?? null,
    rhymes: rhymesByWord.get(index) ?? [],
  }));
}

export function formatStaveTag(stave: MetreStave): string {
  const role = stave.is_head_stave ? `head: ${stave.stave}` : `stave: ${stave.stave}`;
  return stave.promoted ? `${role}, promoted` : role;
}

export function formatRhymeTag(rhyme: WordRhymeBadge): string {
  return `${rhyme.kind}: ${rhyme.segment}`;
}

export function extractInscriptionSections(detail: InscriptionResult): Map<string, string> {
  const reading =
    detail.readings.find((r) => r.kind === "fornspr")?.text ??
    detail.readings.find((r) => r.kind === "fvn")?.text ??
    detail.transliteration;
  const out = new Map<string, string>();
  const trimmed = reading.trim();
  if (!trimmed.includes("§")) {
    return out;
  }

  for (const part of trimmed.split("§")) {
    const p = part.trim();
    if (!p) continue;
    const match = p.match(/^(\S+)\s*([\s\S]*)$/);
    if (!match) continue;
    const label = `§${match[1].toUpperCase()}`;
    const body = match[2].trim();
    if (body) {
      out.set(label, body);
    }
  }

  return out;
}

export function normalizeSectionParam(raw: string): string {
  const trimmed = raw.trim().replace(/^§+/, "");
  return trimmed ? `§${trimmed.toUpperCase()}` : "";
}
