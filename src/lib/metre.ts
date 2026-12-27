// Pure helpers for the Metre checker view, draft conversion, and non-colour annotations.

import { draftItemText, type DraftItem } from "./draft";
import type { LanguageCode } from "./pairings";
import type {
  InscriptionResult,
  MetreAssumption,
  MetreCheckItem,
  MetreLine,
  MetreLineRole,
  MetreRhyme,
  MetreRuleOutcome,
  MetreStave,
  MetreVerdict,
  MetreWordInput,
} from "../wasm/pkg/web/types";


export interface MetreExample {
  id: string;
  title: string;
  subtitle: string;
  language: LanguageCode;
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
    source:
      "Normalised reading of DR 12 from the Scandinavian Runic-text Database, Uppsala University (ODbL); line division per Marold (2011, pp. 74-75)",
    text: "ek hlewagastiz holtijaz\nhorna tawido",
  },
  {
    id: "beowulf-199",
    title: "Beowulf 199",
    subtitle: "Germanic long line",
    language: "ang",
    metre: "germanic_long_line",
    source:
      "As quoted by Jakob Schipper, A History of English Versification (1910), without its stress marks (public domain)",
    text: "gōdne gegyrwan\ncwæð hē gūðcyning",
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

export function matchActiveExample(
  example: MetreExample | null,
  currentText: string,
): MetreExample | null {
  if (example === null) return null;
  return currentText === example.text ? example : null;
}

export const DEFAULT_STANZA_LINES: Readonly<Record<string, number>> = {
  germanic_long_line: 2,
  fornyrdislag: 8,
  malahattr: 8,
  ljodahattr: 6,
  galdralag: 7,
  drottkvaett: 8,
};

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

export function formatVerdictLabel(
  item: Pick<MetreCheckItem, "metre_id" | "verdict" | "fragment" | "lines">,
  stanzaLinesById?: ReadonlyMap<string, number>,
): string {
  if (item.fragment && (item.verdict === "fits" || item.verdict === "close")) {
    const prefix = item.verdict === "fits" ? "Fits so far" : "Close so far";
    const expected = stanzaLinesById?.get(item.metre_id) ?? DEFAULT_STANZA_LINES[item.metre_id];
    if (expected !== undefined && item.lines.length > 0) {
      return `${prefix} (${item.lines.length} of ${expected} lines)`;
    }
    return `${prefix} (incomplete)`;
  }
  return formatVerdictWord(item.verdict);
}

const VERDICT_ORDER: Readonly<Record<MetreVerdict, number>> = {
  fits: 0,
  close: 1,
  cannot_tell: 2,
  does_not_fit: 3,
};

export function sortMetreResults(metres: readonly MetreCheckItem[]): MetreCheckItem[] {
  return [...metres].sort((a, b) => VERDICT_ORDER[a.verdict] - VERDICT_ORDER[b.verdict]);
}

export function shouldOpenMetreByDefault(
  item: Pick<MetreCheckItem, "verdict">,
  totalMetres: number,
): boolean {
  if (totalMetres <= 1) return true;
  return item.verdict === "fits" || item.verdict === "close";
}

function humanizeCode(code: string): string {
  const spaced = code.replaceAll("_", " ").trim();
  if (!spaced) return "Note";
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const ASSUMPTION_LABELS: Readonly<Record<string, string>> = {
  rhythm_not_judged: "Rhythm not judged",
  assumed_stressed: "Assumed stressed",
  unstressed_word_clash: "Taken as unstressed",
  incomplete_stanza: "Incomplete stanza",
  division_not_given: "Line breaks not given",
  division_search_budget_exhausted: "Too many possible line breaks",
  multiple_equal_divisions: "Tied line divisions",
  unmatched_text: "Unmatched text",
  no_valid_division: "No valid line division",
  empty_input: "No text entered",
  too_few_words: "Too few words",
  galdralag_extra_full_line_missing: "Missing extra full line",
  stanza_ambiguous_fornyrdislag_malahattr: "Matches both metres",
  stanza_rhythm_mismatch: "Stanza rhythm mismatch",
  pronoun_or_particle_carries_stave: "Small word carries stave",
  verb_carries_stave: "Verb carries stave",
  rhyme_vowel_equivalence: "Early vowel rhyme",
  merged_words: "Merged words",
};

export function formatAssumptionLabel(code: string): string {
  return ASSUMPTION_LABELS[code] ?? humanizeCode(code);
}

const RULE_CATEGORY_LABELS: Readonly<Record<string, string>> = {
  alliteration: "Alliteration",
  positions: "Syllable count",
  stresses: "Stresses",
  cadence: "Line ending",
  rhyme: "Internal rhyme",
};

export function formatRuleCategory(rule: string): string {
  return RULE_CATEGORY_LABELS[rule] ?? humanizeCode(rule);
}

const RULE_REASON_LABELS: Readonly<Record<string, string>> = {
  staves_match: "Staves match",
  head_stave_matched: "Head stave matched",
  missing_matching_stave: "No matching stave",
  head_stave_unmatched: "Head stave unmatched",
  full_line_alliterates: "Self-alliterates",
  full_line_missing_alliteration: "Missing internal alliteration",
  unpaired_half_line: "Unpaired half-line",
  rhythm_not_judged: "Not judged",
  positions_in_range: "In range",
  position_count_near: "Close to range",
  positions_out_of_range: "Out of range",
  stresses_out_of_range: "Stress count out of range",
  trochaic_cadence: "Trochaic ending",
  missing_trochaic_cadence: "Not a trochaic ending",
  bugge_cadence_ok: "Ending fits",
  bugge_heavy_trochee_ending: "Heavy two-syllable ending",
  adalhending_found: "Full rhyme found",
  skothending_found: "Half rhyme found",
  second_rhyme_not_penultimate: "Second rhyme misplaced",
  missing_odd_line_rhyme: "Missing half rhyme (allowed)",
  missing_required_rhyme: "Missing full rhyme",
};

export function formatRuleReasonLabel(reasonCode: string): string {
  return RULE_REASON_LABELS[reasonCode] ?? humanizeCode(reasonCode);
}

export interface RuleBadge {
  label: string;
  variant: "pass" | "miss" | "unknown" | "allowed";
}

export function formatRuleBadge(
  rule: Pick<MetreRuleOutcome, "status" | "reason_code">,
): RuleBadge {
  if (rule.reason_code === "missing_odd_line_rhyme") {
    return { label: "Allowed (missing)", variant: "allowed" };
  }
  switch (rule.status) {
    case "pass":
      return { label: "Pass", variant: "pass" };
    case "miss":
      return { label: "Miss", variant: "miss" };
    case "unknown":
      return { label: "Not judged", variant: "unknown" };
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
  // Old Norse is the language of every metre in the list. The other languages have only the long
  // line as a form of their own.
  if (language !== "non") {
    return {
      primary: sortMetreResults(metres.filter((m) => m.usage === "period_form")),
      modern: sortMetreResults(metres.filter((m) => m.usage === "modern_use")),
    };
  }
  return {
    primary: sortMetreResults(metres),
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
