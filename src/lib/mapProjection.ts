// Lambert conformal conic projection matching scripts/build-map-outline.py
// and wurda-site/tools/build-map.py (50 and 62 degrees north, origin 56 N, 11 E).

export interface MapProjectionParams {
  p1: number;
  p2: number;
  p0: number;
  l0: number;
  k: number;
}

export const DEFAULT_PROJECTION: MapProjectionParams = {
  p1: 50,
  p2: 62,
  p0: 56,
  l0: 11,
  k: 6000,
};

const DEG = Math.PI / 180;

function _t(latRad: number): number {
  return Math.tan(Math.PI / 4 + latRad / 2);
}

const P1 = DEFAULT_PROJECTION.p1 * DEG;
const P2 = DEFAULT_PROJECTION.p2 * DEG;
const P0 = DEFAULT_PROJECTION.p0 * DEG;
const L0 = DEFAULT_PROJECTION.l0 * DEG;
const K = DEFAULT_PROJECTION.k;
const N = Math.log(Math.cos(P1) / Math.cos(P2)) / Math.log(_t(P2) / _t(P1));
const F = (Math.cos(P1) * Math.pow(_t(P1), N)) / N;
const RHO0 = F / Math.pow(_t(P0), N);

export interface MapPointXY {
  x: number;
  y: number;
}

export interface MapBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function projectLonLat(lon: number, lat: number): MapPointXY {
  const clampedLat = Math.max(-85, Math.min(85, lat));
  const r = F / Math.pow(_t(clampedLat * DEG), N);
  const a = N * (lon * DEG - L0);
  return {
    x: r * Math.sin(a) * K,
    y: (r * Math.cos(a) - RHO0) * K,
  };
}

export function unprojectXY(x: number, y: number): { lon: number; lat: number } {
  const sx = x / K;
  const sy = RHO0 + y / K;
  const r = Math.hypot(sx, sy);
  const theta = Math.atan2(sx, sy);
  const latRad = 2 * Math.atan(Math.pow(F / Math.max(r, 1e-12), 1 / N)) - Math.PI / 2;
  const lonRad = L0 + theta / N;
  return {
    lon: lonRad / DEG,
    lat: latRad / DEG,
  };
}

export interface CameraState {
  /** Map-space center X. */
  cx: number;
  /** Map-space center Y (north is negative). */
  cy: number;
  /** CSS pixels per map unit. */
  zoom: number;
}

export function mapToScreen(
  x: number,
  y: number,
  camera: CameraState,
  width: number,
  height: number,
): MapPointXY {
  return {
    x: width / 2 + (x - camera.cx) * camera.zoom,
    y: height / 2 + (y - camera.cy) * camera.zoom,
  };
}

export function screenToMap(
  sx: number,
  sy: number,
  camera: CameraState,
  width: number,
  height: number,
): MapPointXY {
  return {
    x: camera.cx + (sx - width / 2) / camera.zoom,
    y: camera.cy + (sy - height / 2) / camera.zoom,
  };
}

export function computeBounds(points: readonly MapPointXY[]): MapBounds | null {
  if (points.length === 0) return null;
  let minX = points[0].x;
  let maxX = points[0].x;
  let minY = points[0].y;
  let maxY = points[0].y;
  for (let i = 1; i < points.length; i += 1) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

/** Fit bounds into a viewport, with minimum span so 1 to 3 finds show their region. */
export function fitBoundsToCamera(
  bounds: MapBounds,
  width: number,
  height: number,
  options: { paddingPx?: number; minSpan?: number; maxZoom?: number; minZoom?: number } = {},
): CameraState {
  const paddingPx = options.paddingPx ?? 36;
  const minSpan = options.minSpan ?? 260;
  const maxZoom = options.maxZoom ?? 24;
  const minZoom = options.minZoom ?? 0.08;

  const availW = Math.max(40, width - paddingPx * 2);
  const availH = Math.max(40, height - paddingPx * 2);
  const spanX = Math.max(minSpan, bounds.maxX - bounds.minX);
  const spanY = Math.max(minSpan, bounds.maxY - bounds.minY);
  const zoom = Math.max(minZoom, Math.min(maxZoom, Math.min(availW / spanX, availH / spanY)));

  return {
    cx: (bounds.minX + bounds.maxX) / 2,
    cy: (bounds.minY + bounds.maxY) / 2,
    zoom,
  };
}

export function visibleMapBounds(
  camera: CameraState,
  width: number,
  height: number,
  marginPx = 0,
): MapBounds {
  const halfW = (width / 2 + marginPx) / camera.zoom;
  const halfH = (height / 2 + marginPx) / camera.zoom;
  return {
    minX: camera.cx - halfW,
    maxX: camera.cx + halfW,
    minY: camera.cy - halfH,
    maxY: camera.cy + halfH,
  };
}

/**
 * Clamp camera zoom and center so the viewport stays inside the outline bounds
 * and never reveals empty sea past a clipped coastline edge.
 */
export function clampCameraToBounds(
  camera: CameraState,
  bounds: MapBounds,
  width: number,
  height: number,
  options: { minZoom?: number; maxZoom?: number } = {},
): CameraState {
  if (width <= 0 || height <= 0) return camera;
  const boundsW = bounds.maxX - bounds.minX;
  const boundsH = bounds.maxY - bounds.minY;
  if (boundsW <= 0 || boundsH <= 0) return camera;

  const baseMinZoom = options.minZoom ?? 0.08;
  const maxZoom = options.maxZoom ?? 24;
  const fitMinZoom = Math.max(width / boundsW, height / boundsH);
  const effectiveMinZoom = Math.min(maxZoom, Math.max(baseMinZoom, fitMinZoom));
  const zoom = Math.max(effectiveMinZoom, Math.min(maxZoom, camera.zoom));

  const halfW = width / (2 * zoom);
  const halfH = height / (2 * zoom);
  const minCx = bounds.minX + halfW;
  const maxCx = bounds.maxX - halfW;
  const minCy = bounds.minY + halfH;
  const maxCy = bounds.maxY - halfH;

  const cx =
    minCx > maxCx ? (bounds.minX + bounds.maxX) / 2 : Math.max(minCx, Math.min(maxCx, camera.cx));
  const cy =
    minCy > maxCy ? (bounds.minY + bounds.maxY) / 2 : Math.max(minCy, Math.min(maxCy, camera.cy));

  return { cx, cy, zoom };
}

/** Default starting camera bounds covering Scandinavia, British Isles, and Northern Europe. */
export const DEFAULT_NORDIC_BOUNDS: MapBounds = (() => {
  const nw = projectLonLat(-12, 69);
  const se = projectLonLat(28, 49);
  return {
    minX: Math.min(nw.x, se.x),
    maxX: Math.max(nw.x, se.x),
    minY: Math.min(nw.y, se.y),
    maxY: Math.max(nw.y, se.y),
  };
})();

/** Whole map bounds from Greenland through the Black Sea and Greece (including Piraeus). */
export const WHOLE_MAP_BOUNDS: MapBounds = (() => {
  const pts = [
    projectLonLat(-57, 74.5),
    projectLonLat(-52, 59.5),
    projectLonLat(11, 36.8),
    projectLonLat(23.6433, 37.9446),
    projectLonLat(34, 37.5),
    projectLonLat(35, 65),
  ];
  return computeBounds(pts)!;
})();
