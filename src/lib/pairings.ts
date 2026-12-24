// Central mapping between languages, scripts, and orthography pairings.
// Avoids assuming `pairings[0]` for any word or draft.

export type LanguageCode = "gem-pro" | "non";
export type LanguageChoice = "gem-pro" | "non" | "both";
export type YoungerFutharkVariant = "long-branch" | "short-twig" | "staveless";

export const PGMC_PAIRING = "gem-pro.elder-futhark";
export const PGMC_SCRIPT = "elder-futhark";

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
];

export function languageLabel(code: string): string {
  if (code === "gem-pro") return "Proto-Germanic";
  if (code === "non") return "Old Norse";
  if (code === "both") return "Both languages";
  return code;
}

export function languageShortLabel(code: string): string {
  if (code === "gem-pro") return "PGmc";
  if (code === "non") return "Old Norse";
  return code;
}

export function languageForEntryId(entryId: string | null | undefined): LanguageCode | null {
  if (!entryId) return null;
  if (entryId.startsWith("non/")) return "non";
  if (entryId.startsWith("gem-pro/")) return "gem-pro";
  return null;
}

export function languageForPairing(pairingId: string | null | undefined): LanguageCode | null {
  if (!pairingId) return null;
  if (pairingId.startsWith("non.")) return "non";
  if (pairingId.startsWith("gem-pro.")) return "gem-pro";
  return null;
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
  if (language === "non") {
    const found = YOUNGER_FUTHARK_VARIANTS.find((v) => v.id === yfVariant);
    return found ? found.pairingId : YOUNGER_FUTHARK_VARIANTS[0].pairingId;
  }
  return undefined;
}

export function scriptForPairing(pairingId: string | null | undefined): string | undefined {
  if (!pairingId) return undefined;
  const match = ALL_PAIRINGS.find((p) => p.id === pairingId);
  return match?.scriptId;
}

export function isStavelessPairing(pairingId: string | null | undefined): boolean {
  return pairingId === "non.younger-futhark.staveless";
}

export function isStavelessScript(scriptId: string | null | undefined): boolean {
  return scriptId === "younger-futhark.staveless";
}

export function pairingDisplayLabel(pairingId: string | null | undefined): string {
  if (!pairingId) return "Unknown script";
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
  return source;
}
