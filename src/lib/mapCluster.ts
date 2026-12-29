import type { InscriptionSummary } from "../wasm/pkg/web/types";
import { ageForCollection, recordCorpus, type AgeId } from "./inscriptionsFilter";
import { formatPlaceLabel, type ResolvedInscriptionPoint } from "./mapData";
import { mapToScreen, projectLonLat, type CameraState } from "./mapProjection";

export interface MapSpot {
  key: string;
  lat: number;
  lon: number;
  x: number;
  y: number;
  placeLabel: string;
  activeIds: string[];
  earlierIds: string[];
  hasPlacedByHand: boolean;
  allPlacedByHand: boolean;
  hasPlacedBySite: boolean;
  allPlacedBySite: boolean;
}

export interface MapLabelItem {
  text: string;
  x: number;
  y: number;
  kind: "country" | "place";
  priority: number;
  width: number;
  height: number;
}

const AGE_RANK: Record<Exclude<AgeId, "all">, number> = {
  early: 0,
  "anglo-saxon": 1,
  viking: 2,
  medieval: 3,
};

export function ageRank(age: AgeId): number | null {
  if (age === "all") return null;
  return AGE_RANK[age];
}

export function isEarlierAge(ins: InscriptionSummary, selectedAge: AgeId): boolean {
  const targetRank = ageRank(selectedAge);
  if (targetRank === null) return false;
  const colAge = ageForCollection(recordCorpus(ins));
  if (!colAge) return false;
  return AGE_RANK[colAge] < targetRank;
}

export function spotKeyForCoords(lat: number, lon: number): string {
  return `${lat.toFixed(4)},${lon.toFixed(4)}`;
}

/** Group inscriptions sharing the same rounded coordinate into one spot. */
export function groupIntoSpots(
  activeInscriptions: readonly InscriptionSummary[],
  earlierInscriptions: readonly InscriptionSummary[],
  pointsById: ReadonlyMap<string, ResolvedInscriptionPoint>,
): MapSpot[] {
  const map = new Map<
    string,
    MapSpot & {
      _labelCounts: Map<string, number>;
      _handCount: number;
      _siteCount: number;
      _earlierHandCount: number;
      _earlierSiteCount: number;
    }
  >();

  const ensure = (ins: InscriptionSummary, pt: ResolvedInscriptionPoint) => {
    const key = spotKeyForCoords(pt.lat, pt.lon);
    let spot = map.get(key);
    if (!spot) {
      spot = {
        key,
        lat: pt.lat,
        lon: pt.lon,
        x: pt.x,
        y: pt.y,
        placeLabel: formatPlaceLabel(ins),
        activeIds: [],
        earlierIds: [],
        hasPlacedByHand: false,
        allPlacedByHand: false,
        hasPlacedBySite: false,
        allPlacedBySite: false,
        _labelCounts: new Map(),
        _handCount: 0,
        _siteCount: 0,
        _earlierHandCount: 0,
        _earlierSiteCount: 0,
      };
      map.set(key, spot);
    }
    return spot;
  };

  for (const ins of earlierInscriptions) {
    const pt = pointsById.get(ins.id);
    if (!pt) continue;
    const spot = ensure(ins, pt);
    spot.earlierIds.push(ins.id);
    if (pt.origin === 2) {
      spot._earlierHandCount += 1;
    } else if (pt.origin === 3) {
      spot._earlierSiteCount += 1;
    }
  }

  for (const ins of activeInscriptions) {
    const pt = pointsById.get(ins.id);
    if (!pt) continue;
    const spot = ensure(ins, pt);
    spot.activeIds.push(ins.id);
    if (pt.origin === 2) {
      spot.hasPlacedByHand = true;
      spot._handCount += 1;
    } else if (pt.origin === 3) {
      spot.hasPlacedBySite = true;
      spot._siteCount += 1;
    }
    const label = formatPlaceLabel(ins);
    if (label && label !== "Unnamed place") {
      spot._labelCounts.set(label, (spot._labelCounts.get(label) ?? 0) + 1);
    }
  }

  const result: MapSpot[] = [];
  for (const spot of map.values()) {
    let bestLabel = spot.placeLabel;
    let bestCount = -1;
    for (const [label, count] of spot._labelCounts) {
      if (count > bestCount) {
        bestCount = count;
        bestLabel = label;
      }
    }
    const hasActive = spot.activeIds.length > 0;
    const handCount = hasActive ? spot._handCount : spot._earlierHandCount;
    const siteCount = hasActive ? spot._siteCount : spot._earlierSiteCount;
    const denom = hasActive ? spot.activeIds.length : spot.earlierIds.length;
    result.push({
      key: spot.key,
      lat: spot.lat,
      lon: spot.lon,
      x: spot.x,
      y: spot.y,
      placeLabel: bestLabel,
      activeIds: spot.activeIds,
      earlierIds: spot.earlierIds,
      hasPlacedByHand: handCount > 0,
      allPlacedByHand: denom > 0 && handCount === denom,
      hasPlacedBySite: siteCount > 0,
      allPlacedBySite: denom > 0 && siteCount === denom,
    });
  }

  // Draw smaller active spots on top of large ones only after background earlier-only spots.
  result.sort((a, b) => {
    const aa = a.activeIds.length > 0 ? 1 : 0;
    const ba = b.activeIds.length > 0 ? 1 : 0;
    if (aa !== ba) return aa - ba;
    return b.activeIds.length - a.activeIds.length;
  });
  return result;
}

