#!/usr/bin/env python3
"""Deterministic generator for Hexzone v1 canonical test vectors.

Uses Python's standard library only and writes byte-for-byte reproducible JSON
files with LF line endings and ASCII-escaped control/Unicode test strings.
"""

from __future__ import annotations

import json
import math
import random
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
PYTHON_IMPL = REPO_ROOT / "implementations" / "python"
if str(PYTHON_IMPL) not in sys.path:
    sys.path.insert(0, str(PYTHON_IMPL))

import hexzone  # noqa: E402

SCHEMA_VERSION = "1.0"
SPEC_VERSION = (REPO_ROOT / "version.txt").read_text(encoding="utf-8").strip()
TOLERANCES = {
    "lat_lon_deg": 1e-12,
    "xyz": 1e-14,
}
OUT_DIR = Path(__file__).resolve().parent
HEX_DIGITS = "0123456789abcdef"


def _encode_float_input(value: float | int) -> Any:
    """Encode IEEE 754 float values portably for JSON consumers."""
    if isinstance(value, float):
        if math.isnan(value):
            return {"special": "nan"}
        if math.isinf(value):
            return {"special": "inf" if value > 0 else "-inf"}
        if value == 0.0 and math.copysign(1.0, value) < 0:
            return {"special": "-0.0"}
    return value


def _check_no_negative_zero(values: Any) -> bool:
    """Return True iff no numeric value anywhere in *values* is -0.0."""
    if isinstance(values, float):
        return not (values == 0.0 and math.copysign(1.0, values) < 0)
    if isinstance(values, (list, tuple)):
        return all(_check_no_negative_zero(v) for v in values)
    return True


def _sample_uv_distance_to_edge(code: str, lat: float, lon: float) -> float:
    """Approximate distance in local child-(u, v) units to the nearest edge.

    Used only when generating seeded random points so vectors stay well away
    from subdivision seams across libm implementations.
    """
    if abs(lat) == 90.0:
        return 0.0
    if lon == 180.0:
        lon = -180.0
    if lon < -90.0:
        lon_min = -180.0
    elif lon < 0.0:
        lon_min = -90.0
    elif lon < 90.0:
        lon_min = 0.0
    else:
        lon_min = 90.0
    t = (lon - lon_min) / 90.0
    s = math.sqrt(2.0) * math.sin((90.0 - abs(lat)) * (math.pi / 360.0))
    u = s * t
    v = s * (1.0 - t)
    min_margin = min(u, v, 1.0 - (u + v))
    for _ in range(len(code) - 1):
        bu = 4.0 * u
        bv = 4.0 * v
        r = min(3, math.floor(bu + bv))
        i = min(3, math.floor(bu))
        j = min(r - i, math.floor(bv))
        if i + j == r:
            u = bu - i
            v = bv - j
        else:
            u = 1.0 - (bv - j)
            v = 1.0 - (bu - i)
        min_margin = min(min_margin, u, v, 1.0 - (u + v))
    return min_margin


def _sample_xyz_distance_to_edge(code: str, x: float, y: float, z: float) -> float:
    """Approximate minimum margin to subdivision edges for from_xyz samples."""
    if x == 0.0 and y == 0.0:
        return 0.0
    half_pi = math.pi / 2.0
    if x < 0.0 and y <= 0.0:
        t = math.atan2(abs(y), abs(x)) / half_pi
    elif x >= 0.0 and y < 0.0:
        t = math.atan2(abs(x), abs(y)) / half_pi
    elif x > 0.0 and y >= 0.0:
        t = math.atan2(abs(y), abs(x)) / half_pi
    else:
        t = math.atan2(abs(x), abs(y)) / half_pi
    m = max(abs(x), abs(y), abs(z))
    xp, yp, zp = x / m, y / m, z / m
    r_xy = math.hypot(xp, yp)
    norm = math.hypot(r_xy, zp)
    s = (r_xy / norm) / math.sqrt(1.0 + (abs(zp) / norm))
    u = s * t
    v = s * (1.0 - t)
    min_margin = min(u, v, 1.0 - (u + v))
    for _ in range(len(code) - 1):
        bu = 4.0 * u
        bv = 4.0 * v
        r = min(3, math.floor(bu + bv))
        i = min(3, math.floor(bu))
        j = min(r - i, math.floor(bv))
        if i + j == r:
            u = bu - i
            v = bv - j
        else:
            u = 1.0 - (bv - j)
            v = 1.0 - (bu - i)
        min_margin = min(min_margin, u, v, 1.0 - (u + v))
    return min_margin


def _header(description: str, include_tolerances: bool = True) -> dict[str, Any]:
    doc: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "spec_version": SPEC_VERSION,
        "spec_ref": "SPEC.md §5",
        "description": description,
    }
    if include_tolerances:
        doc["tolerances"] = dict(TOLERANCES)
    return doc


