// Typed draft inscription model and pure state-transition helpers.
//
// Shared shape intended for both the draft inscription builder and future
// metre checking. Each draft stores an ordered list of items (either a
// dictionary entry ID with its selected form and slot, or free text) plus
// a draft-level separator matching the engine's Separator enum.

import type { Separator, StaveInfo } from "../wasm/pkg/web/types";

export type DraftSeparator = Separator;

export const DRAFT_SEPARATORS: readonly { value: DraftSeparator; label: string; glyph: string }[] = [
  { value: "none", label: "None", glyph: "" },
  { value: "space", label: "Space", glyph: " " },
  { value: "single-dot", label: "Dot", glyph: "·" },
  { value: "double-dot", label: "Two dots", glyph: "∶" },
  { value: "cross", label: "Cross", glyph: "+" },
];

export interface DraftEntryItem {
  id: string;
  kind: "entry";
  entryId: string;
  form: string;
  runicText?: string | null;
  slot: string | null;
  lineBreakAfter: boolean;
}

export interface DraftFreeItem {
  id: string;
  kind: "free";
  text: string;
  lineBreakAfter: boolean;
}

export type DraftItem = DraftEntryItem | DraftFreeItem;

export interface DraftRecord {
  id: string;
  name: string;
  separator: DraftSeparator;
  pairing?: string;
  items: DraftItem[];
  createdAt: string;
  updatedAt: string;
}

export function createDraftRecord(id: string, name = ""): DraftRecord {
  const now = new Date().toISOString();
  return {
    id,
    name,
    separator: "space",
    items: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function draftItemText(item: DraftItem): string {
  return item.kind === "entry" ? item.form : item.text;
}

/**
 * Arguments for `write()` that keep Old Norse yr runes (ᛦ) consistent with
 * the dictionary entry and table, while keeping old saved drafts working.
 */
export function draftItemWriteArgs(item: DraftItem): {
  textOrId: string;
  slot?: string | null;
} {
  if (item.kind === "free") {
    return { textOrId: item.text };
  }
  if (item.runicText) {
    return { textOrId: item.runicText };
  }
  if (item.slot && item.slot.includes("=")) {
    return { textOrId: item.entryId, slot: item.slot };
  }
  if (item.slot === null) {
    return { textOrId: item.entryId };
  }
  return { textOrId: item.form };
}

export function appendDraftItem(draft: DraftRecord, item: DraftItem): DraftRecord {
  return {
    ...draft,
    items: [...draft.items, item],
    updatedAt: new Date().toISOString(),
  };
}

export function updateDraftItem(
  draft: DraftRecord,
  itemId: string,
  updater: (item: DraftItem) => DraftItem,
): DraftRecord {
  return {
    ...draft,
    items: draft.items.map((item) => (item.id === itemId ? updater(item) : item)),
    updatedAt: new Date().toISOString(),
  };
}

export function replaceDraftItem(
  draft: DraftRecord,
  itemId: string,
  replacement: DraftItem,
): DraftRecord {
  return {
    ...draft,
    items: draft.items.map((item) =>
      item.id === itemId ? { ...replacement, id: item.id, lineBreakAfter: item.lineBreakAfter } : item,
    ),
    updatedAt: new Date().toISOString(),
  };
}

export function removeDraftItem(draft: DraftRecord, itemId: string): DraftRecord {
  return {
    ...draft,
    items: draft.items.filter((item) => item.id !== itemId),
    updatedAt: new Date().toISOString(),
  };
}

export function moveDraftItem(draft: DraftRecord, itemId: string, delta: -1 | 1): DraftRecord {
  const idx = draft.items.findIndex((item) => item.id === itemId);
  if (idx < 0) return draft;
  const targetIdx = idx + delta;
  if (targetIdx < 0 || targetIdx >= draft.items.length) return draft;
  const next = [...draft.items];
  const [moved] = next.splice(idx, 1);
  next.splice(targetIdx, 0, moved);
  return {
    ...draft,
    items: next,
    updatedAt: new Date().toISOString(),
  };
}

export function toggleDraftLineBreak(draft: DraftRecord, itemId: string): DraftRecord {
  return updateDraftItem(draft, itemId, (item) => ({
    ...item,
    lineBreakAfter: !item.lineBreakAfter,
  }));
}

export function groupDraftIntoLines(items: readonly DraftItem[]): DraftItem[][] {
  if (items.length === 0) return [];
  const lines: DraftItem[][] = [];
  let current: DraftItem[] = [];
  for (const item of items) {
    current.push(item);
    if (item.lineBreakAfter) {
      lines.push(current);
      current = [];
    }
  }
  if (current.length > 0) {
    lines.push(current);
  }
  return lines;
}

export function formatDraftTransliteration(items: readonly DraftItem[]): string {
  return groupDraftIntoLines(items)
    .map((line) => line.map(draftItemText).join(" "))
    .join("\n");
}

/**
 * Counts Elder Futhark / Runic code points (U+16A0..U+16FF), excluding
 * separators, punctuation, and whitespace.
 */
export function countRunesWithoutSeparators(runesText: string): number {
  let count = 0;
  for (const ch of runesText) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x16a0 && code <= 0x16ff && code !== 0x16eb && code !== 0x16ec && code !== 0x16ed) {
      count += 1;
    }
  }
  return count;
}

