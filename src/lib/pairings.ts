// Central mapping between languages, scripts, and orthography pairings.
// Derives pairing/script metadata from the engine's profiles() and scripts()
// outputs when available, keeping stable fallback IDs for early rendering.

import type { PairingSummary, ProfileSummary, ScriptSummary } from "../wasm/pkg/web/types";

export type LanguageCode = "gem-pro" | "non" | "ang";
export type LanguageChoice = LanguageCode;
/** Languages whose dictionary downloads only when it is first needed. */
export type OptionalLanguage = Exclude<LanguageCode, "gem-pro">;
export type YoungerFutharkVariant = "long-branch" | "short-twig" | "staveless";

export const PGMC_PAIRING = "gem-pro.elder-futhark";
export const PGMC_SCRIPT = "elder-futhark";
export const OLD_ENGLISH_PAIRING = "ang.futhorc";
export const OLD_ENGLISH_SCRIPT = "anglo-frisian-futhorc";

export interface LanguageInfo {
  code: LanguageCode;
  label: string;
  shortLabel: string;
  /** One line about the script, shown where the dictionary is offered. */
  scriptNote: string;
  /** "a" or "an" before the label. */
  article: "a" | "an";
}

// In the order of the dictionary choice.
export const LANGUAGES: readonly LanguageInfo[] = [
  {
    code: "gem-pro",
    label: "Proto-Germanic",
    shortLabel: "PGmc",
    scriptNote: "Elder Futhark",
    article: "a",
  },
  {
    code: "non",
    label: "Old Norse",
    shortLabel: "Old Norse",
    scriptNote: "Younger Futhark in three variants",
    article: "an",
  },
  {
    code: "ang",
    label: "Old English",
    shortLabel: "Old English",
    scriptNote: "Anglo-Saxon runes",
    article: "an",
  },
];

export const OPTIONAL_LANGUAGES: readonly OptionalLanguage[] = ["non", "ang"];

export function isLanguageCode(value: string | null | undefined): value is LanguageCode {
  return LANGUAGES.some((l) => l.code === value);
}

export function isOptionalLanguage(value: string | null | undefined): value is OptionalLanguage {
  return isLanguageCode(value) && value !== "gem-pro";
}

export interface PairingMetadataSource {
  pairings?: readonly PairingSummary[];
  scripts?: readonly ScriptSummary[];
  orthography?: readonly ProfileSummary[];
}

export interface PairingOption {
  id: string;
  scriptId: string;
  language: LanguageCode | string;
  label: string;
  fontNote: string | null;
  keyFamily: string | null;
}

export const YOUNGER_FUTHARK_VARIANTS: readonly {
  id: YoungerFutharkVariant;
  label: string;
  shortLabel: string;
  pairingId: string;
  scriptId: string;
}[] = [
  {
    id: "long-branch",
    label: "Long-branch",
    shortLabel: "Long-branch",
    pairingId: "non.younger-futhark.long-branch",
    scriptId: "younger-futhark.long-branch",
  },
  {
    id: "short-twig",
    label: "Short-twig",
    shortLabel: "Short-twig",
    pairingId: "non.younger-futhark.short-twig",
    scriptId: "younger-futhark.short-twig",
  },
  {
    id: "staveless",
    label: "Staveless (Hälsinge)",
    shortLabel: "Staveless",
    pairingId: "non.younger-futhark.staveless",
    scriptId: "younger-futhark.staveless",
  },
];

export const ALL_PAIRINGS: readonly {
  id: string;
  scriptId: string;
  language: LanguageCode;
  label: string;
}[] = [
  {
    id: PGMC_PAIRING,
    scriptId: PGMC_SCRIPT,
    language: "gem-pro",
    label: "Elder Futhark (Proto-Germanic)",
  },
  ...YOUNGER_FUTHARK_VARIANTS.map((v) => ({
    id: v.pairingId,
    scriptId: v.scriptId,
    language: "non" as const,
    label: `Younger Futhark, ${v.label} (Old Norse)`,
  })),
  {
    id: OLD_ENGLISH_PAIRING,
    scriptId: OLD_ENGLISH_SCRIPT,
    language: "ang",
    label: "Anglo-Saxon futhorc (Old English)",
  },
];

