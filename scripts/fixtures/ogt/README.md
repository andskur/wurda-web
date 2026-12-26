# Old Gutnish Fixture Dataset

`words.jsonl` holds 8 verbatim words from the Old Gutnish word list of `wurda-lexicon-data` (`data/gmq-ogt/`). Six of them are linked to words of the Old Norse fixture, `kexi` is known only from Gotland, and `þings menn` has its places under `maþr`.

- Source: Hugo Pipping, *Guta lag och Guta saga jämte ordbok* (Copenhagen, 1905-1907), public domain
- English meanings: Wurda's translations of Pipping's Swedish, [Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)](https://creativecommons.org/licenses/by-sa/4.0/)

`fixture-ogt.wpk` is the pack built from these two files, because the `wurda` CLI does not build word-list packs. `scripts/build-fixture-pack.mjs` copies it. To build it again, run the builder of `wurda-lexicon` after `npm run fixture-pack`:

```sh
wurda-lexicon-build --data-repo <wurda-lexicon-data> \
  --word-list scripts/fixtures/ogt/word-list.toml \
  --cross-pack public/packs/fixture-non.wpk \
  --data-version 2026.12.25-1 --output-dir <dir>
```

This subset is used only for offline tests. It is not part of the MIT-licensed application source code.
