import { describe, expect, it } from "vitest";

import {
  clampCameraToBounds,
  computeBounds,
  fitBoundsToCamera,
  mapToScreen,
  projectLonLat,
  screenToMap,
  unprojectXY,
  WHOLE_MAP_BOUNDS,
} from "../mapProjection";

describe("mapProjection", () => {
  it("projects and unprojects known places accurately", () => {
    const places = [
      { name: "Reykjavik", lon: -21.9426, lat: 64.1466 },
      { name: "Bergen", lon: 5.323, lat: 60.397 },
      { name: "Stockholm", lon: 18.0686, lat: 59.3293 },
      { name: "Lund", lon: 13.1936, lat: 55.704 },
      { name: "Piraeus", lon: 23.6433, lat: 37.9446 },
      { name: "GR 90", lon: -56.6833, lat: 74.3333 },
    ];
    for (const p of places) {
      const xy = projectLonLat(p.lon, p.lat);
      const back = unprojectXY(xy.x, xy.y);
      expect(back.lon, p.name).toBeCloseTo(p.lon, 4);
      expect(back.lat, p.name).toBeCloseTo(p.lat, 4);
    }
  });

  it("places north above south and east right of west", () => {
    const bergen = projectLonLat(5.323, 60.397);
    const stockholm = projectLonLat(18.0686, 59.3293);
    const lund = projectLonLat(13.1936, 55.704);
    expect(bergen.x).toBeLessThan(stockholm.x);
    expect(stockholm.y).toBeLessThan(lund.y);
  });

  it("round-trips screen and map coordinates", () => {
    const cam = { cx: 120, cy: -340, zoom: 1.75 };
    const pt = { x: 45, y: -120 };
    const s = mapToScreen(pt.x, pt.y, cam, 800, 600);
    const back = screenToMap(s.x, s.y, cam, 800, 600);
    expect(back.x).toBeCloseTo(pt.x, 5);
    expect(back.y).toBeCloseTo(pt.y, 5);
  });

  it("fits a single point within minimum regional span", () => {
    const pt = projectLonLat(13.1936, 55.704);
    const bounds = computeBounds([pt])!;
    const cam = fitBoundsToCamera(bounds, 600, 400, { minSpan: 300 });
    expect(cam.cx).toBeCloseTo(pt.x, 4);
    expect(cam.cy).toBeCloseTo(pt.y, 4);
    expect(cam.zoom).toBeLessThanOrEqual(2);
  });

  it("includes both GR 90 and Piraeus inside WHOLE_MAP_BOUNDS", () => {
    const gr90 = projectLonLat(-56.6833, 74.3333);
    const piraeus = projectLonLat(23.6433, 37.9446);
    for (const [name, pt] of [
      ["GR 90", gr90],
      ["Piraeus", piraeus],
    ] as const) {
      expect(pt.x, `${name} x >= minX`).toBeGreaterThanOrEqual(WHOLE_MAP_BOUNDS.minX);
      expect(pt.x, `${name} x <= maxX`).toBeLessThanOrEqual(WHOLE_MAP_BOUNDS.maxX);
      expect(pt.y, `${name} y >= minY`).toBeGreaterThanOrEqual(WHOLE_MAP_BOUNDS.minY);
      expect(pt.y, `${name} y <= maxY`).toBeLessThanOrEqual(WHOLE_MAP_BOUNDS.maxY);
    }
  });

  it("clamps camera to outline bounds and keeps GR 90 and Piraeus inside at widest view", () => {
    const outline = { minX: -4600, minY: -3400, maxX: 4800, maxY: 2300 };
    const gr90 = projectLonLat(-56.6833, 74.3333);
    const piraeus = projectLonLat(23.6433, 37.9446);

    for (const [w, h] of [
      [900, 520],
      [390, 400],
    ] as const) {
      const zoomedOut = clampCameraToBounds({ cx: 9999, cy: -9999, zoom: 0.05 }, outline, w, h);
      const leftEdge = zoomedOut.cx - w / (2 * zoomedOut.zoom);
      const rightEdge = zoomedOut.cx + w / (2 * zoomedOut.zoom);
      const topEdge = zoomedOut.cy - h / (2 * zoomedOut.zoom);
      const bottomEdge = zoomedOut.cy + h / (2 * zoomedOut.zoom);
      expect(leftEdge).toBeGreaterThanOrEqual(outline.minX - 1e-6);
      expect(rightEdge).toBeLessThanOrEqual(outline.maxX + 1e-6);
      expect(topEdge).toBeGreaterThanOrEqual(outline.minY - 1e-6);
      expect(bottomEdge).toBeLessThanOrEqual(outline.maxY + 1e-6);

      const fitted = clampCameraToBounds(
        fitBoundsToCamera(WHOLE_MAP_BOUNDS, w, h, { paddingPx: 24, minZoom: 0.08 }),
        outline,
        w,
        h,
      );
      const fLeft = fitted.cx - w / (2 * fitted.zoom);
      const fRight = fitted.cx + w / (2 * fitted.zoom);
      const fTop = fitted.cy - h / (2 * fitted.zoom);
      const fBottom = fitted.cy + h / (2 * fitted.zoom);
      expect(fLeft).toBeGreaterThanOrEqual(outline.minX - 1e-6);
      expect(fRight).toBeLessThanOrEqual(outline.maxX + 1e-6);
      expect(fTop).toBeGreaterThanOrEqual(outline.minY - 1e-6);
      expect(fBottom).toBeLessThanOrEqual(outline.maxY + 1e-6);
      expect(gr90.x).toBeGreaterThanOrEqual(fLeft);
      expect(gr90.y).toBeGreaterThanOrEqual(fTop);
      expect(piraeus.x).toBeLessThanOrEqual(fRight);
      expect(piraeus.y).toBeLessThanOrEqual(fBottom);
    }
  });
});
