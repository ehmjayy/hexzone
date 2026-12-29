"""Hexzone coordinate conversions, zone bounds, and boundary sampling."""

from __future__ import annotations

import math

from ._codec import _require_finite_real, _require_positive_int, normalize

_HEX = "0123456789abcdef"
_HALF_PI = math.pi / 2.0
_DEG_TO_RAD = math.pi / 180.0
_RAD_TO_DEG = 180.0 / math.pi
_COLAT_FACTOR = math.pi / 360.0
_SQRT2 = math.sqrt(2.0)

_RC: tuple[tuple[int, int], ...] = tuple(
    (r := math.isqrt(d), d - r * r) for d in range(16)
)


def _encode_octant(octant: int, u: float, v: float, precision: int) -> str:
    digits = [str(octant)]
    for _ in range(precision - 1):
        big_u = 4.0 * u
        big_v = 4.0 * v
        r = min(3, math.floor(big_u + big_v))
        i = min(3, math.floor(big_u))
        j = min(r - i, math.floor(big_v))
        if i + j == r:
            c = 2 * i
            u = big_u - i
            v = big_v - j
        else:
            c = 2 * i + 1
            u = 1.0 - (big_v - j)
            v = 1.0 - (big_u - i)
        digits.append(_HEX[r * r + c])
    return "".join(digits)


def _decode_uv(code: str, u: float, v: float) -> tuple[int, float, float, int]:
    """Decode bottom-up from local *(u, v)* to octant-space ``(octant, u, v, inv)``."""
    octant = int(code[0])
    inv = 0
    for ch in reversed(code[1:]):
        r, c = _RC[int(ch, 16)]
        i = c >> 1
        if (c & 1) == 0:
            j = r - i
            u, v = (i + u) / 4.0, (j + v) / 4.0
        else:
            inv += 1
            j = r - 1 - i
            u, v = (i + 1 - v) / 4.0, (j + 1 - u) / 4.0
    return octant, u, v, inv


def _parity(code: str) -> int:
    """Return zone winding parity: ``0`` = north-pointing, ``1`` = south-pointing."""
    south = 1 if int(code[0]) >= 5 else 0
    inv = 0
    for ch in code[1:]:
        inv ^= _RC[int(ch, 16)][1] & 1
    return inv ^ south


def _uv_to_lat_lon(octant: int, u: float, v: float) -> tuple[float, float]:
    south = octant >= 5
    q = (octant - 5) if south else (octant - 1)
    lon_min = -180.0 + 90.0 * q
    s = min(1.0, u + v)
    if s == 0.0:
        return (-90.0 if south else 90.0, 0.0)
    z_abs = 1.0 - s * s
    r = s * math.sqrt(2.0 - s * s)
    lon_deg = lon_min + 90.0 * (u / s)
    lat_abs = math.atan2(z_abs, r) * _RAD_TO_DEG
    lat = (-lat_abs if south else lat_abs) + 0.0
    return (lat, lon_deg + 0.0)


def _uv_to_xyz(octant: int, u: float, v: float) -> tuple[float, float, float]:
    south = octant >= 5
    q = (octant - 5) if south else (octant - 1)
    lon_min = -180.0 + 90.0 * q
    s = min(1.0, u + v)
    if s == 0.0:
        return (0.0, 0.0, -1.0 if south else 1.0)
    z_abs = 1.0 - s * s
    r = s * math.sqrt(2.0 - s * s)
    lon_deg = lon_min + 90.0 * (u / s)
    lon_rad = lon_deg * _DEG_TO_RAD
    return (
        r * math.cos(lon_rad) + 0.0,
        r * math.sin(lon_rad) + 0.0,
        (-z_abs if south else z_abs) + 0.0,
    )


def _corner_uvs(
    code: str,
) -> tuple[int, tuple[tuple[float, float], tuple[float, float], tuple[float, float]]]:
    octant, au, av, inv = _decode_uv(code, 0.0, 0.0)
    _, wu, wv, _ = _decode_uv(code, 0.0, 1.0)
    _, eu, ev, _ = _decode_uv(code, 1.0, 0.0)
    south = 1 if octant >= 5 else 0
    if (inv + south) % 2 == 0:
        return octant, ((au, av), (wu, wv), (eu, ev))
    return octant, ((au, av), (eu, ev), (wu, wv))


def _sample_boundary_uvs(
    code: str, segments_per_edge: int
) -> tuple[int, list[tuple[float, float]]]:
    c = normalize(code)
    n = _require_positive_int(segments_per_edge, "segments_per_edge")
    octant, (v0, v1, v2) = _corner_uvs(c)
    points: list[tuple[float, float]] = []
    for a, b in ((v0, v1), (v1, v2), (v2, v0)):
        points.append(a)
        au, av = a
        bu, bv = b
        for k in range(1, n):
            points.append((((n - k) * au + k * bu) / n, ((n - k) * av + k * bv) / n))
    return octant, points


