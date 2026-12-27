import type { InfoResult } from "../wasm/pkg/web/types";
import type { InscriptionsPackMeta, OptionalPackMeta } from "../worker/protocol";

export interface WordIndexValidationMeta {
  inscriptions?: Pick<InscriptionsPackMeta, "corpus" | "version"> | null;
  inscriptionsPacks?: readonly Pick<InscriptionsPackMeta, "corpus" | "version">[];
  optionalPacks?: Record<string, Pick<OptionalPackMeta, "language" | "companionOf">>;
}

export interface WordIndexEntry {
  id: string;
  lemma: string;
  pos: string;
  class: string | null;
  gloss: string;
  attested: boolean;
}

export interface WordIndexData {
  format: 1;
  language?: string;
  lexiconRelease: string | null;
  inscriptionsRelease: string | null;
  /** Data versions of packs whose words are listed with this language. */
  companionReleases?: Record<string, string>;
  count: number;
  entries: WordIndexEntry[];
}

export interface WordIndexProgress {
  loadedBytes: number;
  totalBytes: number;
}

export type WordIndexLoadResult =
  | { status: "ready"; data: WordIndexData }
  | { status: "unavailable"; reason: "missing" | "stale" | "invalid"; message: string };

export const INDEX_LETTER_ORDER = [
  "a",
  "b",
  "c",
  "d",
  "e",
  "f",
  "g",
  "h",
  "i",
  "j",
  "k",
  "l",
  "m",
  "n",
  "o",
  "p",
  "q",
  "r",
  "s",
  "t",
  "þ",
  "u",
  "v",
  "w",
  "x",
  "y",
  "z",
  "-",
] as const;

export const NON_INDEX_LETTER_ORDER = [
  "a",
  "á",
  "b",
  "c",
  "d",
  "ð",
  "e",
  "é",
  "f",
  "g",
  "h",
  "i",
  "í",
  "j",
  "k",
  "l",
  "m",
  "n",
  "o",
  "ó",
  "p",
  "q",
  "r",
  "s",
  "t",
  "u",
  "ú",
  "v",
  "w",
  "x",
  "y",
  "ý",
  "z",
  "þ",
  "æ",
  "ø",
  "ǫ",
  "-",
  "runes",
] as const;

/** Gothic keeps ƕ and þ as letters of their own, after h and t. */
export const GOT_INDEX_LETTER_ORDER = [
  ...Array.from("abcdefgh"),
  "ƕ",
  ...Array.from("ijklmnopqrst"),
  "þ",
  ...Array.from("uvwxyz"),
  "-",
] as const;

// Traditional dictionary order: æ after a, œ after o, þ after t. Long vowels go with short ones.
export const ANG_INDEX_LETTER_ORDER = [
  ...Array.from("aæbcdefghijklmnoœpqrstþuvwxyz"),
  "-",
] as const;

function rankLetters(order: readonly string[]): ReadonlyMap<string, number> {
  return new Map(order.map((ch, idx) => [ch, idx]));
}

const LETTER_RANK = rankLetters(INDEX_LETTER_ORDER);
const LETTER_RANKS: Readonly<Record<string, ReadonlyMap<string, number>>> = {
  non: rankLetters(NON_INDEX_LETTER_ORDER),
  got: rankLetters(GOT_INDEX_LETTER_ORDER),
  ang: rankLetters(ANG_INDEX_LETTER_ORDER),
};