export const SCRIPT_DESCRIPTIONS: Readonly<
  Record<string, { summary: string; source: string }>
> = {
  "elder-futhark": {
    summary:
      "The 24-rune alphabet used for early Proto-Germanic and Proto-Norse inscriptions, shown here in Kylver stone (G 88) order.",
    source: "Rundata 3.1 (ODbL); JHSL 2015-0004",
  },
  "younger-futhark.long-branch": {
    summary:
      "The 16-rune Viking Age alphabet with full-height branches (also called Danish runes). Each rune stands for more than one sound.",
    source: "Rundata 3.1 (ODbL); Unicode Runic block; L2/24-129",
  },
  "younger-futhark.short-twig": {
    summary:
      "The 16-rune Viking Age variant with shorter branches (also called Swedish-Norwegian runes). Each rune stands for more than one sound.",
    source: "Rundata 3.1 (ODbL); Unicode Runic block; L2/24-129",
  },
  "younger-futhark.staveless": {
    summary:
      "The 16-rune simplified Viking Age variant without vertical staves (Hälsinge runes). Because Unicode has no separate code points for staveless shapes, this app displays them with the bundled BabelStone Runic Staveless font (OFL 1.1).",
    source: "Rundata 3.1 (ODbL); L2/24-129; BabelStone Runic Staveless v3.002",
  },
  "anglo-frisian-futhorc": {
    summary:
      "The runes of Anglo-Saxon England: the Elder Futhark with changed and added signs for the sounds of Old English. It has 31 signs known from inscriptions, in the order of Codex Vindobonensis 795, with ᛣ, ᛤ and ᚸ added at the end.",
    source: "Codex Vindobonensis 795; R. I. Page (1984); Unicode Runic block",
  },
};

export const RUNDATA_VARIANT_NOTE =
  "Rundata records a specific Younger Futhark variant label for only a small number of inscriptions, so this app does not claim how common one variant was compared with another.";

export function languageLabel(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.label ?? code;
}

export function languageShortLabel(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.shortLabel ?? code;
}

export function languageForEntryId(entryId: string | null | undefined): LanguageCode | null {
  if (!entryId) return null;
  return LANGUAGES.find((l) => entryId.startsWith(`${l.code}/`))?.code ?? null;
}

export function languageForPairing(pairingId: string | null | undefined): LanguageCode | null {
  if (!pairingId) return null;
  return LANGUAGES.find((l) => pairingId.startsWith(`${l.code}.`))?.code ?? null;
}

export function languageForPath(pathname: string): LanguageCode | null {
  const match = pathname.match(/^\/entry\/(.+)$/);
  if (!match) return null;
  try {
    return languageForEntryId(decodeURIComponent(match[1]));
  } catch {
    return languageForEntryId(match[1]);
  }
}

export function pairingForLanguage(
  language: string | null | undefined,
  yfVariant: YoungerFutharkVariant = "long-branch",
): string | undefined {
  if (language === "gem-pro") return PGMC_PAIRING;
  if (language === "ang") return OLD_ENGLISH_PAIRING;
  if (language === "non") {
    const found = YOUNGER_FUTHARK_VARIANTS.find((v) => v.id === yfVariant);
    return found ? found.pairingId : YOUNGER_FUTHARK_VARIANTS[0].pairingId;
  }
  return undefined;
}

