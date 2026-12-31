#!/usr/bin/env node
// Builds wurda/wasm from WURDA_DIR (if set) or the pinned SHA in wurda.config.json,
// then runs wasm-bindgen for both `web` and `nodejs` into gitignored src/wasm/pkg/.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(fs.readFileSync(path.join(rootDir, "wurda.config.json"), "utf8"));

function run(cmd, args, opts = {}) {
  execFileSync(cmd, args, { stdio: "inherit", ...opts });
}

function resolveWurdaDir() {
  if (process.env.WURDA_DIR) {
    const dir = path.resolve(rootDir, process.env.WURDA_DIR);
    if (!fs.existsSync(path.join(dir, "wasm/Cargo.toml"))) {
      throw new Error(`WURDA_DIR=${dir} does not contain wasm/Cargo.toml`);
    }
    console.log(`Using local wurda checkout: ${dir}`);
    return dir;
  }

  const cacheDir = path.join(rootDir, ".cache/wurda");
  if (!fs.existsSync(path.join(cacheDir, ".git"))) {
    fs.mkdirSync(path.dirname(cacheDir), { recursive: true });
    run("git", ["clone", "--no-checkout", config.wurdaRepo, cacheDir]);
  }
  const hasCommit = (() => {
    try {
      execFileSync("git", ["-C", cacheDir, "cat-file", "-e", `${config.wurdaSha}^{commit}`], {
        stdio: "ignore",
      });
      return true;
    } catch {
      return false;
    }
  })();
  if (!hasCommit) {
    run("git", ["-C", cacheDir, "fetch", "origin", config.wurdaSha]);
  }
  run("git", ["-C", cacheDir, "checkout", "--detach", config.wurdaSha]);
  console.log(`Using pinned wurda checkout: ${cacheDir} (${config.wurdaSha})`);
  return cacheDir;
}

run(process.execPath, [path.join(rootDir, "scripts/check-prereqs.mjs")]);

const wurdaDir = resolveWurdaDir();
const targetDir = path.join(wurdaDir, "target");
const wasmManifest = path.join(wurdaDir, "wasm/Cargo.toml");

run("cargo", [
  "build",
  "--manifest-path",
  wasmManifest,
  "--target-dir",
  targetDir,
  "--locked",
  "--release",
  "--target",
  "wasm32-unknown-unknown",
]);

const wasmFile = path.join(targetDir, "wasm32-unknown-unknown/release/wurda_wasm.wasm");
const outBase = path.join(rootDir, "src/wasm/pkg");
const webDir = path.join(outBase, "web");
const nodeDir = path.join(outBase, "nodejs");

fs.rmSync(outBase, { recursive: true, force: true });
fs.mkdirSync(webDir, { recursive: true });
fs.mkdirSync(nodeDir, { recursive: true });

run("wasm-bindgen", ["--target", "web", "--out-dir", webDir, wasmFile]);
run("wasm-bindgen", ["--target", "nodejs", "--out-dir", nodeDir, wasmFile]);
fs.writeFileSync(path.join(nodeDir, "package.json"), JSON.stringify({ type: "commonjs" }, null, 2) + "\n");

const wasmOptFlags = [
  "-O1",
  "--low-memory-unused",
  "--strip-debug",
  "--strip-producers",
  "--strip-dwarf",
  "--enable-bulk-memory",
  "--enable-nontrapping-float-to-int",
  "--enable-sign-ext",
  "--enable-mutable-globals",
  "--enable-reference-types",
  "--enable-multivalue",
];
for (const dir of [webDir, nodeDir]) {
  const targetWasm = path.join(dir, "wurda_wasm_bg.wasm");
  const optWasm = path.join(dir, "wurda_wasm_bg.opt.wasm");
  run("wasm-opt", [...wasmOptFlags, targetWasm, "-o", optWasm]);
  fs.renameSync(optWasm, targetWasm);
}

const typesSrc = path.join(wurdaDir, "wasm/types.d.ts");
fs.copyFileSync(typesSrc, path.join(webDir, "types.d.ts"));
fs.copyFileSync(typesSrc, path.join(nodeDir, "types.d.ts"));

console.log(`Built wasm packages in ${path.relative(rootDir, outBase)}/{web,nodejs}`);