def _build_coordinates() -> dict[str, Any]:
    rng = random.Random(20260402)

    from_lat_lon: list[dict[str, Any]] = []

    def add_ll(lat: float, lon: float, precision: int, category: str, note: str) -> None:
        code = hexzone.from_lat_lon(lat, lon, precision)
        from_lat_lon.append(
            {
                "category": category,
                "description": note,
                "lat": _encode_float_input(lat),
                "lon": _encode_float_input(lon),
                "precision": precision,
                "expected": code,
            }
        )

    # Poles across longitudes and precisions
    pole_lons = (-180.0, -135.0, -90.0, -45.0, 0.0, 45.0, 90.0, 135.0, 180.0)
    for p in (1, 4, 8, 12, 16):
        for lon in pole_lons:
            add_ll(90.0, lon, p, "pole", f"North pole at lon={lon}")
            add_ll(-90.0, lon, p, "pole", f"South pole at lon={lon}")

    # Equator (0.0 and -0.0) and slightly south across octant meridians
    for lon in (-180.0, -90.0, 0.0, 90.0, 180.0):
        add_ll(0.0, lon, 1, "equator_meridian", f"Equator (+0.0) at lon={lon}")
        add_ll(-0.0, lon, 1, "equator_meridian", f"Equator (-0.0) at lon={lon}")
        add_ll(-0.1, lon, 1, "equator_meridian", f"Just south of equator at lon={lon}")

    # Prime / ±90 / ±180 meridians at mid-latitudes and antimeridian wrap
    for lat in (45.0, -45.0, 0.001, -0.001):
        for lon in (-180.0, -90.0, 0.0, 90.0, 180.0):
            cat = "antimeridian_wrap" if lon == 180.0 else "meridian"
            add_ll(lat, lon, 6, cat, f"Meridian point lat={lat}, lon={lon}")

    # +180 wrap at higher precisions
    for lat, p in ((0.0, 4), (0.0, 16), (35.0, 12), (-35.0, 12)):
        add_ll(lat, 180.0, p, "antimeridian_wrap", f"+180 wrap to -180 at lat={lat}, p={p}")

    # Exact dyadic boundaries & u + v == 1 equator vertices
    dyadic_cases = [
        (0.0, -168.75, 4, "t=1/8, exact u+v=1"),
        (0.0, -157.5, 3, "t=1/4, exact u+v=1"),
        (0.0, -135.0, 1, "t=1/2, exact u+v=1"),
        (0.0, -135.0, 2, "t=1/2, exact u+v=1"),
        (0.0, -135.0, 4, "t=1/2, exact u+v=1"),
        (0.0, -135.0, 8, "t=1/2, exact u+v=1"),
        (0.0, -135.0, 16, "t=1/2, exact u+v=1"),
        (0.0, -112.5, 3, "t=3/4, exact u+v=1"),
        (0.0, -101.25, 4, "t=7/8, exact u+v=1"),
        (0.0, -78.75, 4, "octant 2 t=1/8"),
        (0.0, -45.0, 4, "octant 2 t=1/2"),
        (0.0, 22.5, 4, "octant 3 t=1/4"),
        (0.0, 45.0, 4, "octant 3 t=1/2"),
        (0.0, 112.5, 4, "octant 4 t=1/4"),
        (0.0, 135.0, 4, "octant 4 t=1/2"),
        (0.0, 157.5, 4, "octant 4 t=3/4"),
        (0.0, 168.75, 4, "octant 4 t=7/8"),
        # Southern-hemisphere, interior, and inverted-triangle dyadic boundaries
        (-0.0, -135.0, 4, "lat=-0.0 stays northern octant 1, t=1/2"),
        (-0.0, 45.0, 4, "lat=-0.0 stays northern octant 3, t=1/2"),
        (0.0, -0.0, 1, "lon=-0.0 maps to octant 3"),
        (0.0, -0.0, 4, "lon=-0.0 maps to octant 3 at p=4"),
        (-45.0, -135.0, 4, "Southern octant 5 interior dyadic t=1/2"),
        (-45.0, -135.0, 8, "Southern octant 5 interior dyadic t=1/2 at p=8"),
        (-30.0, -45.0, 4, "Southern octant 6 dyadic t=1/2"),
        (-30.0, 45.0, 6, "Southern octant 7 inverted-region dyadic t=1/2"),
        (-45.0, 135.0, 4, "Southern octant 8 dyadic t=1/2"),
        (30.0, 112.5, 5, "Northern interior t=1/4"),
        (30.0, -157.5, 5, "Northern interior t=1/4"),
        (-30.0, -157.5, 4, "Southern octant 5 interior dyadic t=1/4"),
        (-30.0, -112.5, 4, "Southern octant 5 interior dyadic t=3/4"),
        (30.0, -135.0, 4, "Northern interior row-2 dyadic t=1/2"),
        (-30.0, -135.0, 4, "Southern interior row-2 dyadic t=1/2"),
    ]
    for lat, lon, p, note in dyadic_cases:
        add_ll(lat, lon, p, "dyadic_boundary", note)

    # Near-pole non-polar forward vectors (catches catastrophic cancellation in sqrt(1 - |sin(lat)|))
    near_pole_ll = [
        (89.999999, 0.0, 16, "Near north pole non-polar lat=89.999999"),
        (-89.999999, 45.0, 16, "Near south pole non-polar lat=-89.999999"),
        (89.999999, -135.0, 12, "Near north pole non-polar octant 1"),
    ]
    for lat, lon, p, note in near_pole_ll:
        add_ll(lat, lon, p, "near_pole", note)

    # P0 math regression vectors (SPEC.md §2.2 exact degree quadrant thresholds)
    regression_ll = [
        (0.0, -1e-15, 4, "lon=-1e-15 must stay in octant 2, not round to 3"),
        (45.0, -1e-15, 8, "lon=-1e-15 at mid-lat must stay in octant 2"),
        (0.0, 90.0 - 1.4210854715202004e-14, 4, "lon 1 ULP below 90.0 stays in octant 3"),
        (30.0, 90.0 - 1.4210854715202004e-14, 8, "lon 1 ULP below 90.0 at lat=30 stays in octant 3"),
        (0.0, 179.99999999999997, 4, "lon 1 ULP below +180.0 stays in octant 4"),
        (-25.0, 179.99999999999997, 8, "lon 1 ULP below +180.0 south stays in octant 8"),
    ]
    for lat, lon, p, note in regression_ll:
        add_ll(lat, lon, p, "regression", note)

    # Well-known real-world points
    landmarks = [
        (0.0, 0.0, "Null Island"),
        (40.7128, -74.0060, "New York City"),
        (51.5074, -0.1278, "London"),
        (35.6762, 139.6503, "Tokyo"),
        (-33.8688, 151.2093, "Sydney"),
        (-23.5505, -46.6333, "Sao Paulo"),
        (64.1466, -21.9426, "Reykjavik"),
        (-33.9249, 18.4241, "Cape Town"),
        (1.3521, 103.8198, "Singapore"),
        (-0.1807, -78.4678, "Quito"),
        (-77.8463, 166.6682, "McMurdo Station"),
        (37.7749, -122.4194, "San Francisco"),
    ]
    for lat, lon, name in landmarks:
        for p in (1, 4, 8, 12, 16):
            add_ll(lat, lon, p, "landmark", name)

    # Seeded random points across every precision 1..16 (well away from seams)
    for p in range(1, 17):
        collected = 0
        while collected < 5:
            u_rand = rng.uniform(-0.999, 0.999)
            lat = math.degrees(math.asin(u_rand))
            lon = rng.uniform(-179.999, 179.999)
            code = hexzone.from_lat_lon(lat, lon, p)
            if p >= 2 and _sample_uv_distance_to_edge(code, lat, lon) < 1e-3:
                continue
            add_ll(lat, lon, p, "random", f"Seeded random point #{collected + 1} at p={p}")
            collected += 1

    # from_xyz vectors
    from_xyz: list[dict[str, Any]] = []

    def add_xyz(
        x: float, y: float, z: float, precision: int, category: str, note: str
    ) -> None:
        code = hexzone.from_xyz(x, y, z, precision)
        from_xyz.append(
            {
                "category": category,
                "description": note,
                "x": _encode_float_input(x),
                "y": _encode_float_input(y),
                "z": _encode_float_input(z),
                "precision": precision,
                "expected": code,
            }
        )

    # Poles (unit and non-unit)
    for p in (1, 4, 8, 12, 16):
        add_xyz(0.0, 0.0, 1.0, p, "pole", "North pole unit")
        add_xyz(0.0, 0.0, -1.0, p, "pole", "South pole unit")
        add_xyz(0.0, 0.0, 5.0, p, "pole_non_unit", "North pole scaled (z=5)")
        add_xyz(0.0, 0.0, -42.5, p, "pole_non_unit", "South pole scaled (z=-42.5)")
    add_xyz(-0.0, -0.0, -1e-300, 12, "pole_tiny", "South pole with -0.0 x/y and tiny -z")
    add_xyz(-0.0, -0.0, 1e-300, 12, "pole_tiny", "North pole with -0.0 x/y and tiny +z")

    # All 4 quadrant axes & octant meridians
    axis_cases = [
        (-1.0, 0.0, 0.0, 1, "octant 1 equator axis (-x)"),
        (0.0, -1.0, 0.0, 1, "octant 2 equator axis (-y)"),
        (1.0, 0.0, 0.0, 1, "octant 3 equator axis (+x)"),
        (0.0, 1.0, 0.0, 1, "octant 4 equator axis (+y)"),
        (-1.0, 0.0, -0.0, 1, "octant 1 equator axis with z=-0.0"),
        (0.0, -1.0, -0.0, 1, "octant 2 equator axis with z=-0.0"),
        (1.0, 0.0, -0.0, 1, "octant 3 equator axis with z=-0.0"),
        (0.0, 1.0, -0.0, 1, "octant 4 equator axis with z=-0.0"),
        (-1.0, 0.0, -1e-6, 1, "octant 5 just south of -x axis"),
        (0.0, -1.0, -1e-6, 1, "octant 6 just south of -y axis"),
        (1.0, 0.0, -1e-6, 1, "octant 7 just south of +x axis"),
        (0.0, 1.0, -1e-6, 1, "octant 8 just south of +y axis"),
        (-1.0, 0.0, 1e-6, 4, "octant 1 just north of -x axis"),
        (0.0, -1.0, 1e-6, 4, "octant 2 just north of -y axis"),
        (1.0, 0.0, 1e-6, 4, "octant 3 just north of +x axis"),
        (0.0, 1.0, 1e-6, 4, "octant 4 just north of +y axis"),
        # Equatorial octahedral vertices at p > 1 and signed-zero axes
        (-1.0, 0.0, 0.0, 4, "octant 1 equator vertex (-x) at p=4"),
        (0.0, -1.0, 0.0, 4, "octant 2 equator vertex (-y) at p=4"),
        (1.0, 0.0, 0.0, 4, "octant 3 equator vertex (+x) at p=4"),
        (0.0, 1.0, 0.0, 4, "octant 4 equator vertex (+y) at p=4"),
        (-1.0, 0.0, 0.0, 8, "octant 1 equator vertex (-x) at p=8"),
        (0.0, -1.0, 0.0, 8, "octant 2 equator vertex (-y) at p=8"),
        (1.0, 0.0, 0.0, 8, "octant 3 equator vertex (+x) at p=8"),
        (0.0, 1.0, 0.0, 8, "octant 4 equator vertex (+y) at p=8"),
        (-1.0, -0.0, -0.0, 4, "signed-zero (-1, -0, -0)"),
        (1.0, -0.0, -0.0, 4, "signed-zero (1, -0, -0)"),
        (-0.0, -1.0, -0.0, 4, "signed-zero (-0, -1, -0)"),
        (-0.0, 1.0, -0.0, 4, "signed-zero (-0, 1, -0)"),
    ]
    for x, y, z, p, note in axis_cases:
        add_xyz(x, y, z, p, "axis_meridian", note)

    # Near-pole non-polar forward vectors (catches catastrophic cancellation in sqrt(1 - |z|/norm))
    near_pole_xyz = [
        (1e-8, 2e-8, 1.0, 16, "Near north pole non-polar xyz=(1e-8, 2e-8, 1.0)"),
        (1e-8, 2e-8, -1.0, 16, "Near south pole non-polar xyz=(1e-8, 2e-8, -1.0)"),
    ]
    for x, y, z, p, note in near_pole_xyz:
        add_xyz(x, y, z, p, "near_pole", note)

    # P0 math regression vectors (SPEC.md §2.2 seam sign + hypot overflow prescaling)
    regression_xyz = [
        (-1.0, 1e-17, 0.0, 4, "(-1, +1e-17, 0) stays in octant 4"),
        (-1.0, -1e-17, 0.0, 4, "(-1, -1e-17, 0) stays in octant 1"),
        (-1.0, 1e-17, 0.5, 8, "(-1, +1e-17, 0.5) stays in octant 4"),
        (-1.0, -1e-17, -0.5, 8, "(-1, -1e-17, -0.5) stays in octant 5"),
        (1.5e308, 1.5e308, 1.5e308, 12, "Near DBL_MAX vector requires max-component prescaling"),
        (-1.5e308, 1.5e308, -1.5e308, 8, "Near DBL_MAX negative vector requires max-component prescaling"),
    ]
    for x, y, z, p, note in regression_xyz:
        add_xyz(x, y, z, p, "regression", note)

    # Diagonal, arbitrary non-unit, and extreme finite magnitudes
    diag_cases = [
        (-1.0, -1.0, 0.0, 8, "dyadic_diagonal", "Matches from_lat_lon(0, -135, 8)"),
        (1.0, -1.0, 1.0, 12, "diagonal", "Octant 2 unit-cube diagonal"),
        (1e300, -1e300, 1e300, 12, "extreme_large", "Large finite scale invariance"),
        (1e-300, -1e-300, 1e-300, 12, "extreme_small", "Small finite scale invariance"),
        (3.0, 4.0, 5.0, 10, "non_unit", "Arbitrary non-unit vector in octant 3"),
        (-2.5, 1.25, -0.75, 10, "non_unit", "Arbitrary non-unit vector in octant 8"),
        (1e-150, 2e-150, -3e-150, 12, "extreme_small", "Small non-unit vector in octant 7"),
        (-1e150, 2e150, -3e150, 12, "extreme_large", "Large non-unit vector in octant 8"),
        (10.0, 0.0, 10.0, 6, "meridian_diagonal", "Prime meridian 45 deg north"),
        (0.0, -7.5, -7.5, 6, "meridian_diagonal", "-90 meridian 45 deg south"),
    ]
    for x, y, z, p, cat, note in diag_cases:
        add_xyz(x, y, z, p, cat, note)

    # Seeded random non-unit xyz vectors across every precision 1..16
    for p in range(1, 17):
        collected = 0
        while collected < 5:
            ux = rng.gauss(0.0, 1.0)
            uy = rng.gauss(0.0, 1.0)
            uz = rng.gauss(0.0, 1.0)
            if math.hypot(ux, uy, uz) < 0.1:
                continue
            scale = 10.0 ** rng.uniform(-6.0, 6.0)
            x, y, z = ux * scale, uy * scale, uz * scale
            code = hexzone.from_xyz(x, y, z, p)
            if p >= 2 and _sample_xyz_distance_to_edge(code, x, y, z) < 1e-3:
                continue
            add_xyz(x, y, z, p, "random", f"Seeded random non-unit xyz #{collected + 1} at p={p}")
            collected += 1

    # to_lat_lon and to_xyz
    sample_codes: list[tuple[str, str, str]] = []
    for o in "12345678":
        sample_codes.append((o, "octant", f"Octant {o} centroid"))
    for code, note in [
        ("1000", "North pole-touching p=4"),
        ("4000", "North pole-touching octant 4 p=4"),
        ("5000", "South pole-touching p=4"),
        ("8000", "South pole-touching octant 8 p=4"),
        ("1" + "0" * 15, "North pole-touching p=16"),
        ("5" + "0" * 15, "South pole-touching p=16"),
    ]:
        sample_codes.append((code, "pole_touching", note))
    for code, note in [
        ("19", "Equator-touching west corner p=2"),
        ("1b", "Equator-touching upright p=2"),
        ("1d", "Equator-touching upright p=2"),
        ("1f", "Equator-touching east corner p=2"),
        ("59", "South equator-touching west corner p=2"),
        ("5b", "South equator-touching upright p=2"),
        ("5d", "South equator-touching upright p=2"),
        ("5f", "South equator-touching east corner p=2"),
        ("4f", "Antimeridian + equator touching p=2"),
        ("8f", "Antimeridian + south equator touching p=2"),
        ("3999", "Equator-touching p=4"),
        ("7999", "South equator-touching p=4"),
    ]:
        sample_codes.append((code, "equator_touching", note))

    # Interior & inverted zones spanning every precision 1..16
    full_upright = "3a4c9e2b70f384d2"
    full_inverted = "65173d9f0e2c4b8a"
    for p in range(2, 17):
        sample_codes.append((full_upright[:p], "precision_sweep", f"Precision {p} sample A"))
        sample_codes.append((full_inverted[:p], "precision_sweep", f"Precision {p} sample B"))

    # Add explicit formatted/uppercase, URI, and triangle-prefixed input checks
    sample_codes.append(("1A4C9-E2B70-F3", "formatted_input", "Hyphenated uppercase input"))
    sample_codes.append(("  5-0 0-F  ", "formatted_input", "Spaced hyphenated uppercase input"))
    sample_codes.append(("hexzone:1a4c9-e2b70", "uri_input", "Valid hexzone: URI input"))
    sample_codes.append(("\u25b31a4c9-e2b70", "triangle_input", "Valid triangle-prefixed input"))

    to_lat_lon: list[dict[str, Any]] = []
    to_xyz: list[dict[str, Any]] = []
    for code, cat, note in sample_codes:
        lat, lon = hexzone.to_lat_lon(code)
        xyz = hexzone.to_xyz(code)
        assert _check_no_negative_zero((lat, lon)), f"-0.0 in to_lat_lon({code!r})"
        assert _check_no_negative_zero(xyz), f"-0.0 in to_xyz({code!r})"
        to_lat_lon.append(
            {
                "category": cat,
                "description": note,
                "code": code,
                "expected": [lat, lon],
                "assert_no_negative_zero": True,
            }
        )
        to_xyz.append(
            {
                "category": cat,
                "description": note,
                "code": code,
                "expected": [xyz[0], xyz[1], xyz[2]],
                "assert_no_negative_zero": True,
            }
        )

    doc = _header(
        "Canonical coordinate conversion vectors (from_lat_lon, from_xyz, to_lat_lon, to_xyz)."
    )
    doc["from_lat_lon"] = from_lat_lon
    doc["from_xyz"] = from_xyz
    doc["to_lat_lon"] = to_lat_lon
    doc["to_xyz"] = to_xyz
    return doc


