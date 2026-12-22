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

const LETTER_RANK = new Map<string, number>(INDEX_LETTER_ORDER.map((ch, idx) => [ch, idx]));

/**
 * Maps a headword lemma to its index bucket letter ("a".."z", "þ", or "-" for suffixes).
 */
export function indexLetterForLemma(lemma: string): string {
  const cleaned = lemma.trim().replace(/^\*+/, "");
  if (!cleaned || cleaned.startsWith("-")) {
    return "-";
  }
  const first = Array.from(cleaned)[0]?.toLowerCase() ?? "";
  if (first === "þ") return "þ";
  if (first === "ƕ") return "h";
  if (first === "æ") return "a";
  const decomposed = first.normalize("NFD").replace(/\p{M}/gu, "");
  const base = Array.from(decomposed)[0] ?? first;
  if (base === "æ") return "a";
  if (base === "ǫ") return "o";
  return base || "-";
}

export function compareIndexLetters(a: string, b: string): number {
  const ra = LETTER_RANK.get(a) ?? INDEX_LETTER_ORDER.length - 1;
  const rb = LETTER_RANK.get(b) ?? INDEX_LETTER_ORDER.length - 1;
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

/**
 * Validates raw parsed JSON from /packs/word-index.json against the currently
 * open lexicon and inscriptions releases.
 */
export function parseAndValidateWordIndex(raw: unknown, info: InfoResult): WordIndexLoadResult {
  if (!raw || typeof raw !== "object") {
    return {
      status: "unavailable",
      reason: "invalid",
      message: "The word index is unreadable. Run npm run setup to rebuild it.",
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
      message: "The word index format is not recognized. Run npm run setup to rebuild it.",
    };
  }

  const expectedLexicon = info.packs[0]?.data_version ?? null;
  const expectedInscriptions = info.inscriptions_pack?.data_version ?? null;

  if (obj.lexiconRelease !== expectedLexicon || obj.inscriptionsRelease !== expectedInscriptions) {
    return {
      status: "unavailable",
      reason: "stale",
      message: "The word index does not match the loaded packs. Run npm run setup to rebuild it.",
    };
  }

  if (obj.count !== obj.entries.length) {
    return {
      status: "unavailable",
      reason: "invalid",
      message: "The word index entry count does not match its list. Run npm run setup to rebuild it.",
    };
  }

  const entries: WordIndexEntry[] = [];
  for (const row of obj.entries) {
    if (!isValidTuple(row)) {
      return {
        status: "unavailable",
        reason: "invalid",
        message: "The word index contains malformed entries. Run npm run setup to rebuild it.",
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
      lexiconRelease: obj.lexiconRelease,
      inscriptionsRelease: obj.inscriptionsRelease,
      count: entries.length,
      entries,
    },
  };
}

let cachedKey: string | null = null;
let cachedPromise: Promise<WordIndexLoadResult> | null = null;

export function resetWordIndexCache(): void {
  cachedKey = null;
  cachedPromise = null;
}

/**
 * Lazily fetches and validates /packs/word-index.json. Views that need the
 * full word list call this on demand so initial page load is unaffected.
 */
export function loadWordIndex(
  info: InfoResult,
  fetchImpl: typeof fetch = fetch,
): Promise<WordIndexLoadResult> {
  const key = `${info.packs[0]?.data_version ?? ""}\0${info.inscriptions_pack?.data_version ?? ""}`;
  if (cachedKey === key && cachedPromise) {
    return cachedPromise;
  }

  cachedKey = key;
  cachedPromise = (async (): Promise<WordIndexLoadResult> => {
    try {
      const res = await fetchImpl("/packs/word-index.json");
      if (!res.ok) {
        return {
          status: "unavailable",
          reason: "missing",
          message: "The word index is missing. Run npm run setup to build it.",
        };
      }
      const raw: unknown = await res.json();
      return parseAndValidateWordIndex(raw, info);
    } catch {
      return {
        status: "unavailable",
        reason: "invalid",
        message: "The word index could not be loaded. Run npm run setup to rebuild it.",
      };
    }
  })();

  return cachedPromise;
}