/** Spot radius in CSS pixels growing gently with find count. */
export function spotRadius(activeCount: number): number {
  if (activeCount <= 0) return 2.2;
  if (activeCount === 1) return 3.8;
  return Math.min(18, 3.4 + Math.sqrt(activeCount) * 1.15);
}

interface CountryAnchor {
  name: string;
  lon: number;
  lat: number;
  minZoom: number;
  maxZoom: number;
}

export const COUNTRY_LABELS: readonly CountryAnchor[] = [
  { name: "Norway", lon: 8.6, lat: 62.6, minZoom: 0.08, maxZoom: 1.5 },
  { name: "Sweden", lon: 15.8, lat: 62.1, minZoom: 0.08, maxZoom: 1.5 },
  { name: "Denmark", lon: 9.6, lat: 56.1, minZoom: 0.08, maxZoom: 1.8 },
  { name: "Iceland", lon: -19.0, lat: 64.9, minZoom: 0.08, maxZoom: 1.6 },
  { name: "Greenland", lon: -42.5, lat: 66.5, minZoom: 0.08, maxZoom: 0.9 },
  { name: "Britain", lon: -2.2, lat: 54.4, minZoom: 0.08, maxZoom: 1.5 },
  { name: "Ireland", lon: -8.0, lat: 53.3, minZoom: 0.08, maxZoom: 1.5 },
  { name: "Germany", lon: 10.6, lat: 51.3, minZoom: 0.08, maxZoom: 1.5 },
  { name: "Finland", lon: 25.5, lat: 62.6, minZoom: 0.08, maxZoom: 1.2 },
  { name: "Gotland", lon: 18.5, lat: 57.5, minZoom: 0.55, maxZoom: 2.8 },
  { name: "Faroes", lon: -6.9, lat: 62.0, minZoom: 0.5, maxZoom: 2.0 },
];

const COUNTRY_XY = COUNTRY_LABELS.map((c) => ({ ...c, ...projectLonLat(c.lon, c.lat) }));

/** Place country and top-find place labels without overlaps. */
export function layoutMapLabels(
  spots: readonly MapSpot[],
  camera: CameraState,
  width: number,
  height: number,
  measureWidth: (text: string, kind: "country" | "place") => number = (t, k) =>
    t.length * (k === "country" ? 7.2 : 6.4),
): MapLabelItem[] {
  const candidates: MapLabelItem[] = [];

  for (const c of COUNTRY_XY) {
    if (camera.zoom < c.minZoom || camera.zoom > c.maxZoom) continue;
    const p = mapToScreen(c.x, c.y, camera, width, height);
    if (p.x < 10 || p.x > width - 10 || p.y < 10 || p.y > height - 10) continue;
    const w = measureWidth(c.name, "country") + 8;
    candidates.push({
      text: c.name,
      x: p.x,
      y: p.y,
      kind: "country",
      priority: 10000,
      width: w,
      height: 16,
    });
  }

  // Show place names with counts once zoomed in past the continental overview.
  if (camera.zoom >= 0.9) {
    const placeBudget = 40;
    const visiblePlaces = spots
      .filter((s) => s.activeIds.length > 0 && s.placeLabel !== "Unnamed place")
      .map((s) => ({ spot: s, pt: mapToScreen(s.x, s.y, camera, width, height) }))
      .filter(({ pt }) => pt.x >= -20 && pt.x <= width + 20 && pt.y >= -20 && pt.y <= height + 20)
      .sort((a, b) => b.spot.activeIds.length - a.spot.activeIds.length)
      .slice(0, placeBudget);

    for (const { spot, pt } of visiblePlaces) {
      const count = spot.activeIds.length;
      if (camera.zoom < 1.8 && count < 3) continue;
      const text = count > 1 ? `${spot.placeLabel} (${count})` : spot.placeLabel;
      const r = spotRadius(count);
      const w = measureWidth(text, "place") + 6;
      candidates.push({
        text,
        x: pt.x + r + 5 + w / 2 - 3,
        y: pt.y,
        kind: "place",
        priority: count,
        width: w,
        height: 15,
      });
    }
  }

  candidates.sort((a, b) => b.priority - a.priority);

  const placed: MapLabelItem[] = [];
  for (const item of candidates) {
    const ax0 = item.x - item.width / 2 - 3;
    const ax1 = item.x + item.width / 2 + 3;
    const ay0 = item.y - item.height / 2 - 2;
    const ay1 = item.y + item.height / 2 + 2;
    let overlaps = false;
    for (const other of placed) {
      const bx0 = other.x - other.width / 2 - 3;
      const bx1 = other.x + other.width / 2 + 3;
      const by0 = other.y - other.height / 2 - 2;
      const by1 = other.y + other.height / 2 + 2;
      if (ax0 < bx1 && ax1 > bx0 && ay0 < by1 && ay1 > by0) {
        overlaps = true;
        break;
      }
    }
    if (!overlaps) {
      placed.push(item);
    }
  }

  return placed;
}