function isAsciiLetter(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

/**
 * Maps a headword lemma to its index bucket letter ("a".."z", "þ", or "-" for suffixes).
 */
export function indexLetterForLemma(lemma: string, language?: string): string {
  if (language === "non") {
    return nonIndexLetterForLemma(lemma);
  }
  if (language === "ang") {
    return angIndexLetterForLemma(lemma);
  }
  const cleaned = lemma.trim().replace(/^\*+/, "");
  if (!cleaned || cleaned.startsWith("-")) {
    return "-";
  }
  const code = cleaned.charCodeAt(0);
  if (isAsciiLetter(code)) {
    return cleaned[0].toLowerCase();
  }
  const first = Array.from(cleaned)[0]?.toLowerCase() ?? "";
  if (first === "þ") return "þ";
  if (first === "ƕ") return language === "got" ? "ƕ" : "h";
  if (first === "æ") return "a";
  const decomposed = first.normalize("NFD").replace(/\p{M}/gu, "");
  const base = Array.from(decomposed)[0] ?? first;
  if (base === "æ") return "a";
  if (base === "ǫ") return "o";
  return base || "-";
}

const RUNIC_RE = /[\u{16A0}-\u{16FF}]/u;

/**
 * Returns true when an Old Norse lemma belongs in the trailing "Runes and signs"
 * group (contains any Unicode Runic code point U+16A0..=U+16FF or starts with the
 * scribal abbreviation signs ꝥ / ꝧ).
 */
export function isRuneOrSignLemma(lemma: string): boolean {
  const trimmed = lemma.trim().replace(/^\*+/, "");
  if (!trimmed) return false;
  if (RUNIC_RE.test(trimmed)) return true;
  const first = Array.from(trimmed)[0];
  return first === "ꝥ" || first === "ꝧ";
}

/**
 * Maps an Old Norse headword lemma to its index bucket letter in traditional
 * Old Norse order: a, á, b, c, d, ð, e, é, f, ..., þ, æ, ø, ǫ, -, runes.
 */
export function nonIndexLetterForLemma(lemma: string): string {
  const trimmed = lemma.trim().replace(/^\*+/, "");
  if (isRuneOrSignLemma(trimmed)) {
    return "runes";
  }
  if (!trimmed || trimmed.startsWith("-")) {
    return "-";
  }
  const code = trimmed.charCodeAt(0);
  if (isAsciiLetter(code)) {
    return trimmed[0].toLowerCase();
  }
  const cleaned = trimmed.normalize("NFC");
  const first = Array.from(cleaned)[0]?.toLowerCase() ?? "";
  if (first === "þ" || first === "ð") return first;
  if (first === "á" || first === "é" || first === "í" || first === "ó" || first === "ú" || first === "ý") {
    return first;
  }
  if (first === "æ" || first === "ǽ" || first === "ǣ") return "æ";
  if (first === "ø" || first === "ǿ" || first === "œ") return "ø";
  if (first === "ǫ" || first === "ǭ" || first === "ö") return "ǫ";
  const decomposed = first.normalize("NFD").replace(/\p{M}/gu, "");
  const base = Array.from(decomposed)[0] ?? first;
  if (base === "æ") return "æ";
  if (base === "ø" || base === "œ") return "ø";
  if (base === "ǫ") return "ǫ";
  return base || "-";
}

/** Maps an Old English headword to its index letter: marks are left out, ð and ƿ are þ and w. */
export function angIndexLetterForLemma(lemma: string): string {
  const cleaned = lemma.trim().replace(/^\*+/, "");
  const first = Array.from(cleaned.normalize("NFD"))[0]?.toLowerCase() ?? "";
  if (first === "ð") return "þ";
  if (first === "ƿ") return "w";
  return LETTER_RANKS.ang.has(first) ? first : "-";
}

const FOLD_MAP: Readonly<Record<string, string>> = {
  á: "a",
  à: "a",
  â: "a",
  ā: "a",
  ą: "a",
  ǎ: "a",
  ä: "a",
  ã: "a",
  å: "a",
  é: "e",
  è: "e",
  ê: "e",
  ē: "e",
  ę: "e",
  ě: "e",
  ë: "e",
  í: "i",
  ì: "i",
  î: "i",
  ī: "i",
  į: "i",
  ǐ: "i",
  ï: "i",
  ó: "o",
  ò: "o",
  ô: "o",
  ō: "o",
  ǫ: "o",
  ǭ: "o",
  ö: "o",
  ø: "o",
  ǿ: "o",
  œ: "o",
  ǒ: "o",
  õ: "o",
  ú: "u",
  ù: "u",
  û: "u",
  ū: "u",
  ų: "u",
  ǔ: "u",
  ü: "u",
  ý: "y",
  ỳ: "y",
  ŷ: "y",
  ȳ: "y",
  ÿ: "y",
  æ: "ae",
  ǽ: "ae",
  ǣ: "ae",
  þ: "th",
  ð: "d",
  ƕ: "hw",
  ƿ: "w",
  ʀ: "r",
  ß: "ss",
  // Gothic letters
  "𐌰": "a",
  "𐌱": "b",
  "𐌲": "g",
  "𐌳": "d",
  "𐌴": "e",
  "𐌵": "q",
  "𐌶": "z",
  "𐌷": "h",
  "𐌸": "th",
  "𐌹": "i",
  "𐌺": "k",
  "𐌻": "l",
  "𐌼": "m",
  "𐌽": "n",
  "𐌾": "j",
  "𐌿": "u",
  "𐍀": "p",
  "𐍂": "r",
  "𐍃": "s",
  "𐍄": "t",
  "𐍅": "w",
  "𐍆": "f",
  "𐍇": "x",
  "𐍈": "hw",
  "𐍉": "o",
};

/**
 * Case- and diacritic-folds text for fast client-side filtering of word lists.
 */
export function foldForFilter(text: string): string {
  const lower = text.toLowerCase();
  let needsFold = false;
  for (let i = 0; i < lower.length; i += 1) {
    if (lower.charCodeAt(i) >= 128) {
      needsFold = true;
      break;
    }
  }
  if (!needsFold) return lower;

  let out = "";
  let hasUnmappedNonAscii = false;
  for (const ch of lower) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 128) {
      out += ch;
    } else if (ch in FOLD_MAP) {
      out += FOLD_MAP[ch];
    } else {
      out += ch;
      hasUnmappedNonAscii = true;
    }
  }
  return hasUnmappedNonAscii ? out.normalize("NFD").replace(/\p{M}/gu, "") : out;
}

