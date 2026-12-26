import { describe, expect, it } from "vitest";

import {
  EXPORT_FORMAT,
  EXPORT_VERSION,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_WORDS,
  formatImportSummary,
  parseAndMergeImport,
  serializeExport,
} from "../exportImport";
import { emptyStoredData, type StoredData } from "../storage";

describe("exportImport", () => {
  it("exports versioned JSON containing only entry IDs and user drafts", () => {
    const data: StoredData = {
      ...emptyStoredData(),
      savedWords: [{ entryId: "gem-pro/harjaz-1", savedAt: "2026-12-22T00:00:00Z" }],
      drafts: [
        {
          id: "draft-1",
          name: "Horn",
          separator: "single-dot",
          items: [
            {
              id: "item-1",
              kind: "entry",
              entryId: "gem-pro/ek-1",
              form: "ek",
              slot: null,
              lineBreakAfter: false,
            },
          ],
          createdAt: "2026-12-22T00:00:00Z",
          updatedAt: "2026-12-22T00:00:00Z",
        },
      ],
    };

    const raw = serializeExport(data);
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    expect(parsed.format).toBe(EXPORT_FORMAT);
    expect(parsed.version).toBe(EXPORT_VERSION);
    expect(parsed.savedWords).toEqual(data.savedWords);
    expect(parsed.drafts).toEqual(data.drafts);
  });

  it("merges imports without duplicates and never deletes existing items", () => {
    const existing: StoredData = {
      ...emptyStoredData(),
      savedWords: [{ entryId: "gem-pro/harjaz-1", savedAt: "2026-12-22T00:00:00Z" }],
      drafts: [
        {
          id: "draft-1",
          name: "Existing",
          separator: "space",
          items: [],
          createdAt: "2026-12-22T00:00:00Z",
          updatedAt: "2026-12-22T00:00:00Z",
        },
      ],
    };

    const incoming = JSON.stringify({
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: "2026-12-22T01:00:00Z",
      savedWords: [
        { entryId: "gem-pro/harjaz-1", savedAt: "2026-12-22T01:00:00Z" },
        { entryId: "gem-pro/wulfaz-1", savedAt: "2026-12-22T01:00:00Z" },
      ],
      drafts: [
        {
          id: "draft-1",
          name: "Duplicate",
          separator: "none",
          items: [],
          createdAt: "2026-12-22T01:00:00Z",
          updatedAt: "2026-12-22T01:00:00Z",
        },
        {
          id: "draft-2",
          name: "New draft",
          separator: "cross",
          items: [
            {
              id: "i1",
              kind: "free",
              text: "hlewagastiz",
              lineBreakAfter: false,
            },
          ],
          createdAt: "2026-12-22T01:00:00Z",
          updatedAt: "2026-12-22T01:00:00Z",
        },
      ],
    });

    const result = parseAndMergeImport(incoming, existing);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary).toEqual({
      addedWords: 1,
      skippedWords: 1,
      addedDrafts: 1,
      skippedDrafts: 1,
    });
    expect(result.next.savedWords).toHaveLength(2);
    expect(result.next.drafts).toHaveLength(2);
    expect(formatImportSummary(result.summary)).toContain("Added 1 word (1 skipped as duplicate)");
  });

  it("rejects broken, foreign, wrong-version, and invalid-item files without changes", () => {
    const base = emptyStoredData();
    expect(parseAndMergeImport("{broken", base).ok).toBe(false);
    expect(parseAndMergeImport("[]", base).ok).toBe(false);
    expect(parseAndMergeImport(JSON.stringify({ format: "other", version: 1 }), base).ok).toBe(false);
    expect(
      parseAndMergeImport(
        JSON.stringify({ format: EXPORT_FORMAT, version: 99, savedWords: [], drafts: [] }),
        base,
      ).ok,
    ).toBe(false);
    expect(
      parseAndMergeImport(
        JSON.stringify({
          format: EXPORT_FORMAT,
          version: EXPORT_VERSION,
          savedWords: [{ entryId: "", savedAt: "2026-12-22T00:00:00Z" }],
          drafts: [],
        }),
        base,
      ).ok,
    ).toBe(false);
    expect(parseAndMergeImport(" ".repeat(MAX_IMPORT_BYTES + 1), base).ok).toBe(false);
    expect(
      parseAndMergeImport(
        JSON.stringify({
          format: EXPORT_FORMAT,
          version: EXPORT_VERSION,
          savedWords: Array.from({ length: MAX_IMPORT_WORDS + 1 }, (_, i) => ({
            entryId: `gem-pro/w-${i}`,
            savedAt: "2026-12-22T00:00:00Z",
          })),
          drafts: [],
        }),
        base,
      ).ok,
    ).toBe(false);
  });

  it("imports v1 files without pairing and round-trips drafts with pairing", () => {
    const incoming = JSON.stringify({
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: "2026-12-24T00:00:00Z",
      savedWords: [{ entryId: "non/ulfr-1", savedAt: "2026-12-24T00:00:00Z" }],
      drafts: [
        {
          id: "d-legacy",
          name: "Legacy PGmc",
          separator: "space",
          items: [],
          createdAt: "2026-10-01T00:00:00Z",
          updatedAt: "2026-10-01T00:00:00Z",
        },
        {
          id: "d-non",
          name: "Younger Futhark",
          separator: "double-dot",
          pairing: "non.younger-futhark.staveless",
          items: [],
          createdAt: "2026-12-24T00:00:00Z",
          updatedAt: "2026-12-24T00:00:00Z",
        },
      ],
    });
    const res = parseAndMergeImport(incoming, emptyStoredData());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.next.drafts[0].pairing).toBeUndefined();
    expect(res.next.drafts[1].pairing).toBe("non.younger-futhark.staveless");
    const exported = JSON.parse(serializeExport(res.next)) as { drafts: Array<{ pairing?: string }> };
    expect(exported.drafts[0].pairing).toBeUndefined();
    expect(exported.drafts[1].pairing).toBe("non.younger-futhark.staveless");
  });
});
