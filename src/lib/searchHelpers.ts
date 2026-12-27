import type { InfoResult, SearchMatchKind, SearchMode } from "../wasm/pkg/web/types";
import { LANGUAGES, isLanguageCode, type LanguageChoice, type LanguageCode } from "./pairings";

export interface SearchQueryState {
  q: string;
  mode: SearchMode;
  lang: string;
  typos: boolean;
  attestedOnly: boolean;
}

const VALID_MODES = new Set<SearchMode>(["auto", "headword", "gloss"]);

export function getAvailableLanguages(info: InfoResult | null): string[] {
  if (!info) return [];
  const langs = new Set<string>();
  for (const pack of info.packs) {
    for (const lang of pack.languages) {
      langs.add(lang);
    }
  }
  return Array.from(langs).sort();
}

export function langParamForChoice(choice: LanguageChoice): string {
  return choice;
}

export function choiceFromLangParam(param: string): LanguageChoice {
  return isLanguageCode(param) ? param : "gem-pro";
}

/** The languages that a search in `lang` did not cover. */
export function otherLanguages(lang: string): LanguageCode[] {
  if (!isLanguageCode(lang)) return [];
  return LANGUAGES.map((l) => l.code).filter((code) => code !== lang);
}

export function formatMatchReason(matched: SearchMatchKind): string {
  switch (matched.kind) {
    case "headword":
      return "headword";
    case "headword_exact":
      return "headword (exact)";
    case "headword_variant":
      return "headword (variant)";
    case "headword_prefix":
      return "headword (prefix)";
    case "headword_typo": {
      const edits = matched.edits ?? 1;
      return `headword (${edits} edit${edits === 1 ? "" : "s"})`;
    }
    case "gloss":
      return matched.sense ? `gloss (${matched.sense})` : "gloss";
    case "form":
      return matched.slot ? `form (${matched.slot})` : "form";
    default:
      return matched.kind;
  }
}

export function parseSearchParams(params: URLSearchParams): SearchQueryState {
  const rawMode = params.get("mode") as SearchMode | null;
  const mode: SearchMode = rawMode && VALID_MODES.has(rawMode) ? rawMode : "auto";
  const typosParam = params.get("typos");
  const typos = typosParam === null ? true : typosParam !== "0" && typosParam !== "false";
  const attestedParam = params.get("attested");
  const attestedOnly = attestedParam === "1" || attestedParam === "true";
  return {
    q: params.get("q") ?? "",
    mode,
    lang: params.get("lang") ?? "",
    typos,
    attestedOnly,
  };
}

export function toSearchParams(state: SearchQueryState): URLSearchParams {
  const params = new URLSearchParams();
  const q = state.q.trim();
  if (q) params.set("q", q);
  if (state.mode !== "auto") params.set("mode", state.mode);
  if (state.lang) params.set("lang", state.lang);
  if (!state.typos) params.set("typos", "0");
  if (state.attestedOnly) params.set("attested", "1");
  return params;
}
