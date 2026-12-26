# Old English Fixture Dataset

`ang-subset.jsonl` contains 34 verbatim Old English records extracted from English Wiktionary via kaikki.org (`wiktextract`).

- Source: [English Wiktionary](https://en.wiktionary.org/) via [kaikki.org](https://kaikki.org/dictionary/Old%20English/)
- Dump date: `2026-10-01` (extracted `2026-10-30`, wiktextract commit `19f9a30`)
- Licence: [Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)](https://creativecommons.org/licenses/by-sa/4.0/)

`clark-hall-subset.txt` contains 20 verbatim articles from J. R. Clark Hall, *A Concise Anglo-Saxon Dictionary*, second edition (Cambridge: University Press, 1916), which is in the public domain. The text was taken from [Project Gutenberg no. 31543](https://www.gutenberg.org/ebooks/31543). The first article and the last line mark the start and the end of the dictionary for the importer.

Both files are used only to build the offline CI fixture pack `fixture-ang.wpk` via `scripts/build-fixture-pack.mjs`. They are not part of the MIT-licensed application source code.
