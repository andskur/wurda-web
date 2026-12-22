# wurda-web

Local Proto-Germanic dictionary web app running the Wurda engines as WebAssembly in a browser Web Worker against the signed `2026.10.01-2` lexicon data release and the optional signed `2026.12.20-1` inscriptions pack. No server, no API, and no deployment.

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
npm install
npm run setup
npm run dev
```

Open the localhost URL printed by Vite.

- `npm run setup` checks prerequisites, builds `wurda/wasm` from the commit SHA pinned in `wurda.config.json` into gitignored `src/wasm/pkg/`, and downloads plus cryptographically verifies both signed packs (`wurda-lexicon-gem-pro-2026.10.01-2.wpk` and `wurda-inscriptions-2026.12.20-1.wpk`) into gitignored `public/packs/`.
- Set `WURDA_DIR=../wurda` to build `wurda/wasm` (or the fixture packs) from a local checkout instead of cloning the pinned SHA into `.cache/wurda`.

## Scripts

- `npm run check-prereqs`: check Node, Rust, `wasm32-unknown-unknown`, and `wasm-bindgen-cli`
- `npm run wasm`: compile `wurda/wasm` for `web` and `nodejs` into `src/wasm/pkg/`
- `npm run fetch-pack`: download and verify both the signed `2026.10.01-2` lexicon pack and the signed `2026.12.20-1` inscriptions pack into `public/packs/`
- `npm run fixture-pack`: build the offline test fixture lexicon pack (`fixture.wpk`) and inscriptions pack (`fixture-inscriptions.wpk`) into `public/packs/`
- `npm run setup`: run `check-prereqs`, `wasm`, and `fetch-pack`
- `npm run dev`: start the local Vite dev server
- `npm run lint`: run ESLint
- `npm run typecheck`: run `tsc --noEmit`
- `npm test`: run Vitest unit tests
- `npm run build`: typecheck and build production assets into `dist/`
- `npm run e2e`: run Playwright tests against the built app and current packs in `public/packs/` (set `WURDA_E2E_PORT=<port>` to use a dedicated local preview port instead of `4173`)
- `npm run e2e:full`: run Playwright tests with `WURDA_FULL_PACK=1` against the real `2026.10.01-2` and `2026.12.20-1` packs

## Tabs and Browser Storage

- A tab strip sits under the header on every page with `+` (empty search tab), **Compare**, and **Open draft**. Normal clicks stay in the current tab; **Open in new tab** beside each search result opens a background tab without losing your search. Cmd-click, Ctrl-click, and middle click keep standard browser behavior.
- Each tab keeps its page, query, and scroll position while open, and Back/Forward moves across tabs via history state.
- Browser storage is kept under a single versioned key (`wurda.web.v1`). Each browser window stores its own window ID in `sessionStorage` and updates only its own tab slice in `localStorage`, so two open windows never overwrite each other's tabs. A newly opened window seeds its tabs from the last active window so open tabs return after closing and reopening the browser.
- **Saved words and drafts** stay in the browser (entry IDs and user draft text only, never dictionary data). Use **Save** / **Saved** on any entry page and manage your list on **Saved**. **Export JSON** writes a versioned file; **Import JSON** validates the file, adds new items without duplicates, and never deletes existing data.

## Data and Privacy

Lexicon and inscriptions `.wpk` packs and compiled wasm outputs are never committed to this repository; both `public/packs/` and `src/wasm/pkg/` are gitignored. Lexicon data comes from the signed `wurda-lexicon-data` release (CC BY-SA 4.0). Inscription data comes from the signed `wurda-inscriptions` release (ODbL-1.0 AND DbCL-1.0), based on the Scandinavian Runic-text Database, Uppsala University. If the inscriptions pack is absent from `public/packs/`, the app still loads the lexicon pack and shows no attestations (and the About page reports that no inscriptions pack is loaded).

## Trust Model

- Release signature verification (`verifyRelease` against the built-in Ed25519 release public key for the manifest, pack, and both `.minisig` files) happens once at download time in `scripts/fetch-pack.mjs` for both releases. The script also checks the binary magic header (`WURDAPK\0` for lexicon, `WURDAIP\0` for inscriptions) and refuses to write either pack on failure.
- In the local browser app, the Web Worker trusts same-origin files served from `/packs/` and passes the pack bytes to `Wurda.withInscriptions([lexiconBytes], inscriptionsBytes)` (or `new Wurda([lexiconBytes])` when the inscriptions pack is absent), which checks internal pack format and integrity via `Core::open(..., true)` rather than release `.minisig` signatures. The `verification` objects in `public/packs/pack-meta.json` record the fetch-time Node checks.
- If this app is ever adapted for a hosted deployment, also serve the manifests and `.minisig` files and run `verifyRelease` inside the worker before opening the packs.

## Licence

The code is under the MIT License, see [LICENSE](LICENSE). The bundled fonts keep their own SIL Open Font License 1.1, and the dictionary and inscription packs fetched at setup keep their own licences (CC BY-SA 4.0 and ODbL 1.0). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
