// The dictionary languages of the app and what differs between them.
// Proto-Germanic is always loaded; every other language is an optional pack
// that downloads when a visitor first needs it.

export type LanguageCode = "gem-pro" | "non" | "ofs";
export type LanguageChoice = LanguageCode;

export interface LanguageInfo {
  code: LanguageCode;
  label: string;
  shortLabel: string;
  /** Indefinite article for sentences such as "Enter an Old Norse word". */
  article: "a" | "an";
  badgeClass: string;
  /** One phrase about the runes, shown where the app offers the download. */
  runesSummary: string;
  /** Letters that are hard to type, offered beside text inputs. */
  specialChars: readonly string[];
  /** Whether the engine has alliteration, rhyme and metre rules for it. */
  hasVerseRules: boolean;
}

export const PRIMARY_LANGUAGE: LanguageCode = "gem-pro";

export const LANGUAGES: readonly LanguageInfo[] = [
  {
    code: "gem-pro",
    label: "Proto-Germanic",
    shortLabel: "PGmc",
    article: "a",
    badgeClass: "lang-badge-pgmc",
    runesSummary: "Elder Futhark",
    specialChars: [],
    hasVerseRules: true,
  },
  {
    code: "non",
    label: "Old Norse",
    shortLabel: "Old Norse",
    article: "an",
    badgeClass: "lang-badge-non",
    runesSummary: "Younger Futhark in three variants",
    specialChars: ["þ", "ð", "æ", "ø", "œ", "ǫ", "á", "é", "í", "ó", "ú", "ý"],
    hasVerseRules: true,
  },
  {
    code: "ofs",
    label: "Old Frisian",
    shortLabel: "Old Frisian",
    article: "an",
    badgeClass: "lang-badge-ofs",
    runesSummary: "Anglo-Saxon futhorc by convention",
    specialChars: ["ā", "ē", "ī", "ō", "ū", "þ"],
    hasVerseRules: false,
  },
];

export const OPTIONAL_LANGUAGES: readonly LanguageInfo[] = LANGUAGES.filter(
  (l) => l.code !== PRIMARY_LANGUAGE,
);

const BY_CODE = new Map<string, LanguageInfo>(LANGUAGES.map((l) => [l.code, l]));

export function isLanguageCode(value: unknown): value is LanguageCode {
  return typeof value === "string" && BY_CODE.has(value);
}

export function languageInfo(code: string | null | undefined): LanguageInfo | null {
  return code ? (BY_CODE.get(code) ?? null) : null;
}

export function languageLabel(code: string): string {
  return BY_CODE.get(code)?.label ?? code;
}

export function languageShortLabel(code: string): string {
  return BY_CODE.get(code)?.shortLabel ?? code;
}

export function languageForEntryId(entryId: string | null | undefined): LanguageCode | null {
  if (!entryId) return null;
  const slash = entryId.indexOf("/");
  const code = slash > 0 ? entryId.slice(0, slash) : "";
  return isLanguageCode(code) ? code : null;
}

export function languageForPairing(pairingId: string | null | undefined): LanguageCode | null {
  if (!pairingId) return null;
  const dot = pairingId.indexOf(".");
  const code = dot > 0 ? pairingId.slice(0, dot) : "";
  return isLanguageCode(code) ? code : null;
}

/** Every language of the app except `lang`, in display order. */
export function otherLanguages(lang: string): LanguageCode[] {
  return LANGUAGES.filter((l) => l.code !== lang).map((l) => l.code);
}

/** The language for the verse tools: `lang` when it has verse rules, else Proto-Germanic. */
export function verseLanguage(lang: string | null | undefined): LanguageCode {
  const info = languageInfo(lang);
  return info?.hasVerseRules ? info.code : PRIMARY_LANGUAGE;
}

/** Joins names for a sentence: "A", "A and B", "A, B and C". */
export function joinNames(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
