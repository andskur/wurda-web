# wurda-web

Proto-Germanic, Old Norse, Gothic, Old English and Old Frisian dictionary web app running the Wurda `0.12.0` engines as WebAssembly in a browser Web Worker against the signed `2026.10.01-3` Proto-Germanic lexicon release, the signed `2026.12.20-1` Proto-Norse, `2026.12.27-1` continental, and `2026.12.26-1` Old English inscriptions packs, and (on demand) the five signed `2026.12.25-4` Old Norse packs (`non`, `gmq-ogt`, `viking-age`, `medieval`, and `gotland-medieval`), the signed `got-2026.12.26-1` Gothic pack, the signed `ang-2026.12.26-1` Old English pack, and the signed `ofs-2026.12.26-1` Old Frisian pack. No server, no API, no analytics, and no cookies.

Live site: **https://app.wurda.net** (published from `main` to GitHub Pages via GitHub Actions).

## Prerequisites

- Node.js 22 LTS or newer
- Rust `1.100.1` with the `wasm32-unknown-unknown` target
- `wasm-bindgen-cli` `0.2.130`

```sh
rustup toolchain install 1.100.1
rustup target add wasm32-unknown-unknown --toolchain 1.100.1
cargo install --locked wasm-bindgen-cli --version 0.2.130
```

## Quick Start

```sh
npm ci --allow-git=root   # on npm 12 (on npm 10/11, `npm ci` works as-is)
npm run setup
npm run dev
```

Open the localhost URL printed by Vite.

- `npm run setup` checks prerequisites, builds `wurda/wasm` from the commit SHA pinned in `wurda.config.json` into gitignored `src/wasm/pkg/`, downloads and verifies both signed packs, manifests, and `.minisig` files into gitignored `public/packs/`, and builds the gitignored `public/packs/word-index.json` used when browsing all words on the Entry page.
- Set `WURDA_DIR=../wurda` to build `wurda/wasm` (or the fixture packs) from a local checkout instead of cloning the pinned SHA into `.cache/wurda`.

## Scripts

- `npm run check-prereqs`: check Node, Rust, `wasm32-unknown-unknown`, and `wasm-bindgen-cli`
- `npm run wasm`: compile `wurda/wasm` for `web` and `nodejs` into `src/wasm/pkg/`
- `npm run fetch-pack`: download and verify all signed lexicon and inscriptions releases (packs, manifests, and `.minisig` files) configured in `wurda.config.json` into `public/packs/`. A pack without a signed release can be added for a local preview, for example with `--got-pack <path>`, `--ofs-pack <path>`, `--ang-pack <path>` or `--ang-finds-pack <path>` (the inscriptions of the Old English finds)
- `npm run build-index`: build the gitignored `public/packs/word-index.json` from the open packs in `public/packs/` by walking base headword prefixes with the Node wasm build (fails if the entry count does not match the pack)
- `npm run fixture-pack`: build the offline test fixture lexicon pack (`fixture.wpk`), inscriptions pack (`fixture-inscriptions.wpk`), and matching `word-index.json` into `public/packs/`
- `npm run generate-notices`: regenerate `THIRD_PARTY_NOTICES.md` and `src/generated/notices.json` from the Cargo and npm lockfiles
- `npm run check-notices`: fail if `THIRD_PARTY_NOTICES.md` or `src/generated/notices.json` is out of date
- `npm run fetch-photos`: download the inscription photo collection pinned as `photosRelease` in `wurda.config.json`, check it, and install it into gitignored `public/photos/`. Without that setting the app is built without photos. `npm run fetch-photos -- --from FOLDER` installs a collection built with `scripts/build_photos.py` in `wurda-inscriptions`
- `npm run setup`: run `check-prereqs`, `wasm`, `fetch-pack`, and `build-index`
- `npm run dev`: start the local Vite dev server
- `npm run lint`: run ESLint
- `npm run typecheck`: run `tsc --noEmit`
- `npm test`: run Vitest unit tests
- `npm run build`: typecheck and build production assets into `dist/` (pass `WURDA_FIXTURE_BUILD=1` only for offline fixture E2E builds; `WURDA_DEPLOY_BUILD=1` rejects fixture builds)
- `npm run e2e`: run Playwright tests against the built app and current packs in `public/packs/` (set `WURDA_E2E_PORT=<port>` to use a dedicated local preview port instead of `4173`)
- `npm run e2e:full`: run Playwright tests with `WURDA_FULL_PACK=1` against all signed packs in `public/packs/`

