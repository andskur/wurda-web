// Pure prefix-walk helper for building compact word indexes from headword search.
// Kept dependency-free so both Node scripts and Vitest unit tests can import it.

export const INITIAL_PREFIXES = [
  ...Array.from("abcdefghijklmnopqrstuvwxyz"),
  "þ",
  "ø",
  "œ",
  "-",
];

// Additional headword-initial characters present in Old Norse Wiktionary dumps
// (runic glyphs, small-capital ʀ, scribal abbreviations ꝥ/ꝧ, and apostrophe -'s).
// Kept out of CHILD_CHARS so saturated Latin prefixes do not branch unnecessarily.
export const NON_EXTRA_INITIAL_PREFIXES = [
  "ʀ",
  "ꝥ",
  "ꝧ",
  "'",
  "ᚠ",
  "ᚢ",
  "ᚦ",
  "ᚬ",
  "ᚭ",
  "ᚱ",
  "ᚴ",
  "ᛁ",
  "ᛅ",
  "ᛆ",
  "ᛋ",
  "ᛏ",
  "ᛐ",
  "ᛒ",
  "ᛘ",
  "ᛚ",
  "ᛦ",
];

// Letters outside the usual alphabet in Old English headwords: runic spellings, scribal
// abbreviations, and barred b, which also stands second in three words.
export const ANG_EXTRA_INITIAL_PREFIXES = ["ł", "ƀ", "aƀ", "ꝥ", "ꝧ", "⁊", "χ", "ᚦ", "ᚷ", "ᛣ"];

// Base ASCII letters, un-folded Nordic letters (ø, œ), and space.
// Accented letters fold to base letters in the lexicon engine, so splitting on
// them would never terminate.
export const CHILD_CHARS = Array.from("abcdefghijklmnopqrstuvwxyzøœ ");

export const INDEX_LETTER_ORDER = [
  ...Array.from("abcdefghijklmnopqrst"),
  "þ",
  ...Array.from("uvwxyz"),
  "-",
];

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
];

// Gothic keeps ƕ and þ as letters of their own, after h and t.
export const GOT_INDEX_LETTER_ORDER = [
  ...Array.from("abcdefgh"),
  "ƕ",
  ...Array.from("ijklmnopqrst"),
  "þ",
  ...Array.from("uvwxyz"),
  "-",
];

// Traditional dictionary order: æ after a, œ after o, þ after t.
export const ANG_INDEX_LETTER_ORDER = [...Array.from("aæbcdefghijklmnoœpqrstþuvwxyz"), "-"];

const LETTER_RANK = new Map(INDEX_LETTER_ORDER.map((ch, idx) => [ch, idx]));
const NON_LETTER_RANK = new Map(NON_INDEX_LETTER_ORDER.map((ch, idx) => [ch, idx]));
const GOT_LETTER_RANK = new Map(GOT_INDEX_LETTER_ORDER.map((ch, idx) => [ch, idx]));
const ANG_LETTER_RANK = new Map(ANG_INDEX_LETTER_ORDER.map((ch, idx) => [ch, idx]));

/**
 * Maps a Proto-Germanic headword lemma to its index bucket letter ("a".."z", "þ", or "-").
 */
export function indexLetterForLemma(lemma) {
  const cleaned = String(lemma).trim().replace(/^\*+/, "");
  if (!cleaned || cleaned.startsWith("-")) {
    return "-";
  }
  const first = Array.from(cleaned)[0].toLowerCase();
  if (first === "þ") return "þ";
  if (first === "ƕ") return "h";
  if (first === "æ") return "a";
  const decomposed = first.normalize("NFD").replace(/\p{M}/gu, "");
  const base = Array.from(decomposed)[0] ?? first;
  if (base === "æ") return "a";
  if (base === "ǫ") return "o";
  return base || "-";
}

const RUNIC_RE = /[\u{16A0}-\u{16FF}]/u;

