import type { LanguageChoice } from "./pairings";
import type { LetterSection, WordKindId } from "./wordBrowse";
import type { WordIndexEntry } from "./wordIndex";

/**
 * Fenwick tree (Binary Indexed Tree) storing per-row heights in O(N) space
 * with O(log N) prefix sums, point updates, and offset-to-index lookup.
 */
export class BinaryIndexedTree {
  readonly length: number;
  private readonly values: Float64Array;
  private readonly tree: Float64Array;

  constructor(initialHeights: Float64Array) {
    const n = initialHeights.length;
    this.length = n;
    this.values = new Float64Array(n);
    this.tree = new Float64Array(n + 1);

    for (let i = 0; i < n; i += 1) {
      const h = initialHeights[i] > 0 ? initialHeights[i] : 1;
      this.values[i] = h;
      this.tree[i + 1] += h;
      const parent = i + 1 + ((i + 1) & -(i + 1));
      if (parent <= n) {
        this.tree[parent] += this.tree[i + 1];
      }
    }
  }

  get(index: number): number {
    if (index < 0 || index >= this.length) return 0;
    return this.values[index];
  }

  /**
   * Updates the height at `index` and returns the delta (newHeight - oldHeight).
   */
  set(index: number, newHeight: number): number {
    if (index < 0 || index >= this.length) return 0;
    const clamped = Number.isFinite(newHeight) && newHeight > 0 ? newHeight : 1;
    const old = this.values[index];
    const delta = clamped - old;
    if (delta === 0) return 0;
    this.values[index] = clamped;
    let i = index + 1;
    while (i <= this.length) {
      this.tree[i] += delta;
      i += i & -i;
    }
    return delta;
  }

  /**
   * Sum of heights for indices [0, endExclusive).
   */
  prefixSum(endExclusive: number): number {
    const clamped = Math.max(0, Math.min(this.length, endExclusive));
    let sum = 0;
    let i = clamped;
    while (i > 0) {
      sum += this.tree[i];
      i -= i & -i;
    }
    return sum;
  }

  total(): number {
    return this.prefixSum(this.length);
  }

  snapshot(): Float64Array {
    return this.values.slice();
  }

  /**
   * Returns the largest index i in [0, length - 1] such that prefixSum(i) <= offset.
   */
  findIndexForOffset(offset: number): number {
    if (this.length === 0) return 0;
    if (offset <= 0) return 0;
    const totalHeight = this.total();
    if (offset >= totalHeight) return this.length - 1;

    let pos = 0;
    let sum = 0;
    // Largest power of 2 <= length
    let bit = 1;
    while (bit << 1 <= this.length) {
      bit <<= 1;
    }
    while (bit > 0) {
      const next = pos + bit;
      if (next <= this.length && sum + this.tree[next] <= offset) {
        pos = next;
        sum += this.tree[next];
      }
      bit >>= 1;
    }
    return Math.min(this.length - 1, pos);
  }
}

export type VirtualBrowseRow =
  | {
      kind: "heading";
      letter: string;
      count: number;
      sectionIndex: number;
      sectionStart: number;
      sectionEnd: number;
    }
  | {
      kind: "entry";
      letter: string;
      entry: WordIndexEntry;
      sectionIndex: number;
      indexInSection: number;
      sectionCount: number;
      sectionStart: number;
      sectionEnd: number;
    };

export interface FlattenedSections {
  rows: VirtualBrowseRow[];
  sectionStartByLetter: Map<string, number>;
  sectionEndByLetter: Map<string, number>;
  indexByEntryId: Map<string, number>;
}