## Publishing

Merges to `main` build the wasm module, check generated notices, fetch and verify the signed data releases, build the versioned word index and production site, run `e2e:full` against that build (served by `scripts/serve-pages.mjs` to match GitHub Pages routing), and deploy `dist/` to GitHub Pages at `https://app.wurda.net` using GitHub Actions. Pull requests never deploy.

Fixed pages (`/entry`, `/inscriptions`, `/runes`, `/compare`, `/draft`, `/about`, `/licences`, and so on) receive their own `index.html` copy and answer with HTTP 200. Dynamic deep links such as `/entry/gem-pro%2Fwulfaz-1` and `/inscription/dr-207` are served from `404.html`: GitHub Pages responds with HTTP status 404 while the browser renders the full page normally. Unknown addresses also show the Page not found view with a link to search.

The production build injects a strict own-origin Content Security Policy `<meta>` tag (allowing `'wasm-unsafe-eval'` for WebAssembly) and never loads scripts, styles or fonts from another host. The only pictures from another host are a few small inscription photos from Wikimedia Commons (`https://thumb.wikimedia.org` and `https://upload.wikimedia.org`), which the page loads only when an inscription shows one.

## Discovery and Browse Views

- **Old Norse (optional packs)**: defaults to Proto-Germanic so first-time visitors download nothing extra. Choosing **Old Norse**, accepting the search offer, or opening an `/entry/non%2F...` link loads the signed `2026.12.25-4` Old Norse dictionary (`non`, 4,963,611 B, 30,737 entries), Old Gutnish word list (`gmq-ogt`, 256,212 B, 1,512 words), Viking Age inscriptions (`viking-age`, 832,425 B, 3,400 inscriptions), medieval inscriptions (`medieval`, 402,333 B, 2,462 inscriptions), and Gotland medieval inscriptions (`gotland-medieval`, 94,404 B, 302 inscriptions), caching them in the browser. Old Norse supports four rune choices: long-branch Younger Futhark (default), short-twig, staveless (rendered with the bundled BabelStone Runic Staveless v3.002 font), and medieval runes. For example, `non/ulfr-1` (`ulfr`, `ᚢᛚᚠᛦ`) links to `gem-pro/wulfaz-1` and back; `non/konungr-1` writes `ᚴᚢᚾᚢᚴᛦ` (long-branch), `ᚴᚢᚿᚢᚴᛧ` (short-twig), `ᚴᚢᚿᚢᚴᛦ` (staveless), and `ᚴᚮᚿᚢᚿᚵᚱ` (medieval).
- **Gothic (optional pack)**: the third dictionary. Choosing **Gothic** or opening an `/entry/got%2F...` link loads the signed Gothic pack (`got-2026.12.26-1`, 1,875,885 B, 3,675 entries). `got/wulfs-1` (`wulfs`, `𐍅𐌿𐌻𐍆𐍃`) links to `gem-pro/wulfaz-1` and back. Words are written in the Gothic alphabet, and in the Elder Futhark as a convention of Wurda. The first release has no Bible verses, so every table form and Gothic-script spelling is labelled reconstructed, and headwords are attested with English Wiktionary as the source. Name, Verse and Metre do not cover Gothic and say so.
- **Old English (optional pack)**: the fourth dictionary, with `/entry/ang%2F...` links. The signed pack (`ang-2026.12.26-1`, 6,926,116 B, 34,523 entries) combines English Wiktionary and J. R. Clark Hall's *A Concise Anglo-Saxon Dictionary* (1916). `ang/wulf-1` writes `ᚹᚢᛚᚠ` in the Anglo-Saxon futhorc. Senses that come from Clark Hall stand in their own section of the entry. The 93 Old English finds (`2026.12.26-1`, 31,229 B) are not part of this download: they open at the start with the Scandinavian and continental finds and appear under **Anglo-Saxon runes** (and **All ages**) on the Inscriptions page.
- **Old Frisian (optional pack)**: the fifth dictionary, with `/entry/ofs%2F...` links. The signed pack (`ofs-2026.12.26-1`, 919,190 B, 9,033 entries) combines English Wiktionary and Karl von Richthofen's *Altfriesisches Wörterbuch* (1840). Richthofen's meanings are German and stand in their own section of the entry; lists show them as `German: …` when a word has no English meaning. `ofs/kening-1` writes `ᚳᛖᚾᛁᛝ` in the Anglo-Saxon futhorc, marked as a convention, because Old Frisian is known from manuscripts in Latin letters. The Frisian finds belong to the continental inscriptions pack (`2026.12.27-1`, 155 finds, 155,300 B) and appear under **Early runes**. Name, Verse and Metre do not cover Old Frisian and say so.
- **Search**: before typing, shows a local-date word of the day from the attested entries (with its inscription, living descendants, and Rundata credit), six carved-in-runes words, six curated meaning groups, and Try chips (`wolf`, `hurną`, `gastimaz`). When Old Norse is selected, Try chips (`wolf`, `konungr`, `hǫnd`) and meaning groups use Old Norse entries. When a finished search returns no hits, the No results card shows up to five close words from shorter prefixes, search tips, and a link into the word index.
- **Entry (no word open)**: loads `public/packs/word-index.json` lazily to browse all words with a side alphabet jump bar and counts, kind filters, and recently opened entries kept in this browser.
- **Verse (no query)**: shows the Gallehus horn (`DR 12`) alliteration example with Rundata credit, a worked example for `hurną`, and six easy-to-rhyme starter words with computed counts.
- **Metre (`/metre`)**: checks Proto-Germanic, Old Norse or Old English verse lines against the loaded metres (`Wurda.metre` and `Wurda.metres`), with cleared empty-state examples (Gallehus horn, Beowulf 199, Vǫluspá 3, Hávamál 77, Karlevi stanza), non-colour stave and rhyme markings, raw and resolved syllable counts, visible notes and assumptions, and **Check metre** links from both Draft and Inscription pages.
- **Runes (no query)**: shows a written example in the Write card and the 24 Elder Futhark runes in Kylver stone (`G 88`) order in the Read card. Clicking a rune appends it to the Read box. Names come only from pack entries whose gloss names the rune; `ᚢ`, `ᚲ`, and `ᛈ` show `no entry names it`.
- **Licences (`/licences`)**: serves the full third-party notices for data sources, fonts, the web app, the Wurda engines, Rust crates compiled into WebAssembly, and bundled npm packages.