def _build_geometry() -> dict[str, Any]:
    bounds_codes: list[tuple[str, str, str]] = []
    for o in "12345678":
        bounds_codes.append((o, "octant", f"Octant {o} bounds"))

    for code, cat, note in [
        ("10", "upright", "Upright child of octant 1"),
        ("12", "inverted", "Inverted child of octant 1"),
        ("15", "inverted", "Inverted child row 2"),
        ("3a", "inverted", "Inverted child in octant 3"),
        ("6e", "inverted", "Inverted child in southern octant 6"),
        ("7c", "inverted", "Inverted child in southern octant 7"),
        ("100", "pole_touching", "North pole-touching p=3"),
        ("400", "pole_touching", "North pole-touching octant 4 p=3"),
        ("500", "pole_touching", "South pole-touching p=3"),
        ("800", "pole_touching", "South pole-touching octant 8 p=3"),
        ("1" + "0" * 15, "pole_touching", "North pole-touching p=16"),
        ("5" + "0" * 15, "pole_touching", "South pole-touching p=16"),
        ("59", "equator_touching", "South equator-touching west p=2"),
        ("5b", "equator_touching", "South equator-touching mid p=2"),
        ("5d", "equator_touching", "South equator-touching mid p=2"),
        ("5f", "equator_touching", "South equator-touching east p=2"),
        ("79", "equator_touching", "South equator-touching octant 7 p=2"),
        ("4f", "antimeridian", "Closed [90, 180] in octant 4 p=2"),
        ("4fff", "antimeridian", "Closed [90, 180] in octant 4 p=4"),
        ("8f", "antimeridian", "Closed [90, 180] in octant 8 p=2"),
        ("8fff", "antimeridian", "Closed [90, 180] in octant 8 p=4"),
        ("4" + "f" * 15, "antimeridian", "Closed [90, 180] in octant 4 p=16"),
        ("8" + "f" * 15, "antimeridian", "Closed [90, 180] in octant 8 p=16"),
        ("19", "antimeridian_west", "Closed [-180, -90] in octant 1 p=2"),
        ("1999", "antimeridian_west", "Closed [-180, -90] in octant 1 p=4"),
        ("5999", "antimeridian_west", "Closed [-180, -90] in octant 5 p=4"),
        ("1A-4C", "formatted_input", "Formatted uppercase input"),
        ("hexzone:1A-4C", "uri_input", "Valid hexzone: URI input"),
        ("\u25b3 1A-4C", "triangle_input", "Valid triangle-prefixed input"),
    ]:
        bounds_codes.append((code, cat, note))

    # Ensure every precision 1..16 is represented
    chain = "2b5c8a1f3d0e6794"
    for p in range(2, 17):
        bounds_codes.append((chain[:p], "precision_sweep", f"Precision {p} zone"))

    bounds: list[dict[str, Any]] = []
    bounds_xyz: list[dict[str, Any]] = []
    for code, cat, note in bounds_codes:
        b = hexzone.bounds(code)
        bx = hexzone.bounds_xyz(code)
        assert _check_no_negative_zero(b), f"-0.0 in bounds({code!r})"
        assert _check_no_negative_zero(bx), f"-0.0 in bounds_xyz({code!r})"
        bounds.append(
            {
                "category": cat,
                "description": note,
                "code": code,
                "expected": [[lat, lon] for lat, lon in b],
                "assert_no_negative_zero": True,
            }
        )
        bounds_xyz.append(
            {
                "category": cat,
                "description": note,
                "code": code,
                "expected": [[x, y, z] for x, y, z in bx],
                "assert_no_negative_zero": True,
            }
        )

    boundary_targets = [
        ("1", "octant", "Octant 1"),
        ("4", "antimeridian", "Octant 4 closed [90, 180]"),
        ("5", "octant", "Octant 5 southern equator"),
        ("8", "antimeridian", "Octant 8 closed [90, 180]"),
        ("3a", "inverted", "Inverted interior zone"),
        ("35", "inverted", "Inverted zone"),
        ("100", "pole_touching", "North pole-touching p=3"),
        ("500", "pole_touching", "South pole-touching p=3"),
        ("79", "equator_touching", "Equator-touching southern zone"),
        ("4fff", "antimeridian", "Antimeridian non-polar p=4"),
        ("8fff", "antimeridian", "Antimeridian non-polar south p=4"),
        ("1a4c9e2b70f384d2", "precision_16", "Precision 16 zone"),
        ("  1A-4C  ", "formatted_input", "Formatted uppercase input"),
    ]
    boundary: list[dict[str, Any]] = []
    boundary_xyz: list[dict[str, Any]] = []
    for code, cat, note in boundary_targets:
        for segs in (1, 2, 3, 4, 5):
            ring = hexzone.boundary(code, segs)
            ring_xyz = hexzone.boundary_xyz(code, segs)
            assert _check_no_negative_zero(ring), f"-0.0 in boundary({code!r}, {segs})"
            assert _check_no_negative_zero(ring_xyz), f"-0.0 in boundary_xyz({code!r}, {segs})"
            boundary.append(
                {
                    "category": cat,
                    "description": f"{note} (segments_per_edge={segs})",
                    "code": code,
                    "segments_per_edge": segs,
                    "expected": [[lat, lon] for lat, lon in ring],
                    "assert_no_negative_zero": True,
                }
            )
            boundary_xyz.append(
                {
                    "category": cat,
                    "description": f"{note} (segments_per_edge={segs})",
                    "code": code,
                    "segments_per_edge": segs,
                    "expected": [[x, y, z] for x, y, z in ring_xyz],
                    "assert_no_negative_zero": True,
                }
            )

    shared_edge_pairs = [
        {"a": "3a", "b": "3b", "segments_per_edge": 4, "description": "Same-parent west/east edge"},
        {"a": "3a", "b": "34", "segments_per_edge": 4, "description": "Same-parent base edge (3a <-> 34)"},
        {"a": "1", "b": "2", "segments_per_edge": 4, "description": "Octant meridian shared edge"},
        {"a": "1", "b": "5", "segments_per_edge": 4, "description": "Equator shared edge"},
        {"a": "4", "b": "1", "segments_per_edge": 4, "description": "Antimeridian shared edge (in xyz)"},
        {"a": "2b5c", "b": hexzone.edge_neighbors("2b5c")[0], "segments_per_edge": 4, "description": "Higher-precision west edge"},
        {"a": "2b5c", "b": hexzone.edge_neighbors("2b5c")[1], "segments_per_edge": 4, "description": "Higher-precision east edge"},
        {"a": "2b5c", "b": hexzone.edge_neighbors("2b5c")[2], "segments_per_edge": 4, "description": "Higher-precision base edge"},
        {"a": "3a", "b": "3b", "segments_per_edge": 3, "description": "Same-parent edge with non-power-of-2 n=3"},
        {"a": "3a", "b": "34", "segments_per_edge": 5, "description": "Same-parent base edge with non-power-of-2 n=5"},
        {"a": "1", "b": "5", "segments_per_edge": 3, "description": "Equator shared edge with n=3"},
        {"a": "2b5c", "b": hexzone.edge_neighbors("2b5c")[0], "segments_per_edge": 5, "description": "Higher-precision west edge with n=5"},
    ]

    doc = _header(
        "Canonical zone geometry vectors (bounds, bounds_xyz, boundary, boundary_xyz, shared-edge symmetry)."
    )
    doc["bounds"] = bounds
    doc["bounds_xyz"] = bounds_xyz
    doc["boundary"] = boundary
    doc["boundary_xyz"] = boundary_xyz
    doc["shared_edge_pairs"] = shared_edge_pairs
    return doc


