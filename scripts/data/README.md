# Build-time inscription facet data

These two files feed `scripts/inscriptionFacets.mjs` when `scripts/build-index.mjs` builds `public/packs/inscriptions-facets-<hash>.json`.

## `object-groups.json`

Maps every lowercase `object_type_en` value across the released inscription packs to exactly one UI object group (`runestones`, `sticks`, `churches`, `graves`, `tools`, `jewellery`, `amulets`, `bracteates`, `coins`, `weapons`, `crosses`, or `other`). Any new unmapped value falls into `other` and is flagged by `scripts/__tests__/inscriptionFacets.test.ts`.

## `latin-inscriptions.json`

Sorted list of 250 inscription IDs marked `language: "latin"` (164) or `language: "mixed"` (86) in `wurda-inscriptions` (`inscriptions-medieval/*.json`, release `medieval-2026.12.25-4`). The released `.wpk` pack format does not serialize the `language` field, so this list is committed at build time to support the "Text in Latin" filter without requiring an engine release.

To regenerate it from a local `wurda-inscriptions` checkout:

```sh
node scripts/generate-latin-ids.mjs /path/to/wurda-inscriptions
```
