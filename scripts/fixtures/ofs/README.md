# Old Frisian Fixture Dataset

- `ofs-subset.jsonl`: 11 verbatim Old Frisian entries from [English Wiktionary](https://en.wiktionary.org/) via [kaikki.org](https://kaikki.org/dictionary/Old%20Frisian/) (`wiktextract`), dump `2026-10-01`, extracted `2026-10-30`, wiktextract commit `19f9a30`. Licence: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- `data/family-trees.jsonl`: 14 rows of the word list of `wurda-lexicon-data`, drawn from the descendants lists of Proto-Germanic and Proto-West Germanic pages of English Wiktionary. Licence: CC BY-SA 4.0.
- `data/richthofen.jsonl`: 14 rows of the word list of `wurda-lexicon-data`, drawn from Karl von Richthofen, *Altfriesisches Wörterbuch* (Göttingen 1840). Public domain.

These subsets are used only to build the offline CI fixture pack `fixture-ofs.wpk` via `scripts/build-fixture-pack.mjs`. They are not part of the MIT-licensed application source code.
