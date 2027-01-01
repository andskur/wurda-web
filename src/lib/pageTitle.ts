import type { EntryDetail, InscriptionResult } from "../wasm/pkg/web/types";
import { displayLemma, formatPosLabel } from "./format";
import { primaryMeaningGloss } from "./glosses";
import { formatDetailFindPlace, formatObjectTypeEn } from "./inscriptionsFormat";
import { languageLabel } from "./pairings";

export const DEFAULT_PAGE_TITLE = "Wurda · Old Germanic dictionary and runes";

const MAX_ENTRY_GLOSS_LEN = 48;
const MAX_INSCRIPTION_DETAIL_LEN = 72;

export function formatPageTitle(section: string): string {
  const clean = section.trim();
  return clean ? `${clean} · Wurda` : DEFAULT_PAGE_TITLE;
}

function splitFirstClauseOutsideQuotes(text: string): string {
  let inStraight = false;
  let curlyDoubleDepth = 0;
  let curlySingleDepth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      inStraight = !inStraight;
    } else if (ch === "“") {
      curlyDoubleDepth += 1;
    } else if (ch === "”" && curlyDoubleDepth > 0) {
      curlyDoubleDepth -= 1;
    } else if (ch === "‘") {
      curlySingleDepth += 1;
    } else if (ch === "’" && curlySingleDepth > 0) {
      curlySingleDepth -= 1;
    } else if (
      (ch === ";" || ch === ",") &&
      !inStraight &&
      curlyDoubleDepth === 0 &&
      curlySingleDepth === 0
    ) {
      return text.slice(0, i).trim();
    }
  }
  return text.trim();
}

function findUnclosedQuoteStart(text: string): number {
  let straightOpen = -1;
  const doubleStack: number[] = [];
  const singleStack: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      straightOpen = straightOpen === -1 ? i : -1;
    } else if (ch === "“") {
      doubleStack.push(i);
    } else if (ch === "”" && doubleStack.length > 0) {
      doubleStack.pop();
    } else if (ch === "‘") {
      singleStack.push(i);
    } else if (ch === "’" && singleStack.length > 0) {
      singleStack.pop();
    }
  }
  const candidates = [straightOpen, doubleStack[0] ?? -1, singleStack[0] ?? -1].filter(
    (idx) => idx !== -1,
  );
  return candidates.length > 0 ? Math.min(...candidates) : -1;
}

function capTitleGloss(text: string, maxLen = MAX_ENTRY_GLOSS_LEN): string {
  if (text.length <= maxLen) return text;
  const slice = text.slice(0, maxLen - 3);
  const lastSpace = slice.lastIndexOf(" ");
  let cut = (lastSpace > maxLen * 0.45 ? slice.slice(0, lastSpace) : slice).trimEnd();
  const openIdx = findUnclosedQuoteStart(cut);
  if (openIdx !== -1) {
    const beforeQuote = cut.slice(0, openIdx).trimEnd().replace(/[,;:\-–\s]+$/, "");
    if (beforeQuote) {
      return beforeQuote;
    }
    // Quote begins at index 0: keep through its closing quote when still reasonable,
    // otherwise strip the opening quote so no unmatched quote precedes the ellipsis.
    const ch = text[openIdx];
    const closeCh = ch === "“" ? "”" : ch === "‘" ? "’" : '"';
    const closeIdx = text.indexOf(closeCh, openIdx + 1);
    if (closeIdx !== -1 && closeIdx + 1 <= maxLen + 16) {
      return text.slice(0, closeIdx + 1);
    }
    cut = cut.slice(openIdx + 1).trim();
  }
  return `${cut.replace(/[,;:\-–\s]+$/, "")}…`;
}

export function formatEntryPageTitle(
  entry: Pick<EntryDetail, "lemma" | "label" | "senses"> &
    Partial<Pick<EntryDetail, "language" | "pos">>,
): string {
  const lemma = displayLemma(entry.lemma, entry.label);
  const rawGloss = primaryMeaningGloss(entry).trim();
  const shortGloss = splitFirstClauseOutsideQuotes(rawGloss);
  if (!shortGloss) {
    const lang = entry.language ? languageLabel(entry.language) : "";
    const pos = entry.pos ? formatPosLabel(entry.pos, entry.lemma) : "";
    const fallback = [lang, pos].filter(Boolean).join(" ");
    return fallback ? formatPageTitle(`${lemma}, ${fallback}`) : formatPageTitle(lemma);
  }
  return formatPageTitle(`${lemma}, ${capTitleGloss(shortGloss)}`);
}

function capAtWordBoundary(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const slice = text.slice(0, maxLen - 1);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > maxLen * 0.5 ? slice.slice(0, lastSpace) : slice;
  return `${cut.trimEnd().replace(/[,;:\s]+$/, "")}…`;
}

export function formatInscriptionPageTitle(
  detail: Pick<InscriptionResult, "signum" | "object">,
): string {
  const signum = detail.signum.trim();
  const object = formatObjectTypeEn(detail.object)?.trim() || null;
  const fp = detail.object.find_place;
  const place = fp.unknown_provenance
    ? null
    : (formatDetailFindPlace(signum, fp)[0]?.trim() || null);

  let part = "";
  if (object && place) {
    part = `${object} from ${place}`;
  } else if (object) {
    part = object;
  } else if (place) {
    part = place;
  }

  if (!part) return formatPageTitle(signum);
  const capped = capAtWordBoundary(part, MAX_INSCRIPTION_DETAIL_LEN);
  return formatPageTitle(`${signum}, ${capped}`);
}
