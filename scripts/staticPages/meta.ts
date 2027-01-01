import { displayLemma, formatPosLine } from "../../src/lib/format";
import { glossText } from "../../src/lib/glosses";
import {
  formatDatingWithYears,
  formatDetailFindPlace,
  formatObjectTypeEn,
  formatReadingLabel,
} from "../../src/lib/inscriptionsFormat";
import {
  GOTHIC_RUNES_PAIRING,
  isGothicPairing,
  languageLabel,
} from "../../src/lib/pairings";
import type { EntryDetail, InscriptionResult } from "../../src/wasm/pkg/web/types";

export const MAX_DESCRIPTION_LENGTH = 160;

export function escapeHtml(value: string): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function escapeHtmlWithBreaks(value: string): string {
  return escapeHtml(value).replace(/\r?\n/g, "<br>");
}

export function escapeAttr(value: string): string {
  return escapeHtml(value);
}

export function truncateAtWordBoundary(text: string, maxLen = MAX_DESCRIPTION_LENGTH): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLen) return normalized;
  const limit = Math.max(1, maxLen - 1);
  const slice = normalized.slice(0, limit);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > limit * 0.55 ? slice.slice(0, lastSpace) : slice;
  return `${cut.trimEnd().replace(/[,;:\-.\s]+$/, "")}…`;
}

/**
 * Returns true when an entry contains at least one gloss with its own meaning,
 * excluding empty glosses and pure pointer/form-of redirects.
 */
const PURE_POINTER_PATTERNS: readonly RegExp[] = [
  /^=\s*\S/,
  /^(?:see|cf\.?|compare|same as|equivalent to|synonym of|vgl\.?|siehe|se|jfr\.?)\s+\S/i,
  /^(?:alternative|variant|obsolete|archaic|dated|nonstandard|misspelling|eye dialect|pronunciation|spelling|contracted|abbreviated|clipped|short|syncopic|apocopic|dialectal|late|early|poetic|rare|regional|medieval|standard|inflected|plural|singular|uninflected|declined|conjugated|lengthened|shortened|reduced|weak|strong|long|masculine|feminine|neuter|comparative|superlative|diminutive|augmentative|frequentative|iterative|causative|inchoative|passive|active|middle|mediopassive|reflexive|impersonal)\b[^.;:]{0,40}\b(?:form|spelling|reconstruction|variant|pronunciation|contraction|clipping|abbreviation|version|shape|stem|orthography|inflection|declension|conjugation|participle|tense|mood|case|person|number|degree|comparative|superlative|plural|singular|dual)\s+of\b/i,
  /^(?:form|spelling|variant|inflection|contraction|clipping|abbreviation|misspelling|synonym|antonym|doublet|reflex|descendant|continuation|borrowing|calque|alteration|corruption|metathesis|assimilation|dissimilation|apocope|syncope|elision|prothesis|epenthesis|reduplication|nominalization|nominalisation|adverbial|substantivization|substantivisation)\s+of\b/i,
  /^(?:genitive|dative|accusative|nominative|instrumental|vocative|locative|ablative|nominative\/accusative|dative\/accusative|genitive\/dative|first|second|third|1st|2nd|3rd|present|past|preterite|future|perfect|pluperfect|imperfect|aorist|imperative|subjunctive|optative|indicative|infinitive|gerund|gerundive|supine|participle|comparative|superlative|positive|plural|singular|dual)\b(?:\s+(?:first|second|third|1st|2nd|3rd|person|singular|plural|dual|masculine|feminine|neuter|m\.?|f\.?|n\.?|present|past|preterite|active|passive|middle|indicative|subjunctive|optative|imperative|participle|infinitive|nominative|genitive|dative|accusative|instrumental|vocative|locative|ablative|weak|strong|comparative|superlative|definite|indefinite|form|forms|tense|stem|class|degree))*\s+of\b/i,
  /^(?:short|abbreviation)\s+for\b/i,
  /^(?:alt\.?|var\.?|obs\.?|arch\.?|pl\.?|sg\.?|pret\.?|pp\.?)\s+of\b/i,
];

export function isPointerGloss(rawText: string): boolean {
  const text = rawText.replace(/\s+/g, " ").trim();
  if (!text) return true;
  // Entries that add an own gloss after a colon (e.g. "comparative degree of *X: closer") carry meaning.
  if (text.includes(": ") && !/^=\s/.test(text)) return false;
  if (PURE_POINTER_PATTERNS.some((re) => re.test(text))) {
    return true;
  }
  return false;
}

export function hasOwnMeaning(entry: Pick<EntryDetail, "senses">): boolean {
  const glosses = entry.senses.flatMap((s) => s.glosses);
  if (glosses.length === 0) return false;
  return glosses.some((g) => !isPointerGloss(g.text));
}

