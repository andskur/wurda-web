// Central mapping between languages, scripts, and orthography pairings.
// Derives pairing/script metadata from the engine's profiles() and scripts()
// outputs when available, keeping stable fallback IDs for early rendering.

import type { PairingSummary, ProfileSummary, ScriptSummary } from "../wasm/pkg/web/types";

export type LanguageCode = "gem-pro" | "non" | "got" | "ang" | "ofs";
export type LanguageChoice = LanguageCode;
/** Languages whose dictionary downloads only when somebody asks for it. */
export type OptionalLanguage = Exclude<LanguageCode, "gem-pro">;
export type YoungerFutharkVariant =
  | "long-branch"
  | "short-twig"
  | "staveless"
  | "medieval";

export const PGMC_PAIRING = "gem-pro.elder-futhark";
export const PGMC_SCRIPT = "elder-futhark";
export const GOTHIC_PAIRING = "got.gothic";
export const GOTHIC_RUNES_PAIRING = "got.elder-futhark";
export const GOTHIC_SCRIPT = "gothic";
export const OLD_ENGLISH_PAIRING = "ang.futhorc";
export const OLD_ENGLISH_SCRIPT = "anglo-frisian-futhorc";
export const OLD_FRISIAN_PAIRING = "ofs.anglo-frisian-futhorc";

export interface LanguageSettings {
  code: LanguageCode;
  label: string;
  shortLabel: string;
  /** Short script description shown in the header language dropdown. */
  scriptLabel: string;
  /** "a" or "an", for sentences such as "Enter an Old Norse word". */
  article: "a" | "an";
  badgeClass: string;
  /** Names, alliteration, rhyme and metre. */
  hasProsody: boolean;
  /** Inscriptions are linked to words of this language, so "Attested only" can filter. */
  hasCarvedWords: boolean;
  /** Inscription corpora with links to words of this language, for "Attested only". */
  carvedIn: readonly string[];
  /** Few enough finds to show each one in full on the word page, instead of counts and a sample. */
  listsFinds?: boolean;
  /** Letters that a common keyboard does not have. */
  specialChars: readonly string[];
  /** One short fact beside the offer to download the dictionary. */
  offerNote: string | null;
}

export const LANGUAGE_SETTINGS: Readonly<Record<LanguageCode, LanguageSettings>> = {
  "gem-pro": {
    code: "gem-pro",
    label: "Proto-Germanic",
    shortLabel: "PGmc",
    scriptLabel: "Elder Futhark",
    article: "a",
    badgeClass: "lang-badge-pgmc",
    hasProsody: true,
    hasCarvedWords: true,
    carvedIn: ["scandinavia", "continental"],
    specialChars: [],
    offerNote: null,
  },
  non: {
    code: "non",
    label: "Old Norse",
    shortLabel: "Old Norse",
    scriptLabel: "Younger Futhark and medieval runes",
    article: "an",
    badgeClass: "lang-badge-non",
    hasProsody: true,
    hasCarvedWords: true,
    carvedIn: ["viking-age", "medieval", "gotland-medieval"],
    specialChars: ["þ", "ð", "æ", "ø", "œ", "ǫ", "á", "é", "í", "ó", "ú", "ý"],
    offerNote: "Younger Futhark in three variants, and medieval runes",
  },
  got: {
    code: "got",
    label: "Gothic",
    shortLabel: "Gothic",
    scriptLabel: "Gothic alphabet and Elder Futhark",
    article: "a",
    badgeClass: "lang-badge-got",
    hasProsody: false,
    hasCarvedWords: false,
    carvedIn: [],
    specialChars: ["þ", "ƕ", "ē", "ō", "ū"],
    offerNote: "Gothic alphabet, and Elder Futhark as a convention",
  },
  ang: {
    code: "ang",
    label: "Old English",
    shortLabel: "Old English",
    scriptLabel: "Anglo-Saxon runes",
    article: "an",
    badgeClass: "lang-badge-ang",
    hasProsody: true,
    hasCarvedWords: true,
    carvedIn: ["old-english"],
    listsFinds: true,
    specialChars: ["þ", "ð", "æ", "ǣ", "ā", "ē", "ī", "ō", "ū", "ȳ", "ċ", "ġ"],
    offerNote: "Anglo-Saxon runes, with Clark Hall's dictionary",
  },
  ofs: {
    code: "ofs",
    label: "Old Frisian",
    shortLabel: "Old Frisian",
    scriptLabel: "Anglo-Frisian runes (convention)",
    article: "an",
    badgeClass: "lang-badge-ofs",
    hasProsody: false,
    hasCarvedWords: false,
    carvedIn: [],
    specialChars: ["ā", "ē", "ī", "ō", "ū", "þ"],
    offerNote: "Anglo-Frisian runes by convention, with Richthofen's dictionary",
  },
};