def _build_neighbors() -> dict[str, Any]:
    parent_chain = "1a4c9e2b70f384d2"
    parent_cases: list[dict[str, Any]] = []
    for o in "12345678":
        parent_cases.append({"code": o, "expected": None, "description": f"Octant {o} has no parent"})
    for p in range(2, 17):
        code = parent_chain[:p]
        parent_cases.append(
            {
                "code": code,
                "expected": hexzone.parent(code),
                "description": f"Precision {p} parent",
            }
        )
    parent_cases.append(
        {"code": "1A-4C", "expected": "1a4", "description": "Formatted uppercase input"}
    )
    parent_cases.append(
        {
            "code": "  1A4C9 - E2B70  F3 ",
            "expected": "1a4c9e2b70f",
            "description": "Spaced hyphenated uppercase input",
        }
    )

    children_cases = [
        {"code": "1", "expected": list(hexzone.children("1")), "description": "Octant 1"},
        {"code": "8", "expected": list(hexzone.children("8")), "description": "Octant 8"},
        {"code": "36", "expected": list(hexzone.children("36")), "description": "Upright zone"},
        {"code": "35", "expected": list(hexzone.children("35")), "description": "Inverted zone"},
        {
            "code": "1a4c9e2b",
            "expected": list(hexzone.children("1a4c9e2b")),
            "description": "Precision 8 zone",
        },
        {
            "code": "1a4c9e2b70f384d2",
            "expected": list(hexzone.children("1a4c9e2b70f384d2")),
            "description": "Precision 16 zone (children are p=17)",
        },
        {
            "code": "  3A-5  ",
            "expected": list(hexzone.children("3a5")),
            "description": "Formatted uppercase input",
        },
    ]

    neighbor_targets: list[tuple[str, str, str]] = []
    # All 8 octants at p=1 (3 vertex / 6 all)
    for o in "12345678":
        neighbor_targets.append((o, "octant_p1", f"Octant {o} (3 vertex / 6 all)"))

    # All 24 octahedral corner-touching zones at p=2 (7 vertex / 10 all)
    for o in "12345678":
        for d in ("0", "9", "f"):
            neighbor_targets.append(
                (o + d, "corner_p2", f"Octahedral corner-touching p=2 zone {o}{d}")
            )

    # Representative corner zones across p=3..16
    for idx, p in enumerate(range(3, 17)):
        d = "09f"[idx % 3]
        o = "12345678"[idx % 8]
        neighbor_targets.append(
            (o + d * (p - 1), "corner_high_p", f"Corner-touching zone p={p}")
        )
    # Also include all three corner types at p=16
    for o, d in (("1", "0"), ("5", "9"), ("8", "f")):
        neighbor_targets.append((o + d * 15, "corner_p16", f"Corner-touching p=16 ({o}{d}...)"))

    # Interior zones (9 vertex / 12 all) covering every edge transition type
    interior_cases = [
        ("36", "interior_upright", "Upright interior child (same-parent neighbors)"),
        ("35", "interior_inverted", "Inverted interior child (same-parent neighbors)"),
        ("32", "interior_inverted", "Inverted child row 1"),
        ("24", "octant_meridian_west", "Octant west meridian edge (same orientation)"),
        ("110", "octant_meridian_west", "Octant west meridian p=3 (same orientation)"),
        ("38", "octant_meridian_east", "Octant east meridian edge (same orientation)"),
        ("43f", "octant_meridian_east", "Octant east meridian p=3 (same orientation)"),
        ("324", "parent_edge_opposite", "Interior parent west edge (opposite orientation)"),
        ("361", "parent_edge_opposite", "Interior parent west edge 1<->8 (opposite orientation)"),
        ("364", "parent_edge_opposite", "Interior parent west edge 4<->3 (opposite orientation)"),
        ("323", "parent_edge_opposite", "Interior parent east edge 3<->4 (opposite orientation)"),
        ("328", "parent_edge_opposite", "Interior parent east edge 8<->1 (opposite orientation)"),
        ("210", "octant_meridian_west", "Octant west meridian p=3 (0<->0, same orientation)"),
        ("211", "octant_meridian_west", "Octant west meridian p=3 (1<->3, same orientation)"),
        ("333", "octant_meridian_east", "Octant east meridian p=3 (3<->1, same orientation)"),
        ("360", "parent_edge_opposite", "Interior parent west edge 0<->f (opposite orientation)"),
        ("369", "parent_edge_opposite", "Interior parent west edge 9<->0 (opposite orientation)"),
        ("1a9", "parent_base_edge", "Base edge across parents (9<->9)"),
        ("1ab", "parent_base_edge", "Base edge across parents (b<->b)"),
        ("1ad", "parent_base_edge", "Base edge across parents (d<->d)"),
        ("1af", "parent_base_edge", "Base edge across parents (f<->f)"),
        ("1b", "equator_crossing", "North equator-touching interior zone"),
        ("1d", "equator_crossing", "North equator-touching interior zone"),
        ("5b", "equator_crossing", "South equator-touching interior zone"),
        ("5d", "equator_crossing", "South equator-touching interior zone"),
        ("1a4c9e2b70f384d2", "interior_p16", "Interior zone at p=16"),
        ("1a4c9e2b70f384d2a", "extended_p17", "Extended precision p=17 neighbor check"),
        ("1a4c9e2b70f384d2abcd", "extended_p20", "Extended precision p=20 neighbor check"),
        ("  3A-5F  ", "formatted_input", "Formatted uppercase neighbor input"),
        ("hexzone:3a-5f", "uri_input", "Valid hexzone: URI neighbor input"),
        ("\u25b33a-5f", "triangle_input", "Valid triangle-prefixed neighbor input"),
    ]
    neighbor_targets.extend(interior_cases)

    # Deduplicate while preserving order
    seen: set[str] = set()
    neighbors: list[dict[str, Any]] = []
    for code, cat, note in neighbor_targets:
        if code in seen:
            continue
        seen.add(code)
        en = list(hexzone.edge_neighbors(code))
        vn = list(hexzone.vertex_neighbors(code))
        an = list(hexzone.all_neighbors(code))
        neighbors.append(
            {
                "category": cat,
                "description": note,
                "code": code,
                "edge_neighbors": en,
                "vertex_neighbors": vn,
                "all_neighbors": an,
            }
        )

    doc = _header(
        "Canonical hierarchy and neighbor vectors (parent, children, edge_neighbors, vertex_neighbors, all_neighbors).",
        include_tolerances=False,
    )
    doc["parent"] = parent_cases
    doc["children"] = children_cases
    doc["neighbors"] = neighbors
    return doc


