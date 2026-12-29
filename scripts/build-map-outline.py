#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Build public/map/outline.json from Natural Earth 1:10m land and lakes (v5.1.2).

Uses the same Lambert conformal conic projection as wurda-site (50 and 62
degrees north, origin 56 N, 11 E, scale 6000 map units per earth radius).
Covers Greenland to the Black Sea and Mediterranean. Rings are simplified in
projected units and delta-encoded on a quantized integer grid so the file
stays well under 200 KB gzipped.

Pinned source files (public domain, Natural Earth Vector v5.1.2):
  ne_10m_land.geojson
    URL:    https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_land.geojson
    SHA256: 1ac90796408bc6ad6911d69448485d3c4dbf2190370080368a09976e1c9f7416
  ne_10m_lakes.geojson
    URL:    https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_lakes.geojson
    SHA256: 2d036f53dedec578001c5c30c2959ee7d4eebc1306900fa4367c49929ec8f2d9

Reproduce the committed public/map/outline.json byte-for-byte with:
  python3 scripts/build-map-outline.py <ne_dir> public/map/outline.json
(defaults: --simplify 0.5 --scale 2 --min-land-area 6.0 --min-lake-area 10.0;
produces 820 land rings, 262 lake rings, 306,596 B raw, 94,241 B gzip -9).
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import math
import pathlib
from typing import Any

from shapely import transform
from shapely.geometry import box, shape
from shapely.ops import unary_union

NE_VERSION = "v5.1.2"
NE_BASE_URL = f"https://raw.githubusercontent.com/nvkelso/natural-earth-vector/{NE_VERSION}/geojson"
NE_SHA256: dict[str, str] = {
    "ne_10m_land.geojson": "1ac90796408bc6ad6911d69448485d3c4dbf2190370080368a09976e1c9f7416",
    "ne_10m_lakes.geojson": "2d036f53dedec578001c5c30c2959ee7d4eebc1306900fa4367c49929ec8f2d9",
}

# Lambert conformal conic parameters (matching wurda-site/tools/build-map.py).
P1_DEG = 50.0
P2_DEG = 62.0
P0_DEG = 56.0
L0_DEG = 11.0
K = 6000.0

P1 = math.radians(P1_DEG)
P2 = math.radians(P2_DEG)
P0 = math.radians(P0_DEG)
L0 = math.radians(L0_DEG)


def _t(lat_rad: float) -> float:
    return math.tan(math.pi / 4.0 + lat_rad / 2.0)


N = math.log(math.cos(P1) / math.cos(P2)) / math.log(_t(P2) / _t(P1))
F = math.cos(P1) * (_t(P1) ** N) / N


def project(lon: float, lat: float) -> tuple[float, float]:
    lat_c = max(-85.0, min(85.0, lat))
    r = F / (_t(math.radians(lat_c)) ** N)
    a = N * (math.radians(lon) - L0)
    return r * math.sin(a) * K, (r * math.cos(a) - F / (_t(P0) ** N)) * K


def encode_ring(coords: list[tuple[float, float]], scale: int) -> list[int] | None:
    pts: list[tuple[int, int]] = []
    for x, y in coords[:-1]:
        qx = round(x * scale)
        qy = round(y * scale)
        if not pts or (qx, qy) != pts[-1]:
            pts.append((qx, qy))
    if len(pts) > 1 and pts[-1] == pts[0]:
        pts.pop()
    if len(pts) < 3:
        return None
    out: list[int] = [pts[0][0], pts[0][1]]
    px, py = pts[0]
    for qx, qy in pts[1:]:
        out.append(qx - px)
        out.append(qy - py)
        px, py = qx, qy
    return out


def build_layer(
    geojson_path: pathlib.Path,
    clip_lonlat: Any,
    clip_proj: Any,
    *,
    simplify_tol: float,
    min_area: float,
    scale: int,
    segmentize_deg: float = 0.25,
) -> list[list[int]]:
    data = json.loads(geojson_path.read_text(encoding="utf-8"))
    parts = []
    for feat in data["features"]:
        geom = shape(feat["geometry"])
        if not geom.intersects(clip_lonlat):
            continue
        clipped = geom.buffer(0).intersection(clip_lonlat)
        if not clipped.is_empty:
            parts.append(clipped)
    merged = unary_union(parts).segmentize(segmentize_deg)
    projected = transform(merged, lambda pts: [[*project(float(a), float(b))] for a, b in pts])
    projected = projected.buffer(0).intersection(clip_proj).simplify(simplify_tol, preserve_topology=True)

    rings: list[list[int]] = []
    geoms = getattr(projected, "geoms", [projected])
    for geom in geoms:
        if geom.geom_type != "Polygon" or geom.area < min_area:
            continue
        ext = encode_ring(list(geom.exterior.coords), scale)
        if ext is not None:
            rings.append(ext)
        for interior in geom.interiors:
            if abs(_signed_area(list(interior.coords))) < min_area:
                continue
            hole = encode_ring(list(interior.coords), scale)
            if hole is not None:
                rings.append(hole)
    return rings


def _signed_area(coords: list[tuple[float, float]]) -> float:
    total = 0.0
    for (x1, y1), (x2, y2) in zip(coords, coords[1:]):
        total += x1 * y2 - x2 * y1
    return total * 0.5


def decode_ring(encoded: list[int], scale: int) -> list[tuple[float, float]]:
    x = encoded[0]
    y = encoded[1]
    pts = [(x / scale, y / scale)]
    for i in range(2, len(encoded), 2):
        x += encoded[i]
        y += encoded[i + 1]
        pts.append((x / scale, y / scale))
    return pts