def from_lat_lon(lat: float, lon: float, precision: int) -> str:
    """Encode spherical *(lat, lon)* degrees at *precision* (>= 1) into a Hexzone code."""
    lat_f = _require_finite_real(lat, "lat")
    lon_f = _require_finite_real(lon, "lon")
    p = _require_positive_int(precision, "precision")
    if lat_f < -90.0 or lat_f > 90.0:
        raise ValueError(f"lat must be in [-90, 90], got {lat_f}")
    if lon_f < -180.0 or lon_f > 180.0:
        raise ValueError(f"lon must be in [-180, 180], got {lon_f}")
    if lon_f == 180.0:
        lon_f = -180.0
    if lat_f == 90.0:
        return "1" + "0" * (p - 1)
    if lat_f == -90.0:
        return "5" + "0" * (p - 1)
    if lon_f < -90.0:
        q, lon_min = 0, -180.0
    elif lon_f < 0.0:
        q, lon_min = 1, -90.0
    elif lon_f < 90.0:
        q, lon_min = 2, 0.0
    else:
        q, lon_min = 3, 90.0
    octant = (5 if lat_f < 0.0 else 1) + q
    t = (lon_f - lon_min) / 90.0
    s = _SQRT2 * math.sin((90.0 - abs(lat_f)) * _COLAT_FACTOR)
    u = s * t
    v = s * (1.0 - t)
    return _encode_octant(octant, u, v, p)


def to_lat_lon(code: str) -> tuple[float, float]:
    """Decode a Hexzone *code* to its centroid ``(lat, lon)`` in degrees."""
    c = normalize(code)
    octant, u, v, _ = _decode_uv(c, 1.0 / 3.0, 1.0 / 3.0)
    return _uv_to_lat_lon(octant, u, v)


def from_xyz(x: float, y: float, z: float, precision: int) -> str:
    """Encode a nonzero 3D Cartesian vector *(x, y, z)* at *precision* (>= 1)."""
    xf = _require_finite_real(x, "x")
    yf = _require_finite_real(y, "y")
    zf = _require_finite_real(z, "z")
    p = _require_positive_int(precision, "precision")
    if xf == 0.0 and yf == 0.0 and zf == 0.0:
        raise ValueError("zero vector (0, 0, 0) cannot be encoded")
    if xf == 0.0 and yf == 0.0:
        return "1" + "0" * (p - 1) if zf > 0.0 else "5" + "0" * (p - 1)
    if xf < 0.0 and yf <= 0.0:
        q = 0
        t = math.atan2(abs(yf), abs(xf)) / _HALF_PI
    elif xf >= 0.0 and yf < 0.0:
        q = 1
        t = math.atan2(abs(xf), abs(yf)) / _HALF_PI
    elif xf > 0.0 and yf >= 0.0:
        q = 2
        t = math.atan2(abs(yf), abs(xf)) / _HALF_PI
    else:
        q = 3
        t = math.atan2(abs(xf), abs(yf)) / _HALF_PI
    octant = (5 if zf < 0.0 else 1) + q
    m = max(abs(xf), abs(yf), abs(zf))
    xp, yp, zp = xf / m, yf / m, zf / m
    r_xy = math.hypot(xp, yp)
    norm = math.hypot(r_xy, zp)
    s = (r_xy / norm) / math.sqrt(1.0 + (abs(zp) / norm))
    u = s * t
    v = s * (1.0 - t)
    return _encode_octant(octant, u, v, p)


def to_xyz(code: str) -> tuple[float, float, float]:
    """Decode a Hexzone *code* to its centroid as a unit-sphere ``(x, y, z)`` vector."""
    c = normalize(code)
    octant, u, v, _ = _decode_uv(c, 1.0 / 3.0, 1.0 / 3.0)
    return _uv_to_xyz(octant, u, v)


def bounds(
    code: str,
) -> tuple[tuple[float, float], tuple[float, float], tuple[float, float]]:
    """Return the zone's 3 corner vertices as unclosed outward-CCW ``(lat, lon)`` tuples."""
    c = normalize(code)
    octant, (v0, v1, v2) = _corner_uvs(c)
    return (
        _uv_to_lat_lon(octant, v0[0], v0[1]),
        _uv_to_lat_lon(octant, v1[0], v1[1]),
        _uv_to_lat_lon(octant, v2[0], v2[1]),
    )


def bounds_xyz(
    code: str,
) -> tuple[
    tuple[float, float, float],
    tuple[float, float, float],
    tuple[float, float, float],
]:
    """Return the zone's 3 corner vertices as unclosed outward-CCW unit vectors."""
    c = normalize(code)
    octant, (v0, v1, v2) = _corner_uvs(c)
    return (
        _uv_to_xyz(octant, v0[0], v0[1]),
        _uv_to_xyz(octant, v1[0], v1[1]),
        _uv_to_xyz(octant, v2[0], v2[1]),
    )


def boundary(code: str, segments_per_edge: int = 1) -> list[tuple[float, float]]:
    """Sample the zone's unclosed outward-CCW boundary as ``(lat, lon)`` vertices."""
    octant, uvs = _sample_boundary_uvs(code, segments_per_edge)
    return [_uv_to_lat_lon(octant, u, v) for u, v in uvs]


def boundary_xyz(
    code: str, segments_per_edge: int = 1
) -> list[tuple[float, float, float]]:
    """Sample the zone's unclosed outward-CCW boundary as unit-sphere vectors."""
    octant, uvs = _sample_boundary_uvs(code, segments_per_edge)
    return [_uv_to_xyz(octant, u, v) for u, v in uvs]


encode = from_lat_lon
decode = to_lat_lon
