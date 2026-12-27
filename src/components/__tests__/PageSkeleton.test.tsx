import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { InscriptionListSkeleton, InscriptionSkeleton } from "../InscriptionSkeleton";
import {
  AboutSkeleton,
  CarvedOnSkeleton,
  CompareSkeleton,
  DraftSkeleton,
  EntrySkeleton,
  LicencesSkeleton,
  MetreSkeleton,
  NameSkeleton,
  RunesSkeleton,
  SavedRowSkeleton,
  SearchDiscoverSkeleton,
  SearchResultsSkeleton,
  VerseSkeleton,
  WordBrowseSkeleton,
} from "../PageSkeleton";

const CASES = [
  ["SearchDiscoverSkeleton", () => <SearchDiscoverSkeleton />],
  ["SearchResultsSkeleton", () => <SearchResultsSkeleton />],
  ["EntrySkeleton", () => <EntrySkeleton />],
  ["WordBrowseSkeleton", () => <WordBrowseSkeleton title="All words" lookupSlot={null} />],
  ["InscriptionListSkeleton", () => <InscriptionListSkeleton />],
  ["InscriptionSkeleton", () => <InscriptionSkeleton />],
  ["RunesSkeleton write", () => <RunesSkeleton variant="write" />],
  ["RunesSkeleton read", () => <RunesSkeleton variant="read" />],
  ["RunesSkeleton alphabets", () => <RunesSkeleton variant="alphabets" />],
  ["SavedRowSkeleton", () => <SavedRowSkeleton />],
  ["CompareSkeleton", () => <CompareSkeleton columns={3} />],
  ["DraftSkeleton", () => <DraftSkeleton />],
  ["VerseSkeleton", () => <VerseSkeleton />],
  ["MetreSkeleton", () => <MetreSkeleton />],
  ["NameSkeleton", () => <NameSkeleton />],
  ["AboutSkeleton", () => <AboutSkeleton />],
  ["LicencesSkeleton", () => <LicencesSkeleton />],
  ["CarvedOnSkeleton", () => <CarvedOnSkeleton />],
] as const;

describe("PageSkeleton components", () => {
  for (const [name, renderFn] of CASES) {
    it(`${name} exposes aria-busy, status text, and aria-hidden bars`, () => {
      const html = renderToStaticMarkup(renderFn());
      expect(html).toContain('aria-busy="true"');
      expect(html).toContain('role="status"');
      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain("skeleton-bar");
    });
  }
});
