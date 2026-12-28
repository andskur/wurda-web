import type {
  Attestation,
  InscriptionFindPlace,
  InscriptionObjectInfo,
} from "../wasm/pkg/web/types";

const COUNTRY_NAMES: Record<string, string> = {
  BY: "Belarus",
  DE: "Germany",
  DK: "Denmark",
  EE: "Estonia",
  FI: "Finland",
  FO: "Faroe Islands",
  FR: "France",
  GB: "United Kingdom",
  GL: "Greenland",
  IE: "Ireland",
  IM: "Isle of Man",
  IS: "Iceland",
  IT: "Italy",
  LV: "Latvia",
  NL: "Netherlands",
  NO: "Norway",
  PL: "Poland",
  RU: "Russia",
  SE: "Sweden",
  TR: "Turkey",
  UA: "Ukraine",
};

const SWEDISH_PROVINCES: Record<string, string> = {
  Bo: "Bohuslän",
  D: "Dalarna",
  Ds: "Dalsland",
  G: "Gotland",
  Gs: "Gästrikland",
  Hr: "Härjedalen",
  Hs: "Hälsingland",
  J: "Jämtland",
  Lp: "Lappland",
  M: "Medelpad",
  Nä: "Närke",
  Sm: "Småland",
  Sö: "Södermanland",
  U: "Uppland",
  Vg: "Västergötland",
  Vr: "Värmland",
  Vs: "Västmanland",
  Ån: "Ångermanland",
  Ög: "Östergötland",
  Öl: "Öland",
};

export function countryName(code: string): string {
  return COUNTRY_NAMES[code] ?? code;
}

