export interface RawWordIndexHit {
  entry_id: string;
  lemma: string;
  pos: string;
  class?: string | null;
  gloss_preview?: string | null;
  label?: { kind: string } | null;
}

export interface RawWordIndexSearchResult {
  hits: RawWordIndexHit[];
  truncated: boolean;
}

export interface WalkedWordIndexEntry {
  id: string;
  lemma: string;
  pos: string;
  class: string | null;
  gloss: string;
  attested: boolean;
}

export interface WalkWordIndexOptions {
  limit?: number;
  maxDepth?: number;
}

export interface WalkWordIndexResult {
  entries: WalkedWordIndexEntry[];
  queries: number;
}

export const INITIAL_PREFIXES: string[];
export const CHILD_CHARS: string[];
export const INDEX_LETTER_ORDER: string[];

export function indexLetterForLemma(lemma: string): string;
export function sortWordIndexEntries(entries: WalkedWordIndexEntry[]): WalkedWordIndexEntry[];
export function walkWordIndex(
  searchHeadwords: (query: string, limit: number) => RawWordIndexSearchResult,
  expectedCount: number,
  options?: WalkWordIndexOptions,
): WalkWordIndexResult;
