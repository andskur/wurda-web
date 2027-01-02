#!/usr/bin/env node
// Generates THIRD_PARTY_NOTICES.md and src/generated/notices.json from the
// pinned wurda Cargo lockfile/metadata (wasm32 normal dependencies), the npm
// package-lock.json (bundled runtime dependencies), the data source notices,
// and the bundled font notices. Pass --check to fail if outputs are out of date.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const checkOnly = process.argv.includes("--check");
const config = JSON.parse(fs.readFileSync(path.join(rootDir, "wurda.config.json"), "utf8"));

function resolveWurdaDir() {
  if (process.env.WURDA_DIR) {
    const dir = path.resolve(rootDir, process.env.WURDA_DIR);
    if (!fs.existsSync(path.join(dir, "wasm/Cargo.toml"))) {
      throw new Error(`WURDA_DIR=${dir} does not contain wasm/Cargo.toml`);
    }
    return dir;
  }
  const cacheDir = path.join(rootDir, ".cache/wurda");
  if (!fs.existsSync(path.join(cacheDir, "wasm/Cargo.toml"))) {
    throw new Error(`Missing wurda checkout at ${cacheDir}; run \`npm run wasm\` first.`);
  }
  return cacheDir;
}

function normalizeText(text) {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
}

function readLicenseFiles(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const matches = entries
    .filter(
      (e) =>
        e.isFile() &&
        /^(licen[cs]e|copying|unlicense|notice|copyright)([._-].*)?$/i.test(e.name) &&
        !/\.(json|toml|md5|sha256)$/i.test(e.name),
    )
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));

  return matches.map((file) => ({
    file,
    text: normalizeText(fs.readFileSync(path.join(dir, file), "utf8")),
  }));
}