export function extractCountryCodeFromFindPlace(findPlace: string | null): string | null {
  if (!findPlace) return null;
  const parts = findPlace.split(",").map((t) => t.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const last = parts[parts.length - 1];
  return /^[A-Z]{2}$/.test(last) ? last : null;
}

export function matchesAttestationFilter(
  att: { inscription_id?: string; signum: string; find_place: string | null },
  country: string,
  regionQuery: string,
  engineMatchedIds?: ReadonlySet<string>,
): boolean {
  const code = extractCountryCodeFromFindPlace(att.find_place);
  if (country && code !== country) {
    return false;
  }
  const needle = regionQuery.trim().toLowerCase();
  if (!needle) {
    return true;
  }
  if (att.inscription_id && engineMatchedIds?.has(att.inscription_id)) {
    return true;
  }
  const candidates: string[] = [];
  if (att.find_place) {
    candidates.push(att.find_place.toLowerCase());
  }
  const prov = swedishProvinceFromSignum(att.signum);
  if (prov) {
    candidates.push(prov.toLowerCase());
  }
  if (code) {
    candidates.push(countryName(code).toLowerCase());
  }
  const needles = [needle];
  if (needle.includes("jutland")) {
    needles.push(needle.replaceAll("jutland", "jylland"));
  }
  return candidates.some((c) => needles.some((n) => c.includes(n)));
}

export function swedishProvinceFromSignum(signum: string): string | null {
  const prefix = signum.trim().split(/\s+/)[0];
  return prefix ? (SWEDISH_PROVINCES[prefix] ?? null) : null;
}

function isUnknownPlace(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed === "" || trimmed === "?" || trimmed === "?, Sverige";
}

export function formatDetailFindPlace(signum: string, fp: InscriptionFindPlace): string[] {
  const parts: string[] = [];
  if (fp.place && !isUnknownPlace(fp.place)) {
    parts.push(fp.place);
  }
  if (fp.parish && !isUnknownPlace(fp.parish)) {
    parts.push(fp.parish);
  }
  if (fp.district && !isUnknownPlace(fp.district)) {
    parts.push(fp.district);
  }
  const prov = swedishProvinceFromSignum(signum);
  if (prov && !parts.some((p) => p.includes(prov))) {
    parts.push(prov);
  }
  if (fp.country) {
    parts.push(countryName(fp.country));
  }
  return parts;
}

export function formatCompactAttestationPlace(signum: string, rawFindPlace: string | null): string | null {
  if (!rawFindPlace) return null;
  const tokens = rawFindPlace
    .split(", ")
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return null;

  let countryCode: string | null = null;
  const last = tokens[tokens.length - 1];
  if (last in COUNTRY_NAMES) {
    countryCode = tokens.pop() ?? null;
  }

  const prov = swedishProvinceFromSignum(signum);
  const parts: string[] = [];

  if (tokens.length > 0) {
    const first = tokens[0];
    if (prov) {
      if (!isUnknownPlace(first) && !/\bhd\b/i.test(first)) {
        parts.push(first);
      }
      parts.push(prov);
    } else {
      const joined = tokens.join(", ");
      const hdIdx = joined.lastIndexOf("hd, ");
      if (tokens.length >= 2 && hdIdx >= 0) {
        const place = tokens[0];
        const region = joined.slice(hdIdx + 4).trim();
        if (!isUnknownPlace(place) && !/\bhd\b/i.test(place)) {
          parts.push(place);
        }
        if (region && !isUnknownPlace(region)) {
          parts.push(region);
        }
      } else {
        for (const tok of tokens) {
          if (!isUnknownPlace(tok)) {
            parts.push(tok);
          }
        }
      }
    }
  } else if (prov) {
    parts.push(prov);
  }

  if (countryCode) {
    parts.push(countryName(countryCode));
  }
  return parts.length > 0 ? parts.join(", ") : null;
}

/** Swedish words in Rundata's datings, longer phrases first. */
const SWEDISH_DATING_WORDS = new Map<string, string>([
  ["ej yngre än mitten av ", "not later than the middle of the "],
  ["utom D som är M troligen ", "except D, which is medieval, probably "],
  ["går ej att tidfästa närmare", "cannot be dated more closely"],
  ["ev. sen efterbildning av runsten", "possibly late imitation of a runestone"],
  ["funnet i ett 1300-talslager", "found in a 1300s layer"],
  ["eller något tidigare", "or somewhat earlier"],
  ["eller något senare", "or somewhat later"],
  ["eller lite senare", "or slightly later"],
  ["eller strax efter", "or shortly after"],
  ["eller ngt äldre", "or somewhat older"],
  ["eller ännu yngre", "or even younger"],
  ["eller möjligen M", "or possibly medieval"],
  ["Eller från nyare tid?", "Or from modern times?"],
  ["eller senare", "or later"],
  ["eller sentida", "or post-medieval"],
  ["senare delen av ", "later part of the "],
  ["första delen av ", "first part of the "],
  ["arkeologisk datering", "archaeological dating"],
  ["konsthistorisk datering", "art-historical dating"],
  ["numismatisk datering", "coin dating"],
  ["dendrokronologisk datering", "tree-ring dating"],
  ["dendrokronologi", "tree-ring dating"],
  ["dendrokr.", "tree-ring dating"],
  ["typologisk datering", "typological dating"],
  ["stratigr.", "stratigraphic"],
  ["stratig.", "stratigraphic"],
  ["runogr.", "runographic"],
  ["andra hälften av ", "second half of the "],
  ["senare hälften av ", "second half of the "],
  ["första hälften av ", "first half of the "],
  ["sista hälften av ", "second half of the "],
  ["2. hälften av ", "second half of the "],
  ["början av ", "early "],
  ["mitten av ", "mid-"],
  ["slutet av ", "late "],
  ["kristen efter-Jelling", "Christian after Jelling"],
  ["efter-Jelling", "after Jelling"],
  ["efter-jelling", "after Jelling"],
  ["för-Jelling", "pre-Jelling"],
  ["inte före ", "not before "],
  ["ej senare än", "not later than"],
  ["Ej äldre än", "not older than"],
  ["äldre än ", "older than "],
  ["tidigast ", "earliest "],
  ["senast ", "latest "],
  ["eventuellt ", "possibly "],
  ["troligen ", "probably "],
  ["troligen", "probably"],
  ["trol. ", "probably "],
  ["möjl. ", "possibly "],
  ["ev. ", "possibly "],
  ["ev ", "possibly "],
  ["omkr. ", "ca "],
  [" el. ", " or "],
  ["strax efter ", "shortly after "],
  ["samtidig med ", "contemporary with "],
  ["hög-senmedeltid", "High to Late Middle Ages"],
  ["hög/senmedeltid", "High or Late Middle Ages"],
  ["högmedeltid", "High Middle Ages"],
  ["sen medeltid", "late Middle Ages"],
  ["tidig medeltid", "early Middle Ages"],
  ["senmedeltid", "late Middle Ages"],
  ["eftermedeltida", "post-medieval"],
  ["sen vikingatid", "late Viking Age"],
  ["tidigvikingatida", "early Viking Age"],
  ["senromansk", "late Romanesque"],
  ["romansk", "Romanesque"],
  ["renässans", "Renaissance"],
  ["övergångstid", "transitional period"],
  ["tidig oornamenterad", "early unornamented"],
  ["oornerad", "unornamented"],
  ["tidigt ", "early "],
  ["periode ", "period "],
  ["korstolen är från", "the choir stall is from"],
  ["(myntet)", "(coin)"],
  ["(runinskriften)", "(runic inscription)"],
  ["efter år ", "after "],
  ["äldre", "older"],
  ["yngre", "younger"],
  ["efter ", "after "],
  ["före ", "before "],
  ["januari", "January"],
  ["februari", "February"],
  ["mars", "March"],
  ["april", "April"],
  ["maj", "May"],
  ["juni", "June"],
  ["juli", "July"],
  ["augusti", "August"],
  ["september", "September"],
  ["oktober", "October"],
  ["november", "November"],
  ["december", "December"],
  ["eller ", "or "],
  ["ung, ", "young, "],
]);

const SWEDISH_DATING_PATTERN = new RegExp(
  [...SWEDISH_DATING_WORDS.keys()].map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"),
  "g",
);

/** The end, middle and beginning of a century. */
const PART_OF_CENTURY: Record<string, string> = { s: "late ", m: "mid-", b: "early " };

function formatDatingRemainder(rest: string): string {
  const s = rest
    .replaceAll(
      "föremålet är från 600-t, inskriften kan vara urnordisk eller övergångsform",
      "object from 600s, inscription may be Proto-Norse or transitional",
    )
    .replaceAll("oviss datering", "uncertain dating")
    .replaceAll("osäker datering", "uncertain dating")
    .replaceAll("ej äldre än", "not older than")
    .replaceAll("något yngre än", "slightly younger than")
    .replaceAll("s 400-t - b 500-t", "late 400s\u2013early 500s")
    .replaceAll("m 500-t", "mid-500s")
    .replaceAll(" - ca ", "\u2013ca ")
    .replace(SWEDISH_DATING_PATTERN, (word) => SWEDISH_DATING_WORDS.get(word) ?? word)
    .replace(/(^| )([smb]) (?=[0-9])/g, (_, lead: string, part: string) =>
      `${lead}${PART_OF_CENTURY[part]}`,
    );

  let out = "";
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === "-" && i > 0 && /[0-9]/.test(s[i - 1])) {
      const tail = s.slice(i);
      if (
        tail.startsWith("-talets mitt") &&
        (tail.length === 12 || !/\p{L}/u.test(tail[12]))
      ) {
        const match = out.match(/([0-9]+)$/);
        if (match) {
          out = `${out.slice(0, out.length - match[1].length)}mid-${match[1]}s`;
          i += 12;
          continue;
        }
      }
      let matched = false;
      for (const suf of ["-talet", "-tal", "-t"]) {
        if (tail.startsWith(suf) && (tail.length === suf.length || !/\p{L}/u.test(tail[suf.length]))) {
          out += "s";
          i += suf.length;
          matched = true;
          break;
        }
      }
      if (matched) continue;
    }
    if (
      ch === "-" &&
      i > 0 &&
      i + 1 < s.length &&
      /[0-9]/.test(s[i - 1]) &&
      /[0-9]/.test(s[i + 1])
    ) {
      let j = i + 1;
      while (j < s.length && /[0-9]/.test(s[j])) {
        j += 1;
      }
      const tail = s.slice(j);
      for (const suf of ["-talet", "-tal", "-t"]) {
        if (tail.startsWith(suf) && (tail.length === suf.length || !/\p{L}/u.test(tail[suf.length]))) {
          out += "s";
          break;
        }
      }
      out += "\u2013";
      i += 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function formatDatingClause(clause: string): string {
  const s = clause.trim();
  if (s === "U eller sentida?") {
    return "Proto-Norse period or post-medieval?";
  }

  let periodLabel: string;
  let rest: string;
  if (s.startsWith("U/V")) {
    periodLabel = "Proto-Norse or Viking Age";
    rest = s.slice(3);
  } else if (s.startsWith("U?")) {
    periodLabel = "Proto-Norse period?";
    rest = s.slice(2);
  } else if (s === "U") {
    periodLabel = "Proto-Norse period";
    rest = "";
  } else if (s.startsWith("U ")) {
    periodLabel = "Proto-Norse period";
    rest = s.slice(2);
  } else if (s.startsWith("V/M")) {
    periodLabel = "Viking Age or medieval period";
    rest = s.slice(3);
  } else if (s.startsWith("V?")) {
    periodLabel = "Viking Age?";
    rest = s.slice(2);
  } else if (s === "V") {
    periodLabel = "Viking Age";
    rest = "";
  } else if (s.startsWith("V ")) {
    periodLabel = "Viking Age";
    rest = s.slice(2);
  } else if (s.startsWith("M?")) {
    periodLabel = "Medieval period?";
    rest = s.slice(2);
  } else if (s === "M") {
    periodLabel = "Medieval period";
    rest = "";
  } else if (s.startsWith("M ")) {
    periodLabel = "Medieval period";
    rest = s.slice(2);
  } else if (s.startsWith("M, ")) {
    periodLabel = "Medieval period";
    rest = s.slice(3);
  } else {
    return formatDatingRemainder(s);
  }

  const restTrimmed = rest.trim();
  if (!restTrimmed) {
    return periodLabel;
  }
  const formattedRest = formatDatingRemainder(restTrimmed);
  return formattedRest.startsWith("(")
    ? `${periodLabel} ${formattedRest}`
    : `${periodLabel}, ${formattedRest}`;
}

export function formatDatingEn(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.toLowerCase() === "undated") {
    return "Undated";
  }
  if (trimmed.includes(" ; ")) {
    return trimmed.split(" ; ").map(formatDatingClause).join("; ");
  }
  if (trimmed.startsWith("§") && trimmed.includes(", §")) {
    return trimmed
      .split(", ")
      .map((part) => {
        const eq = part.indexOf("=");
        if (eq >= 0) {
          return `${part.slice(0, eq)}: ${formatDatingClause(part.slice(eq + 1))}`;
        }
        return formatDatingClause(part);
      })
      .join(", ");
  }
  return formatDatingClause(trimmed);
}

/** How a carved word was linked to its dictionary entry. */
export function formatLinkBasis(basis: string): string {
  return basis === "translated_word_list" ? "word list" : basis;
}

const YEAR_PREFIX_PERIODS = new Set([
  "viking",
  "viking_uncertain",
  "viking_and_medieval",
  "medieval",
  "medieval_uncertain",
]);

export function formatDatingWithYears(dating: {
  text: string;
  period?: string | null;
  year_from?: number | null;
  year_to?: number | null;
}): string {
  const words = formatDatingEn(dating.text);
  const period = dating.period ?? "";
  if (!YEAR_PREFIX_PERIODS.has(period)) {
    return words;
  }
  const yf = dating.year_from ?? null;
  const yt = dating.year_to ?? null;
  if (yf !== null && yt !== null) {
    const span = yf === yt ? `${yf}` : `${yf}\u2013${yt}`;
    return `${span} (${words})`;
  }
  if (yf !== null) return `from ${yf} (${words})`;
  if (yt !== null) return `to ${yt} (${words})`;
  return words;
}

/**
 * Groups counted or fragmentary object descriptions (such as "2 fragments of a grave slab"
 * or "3 joining fragments of a runestone") under their base object name for the filter menu.
 */
export function objectTypeGroup(objectTypeEn: string): string {
  let s = objectTypeEn.trim();
  // Strip leading count + fragment/part/piece qualifiers.
  s = s.replace(
    /^\d+\s+(?:joining\s+|joined\s+|carved\s+)?(?:fragments?|parts?|pieces?)\s+(?:\([^)]*\)\s+)?of\s+(?:an?\s+|the\s+)?/i,
    "",
  );
  s = s.replace(
    /^(?:many|small|two|three|four)\s+fragments?\s+of\s+(?:an?\s+|the\s+)?/i,
    "",
  );
  s = s.replace(/^fragment\s+of\s+(?:an?\s+|the\s+)?/i, "");
  // Strip trailing parentheticals, comma clauses, and uncertainty markers.
  s = s.split(",")[0] ?? s;
  s = s.replace(/\s*\([^)]*\)\s*$/g, "").replace(/\?+$/, "").trim();
  // Normalise simple plural heads produced after "fragments of ...".
  if (s.endsWith("grave slabs")) s = "grave slab";
  if (s.endsWith("runestones")) s = "runestone";
  // Group "runestone shaped as ..." / "runestone in ..." under "runestone".
  const baseMatch = s.match(/^(grave slab|runestone|stone cross|bowl|comb|amulet)\b/i);
  if (baseMatch) return baseMatch[1].toLowerCase();
  return s || objectTypeEn.trim();
}