export function isRuneOrSignLemma(lemma) {
  const trimmed = String(lemma).trim().replace(/^\*+/, "");
  if (!trimmed) return false;
  if (RUNIC_RE.test(trimmed)) return true;
  const first = Array.from(trimmed)[0];
  return first === "ꝥ" || first === "ꝧ";
}

/**
 * Maps an Old Norse headword lemma to its index bucket letter in traditional
 * Old Norse order: a, á, b, c, d, ð, e, é, f, ..., þ, æ, ø, ǫ, -, runes.
 */
export function nonIndexLetterForLemma(lemma) {
  const cleaned = String(lemma).trim().replace(/^\*+/, "").normalize("NFC");
  if (isRuneOrSignLemma(cleaned)) {
    return "runes";
  }
  if (!cleaned || cleaned.startsWith("-")) {
    return "-";
  }
  const first = Array.from(cleaned)[0].toLowerCase();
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
  if (NON_LETTER_RANK.has(base)) return base;
  return base || "-";
}

/**
 * Maps an Old English headword to its index letter: marks are left out, ð and ƿ are þ and w.
 */
export function angIndexLetterForLemma(lemma) {
  const cleaned = String(lemma).trim().replace(/^\*+/, "");
  const first = Array.from(cleaned.normalize("NFD"))[0]?.toLowerCase() ?? "";
  if (first === "ð") return "þ";
  if (first === "ƿ") return "w";
  return ANG_LETTER_RANK.has(first) ? first : "-";
}

function angSortKey(lemma) {
  const cleaned = String(lemma).trim().replace(/^[*-]+/, "").normalize("NFD");
  let out = "";
  for (const ch of Array.from(cleaned.replace(/\p{M}/gu, "").toLowerCase())) {
    const base = ch === "ð" ? "þ" : ch === "ƿ" ? "w" : ch;
    const idx = ANG_LETTER_RANK.get(base);
    out += idx === undefined ? `99${ch}` : String(idx).padStart(2, "0");
  }
  return out;
}

function sortKey(lemma) {
  const cleaned = String(lemma).trim().replace(/^\*+/, "").replace(/^-+/, "");
  let out = "";
  for (const ch of Array.from(cleaned.normalize("NFD"))) {
    if (/\p{M}/u.test(ch)) continue;
    const lower = ch.toLowerCase();
    if (lower === "þ") {
      out += "t\uffff";
    } else if (lower === "ƕ") {
      out += "hw";
    } else if (lower === "æ") {
      out += "ae";
    } else if (lower === "ǫ") {
      out += "o";
    } else {
      out += lower;
    }
  }
  return out;
}

function nonCharRank(ch) {
  const idx = NON_LETTER_RANK.get(ch);
  if (idx !== undefined) return String(idx).padStart(2, "0");
  return `99${ch}`;
}

function nonSortKey(lemma) {
  const cleaned = String(lemma).trim().replace(/^\*+/, "").replace(/^-+/, "").normalize("NFC");
  let out = "";
  for (const ch of Array.from(cleaned)) {
    const lower = ch.toLowerCase();
    if (lower === "ǽ" || lower === "ǣ") {
      out += nonCharRank("æ");
    } else if (lower === "ǿ" || lower === "œ") {
      out += nonCharRank("ø");
    } else if (lower === "ǭ" || lower === "ö") {
      out += nonCharRank("ǫ");
    } else if (NON_LETTER_RANK.has(lower)) {
      out += nonCharRank(lower);
    } else {
      const base = Array.from(lower.normalize("NFD").replace(/\p{M}/gu, ""))[0] ?? lower;
      out += nonCharRank(base);
    }
  }
  return out;
}

/**
 * Maps a Gothic headword lemma to its index bucket letter. Only ƕ differs from Proto-Germanic.
 */
export function gotIndexLetterForLemma(lemma) {
  const cleaned = String(lemma).trim().replace(/^\*+/, "").toLowerCase();
  return cleaned.startsWith("ƕ") ? "ƕ" : indexLetterForLemma(lemma);
}

