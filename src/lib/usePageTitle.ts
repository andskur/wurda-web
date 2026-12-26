import { useEffect } from "react";

import type { EntryDetail } from "../wasm/pkg/web/types";
import { displayLemma } from "./format";

export const DEFAULT_PAGE_TITLE = "Wurda · Proto-Germanic, Old Norse, Gothic and Old English dictionary";

export function formatPageTitle(section: string): string {
  const clean = section.trim();
  return clean ? `${clean} · Wurda` : DEFAULT_PAGE_TITLE;
}

export function formatEntryPageTitle(entry: EntryDetail): string {
  const lemma = displayLemma(entry.lemma, entry.label);
  const rawGloss = entry.senses[0]?.glosses[0]?.text?.trim() ?? "";
  const shortGloss = rawGloss.split(/[;,]/)[0]?.trim() ?? "";
  if (!shortGloss) return formatPageTitle(lemma);
  const capped = shortGloss.length > 48 ? `${shortGloss.slice(0, 45).trimEnd()}…` : shortGloss;
  return formatPageTitle(`${lemma}, ${capped}`);
}

export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