/** Languages without a dictionary choice of their own: their words open with another language. */
export const COMPANIONS: Readonly<Record<string, { language: LanguageCode; label: string }>> = {
  "gmq-ogt": { language: "non", label: "Old Gutnish" },
};

export const LANGUAGES: readonly LanguageSettings[] = Object.values(LANGUAGE_SETTINGS);
export const OPTIONAL_LANGUAGES: readonly OptionalLanguage[] = ["non", "got", "ang", "ofs"];

export function isLanguageCode(code: string | null | undefined): code is LanguageCode {
  return typeof code === "string" && Object.hasOwn(LANGUAGE_SETTINGS, code);
}

export function isOptionalLanguage(code: string | null | undefined): code is OptionalLanguage {
  return isLanguageCode(code) && code !== "gem-pro";
}

export function languageSettings(code: string | null | undefined): LanguageSettings | null {
  return isLanguageCode(code) ? LANGUAGE_SETTINGS[code] : null;
}

/** Settings of the language itself, or of the one its words open with (Old Norse for Old Gutnish). */
export function settingsForWordsIn(code: string | null | undefined): LanguageSettings | null {
  return languageSettings(code) ?? languageSettings(COMPANIONS[code ?? ""]?.language);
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
  {
    id: "medieval",
    label: "Medieval (c. 1100 to 1500)",
    shortLabel: "Medieval",
    pairingId: "non.medieval-runes",
    scriptId: "medieval-runes",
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
    label:
      v.id === "medieval"
        ? "Medieval runes (Old Norse)"
        : `Younger Futhark, ${v.label} (Old Norse)`,
  })),
  {
    id: GOTHIC_PAIRING,
    scriptId: GOTHIC_SCRIPT,
    language: "got",
    label: "Gothic alphabet (Gothic)",
  },
  {
    id: GOTHIC_RUNES_PAIRING,
    scriptId: PGMC_SCRIPT,
    language: "got",
    label: "Elder Futhark (Gothic)",
  },
  {
    id: OLD_ENGLISH_PAIRING,
    scriptId: OLD_ENGLISH_SCRIPT,
    language: "ang",
    label: "Anglo-Saxon futhorc (Old English)",
  },
  {
    id: OLD_FRISIAN_PAIRING,
    scriptId: OLD_ENGLISH_SCRIPT,
    language: "ofs",
    label: "Anglo-Saxon futhorc (Old Frisian)",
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
  gothic: {
    summary:
      "The alphabet that bishop Wulfila made in the 4th century for his Bible translation. The surviving manuscripts are mostly from the 6th century. The spelling leaves out vowel length.",
    source: "W. Braune, Gotische Grammatik (1883); Unicode Gothic block",
  },
  "anglo-frisian-futhorc": {
    summary:
      "The runes of Anglo-Saxon England and Frisia: the Elder Futhark with changed and added signs for the sounds of Old English and early Frisian. It has 31 signs known from inscriptions, in the order of Codex Vindobonensis 795, with ᛣ, ᛤ and ᚸ added at the end.",
    source: "Codex Vindobonensis 795; R. I. Page (1984); Unicode Runic block",
  },
  "medieval-runes": {
    summary:
      "The expanded medieval (dotted) rune row used in Scandinavia and the North Atlantic from about 1100 to 1500, adding distinct signs for e, g, d, p, y, ø, æ, o, and others. Inscriptions vary by region: Norwegian sticks swap s/c and y/R compared with Denmark and Sweden; Maeshowe on Orkney uses o = ᚮ as elsewhere, ô = ᚯ, and a three-stroke form of ᚯ for ø.",
    source: "Scandinavian Runic-text Database, Uppsala University (ODbL), bskr_rdm.pdf pp. 4-5; Unicode Runic block",
  },
};

export const GOTHIC_RUNES_NOTE =
  "The Elder Futhark spelling is a convention of Wurda. Only three runic finds are widely accepted as Gothic or East Germanic.";

export const OLD_FRISIAN_RUNES_NOTE =
  "Old Frisian is known from manuscripts in Latin letters. This spelling in runes is a convention of Wurda.";

export const RUNDATA_VARIANT_NOTE =
  "Rundata records a specific Younger Futhark variant label for only a small number of inscriptions, so this app does not claim how common one variant was compared with another.";

export function languageLabel(code: string): string {
  return languageSettings(code)?.label ?? COMPANIONS[code]?.label ?? code;
}

