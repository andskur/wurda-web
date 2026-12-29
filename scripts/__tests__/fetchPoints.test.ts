import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// @ts-expect-error ESM script without declaration file
import { main as fetchPointsMain } from "../fetch-points.mjs";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wurda-points-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("fetch-points", () => {
  it("installs a valid local points.json and writes meta.json", async () => {
    const dir = makeTempDir();
    const src = path.join(dir, "points.json");
    const out = path.join(dir, "out");
    const payload = JSON.stringify({
      format_version: 1,
      version: "2026.12.29-1",
      points: {
        "u-1": [59.33, 18.06, 0],
        "n-kj91": [60.3016, 6.1691, 2],
        "n-288": [60.3975, 5.32333, 3],
      },
    });
    fs.writeFileSync(src, payload);
    await fetchPointsMain(["--from", src], { rootDir: dir, outDir: out });
    const meta = JSON.parse(fs.readFileSync(path.join(out, "meta.json"), "utf8"));
    expect(meta).toEqual({ format_version: 1, version: "2026.12.29-1", count: 3 });
    expect(fs.readFileSync(path.join(out, "points.json"), "utf8")).toBe(payload);
  });

  it("rejects deprecated origin 1 points", async () => {
    const dir = makeTempDir();
    const src = path.join(dir, "points.json");
    const out = path.join(dir, "out");
    fs.writeFileSync(
      src,
      JSON.stringify({
        format_version: 1,
        version: "2026.12.29-1",
        points: { "n-1": [60.39, 5.32, 1] },
      }),
    );
    await expect(fetchPointsMain(["--from", src], { rootDir: dir, outDir: out })).rejects.toThrow(
      /Bad origin code/,
    );
  });

  it("rejects mismatched checksum or size", async () => {
    const dir = makeTempDir();
    const out = path.join(dir, "out");
    const bytes = Buffer.from(
      JSON.stringify({
        format_version: 1,
        version: "2026.12.28-1",
        points: { "u-1": [59.33, 18.06, 0] },
      }),
    );
    fs.writeFileSync(
      path.join(dir, "wurda.config.json"),
      JSON.stringify({
        pointsRelease: {
          baseUrl: "https://example.test",
          file: "points.json",
          bytes: bytes.length,
          sha256: "0".repeat(64),
        },
      }),
    );
    const fakeFetch = async () => new Response(bytes, { status: 200 });
    await expect(fetchPointsMain([], { rootDir: dir, outDir: out, fetchImpl: fakeFetch })).rejects.toThrow(
      /SHA-256 mismatch/,
    );
    expect(fs.existsSync(path.join(out, "points.json"))).toBe(false);
  });

  it("accepts a matching pinned download and skips cleanly without config", async () => {
    const dir = makeTempDir();
    const out = path.join(dir, "out");
    fs.writeFileSync(path.join(dir, "wurda.config.json"), JSON.stringify({}));
    await fetchPointsMain([], { rootDir: dir, outDir: out });
    expect(fs.existsSync(path.join(out, "points.json"))).toBe(false);

    const bytes = Buffer.from(
      JSON.stringify({
        format_version: 1,
        version: "2026.12.28-1",
        points: { "dr-207": [55.3, 10.4, 0] },
      }),
    );
    const digest = crypto.createHash("sha256").update(bytes).digest("hex");
    fs.writeFileSync(
      path.join(dir, "wurda.config.json"),
      JSON.stringify({
        pointsRelease: {
          baseUrl: "https://example.test",
          file: "points.json",
          bytes: bytes.length,
          sha256: digest,
        },
      }),
    );
    const fakeFetch = async () => new Response(bytes, { status: 200 });
    await fetchPointsMain([], { rootDir: dir, outDir: out, fetchImpl: fakeFetch });
    const meta = JSON.parse(fs.readFileSync(path.join(out, "meta.json"), "utf8"));
    expect(meta.count).toBe(1);
  });
});