def _build_codec() -> dict[str, Any]:
    normalize_cases = [
        {"input": "1", "expected": "1", "description": "Canonical p=1"},
        {"input": "8", "expected": "8", "description": "Canonical p=1 max octant"},
        {"input": "1a4c9e2b70f384d2", "expected": "1a4c9e2b70f384d2", "description": "Canonical p=16"},
        {"input": "1A4C9-E2B70-F3", "expected": "1a4c9e2b70f3", "description": "Display grouped uppercase"},
        {"input": "  1a 4c-9 -- e2b 70 f3  ", "expected": "1a4c9e2b70f3", "description": "Arbitrary ASCII hyphens and spaces"},
        {"input": "---- 1 - A - F ----", "expected": "1af", "description": "Leading/trailing/repeated separators"},
        {"input": "80123456789ABCDEF", "expected": "80123456789abcdef", "description": "All uppercase hex digits (p=17)"},
        {"input": "5-A-b-C-d-E-f", "expected": "5abcdef", "description": "Mixed case with hyphens"},
        {"input": "hexzone:1a4c9e2b70f3", "expected": "1a4c9e2b70f3", "description": "Canonical hexzone: URI"},
        {"input": "HEXZONE:1A4C9-E2B70-F3", "expected": "1a4c9e2b70f3", "description": "Uppercase hexzone: URI with grouping"},
        {"input": "HexZone: 1a 4c-9", "expected": "1a4c9", "description": "Mixed-case hexzone: URI with spaces and hyphens"},
        {"input": "  hexzone:1a4c  ", "expected": "1a4c", "description": "ASCII-space-padded hexzone: URI"},
        {"input": "\u25b31a4c9-e2b70-f3", "expected": "1a4c9e2b70f3", "description": "Canonical white triangle display format"},
        {"input": "\u25b3 1a4c9-e2b70-f3", "expected": "1a4c9e2b70f3", "description": "White triangle prefix with optional space"},
        {"input": "  \u03941A4C9-E2B70-F3  ", "expected": "1a4c9e2b70f3", "description": "Greek Delta triangle prefix"},
        {"input": "\u2206 1a4c9", "expected": "1a4c9", "description": "Increment triangle prefix"},
        {"input": "\u25b21a4c9", "expected": "1a4c9", "description": "Black up-pointing triangle prefix"},
        {"input": "\u25b51a4c9", "expected": "1a4c9", "description": "White small up triangle prefix"},
        {"input": "\u25b41a4c9", "expected": "1a4c9", "description": "Black small up triangle prefix"},
        {"input": "\u25bd 1a4c9", "expected": "1a4c9", "description": "White down-pointing triangle prefix"},
        {"input": "\u25bc 1a4c9", "expected": "1a4c9", "description": "Black down-pointing triangle prefix"},
        {"input": "\u25bf1a4c9", "expected": "1a4c9", "description": "White small down triangle prefix"},
        {"input": "\u25be1a4c9", "expected": "1a4c9", "description": "Black small down triangle prefix"},
        {"input": "\u25c1 1a4c9", "expected": "1a4c9", "description": "White left-pointing triangle prefix"},
        {"input": "\u25c0 1a4c9", "expected": "1a4c9", "description": "Black left-pointing triangle prefix"},
        {"input": "\u25b7 1a4c9", "expected": "1a4c9", "description": "White right-pointing triangle prefix"},
        {"input": "\u25b6 1a4c9", "expected": "1a4c9", "description": "Black right-pointing triangle prefix"},
        {"input": "\u25ec 1a4c9", "expected": "1a4c9", "description": "Triangle with dot prefix"},
        {"input": "\u27c1 1a4c9", "expected": "1a4c9", "description": "Nested white triangle prefix"},
        # Accepted ABNF edge cases (SPEC.md §3)
        {"input": "hexzone:-1a", "expected": "1a", "description": "ABNF: hyphen after hexzone: prefix"},
        {"input": "\u25b3-1a", "expected": "1a", "description": "ABNF: hyphen after triangle prefix"},
        {"input": "---1a4c---", "expected": "1a4c", "description": "ABNF: leading and trailing hyphens"},
        {"input": "hexzone: 1a4c", "expected": "1a4c", "description": "ABNF: space after hexzone: prefix"},
    ]

    is_valid_cases: list[dict[str, Any]] = [
        # Valid normalized & formatted
        {"input": "1", "expected": True, "category": "valid", "description": "Canonical p=1"},
        {"input": "8", "expected": True, "category": "valid", "description": "Canonical p=1"},
        {"input": "1A4C9-E2B70-F3", "expected": True, "category": "valid", "description": "Formatted uppercase"},
        {"input": " 2 a b ", "expected": True, "category": "valid", "description": "Spaces and uppercase"},
        {"input": "5-0-0", "expected": True, "category": "valid", "description": "Hyphenated"},
        {"input": "---- 1 - A - F ----", "expected": True, "category": "valid", "description": "Repeated separators"},
        {"input": "1" + "0" * 16, "expected": True, "category": "valid", "description": "Extended precision p=17"},
        {"input": "hexzone:1", "expected": True, "category": "valid_uri", "description": "Minimal hexzone: URI"},
        {"input": "HEXZONE:1A4C9-E2B70-F3", "expected": True, "category": "valid_uri", "description": "Uppercase formatted hexzone: URI"},
        {"input": "  HexZone: 2 a b  ", "expected": True, "category": "valid_uri", "description": "Padded mixed-case hexzone: URI"},
        {"input": "\u25b3 1a4c9-e2b70-f3", "expected": True, "category": "valid_triangle", "description": "Canonical white triangle prefix"},
        {"input": "\u0394 1a4c9", "expected": True, "category": "valid_triangle", "description": "Greek Delta prefix"},
        {"input": "\u22061a4c9", "expected": True, "category": "valid_triangle", "description": "Increment operator prefix"},
        {"input": "\u25b2 1a4c9", "expected": True, "category": "valid_triangle", "description": "Black up triangle prefix"},
        {"input": "\u25b5 1a4c9", "expected": True, "category": "valid_triangle", "description": "White small up triangle prefix"},
        {"input": "\u25b4 1a4c9", "expected": True, "category": "valid_triangle", "description": "Black small up triangle prefix"},
        {"input": "\u25bd 1a4c9", "expected": True, "category": "valid_triangle", "description": "White down triangle prefix"},
        {"input": "\u25bc 1a4c9", "expected": True, "category": "valid_triangle", "description": "Black down triangle prefix"},
        {"input": "\u25bf 1a4c9", "expected": True, "category": "valid_triangle", "description": "White small down triangle prefix"},
        {"input": "\u25be 1a4c9", "expected": True, "category": "valid_triangle", "description": "Black small down triangle prefix"},
        {"input": "\u25c1 1a4c9", "expected": True, "category": "valid_triangle", "description": "White left triangle prefix"},
        {"input": "\u25c0 1a4c9", "expected": True, "category": "valid_triangle", "description": "Black left triangle prefix"},
        {"input": "\u25b7 1a4c9", "expected": True, "category": "valid_triangle", "description": "White right triangle prefix"},
        {"input": "\u25b6 1a4c9", "expected": True, "category": "valid_triangle", "description": "Black right triangle prefix"},
        {"input": "\u25ec 1a4c9", "expected": True, "category": "valid_triangle", "description": "Triangle with dot prefix"},
        {"input": "\u27c1 1a4c9", "expected": True, "category": "valid_triangle", "description": "Nested white triangle prefix"},
        # Empty & separator-only
        {"input": "", "expected": False, "category": "empty", "description": "Empty string"},
        {"input": "   ", "expected": False, "category": "empty", "description": "Spaces only"},
        {"input": "---", "expected": False, "category": "empty", "description": "Hyphens only"},
        {"input": " - - ", "expected": False, "category": "empty", "description": "Mixed spaces and hyphens only"},
        {"input": "hexzone:", "expected": False, "category": "invalid_uri", "description": "Scheme prefix with empty code"},
        {"input": "hexzone:   ---", "expected": False, "category": "invalid_uri", "description": "Scheme prefix with separators only"},
        # Invalid octants
        {"input": "0", "expected": False, "category": "invalid_octant", "description": "Octant 0"},
        {"input": "9", "expected": False, "category": "invalid_octant", "description": "Octant 9"},
        {"input": "a", "expected": False, "category": "invalid_octant", "description": "Octant a"},
        {"input": "f", "expected": False, "category": "invalid_octant", "description": "Octant f"},
        {"input": "0123", "expected": False, "category": "invalid_octant", "description": "Leading 0"},
        {"input": "9abc", "expected": False, "category": "invalid_octant", "description": "Leading 9"},
        {"input": "hexzone:0", "expected": False, "category": "invalid_uri", "description": "URI with invalid octant 0"},
        # Invalid URI forms & schemes
        {"input": "hexzone://1a", "expected": False, "category": "invalid_uri", "description": "Authority slashes rejected"},
        {"input": "hexzone:hexzone:1a", "expected": False, "category": "invalid_uri", "description": "Duplicate URI prefix"},
        {"input": "hex-zone:1a", "expected": False, "category": "invalid_uri", "description": "Hyphen inside scheme"},
        {"input": "hexzone :1a", "expected": False, "category": "invalid_uri", "description": "Space before colon"},
        {"input": "-hexzone:1a", "expected": False, "category": "invalid_uri", "description": "Hyphen before scheme"},
        {"input": "hz:1a", "expected": False, "category": "invalid_uri", "description": "Short alias scheme rejected"},
        {"input": "geo:1a", "expected": False, "category": "invalid_uri", "description": "Other URI scheme rejected"},
        {"input": "hexzone:1a?p=4", "expected": False, "category": "invalid_uri", "description": "URI query string rejected"},
        {"input": "hexzone:1a#top", "expected": False, "category": "invalid_uri", "description": "URI fragment rejected"},
        {"input": "hexzone:/1a", "expected": False, "category": "invalid_uri", "description": "Single slash after scheme rejected"},
        {"input": "\nhexzone:1a", "expected": False, "category": "invalid_uri", "description": "Leading newline before scheme"},
        {"input": "hexzone:1a\n", "expected": False, "category": "invalid_uri", "description": "Trailing newline after URI"},
        {"input": "h\uff45xzone:1a", "expected": False, "category": "invalid_uri", "description": "Fullwidth 'e' inside scheme"},
        # Accepted ABNF edge cases (SPEC.md §3)
        {"input": "hexzone:-1a", "expected": True, "category": "valid_abnf", "description": "ABNF: hyphen after hexzone: prefix"},
        {"input": "\u25b3-1a", "expected": True, "category": "valid_abnf", "description": "ABNF: hyphen after triangle prefix"},
        {"input": "---1a4c---", "expected": True, "category": "valid_abnf", "description": "ABNF: leading and trailing hyphens"},
        {"input": "hexzone: 1a4c", "expected": True, "category": "valid_abnf", "description": "ABNF: space after hexzone: prefix"},
        # Invalid triangle / ASCII approximations / emoji
        {"input": "\u25b3", "expected": False, "category": "invalid_triangle", "description": "Triangle prefix with empty code"},
        {"input": "\u25b3\u25b3 1a", "expected": False, "category": "invalid_triangle", "description": "Duplicate triangle prefix"},
        {"input": "-\u25b31a", "expected": False, "category": "invalid_triangle", "description": "Hyphen before triangle prefix rejected"},
        {"input": "\U0001f53a1a", "expected": False, "category": "invalid_triangle", "description": "Emoji red triangle rejected"},
        {"input": "\u25b3\ufe0f1a", "expected": False, "category": "invalid_triangle", "description": "Triangle with variation selector rejected"},
        {"input": "hexzone:\u25b3 1a", "expected": False, "category": "invalid_triangle", "description": "Combined URI and triangle prefix"},
        {"input": "\u25b3 hexzone:1a", "expected": False, "category": "invalid_triangle", "description": "Combined triangle and URI prefix"},
        {"input": "1a\u25b32b", "expected": False, "category": "invalid_triangle", "description": "Triangle symbol inside code"},
        {"input": "^1a", "expected": False, "category": "invalid_triangle", "description": "ASCII caret rejected"},
        {"input": "|>1a", "expected": False, "category": "invalid_triangle", "description": "ASCII pipe-gt rejected"},
        {"input": ">1a", "expected": False, "category": "invalid_triangle", "description": "ASCII gt rejected"},
        {"input": "<1a", "expected": False, "category": "invalid_triangle", "description": "ASCII lt rejected"},
        # Disallowed characters & whitespace
        {"input": "0x1a", "expected": False, "category": "bad_char", "description": "0x prefix"},
        {"input": "1a_2b", "expected": False, "category": "bad_char", "description": "Underscore"},
        {"input": "1a.2b", "expected": False, "category": "bad_char", "description": "Dot"},
        {"input": "1a/2b", "expected": False, "category": "bad_char", "description": "Slash"},
        {"input": "1a:2b", "expected": False, "category": "bad_char", "description": "Colon inside code"},
        {"input": "1g", "expected": False, "category": "bad_char", "description": "Non-hex letter"},
        {"input": "1a\t2b", "expected": False, "category": "bad_whitespace", "description": "Tab"},
        {"input": "1a\n2b", "expected": False, "category": "bad_whitespace", "description": "Embedded newline"},
        {"input": "1a\r2b", "expected": False, "category": "bad_whitespace", "description": "Carriage return"},
        {"input": "1a\n", "expected": False, "category": "bad_whitespace", "description": "Trailing newline"},
        {"input": "\n1a", "expected": False, "category": "bad_whitespace", "description": "Leading newline"},
        # Unicode lookalikes & invisible control chars (SPEC.md §7)
        {"input": "1a\u200b2b", "expected": False, "category": "unicode", "description": "Zero-width space U+200B"},
        {"input": "\ufeff1a", "expected": False, "category": "unicode", "description": "BOM U+FEFF"},
        {"input": "1a\x002b", "expected": False, "category": "bad_char", "description": "NUL byte U+0000"},
        {"input": "1\u0430", "expected": False, "category": "unicode", "description": "Cyrillic small letter a U+0430"},
        {"input": "1\u0441", "expected": False, "category": "unicode", "description": "Cyrillic small letter es U+0441"},
        {"input": "\uff11a", "expected": False, "category": "unicode", "description": "Fullwidth digit one U+FF11"},
        {"input": "1a\u20132b", "expected": False, "category": "unicode", "description": "En dash U+2013"},
        {"input": "1a\u20142b", "expected": False, "category": "unicode", "description": "Em dash U+2014"},
        {"input": "1a\u22122b", "expected": False, "category": "unicode", "description": "Minus sign U+2212"},
        {"input": "1a\u00a02b", "expected": False, "category": "unicode", "description": "Non-breaking space U+00A0"},
        {"input": "1a\u20032b", "expected": False, "category": "unicode", "description": "Em space U+2003"},
        {"input": "1\uff41", "expected": False, "category": "unicode", "description": "Fullwidth 'a' U+FF41"},
        {"input": "1\u212a", "expected": False, "category": "unicode", "description": "Kelvin sign U+212A"},
        # JSON-native non-strings
        {"input": None, "expected": False, "category": "non_string", "description": "JSON null"},
        {"input": True, "expected": False, "category": "non_string", "description": "JSON true"},
        {"input": False, "expected": False, "category": "non_string", "description": "JSON false"},
        {"input": 123, "expected": False, "category": "non_string", "description": "JSON integer"},
        {"input": 1.5, "expected": False, "category": "non_string", "description": "JSON float"},
        {"input": [], "expected": False, "category": "non_string", "description": "JSON empty array"},
        {"input": ["1a"], "expected": False, "category": "non_string", "description": "JSON array with code"},
        {"input": {}, "expected": False, "category": "non_string", "description": "JSON empty object"},
        {"input": {"code": "1a"}, "expected": False, "category": "non_string", "description": "JSON object with code"},
    ]

    sample_21 = "1a4c9e2b70f384d2abcd9"
    format_cases: list[dict[str, Any]] = []
    for length in range(1, 17):
        raw = sample_21[:length]
        format_cases.append(
            {
                "input": raw,
                "expected": hexzone.format(raw),
                "length": length,
                "description": f"Length {length}",
            }
        )
    for length in (17, 20, 21):
        raw = sample_21[:length]
        format_cases.append(
            {
                "input": raw,
                "expected": hexzone.format(raw),
                "length": length,
                "description": f"Extended length {length}",
            }
        )
    format_cases.append(
        {
            "input": "1A4C9 E2B70-F384D2",
            "expected": "\u25b31a4c9-e2b70-f3-84d2",
            "length": 16,
            "description": "Formatted uppercase input",
        }
    )
    format_cases.append(
        {
            "input": "hexzone:1A4C9 E2B70-F384D2",
            "expected": "\u25b31a4c9-e2b70-f3-84d2",
            "length": 16,
            "description": "URI-prefixed formatted uppercase input",
        }
    )
    format_cases.append(
        {
            "input": "\u0394 1A4C9 E2B70-F384D2",
            "expected": "\u25b31a4c9-e2b70-f3-84d2",
            "length": 16,
            "description": "Delta-prefixed input normalizes to canonical white triangle",
        }
    )

    to_uri_cases: list[dict[str, Any]] = [
        {"input": "1", "expected": "hexzone:1", "description": "Octant root"},
        {"input": "1a4c9e2b70f3", "expected": "hexzone:1a4c9e2b70f3", "description": "Canonical p=12"},
        {"input": "1A4C9-E2B70-F3-84D2", "expected": "hexzone:1a4c9e2b70f384d2", "description": "Formatted uppercase p=16"},
        {"input": "HEXZONE:1A4C9-E2B70-F3", "expected": "hexzone:1a4c9e2b70f3", "description": "Already prefixed uppercase URI"},
        {"input": "  1a 4c 9  ", "expected": "hexzone:1a4c9", "description": "Space-separated code"},
        {"input": "1a4c9e2b70f384d2a", "expected": "hexzone:1a4c9e2b70f384d2a", "description": "Extended precision p=17 URI"},
        {"input": "1a4c9e2b70f384d2abcd", "expected": "hexzone:1a4c9e2b70f384d2abcd", "description": "Extended precision p=20 URI"},
    ]

    # FR-12 compact integer packing (JSON-safe strings!)
    int_codes: list[tuple[str, str]] = [
        ("1", "Octant 1"),
        ("2", "Octant 2"),
        ("3", "Octant 3"),
        ("4", "Octant 4"),
        ("5", "Octant 5"),
        ("6", "Octant 6"),
        ("7", "Octant 7"),
        ("8", "Octant 8"),
    ]
    sample_16 = "1a4c9e2b70f384d2"
    for p in range(2, 17):
        if p == 8:
            int_codes.append(("8fffffff", "Precision 8 max (32-bit boundary)"))
        elif p == 13:
            int_codes.append((sample_16[:13], "Precision 13 representative"))
            int_codes.append(("8ffffffffffff", "Precision 13 max"))
        elif p == 14:
            int_codes.append(("1fffffffffffff", "Precision 14 (2^53 - 1, max safe JS integer)"))
            int_codes.append(("20000000000000", "Precision 14 (exact 2^53 boundary)"))
            int_codes.append(("20000000000001", "Precision 14 (2^53 + 1, first unsafe JS integer)"))
            int_codes.append(("8fffffffffffff", "Precision 14 max"))
        elif p == 16:
            int_codes.append((sample_16, "Precision 16 representative"))
            int_codes.append(("8fffffffffffffff", "Max valid uint64 Hexzone code"))
        else:
            int_codes.append((sample_16[:p], f"Precision {p}"))

    to_int_cases: list[dict[str, Any]] = []
    from_int_cases: list[dict[str, Any]] = []
    for code, note in int_codes:
        val = hexzone.to_int(code)
        to_int_cases.append(
            {
                "code": code,
                "precision": len(code),
                "expected": str(val),
                "expected_hex": f"0x{val:x}",
                "description": note,
            }
        )
        from_int_cases.append(
            {
                "input": str(val),
                "input_hex": f"0x{val:x}",
                "precision": len(code),
                "expected": code,
                "description": note,
            }
        )
    # Formatted input check for to_int
    fmt_code = "1A4C9-E2B70-F3-84D2"
    fmt_val = hexzone.to_int(fmt_code)
    to_int_cases.append(
        {
            "code": fmt_code,
            "precision": 16,
            "expected": str(fmt_val),
            "expected_hex": f"0x{fmt_val:x}",
            "description": "Formatted uppercase input",
        }
    )
    uri_code = "hexzone:" + fmt_code
    to_int_cases.append(
        {
            "code": uri_code,
            "precision": 16,
            "expected": str(fmt_val),
            "expected_hex": f"0x{fmt_val:x}",
            "description": "URI-prefixed formatted uppercase input",
        }
    )

    doc = _header(
        "Canonical codec vectors (normalize, is_valid, format, to_uri, to_int, from_int). Integer values are encoded as strings for JSON/JS safety.",
        include_tolerances=False,
    )
    doc["normalize"] = normalize_cases
    doc["is_valid"] = is_valid_cases
    doc["format"] = format_cases
    doc["to_uri"] = to_uri_cases
    doc["to_int"] = to_int_cases
    doc["from_int"] = from_int_cases
    return doc


