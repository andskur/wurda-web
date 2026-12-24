// Export and import helpers for saved words and drafts.
//
// Stores only entry IDs and the user's own draft text, never dictionary data.
// Import validates the entire file before merging, never duplicates existing
// entries, and never deletes existing data.

import type { DraftRecord } from "./draft";
import {
  isDraftRecordValid,
  readStoredData,
  writeStoredData,
  type SavedWordRecord,
  type StoredData,
} from "./storage";

export const EXPORT_FORMAT = "wurda-web-export";
export const EXPORT_VERSION = 1;
export const MAX_IMPORT_BYTES = 1024 * 1024;
export const MAX_IMPORT_WORDS = 5000;
export const MAX_IMPORT_DRAFTS = 500;

export interface ExportPayload {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  exportedAt: string;
  savedWords: SavedWordRecord[];
  drafts: DraftRecord[];
}

export interface ImportSummary {
  addedWords: number;
  skippedWords: number;
  addedDrafts: number;
  skippedDrafts: number;
}

export type ImportResult =
  | { ok: true; next: StoredData; summary: ImportSummary }
  | { ok: false; error: string };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSavedWordValid(value: unknown): value is SavedWordRecord {
  return (
    isObject(value) &&
    typeof value.entryId === "string" &&
    value.entryId.trim().length > 0 &&
    typeof value.savedAt === "string" &&
    value.savedAt.length > 0
  );
}

export function buildExportPayload(data: Pick<StoredData, "savedWords" | "drafts">): ExportPayload {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    savedWords: data.savedWords.map((w) => ({ entryId: w.entryId, savedAt: w.savedAt })),
    drafts: data.drafts.map((d) => ({
      id: d.id,
      name: d.name,
      separator: d.separator,
      ...(d.pairing !== undefined ? { pairing: d.pairing } : {}),
      items: d.items.map((item) => ({ ...item })),
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    })),
  };
}

export function serializeExport(data: Pick<StoredData, "savedWords" | "drafts">): string {
  return JSON.stringify(buildExportPayload(data), null, 2) + "\n";
}

export function parseAndMergeImport(rawJson: string, current: StoredData): ImportResult {
  if (rawJson.length > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: "This file is too large to import (limit is 1 MB). Nothing was changed.",
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: "Could not parse the file as JSON. Nothing was changed." };
  }

  if (!isObject(parsed)) {
    return { ok: false, error: "This file is not a valid Wurda export. Nothing was changed." };
  }
  if (parsed.format !== EXPORT_FORMAT) {
    return {
      ok: false,
      error: "This file does not look like a Wurda saved words export. Nothing was changed.",
    };
  }
  if (parsed.version !== EXPORT_VERSION) {
    return {
      ok: false,
      error: `Unsupported export format version (${String(parsed.version)}). Expected version ${EXPORT_VERSION}. Nothing was changed.`,
    };
  }
  if (!Array.isArray(parsed.savedWords) || !parsed.savedWords.every(isSavedWordValid)) {
    return {
      ok: false,
      error: "The savedWords list in this file is invalid. Nothing was changed.",
    };
  }
  if (parsed.savedWords.length > MAX_IMPORT_WORDS) {
    return {
      ok: false,
      error: `This file contains too many saved words (limit is ${MAX_IMPORT_WORDS}). Nothing was changed.`,
    };
  }
  if (!Array.isArray(parsed.drafts) || !parsed.drafts.every(isDraftRecordValid)) {
    return {
      ok: false,
      error: "The drafts list in this file is invalid. Nothing was changed.",
    };
  }
  if (parsed.drafts.length > MAX_IMPORT_DRAFTS) {
    return {
      ok: false,
      error: `This file contains too many drafts (limit is ${MAX_IMPORT_DRAFTS}). Nothing was changed.`,
    };
  }

  const existingWordIds = new Set(current.savedWords.map((w) => w.entryId));
  const nextWords = [...current.savedWords];
  let addedWords = 0;
  let skippedWords = 0;
  for (const word of parsed.savedWords) {
    if (existingWordIds.has(word.entryId)) {
      skippedWords += 1;
      continue;
    }
    existingWordIds.add(word.entryId);
    nextWords.push({ entryId: word.entryId, savedAt: word.savedAt });
    addedWords += 1;
  }

  const existingDraftIds = new Set(current.drafts.map((d) => d.id));
  const nextDrafts = [...current.drafts];
  let addedDrafts = 0;
  let skippedDrafts = 0;
  for (const draft of parsed.drafts) {
    if (existingDraftIds.has(draft.id)) {
      skippedDrafts += 1;
      continue;
    }
    existingDraftIds.add(draft.id);
    nextDrafts.push({
      id: draft.id,
      name: draft.name,
      separator: draft.separator,
      ...(draft.pairing !== undefined ? { pairing: draft.pairing } : {}),
      items: draft.items.map((item) => ({ ...item })),
      createdAt: draft.createdAt,
      updatedAt: draft.updatedAt,
    });
    addedDrafts += 1;
  }

  return {
    ok: true,
    next: {
      ...current,
      savedWords: nextWords,
      drafts: nextDrafts,
    },
    summary: { addedWords, skippedWords, addedDrafts, skippedDrafts },
  };
}

export function saveWordRecord(entryId: string): StoredData {
  const latest = readStoredData();
  if (latest.savedWords.some((w) => w.entryId === entryId)) {
    return latest;
  }
  const next: StoredData = {
    ...latest,
    savedWords: [...latest.savedWords, { entryId, savedAt: new Date().toISOString() }],
  };
  writeStoredData(next);
  return next;
}

export function removeWordRecord(entryId: string): StoredData {
  const latest = readStoredData();
  const next: StoredData = {
    ...latest,
    savedWords: latest.savedWords.filter((w) => w.entryId !== entryId),
  };
  writeStoredData(next);
  return next;
}

export function removeDraftRecord(draftId: string): StoredData {
  const latest = readStoredData();
  const nextDrafts = latest.drafts.filter((d) => d.id !== draftId);
  const next: StoredData = {
    ...latest,
    drafts: nextDrafts,
    activeDraftId: latest.activeDraftId === draftId ? null : latest.activeDraftId,
  };
  writeStoredData(next);
  return next;
}

export function formatImportSummary(summary: ImportSummary): string {
  const parts: string[] = [];
  parts.push(
    `Added ${summary.addedWords} ${summary.addedWords === 1 ? "word" : "words"}` +
      (summary.skippedWords > 0 ? ` (${summary.skippedWords} skipped as duplicate)` : ""),
  );
  if (summary.addedDrafts > 0 || summary.skippedDrafts > 0) {
    parts.push(
      `added ${summary.addedDrafts} ${summary.addedDrafts === 1 ? "draft" : "drafts"}` +
        (summary.skippedDrafts > 0 ? ` (${summary.skippedDrafts} skipped as duplicate)` : ""),
    );
  }
  return parts.join("; ") + ".";
}