export function compareIndexLetters(a: string, b: string, language?: string): number {
  const rankMap = (language && LETTER_RANKS[language]) || LETTER_RANK;
  const ra = rankMap.get(a) ?? rankMap.size - 1;
  const rb = rankMap.get(b) ?? rankMap.size - 1;
  if (ra !== rb) return ra - rb;
  return a < b ? -1 : a > b ? 1 : 0;
}

function isStringOrNull(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isValidTuple(row: unknown): row is [string, string, string, string | null, string, boolean] {
  return (
    Array.isArray(row) &&
    row.length >= 6 &&
    typeof row[0] === "string" &&
    typeof row[1] === "string" &&
    typeof row[2] === "string" &&
    isStringOrNull(row[3]) &&
    typeof row[4] === "string" &&
    (typeof row[5] === "boolean" || row[5] === 0 || row[5] === 1)
  );
}

function unavailableMessage(
  reason: "missing" | "stale" | "invalid",
  isDev: boolean,
): string {
  if (isDev) {
    if (reason === "missing") return "The word index is missing. Run npm run setup to build it.";
    if (reason === "stale") {
      return "The word index does not match the loaded packs. Run npm run setup to rebuild it.";
    }
    return "The word index could not be read. Run npm run setup to rebuild it.";
  }
  if (reason === "stale") {
    return "The word list does not match the loaded dictionary data. Please try again.";
  }
  return "The word list could not be loaded right now. Please try again.";
}

function defaultIsDev(): boolean {
  return Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
}

function readCompanionReleases(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value).filter((e): e is [string, string] => typeof e[1] === "string"),
  );
}

function expectedPackForLanguage(info: InfoResult, language?: string) {
  if (language) {
    return info.packs.find((p) => p.languages.includes(language)) ?? null;
  }
  return info.packs[0] ?? null;
}

function expectedInscriptionsRelease(
  info: InfoResult,
  language?: string,
  packMeta?: WordIndexValidationMeta,
): string | null {
  if (language && language !== "gem-pro") {
    return null;
  }
  const openPacks =
    info.inscriptions_packs && info.inscriptions_packs.length > 0
      ? info.inscriptions_packs
      : info.inscriptions_pack
        ? [info.inscriptions_pack]
        : [];
  const relevantPacks = packMeta
    ? (() => {
        const baseMeta =
          packMeta.inscriptionsPacks !== undefined
            ? packMeta.inscriptionsPacks
            : packMeta.inscriptions
              ? [packMeta.inscriptions]
              : [];
        if (baseMeta.length === 0) return [];
        const baseCorpora = new Set(baseMeta.map((p) => p.corpus ?? "scandinavia"));
        return openPacks.filter((p) => baseCorpora.has(p.corpus_id ?? "scandinavia"));
      })()
    : openPacks;
  return relevantPacks.length > 0 ? relevantPacks.map((p) => p.data_version).join("+") : null;
}

function companionPackVersions(
  info: InfoResult,
  language?: string,
  packMeta?: WordIndexValidationMeta,
): string {
  const effectiveLang = language ?? "gem-pro";
  if (packMeta?.optionalPacks) {
    const companionLangs = Object.values(packMeta.optionalPacks)
      .filter((m) => m.companionOf === effectiveLang)
      .map((m) => m.language)
      .sort();
    return companionLangs
      .map((code) => `${code}=${info.packs.find((p) => p.languages.includes(code))?.data_version ?? ""}`)
      .join("+");
  }
  if (effectiveLang === "gem-pro") {
    return "";
  }
  return info.packs
    .filter((p) => !p.languages.includes(effectiveLang))
    .map((p) => `${p.languages.join(",")}=${p.data_version}`)
    .join("+");
}

