// Helpers for the Compare words page: URL parsing/serialization, bounds checks,
// class/rime formatting, and shared-stave / shared-rhyme lookup maps.

import type {
  CompareAlliterationGroup,
  ComparePayload,
  CompareRime,
  CompareWord,
} from "../wasm/pkg/web/types";
import { renderLemma } from "./format";

export const MIN_COMPARE_WORDS = 2;
export const MAX_COMPARE_WORDS = 8;

export function parseCompareWordsParam(raw: string | null): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= MAX_COMPARE_WORDS) break;
  }
  return out;
}

export function serializeCompareWordsParam(words: readonly string[]): string {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const word of words) {
    const trimmed = word.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    cleaned.push(trimmed);
    if (cleaned.length >= MAX_COMPARE_WORDS) break;
  }
  return cleaned.join(",");
}

export function compareHref(words: readonly string[]): string {
  const param = serializeCompareWordsParam(words);
  return param ? `/compare?words=${encodeURIComponent(param)}` : "/compare";
}

export function addCompareWord(existing: readonly string[], word: string): string[] {
  const trimmed = word.trim();
  if (!trimmed) return [...existing];
  if (existing.includes(trimmed)) return [...existing];
  if (existing.length >= MAX_COMPARE_WORDS) return [...existing];
  return [...existing, trimmed];
}

export function removeCompareWord(existing: readonly string[], word: string): string[] {
  return existing.filter((w) => w !== word);
}

export function replaceCompareWord(
  existing: readonly string[],
  target: string,
  replacement: string,
): string[] {
  const trimmed = replacement.trim();
  if (!trimmed) return [...existing];
  const next: string[] = [];
  const seen = new Set<string>();
  for (const item of existing) {
    const value = item === target ? trimmed : item;
    if (!seen.has(value)) {
      seen.add(value);
      next.push(value);
    }
  }
  return next.slice(0, MAX_COMPARE_WORDS);
}

function humanClass(cls: string | null): string | null {
  if (!cls) return null;
  if (cls.startsWith("noun.")) {
    const rest = cls.slice("noun.".length);
    if (rest.startsWith("root.")) {
      return `root-${rest.slice("root.".length)} stem`;
    }
    if (rest === "root") return "root stem";
    const stem = rest.replace(/\.(m|f|n)$/, "");
    return `${stem}-stem`;
  }
  if (cls.startsWith("adj.")) {
    return `${cls.slice("adj.".length)}-stem`;
  }
  if (cls.startsWith("verb.")) {
    const rest = cls.slice("verb.".length);
    if (rest.startsWith("st.")) return `strong class ${rest.slice("st.".length)}`;
    if (rest.startsWith("st-j.") && rest.length > "st-j.".length) {
      return `strong class ${rest.slice("st-j.".length)}, j-present`;
    }
    if (rest.startsWith("wk.")) return `weak class ${rest.slice("wk.".length)}`;
    if (rest === "pp") return "preterite-present";
    if (rest === "irreg") return "irregular";
    return rest;
  }
  if (cls === "pron") return null;
  return cls.startsWith("pron.") ? cls.slice("pron.".length) : cls;
}

function formatGender(gender: CompareWord["gender"]): string | null {
  if (!gender) return null;
  if (gender === "masc") return "masculine";
  if (gender === "fem") return "feminine";
  if (gender === "neut") return "neuter";
  return gender;
}

export function formatCompareClass(word: Pick<CompareWord, "pos" | "gender" | "class">): string {
  const parts: string[] = [];
  const genderLabel = formatGender(word.gender);
  const classLabel = humanClass(word.class);
  if (genderLabel) parts.push(genderLabel);
  if (classLabel) parts.push(classLabel);
  if (parts.length > 0) return parts.join(", ");
  return word.pos;
}

export function formatCompareRime(rime: CompareRime | null): string {
  if (!rime) return "–";
  return `-${rime.nucleus}${rime.coda}- (${rime.total})`;
}

export interface SharedStaveInfo {
  stave: string;
  isVowel: boolean;
  peers: string[];
}

export function buildSharedStaveMap(
  payload: Pick<ComparePayload, "words" | "alliteration_groups">,
): Map<string, SharedStaveInfo> {
  const byId = new Map<string, CompareWord>();
  for (const word of payload.words) {
    byId.set(word.entry_id, word);
  }
  const result = new Map<string, SharedStaveInfo>();
  for (const group of payload.alliteration_groups) {
    if (group.entry_ids.length < 2) continue;
    for (const id of group.entry_ids) {
      const peers = group.entry_ids
        .filter((otherId) => otherId !== id)
        .map((otherId) => {
          const w = byId.get(otherId);
          return w ? renderLemma(w.lemma, w.label) : otherId;
        });
      result.set(id, {
        stave: group.stave,
        isVowel: group.is_vowel,
        peers,
      });
    }
  }
  return result;
}

export function formatAlliterationGroupLine(
  group: CompareAlliterationGroup,
  wordsById: ReadonlyMap<string, CompareWord>,
): string {
  const labels = group.entry_ids.map((id) => {
    const w = wordsById.get(id);
    return w ? renderLemma(w.lemma, w.label) : id;
  });
  const staveLabel = group.is_vowel ? "a vowel" : group.stave;
  return `Alliterate together on ${staveLabel}: ${labels.join(", ")}`;
}

export function formatAttestationText(form: string, kind: "direct" | "compound"): string {
  return kind === "compound" ? `in ${form}` : form;
}
