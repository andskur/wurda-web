import { normalizeLemmaForDisplay as designNormalizeLemma } from "@wurda/design";

import type { Label } from "../wasm/pkg/web/types";

/**
 * Decomposes only codepoints absent from Source Serif 4 4.005R (ǫ, ǭ, Ǫ, Ǭ)
 * via @wurda/design's NFD helper while keeping other precomposed Latin Extended
 * letters (such as ą and ō) NFC for copy-paste and text matching.
 */
export function normalizeLemmaForDisplay(text: string): string {
  return text.replace(/[\u01EA-\u01ED]/g, (ch) => designNormalizeLemma(ch));
}

export function displayLemma(lemma: string, label: Label): string {
  if (label.kind === "reconstructed" && !lemma.startsWith("*")) {
    return `*${lemma}`;
  }
  return lemma;
}

export function renderLemma(lemma: string, label: Label): string {
  return normalizeLemmaForDisplay(displayLemma(lemma, label));
}

const POS_LABELS: Record<string, string> = {
  noun: "noun",
  propn: "name",
  verb: "verb",
  adj: "adjective",
  adv: "adverb",
  pron: "pronoun",
  det: "determiner",
  num: "numeral",
  adp: "preposition",
  cconj: "conjunction",
  part: "particle",
  intj: "interjection",
};

const GENDER_LABELS: Record<string, string> = {
  masc: "masculine",
  fem: "feminine",
  neut: "neuter",
  m: "masculine",
  f: "feminine",
  n: "neuter",
};

export function formatPosLabel(pos: string, lemma?: string | null): string | null {
  const key = pos.trim().toLowerCase();
  if (!key) return null;
  if (key === "x") {
    const clean = (lemma ?? "").replace(/^\*+/, "").trim();
    if (clean.startsWith("-") || clean.endsWith("-")) return "affix";
    return null;
  }
  return POS_LABELS[key] ?? null;
}

export function formatPosFilterLabel(pos: string): string {
  const key = pos.trim().toLowerCase();
  if (key === "x") return "affix / other";
  return POS_LABELS[key] ?? pos;
}

export function formatGenderLabel(gender: string | null | undefined): string | null {
  if (!gender) return null;
  const key = gender.trim().toLowerCase();
  return GENDER_LABELS[key] ?? gender;
}

export function formatPosLine(
  pos: string,
  gender: string | null,
  cls: string | null,
  lemma?: string | null,
): string {
  const posLabel = formatPosLabel(pos, lemma);
  const genderLabel = formatGenderLabel(gender);
  const head = [posLabel, genderLabel].filter(Boolean).join(", ");
  if (head && cls) return `${head} · ${cls}`;
  return head || cls || "";
}

export function formatInscriptions(label: Label): string[] {
  return label.inscriptions.map((item) => {
    if (typeof item === "string") {
      return item;
    }
    return item.reading_id ? `${item.id} (${item.reading_id})` : item.id;
  });
}

export function formatSlotChips(slot: string): string[] {
  return slot
    .split(/[|._\s]+/)
    .map((part) => {
      const trimmed = part.trim();
      const eq = trimmed.indexOf("=");
      return (eq >= 0 ? trimmed.slice(eq + 1) : trimmed).toLowerCase();
    })
    .filter(Boolean);
}

export function entryHref(idOrLemma: string): string {
  return `/entry/${idOrLemma.split("/").map(encodeURIComponent).join("/")}`;
}

export function scriptFontClass(lang: string): string {
  if (lang === "got") {
    return "gothic";
  }
  if (lang.includes("runr") || lang === "gmq-pro") {
    return "runes";
  }
  return "lemma";
}
