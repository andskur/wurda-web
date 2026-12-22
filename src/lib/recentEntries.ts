export const RECENT_ENTRIES_KEY = "wurda.recentEntries";
export const DEFAULT_MAX_RECENT = 8;

export interface RecentEntry {
  id: string;
  lemma: string;
  gloss: string;
  attested: boolean;
}

function isRecentEntry(value: unknown): value is RecentEntry {
  if (!value || typeof value !== "object") return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.id === "string" &&
    obj.id.length > 0 &&
    typeof obj.lemma === "string" &&
    typeof obj.gloss === "string" &&
    typeof obj.attested === "boolean"
  );
}

export function readRecentEntries(): RecentEntry[] {
  try {
    const raw = window.localStorage.getItem(RECENT_ENTRIES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isRecentEntry).slice(0, DEFAULT_MAX_RECENT);
  } catch {
    return [];
  }
}

export function addRecentEntryToList(
  existing: readonly RecentEntry[],
  entry: RecentEntry,
  maxItems = DEFAULT_MAX_RECENT,
): RecentEntry[] {
  const deduped = existing.filter((item) => item.id !== entry.id);
  return [entry, ...deduped].slice(0, Math.max(0, maxItems));
}

export function recordRecentEntry(
  entry: RecentEntry,
  maxItems = DEFAULT_MAX_RECENT,
): RecentEntry[] {
  const next = addRecentEntryToList(readRecentEntries(), entry, maxItems);
  try {
    window.localStorage.setItem(RECENT_ENTRIES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  return next;
}
