import { describe, expect, it, vi } from "vitest";

import {
  createPhotoLoader,
  photoAlt,
  photoCredit,
  photoShard,
  photoSrc,
  thumbSrc,
  type InscriptionPhoto,
} from "../photos";

const PHOTO: InscriptionPhoto = {
  file: "dr-207-1.webp",
  remote_url: null,
  width: 1200,
  height: 800,
  kind: "photo",
  caption: null,
  creator: "A. Photographer",
  institution: "Nationalmuseet",
  licence: "CC BY-SA 4.0",
  licence_url: "https://creativecommons.org/licenses/by-sa/4.0/",
  source_name: "National Museum of Denmark (Nationalmuseet)",
  source_url: "https://samlinger.natmus.dk/do/asset/4148",
  changes: "resized",
  also_shows: [],
};
const ENTRY = { signum: "DR 207", photos: [PHOTO], link: null };
const META = {
  version: "2026.12.25-1",
  counts: { photos: 1, inscriptions_with_photos: 1, links: 0 },
  shards: ["dr"],
};

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
}

function server(files: Record<string, unknown>) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const path = String(input).split("?")[0];
    return path in files
      ? json(files[path])
      : new Response("<!doctype html>", { headers: { "content-type": "text/html" } });
  });
}

describe("photo helpers", () => {
  it("shards by the first part of the ID", () => {
    expect(photoShard("u-fv1912-8")).toBe("u");
    expect(photoShard("dr-207")).toBe("dr");
  });

  it("refuses file names that could leave the photo folder and versions local files", () => {
    expect(photoSrc(PHOTO)).toBe("/photos/dr-207-1.webp");
    expect(photoSrc(PHOTO, "2026.12.28-2")).toBe("/photos/dr-207-1.webp?v=2026.12.28-2");
    expect(photoSrc(PHOTO, "none")).toBe("/photos/dr-207-1.webp");
    expect(photoSrc({ ...PHOTO, file: "../packs/x.webp" })).toBeNull();
    expect(photoSrc({ ...PHOTO, file: "https://example.org/x.webp" })).toBeNull();
  });

  it("loads uncopied pictures from Wikimedia only", () => {
    const url = "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/X.jpg/960px-X.jpg";
    expect(photoSrc({ ...PHOTO, file: null, remote_url: url })).toBe(url);
    expect(photoSrc({ ...PHOTO, file: null, remote_url: url }, "2026.12.28-2")).toBe(url);
    expect(photoSrc({ ...PHOTO, file: null, remote_url: "https://example.org/x.jpg" })).toBeNull();
    expect(photoSrc({ ...PHOTO, file: null, remote_url: null })).toBeNull();
  });

  it("credits the photographer, or the source when nobody is named", () => {
    expect(photoCredit(PHOTO)).toBe("Photo: A. Photographer, Nationalmuseet");
    expect(photoCredit({ ...PHOTO, kind: "drawing", creator: null, institution: null })).toBe(
      "Drawing: National Museum of Denmark (Nationalmuseet)",
    );
  });

  it("says in the alt text when the picture is a drawing or a copy", () => {
    expect(photoAlt("DR 12", { ...PHOTO, kind: "copy" })).toBe("Photo of a modern copy of DR 12");
    expect(photoAlt("DR 12", { ...PHOTO, kind: "drawing" })).toBe("Drawing of DR 12");
  });
});

describe("createPhotoLoader", () => {
  it("loads each index file once", async () => {
    const fetchImpl = server({
      "/photos/index.json": META,
      "/photos/index-dr.json": { "dr-207": ENTRY },
    });
    const loader = createPhotoLoader(fetchImpl as typeof fetch);
    expect(await loader.loadEntry("dr-207")).toEqual(ENTRY);
    expect(await loader.loadEntry("dr-208")).toBeNull();
    expect(await loader.loadEntry("dr-constructor")).toBeNull();
    expect(await loader.loadEntry("u-164")).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl).toHaveBeenNthCalledWith(1, "/photos/index.json", { cache: "no-cache" });
  });

  it("returns nothing when the site was built without photos", async () => {
    const loader = createPhotoLoader(server({}) as typeof fetch);
    expect(await loader.loadMeta()).toBeNull();
    expect(await loader.loadEntry("dr-207")).toBeNull();
  });

  it("builds safe thumbnail paths only for valid inscription ids", () => {
    expect(thumbSrc("dr-207")).toBe("/photos/thumbs/dr-207.webp");
    expect(thumbSrc("dr-207", "2026.12.28-2")).toBe("/photos/thumbs/dr-207.webp?v=2026.12.28-2");
    expect(thumbSrc("dr-207", "none")).toBe("/photos/thumbs/dr-207.webp");
    expect(thumbSrc("../dr-207")).toBeNull();
    expect(thumbSrc("DR 207")).toBeNull();
  });

  it("loads the compact photo list once without touching shards", async () => {
    const fetchImpl = server({
      "/photos/list.json": {
        version: "2026.12.28-2",
        with_photo: ["dr-207", "u-933"],
        with_thumb: ["dr-207"],
      },
    });
    const loader = createPhotoLoader(fetchImpl as typeof fetch);
    const first = await loader.loadList();
    const second = await loader.loadList();
    expect(first).toBe(second);
    expect(first?.version).toBe("2026.12.28-2");
    expect(first?.withPhoto.has("u-933")).toBe(true);
    expect(first?.withThumb.has("u-933")).toBe(false);
    expect(first?.withThumb.has("dr-207")).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith("/photos/list.json", { cache: "no-cache" });
  });

  it("returns null for a missing photo list and retries after a network error", async () => {
    const missing = createPhotoLoader(server({}) as typeof fetch);
    expect(await missing.loadList()).toBeNull();

    const files = server({
      "/photos/list.json": {
        version: "2026.12.28-2",
        with_photo: ["dr-207"],
        with_thumb: ["dr-207"],
      },
    });
    const fetchImpl = vi.fn(files).mockRejectedValueOnce(new TypeError("offline"));
    const loader = createPhotoLoader(fetchImpl as typeof fetch);
    expect(await loader.loadList()).toBeNull();
    expect((await loader.loadList())?.withPhoto.has("dr-207")).toBe(true);
  });

  it("tries again after a network failure", async () => {
    const files = server({
      "/photos/index.json": META,
      "/photos/index-dr.json": { "dr-207": ENTRY },
    });
    const fetchImpl = vi.fn(files).mockRejectedValueOnce(new TypeError("offline"));
    const loader = createPhotoLoader(fetchImpl as typeof fetch);
    expect(await loader.loadEntry("dr-207")).toBeNull();
    expect(await loader.loadEntry("dr-207")).toEqual(ENTRY);
  });
});
