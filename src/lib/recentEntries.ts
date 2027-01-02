import {
  MAX_RECENT_ENTRIES,
  readStoredData,
  writeStoredData,
  type RecentEntryRecord,
} from "./storage";

export const DEFAULT_MAX_RECENT = MAX_RECENT_ENTRIES;

export type RecentEntry = RecentEntryRecord;

export function readRecentEntries(): RecentEntry[] {
  return readStoredData().recentEntries.slice(0, DEFAULT_MAX_RECENT);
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
  const latest = readStoredData();
  const next = addRecentEntryToList(latest.recentEntries, entry, maxItems);
  writeStoredData({
    ...latest,
    recentEntries: next,
  });
  return next;
}

export function updateRecentEntries(
  updater: (existing: readonly RecentEntry[]) => RecentEntry[],
  maxItems = DEFAULT_MAX_RECENT,
): RecentEntry[] {
  const latest = readStoredData();
  const next = updater(latest.recentEntries).slice(0, Math.max(0, maxItems));
  writeStoredData({
    ...latest,
    recentEntries: next,
  });
  return next;
}
