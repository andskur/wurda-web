import type { RuneBlock, ScriptLetter, ScriptLetterName, ScriptSummary } from "../wasm/pkg/web/types";

export const RUNE_SCRIPTS: readonly string[] = [
  "elder-futhark",
  "younger-futhark.long-branch",
  "younger-futhark.short-twig",
  "younger-futhark.staveless",
  "medieval-runes",
  "anglo-frisian-futhorc",
];

const RUNE_SCRIPT_SET = new Set<string>(RUNE_SCRIPTS);

export function isRuneScript(scriptId: string): boolean {
  return RUNE_SCRIPT_SET.has(scriptId);
}

export function letterSlug(letterId: string): string {
  const dot = letterId.indexOf(".");
  return dot >= 0 ? letterId.slice(dot + 1) : letterId;
}

export function runeHref(scriptId: string, letterId: string): string {
  return `/rune/${encodeURIComponent(scriptId)}/${encodeURIComponent(letterSlug(letterId))}`;
}

export function poemHref(poemId: string, stanzaId?: string | null): string {
  const base = `/poem/${encodeURIComponent(poemId)}`;
  return stanzaId ? `${base}#${encodeURIComponent(stanzaId)}` : base;
}

export function findLetterBySlug(
  scripts: readonly ScriptSummary[],
  scriptId: string,
  slug: string,
): { script: ScriptSummary; letter: ScriptLetter } | null {
  const script = scripts.find((s) => s.id === scriptId);
  if (!script) return null;
  const target = slug.toLowerCase();
  const letter =
    script.letters.find((l) => letterSlug(l.id).toLowerCase() === target) ??
    script.letters.find((l) => l.id.toLowerCase() === target) ??
    null;
  return letter ? { script, letter } : null;
}

export function scriptDisplayLabel(scriptId: string): string {
  switch (scriptId) {
    case "elder-futhark":
      return "Elder Futhark";
    case "younger-futhark.long-branch":
      return "Long-branch";
    case "younger-futhark.short-twig":
      return "Short-twig";
    case "younger-futhark.staveless":
      return "Staveless";
    case "medieval-runes":
      return "Medieval runes";
    case "anglo-frisian-futhorc":
      return "Anglo-Saxon runes";
    default:
      return scriptId;
  }
}

export function primaryRuneNameEntry(
  letterOrBlock: Pick<ScriptLetter, "names"> | Pick<RuneBlock, "names">,
): ScriptLetterName | null {
  const names = letterOrBlock.names ?? [];
  return names.find((n) => !n.description) ?? names[0] ?? null;
}

export function primaryRuneName(
  letterOrBlock: Pick<ScriptLetter, "names" | "translit"> | Pick<RuneBlock, "names" | "translit">,
): string {
  return primaryRuneNameEntry(letterOrBlock)?.name ?? letterOrBlock.translit;
}

export function isRuneNameUncertain(
  letterOrBlock: Pick<ScriptLetter, "names"> | Pick<RuneBlock, "names">,
): boolean {
  const entry = primaryRuneNameEntry(letterOrBlock);
  return Boolean(entry?.uncertain);
}

/**
 * Existing script-level rune filter slug in `src/lib/inscriptionsFilter.ts`.
 * Returns null if an alphabet has no matching filter in the inscriptions page.
 */
export function inscriptionRuneFilterForScript(scriptId: string): string | null {
  switch (scriptId) {
    case "elder-futhark":
      return "elder-futhark";
    case "anglo-frisian-futhorc":
      return "anglo-saxon";
    case "younger-futhark.long-branch":
      return "younger-futhark";
    case "younger-futhark.short-twig":
      return "short-twig";
    case "younger-futhark.staveless":
      return "staveless";
    case "medieval-runes":
      return "medieval-runes";
    default:
      return null;
  }
}

export function cleanRuneGloss(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const cleaned = trimmed
    .replace(/\s*\((?:disputed|debated|meaning disputed|meaning debated)\)\s*/gi, " ")
    .replace(/\s*[;,]\s*(?:disputed|debated)\s*$/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return cleaned || null;
}

export function formatVerseText(raw: string): string {
  return raw.replace(/\s*\/\s*/g, "\n").trim();
}