export function scriptForPairing(
  pairingId: string | null | undefined,
  meta?: PairingMetadataSource | null,
): string | undefined {
  if (!pairingId) return undefined;
  const fromMeta = meta?.pairings?.find((p) => p.id === pairingId);
  if (fromMeta) {
    const exactScript = meta?.scripts?.find((s) => s.id === fromMeta.orthography.id);
    if (exactScript) return exactScript.id;
    const prefixMatch = meta?.scripts?.find((s) =>
      fromMeta.orthography.id.startsWith(`${s.id}.`),
    );
    if (prefixMatch) return prefixMatch.id;
    const pairingSuffix = pairingId.replace(/^[a-z-]+\./, "");
    const suffixMatch = meta?.scripts?.find((s) => s.id === pairingSuffix);
    if (suffixMatch) return suffixMatch.id;
  }
  const match = ALL_PAIRINGS.find((p) => p.id === pairingId);
  return match?.scriptId;
}

export function scriptFontNote(
  meta: PairingMetadataSource | null | undefined,
  scriptId: string | null | undefined,
): string | null {
  if (!meta?.scripts || !scriptId) return null;
  return meta.scripts.find((s) => s.id === scriptId)?.font_note ?? null;
}

export function orthographyKeyFamily(
  meta: PairingMetadataSource | null | undefined,
  pairingId: string | null | undefined,
): string | null {
  if (!pairingId) return null;
  const pairing = meta?.pairings?.find((p) => p.id === pairingId);
  const orthId = pairing?.orthography.id;
  if (orthId && meta?.orthography) {
    const profile = meta.orthography.find((o) => o.id === orthId);
    if (profile?.key_family) return profile.key_family;
  }
  return pairingId.includes("younger-futhark") ? "younger-futhark" : null;
}

export function buildPairingOptions(meta?: PairingMetadataSource | null): PairingOption[] {
  if (!meta?.pairings || meta.pairings.length === 0) {
    return ALL_PAIRINGS.map((p) => ({
      id: p.id,
      scriptId: p.scriptId,
      language: p.language,
      label: p.label,
      fontNote: null,
      keyFamily: p.id.includes("younger-futhark") ? "younger-futhark" : null,
    }));
  }
  return meta.pairings.map((p) => {
    const lang = languageForPairing(p.id) ?? p.id.split(".")[0];
    const scriptId = scriptForPairing(p.id, meta) ?? p.orthography.id;
    const script = meta.scripts?.find((s) => s.id === scriptId);
    const label = script ? `${script.name} (${languageLabel(lang)})` : pairingDisplayLabel(p.id);
    return {
      id: p.id,
      scriptId,
      language: lang,
      label,
      fontNote: script?.font_note ?? null,
      keyFamily: orthographyKeyFamily(meta, p.id),
    };
  });
}

export function isStavelessPairing(pairingId: string | null | undefined): boolean {
  return pairingId === "non.younger-futhark.staveless";
}

export function isStavelessScript(scriptId: string | null | undefined): boolean {
  return scriptId === "younger-futhark.staveless";
}

export function pairingDisplayLabel(
  pairingId: string | null | undefined,
  meta?: PairingMetadataSource | null,
): string {
  if (!pairingId) return "Unknown script";
  if (meta?.pairings && meta.scripts) {
    const scriptId = scriptForPairing(pairingId, meta);
    const script = scriptId ? meta.scripts.find((s) => s.id === scriptId) : undefined;
    const lang = languageForPairing(pairingId);
    if (script && lang) return `${script.name} (${languageLabel(lang)})`;
  }
  return ALL_PAIRINGS.find((p) => p.id === pairingId)?.label ?? pairingId;
}

export function yfVariantFromPairing(
  pairingId: string | null | undefined,
): YoungerFutharkVariant | null {
  if (!pairingId) return null;
  return YOUNGER_FUTHARK_VARIANTS.find((v) => v.pairingId === pairingId)?.id ?? null;
}

export function formatBytesMb(bytes: number): string {
  if (bytes < 51_200) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDictionarySource(source: string): string {
  if (source === "Zoega (1910)" || source === "zoega-1910") return "Zoëga (1910)";
  if (source === "clark-hall-1916") return "Clark Hall (1916)";
  return source;
}
