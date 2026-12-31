import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { layoutMapLabels, spotRadius, type MapSpot } from "../lib/mapCluster";
import { decodeRing, outlineBounds, type MapOutlineFile } from "../lib/mapData";
import {
  clampCameraToBounds,
  fitBoundsToCamera,
  mapToScreen,
  screenToMap,
  WHOLE_MAP_BOUNDS,
  type CameraState,
  type MapBounds,
} from "../lib/mapProjection";
import "../styles/map.css";

interface MapThemePalette {
  sea: string;
  land: string;
  coast: string;
  lake: string;
  accent: string;
  accentHover: string;
  onAccent: string;
  earlier: string;
  labelCountry: string;
  labelPlace: string;
  labelHalo: string;
  ring: string;
}

function readThemePalette(): MapThemePalette {
  const style = getComputedStyle(document.documentElement);
  const get = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    sea: get("--wurda-color-bg-hover", "#ece8e0"),
    land: get("--wurda-color-bg-card", "#ffffff"),
    coast: get("--wurda-color-border", "#d8d1c5"),
    lake: get("--wurda-color-bg-hover", "#ece8e0"),
    accent: get("--wurda-color-accent", "#9a3324"),
    accentHover: get("--wurda-color-accent-hover", "#6e2318"),
    onAccent: get("--wurda-color-on-accent", "#ffffff"),
    earlier: get("--wurda-color-text-muted", "#6b675e"),
    labelCountry: get("--wurda-color-text-muted", "#6b675e"),
    labelPlace: get("--wurda-color-text-primary", "#1e1d1a"),
    labelHalo: get("--wurda-color-bg-card", "#ffffff"),
    ring: get("--wurda-color-text-primary", "#1e1d1a"),
  };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export interface InscriptionsMapProps {
  mode: "full" | "mini";
  outline: MapOutlineFile;
  spots: readonly MapSpot[];
  fitBounds: MapBounds;
  /** Incrementing this counter triggers a camera fit to `fitBounds`. */
  fitTrigger: number;
  selectedSpotKey?: string | null;
  highlightedSpotKey?: string | null;
  ariaLabel?: string;
  minSpan?: number;
  maxZoom?: number;
  paddingPx?: number;
  /** Extra bottom inset (px) when shifting camera to keep a tapped spot above a phone sheet. */
  focusSpotKey?: string | null;
  focusBottomOffsetPx?: number;
  /** Optional camera to apply immediately on mount or whenever `nonce` changes, instead of fitting `fitBounds`. */
  restoreCamera?: { camera: CameraState; nonce: number } | null;
  /** Skip the initial auto-pan for `focusSpotKey` when restoring a saved camera. */
  skipInitialFocusPan?: boolean;
  onCameraChange?: (camera: CameraState, width: number, height: number) => void;
  onSelectSpot?: (spotKey: string | null) => void;
  onOpenFullMap?: () => void;
}

const MIN_ZOOM = 0.08;
const MAX_ZOOM = 24;