def _build_invalid() -> dict[str, Any]:
    from_lat_lon: list[dict[str, Any]] = [
        {"lat": 90.0001, "lon": 0.0, "precision": 4, "error": "value_error", "description": "lat > 90"},
        {"lat": -90.0001, "lon": 0.0, "precision": 4, "error": "value_error", "description": "lat < -90"},
        {"lat": 91.0, "lon": 0.0, "precision": 4, "error": "value_error", "description": "lat = 91"},
        {"lat": -91.0, "lon": 0.0, "precision": 4, "error": "value_error", "description": "lat = -91"},
        {"lat": 0.0, "lon": 180.0001, "precision": 4, "error": "value_error", "description": "lon > 180"},
        {"lat": 0.0, "lon": -180.0001, "precision": 4, "error": "value_error", "description": "lon < -180"},
        {"lat": 0.0, "lon": 360.0, "precision": 4, "error": "value_error", "description": "lon = 360 (not wrapped)"},
        {"lat": 1e300, "lon": 0.0, "precision": 4, "error": "value_error", "description": "huge finite lat"},
        {"lat": {"special": "nan"}, "lon": 0.0, "precision": 4, "error": "value_error", "description": "lat = NaN"},
        {"lat": 0.0, "lon": {"special": "nan"}, "precision": 4, "error": "value_error", "description": "lon = NaN"},
        {"lat": {"special": "inf"}, "lon": 0.0, "precision": 4, "error": "value_error", "description": "lat = +Inf"},
        {"lat": {"special": "-inf"}, "lon": 0.0, "precision": 4, "error": "value_error", "description": "lat = -Inf"},
        {"lat": 0.0, "lon": {"special": "inf"}, "precision": 4, "error": "value_error", "description": "lon = +Inf"},
        {"lat": 0.0, "lon": {"special": "-inf"}, "precision": 4, "error": "value_error", "description": "lon = -Inf"},
        {"lat": True, "lon": 0.0, "precision": 4, "error": "type_error", "description": "lat = true"},
        {"lat": False, "lon": 0.0, "precision": 4, "error": "type_error", "description": "lat = false"},
        {"lat": 0.0, "lon": True, "precision": 4, "error": "type_error", "description": "lon = true"},
        {"lat": 0.0, "lon": False, "precision": 4, "error": "type_error", "description": "lon = false"},
        {"lat": "0", "lon": 0.0, "precision": 4, "error": "type_error", "description": "lat = string"},
        {"lat": 0.0, "lon": None, "precision": 4, "error": "type_error", "description": "lon = null"},
        # Bad precision
        {"lat": 0.0, "lon": 0.0, "precision": 0, "error": "value_error", "description": "precision = 0"},
        {"lat": 0.0, "lon": 0.0, "precision": -1, "error": "value_error", "description": "precision = -1"},
        {"lat": 0.0, "lon": 0.0, "precision": -10, "error": "value_error", "description": "precision = -10"},
        {"lat": 0.0, "lon": 0.0, "precision": 1.5, "error": "type_error", "description": "precision = 1.5"},
        {"lat": 0.0, "lon": 0.0, "precision": True, "error": "type_error", "description": "precision = true"},
        {"lat": 0.0, "lon": 0.0, "precision": False, "error": "type_error", "description": "precision = false"},
        {"lat": 0.0, "lon": 0.0, "precision": "2", "error": "type_error", "description": "precision = string"},
        {"lat": 0.0, "lon": 0.0, "precision": None, "error": "type_error", "description": "precision = null"},
        {"lat": 0.0, "lon": 0.0, "precision": [], "error": "type_error", "description": "precision = array"},
        {"lat": 0.0, "lon": 0.0, "precision": {}, "error": "type_error", "description": "precision = object"},
        # Pole short-circuit validation order
        {"lat": 90.0, "lon": 200.0, "precision": 4, "error": "value_error", "description": "Pole with out-of-range lon=200 must still reject"},
        {"lat": 90.0, "lon": {"special": "nan"}, "precision": 4, "error": "value_error", "description": "Pole with lon=NaN must still reject"},
        {"lat": 90.0, "lon": 0.0, "precision": 0, "error": "value_error", "description": "Pole with precision=0 must still reject"},
        # Non-finite precision
        {"lat": 0.0, "lon": 0.0, "precision": {"special": "nan"}, "error": "type_error", "description": "precision = NaN"},
        {"lat": 0.0, "lon": 0.0, "precision": {"special": "inf"}, "error": "type_error", "description": "precision = +Inf"},
        {"lat": 0.0, "lon": 0.0, "precision": {"special": "-inf"}, "error": "type_error", "description": "precision = -Inf"},
        {"lat": 0.0, "lon": 0.0, "precision": {"special": "-0.0"}, "error": "type_error", "description": "precision = -0.0"},
    ]

    from_xyz: list[dict[str, Any]] = [
        {"x": 0.0, "y": 0.0, "z": 0.0, "precision": 4, "error": "value_error", "description": "Zero vector"},
        {"x": {"special": "-0.0"}, "y": {"special": "-0.0"}, "z": {"special": "-0.0"}, "precision": 4, "error": "value_error", "description": "Negative zero vector"},
        {"x": {"special": "nan"}, "y": 0.0, "z": 0.0, "precision": 4, "error": "value_error", "description": "x = NaN"},
        {"x": 0.0, "y": {"special": "nan"}, "z": 0.0, "precision": 4, "error": "value_error", "description": "y = NaN"},
        {"x": 0.0, "y": 0.0, "z": {"special": "nan"}, "precision": 4, "error": "value_error", "description": "z = NaN"},
        {"x": {"special": "inf"}, "y": 0.0, "z": 0.0, "precision": 4, "error": "value_error", "description": "x = +Inf"},
        {"x": 0.0, "y": {"special": "-inf"}, "z": 0.0, "precision": 4, "error": "value_error", "description": "y = -Inf"},
        {"x": 0.0, "y": 0.0, "z": {"special": "inf"}, "precision": 4, "error": "value_error", "description": "z = +Inf"},
        {"x": True, "y": 0.0, "z": 0.0, "precision": 4, "error": "type_error", "description": "x = true"},
        {"x": 0.0, "y": False, "z": 0.0, "precision": 4, "error": "type_error", "description": "y = false"},
        {"x": 0.0, "y": 0.0, "z": "1", "precision": 4, "error": "type_error", "description": "z = string"},
        {"x": None, "y": 0.0, "z": 1.0, "precision": 4, "error": "type_error", "description": "x = null"},
        # Bad precision
        {"x": 1.0, "y": 0.0, "z": 0.0, "precision": 0, "error": "value_error", "description": "precision = 0"},
        {"x": 1.0, "y": 0.0, "z": 0.0, "precision": -1, "error": "value_error", "description": "precision = -1"},
        {"x": 1.0, "y": 0.0, "z": 0.0, "precision": 1.5, "error": "type_error", "description": "precision = 1.5"},
        {"x": 1.0, "y": 0.0, "z": 0.0, "precision": True, "error": "type_error", "description": "precision = true"},
        {"x": 1.0, "y": 0.0, "z": 0.0, "precision": False, "error": "type_error", "description": "precision = false"},
        {"x": 1.0, "y": 0.0, "z": 0.0, "precision": "2", "error": "type_error", "description": "precision = string"},
        {"x": 1.0, "y": 0.0, "z": 0.0, "precision": None, "error": "type_error", "description": "precision = null"},
        # Pole short-circuit validation order
        {"x": 0.0, "y": 0.0, "z": 1.0, "precision": 0, "error": "value_error", "description": "Polar xyz with precision=0 must still reject"},
        # Non-finite precision
        {"x": 1.0, "y": 0.0, "z": 0.0, "precision": {"special": "nan"}, "error": "type_error", "description": "precision = NaN"},
        {"x": 1.0, "y": 0.0, "z": 0.0, "precision": {"special": "inf"}, "error": "type_error", "description": "precision = +Inf"},
        {"x": 1.0, "y": 0.0, "z": 0.0, "precision": {"special": "-inf"}, "error": "type_error", "description": "precision = -Inf"},
        {"x": 1.0, "y": 0.0, "z": 0.0, "precision": {"special": "-0.0"}, "error": "type_error", "description": "precision = -0.0"},
    ]

    boundary_segments: list[dict[str, Any]] = [
        {"code": "1", "segments_per_edge": 0, "error": "value_error", "description": "segments_per_edge = 0"},
        {"code": "1", "segments_per_edge": -1, "error": "value_error", "description": "segments_per_edge = -1"},
        {"code": "1", "segments_per_edge": -5, "error": "value_error", "description": "segments_per_edge = -5"},
        {"code": "1", "segments_per_edge": 1.5, "error": "type_error", "description": "segments_per_edge = 1.5"},
        {"code": "1", "segments_per_edge": True, "error": "type_error", "description": "segments_per_edge = true"},
        {"code": "1", "segments_per_edge": False, "error": "type_error", "description": "segments_per_edge = false"},
        {"code": "1", "segments_per_edge": "2", "error": "type_error", "description": "segments_per_edge = string"},
        {"code": "1", "segments_per_edge": None, "error": "type_error", "description": "segments_per_edge = null"},
        {"code": "1", "segments_per_edge": [], "error": "type_error", "description": "segments_per_edge = array"},
        {"code": "1", "segments_per_edge": {}, "error": "type_error", "description": "segments_per_edge = object"},
        {"code": "1", "segments_per_edge": {"special": "nan"}, "error": "type_error", "description": "segments_per_edge = NaN"},
        {"code": "1", "segments_per_edge": {"special": "inf"}, "error": "type_error", "description": "segments_per_edge = +Inf"},
        {"code": "1", "segments_per_edge": {"special": "-inf"}, "error": "type_error", "description": "segments_per_edge = -Inf"},
        {"code": "1", "segments_per_edge": {"special": "-0.0"}, "error": "type_error", "description": "segments_per_edge = -0.0"},
    ]

    code_inputs: list[dict[str, Any]] = [
        {"code": "", "error": "value_error", "description": "Empty string"},
        {"code": "   ", "error": "value_error", "description": "Spaces only"},
        {"code": "---", "error": "value_error", "description": "Hyphens only"},
        {"code": "0", "error": "value_error", "description": "Invalid octant 0"},
        {"code": "9", "error": "value_error", "description": "Invalid octant 9"},
        {"code": "a", "error": "value_error", "description": "Invalid octant a"},
        {"code": "0x1a", "error": "value_error", "description": "0x prefix"},
        {"code": "1a_2b", "error": "value_error", "description": "Underscore"},
        {"code": "1a.2b", "error": "value_error", "description": "Dot"},
        {"code": "1a/2b", "error": "value_error", "description": "Slash"},
        {"code": "hexzone:", "error": "value_error", "description": "URI prefix with empty code"},
        {"code": "hexzone://1a", "error": "value_error", "description": "URI authority slashes"},
        {"code": "hexzone:hexzone:1a", "error": "value_error", "description": "Duplicate URI prefix"},
        {"code": "hex-zone:1a", "error": "value_error", "description": "Hyphen inside URI scheme"},
        {"code": "hexzone :1a", "error": "value_error", "description": "Space before colon in URI scheme"},
        {"code": "-hexzone:1a", "error": "value_error", "description": "Hyphen before URI scheme"},
        {"code": "hz:1a", "error": "value_error", "description": "Short alias URI scheme"},
        {"code": "hexzone:1a?p=4", "error": "value_error", "description": "URI query string rejected"},
        {"code": "hexzone:1a#top", "error": "value_error", "description": "URI fragment rejected"},
        {"code": "hexzone:/1a", "error": "value_error", "description": "Single slash after URI scheme rejected"},
        {"code": "\nhexzone:1a", "error": "value_error", "description": "Leading newline before URI scheme"},
        {"code": "h\uff45xzone:1a", "error": "value_error", "description": "Fullwidth 'e' inside URI scheme"},
        {"code": "\u25b3", "error": "value_error", "description": "Triangle prefix with empty code"},
        {"code": "\u25b3\u25b3 1a", "error": "value_error", "description": "Duplicate triangle prefix"},
        {"code": "-\u25b31a", "error": "value_error", "description": "Hyphen before triangle prefix rejected"},
        {"code": "\U0001f53a1a", "error": "value_error", "description": "Emoji red triangle rejected"},
        {"code": "\u25b3\ufe0f1a", "error": "value_error", "description": "Triangle with variation selector rejected"},
        {"code": "hexzone:\u25b3 1a", "error": "value_error", "description": "Combined URI and triangle prefix"},
        {"code": "^1a", "error": "value_error", "description": "ASCII caret rejected"},
        {"code": "|>1a", "error": "value_error", "description": "ASCII pipe-gt rejected"},
        {"code": "1a:2b", "error": "value_error", "description": "Colon inside code"},
        {"code": "1a\t2b", "error": "value_error", "description": "Tab"},
        {"code": "1a\n", "error": "value_error", "description": "Trailing newline"},
        {"code": "1a\u200b2b", "error": "value_error", "description": "Zero-width space U+200B"},
        {"code": "\ufeff1a", "error": "value_error", "description": "BOM U+FEFF"},
        {"code": "1a\x002b", "error": "value_error", "description": "NUL byte U+0000"},
        {"code": "1\u0430", "error": "value_error", "description": "Cyrillic small letter a U+0430"},
        {"code": "1\u0441", "error": "value_error", "description": "Cyrillic small letter es U+0441"},
        {"code": "\uff11a", "error": "value_error", "description": "Fullwidth digit one U+FF11"},
        {"code": "1a\u20132b", "error": "value_error", "description": "Unicode en dash"},
        {"code": "1a\u00a02b", "error": "value_error", "description": "Unicode NBSP"},
        {"code": "1\uff41", "error": "value_error", "description": "Fullwidth 'a'"},
        {"code": "1\u212a", "error": "value_error", "description": "Kelvin sign"},
        {"code": None, "error": "type_error", "description": "JSON null"},
        {"code": True, "error": "type_error", "description": "JSON true"},
        {"code": 123, "error": "type_error", "description": "JSON integer"},
        {"code": 1.5, "error": "type_error", "description": "JSON float"},
        {"code": [], "error": "type_error", "description": "JSON array"},
        {"code": {}, "error": "type_error", "description": "JSON object"},
    ]
    # Remove stray helper key if present
    for item in code_inputs:
        item.pop("input_note", None)

    to_int_invalid: list[dict[str, Any]] = [
        {"code": "1" + "0" * 16, "error": "value_error", "description": "Precision 17 exceeds uint64"},
        {"code": "8" + "f" * 19, "error": "value_error", "description": "Precision 20 exceeds uint64"},
        {"code": "1A4C9-E2B70-F3-84D2-A", "error": "value_error", "description": "Formatted precision 17 exceeds uint64"},
    ]

    from_int_invalid: list[dict[str, Any]] = [
        {"input": {"bigint": "0"}, "error": "value_error", "description": "Zero"},
        {"input": {"bigint": "-1"}, "error": "value_error", "description": "Negative -1"},
        {"input": {"bigint": "-291"}, "error": "value_error", "description": "Negative -0x123"},
        {"input": {"bigint": str(1 << 64)}, "hex": "0x10000000000000000", "error": "value_error", "description": "2^64 (exceeds uint64)"},
        {"input": {"bigint": str((1 << 64) - 1)}, "hex": "0xffffffffffffffff", "error": "value_error", "description": "2^64 - 1 (leading nibble f)"},
        {"input": {"bigint": str(0xF123456789ABCDEF)}, "hex": "0xf123456789abcdef", "error": "value_error", "description": "Leading nibble f with non-zero trailing digits"},
        {"input": True, "error": "type_error", "description": "JSON true"},
        {"input": False, "error": "type_error", "description": "JSON false"},
        {"input": 1.5, "error": "type_error", "description": "Non-integer float (note: 1.0 is also invalid in Python/typed languages, omitted because JSON cannot distinguish 1.0 from 1)"},
        {"input": "1", "error": "type_error", "description": "Raw JSON string (not tagged bigint)"},
        {"input": None, "error": "type_error", "description": "JSON null"},
        {"input": [], "error": "type_error", "description": "JSON array"},
        {"input": {}, "error": "type_error", "description": "JSON object"},
    ]
    # All leading nibbles 9..f across every length 1..16
    for length in range(1, 17):
        shift = 4 * (length - 1)
        for nibble in range(0x9, 0x10):
            val = nibble << shift
            from_int_invalid.append(
                {
                    "input": {"bigint": str(val)},
                    "hex": f"0x{val:x}",
                    "error": "value_error",
                    "description": f"Leading nibble {nibble:x} at length {length}",
                }
            )
    # Leading nibbles 9..e with nonzero trailing digits
    for nibble in range(0x9, 0xF):
        val = (nibble << 60) | 0x0123456789ABCDEF
        from_int_invalid.append(
            {
                "input": {"bigint": str(val)},
                "hex": f"0x{val:x}",
                "error": "value_error",
                "description": f"Leading nibble {nibble:x} with non-zero trailing digits",
            }
        )

    doc = _header(
        "Canonical invalid-input vectors across all APIs. Non-finite floats use {\"special\": ...}; integers in from_int use {\"bigint\": \"...\"}.",
        include_tolerances=False,
    )
    doc["code_accepting_apis"] = [
        "to_lat_lon",
        "decode",
        "to_xyz",
        "bounds",
        "bounds_xyz",
        "boundary",
        "boundary_xyz",
        "parent",
        "children",
        "edge_neighbors",
        "vertex_neighbors",
        "all_neighbors",
        "format",
        "to_uri",
        "normalize",
        "to_int",
    ]
    doc["from_lat_lon"] = from_lat_lon
    doc["from_xyz"] = from_xyz
    doc["boundary_segments"] = boundary_segments
    doc["code_inputs"] = code_inputs
    doc["to_int"] = to_int_invalid
    doc["from_int"] = from_int_invalid
    return doc


def _write_json(filename: str, payload: dict[str, Any], out_dir: Path = OUT_DIR) -> None:
    path = out_dir / filename
    text = json.dumps(payload, indent=2, ensure_ascii=True) + "\n"
    path.write_text(text, encoding="utf-8", newline="\n")


def main() -> None:
    global SPEC_VERSION
    out_dir = OUT_DIR
    args = sys.argv[1:]
    idx = 0
    while idx < len(args):
        if args[idx] == "--out-dir" and idx + 1 < len(args):
            out_dir = Path(args[idx + 1])
            out_dir.mkdir(parents=True, exist_ok=True)
            idx += 2
        elif args[idx] == "--spec-version" and idx + 1 < len(args):
            SPEC_VERSION = args[idx + 1]
            idx += 2
        else:
            raise SystemExit("Usage: generate.py [--out-dir <path>] [--spec-version <ver>]")
    files = {
        "coordinates.json": _build_coordinates(),
        "geometry.json": _build_geometry(),
        "neighbors.json": _build_neighbors(),
        "codec.json": _build_codec(),
        "invalid.json": _build_invalid(),
    }
    for name, payload in files.items():
        _write_json(name, payload, out_dir)
        print(f"wrote {name}")


if __name__ == "__main__":
    main()