## Tabs and Browser Storage

- A tab strip sits under the header on every page with `+` (empty search tab), **Compare**, and **Open draft**. Normal clicks stay in the current tab; **Open in new tab** beside each search result opens a background tab without losing your search. Cmd-click, Ctrl-click, and middle click keep standard browser behavior.
- Each tab keeps its page, query, and scroll position while open, and Back/Forward moves across tabs via history state.
- **Going back rule:** going back returns to exactly the same place, and a screen does not load again just because it comes back. Window scroll positions are stored per browser history step (not per address) in memory and `sessionStorage` with `history.scrollRestoration = "manual"`, and restored as late content expands the page without a fixed timer. Opening a new page starts at its top (except hash links and filter, search, or sort changes on the same page). Going back cancels restoration at once on any scroll, touch, pointer, or key press. The inscriptions map also stores its zoom, center, selected place, open phone list, and list position per history step.
- Browser storage is kept under a single versioned key (`wurda.web.v1`). Each browser window stores its own window ID in `sessionStorage` and updates only its own tab slice in `localStorage`, so two open windows never overwrite each other's tabs. A newly opened window seeds its tabs from the last active window so open tabs return after closing and reopening the browser.
- **Saved words and drafts** stay in the browser (entry IDs and user draft text only, never dictionary data). Use **Save** / **Saved** on any entry page and manage your list on **Saved**. **Export JSON** writes a versioned file; **Import JSON** validates the file, adds new items without duplicates, and never deletes existing data.
- **Compare (`/compare?words=...`)** uses `Wurda.compare` from the wasm build to compare 2 to 8 words side by side with runes, meaning, class, shared-stave highlights, rhymes, accepted attestations with Rundata credit, and singular case forms (word-level labels only).
- **Draft inscription builder (`/draft`)** composes multi-line Elder Futhark drafts from dictionary headwords, paradigm/compare forms (via the small `+` button beside each plain selectable form), and free-text names or words not in the dictionary (validated via the engine's `write` rules and marked `not in the dictionary`). Drafts support engine separators (`none`, `space`, `single-dot`, `double-dot`, `cross`), keyboard reordering, `Try here instead`, `New line after`, copy runes/transliteration, delete confirmation with undo, shared-stave grouping (`alliterate`), and real inscriptions sharing two or more draft words with Rundata credit. A bottom draft bar appears on every other page once a draft has a word.

## Data and Privacy

Lexicon and inscriptions `.wpk` packs, manifests, `.minisig` files, `public/packs/word-index.json`, and compiled wasm outputs are never committed to this repository; both `public/packs/` and `src/wasm/pkg/` are gitignored. The word index is generated from the verified packs and is rejected if its release tags do not match the open packs. Lexicon data comes from the signed `wurda-lexicon-data` release (CC BY-SA 4.0). Inscription data comes from the signed `wurda-inscriptions` release (ODbL-1.0 AND DbCL-1.0), based on the Scandinavian Runic-text Database, Uppsala University. Searches run in the browser, saved words and drafts stay in this browser, and there are no analytics or cookies. GitHub, as the host, sees visitors' IP addresses as for any website.

## Trust Model

- `scripts/fetch-pack.mjs` verifies both releases at fetch time and saves the `.wpk` packs alongside their versioned manifests and `.minisig` files in `public/packs/`.
- In the browser, the Web Worker runs `verifyRelease` against the built-in Ed25519 release public key before opening each release. If the lexicon signature fails, nothing opens and the visitor sees a plain error with a **Try again** button. If the inscriptions signature fails, the app opens without inscriptions and displays a notice.
- Skipping signature verification is permitted only in builds created explicitly with `WURDA_FIXTURE_BUILD=1` for offline fixture packs. Never trust a flag in `pack-meta.json`. Deploy builds (`WURDA_DEPLOY_BUILD=1`) fail if `WURDA_FIXTURE_BUILD=1` is set or if signed lexicon files are missing.

## Licence

The code is under the MIT License, see [LICENSE](LICENSE). The bundled fonts (Inter, Source Serif 4, Noto Sans Runic, Noto Sans Gothic, and BabelStone Runic Staveless v3.002) keep their own SIL Open Font License 1.1, the Wurda engines are under MPL-2.0, and the dictionary and inscription sources keep their own licences: English Wiktionary via kaikki.org (CC BY-SA 4.0), Geir T. Zoëga's *A Concise Dictionary of Old Icelandic* (1910 book, public domain; no licence is stated for the digital text from Northvegr, the Germanic Lexicon Project, and `old-icelandic-zoega`), Hugo Pipping's *Guta lag och Guta saga jämte ordbok* (1905-1907, public domain), and the Scandinavian Runic-text Database / Rundata 3.1 (ODbL 1.0 and DbCL 1.0). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the in-app `/licences` page.