export function InscriptionsMap({
  mode,
  outline,
  spots,
  fitBounds,
  fitTrigger,
  selectedSpotKey = null,
  highlightedSpotKey = null,
  ariaLabel = "Map of inscriptions",
  minSpan = 260,
  maxZoom = MAX_ZOOM,
  paddingPx = 36,
  focusSpotKey = null,
  focusBottomOffsetPx = 0,
  restoreCamera = null,
  skipInitialFocusPan = false,
  onCameraChange,
  onSelectSpot,
  onOpenFullMap,
}: InscriptionsMapProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [paletteTick, setPaletteTick] = useState(0);
  const [hovered, setHovered] = useState<{
    spot: MapSpot;
    sx: number;
    sy: number;
  } | null>(null);

  const cameraRef = useRef<CameraState>({ cx: 0, cy: 0, zoom: 0.4 });
  const targetCameraRef = useRef<CameraState | null>(null);
  const animStartRef = useRef<number>(0);
  const animFromRef = useRef<CameraState>({ cx: 0, cy: 0, zoom: 0.4 });
  const initializedRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const drawFrameRef = useRef<(now: number) => void>(() => {});
  const dirtyRef = useRef(true);
  const lastFitTriggerRef = useRef<number>(-1);
  const lastFocusRef = useRef<string | null>(null);
  const lastRestoreNonceRef = useRef<number>(-1);
  const skipInitialFocusRef = useRef<boolean>(skipInitialFocusPan);

  const spotsRef = useRef(spots);
  const selectedRef = useRef(selectedSpotKey);
  const highlightedRef = useRef(highlightedSpotKey);
  const hoveredRef = useRef<MapSpot | null>(null);
  const onCameraChangeRef = useRef(onCameraChange);
  const baseCacheRef = useRef<{
    canvas: HTMLCanvasElement;
    w: number;
    h: number;
    margin: number;
    cx: number;
    cy: number;
    zoom: number;
    dpr: number;
    paths: { land: Path2D; lakes: Path2D } | null;
    palette: MapThemePalette;
  } | null>(null);
  const lastCamEmitRef = useRef(0);
  const camEmitTimerRef = useRef<number | null>(null);
  const sizeRef = useRef(size);

  useEffect(() => {
    spotsRef.current = spots;
    selectedRef.current = selectedSpotKey;
    highlightedRef.current = highlightedSpotKey;
    hoveredRef.current = hovered?.spot ?? null;
    onCameraChangeRef.current = onCameraChange;
    sizeRef.current = size;
  });

  const emitCameraChange = useCallback((immediate: boolean) => {
    const cb = onCameraChangeRef.current;
    if (!cb) return;
    const { w, h } = sizeRef.current;
    if (w <= 0 || h <= 0) return;
    const now = performance.now();
    if (immediate || now - lastCamEmitRef.current >= 150) {
      if (camEmitTimerRef.current !== null) {
        window.clearTimeout(camEmitTimerRef.current);
        camEmitTimerRef.current = null;
      }
      lastCamEmitRef.current = now;
      cb(cameraRef.current, w, h);
      return;
    }
    if (camEmitTimerRef.current === null) {
      const wait = Math.max(16, 150 - (now - lastCamEmitRef.current));
      camEmitTimerRef.current = window.setTimeout(() => {
        camEmitTimerRef.current = null;
        lastCamEmitRef.current = performance.now();
        const curSize = sizeRef.current;
        if (curSize.w > 0 && curSize.h > 0) {
          onCameraChangeRef.current?.(cameraRef.current, curSize.w, curSize.h);
        }
      }, wait);
    }
  }, []);

  const mapOutlineBounds = useMemo(() => outlineBounds(outline), [outline]);

  // Pre-build Path2D objects once per outline load for fast panning and zooming.
  const paths = useMemo(() => {
    if (typeof Path2D === "undefined") return null;
    const build = (rings: readonly number[][]) => {
      const p = new Path2D();
      for (const enc of rings) {
        const pts = decodeRing(enc, outline.scale);
        if (pts.length < 6) continue;
        p.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) {
          p.lineTo(pts[i], pts[i + 1]);
        }
        p.closePath();
      }
      return p;
    };
    return {
      land: build(outline.land),
      lakes: build(outline.lakes),
    };
  }, [outline]);

  // React live to light/dark theme changes.
  useEffect(() => {
    const bump = () => setPaletteTick((t) => t + 1);
    const observer = new MutationObserver(bump);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "class"],
    });
    const mq =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;
    mq?.addEventListener?.("change", bump);
    return () => {
      observer.disconnect();
      mq?.removeEventListener?.("change", bump);
    };
  }, []);

  const palette = useMemo(() => {
    void paletteTick;
    return readThemePalette();
  }, [paletteTick]);

  // Observe container size.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w > 0 && h > 0) {
        setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const syncCameraAttrs = useCallback((cam: CameraState) => {
    const el = canvasRef.current;
    if (!el) return;
    el.dataset.cameraZoom = cam.zoom.toFixed(4);
    el.dataset.cameraCx = cam.cx.toFixed(2);
    el.dataset.cameraCy = cam.cy.toFixed(2);
  }, []);

  const drawFrame = useCallback(
    (now: number) => {
      rafRef.current = null;
      const canvas = canvasRef.current;
      if (!canvas || size.w <= 0 || size.h <= 0) return;

      let animating = false;
      const target = targetCameraRef.current;
      if (target) {
        const elapsed = now - animStartRef.current;
        const duration = 260;
        const t = Math.min(1, elapsed / duration);
        const ease = 1 - Math.pow(1 - t, 3);
        const from = animFromRef.current;
        cameraRef.current = {
          cx: from.cx + (target.cx - from.cx) * ease,
          cy: from.cy + (target.cy - from.cy) * ease,
          zoom: from.zoom * Math.pow(target.zoom / from.zoom, ease),
        };
        if (t >= 1) {
          cameraRef.current = target;
          targetCameraRef.current = null;
          emitCameraChange(true);
        } else {
          animating = true;
          emitCameraChange(false);
        }
      }

      if (!dirtyRef.current && !animating) return;
      dirtyRef.current = false;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(size.w * dpr);
      const targetH = Math.round(size.h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const cam = cameraRef.current;
      syncCameraAttrs(cam);
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Sea, land, coastline, and lakes cached on an offscreen overscan canvas.
      // Panning within the margin blits the cached pixels instead of re-rasterizing 1,000+ rings.
      const margin = mode === "full" ? 200 : 0;
      const cacheW = size.w + margin * 2;
      const cacheH = size.h + margin * 2;
      let cache = baseCacheRef.current;
      const needsRebuild =
        !cache ||
        cache.w !== size.w ||
        cache.h !== size.h ||
        cache.margin !== margin ||
        cache.dpr !== dpr ||
        cache.paths !== paths ||
        cache.palette !== palette ||
        Math.abs(cache.zoom - cam.zoom) > 1e-9 ||
        Math.abs((cache.cx - cam.cx) * cam.zoom) > margin ||
        Math.abs((cache.cy - cam.cy) * cam.zoom) > margin;

      if (needsRebuild) {
        const off = cache?.canvas ?? document.createElement("canvas");
        const offW = Math.round(cacheW * dpr);
        const offH = Math.round(cacheH * dpr);
        if (off.width !== offW || off.height !== offH) {
          off.width = offW;
          off.height = offH;
        }
        const octx = off.getContext("2d");
        if (octx) {
          octx.save();
          octx.setTransform(dpr, 0, 0, dpr, 0, 0);
          octx.fillStyle = palette.sea;
          octx.fillRect(0, 0, cacheW, cacheH);
          if (paths) {
            octx.translate(cacheW / 2, cacheH / 2);
            octx.scale(cam.zoom, cam.zoom);
            octx.translate(-cam.cx, -cam.cy);
            octx.fillStyle = palette.land;
            octx.fill(paths.land, "evenodd");
            octx.strokeStyle = palette.coast;
            octx.lineWidth = Math.max(0.6, 1 / cam.zoom);
            octx.stroke(paths.land);
            octx.fillStyle = palette.lake;
            octx.fill(paths.lakes, "evenodd");
          }
          octx.restore();
        }
        cache = {
          canvas: off,
          w: size.w,
          h: size.h,
          margin,
          cx: cam.cx,
          cy: cam.cy,
          zoom: cam.zoom,
          dpr,
          paths,
          palette,
        };
        baseCacheRef.current = cache;
      }

      const activeCache = cache;
      if (activeCache) {
        const dx = (activeCache.cx - cam.cx) * cam.zoom;
        const dy = (activeCache.cy - cam.cy) * cam.zoom;
        ctx.drawImage(activeCache.canvas, dx - margin, dy - margin, cacheW, cacheH);
      }

      const curSpots = spotsRef.current;
      const selKey = selectedRef.current;
      const hiKey = highlightedRef.current;
      const hovKey = hoveredRef.current?.key ?? null;
      const pad = 24;

      // Pass 1a: earlier/nearby exact grey dots (single batched path, >= 3:1 contrast vs land and sea).
      ctx.beginPath();
      ctx.fillStyle = palette.earlier;
      ctx.globalAlpha = 0.85;
      for (let i = 0; i < curSpots.length; i += 1) {
        const s = curSpots[i];
        if (s.activeIds.length > 0 || s.earlierIds.length === 0 || s.allPlacedByHand || s.allPlacedBySite) {
          continue;
        }
        const sx = size.w / 2 + (s.x - cam.cx) * cam.zoom;
        const sy = size.h / 2 + (s.y - cam.cy) * cam.zoom;
        if (sx < -pad || sx > size.w + pad || sy < -pad || sy > size.h + pad) continue;
        const r = spotRadius(0);
        ctx.moveTo(sx + r, sy);
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.globalAlpha = 1;

      // Pass 1b: earlier/nearby hand-placed hollow circles (origin === 2).
      ctx.beginPath();
      ctx.strokeStyle = palette.earlier;
      ctx.fillStyle = palette.land;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.9;
      let hasEarlierHollow = false;
      for (let i = 0; i < curSpots.length; i += 1) {
        const s = curSpots[i];
        if (s.activeIds.length > 0 || s.earlierIds.length === 0 || !s.allPlacedByHand) continue;
        const sx = size.w / 2 + (s.x - cam.cx) * cam.zoom;
        const sy = size.h / 2 + (s.y - cam.cy) * cam.zoom;
        if (sx < -pad || sx > size.w + pad || sy < -pad || sy > size.h + pad) continue;
        const r = mode === "mini" ? 3.4 : 3.2;
        ctx.moveTo(sx + r, sy);
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        hasEarlierHollow = true;
      }
      if (hasEarlierHollow) {
        ctx.fill();
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Pass 1c: earlier/nearby town/site-placed circles (origin === 3) with soft fill and dashed ring.
      ctx.beginPath();
      let hasEarlierSite = false;
      for (let i = 0; i < curSpots.length; i += 1) {
        const s = curSpots[i];
        if (s.activeIds.length > 0 || s.earlierIds.length === 0 || !s.allPlacedBySite) continue;
        const sx = size.w / 2 + (s.x - cam.cx) * cam.zoom;
        const sy = size.h / 2 + (s.y - cam.cy) * cam.zoom;
        if (sx < -pad || sx > size.w + pad || sy < -pad || sy > size.h + pad) continue;
        const r = mode === "mini" ? 3.8 : 3.4;
        ctx.moveTo(sx + r, sy);
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        hasEarlierSite = true;
      }
      if (hasEarlierSite) {
        ctx.fillStyle = palette.earlier;
        ctx.globalAlpha = 0.28;
        ctx.fill();
        ctx.strokeStyle = palette.earlier;
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = 0.9;
        ctx.setLineDash([2.5, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }

      // Pass 2: active exact filled dots (single batched path).
      ctx.beginPath();
      ctx.fillStyle = palette.accent;
      ctx.globalAlpha = mode === "mini" ? 0.88 : 0.82;
      for (let i = 0; i < curSpots.length; i += 1) {
        const s = curSpots[i];
        if (s.activeIds.length === 0 || s.allPlacedByHand || s.allPlacedBySite) continue;
        const sx = size.w / 2 + (s.x - cam.cx) * cam.zoom;
        const sy = size.h / 2 + (s.y - cam.cy) * cam.zoom;
        if (sx < -pad || sx > size.w + pad || sy < -pad || sy > size.h + pad) continue;
        const r = mode === "mini" ? Math.min(8, spotRadius(s.activeIds.length) * 0.72) : spotRadius(s.activeIds.length);
        ctx.moveTo(sx + r, sy);
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.globalAlpha = 1;

      // Pass 3: hand-placed hollow circles (origin === 2).
      ctx.beginPath();
      ctx.strokeStyle = palette.accent;
      ctx.fillStyle = palette.land;
      ctx.lineWidth = 2;
      let hasHollow = false;
      for (let i = 0; i < curSpots.length; i += 1) {
        const s = curSpots[i];
        if (!s.allPlacedByHand || s.activeIds.length === 0) continue;
        const sx = size.w / 2 + (s.x - cam.cx) * cam.zoom;
        const sy = size.h / 2 + (s.y - cam.cy) * cam.zoom;
        if (sx < -pad || sx > size.w + pad || sy < -pad || sy > size.h + pad) continue;
        const r = mode === "mini" ? 4.2 : Math.max(4.5, spotRadius(s.activeIds.length));
        ctx.moveTo(sx + r, sy);
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        hasHollow = true;
      }
      if (hasHollow) {
        ctx.fill();
        ctx.stroke();
      }

      // Pass 3b: town/site-placed circles (origin === 3) with soft fill and dashed ring.
      ctx.beginPath();
      let hasSite = false;
      for (let i = 0; i < curSpots.length; i += 1) {
        const s = curSpots[i];
        if (!s.allPlacedBySite || s.activeIds.length === 0) continue;
        const sx = size.w / 2 + (s.x - cam.cx) * cam.zoom;
        const sy = size.h / 2 + (s.y - cam.cy) * cam.zoom;
        if (sx < -pad || sx > size.w + pad || sy < -pad || sy > size.h + pad) continue;
        const r = mode === "mini" ? Math.min(8, spotRadius(s.activeIds.length) * 0.72) : spotRadius(s.activeIds.length);
        ctx.moveTo(sx + r, sy);
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        hasSite = true;
      }
      if (hasSite) {
        ctx.fillStyle = palette.accent;
        ctx.globalAlpha = 0.28;
        ctx.fill();
        ctx.strokeStyle = palette.accent;
        ctx.lineWidth = 1.8;
        ctx.globalAlpha = 0.95;
        ctx.setLineDash([3, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }

      // Pass 4: selected / highlighted / hovered emphasis ring.
      const focusKeys = [selKey, hiKey, hovKey];
      for (const key of focusKeys) {
        if (!key) continue;
        const s = curSpots.find((item) => item.key === key);
        if (!s) continue;
        const sx = size.w / 2 + (s.x - cam.cx) * cam.zoom;
        const sy = size.h / 2 + (s.y - cam.cy) * cam.zoom;
        const r =
          (mode === "mini" ? Math.min(8, spotRadius(s.activeIds.length) * 0.72) : spotRadius(s.activeIds.length)) +
          3.5;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.strokeStyle = palette.ring;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }

      // Pass 5: non-overlapping labels (full map only).
      if (mode === "full") {
        const labels = layoutMapLabels(curSpots, cam, size.w, size.h, (text, kind) => {
          ctx.font =
            kind === "country"
              ? "600 11px Inter, system-ui, sans-serif"
              : "500 11px Inter, system-ui, sans-serif";
          return ctx.measureText(text).width;
        });
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";
        for (const label of labels) {
          ctx.font =
            label.kind === "country"
              ? "600 11px Inter, system-ui, sans-serif"
              : "500 11px Inter, system-ui, sans-serif";
          const displayText = label.kind === "country" ? label.text.toUpperCase() : label.text;
          ctx.strokeStyle = palette.labelHalo;
          ctx.lineWidth = 3;
          ctx.strokeText(displayText, label.x, label.y);
          ctx.fillStyle = label.kind === "country" ? palette.labelCountry : palette.labelPlace;
          ctx.fillText(displayText, label.x, label.y);
        }
      }

      ctx.restore();

      if (animating) {
        rafRef.current = requestAnimationFrame((ts) => drawFrameRef.current(ts));
      }
    },
    [emitCameraChange, mode, palette, paths, size.h, size.w, syncCameraAttrs],
  );

  useEffect(() => {
    drawFrameRef.current = drawFrame;
  }, [drawFrame]);

  const scheduleDraw = useCallback(() => {
    dirtyRef.current = true;
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame((ts) => drawFrameRef.current(ts));
    }
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (camEmitTimerRef.current !== null) window.clearTimeout(camEmitTimerRef.current);
    };
  }, []);

  const clampCam = useCallback(
    (cam: CameraState): CameraState =>
      clampCameraToBounds(cam, mapOutlineBounds, sizeRef.current.w, sizeRef.current.h, {
        minZoom: MIN_ZOOM,
        maxZoom,
      }),
    [mapOutlineBounds, maxZoom],
  );

  const flyTo = useCallback(
    (next: CameraState) => {
      const clamped = clampCam(next);
      if (!initializedRef.current || prefersReducedMotion() || mode === "mini") {
        initializedRef.current = true;
        targetCameraRef.current = null;
        cameraRef.current = clamped;
        emitCameraChange(true);
        scheduleDraw();
        return;
      }
      animFromRef.current = cameraRef.current;
      targetCameraRef.current = clamped;
      animStartRef.current = performance.now();
      scheduleDraw();
    },
    [clampCam, emitCameraChange, mode, scheduleDraw],
  );

  // Fit camera on initial size (or apply restored camera) and whenever fitTrigger or restoreCamera.nonce changes.
  useEffect(() => {
    if (size.w <= 0 || size.h <= 0) return;
    if (!initializedRef.current) {
      lastFitTriggerRef.current = fitTrigger;
      if (restoreCamera) {
        initializedRef.current = true;
        lastRestoreNonceRef.current = restoreCamera.nonce;
        targetCameraRef.current = null;
        cameraRef.current = clampCam(restoreCamera.camera);
        syncCameraAttrs(cameraRef.current);
        emitCameraChange(true);
        scheduleDraw();
        return;
      }
      const next = fitBoundsToCamera(fitBounds, size.w, size.h, {
        paddingPx,
        minSpan,
        maxZoom,
        minZoom: MIN_ZOOM,
      });
      flyTo(next);
    } else if (restoreCamera && restoreCamera.nonce !== lastRestoreNonceRef.current) {
      lastRestoreNonceRef.current = restoreCamera.nonce;
      lastFitTriggerRef.current = fitTrigger;
      targetCameraRef.current = null;
      cameraRef.current = clampCam(restoreCamera.camera);
      syncCameraAttrs(cameraRef.current);
      emitCameraChange(true);
      scheduleDraw();
    } else if (lastFitTriggerRef.current !== fitTrigger) {
      lastFitTriggerRef.current = fitTrigger;
      const next = fitBoundsToCamera(fitBounds, size.w, size.h, {
        paddingPx,
        minSpan,
        maxZoom,
        minZoom: MIN_ZOOM,
      });
      flyTo(next);
    } else {
      scheduleDraw();
    }
  }, [
    clampCam,
    emitCameraChange,
    fitBounds,
    fitTrigger,
    flyTo,
    maxZoom,
    minSpan,
    paddingPx,
    restoreCamera,
    scheduleDraw,
    size.h,
    size.w,
    syncCameraAttrs,
  ]);

  // Keep a tapped spot visible above a phone bottom sheet.
  useEffect(() => {
    if (!focusSpotKey || focusBottomOffsetPx <= 0 || size.w <= 0 || size.h <= 0) {
      lastFocusRef.current = null;
      skipInitialFocusRef.current = false;
      return;
    }
    const token = `${focusSpotKey}|${focusBottomOffsetPx}`;
    if (skipInitialFocusRef.current) {
      skipInitialFocusRef.current = false;
      lastFocusRef.current = token;
      return;
    }
    if (lastFocusRef.current === token) return;
    const spot = spotsRef.current.find((s) => s.key === focusSpotKey);
    if (!spot) return;
    lastFocusRef.current = token;
    const cam = cameraRef.current;
    const pt = mapToScreen(spot.x, spot.y, cam, size.w, size.h);
    const maxVisibleY = size.h - focusBottomOffsetPx - 28;
    if (pt.y > maxVisibleY) {
      const shiftMapY = (pt.y - (size.h - focusBottomOffsetPx) / 2) / cam.zoom;
      flyTo({ cx: cam.cx, cy: cam.cy + shiftMapY, zoom: cam.zoom });
    }
  }, [flyTo, focusBottomOffsetPx, focusSpotKey, size.h, size.w]);

  // Redraw when spots, selection, hover, or palette change.
  useEffect(() => {
    scheduleDraw();
  }, [highlightedSpotKey, hovered, palette, scheduleDraw, selectedSpotKey, spots]);

  const hitTestSpot = useCallback(
    (sx: number, sy: number): MapSpot | null => {
      if (size.w <= 0 || size.h <= 0) return null;
      const cam = cameraRef.current;
      let best: MapSpot | null = null;
      let bestDist = Infinity;
      const list = spotsRef.current;
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const s = list[i];
        if (s.activeIds.length === 0) continue;
        const p = mapToScreen(s.x, s.y, cam, size.w, size.h);
        const hitR = Math.max(12, spotRadius(s.activeIds.length) + 5);
        const d = Math.hypot(sx - p.x, sy - p.y);
        if (d <= hitR && d < bestDist) {
          best = s;
          bestDist = d;
        }
      }
      return best;
    },
    [size.h, size.w],
  );

  // Wheel zoom towards pointer (full mode only; mini map must never trap page scrolling).
  useEffect(() => {
    if (mode !== "full") return;
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetCameraRef.current = null;
      const rect = el.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const cam = cameraRef.current;
      const before = screenToMap(sx, sy, cam, size.w, size.h);
      const factor = Math.exp(-e.deltaY * 0.0018);
      const nextZoom = Math.max(MIN_ZOOM, Math.min(maxZoom, cam.zoom * factor));
      cameraRef.current = clampCam({
        cx: before.x - (sx - size.w / 2) / nextZoom,
        cy: before.y - (sy - size.h / 2) / nextZoom,
        zoom: nextZoom,
      });
      emitCameraChange(false);
      scheduleDraw();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [clampCam, emitCameraChange, maxZoom, mode, scheduleDraw, size.h, size.w]);

  // Pointer drag, pinch zoom, double-tap, and click.
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragMovedRef = useRef(false);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const pinchRef = useRef<{ dist: number; zoom: number; mapPt: { x: number; y: number } } | null>(
    null,
  );

  const zoomAt = useCallback(
    (sx: number, sy: number, factor: number) => {
      const cam = cameraRef.current;
      const before = screenToMap(sx, sy, cam, size.w, size.h);
      const nextZoom = Math.max(MIN_ZOOM, Math.min(maxZoom, cam.zoom * factor));
      flyTo({
        cx: before.x - (sx - size.w / 2) / nextZoom,
        cy: before.y - (sy - size.h / 2) / nextZoom,
        zoom: nextZoom,
      });
    },
    [flyTo, maxZoom, size.h, size.w],
  );

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (mode === "mini") return;
    if ((e.target as HTMLElement).closest(".map-controls")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragMovedRef.current = false;
    targetCameraRef.current = null;
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const rect = e.currentTarget.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
      const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
      pinchRef.current = {
        dist: Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
        zoom: cameraRef.current.zoom,
        mapPt: screenToMap(midX, midY, cameraRef.current, size.w, size.h),
      };
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (mode === "mini") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (!pointersRef.current.has(e.pointerId)) {
      const hit = hitTestSpot(sx, sy);
      setHovered((prev) => {
        if (!hit) return prev ? null : prev;
        if (prev && prev.spot.key === hit.key && Math.abs(prev.sx - sx) < 2 && Math.abs(prev.sy - sy) < 2) {
          return prev;
        }
        return { spot: hit, sx, sy };
      });
      return;
    }

    const prev = pointersRef.current.get(e.pointerId)!;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchRef.current) {
      dragMovedRef.current = true;
      const pts = Array.from(pointersRef.current.values());
      const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
      const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const nextZoom = Math.max(
        MIN_ZOOM,
        Math.min(maxZoom, pinchRef.current.zoom * (dist / pinchRef.current.dist)),
      );
      cameraRef.current = clampCam({
        cx: pinchRef.current.mapPt.x - (midX - size.w / 2) / nextZoom,
        cy: pinchRef.current.mapPt.y - (midY - size.h / 2) / nextZoom,
        zoom: nextZoom,
      });
      emitCameraChange(false);
      scheduleDraw();
      return;
    }

    if (!dragMovedRef.current && Math.hypot(dx, dy) > 2) {
      dragMovedRef.current = true;
      if (hoveredRef.current !== null) setHovered(null);
    }
    const cam = cameraRef.current;
    cameraRef.current = clampCam({
      cx: cam.cx - dx / cam.zoom,
      cy: cam.cy - dy / cam.zoom,
      zoom: cam.zoom,
    });
    emitCameraChange(false);
    scheduleDraw();
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (mode === "mini") return;
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (dragMovedRef.current) {
      emitCameraChange(true);
      return;
    }
    if (pointersRef.current.size > 0) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const hit = hitTestSpot(sx, sy);

    const now = Date.now();
    const isDouble =
      !hit &&
      now - lastTapRef.current.time < 320 &&
      Math.hypot(sx - lastTapRef.current.x, sy - lastTapRef.current.y) < 24;
    lastTapRef.current = { time: now, x: sx, y: sy };

    if (isDouble) {
      zoomAt(sx, sy, 1.9);
      return;
    }
    if (hit) {
      onSelectSpot?.(hit.key);
    } else if (selectedRef.current) {
      onSelectSpot?.(null);
    }
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (mode === "mini") {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onOpenFullMap?.();
      }
      return;
    }
    const panStep = 64 / cameraRef.current.zoom;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      cameraRef.current = clampCam({ ...cameraRef.current, cx: cameraRef.current.cx - panStep });
      onCameraChangeRef.current?.(cameraRef.current, size.w, size.h);
      scheduleDraw();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      cameraRef.current = clampCam({ ...cameraRef.current, cx: cameraRef.current.cx + panStep });
      onCameraChangeRef.current?.(cameraRef.current, size.w, size.h);
      scheduleDraw();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      cameraRef.current = clampCam({ ...cameraRef.current, cy: cameraRef.current.cy - panStep });
      onCameraChangeRef.current?.(cameraRef.current, size.w, size.h);
      scheduleDraw();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      cameraRef.current = clampCam({ ...cameraRef.current, cy: cameraRef.current.cy + panStep });
      onCameraChangeRef.current?.(cameraRef.current, size.w, size.h);
      scheduleDraw();
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      zoomAt(size.w / 2, size.h / 2, 1.5);
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      zoomAt(size.w / 2, size.h / 2, 1 / 1.5);
    } else if (e.key === "0") {
      e.preventDefault();
      flyTo(fitBoundsToCamera(WHOLE_MAP_BOUNDS, size.w, size.h, { paddingPx: 24, minZoom: MIN_ZOOM }));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const cam = cameraRef.current;
      let best: MapSpot | null = null;
      let bestDist = Infinity;
      for (const s of spotsRef.current) {
        if (s.activeIds.length === 0) continue;
        const p = mapToScreen(s.x, s.y, cam, size.w, size.h);
        if (p.x < 0 || p.x > size.w || p.y < 0 || p.y > size.h) continue;
        const d = Math.hypot(s.x - cam.cx, s.y - cam.cy);
        if (d < bestDist) {
          best = s;
          bestDist = d;
        }
      }
      if (best) onSelectSpot?.(best.key);
    } else if (e.key === "Escape" && selectedRef.current) {
      e.preventDefault();
      onSelectSpot?.(null);
    }
  };

  return (
    <div
      ref={wrapRef}
      className={
        mode === "full"
          ? "map-canvas-wrap map-canvas-wrap-full"
          : "map-canvas-wrap map-canvas-wrap-mini"
      }
      tabIndex={0}
      role={mode === "mini" ? "button" : "application"}
      aria-label={ariaLabel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => setHovered(null)}
      onKeyDown={handleKeyDown}
      onClick={mode === "mini" ? onOpenFullMap : undefined}
    >
      <canvas ref={canvasRef} className="map-canvas" aria-hidden="true" />
      {mode === "full" && (
        <div className="map-controls" role="group" aria-label="Map zoom controls">
          <button
            type="button"
            className="map-ctrl-btn"
            aria-label="Zoom in"
            onClick={() => zoomAt(size.w / 2, size.h / 2, 1.6)}
          >
            +
          </button>
          <button
            type="button"
            className="map-ctrl-btn"
            aria-label="Zoom out"
            onClick={() => zoomAt(size.w / 2, size.h / 2, 1 / 1.6)}
          >
            -
          </button>
          <button
            type="button"
            className="map-ctrl-btn map-ctrl-btn-wide"
            aria-label="Whole map"
            onClick={() =>
              flyTo(fitBoundsToCamera(WHOLE_MAP_BOUNDS, size.w, size.h, { paddingPx: 24, minZoom: MIN_ZOOM }))
            }
          >
            Whole map
          </button>
        </div>
      )}
      {mode === "full" && hovered && (
        <div
          className="map-tooltip"
          style={{ left: Math.max(56, Math.min(size.w - 56, hovered.sx)), top: Math.max(40, hovered.sy) }}
          aria-hidden="true"
        >
          <strong>{hovered.spot.placeLabel}</strong> · {hovered.spot.activeIds.length}{" "}
          {hovered.spot.activeIds.length === 1 ? "find" : "finds"}
          {hovered.spot.allPlacedByHand
            ? " · placed by village or parish"
            : hovered.spot.allPlacedBySite || hovered.spot.hasPlacedBySite
              ? " · placed by town or site"
              : ""}
        </div>
      )}
    </div>
  );
}