export function languageShortLabel(code: string): string {
  return languageSettings(code)?.shortLabel ?? COMPANIONS[code]?.label ?? code;
}

/** The language an entry is written in, such as "gmq-ogt" for a word from Gotland. */
export function entryLanguageCode(entryId: string | null | undefined): string | null {
  const slash = entryId?.indexOf("/") ?? -1;
  return slash > 0 ? entryId!.slice(0, slash) : null;
}

/**
 * The dictionary choice an entry belongs to. Words from Gotland are loaded,
 * browsed and written in runes with Old Norse.
 */
export function languageForEntryId(entryId: string | null | undefined): LanguageCode | null {
  const code = entryLanguageCode(entryId);
  if (!code) return null;
  return isLanguageCode(code) ? code : (COMPANIONS[code]?.language ?? null);
}

export function languageForPairing(pairingId: string | null | undefined): LanguageCode | null {
  if (!pairingId) return null;
  const code = pairingId.split(".")[0];
  return isLanguageCode(code) ? code : null;
}

function entryIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/entry\/(.+)$/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function languageForPath(pathname: string): LanguageCode | null {
  return languageForEntryId(entryIdFromPath(pathname));
}

/** The language to name on a tab, such as "gmq-ogt" for a word from Gotland. */
export function entryLanguageForPath(pathname: string): string | null {
  const id = entryIdFromPath(pathname);
  return languageForEntryId(id) ? entryLanguageCode(id) : null;
}

export function pairingForLanguage(
  language: string | null | undefined,
  yfVariant: YoungerFutharkVariant = "long-branch",
): string | undefined {
  if (language === "gem-pro") return PGMC_PAIRING;
  if (language === "got") return GOTHIC_PAIRING;
  if (language === "ang") return OLD_ENGLISH_PAIRING;
  if (language === "ofs") return OLD_FRISIAN_PAIRING;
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

export function isGothicPairing(pairingId: string | null | undefined): boolean {
  return pairingId === GOTHIC_PAIRING;
}

/** Class for text in the script of a pairing, or "" when the runic font fits. */
export function scriptClassForPairing(pairingId: string | null | undefined): string {
  if (isStavelessPairing(pairingId)) return "runes-staveless";
  if (isGothicPairing(pairingId)) return "gothic-script";
  return "";
}

export function scriptClassForScript(scriptId: string | null | undefined): string {
  if (isStavelessScript(scriptId)) return "runes-staveless";
  if (scriptId === GOTHIC_SCRIPT) return "gothic-script";
  return "";
}

/** `lang` for text in the Gothic alphabet, so that browsers and screen readers know what it is. */
export function scriptLangForPairing(pairingId: string | null | undefined): string | undefined {
  return isGothicPairing(pairingId) ? "got" : undefined;
}

export function scriptLangForScript(scriptId: string | null | undefined): string | undefined {
  return scriptId === GOTHIC_SCRIPT ? "got" : undefined;
}

/** What one sign of the script is called: "rune" or "letter". */
export function signNoun(pairingId: string | null | undefined, count = 1): string {
  const noun = isGothicPairing(pairingId) ? "letter" : "rune";
  return count === 1 ? noun : `${noun}s`;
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
  if (source === "richthofen-1840") return "Richthofen (1840)";
  if (source === "pipping-1905") return "Pipping (1905–1907)";
  return source;
}

/** Where a spelling rests on, in words. Gothic letters are known from manuscripts. */
export function basisNoun(pairing: string, kind: string): string {
  return pairing === GOTHIC_PAIRING && kind === "inscriptions" ? "manuscripts" : kind;
}

const BINDRUNE_SUPPORTED_SCRIPTS = new Set([
  "elder-futhark",
  "younger-futhark.long-branch",
  "younger-futhark.short-twig",
  "medieval-runes",
]);

/** Whether automatic bindrune joining is offered for the given pairing ID. */
export function supportsBindrunesPairing(pairingId: string | null | undefined): boolean {
  if (!pairingId) return false;
  const dot = pairingId.indexOf(".");
  if (dot < 0) return false;
  return BINDRUNE_SUPPORTED_SCRIPTS.has(pairingId.slice(dot + 1));
}

/** Script key for looking up bindrune combinations on an inscription find, or null when unsupported. */
export function bindrunesScriptForInscription(detail: {
  corpus?: string | null;
  rune_variant?: readonly string[] | null;
}): string | null {
  if (detail.rune_variant?.includes("staveless")) return null;
  switch (detail.corpus) {
    case "scandinavia":
    case "continental":
      return "elder-futhark";
    case "viking-age":
      return "younger-futhark";
    case "medieval":
    case "gotland-medieval":
      return "medieval-runes";
    default:
      return null;
  }
}
