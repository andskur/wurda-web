import type { InfoResult } from "../wasm/pkg/web/types";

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
  count: number;
  entries: WordIndexEntry[];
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

/**
 * Maps an Old Norse headword lemma to its index bucket letter in traditional
 * Old Norse order: a, á, b, c, d, ð, e, é, f, ..., þ, æ, ø, ǫ, -.
 */
export function nonIndexLetterForLemma(lemma: string): string {
  const cleaned = lemma.trim().replace(/^\*+/, "").normalize("NFC");
  if (!cleaned || cleaned.startsWith("-")) {
    return "-";
  }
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

function expectedPackForLanguage(info: InfoResult, language?: string) {
  if (language) {
    return info.packs.find((p) => p.languages.includes(language)) ?? null;
  }
  return info.packs[0] ?? null;
}

/**
 * Validates raw parsed JSON from a word-index file against the currently
 * open lexicon (for the requested language, or the primary pack) and inscriptions releases.
 */
export function parseAndValidateWordIndex(
  raw: unknown,
  info: InfoResult,
  isDev: boolean = defaultIsDev(),
  language?: string,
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
  const expectedInsVersions =
    info.inscriptions_packs && info.inscriptions_packs.length > 0
      ? info.inscriptions_packs.map((p) => p.data_version)
      : info.inscriptions_pack?.data_version
        ? [info.inscriptions_pack.data_version]
        : [];
  const expectedInscriptions =
    language && language !== "gem-pro"
      ? null
      : expectedInsVersions.length > 0
        ? expectedInsVersions.join("+")
        : null;

  if (obj.lexiconRelease !== expectedLexicon || obj.inscriptionsRelease !== expectedInscriptions) {
    return {
      status: "unavailable",
      reason: "stale",
      message: unavailableMessage("stale", isDev),
    };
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

export function resetWordIndexCache(): void {
  cachedByKey.clear();
}

/**
 * Lazily fetches and validates a word-index JSON file. Views that need the
 * full word list call this on demand so initial page load is unaffected.
 */
export function loadWordIndex(
  info: InfoResult,
  fetchImpl: typeof fetch = fetch,
  options?: { file?: string; language?: string; forceReload?: boolean; isDev?: boolean },
): Promise<WordIndexLoadResult> {
  const isDev = options?.isDev ?? defaultIsDev();
  const language = options?.language;
  const targetPack = expectedPackForLanguage(info, language);
  const expectedInsVersions =
    info.inscriptions_packs && info.inscriptions_packs.length > 0
      ? info.inscriptions_packs.map((p) => p.data_version)
      : info.inscriptions_pack?.data_version
        ? [info.inscriptions_pack.data_version]
        : [];
  const expectedIns =
    language && language !== "gem-pro" ? "" : expectedInsVersions.join("+");
  const fileName = options?.file?.trim() || "word-index.json";
  const url = `/packs/${fileName}`;
  const key = `${language ?? ""}\0${targetPack?.data_version ?? ""}\0${expectedIns}\0${fileName}`;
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
      if (typeof res.text === "function") {
        rawText = await res.text();
        raw = JSON.parse(rawText) as unknown;
      } else {
        raw = (await res.json()) as unknown;
      }
      const parsed = parseAndValidateWordIndex(raw, info, isDev, language);
      if (parsed.status === "ready" && rawText !== null) {
        void writeIndexCache(url, rawText);
      }
      return parsed;
    } catch {
      if (!options?.forceReload) {
        const cachedRaw = await readIndexCache(url);
        if (cachedRaw !== null) {
          const parsed = parseAndValidateWordIndex(cachedRaw, info, isDev, language);
          if (parsed.status === "ready") {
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