export function draftSeparatorChar(separator: DraftSeparator): string {
  switch (separator) {
    case "none":
      return "";
    case "space":
      return " ";
    case "single-dot":
      return "᛫";
    case "double-dot":
      return "᛬";
    case "cross":
      return "᛭";
  }
}

export interface StaveGroup {
  key: string;
  label: string;
  isVowel: boolean;
  items: { itemId: string; text: string }[];
}

/**
 * Groups draft items that share an alliterative stave using the engine's
 * StaveInfo output (all vowels share one stave; consonants match by value,
 * including sp/st/sk).
 */
export function buildDraftStaveGroups(
  items: readonly DraftItem[],
  stavesByItemId: ReadonlyMap<string, StaveInfo>,
): StaveGroup[] {
  const buckets = new Map<string, StaveGroup>();
  for (const item of items) {
    const stave = stavesByItemId.get(item.id);
    if (!stave) continue;
    const isVowel = stave.kind === "vowel";
    const key = isVowel ? "vowel" : `c:${stave.value}`;
    const label = isVowel ? "a vowel" : stave.value;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { key, label, isVowel, items: [] };
      buckets.set(key, bucket);
    }
    bucket.items.push({ itemId: item.id, text: draftItemText(item) });
  }
  return Array.from(buckets.values()).filter((g) => g.items.length >= 2);
}

export interface SharedInscriptionMatch {
  inscriptionId: string;
  signum: string;
  matchedWords: string[];
}

/**
 * Finds real inscriptions attesting two or more distinct dictionary words
 * from the draft.
 */
export function findSharedInscriptions(
  attestationsByEntry: ReadonlyMap<
    string,
    { label: string; attestations: readonly { inscription_id: string; signum: string }[] }
  >,
): SharedInscriptionMatch[] {
  const byInscription = new Map<string, { signum: string; words: Map<string, string> }>();
  for (const [entryId, info] of attestationsByEntry) {
    for (const att of info.attestations) {
      let row = byInscription.get(att.inscription_id);
      if (!row) {
        row = { signum: att.signum, words: new Map() };
        byInscription.set(att.inscription_id, row);
      }
      row.words.set(entryId, info.label);
    }
  }
  return Array.from(byInscription.entries())
    .filter(([, row]) => row.words.size >= 2)
    .map(([inscriptionId, row]) => ({
      inscriptionId,
      signum: row.signum,
      matchedWords: Array.from(row.words.values()),
    }))
    .sort((a, b) => b.matchedWords.length - a.matchedWords.length || a.signum.localeCompare(b.signum));
}
