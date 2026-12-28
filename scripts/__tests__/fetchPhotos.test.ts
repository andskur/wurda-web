import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { installPhotos } from "../fetch-photos.mjs";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function sha256(bytes: Buffer): string {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function writeSource(
  dir: string,
  inscriptions: Record<string, unknown>,
  files: Record<string, Buffer> = {},
): void {
  fs.mkdirSync(path.join(dir, "thumbs"), { recursive: true });
  for (const [rel, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), data);
  }
  fs.writeFileSync(path.join(dir, "CREDITS.md"), "# Credits\n", "utf8");
  fs.writeFileSync(
    path.join(dir, "photos.json"),
    JSON.stringify({
      format_version: 1,
      version: "2026.12.28-2",
      counts: { photos: 2, inscriptions_with_photos: 2, links: 1 },
      inscriptions,
    }),
    "utf8",
  );
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("installPhotos", () => {
  it("installs verified thumbnails and writes list.json with copied and remote ids", () => {
    const src = makeTempDir("wurda-photos-src-");
    const dest = makeTempDir("wurda-photos-dest-");
    const photoBytes = Buffer.from("photo-bytes");
    const thumbBytes = Buffer.from("thumb-bytes");

    writeSource(
      src,
      {
        "dr-207": {
          signum: "DR 207",
          photos: [
            {
              file: "dr-207-1.webp",
              remote_url: null,
              bytes: photoBytes.length,
              sha256: sha256(photoBytes),
              width: 100,
              height: 80,
              kind: "photo",
            },
          ],
          thumb: {
            file: "thumbs/dr-207.webp",
            bytes: thumbBytes.length,
            sha256: sha256(thumbBytes),
          },
          link: null,
        },
        "u-933": {
          signum: "U 933",
          photos: [
            {
              file: null,
              remote_url:
                "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/U933.jpg/960px-U933.jpg",
              bytes: null,
              sha256: null,
              width: 960,
              height: 640,
              kind: "photo",
            },
          ],
          thumb: null,
          link: null,
        },
        "n-10": {
          signum: "N 10",
          photos: [],
          thumb: null,
          link: { label: "Museum", url: "https://example.org/n10" },
        },
      },
      {
        "dr-207-1.webp": photoBytes,
        "thumbs/dr-207.webp": thumbBytes,
      },
    );

    const res = installPhotos(src, dest);
    expect(res.count).toBe(1);
    expect(res.thumbCount).toBe(1);
    expect(res.remote).toBe(1);

    expect(fs.readFileSync(path.join(dest, "thumbs/dr-207.webp"))).toEqual(thumbBytes);
    const list = JSON.parse(fs.readFileSync(path.join(dest, "list.json"), "utf8"));
    expect(list).toEqual({
      version: "2026.12.28-2",
      with_photo: ["dr-207", "u-933"],
      with_thumb: ["dr-207"],
    });

    const drShard = JSON.parse(fs.readFileSync(path.join(dest, "index-dr.json"), "utf8"));
    expect(drShard["dr-207"]).not.toHaveProperty("thumb");
    expect(drShard["dr-207"].photos[0]).not.toHaveProperty("sha256");
    expect(drShard["dr-207"].photos[0]).not.toHaveProperty("bytes");
  });

  it("refuses any thumbnail path that is not thumbs/<id>.webp", () => {
    const src = makeTempDir("wurda-photos-badpath-src-");
    const dest = makeTempDir("wurda-photos-badpath-dest-");
    const thumbBytes = Buffer.from("thumb");

    for (const badPath of ["../escape.webp", "thumbs/other.webp", "dr-207.webp", "thumbs/dr-207.png"]) {
      writeSource(
        src,
        {
          "dr-207": {
            signum: "DR 207",
            photos: [],
            thumb: {
              file: badPath,
              bytes: thumbBytes.length,
              sha256: sha256(thumbBytes),
            },
            link: null,
          },
        },
        { "thumbs/dr-207.webp": thumbBytes },
      );
      expect(() => installPhotos(src, dest)).toThrow(/Bad thumbnail file name/);
    }
  });

  it("refuses a thumbnail whose size or SHA-256 does not match", () => {
    const src = makeTempDir("wurda-photos-badhash-src-");
    const dest = makeTempDir("wurda-photos-badhash-dest-");
    const thumbBytes = Buffer.from("thumb");

    writeSource(
      src,
      {
        "dr-207": {
          signum: "DR 207",
          photos: [],
          thumb: {
            file: "thumbs/dr-207.webp",
            bytes: thumbBytes.length,
            sha256: "0".repeat(64),
          },
          link: null,
        },
      },
      { "thumbs/dr-207.webp": thumbBytes },
    );
    expect(() => installPhotos(src, dest)).toThrow(/does not match its size and SHA-256/);
  });
});
