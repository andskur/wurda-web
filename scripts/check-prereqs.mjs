#!/usr/bin/env node
// Verifies pinned Rust, wasm32 target, wasm-bindgen-cli, and Node.js prerequisites.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(fs.readFileSync(path.join(rootDir, "wurda.config.json"), "utf8"));

function runCapture(cmd, args) {
  try {
    return execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch {
    return null;
  }
}

const problems = [];

const nodeMajor = Number.parseInt(process.versions.node.split(".")[0], 10);
if (!Number.isFinite(nodeMajor) || nodeMajor < config.minNodeMajor) {
  problems.push(
    `Node.js >= ${config.minNodeMajor} LTS required (found v${process.versions.node}). Install Node ${config.minNodeMajor} LTS.`,
  );
}

const rustcOut = runCapture("rustc", ["--version"]);
if (!rustcOut) {
  problems.push(`Rust ${config.rustVersion} not found. Install via rustup: rustup toolchain install ${config.rustVersion}`);
} else if (!rustcOut.includes(config.rustVersion)) {
  problems.push(
    `Rust ${config.rustVersion} required (found "${rustcOut}"). Run: rustup toolchain install ${config.rustVersion}`,
  );
}

const targetsOut = runCapture("rustup", ["target", "list", "--installed"]);
if (!targetsOut || !targetsOut.split(/\r?\n/).includes("wasm32-unknown-unknown")) {
  problems.push(
    `Rust target wasm32-unknown-unknown is missing. Run: rustup target add wasm32-unknown-unknown --toolchain ${config.rustVersion}`,
  );
}

const bindgenOut = runCapture("wasm-bindgen", ["--version"]);
const expectedBindgen = `wasm-bindgen ${config.wasmBindgenVersion}`;
if (!bindgenOut) {
  problems.push(
    `wasm-bindgen-cli ${config.wasmBindgenVersion} not found. Run: cargo install --locked wasm-bindgen-cli --version ${config.wasmBindgenVersion}`,
  );
} else if (bindgenOut !== expectedBindgen) {
  problems.push(
    `wasm-bindgen-cli ${config.wasmBindgenVersion} required (found "${bindgenOut}"). Run: cargo install --locked wasm-bindgen-cli --version ${config.wasmBindgenVersion}`,
  );
}

const wasmOptOut = runCapture("wasm-opt", ["--version"]);
if (!wasmOptOut) {
  problems.push(
    "wasm-opt (binaryen) not found. Install binaryen (e.g. brew install binaryen or apt-get install binaryen).",
  );
}

if (problems.length > 0) {
  console.error("Missing prerequisites for wurda-web:");
  for (const problem of problems) {
    console.error(`  - ${problem}`);
  }
  process.exit(1);
}

console.log(
  `Prerequisites ok: node v${process.versions.node}, ${rustcOut}, wasm32-unknown-unknown, ${bindgenOut}, ${wasmOptOut}`,
);