/**
 * Validates raw parsed JSON from a word-index file against the currently
 * open lexicon (for the requested language, or the primary pack) and the
 * inscription packs that belong to that language.
 */
export function parseAndValidateWordIndex(
  raw: unknown,
  info: InfoResult,
  isDev: boolean = defaultIsDev(),
  language?: string,
  packMeta?: WordIndexValidationMeta,
): WordIndexLoadResult {
  if (!raw || typeof raw !== "object") {
    return {
      status: "unavailable",
      reason: "invalid",
      message: unavailableMessage("invalid", isDev),
    };
  }

  const obj = raw as Record<string, unknown>;
  if (
    obj.format !== 1 ||
    !isStringOrNull(obj.lexiconRelease) ||
    !isStringOrNull(obj.inscriptionsRelease) ||
    typeof obj.count !== "number" ||
    !Array.isArray(obj.entries)
  ) {
    return {
      status: "unavailable",
      reason: "invalid",
      message: unavailableMessage("invalid", isDev),
    };
  }

  const targetPack = expectedPackForLanguage(info, language);
  const expectedLexicon = targetPack?.data_version ?? null;
  const expectedInscriptions = expectedInscriptionsRelease(info, language, packMeta);

  if (obj.lexiconRelease !== expectedLexicon || obj.inscriptionsRelease !== expectedInscriptions) {
    return {
      status: "unavailable",
      reason: "stale",
      message: unavailableMessage("stale", isDev),
    };
  }

  const companionReleases = readCompanionReleases(obj.companionReleases);
  const missingCompanions = new Set<string>();
  for (const [code, version] of Object.entries(companionReleases)) {
    const pack = info.packs.find((p) => p.languages.includes(code));
    if (!pack) {
      missingCompanions.add(code);
    } else if (pack.data_version !== version) {
      return {
        status: "unavailable",
        reason: "stale",
        message: unavailableMessage("stale", isDev),
      };
    }
  }

  if (obj.count !== obj.entries.length) {
    return {
      status: "unavailable",
      reason: "invalid",
      message: unavailableMessage("invalid", isDev),
    };
  }

  const entries: WordIndexEntry[] = [];
  for (const row of obj.entries) {
    if (!isValidTuple(row)) {
      return {
        status: "unavailable",
        reason: "invalid",
        message: unavailableMessage("invalid", isDev),
      };
    }
    // A companion pack that could not be loaded must not leave dead links.
    if (missingCompanions.size > 0 && missingCompanions.has(row[0].split("/")[0])) continue;
    entries.push({
      id: row[0],
      lemma: row[1],
      pos: row[2],
      class: row[3],
      gloss: row[4],
      attested: Boolean(row[5]),
    });
  }

  return {
    status: "ready",
    data: {
      format: 1,
      language: typeof obj.language === "string" ? obj.language : language,
      lexiconRelease: obj.lexiconRelease,
      inscriptionsRelease: obj.inscriptionsRelease,
      ...(Object.keys(companionReleases).length > 0 ? { companionReleases } : {}),
      count: entries.length,
      entries,
    },
  };
}

const PACK_CACHE_NAME = "wurda-packs-v1";

async function readIndexCache(url: string): Promise<unknown | null> {
  try {
    if (typeof caches === "undefined") return null;
    const cache = await caches.open(PACK_CACHE_NAME);
    const hit = await cache.match(url);
    if (!hit) return null;
    return (await hit.json()) as unknown;
  } catch {
    return null;
  }
}