function collectWasmPackages(wurdaDir) {
  const manifestPath = path.join(wurdaDir, "wasm/Cargo.toml");
  const raw = execFileSync(
    "cargo",
    [
      "metadata",
      "--manifest-path",
      manifestPath,
      "--locked",
      "--filter-platform",
      "wasm32-unknown-unknown",
      "--format-version",
      "1",
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const metadata = JSON.parse(raw);
  const pkgById = new Map(metadata.packages.map((p) => [p.id, p]));
  const nodeById = new Map(metadata.resolve.nodes.map((n) => [n.id, n]));

  const rootPkg = metadata.packages.find((p) => p.name === "wurda-wasm");
  if (!rootPkg) {
    throw new Error("Could not find wurda-wasm package in cargo metadata.");
  }

  const visited = new Set();
  const queue = [rootPkg.id];
  while (queue.length > 0) {
    const id = queue.shift();
    if (visited.has(id)) continue;
    visited.add(id);
    const node = nodeById.get(id);
    if (!node) continue;
    for (const dep of node.deps) {
      const isNormal = dep.dep_kinds.some((k) => k.kind === null);
      if (!isNormal) continue;
      const depPkg = pkgById.get(dep.pkg);
      if (!depPkg) continue;
      // Skip proc-macro crates: they execute only at compile time, not in wasm output.
      const isProcMacroOnly =
        depPkg.targets.length > 0 &&
        depPkg.targets.every((t) => t.kind.includes("proc-macro"));
      if (isProcMacroOnly) continue;
      if (!visited.has(dep.pkg)) {
        queue.push(dep.pkg);
      }
    }
  }

  const engines = [];
  const rustCrates = [];

  for (const id of visited) {
    const pkg = pkgById.get(id);
    if (!pkg) continue;
    const pkgDir = path.dirname(pkg.manifest_path);
    const files = readLicenseFiles(pkgDir);
    const isEngine = pkg.name === "wurda" || pkg.name.startsWith("wurda-");

    let url = pkg.repository || null;
    if (pkg.name === "wurda") {
      url = `https://github.com/wurdanet/wurda/tree/${config.wurdaSha}`;
    } else if (pkg.name === "wurda-wasm") {
      url = `https://github.com/wurdanet/wurda/tree/${config.wurdaSha}/wasm`;
    } else if (isEngine && url) {
      // Crates published before the move to the organization still name the old account.
      const repo = url.replace("https://github.com/andskur/", "https://github.com/wurdanet/");
      url = `${repo.replace(/\/+$/, "")}/tree/v${pkg.version}`;
    } else if (!url) {
      url = `https://crates.io/crates/${pkg.name}/${pkg.version}`;
    }

    const entry = {
      name: pkg.name,
      version: pkg.version,
      license: pkg.license || (pkg.license_file ? `See ${pkg.license_file}` : "Unknown"),
      url,
      texts: files,
    };

    if (isEngine) {
      engines.push(entry);
    } else {
      rustCrates.push(entry);
    }
  }

  const byNameVer = (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version);
  engines.sort(byNameVer);
  rustCrates.sort(byNameVer);

  const mplText = normalizeText(fs.readFileSync(path.join(wurdaDir, "LICENSE"), "utf8"));
  return { engines, rustCrates, mplText };
}

function resolveRepoUrl(pkgJson) {
  const repo = pkgJson?.repository;
  if (!repo) return null;
  const raw = typeof repo === "string" ? repo : repo.url;
  if (!raw) return null;
  return raw
    .replace(/^git\+/, "")
    .replace(/^ssh:\/\/git@github\.com\//, "https://github.com/")
    .replace(/^git:\/\/github\.com\//, "https://github.com/")
    .replace(/\.git$/, "");
}

function collectNpmPackages() {
  const lock = JSON.parse(fs.readFileSync(path.join(rootDir, "package-lock.json"), "utf8"));
  const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const lockRoot = lock.packages[""] || {};
  const directNames = new Set(Object.keys(rootPkg.dependencies || {}));

  const seen = new Set();
  const queue = [];
  for (const name of directNames) {
    queue.push(name);
  }

  const packages = [];
  while (queue.length > 0) {
    const name = queue.shift();
    if (seen.has(name)) continue;
    seen.add(name);

    const lockPath = `node_modules/${name}`;
    const lockEntry = lock.packages[lockPath];
    if (!lockEntry || lockEntry.dev) continue;
    // Skip TypeScript declaration-only packages; they are not in the JS bundle.
    if (name.startsWith("@types/") || name === "csstype") continue;

    const pkgDir = path.join(rootDir, lockPath);
    const pkgJsonPath = path.join(pkgDir, "package.json");
    const pkgJson = fs.existsSync(pkgJsonPath)
      ? JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"))
      : {};

    for (const depName of Object.keys(lockEntry.dependencies || {})) {
      if (!seen.has(depName)) queue.push(depName);
    }

    let url = resolveRepoUrl(pkgJson) || pkgJson.homepage || null;
    let license = lockEntry.license || pkgJson.license || null;
    let texts = readLicenseFiles(pkgDir);

    if (name === "@wurda/design") {
      const resolved = lockEntry.resolved || "";
      const shaMatch = resolved.match(/#([0-9a-f]{40})/i);
      url = shaMatch
        ? `https://github.com/wurdanet/wurda-design/tree/${shaMatch[1]}`
        : "https://github.com/wurdanet/wurda-design";
      license = "MIT (code and Wurda Runes); bundled third-party fonts under OFL-1.1";
      const fontNoticePath = path.join(pkgDir, "FONT-NOTICES.md");
      texts = fs.existsSync(fontNoticePath)
        ? [
            {
              file: "FONT-NOTICES.md",
              text: normalizeText(fs.readFileSync(fontNoticePath, "utf8")),
            },
          ]
        : [];
    } else if (!url) {
      url = `https://www.npmjs.com/package/${name}/v/${lockEntry.version || pkgJson.version}`;
    }

    if (!license) {
      license = "See package notice";
    }

    packages.push({
      name,
      version: lockEntry.version || pkgJson.version || "unknown",
      license,
      url,
      texts,
    });
  }

  // Also sanity-check lockfile matches root dependencies.
  for (const name of Object.keys(lockRoot.dependencies || {})) {
    if (!seen.has(name)) {
      throw new Error(`Dependency ${name} from package-lock.json was not processed.`);
    }
  }

  packages.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  return packages;
}

function deduplicateLicenseTexts(items) {
  const textToId = new Map();
  const texts = [];
  const entries = items.map((item) => {
    const refs = item.texts.map((t) => {
      let id = textToId.get(t.text);
      if (!id) {
        id = `lic-${texts.length + 1}`;
        textToId.set(t.text, id);
        texts.push({ id, text: t.text });
      }
      return { file: t.file, textId: id };
    });
    return {
      name: item.name,
      version: item.version,
      license: item.license,
      url: item.url,
      texts: refs,
    };
  });
  return { entries, texts };
}

function buildNoticesData(wurdaDir) {
  const appLicense = normalizeText(fs.readFileSync(path.join(rootDir, "LICENSE"), "utf8"));
  const { engines, rustCrates, mplText } = collectWasmPackages(wurdaDir);
  const npmPackages = collectNpmPackages();

  const fontNoticePath = path.join(rootDir, "node_modules/@wurda/design/FONT-NOTICES.md");
  const fontNoticeRaw = normalizeText(fs.readFileSync(fontNoticePath, "utf8"));
  const mitMatch = fontNoticeRaw.match(/## MIT License[^\n]*\n+```text\n([\s\S]*?)\n```/);
  const mitText = mitMatch ? mitMatch[1].trim() : "";
  const oflMatch = fontNoticeRaw.match(/(SIL OPEN FONT LICENSE[\s\S]*)/);
  const oflText = oflMatch
    ? oflMatch[1].replace(/```[\s\S]*$/, "").trim()
    : fontNoticeRaw;

  const { entries: crateEntries, texts: crateTexts } = deduplicateLicenseTexts(rustCrates);
  const { entries: npmEntries, texts: npmTexts } = deduplicateLicenseTexts(npmPackages);

  const engineEntries = engines.map((e) => ({
    name: e.name,
    version: e.version,
    license: e.license,
    url: e.url,
  }));

  return {
    app: {
      name: "wurda-web",
      license: "MIT",
      url: "https://github.com/wurdanet/wurda-web",
      text: appLicense,
    },
    engines: {
      license: "MPL-2.0",
      sourcePin: config.wurdaSha,
      entries: engineEntries,
      text: mplText,
    },
    rustCrates: {
      entries: crateEntries,
      texts: crateTexts,
    },
    npmPackages: {
      entries: npmEntries,
      texts: npmTexts,
    },
    dataSources: [
      {
        name: "Scandinavian Runic-text Database (Rundata 3.1)",
        provider: "Uppsala University, Department of Scandinavian Languages (Uppsala runforum)",
        url: "https://www.uu.se/institution/nordiska-sprak/forskning/projekt/samnordisk-runtextdatabas",
        license: "ODbL v1.0 and DbCL v1.0",
        licenseUrl: "https://opendatacommons.org/licenses/odbl/1-0/",
        notice:
          "The Scandinavian inscriptions packs (early inscriptions, the Viking Age, and the Middle Ages with Gotland) are derived from Rundata 3.1 (srd2014.zip) and are made available under the Open Data Commons Open Database License (ODbL) v1.0, with individual contents under the Open Data Commons Database Contents License (DbCL) v1.0 (https://opendatacommons.org/licenses/dbcl/1-0/). Based on the Scandinavian Runic-text Database, Uppsala University (ODbL).",
      },
      {
        name: "RunesDB.de find data (RuneS)",
        provider: "Göttingen Academy of Sciences and Humanities in Lower Saxony, project \"Runic writing in the Germanic languages\" (RuneS)",
        url: "https://zenodo.org/records/17531311",
        license: "CC BY-SA 4.0",
        licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
        notice:
          "The inscriptions packs for Germany and neighbours and for the Old English finds are derived from RunesDB.de find data (merged_lido.xml, Zenodo record 17531311, published 2025-11-05) and are licensed under Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0).",
      },
      {
        name: "Natural Earth 1:10m land and lakes",
        provider: "Natural Earth",
        url: "https://www.naturalearthdata.com/",
        license: "Public domain",
        licenseUrl: "https://www.naturalearthdata.com/about/terms-of-use/",
        notice:
          "The simplified coastline and lake outline used by the inscriptions map is derived from Natural Earth 1:10m land and lakes (public domain).",
      },
      {
        name: "Wikidata (town and site coordinates)",
        provider: "Wikidata contributors",
        url: "https://www.wikidata.org/",
        license: "CC0 1.0",
        licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
        notice:
          "Town and site coordinates for the largest sites without coordinates in Rundata 3.1 (marked origin 3 in points.json) come from Wikidata (CC0 1.0). They show the town or site, not the exact find spot.",
      },
      {
        name: "English Wiktionary via kaikki.org (wiktextract)",
        provider: "Wiktionary contributors and kaikki.org",
        url: "https://en.wiktionary.org/",
        license: "CC BY-SA 4.0",
        licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
        notice:
          "The Wurda Proto-Germanic, Old Norse, Gothic, Old English and Old Frisian lexicon packs are derived from English Wiktionary via kaikki.org (wiktextract), licensed under Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0).",
      },
      {
        name: "A Concise Dictionary of Old Icelandic (Geir T. Zoëga, 1910) via old-icelandic-zoega 1.2.5",
        provider: "Oxford: Clarendon Press (1910); scans by Sean Crist (Germanic Lexicon Project); digital text via Northvegr, Tim Stridmann, and old-icelandic-zoega 1.2.5",
        url: "https://github.com/stscoundrel/old-icelandic-zoega",
        license: "Public domain (1910 book); digital text licence not stated",
        licenseUrl: "https://germanic-lexicon-project.org/texts/oi_zoega_about.html",
        notice:
          "Supplementary Old Norse glosses in the Old Norse lexicon pack are drawn from Geir T. Zoëga, A Concise Dictionary of Old Icelandic (Oxford: Clarendon Press, 1910, public domain, https://archive.org/details/concisedictionar00zoeg). Page scans by Sean Crist for the Germanic Lexicon Project (https://germanic-lexicon-project.org/texts/oi_zoega_about.html); digital text via Northvegr, Tim Stridmann (https://norroen.info/dct/zoega/), and old-icelandic-zoega 1.2.5 (https://github.com/stscoundrel/old-icelandic-zoega). No licence is stated for the typed digital text; it is published here with full credit by the maintainer's decision of 2026-12-25.",
      },
      {
        name: "Guta lag och Guta saga jämte ordbok (Hugo Pipping, 1905-1907)",
        provider: "Copenhagen (1905-1907); scan at archive.org",
        url: "https://archive.org/details/gutalagochgutas00pippgoog",
        license: "Public domain (text); English meanings CC BY-SA 4.0",
        licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
        notice:
          "The Old Gutnish lexicon pack is based on the dictionary in Hugo Pipping, Guta lag och Guta saga jämte ordbok (Copenhagen, 1905-1907, public domain). The English meanings are translated from Pipping's Swedish by Wurda contributors (CC BY-SA 4.0). The links to Old Norse words follow the sound rules in Adolf Noreen, Altschwedische Grammatik (Halle, 1904, public domain).",
      },
      {
        name: "A Concise Anglo-Saxon Dictionary (J. R. Clark Hall, second edition, 1916)",
        provider: "Cambridge: University Press (1916), text from Project Gutenberg no. 31543",
        url: "https://www.gutenberg.org/ebooks/31543",
        license: "Public domain",
        licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
        notice:
          "Words and glosses in the Old English lexicon pack are also drawn from J. R. Clark Hall, A Concise Anglo-Saxon Dictionary, second edition (Cambridge: University Press, 1916), which is in the public domain.",
      },
      {
        name: "Altfriesisches Wörterbuch (Karl von Richthofen, 1840)",
        provider: "Göttingen: Dieterichsche Buchhandlung (1840)",
        url: "https://archive.org/details/b22007787",
        license: "Public domain",
        licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
        notice:
          "Old Frisian words and German meanings in the Old Frisian lexicon pack are drawn from Karl von Richthofen, Altfriesisches Wörterbuch (Göttingen, 1840), which is in the public domain.",
      },
      {
        name: "Wurda Rune Lore (five rune poems, kennings, and rune meanings)",
        provider: "Wurda project (https://github.com/wurdanet/wurda-rune-lore)",
        url: "https://github.com/wurdanet/wurda-rune-lore",
        license: "CC BY-SA 4.0 (original editions public domain)",
        licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
        notice:
          "Rune poems, kennings, and rune meanings come from the signed wurda-rune-lore pack. The five rune poems (Old English, Norwegian, Icelandic, Swedish, and Abecedarium Nordmannicum) are drawn from public-domain historical texts and editions. The English translation of the Swedish Rune Poem is © Nordic Animism (Rune Hjarnø Rasmussen), used with permission. Later Icelandic manuscript witnesses come from JS 43 4to (1660-1680) and ÍBR 23 8vo (18th-19th century), preserved at the National and University Library of Iceland (handrit.is). No manuscript page images are bundled.",
      },
    ],
    fonts: {
      license: "SIL Open Font License 1.1",
      entries: [
        {
          name: "Wurda Runes",
          version: "1.0",
          license: "MIT License",
          copyright: "Copyright (c) Wurda contributors",
          url: "https://github.com/wurdanet/wurda-design",
        },
        {
          name: "Inter",
          version: "v4.1",
          license: "SIL Open Font License 1.1",
          copyright: "Copyright 2016 The Inter Project Authors",
          url: "https://github.com/rsms/inter",
        },
        {
          name: "Source Serif 4",
          version: "4.005R",
          license: "SIL Open Font License 1.1",
          copyright: "Copyright 2014-2025 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'",
          url: "https://github.com/adobe-fonts/source-serif",
        },
        {
          name: "Noto Sans Runic",
          version: "v2.002",
          license: "SIL Open Font License 1.1",
          copyright: "Copyright 2022 The Noto Project Authors",
          url: "https://github.com/notofonts/runic",
        },
        {
          name: "Noto Sans Gothic",
          version: "v2.001",
          license: "SIL Open Font License 1.1",
          copyright: "Copyright 2022 The Noto Project Authors",
          url: "https://github.com/notofonts/gothic",
        },
        {
          name: "BabelStone Runic Staveless",
          version: "v3.002",
          license: "SIL Open Font License 1.1",
          copyright:
            "Copyright (c) 2018, Andrew West (www.babelstone.co.uk), with Reserved Font Name BabelStone.",
          url: "http://www.babelstone.co.uk/Fonts/",
        },
      ],
      mitText,
      text: oflText,
    },
  };
}

function renderMarkdown(data) {
  const lines = [];
  lines.push("# Third-Party Notices");
  lines.push("");
  lines.push(
    "This file is generated by `scripts/generate-notices.mjs` from the pinned Cargo and npm lockfiles. Run `npm run generate-notices` after changing dependencies or the pinned Wurda commit.",
  );
  lines.push("");

  lines.push("## Data Sources");
  lines.push("");
  for (const ds of data.dataSources) {
    lines.push(`- **${ds.name}**, ${ds.provider}: ${ds.url}`);
    lines.push(`  - Licence: [${ds.license}](${ds.licenseUrl})`);
    lines.push(`  - ${ds.notice}`);
  }
  lines.push("");

  lines.push("## Bundled Fonts");
  lines.push("");
  lines.push(
    "This application bundles the following font families locally via `@wurda/design` and `public/fonts/`. Wurda Runes is licensed under the MIT License; the other bundled font families are sourced unmodified from their upstream releases under the SIL Open Font License, Version 1.1:",
  );
  lines.push("");
  for (const f of data.fonts.entries) {
    lines.push(`- **${f.name}** (\`${f.version}\`, ${f.license}, ${f.url}): ${f.copyright}`);
  }
  lines.push("");
  lines.push("### MIT License (Wurda Runes)");
  lines.push("");
  lines.push("```text");
  lines.push(data.fonts.mitText);
  lines.push("```");
  lines.push("");
  lines.push("### SIL Open Font License, Version 1.1");
  lines.push("");
  lines.push("```text");
  lines.push(data.fonts.text);
  lines.push("```");
  lines.push("");

  lines.push("## Wurda Engines (MPL-2.0)");
  lines.push("");
  lines.push(
    `The WebAssembly build compiles the following Wurda crates (source pin \`${data.engines.sourcePin}\`), each licensed under the Mozilla Public License, Version 2.0:`,
  );
  lines.push("");
  for (const e of data.engines.entries) {
    lines.push(`- **${e.name}** \`${e.version}\` (${e.license}): ${e.url}`);
  }
  lines.push("");
  lines.push("```text");
  lines.push(data.engines.text);
  lines.push("```");
  lines.push("");

  lines.push("## Rust Crates Compiled into WebAssembly");
  lines.push("");
  lines.push(
    `The following ${data.rustCrates.entries.length} third-party crates are normal dependencies of \`wurda-wasm\` on \`wasm32-unknown-unknown\`:`,
  );
  lines.push("");
  for (const c of data.rustCrates.entries) {
    const refs = c.texts.map((t) => `${t.file} (${t.textId})`).join(", ");
    lines.push(`- **${c.name}** \`${c.version}\` (${c.license}): ${c.url}${refs ? ` [texts: ${refs}]` : ""}`);
  }
  lines.push("");
  lines.push("### Rust Crate Licence Texts");
  lines.push("");
  for (const t of data.rustCrates.texts) {
    lines.push(`#### ${t.id}`);
    lines.push("");
    lines.push("```text");
    lines.push(t.text);
    lines.push("```");
    lines.push("");
  }

  lines.push("## Bundled npm Packages");
  lines.push("");
  lines.push(
    `The following ${data.npmPackages.entries.length} runtime npm packages are listed in \`package-lock.json\`:`,
  );
  lines.push("");
  for (const p of data.npmPackages.entries) {
    const refs = p.texts.map((t) => `${t.file} (${t.textId})`).join(", ");
    lines.push(`- **${p.name}** \`${p.version}\` (${p.license}): ${p.url}${refs ? ` [texts: ${refs}]` : ""}`);
  }
  lines.push("");
  lines.push("### npm Package Licence Texts");
  lines.push("");
  for (const t of data.npmPackages.texts) {
    lines.push(`#### ${t.id}`);
    lines.push("");
    lines.push("```text");
    lines.push(t.text);
    lines.push("```");
    lines.push("");
  }

  return lines.join("\n").replace(/\n+$/, "\n");
}

const wurdaDir = resolveWurdaDir();
const noticesData = buildNoticesData(wurdaDir);

const mdPath = path.join(rootDir, "THIRD_PARTY_NOTICES.md");
const jsonPath = path.join(rootDir, "src/generated/notices.json");

const expectedMd = renderMarkdown(noticesData);
const expectedJson = JSON.stringify(noticesData, null, 2) + "\n";

if (checkOnly) {
  const actualMd = fs.existsSync(mdPath) ? fs.readFileSync(mdPath, "utf8") : null;
  const actualJson = fs.existsSync(jsonPath) ? fs.readFileSync(jsonPath, "utf8") : null;
  const stale = [];
  if (actualMd !== expectedMd) stale.push("THIRD_PARTY_NOTICES.md");
  if (actualJson !== expectedJson) stale.push("src/generated/notices.json");
  if (stale.length > 0) {
    console.error(`Generated notices are out of date: ${stale.join(", ")}`);
    console.error("Run `npm run generate-notices` and commit the updated files.");
    process.exit(1);
  }
  console.log(
    `Notices up to date (${noticesData.engines.entries.length} engines, ${noticesData.rustCrates.entries.length} Rust crates, ${noticesData.npmPackages.entries.length} npm packages).`,
  );
} else {
  fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
  fs.writeFileSync(mdPath, expectedMd);
  fs.writeFileSync(jsonPath, expectedJson);
  console.log(
    `Generated THIRD_PARTY_NOTICES.md and src/generated/notices.json (${noticesData.engines.entries.length} engines, ${noticesData.rustCrates.entries.length} Rust crates, ${noticesData.npmPackages.entries.length} npm packages, ${(Buffer.byteLength(expectedJson) / 1024).toFixed(1)} KB JSON).`,
  );
}