def render_preview(doc: dict[str, Any], out_png: pathlib.Path) -> None:
    from PIL import Image, ImageDraw

    bx0, by0, bx1, by1 = doc["bounds"]
    w = 1400
    h = round(w * (by1 - by0) / (bx1 - bx0))
    img = Image.new("RGB", (w, h), (235, 240, 244))
    draw = ImageDraw.Draw(img)
    scale = doc["scale"]

    def to_px(pt: tuple[float, float]) -> tuple[float, float]:
        return ((pt[0] - bx0) / (bx1 - bx0) * w, (pt[1] - by0) / (by1 - by0) * h)

    for enc in doc["land"]:
        pts = [to_px(p) for p in decode_ring(enc, scale)]
        draw.polygon(pts, fill=(246, 244, 239), outline=(180, 174, 162))
    for enc in doc["lakes"]:
        pts = [to_px(p) for p in decode_ring(enc, scale)]
        draw.polygon(pts, fill=(224, 232, 238), outline=(195, 203, 210))

    # Plot reference points (GR 90, Reykjavik, Bergen, Stockholm, Lund, Piraeus, Berezanj)
    refs = [
        ("GR90", -56.683, 74.333),
        ("IS", -21.943, 64.147),
        ("Bergen", 5.323, 60.397),
        ("U344", 18.1, 59.6),
        ("Lund", 13.194, 55.704),
        ("Piraeus", 23.643, 37.945),
        ("Berezanj", 30.43, 46.559),
        ("Ladoga", 32.296, 59.994),
    ]
    for _name, lon, lat in refs:
        px, py = to_px(project(lon, lat))
        draw.ellipse((px - 5, py - 5, px + 5, py + 5), fill=(154, 51, 36))

    img.save(out_png)


def verify_input_sha256(path: pathlib.Path, expected_sha256: str) -> None:
    if not path.is_file():
        raise SystemExit(
            f"Missing input file: {path}\nDownload from: {NE_BASE_URL}/{path.name}"
        )
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != expected_sha256:
        raise SystemExit(
            f"SHA-256 mismatch for {path.name}: got {digest}, expected {expected_sha256}\n"
            f"Download Natural Earth {NE_VERSION} from: {NE_BASE_URL}/{path.name}"
        )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ne_dir", type=pathlib.Path, help="Folder containing ne_10m_land.geojson and ne_10m_lakes.geojson")
    parser.add_argument("out_json", type=pathlib.Path, help="Output outline.json path")
    parser.add_argument("--simplify", type=float, default=0.5, help="Simplification tolerance in map units")
    parser.add_argument("--scale", type=int, default=2, help="Quantization multiplier per map unit")
    parser.add_argument("--min-land-area", type=float, default=6.0, help="Minimum land polygon area in map units^2")
    parser.add_argument("--min-lake-area", type=float, default=10.0, help="Minimum lake polygon area in map units^2")
    parser.add_argument("--skip-hash-check", action="store_true", help="Skip SHA-256 verification of Natural Earth input files")
    parser.add_argument("--preview", type=pathlib.Path, help="Optional PNG preview path")
    args = parser.parse_args()

    if not args.skip_hash_check:
        for filename, expected_hash in NE_SHA256.items():
            verify_input_sha256(args.ne_dir / filename, expected_hash)

    # Clip wider than the projected frame so only the map frame edges cut land.
    clip_lonlat = box(-76.0, 28.0, 72.0, 84.0)

    # Projected bounding box covering Greenland through the Black Sea and Greece.
    sample_pts = [
        project(-58.0, 75.5),
        project(-60.0, 58.0),
        project(-10.0, 36.0),
        project(38.0, 36.0),
        project(42.0, 68.0),
        project(15.0, 72.0),
    ]
    min_x = math.floor(min(p[0] for p in sample_pts) - 100)
    max_x = math.ceil(max(p[0] for p in sample_pts) + 100)
    min_y = math.floor(min(p[1] for p in sample_pts) - 100)
    max_y = math.ceil(max(p[1] for p in sample_pts) + 100)
    clip_proj = box(min_x, min_y, max_x, max_y)

    land = build_layer(
        args.ne_dir / "ne_10m_land.geojson",
        clip_lonlat,
        clip_proj,
        simplify_tol=args.simplify,
        min_area=args.min_land_area,
        scale=args.scale,
    )
    lakes = build_layer(
        args.ne_dir / "ne_10m_lakes.geojson",
        clip_lonlat,
        clip_proj,
        simplify_tol=args.simplify,
        min_area=args.min_lake_area,
        scale=args.scale,
    )

    doc = {
        "format_version": 1,
        "projection": {"p1": P1_DEG, "p2": P2_DEG, "p0": P0_DEG, "l0": L0_DEG, "k": K},
        "scale": args.scale,
        "bounds": [min_x, min_y, max_x, max_y],
        "land": land,
        "lakes": lakes,
    }
    raw = (json.dumps(doc, separators=(",", ":")) + "\n").encode("utf-8")
    args.out_json.parent.mkdir(parents=True, exist_ok=True)
    args.out_json.write_bytes(raw)
    gz_size = len(gzip.compress(raw, compresslevel=9))

    print(
        json.dumps(
            {
                "output": str(args.out_json),
                "bounds": doc["bounds"],
                "land_rings": len(land),
                "lake_rings": len(lakes),
                "raw_bytes": len(raw),
                "gzip_bytes": gz_size,
                "simplify": args.simplify,
                "scale": args.scale,
            },
            indent=2,
        )
    )
    if args.preview:
        render_preview(doc, args.preview)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
