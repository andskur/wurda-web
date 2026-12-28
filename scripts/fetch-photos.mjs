#!/usr/bin/env node
// Installs the inscription photo collection into gitignored public/photos/.
//
//   npm run fetch-photos                    the release pinned in wurda.config.json
//   npm run fetch-photos -- --from FOLDER   a collection built on this machine
//
// The pinned archive is checked against its SHA-256 in wurda.config.json, and
// every picture against the collection's own index. Nothing is installed when a
// check fails. Without a pinned release the app is built without photos.

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(rootDir, "public/photos");
const FORMAT_VERSION = 1;
const PHOTO_FILE = /^[a-z0-9-]+\.webp$/;
const THUMB_FILE = /^thumbs\/[a-z0-9-]+\.webp$/;
const REMOTE_PHOTO = /^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\/[^?#\s"<>]+$/;

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

async function downloadPinned(release, workDir) {
  const url = `${release.baseUrl}/${release.archive}`;
  console.log(`Downloading ${release.archive}...`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`Failed downloading ${url}: HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (sha256(bytes) !== release.sha256) {
    throw new Error(`${release.archive} does not match the SHA-256 in wurda.config.json.`);
  }
  const archive = path.join(workDir, "photos.tar");
  const folder = path.join(workDir, "photos");
  fs.writeFileSync(archive, bytes);
  fs.mkdirSync(folder);
  execFileSync("tar", ["-xf", archive, "-C", folder]);
  return folder;
}

export function installPhotos(fromDir, targetDir = outDir) {
  const index = JSON.parse(fs.readFileSync(path.join(fromDir, "photos.json"), "utf8"));
  if (index.format_version !== FORMAT_VERSION) {
    throw new Error(`Photo collection format ${index.format_version} is not supported.`);
  }
  const tmpDir = `${targetDir}.tmp.${process.pid}`;
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(tmpDir, "thumbs"), { recursive: true });
  try {
    const shards = {};
    const withPhoto = [];
    const withThumb = [];
    let count = 0;
    let thumbCount = 0;
    let remote = 0;
    for (const [id, entry] of Object.entries(index.inscriptions)) {
      const photos = entry.photos.map(({ sha256: expected, bytes, ...photo }) => {
        if (photo.file === null) {
          if (!REMOTE_PHOTO.test(photo.remote_url)) throw new Error(`Bad photo address: ${photo.remote_url}`);
          remote += 1;
          return photo;
        }
        if (!PHOTO_FILE.test(photo.file)) throw new Error(`Bad photo file name: ${photo.file}`);
        const data = fs.readFileSync(path.join(fromDir, photo.file));
        if (data.length !== bytes || sha256(data) !== expected) throw new Error(`${photo.file} does not match its size and SHA-256.`);
        fs.writeFileSync(path.join(tmpDir, photo.file), data);
        count += 1;
        return photo;
      });
      if (entry.thumb !== null && entry.thumb !== undefined) {
        const expectedThumbPath = `thumbs/${id}.webp`;
        if (
          typeof entry.thumb.file !== "string" ||
          !THUMB_FILE.test(entry.thumb.file) ||
          entry.thumb.file !== expectedThumbPath
        ) {
          throw new Error(`Bad thumbnail file name: ${entry.thumb.file}`);
        }
        if (typeof entry.thumb.bytes !== "number" || typeof entry.thumb.sha256 !== "string") {
          throw new Error(`Missing size or SHA-256 for thumbnail: ${entry.thumb.file}`);
        }
        const thumbData = fs.readFileSync(path.join(fromDir, entry.thumb.file));
        if (thumbData.length !== entry.thumb.bytes || sha256(thumbData) !== entry.thumb.sha256) {
          throw new Error(`${entry.thumb.file} does not match its size and SHA-256.`);
        }
        fs.writeFileSync(path.join(tmpDir, entry.thumb.file), thumbData);
        withThumb.push(id);
        thumbCount += 1;
      }
      if (photos.length > 0) {
        withPhoto.push(id);
      }
      (shards[id.split("-", 1)[0]] ??= {})[id] = {
        signum: entry.signum,
        photos,
        link: entry.link ?? null,
      };
    }
    for (const [name, entries] of Object.entries(shards)) {
      fs.writeFileSync(path.join(tmpDir, `index-${name}.json`), JSON.stringify(entries));
    }
    withPhoto.sort();
    withThumb.sort();
    fs.writeFileSync(
      path.join(tmpDir, "list.json"),
      JSON.stringify({
        version: index.version,
        with_photo: withPhoto,
        with_thumb: withThumb,
      }),
    );
    fs.copyFileSync(path.join(fromDir, "CREDITS.md"), path.join(tmpDir, "CREDITS.md"));
    const meta = {
      version: index.version,
      counts: index.counts,
      shards: Object.keys(shards).sort(),
    };
    fs.writeFileSync(path.join(tmpDir, "index.json"), JSON.stringify(meta));
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.renameSync(tmpDir, targetDir);
    console.log(
      `Checked and installed ${count} photos and ${thumbCount} thumbnails (${index.version}) into public/photos/; ${remote} more load from Wikimedia.`,
    );
    return { count, thumbCount, remote, withPhoto, withThumb };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const isMain =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const args = process.argv.slice(2);
  if (args.length > 0 && (args[0] !== "--from" || args.length !== 2)) {
    console.error("Usage: node scripts/fetch-photos.mjs [--from FOLDER]");
    process.exit(2);
  }
  const { photosRelease } = JSON.parse(
    fs.readFileSync(path.join(rootDir, "wurda.config.json"), "utf8"),
  );
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "wurda-photos-"));
  try {
    if (args.length === 2) {
      installPhotos(path.resolve(args[1]));
    } else if (photosRelease) {
      installPhotos(await downloadPinned(photosRelease, workDir));
    } else {
      console.log("No photosRelease in wurda.config.json; the app will have no inscription photos.");
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
