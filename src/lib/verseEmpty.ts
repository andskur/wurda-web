export interface MarkedSegment {
  text: string;
  marked: boolean;
}

const WORD_OR_OTHER_RE = /([\p{L}\p{M}]+|[^\p{L}\p{M}]+)/gu;

/**
 * Splits text into word and non-word segments, marking words whose first
 * character matches any character in staveChars (case-insensitive).
 */
export function markStaveWords(
  text: string,
  staveChars: readonly string[],
): MarkedSegment[] {
  if (!text) return [];
  const targets = new Set(staveChars.map((ch) => ch.toLowerCase()));
  const segments: MarkedSegment[] = [];
  const parts = text.match(WORD_OR_OTHER_RE) ?? [text];

  for (const part of parts) {
    const first = Array.from(part)[0]?.toLowerCase() ?? "";
    const isWord = /[\p{L}]/u.test(first);
    segments.push({
      text: part,
      marked: isWord && targets.has(first),
    });
  }
  return segments;
}
