# wurda-web

Local Proto-Germanic dictionary web app running the Wurda engines as WebAssembly in a browser Web Worker against the signed `2026.10.01-1` lexicon data release. No server, no API, and no deployment.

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

- `npm run setup` checks prerequisites, builds `wurda/wasm` from the commit SHA pinned in `wurda.config.json` into gitignored `src/wasm/pkg/`, and downloads plus cryptographically verifies the signed `2026.10.01-1` pack into gitignored `public/packs/`.
- Set `WURDA_DIR=../wurda` to build `wurda/wasm` (or the fixture pack) from a local checkout instead of cloning the pinned SHA into `.cache/wurda`.

## Scripts

- `npm run check-prereqs`: check Node, Rust, `wasm32-unknown-unknown`, and `wasm-bindgen-cli`
- `npm run wasm`: compile `wurda/wasm` for `web` and `nodejs` into `src/wasm/pkg/`
- `npm run fetch-pack`: download and verify the signed `2026.10.01-1` pack into `public/packs/`
- `npm run fixture-pack`: build the 29-entry test fixture pack into `public/packs/fixture.wpk`
- `npm run setup`: run `check-prereqs`, `wasm`, and `fetch-pack`
- `npm run dev`: start the local Vite dev server
- `npm run lint`: run ESLint
- `npm run typecheck`: run `tsc --noEmit`
- `npm test`: run Vitest unit tests
- `npm run build`: typecheck and build production assets into `dist/`
- `npm run e2e`: run Playwright tests against the built app and current pack in `public/packs/`
- `npm run e2e:full`: run Playwright tests with `WURDA_FULL_PACK=1` against the real `2026.10.01-1` pack

## Data and Privacy

Lexicon `.wpk` packs and compiled wasm outputs are never committed to this repository; both `public/packs/` and `src/wasm/pkg/` are gitignored. All dictionary data comes from the signed `wurda-lexicon-data` release and carries CC BY-SA 4.0 attribution.

## Trust Model

- Release signature verification (`verifyRelease` against the built-in Ed25519 release public key for the manifest, pack, and both `.minisig` files) happens once at download time in `scripts/fetch-pack.mjs`.
- In the local browser app, the Web Worker trusts same-origin files served from `/packs/` and passes the pack bytes to `new Wurda([packBytes])`, which checks internal pack format and integrity via `Core::open_builtin(..., true)` (not the release `.minisig` signatures). The `verification` object in `public/packs/pack-meta.json` records the fetch-time Node check rather than a fresh browser-side signature check.
- If this app is ever adapted for a hosted deployment, also serve the manifest and `.minisig` files and run `verifyRelease` inside the worker before opening the pack.

## Licence

All rights reserved.