export function flattenSections(sections: readonly LetterSection[]): FlattenedSections {
  const rows: VirtualBrowseRow[] = [];
  const sectionStartByLetter = new Map<string, number>();
  const sectionEndByLetter = new Map<string, number>();
  const indexByEntryId = new Map<string, number>();

  for (let sIdx = 0; sIdx < sections.length; sIdx += 1) {
    const section = sections[sIdx];
    const start = rows.length;
    const end = start + section.entries.length;
    sectionStartByLetter.set(section.letter, start);
    sectionEndByLetter.set(section.letter, end);

    rows.push({
      kind: "heading",
      letter: section.letter,
      count: section.entries.length,
      sectionIndex: sIdx,
      sectionStart: start,
      sectionEnd: end,
    });

    for (let i = 0; i < section.entries.length; i += 1) {
      const entry = section.entries[i];
      indexByEntryId.set(entry.id, rows.length);
      rows.push({
        kind: "entry",
        letter: section.letter,
        entry,
        sectionIndex: sIdx,
        indexInSection: i,
        sectionCount: section.entries.length,
        sectionStart: start,
        sectionEnd: end,
      });
    }
  }

  return { rows, sectionStartByLetter, sectionEndByLetter, indexByEntryId };
}

export interface VisibleRange {
  startIndex: number;
  endIndex: number;
}

export function computeVisibleRange(
  bit: BinaryIndexedTree,
  totalCount: number,
  scrollOffsetInList: number,
  viewportHeight: number,
  overscanBefore = 15,
  overscanAfter = 25,
): VisibleRange {
  if (totalCount <= 0) {
    return { startIndex: 0, endIndex: -1 };
  }
  const safeViewport = Math.max(200, viewportHeight);
  const firstVisible = bit.findIndexForOffset(Math.max(0, scrollOffsetInList));
  const lastVisible = bit.findIndexForOffset(Math.max(0, scrollOffsetInList) + safeViewport);
  const startIndex = Math.max(0, firstVisible - overscanBefore);
  const endIndex = Math.min(totalCount - 1, lastVisible + overscanAfter);
  return { startIndex, endIndex };
}

export interface VisibleEntryItem {
  vIndex: number;
  entry: WordIndexEntry;
  indexInSection: number;
}

export interface VisibleSectionSlice {
  letter: string;
  sectionCount: number;
  headingIndex: number;
  innerTopSpacerPx: number;
  innerBottomSpacerPx: number;
  entries: VisibleEntryItem[];
}

export interface SlicedVisibleSections {
  outerTopSpacerPx: number;
  slices: VisibleSectionSlice[];
  outerBottomSpacerPx: number;
}

/**
 * Slices [startIndex, endIndex] into section groups while preserving the sticky
 * heading of the first visible section and conserving exact total height.
 */
export function sliceVisibleSections(
  rows: readonly VirtualBrowseRow[],
  bit: BinaryIndexedTree,
  startIndex: number,
  endIndex: number,
): SlicedVisibleSections {
  if (rows.length === 0 || endIndex < startIndex) {
    return { outerTopSpacerPx: 0, slices: [], outerBottomSpacerPx: 0 };
  }

  const clampedStart = Math.max(0, Math.min(rows.length - 1, startIndex));
  const clampedEnd = Math.max(clampedStart, Math.min(rows.length - 1, endIndex));

  const firstRow = rows[clampedStart];
  const outerTopSpacerPx = bit.prefixSum(firstRow.sectionStart);

  const slices: VisibleSectionSlice[] = [];
  let cursor = clampedStart;

  while (cursor <= clampedEnd) {
    const row = rows[cursor];
    const headingIndex = row.sectionStart;
    const sectionEnd = row.sectionEnd;
    const headingRow = rows[headingIndex];
    const sectionCount = headingRow.kind === "heading" ? headingRow.count : 0;

    const firstEntryIndex =
      cursor === headingIndex ? headingIndex + 1 : cursor;
    const lastEntryIndex = Math.min(sectionEnd, clampedEnd);

    const innerTopSpacerPx =
      cursor > headingIndex
        ? Math.max(
            0,
            bit.prefixSum(cursor) - bit.prefixSum(headingIndex) - bit.get(headingIndex),
          )
        : 0;

    const innerBottomSpacerPx =
      lastEntryIndex < sectionEnd
        ? Math.max(0, bit.prefixSum(sectionEnd + 1) - bit.prefixSum(lastEntryIndex + 1))
        : 0;

    const entries: VisibleEntryItem[] = [];
    for (let i = firstEntryIndex; i <= lastEntryIndex; i += 1) {
      const entryRow = rows[i];
      if (entryRow && entryRow.kind === "entry") {
        entries.push({
          vIndex: i,
          entry: entryRow.entry,
          indexInSection: entryRow.indexInSection,
        });
      }
    }

    slices.push({
      letter: row.letter,
      sectionCount,
      headingIndex,
      innerTopSpacerPx,
      innerBottomSpacerPx,
      entries,
    });

    cursor = sectionEnd + 1;
  }

  const lastRow = rows[clampedEnd];
  const outerBottomSpacerPx = Math.max(0, bit.total() - bit.prefixSum(lastRow.sectionEnd + 1));

  return { outerTopSpacerPx, slices, outerBottomSpacerPx };
}

