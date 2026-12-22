// Pure prefix-walk helper for building the compact word index from headword search.
// Kept dependency-free so both Node scripts and Vitest unit tests can import it.

export const INITIAL_PREFIXES = [
  ...Array.from("abcdefghijklmnopqrstuvwxyz"),
  "þ",
  "-",
];

// Base ASCII letters and space only. Accented characters fold to base letters
// in the lexicon engine, so splitting on them would never terminate.
export const CHILD_CHARS = Array.from("abcdefghijklmnopqrstuvwxyz ");

export const INDEX_LETTER_ORDER = [
  ...Array.from("abcdefghijklmnopqrst"),
  "þ",
  ...Array.from("uvwxyz"),
  "-",
];

const LETTER_RANK = new Map(INDEX_LETTER_ORDER.map((ch, idx) => [ch, idx]));

/**
 * Maps a headword lemma to its index bucket letter ("a".."z", "þ", or "-" for suffixes).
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

/**
 * Deterministically sorts index entries by bucket letter (a..t, þ, u..z, -),
 * folded lemma, raw lemma, and entry id.
 */
export function sortWordIndexEntries(entries) {
  return [...entries].sort((a, b) => {
    const la = indexLetterForLemma(a.lemma);
    const lb = indexLetterForLemma(b.lemma);
    const ra = LETTER_RANK.get(la) ?? INDEX_LETTER_ORDER.length - 1;
    const rb = LETTER_RANK.get(lb) ?? INDEX_LETTER_ORDER.length - 1;
    if (ra !== rb) return ra - rb;
    if (la !== lb) return la < lb ? -1 : 1;

    const ka = sortKey(a.lemma);
    const kb = sortKey(b.lemma);
    if (ka !== kb) return ka < kb ? -1 : 1;

    if (a.lemma !== b.lemma) return a.lemma < b.lemma ? -1 : 1;
    if (a.id !== b.id) return a.id < b.id ? -1 : 1;
    return 0;
  });
}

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
  const queue = [...INITIAL_PREFIXES];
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
      for (const ch of CHILD_CHARS) {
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
    entries: sortWordIndexEntries(entriesById.values()),
    queries,
  };
}
