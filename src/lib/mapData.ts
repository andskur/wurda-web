import type { InscriptionSummary } from "../wasm/pkg/web/types";
import { projectLonLat, type MapBounds } from "./mapProjection";

export type PointOrigin = 0 | 2 | 3;

export interface MapSourceMeta {
  origin: PointOrigin;
  name: string;
  url: string;
  licence: string;
  note?: string;
}

export interface MapPointsFile {
  format_version: number;
  version: string;
  licence?: string;
  sources?: MapSourceMeta[];
  points: Record<string, [number, number, PointOrigin]>;
}

export interface MapMetaFile {
  format_version: number;
  version: string;
  count: number;
  outline_sha256?: string;
}

export interface MapOutlineFile {
  format_version: number;
  projection: { p1: number; p2: number; p0: number; l0: number; k: number };
  scale: number;
  bounds: [number, number, number, number];
  land: number[][];
  lakes: number[][];
}

export interface ResolvedInscriptionPoint {
  lat: number;
  lon: number;
  x: number;
  y: number;
  /** 0 = official / RuneS, 2 = placed by village or parish, 3 = placed by town or site */
  origin: PointOrigin;
}

let cachedMeta: Promise<MapMetaFile | null> | null = null;
let cachedMetaValue: MapMetaFile | null | undefined = undefined;
let cachedPoints: Promise<MapPointsFile | null> | null = null;
let cachedOutline: Promise<MapOutlineFile | null> | null = null;

export function peekMapMeta(): MapMetaFile | null | undefined {
  return cachedMetaValue;
}

async function fetchJson<T>(
  url: string,
  fetchImpl: typeof fetch,
  init?: RequestInit,
): Promise<T | null> {
  const res = init ? await fetchImpl(url, init) : await fetchImpl(url);
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) {
    return null;
  }
  return (await res.json()) as T;
}

export function loadMapMeta(fetchImpl: typeof fetch = fetch): Promise<MapMetaFile | null> {
  cachedMeta ??= fetchJson<MapMetaFile>("/map/meta.json", fetchImpl, { cache: "no-cache" })
    .then((meta) => {
      if (!meta || meta.format_version !== 1 || typeof meta.count !== "number") {
        cachedMeta = null;
        cachedMetaValue = null;
        return null;
      }
      cachedMetaValue = meta;
      return meta;
    })
    .catch(() => {
      cachedMeta = null;
      return null;
    });
  return cachedMeta;
}

export function loadMapPoints(fetchImpl: typeof fetch = fetch): Promise<MapPointsFile | null> {
  cachedPoints ??= loadMapMeta(fetchImpl)
    .then((meta) => {
      if (!meta || meta.count <= 0) {
        cachedPoints = null;
        return null;
      }
      const url = meta.version
        ? `/map/points.json?v=${encodeURIComponent(meta.version)}`
        : "/map/points.json";
      return fetchJson<MapPointsFile>(url, fetchImpl);
    })
    .then((data) => {
      if (!data || data.format_version !== 1 || !data.points) {
        cachedPoints = null;
        return null;
      }
      return data;
    })
    .catch(() => {
      cachedPoints = null;
      return null;
    });
  return cachedPoints;
}

export function loadMapOutline(fetchImpl: typeof fetch = fetch): Promise<MapOutlineFile | null> {
  cachedOutline ??= loadMapMeta(fetchImpl)
    .then((meta) => {
      const ver = meta?.outline_sha256 || meta?.version || "";
      const url = ver ? `/map/outline.json?v=${encodeURIComponent(ver)}` : "/map/outline.json";
      return fetchJson<MapOutlineFile>(url, fetchImpl);
    })
    .then((data) => {
      if (!data || data.format_version !== 1 || !Array.isArray(data.land)) {
        cachedOutline = null;
        return null;
      }
      return data;
    })
    .catch(() => {
      cachedOutline = null;
      return null;
    });
  return cachedOutline;
}

export function resetMapDataForTests(): void {
  cachedMeta = null;
  cachedMetaValue = undefined;
  cachedPoints = null;
  cachedOutline = null;
}

/** Decode delta-encoded integer coordinates into flat [x, y, x, y, ...] array. */
export function decodeRing(encoded: readonly number[], scale: number): Float32Array {
  const out = new Float32Array(encoded.length);
  if (encoded.length < 2) return out;
  let x = encoded[0];
  let y = encoded[1];
  out[0] = x / scale;
  out[1] = y / scale;
  for (let i = 2; i < encoded.length; i += 2) {
    x += encoded[i];
    y += encoded[i + 1];
    out[i] = x / scale;
    out[i + 1] = y / scale;
  }
  return out;
}

export function outlineBounds(outline: MapOutlineFile): MapBounds {
  const [minX, minY, maxX, maxY] = outline.bounds;
  return { minX, minY, maxX, maxY };
}

/**
 * Resolve a find-place point for an inscription.
 * Never returns a point for records marked `unknown_provenance`.
 * Prefers RuneS coordinates embedded in the record, then `points.json`.
 */
export function resolveInscriptionPoint(
  ins: Pick<InscriptionSummary, "id" | "find_place">,
  pointsData: MapPointsFile | null,
): ResolvedInscriptionPoint | null {
  if (ins.find_place.unknown_provenance) return null;
  const embedded = ins.find_place.coordinates;
  if (
    embedded &&
    typeof embedded.lat === "number" &&
    typeof embedded.lon === "number" &&
    Number.isFinite(embedded.lat) &&
    Number.isFinite(embedded.lon) &&
    (embedded.lat !== 0 || embedded.lon !== 0)
  ) {
    const xy = projectLonLat(embedded.lon, embedded.lat);
    return {
      lat: embedded.lat,
      lon: embedded.lon,
      x: xy.x,
      y: xy.y,
      origin: 0,
    };
  }
  const entry = pointsData?.points[ins.id];
  if (!entry) return null;
  const [lat, lon, origin] = entry;
  const xy = projectLonLat(lon, lat);
  return { lat, lon, x: xy.x, y: xy.y, origin };
}

export function formatPlaceLabel(ins: Pick<InscriptionSummary, "find_place">): string {
  const raw = ins.find_place.place || ins.find_place.parish || ins.find_place.municipality || "";
  if (!raw || raw.trim() === "?") return "Unnamed place";
  return raw
    .split(",")[0]
    .split(" (")[0]
    .replace(/\s+\d+$/, "")
    .trim();
}