export interface SavedBrowsePosition {
  language: LanguageChoice;
  kind: WordKindId | null;
  filter: string;
  scrollY: number;
  anchorEntryId: string | null;
  anchorLetter: string | null;
  anchorViewportTop: number;
}

const BROWSE_POS_KEY = "wurda.browsePos.v1";
const MAX_SAVED_POSITIONS = 25;
const MAX_CACHED_HEIGHT_MAPS = 4;
const memoryPositions = new Map<string, SavedBrowsePosition>();
const memoryHeights = new Map<string, Float64Array>();

export function saveMeasuredHeights(key: string, heights: Float64Array): void {
  if (!key || heights.length === 0) return;
  if (memoryHeights.size >= MAX_CACHED_HEIGHT_MAPS && !memoryHeights.has(key)) {
    const oldest = memoryHeights.keys().next().value;
    if (oldest !== undefined) memoryHeights.delete(oldest);
  }
  memoryHeights.set(key, heights);
}

export function readMeasuredHeights(key: string): Float64Array | null {
  if (!key) return null;
  return memoryHeights.get(key) ?? null;
}

function readAllSessionPositions(): Record<string, SavedBrowsePosition> {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return {};
    const raw = window.sessionStorage.getItem(BROWSE_POS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, SavedBrowsePosition>;
  } catch {
    return {};
  }
}

function writeAllSessionPositions(map: Record<string, SavedBrowsePosition>): void {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    const keys = Object.keys(map);
    if (keys.length > MAX_SAVED_POSITIONS) {
      for (const oldKey of keys.slice(0, keys.length - MAX_SAVED_POSITIONS)) {
        delete map[oldKey];
      }
    }
    window.sessionStorage.setItem(BROWSE_POS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}

export function saveBrowsePosition(key: string, pos: SavedBrowsePosition): void {
  if (!key) return;
  if (memoryPositions.size >= MAX_SAVED_POSITIONS && !memoryPositions.has(key)) {
    const oldest = memoryPositions.keys().next().value;
    if (oldest !== undefined) memoryPositions.delete(oldest);
  }
  memoryPositions.set(key, pos);
  const stored = readAllSessionPositions();
  delete stored[key];
  stored[key] = pos;
  writeAllSessionPositions(stored);
}

export function readBrowsePosition(key: string): SavedBrowsePosition | null {
  if (!key) return null;
  const mem = memoryPositions.get(key);
  if (mem) return mem;
  const stored = readAllSessionPositions();
  const hit = stored[key];
  if (hit && typeof hit.scrollY === "number" && Number.isFinite(hit.scrollY)) {
    memoryPositions.set(key, hit);
    return hit;
  }
  return null;
}

export function resetBrowsePositionsForTests(): void {
  memoryPositions.clear();
  memoryHeights.clear();
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.removeItem(BROWSE_POS_KEY);
    }
  } catch {
    // ignore
  }
}
