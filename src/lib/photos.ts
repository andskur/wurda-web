export interface InscriptionPhoto {
  /** Null for a picture that is loaded from `remote_url` instead. */
  file: string | null;
  remote_url: string | null;
  width: number;
  height: number;
  kind: "photo" | "drawing" | "copy";
  caption: string | null;
  creator: string | null;
  institution: string | null;
  licence: string;
  licence_url: string;
  source_name: string;
  source_url: string;
  changes: string;
  also_shows: string[];
}

export interface InscriptionPhotoEntry {
  signum: string;
  photos: InscriptionPhoto[];
  link: { label: string; url: string } | null;
}

export interface PhotoIndexMeta {
  version: string;
  counts: { photos: number; inscriptions_with_photos: number; links: number };
  shards: string[];
}

export interface PhotoListIndex {
  version: string;
  with_photo: string[];
  with_thumb: string[];
}

export interface PhotoListSets {
  version: string;
  withPhoto: ReadonlySet<string>;
  withThumb: ReadonlySet<string>;
}

type Shard = Record<string, InscriptionPhotoEntry>;

const PHOTO_FILE = /^[a-z0-9-]+\.webp$/;
const INSCRIPTION_ID = /^[a-z0-9-]+$/;
// The content security policy in vite.config.ts allows pictures from these hosts only.
const REMOTE_PHOTO = /^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\/[^?#\s"<>]+$/;

/** The index is split by the first part of the inscription ID: "u-164" is in "u". */
export function photoShard(inscriptionId: string): string {
  return inscriptionId.split("-", 1)[0];
}

export function thumbSrc(inscriptionId: string, version?: string): string | null {
  if (!INSCRIPTION_ID.test(inscriptionId)) return null;
  const suffix = version && version !== "none" ? `?v=${encodeURIComponent(version)}` : "";
  return `/photos/thumbs/${inscriptionId}.webp${suffix}`;
}

export function photoSrc(photo: InscriptionPhoto, version?: string): string | null {
  if (photo.file !== null) {
    if (!PHOTO_FILE.test(photo.file)) return null;
    const suffix = version && version !== "none" ? `?v=${encodeURIComponent(version)}` : "";
    return `/photos/${photo.file}${suffix}`;
  }
  return photo.remote_url && REMOTE_PHOTO.test(photo.remote_url) ? photo.remote_url : null;
}

export function safeHttpsUrl(url: string): string | null {
  return /^https:\/\//i.test(url) ? url : null;
}

/** "Photo: A. Photographer, Nationalmuseet" or, with nobody named, the source collection. */
export function photoCredit(photo: InscriptionPhoto): string {
  const label = photo.kind === "drawing" ? "Drawing" : "Photo";
  const names = [photo.creator, photo.institution].filter(Boolean).join(", ");
  return `${label}: ${names || photo.source_name}`;
}

export function photoAlt(signum: string, photo: InscriptionPhoto): string {
  if (photo.kind === "drawing") return `Drawing of ${signum}`;
  if (photo.kind === "copy") return `Photo of a modern copy of ${signum}`;
  return `Photo of ${signum}`;
}

async function fetchJson<T>(
  url: string,
  fetchImpl: typeof fetch,
  init?: RequestInit,
): Promise<T | null> {
  const res = init ? await fetchImpl(url, init) : await fetchImpl(url);
  // A missing file can come back as the app's own HTML page with status 200.
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) return null;
  return (await res.json()) as T;
}

export function createPhotoLoader(fetchImpl: typeof fetch) {
  let meta: Promise<PhotoIndexMeta | null> | null = null;
  let metaValue: PhotoIndexMeta | null | undefined = undefined;
  let list: Promise<PhotoListSets | null> | null = null;
  const shards = new Map<string, Promise<Shard | null>>();
  const shardValues = new Map<string, Shard | null>();

  function loadMeta(): Promise<PhotoIndexMeta | null> {
    meta ??= fetchJson<PhotoIndexMeta>("/photos/index.json", fetchImpl, { cache: "no-cache" })
      .then((resolved) => {
        metaValue = resolved;
        return resolved;
      })
      .catch(() => {
        meta = null;
        return null;
      });
    return meta;
  }

  function peekMeta(): PhotoIndexMeta | null | undefined {
    return metaValue;
  }

  function loadList(): Promise<PhotoListSets | null> {
    list ??= fetchJson<PhotoListIndex>("/photos/list.json", fetchImpl, { cache: "no-cache" })
      .then((raw) => {
        if (!raw || !Array.isArray(raw.with_photo) || !Array.isArray(raw.with_thumb)) {
          return null;
        }
        return {
          version: typeof raw.version === "string" ? raw.version : "",
          withPhoto: new Set(raw.with_photo),
          withThumb: new Set(raw.with_thumb),
        };
      })
      .catch(() => {
        list = null;
        return null;
      });
    return list;
  }

  async function loadEntry(inscriptionId: string): Promise<InscriptionPhotoEntry | null> {
    const index = await loadMeta();
    const name = photoShard(inscriptionId);
    if (!index?.shards.includes(name)) return null;
    let shard = shards.get(name);
    if (!shard) {
      shard = fetchJson<Shard>(
        `/photos/index-${name}.json?v=${encodeURIComponent(index.version)}`,
        fetchImpl,
      )
        .then((resolved) => {
          shardValues.set(name, resolved);
          return resolved;
        })
        .catch(() => {
          shards.delete(name);
          return null;
        });
      shards.set(name, shard);
    }
    const entries = await shard;
    return entries && Object.hasOwn(entries, inscriptionId) ? entries[inscriptionId] : null;
  }

  function peekEntry(
    inscriptionId: string,
  ): { hit: true; entry: InscriptionPhotoEntry | null; version?: string } | { hit: false } {
    if (metaValue === undefined) return { hit: false };
    if (metaValue === null) return { hit: true, entry: null };
    const name = photoShard(inscriptionId);
    if (!metaValue.shards.includes(name)) {
      return { hit: true, entry: null, version: metaValue.version };
    }
    if (!shardValues.has(name)) return { hit: false };
    const entries = shardValues.get(name) ?? null;
    return {
      hit: true,
      entry: entries && Object.hasOwn(entries, inscriptionId) ? entries[inscriptionId] : null,
      version: metaValue.version,
    };
  }

  return { loadMeta, loadList, loadEntry, peekMeta, peekEntry };
}

export const photoLoader = createPhotoLoader((...args) => fetch(...args));