async function writeIndexCache(url: string, rawText: string): Promise<void> {
  try {
    if (typeof caches === "undefined") return;
    const cache = await caches.open(PACK_CACHE_NAME);
    await cache.put(
      url,
      new Response(rawText, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
  } catch {
    // Ignore Cache Storage errors in restricted contexts.
  }
}

const cachedByKey = new Map<string, Promise<WordIndexLoadResult>>();
const syncCacheByKey = new Map<string, WordIndexData>();

function buildWordIndexCacheKey(
  info: InfoResult,
  options?: { file?: string; language?: string; packMeta?: WordIndexValidationMeta },
): { key: string; url: string; fileName: string } {
  const language = options?.language;
  const targetPack = expectedPackForLanguage(info, language);
  const expectedIns = expectedInscriptionsRelease(info, language, options?.packMeta) ?? "";
  const fileName = options?.file?.trim() || "word-index.json";
  const url = `/packs/${fileName}`;
  const companionVersions = companionPackVersions(info, language, options?.packMeta);
  const key = `${language ?? ""}\0${companionVersions}\0${targetPack?.data_version ?? ""}\0${expectedIns}\0${fileName}`;
  return { key, url, fileName };
}

export function getCachedWordIndex(
  info: InfoResult | null,
  options?: { file?: string; language?: string; packMeta?: WordIndexValidationMeta },
): WordIndexData | null {
  if (!info) return null;
  const { key } = buildWordIndexCacheKey(info, options);
  return syncCacheByKey.get(key) ?? null;
}

export function resetWordIndexCache(): void {
  cachedByKey.clear();
  syncCacheByKey.clear();
}

async function readResponseTextWithProgress(
  res: Response,
  onProgress?: (progress: WordIndexProgress) => void,
): Promise<string> {
  if (!onProgress || !res.body || typeof res.body.getReader !== "function") {
    if (typeof res.text === "function") {
      return res.text();
    }
    return JSON.stringify(await res.json());
  }

  const contentLength = Number(res.headers?.get?.("content-length") ?? 0);
  const rawTotal = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;
  let lastEmit = 0;

  onProgress({ loadedBytes: 0, totalBytes: rawTotal });
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value && value.byteLength > 0) {
      chunks.push(value);
      loadedBytes += value.byteLength;
      const now = performance.now();
      if (now - lastEmit >= 32) {
        lastEmit = now;
        onProgress({
          loadedBytes,
          totalBytes: rawTotal > 0 && loadedBytes <= rawTotal ? rawTotal : 0,
        });
      }
    }
  }
  onProgress({
    loadedBytes,
    totalBytes: rawTotal > 0 && loadedBytes <= rawTotal ? rawTotal : loadedBytes,
  });

  const combined = new Uint8Array(loadedBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8").decode(combined);
}

/**
 * Lazily fetches and validates a word-index JSON file. Views that need the
 * full word list call this on demand so initial page load is unaffected.
 */
export function loadWordIndex(
  info: InfoResult,
  fetchImpl: typeof fetch = fetch,
  options?: {
    file?: string;
    language?: string;
    packMeta?: WordIndexValidationMeta;
    forceReload?: boolean;
    isDev?: boolean;
    onProgress?: (progress: WordIndexProgress) => void;
  },
): Promise<WordIndexLoadResult> {
  const isDev = options?.isDev ?? defaultIsDev();
  const language = options?.language;
  const packMeta = options?.packMeta;
  const { key, url } = buildWordIndexCacheKey(info, options);
  const existing = cachedByKey.get(key);
  if (!options?.forceReload && existing) {
    return existing;
  }

  const requestInit: RequestInit = {
    cache: options?.forceReload ? "reload" : "no-cache",
  };
  const promise = (async (): Promise<WordIndexLoadResult> => {
    try {
      const res = await fetchImpl(url, requestInit);
      if (!res.ok) {
        return {
          status: "unavailable",
          reason: "missing",
          message: unavailableMessage("missing", isDev),
        };
      }
      let raw: unknown;
      let rawText: string | null = null;
      if (options?.onProgress || typeof res.text === "function") {
        rawText = await readResponseTextWithProgress(res, options?.onProgress);
        raw = JSON.parse(rawText) as unknown;
      } else {
        raw = (await res.json()) as unknown;
      }
      const parsed = parseAndValidateWordIndex(raw, info, isDev, language, packMeta);
      if (parsed.status === "ready") {
        syncCacheByKey.set(key, parsed.data);
        if (rawText !== null) {
          void writeIndexCache(url, rawText);
        }
      }
      return parsed;
    } catch {
      if (!options?.forceReload) {
        const cachedRaw = await readIndexCache(url);
        if (cachedRaw !== null) {
          const parsed = parseAndValidateWordIndex(cachedRaw, info, isDev, language, packMeta);
          if (parsed.status === "ready") {
            syncCacheByKey.set(key, parsed.data);
            return parsed;
          }
        }
      }
      return {
        status: "unavailable",
        reason: "invalid",
        message: unavailableMessage("invalid", isDev),
      };
    }
  })();

  cachedByKey.set(key, promise);
  return promise;
}
