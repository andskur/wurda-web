import type { EntryDetail, InscriptionResult } from "../wasm/pkg/web/types";
import { displayLemma } from "./format";
import { primaryGloss } from "./glosses";
import { formatDetailFindPlace, formatObjectTypeEn } from "./inscriptionsFormat";

export const DEFAULT_PAGE_TITLE = "Wurda · Old Germanic dictionary and runes";

const MAX_INSCRIPTION_DETAIL_LEN = 72;

export function formatPageTitle(section: string): string {
  const clean = section.trim();
  return clean ? `${clean} · Wurda` : DEFAULT_PAGE_TITLE;
}

export function formatEntryPageTitle(
  entry: Pick<EntryDetail, "lemma" | "label" | "senses">,
): string {
  const lemma = displayLemma(entry.lemma, entry.label);
  const rawGloss = primaryGloss(entry).trim();
  const shortGloss = rawGloss.split(/[;,]/)[0]?.trim() ?? "";
  if (!shortGloss) return formatPageTitle(lemma);
  const capped = shortGloss.length > 48 ? `${shortGloss.slice(0, 45).trimEnd()}…` : shortGloss;
  return formatPageTitle(`${lemma}, ${capped}`);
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