/**
 * Extracts a YYYY-MM-DD release date from a pack/release version string
 * (such as "2026.10.01-3" or "non-2026.12.25-4"). Never falls back to today.
 */
export function extractReleaseDate(version: string | null | undefined): string | null {
  if (!version) return null;
  const match = version.match(/(\d{4})[.-](\d{2})[.-](\d{2})/);
  if (!match) return null;
  const [, year, month, day] = match;
  const m = Number(month);
  const d = Number(day);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${year}-${month}-${day}`;
}

function joinWithBudget(head: string, meanings: string, tail: string, maxLen: number): string {
  const parts = [head, meanings, tail].filter(Boolean);
  const full = parts.join(". ");
  if (full.length <= maxLen) return full;

  if (!meanings) {
    return truncateAtWordBoundary(full, maxLen);
  }

  const fixedLen = (head ? head.length + 2 : 0) + (tail ? tail.length + 2 : 0);
  const budget = maxLen - fixedLen;
  if (budget < 20) {
    return truncateAtWordBoundary(full, maxLen);
  }
  const clippedMeanings = truncateAtWordBoundary(meanings, budget);
  return [head, clippedMeanings, tail].filter(Boolean).join(". ");
}

export function formatWordDescription(
  entry: Pick<EntryDetail, "language" | "pos" | "gender" | "class" | "lemma" | "senses" | "runes">,
): string {
  const lang = languageLabel(entry.language);
  const posLine = formatPosLine(entry.pos, entry.gender, entry.class, entry.lemma);
  const head = posLine ? `${lang} ${posLine}` : lang;

  const meaningsList: string[] = [];
  const seen = new Set<string>();
  for (const sense of entry.senses) {
    for (const gloss of sense.glosses) {
      const text = glossText(gloss).replace(/\s+/g, " ").trim();
      if (!text || seen.has(text)) continue;
      seen.add(text);
      meaningsList.push(text);
    }
  }
  const meanings = meaningsList.join("; ");

  let tail = "";
  if (entry.runes?.text) {
    const pairingId = entry.runes.pairing.id;
    if (isGothicPairing(pairingId)) {
      const convention = entry.runes.variants?.find((v) => v.pairing_id === GOTHIC_RUNES_PAIRING);
      tail = convention?.text
        ? `Gothic: ${entry.runes.text}; runes (convention): ${convention.text}`
        : `Gothic: ${entry.runes.text}`;
    } else if (entry.language === "ofs") {
      tail = `Runes (convention): ${entry.runes.text}`;
    } else {
      tail = `Runes: ${entry.runes.text}`;
    }
  }

  return joinWithBudget(head, meanings, tail, MAX_DESCRIPTION_LENGTH);
}

export function formatInscriptionDescription(
  detail: Pick<InscriptionResult, "transliteration" | "readings" | "dating">,
): string {
  const translit = detail.transliteration.replace(/\s+/g, " ").trim();
  const englishReading = detail.readings.find(
    (r) =>
      (r.kind === "english" || r.kind === "translation_en") &&
      !formatReadingLabel(r.kind, r.text).includes("Norwegian only"),
  );
  const translation = englishReading?.text.replace(/\s+/g, " ").trim() ?? "";
  const datingRaw = formatDatingWithYears(detail.dating).replace(/\s+/g, " ").trim();
  const dating = datingRaw.toLowerCase() === "undated" ? "" : datingRaw;

  const head = translit ? `Transliteration: ${translit}` : "";
  const tail = dating ? `Dated: ${dating}` : "";
  const middle = translation ? `"${translation}"` : "";

  const result = joinWithBudget(head, middle, tail, MAX_DESCRIPTION_LENGTH);
  return result || "Runic inscription record on Wurda.";
}

export function formatWordOgImageAlt(
  entry: Pick<EntryDetail, "lemma" | "label" | "language" | "senses" | "runes">,
): string {
  const headword = displayLemma(entry.lemma, entry.label);
  const firstGloss = entry.senses
    .flatMap((s) => s.glosses)
    .map((g) => glossText(g).replace(/\s+/g, " ").trim())
    .find(Boolean);
  const runesText = entry.runes?.text?.trim() ?? "";
  const runePart = runesText
    ? entry.language === "ofs"
      ? ` (runes, convention: ${runesText})`
      : isGothicPairing(entry.runes?.pairing.id ?? "")
        ? ` (Gothic: ${runesText})`
        : ` (${runesText})`
    : "";
  const meaningPart = firstGloss ? `: ${truncateAtWordBoundary(firstGloss, 60)}` : "";
  const lang = languageLabel(entry.language);
  return `${headword}${runePart}${meaningPart}. ${lang}, ${entry.label.kind}.`;
}

export function formatInscriptionOgImageAlt(
  detail: Pick<InscriptionResult, "signum" | "object" | "transliteration" | "dating">,
): string {
  const obj = formatObjectTypeEn(detail.object)?.trim() ?? "";
  const fp = detail.object.find_place;
  const place = fp.unknown_provenance
    ? ""
    : (formatDetailFindPlace(detail.signum, fp)[0]?.trim() ?? "");
  const where = obj && place ? `${obj} from ${place}` : obj || place;
  const header = where ? `${detail.signum}, ${where}` : detail.signum;
  const translit = detail.transliteration.replace(/\s+/g, " ").trim();
  const translitPart = translit ? `. Transliteration: ${truncateAtWordBoundary(translit, 60)}` : "";
  const datingRaw = formatDatingWithYears(detail.dating).replace(/\s+/g, " ").trim();
  const datingPart = datingRaw && datingRaw.toLowerCase() !== "undated" ? `. Dated: ${datingRaw}` : "";
  return `${header}${translitPart}${datingPart}.`;
}

export interface HeadMetaOptions {
  title: string;
  description: string;
  canonicalUrl: string | null;
  ogUrl: string | null;
  noindex?: boolean;
  ogImage?: string;
  ogImageAlt?: string;
}

function replaceOrInsertMeta(
  html: string,
  pattern: RegExp,
  replacement: string,
): string {
  if (pattern.test(html)) {
    return html.replace(pattern, () => replacement);
  }
  return html.replace("</head>", () => `    ${replacement}\n  </head>`);
}

export function minifyHeadTemplate(templateHtml: string): string {
  return templateHtml
    .replace(
      /(<meta\s+http-equiv="Content-Security-Policy"\s+content=")([^"]*)(")/i,
      (_, open: string, content: string, close: string) =>
        `${open}${content.replaceAll("&#39;", "'")}${close}`,
    )
    .replace(/<head>([\s\S]*?)<\/head>/i, (_, headInner: string) => {
      const compact = headInner
        .replace(/\s*\n\s*/g, " ")
        .replace(/>\s+</g, "><")
        .replace(/\s+\/>/g, ">")
        .trim();
      return `<head>${compact}</head>`;
    })
    .replace(/>\s+<body/i, "><body")
    .replace(/<body([^>]*)>\s+/i, (_, attrs: string) => `<body${attrs}>`)
    .replace(/\s+<\/body>\s+<\/html>\s*/i, "</body></html>");
}

export function applyHeadMeta(templateHtml: string, opts: HeadMetaOptions): string {
  let html = templateHtml;
  const escapedTitle = escapeAttr(opts.title);
  const escapedDesc = escapeAttr(opts.description);

  html = html.replace(
    /<title>[\s\S]*?<\/title>/i,
    () => `<title>${escapeHtml(opts.title)}</title>`,
  );

  html = replaceOrInsertMeta(
    html,
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapedDesc}" />`,
  );

  if (opts.canonicalUrl) {
    html = replaceOrInsertMeta(
      html,
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${escapeAttr(opts.canonicalUrl)}" />`,
    );
  } else {
    html = html.replace(/\s*<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, "");
  }

  html = replaceOrInsertMeta(
    html,
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${escapedTitle}" />`,
  );
  html = replaceOrInsertMeta(
    html,
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${escapedDesc}" />`,
  );

  if (opts.ogUrl) {
    html = replaceOrInsertMeta(
      html,
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:url" content="${escapeAttr(opts.ogUrl)}" />`,
    );
  } else {
    html = html.replace(/\s*<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i, "");
  }

  html = replaceOrInsertMeta(
    html,
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${escapedTitle}" />`,
  );
  html = replaceOrInsertMeta(
    html,
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${escapedDesc}" />`,
  );

  if (opts.ogImage) {
    const escapedImg = escapeAttr(opts.ogImage);
    html = replaceOrInsertMeta(
      html,
      /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:image" content="${escapedImg}" />`,
    );
    html = replaceOrInsertMeta(
      html,
      /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:image" content="${escapedImg}" />`,
    );
  }
  if (opts.ogImageAlt) {
    html = replaceOrInsertMeta(
      html,
      /<meta\s+property="og:image:alt"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:image:alt" content="${escapeAttr(opts.ogImageAlt)}" />`,
    );
  }

  if (opts.noindex) {
    html = replaceOrInsertMeta(
      html,
      /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="robots" content="noindex" />`,
    );
  }

  return html;
}