function gotSortKey(lemma) {
  return sortKey(String(lemma).replace(/ƕ/gi, "h\uffff"));
}

const INDEX_ORDERS = {
  non: { bucketFn: nonIndexLetterForLemma, rankMap: NON_LETTER_RANK, keyFn: nonSortKey },
  got: { bucketFn: gotIndexLetterForLemma, rankMap: GOT_LETTER_RANK, keyFn: gotSortKey },
  ang: { bucketFn: angIndexLetterForLemma, rankMap: ANG_LETTER_RANK, keyFn: angSortKey },
};
const DEFAULT_INDEX_ORDER = {
  bucketFn: indexLetterForLemma,
  rankMap: LETTER_RANK,
  keyFn: sortKey,
};

/**
 * Deterministically sorts index entries in the letter order of `options.language`,
 * or in Proto-Germanic order when the language has none of its own.
 */
export function sortWordIndexEntries(entries, options = {}) {
  const { bucketFn, rankMap, keyFn } = INDEX_ORDERS[options.language] ?? DEFAULT_INDEX_ORDER;
  const orderLen = rankMap.size;

  return [...entries].sort((a, b) => {
    const la = bucketFn(a.lemma);
    const lb = bucketFn(b.lemma);
    const ra = rankMap.get(la) ?? orderLen - 1;
    const rb = rankMap.get(lb) ?? orderLen - 1;
    if (ra !== rb) return ra - rb;
    if (la !== lb) return la < lb ? -1 : 1;

    const ka = keyFn(a.lemma);
    const kb = keyFn(b.lemma);
    if (ka !== kb) return ka < kb ? -1 : 1;

    if (a.lemma !== b.lemma) return a.lemma < b.lemma ? -1 : 1;
    if (a.id !== b.id) return a.id < b.id ? -1 : 1;
    return 0;
  });
}

const EXTRA_INITIAL_PREFIXES = {
  non: NON_EXTRA_INITIAL_PREFIXES,
  ang: ANG_EXTRA_INITIAL_PREFIXES,
};

/**
 * Walks headword prefixes using searchHeadwords(query, limit) until every
 * saturated bucket (truncated or hits.length >= limit) is split down to base
 * letters. Records hits at each prefix before splitting so exact whole-word
 * matches at a saturated prefix are never dropped.
 */
export function walkWordIndex(searchHeadwords, expectedCount, options = {}) {
  const limit = options.limit ?? 100;
  const maxDepth = options.maxDepth ?? 24;
  const visited = new Set();
  const defaultInitials = [
    ...INITIAL_PREFIXES,
    ...(EXTRA_INITIAL_PREFIXES[options.language] ?? []),
  ];
  const queue = [...(options.initialPrefixes ?? defaultInitials)];
  const childChars = options.childChars ?? CHILD_CHARS;
  const entriesById = new Map();
  let queries = 0;

  while (queue.length > 0) {
    const prefix = queue.shift();
    if (visited.has(prefix)) continue;
    visited.add(prefix);

    const res = searchHeadwords(prefix, limit);
    queries += 1;

    for (const hit of res.hits) {
      if (!entriesById.has(hit.entry_id)) {
        entriesById.set(hit.entry_id, {
          id: hit.entry_id,
          lemma: hit.lemma,
          pos: hit.pos,
          class: hit.class ?? null,
          gloss: hit.gloss_preview ?? "",
          attested: hit.label?.kind === "attested",
        });
      }
    }

    if ((res.truncated || res.hits.length >= limit) && prefix.length < maxDepth) {
      for (const ch of childChars) {
        const next = prefix + ch;
        if (!visited.has(next)) {
          queue.push(next);
        }
      }
    }
  }

  if (entriesById.size !== expectedCount) {
    throw new Error(
      `Word index walk found ${entriesById.size} unique entries, expected ${expectedCount} (after ${queries} queries).`,
    );
  }

  return {
    entries: sortWordIndexEntries(entriesById.values(), { language: options.language }),
    queries,
  };
}
