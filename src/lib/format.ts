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

export function formatPosLine(pos: string, gender: string | null, cls: string | null): string {
  const head = gender ? `${pos}, ${gender}` : pos;
  return cls ? `${head} · ${cls}` : head;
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
  return `/entry/${encodeURIComponent(idOrLemma)}`;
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