export function formatReadingLabel(kind: string, text?: string): string {
  switch (kind) {
    case "fornspr":
      return "Normalisation (National Old Nordic)";
    case "fvn":
      return "Normalisation (Old West Norse)";
    case "english":
    case "translation_en":
      if (text && text.trimStart().startsWith("[Norska]")) {
        return "Translation (Norwegian only; no English translation in source)";
      }
      return "Translation (English)";
    case "translation_de":
      return "Translation (German)";
    case "note_en":
      return "Note (English)";
    case "note_de":
      return "Note (German)";
    default:
      return kind;
  }
}

export function formatCoordinates(lat: number, lon: number): string {
  const latDir = lat >= 0 ? "N" : "S";
  const lonDir = lon >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(4)}° ${latDir}, ${Math.abs(lon).toFixed(4)}° ${lonDir}`;
}

export function isContinentalRecord(record: {
  corpus?: string | null;
  source?: { database?: string | null; url?: string | null } | null;
}): boolean {
  if (record.corpus === "continental") return true;
  const db = record.source?.database?.toLowerCase() ?? "";
  const url = record.source?.url?.toLowerCase() ?? "";
  return db.includes("runesdb") || url.includes("runesdb.de") || url.includes("zenodo.org/records/17531311");
}

export function formatObjectTypeEn(obj: InscriptionObjectInfo): string | null {
  return obj.object_type_en ?? null;
}

export function formatMaterialEn(obj: InscriptionObjectInfo): string | null {
  return obj.material_en ?? obj.material_type_en ?? null;
}

export function inscriptionHref(idOrSignum: string): string {
  return `/inscription/${encodeURIComponent(idOrSignum)}`;
}

/**
 * Convert a UTF-8 byte offset (as emitted by Rust `ErrorSpan`) into a JS UTF-16
 * string index. Handles multi-byte characters and surrogate pairs safely,
 * clamping out-of-range offsets to `[0, text.length]`.
 */
export function utf8ByteOffsetToUtf16(text: string, byteOffset: number): number {
  if (byteOffset <= 0) return 0;
  let bytes = 0;
  let i = 0;
  while (i < text.length) {
    if (bytes >= byteOffset) return i;
    const cp = text.codePointAt(i)!;
    const utf8Len = cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;
    if (bytes + utf8Len > byteOffset) return i;
    bytes += utf8Len;
    i += cp > 0xffff ? 2 : 1;
  }
  return text.length;
}

export interface TextSpan {
  start: number;
  end: number;
}

export function splitBySpan(
  text: string,
  span: TextSpan | null | undefined,
): { before: string; match: string; after: string } | null {
  if (!span || span.start < 0 || span.end <= span.start) return null;
  const start = utf8ByteOffsetToUtf16(text, span.start);
  const end = utf8ByteOffsetToUtf16(text, span.end);
  if (end <= start) return null;
  return {
    before: text.slice(0, start),
    match: text.slice(start, end),
    after: text.slice(end),
  };
}

export interface LinkedSpan<T> {
  start: number;
  end: number;
  data: T;
}

export interface TextSegment<T> {
  text: string;
  data: T | null;
}

export function splitByLinkedSpans<T>(
  text: string,
  spans: Array<LinkedSpan<T>>,
): Array<TextSegment<T>> {
  if (spans.length === 0) {
    return [{ text, data: null }];
  }
  const normalized = spans
    .map((s) => ({
      start: utf8ByteOffsetToUtf16(text, s.start),
      end: utf8ByteOffsetToUtf16(text, s.end),
      data: s.data,
    }))
    .filter((s) => s.end > s.start && s.start < text.length)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const segments: Array<TextSegment<T>> = [];
  let cursor = 0;
  for (const seg of normalized) {
    if (seg.start < cursor) continue;
    if (seg.start > cursor) {
      segments.push({ text: text.slice(cursor, seg.start), data: null });
    }
    segments.push({ text: text.slice(seg.start, seg.end), data: seg.data });
    cursor = seg.end;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), data: null });
  }
  return segments;
}

export function formatSummaryFindPlace(signum: string, fp: InscriptionFindPlace): string {
  const parts = formatDetailFindPlace(signum, fp);
  const compact: string[] = [];
  if (fp.place && !isUnknownPlace(fp.place) && !/\bhd\b/i.test(fp.place)) {
    compact.push(fp.place);
  }
  const prov = swedishProvinceFromSignum(signum);
  if (prov && !compact.some((p) => p.includes(prov))) {
    compact.push(prov);
  } else if (!prov && fp.district && !isUnknownPlace(fp.district) && !/\bhd\b/i.test(fp.district)) {
    if (!compact.includes(fp.district)) compact.push(fp.district);
  }
  if (fp.country) {
    compact.push(countryName(fp.country));
  }
  if (compact.length > 0) return compact.join(", ");
  return parts.join(", ");
}

export interface CarvedFormGroup {
  isCompound: boolean;
  form: string;
  inscriptions: Array<{ inscriptionId: string; signum: string }>;
  overflowCount: number;
}

const MAX_CARVED_SIGNUMS = 3;

const NO_RUNES_REASONS: Readonly<Record<string, string>> = {
  contains_latin_letters: "Carved in Latin letters.",
  frisian_or_non_elder_futhark_runes: "Uses runes outside the Elder Futhark.",
  letter_without_rune: "The reading has a letter with no known rune.",
  no_certain_runes: "No rune is read with certainty.",
  rune_shapes_disputed: "The rune shapes are disputed.",
};

export function formatNoRunesReason(reason: string | null | undefined): string {
  if (!reason) return "No readable runes.";
  return NO_RUNES_REASONS[reason] ?? reason;
}

export function groupCarvedAttestations(
  attestations: ReadonlyArray<
    Pick<Attestation, "kind" | "token_raw" | "matched_form" | "inscription_id" | "signum">
  >,
): CarvedFormGroup[] {
  if (attestations.length === 0) return [];
  const groups: Array<{
    isCompound: boolean;
    form: string;
    allInscriptions: Array<{ inscriptionId: string; signum: string }>;
    seenIds: Set<string>;
  }> = [];
  const indexByKey = new Map<string, number>();

  for (const att of attestations) {
    const isCompound = att.kind === "compound";
    const form = isCompound ? att.matched_form : att.token_raw;
    const key = `${isCompound ? "c" : "d"}\0${form}`;
    const existingIdx = indexByKey.get(key);
    if (existingIdx !== undefined) {
      const group = groups[existingIdx];
      if (!group.seenIds.has(att.inscription_id)) {
        group.seenIds.add(att.inscription_id);
        group.allInscriptions.push({
          inscriptionId: att.inscription_id,
          signum: att.signum,
        });
      }
    } else {
      indexByKey.set(key, groups.length);
      groups.push({
        isCompound,
        form,
        allInscriptions: [{ inscriptionId: att.inscription_id, signum: att.signum }],
        seenIds: new Set([att.inscription_id]),
      });
    }
  }

  return groups.map((g) => ({
    isCompound: g.isCompound,
    form: g.form,
    inscriptions: g.allInscriptions.slice(0, MAX_CARVED_SIGNUMS),
    overflowCount: Math.max(0, g.allInscriptions.length - MAX_CARVED_SIGNUMS),
  }));
}
