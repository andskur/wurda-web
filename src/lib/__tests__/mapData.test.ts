import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  loadMapMeta,
  loadMapOutline,
  loadMapPoints,
  resetMapDataForTests,
} from "../mapData";

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  resetMapDataForTests();
});

describe("mapData caching and versioning", () => {
  it("loads meta.json with cache: no-cache", async () => {
    const fetchImpl = vi.fn(async () =>
      json({ format_version: 1, version: "2026.12.30-1", count: 5 }),
    );
    const meta = await loadMapMeta(fetchImpl as typeof fetch);
    expect(meta?.version).toBe("2026.12.30-1");
    expect(fetchImpl).toHaveBeenCalledWith("/map/meta.json", { cache: "no-cache" });
  });

  it("versions points.json and outline.json from meta.json", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/map/meta.json") {
        return json({
          format_version: 1,
          version: "2026.12.30-1",
          count: 1,
          outline_sha256: "abc123def456",
        });
      }
      if (url === "/map/points.json?v=2026.12.30-1") {
        return json({
          format_version: 1,
          version: "2026.12.30-1",
          points: { "u-1": [59.33, 18.06, 0] },
        });
      }
      if (url === "/map/outline.json?v=abc123def456") {
        return json({
          format_version: 1,
          projection: { p1: 50, p2: 62, p0: 56, l0: 4, k: 6000 },
          scale: 1,
          bounds: [0, 0, 10, 10],
          land: [],
          lakes: [],
        });
      }
      return new Response("not found", { status: 404 });
    });

    const [pts, outline] = await Promise.all([
      loadMapPoints(fetchImpl as typeof fetch),
      loadMapOutline(fetchImpl as typeof fetch),
    ]);
    expect(pts?.version).toBe("2026.12.30-1");
    expect(outline?.format_version).toBe(1);
    const urls = fetchImpl.mock.calls.map((c) => String(c[0]));
    expect(urls).toContain("/map/meta.json");
    expect(urls).toContain("/map/points.json?v=2026.12.30-1");
    expect(urls).toContain("/map/outline.json?v=abc123def456");
    expect(urls).not.toContain("/map/points.json");
    expect(urls).not.toContain("/map/outline.json");
  });

  it("falls back to meta.version for outline.json when outline_sha256 is absent", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/map/meta.json") {
        return json({ format_version: 1, version: "2026.12.30-2", count: 1 });
      }
      if (url === "/map/outline.json?v=2026.12.30-2") {
        return json({
          format_version: 1,
          projection: { p1: 50, p2: 62, p0: 56, l0: 4, k: 6000 },
          scale: 1,
          bounds: [0, 0, 10, 10],
          land: [],
          lakes: [],
        });
      }
      return new Response("not found", { status: 404 });
    });

    const outline = await loadMapOutline(fetchImpl as typeof fetch);
    expect(outline?.format_version).toBe(1);
    expect(fetchImpl).toHaveBeenCalledWith("/map/outline.json?v=2026.12.30-2");
  });

  it("uses the new points.json query string after meta.json updates", async () => {
    let version = "2026.12.29-2";
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/map/meta.json") {
        return json({ format_version: 1, version, count: 1 });
      }
      if (url.startsWith("/map/points.json?v=")) {
        return json({
          format_version: 1,
          version: url.split("?v=")[1],
          points: { "u-1": [59.33, 18.06, 0] },
        });
      }
      return new Response("not found", { status: 404 });
    });

    const first = await loadMapPoints(fetchImpl as typeof fetch);
    expect(first?.version).toBe("2026.12.29-2");

    resetMapDataForTests();
    version = "2026.12.30-1";
    const second = await loadMapPoints(fetchImpl as typeof fetch);
    expect(second?.version).toBe("2026.12.30-1");
    const urls = fetchImpl.mock.calls.map((c) => String(c[0]));
    expect(urls).toContain("/map/points.json?v=2026.12.29-2");
    expect(urls).toContain("/map/points.json?v=2026.12.30-1");
  });
});
