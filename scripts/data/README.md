# Build-time inscription data

These three files feed `scripts/inscriptionFacets.mjs` and `scripts/defaultThumbnails.mjs` when `scripts/build-index.mjs` builds `public/packs/inscriptions-facets-<hash>.json` and `public/packs/inscriptions-thumbs-<hash>.json`.

## `object-groups.json`

Maps every lowercase `object_type_en` value across the released inscription packs to exactly one UI object group (`runestones`, `sticks`, `churches`, `graves`, `tools`, `jewellery`, `amulets`, `bracteates`, `coins`, `weapons`, `crosses`, or `other`). Any new unmapped value falls into `other` and is flagged by `scripts/__tests__/inscriptionFacets.test.ts`.

## `default-thumbnail-rules.json`

Maps each inscription's `material_type_en` (falling back to `material_en` when `material_type_en` is empty) and `object_type_en` to one default drawing kind (`stone`, `wood`, `metal`, or `other`) for finds without a photo. It writes the sibling file `public/packs/inscriptions-thumbs-<hash>.json`, leaving `inscriptions-facets-<hash>.json` unchanged. Any unknown material or unknown stone object falls into `other` and is flagged by `scripts/__tests__/defaultThumbnails.test.ts`.

## `latin-inscriptions.json`

Sorted list of 250 inscription IDs marked `language: "latin"` (164) or `language: "mixed"` (86) in `wurda-inscriptions` (`inscriptions-medieval/*.json`, release `medieval-2026.12.25-4`). The released `.wpk` pack format does not serialize the `language` field, so this list is committed at build time to support the "Text in Latin" filter without requiring an engine release.

To regenerate it from a local `wurda-inscriptions` checkout:

```sh
node scripts/generate-latin-ids.mjs /path/to/wurda-inscriptions
```
