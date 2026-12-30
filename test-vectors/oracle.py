#!/usr/bin/env python3
"""Independent arbitrary-precision oracle and schema validator for Hexzone test vectors.

Uses Python's standard library only (`decimal` at 60 digits and exact `fractions`).
Does NOT import the Python reference SDK (`implementations/python`).
"""

from __future__ import annotations

import json
import math
import re
import sys
from decimal import Decimal, localcontext
from fractions import Fraction
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
SCHEMAS_DIR = HERE / "schemas"
REPO_ROOT = HERE.parent
PREC = 60
HEX_DIGITS = "0123456789abcdef"
TRIANGLE_CHARS = (
    "\u0394\u2206\u25b2\u25b3\u25b4\u25b5\u25b6\u25b7"
    "\u25bc\u25bd\u25be\u25bf\u25c0\u25c1\u25ec\u27c1"
)
PREFIX_RE = re.compile(rf" *(?:hexzone:|[{TRIANGLE_CHARS}])", re.ASCII | re.IGNORECASE)
VALID_UNCASED_RE = re.compile(r"[1-8][0-9a-fA-F]*", re.ASCII)


# ---------------------------------------------------------------------------
# High-precision Decimal math helpers (60 digits, zero external dependencies)
# ---------------------------------------------------------------------------


def _dec_atan_small(x: Decimal) -> Decimal:
    """Taylor series for atan(x) assuming |x| < 0.25."""
    term = x
    total = x
    x2 = x * x
    k = 1
    eps = Decimal(10) ** (-(PREC + 2))
    while abs(term) > eps:
        term = -term * x2
        contrib = term / (2 * k + 1)
        total += contrib
        if abs(contrib) <= eps:
            break
        k += 1
    return total


def _dec_atan(x: Decimal) -> Decimal:
    """High-precision atan(x) using argument reduction + Taylor series."""
    if x == 0:
        return Decimal(0)
    if x < 0:
        return -_dec_atan(-x)
    # Reduce |x| > 1 via atan(x) = pi/2 - atan(1/x)
    if x > 1:
        return _PI_HALF - _dec_atan(Decimal(1) / x)
    # Repeated half-angle reduction until |x| < 0.1
    scale = 1
    while x > Decimal("0.1"):
        x = x / (Decimal(1) + (Decimal(1) + x * x).sqrt())
        scale *= 2
    return _dec_atan_small(x) * scale


def _compute_pi() -> Decimal:
    with localcontext() as ctx:
        ctx.prec = PREC + 10
        # Machin's formula: pi/4 = 4*atan(1/5) - atan(1/239)
        return Decimal(4) * (
            Decimal(4) * _dec_atan_small(Decimal(1) / Decimal(5))
            - _dec_atan_small(Decimal(1) / Decimal(239))
        )


with localcontext() as _ctx:
    _ctx.prec = PREC + 10
    _PI = _compute_pi()
    _PI_HALF = _PI / Decimal(2)
    _TWO_PI = _PI * Decimal(2)
    _DEG_TO_RAD = _PI / Decimal(180)
    _RAD_TO_DEG = Decimal(180) / _PI
    _COLAT_FACTOR = _PI / Decimal(360)
    _SQRT2 = Decimal(2).sqrt()


def _dec_atan2(y: Decimal, x: Decimal) -> Decimal:
    if x > 0:
        return _dec_atan(y / x)
    if x < 0 and y >= 0:
        return _dec_atan(y / x) + _PI
    if x < 0 and y < 0:
        return _dec_atan(y / x) - _PI
    if x == 0 and y > 0:
        return _PI_HALF
    if x == 0 and y < 0:
        return -_PI_HALF
    return Decimal(0)


def _dec_sin(x: Decimal) -> Decimal:
    """High-precision sin(x) using range reduction and Taylor series."""
    # Reduce modulo 2*pi
    x = x % _TWO_PI
    if x > _PI:
        x -= _TWO_PI
    term = x
    total = x
    x2 = x * x
    k = 1
    eps = Decimal(10) ** (-(PREC + 2))
    while abs(term) > eps:
        term = -term * x2 / ((2 * k) * (2 * k + 1))
        total += term
        k += 1
    return total


def _dec_cos(x: Decimal) -> Decimal:
    """High-precision cos(x) using sin(pi/2 - x)."""
    x = x % _TWO_PI
    if x > _PI:
        x -= _TWO_PI
    term = Decimal(1)
    total = Decimal(1)
    x2 = x * x
    k = 1
    eps = Decimal(10) ** (-(PREC + 2))
    while abs(term) > eps:
        term = -term * x2 / ((2 * k - 1) * (2 * k))
        total += term
        k += 1
    return total


def _to_decimal_exact(value: Any) -> Decimal:
    """Convert a JSON float/int or special tag into an exact Decimal."""
    if isinstance(value, dict) and value.get("special") == "-0.0":
        return Decimal("-0.0")
    if isinstance(value, float):
        return Decimal.from_float(value)
    if isinstance(value, int) and not isinstance(value, bool):
        return Decimal(value)
    raise ValueError(f"Unsupported numeric input: {value!r}")


# ---------------------------------------------------------------------------
# Independent exact Hexzone math (Fraction for subdivision, Decimal for trig)
# ---------------------------------------------------------------------------


def _normalize_oracle(code: str) -> str:
    m = PREFIX_RE.match(code)
    body = code[m.end() :] if m else code
    cleaned = body.replace("-", "").replace(" ", "")
    if not VALID_UNCASED_RE.fullmatch(cleaned):
        raise ValueError(f"Invalid code: {code!r}")
    return cleaned.lower()


def _digit_rc(d: int) -> tuple[int, int]:
    r = math.isqrt(d)
    return r, d - r * r


def _encode_subdigits_dec(u: Decimal, v: Decimal, steps: int) -> str:
    digits: list[str] = []
    four = Decimal(4)
    one = Decimal(1)
    for _ in range(steps):
        big_u = four * u
        big_v = four * v
        r = min(3, math.floor(big_u + big_v))
        i = min(3, math.floor(big_u))
        j = min(r - i, math.floor(big_v))
        if i + j == r:
            c = 2 * i
            u = big_u - i
            v = big_v - j
        else:
            c = 2 * i + 1
            u = one - (big_v - j)
            v = one - (big_u - i)
        digits.append(HEX_DIGITS[r * r + c])
    return "".join(digits)


def oracle_from_lat_lon(lat_raw: Any, lon_raw: Any, precision: int) -> str:
    with localcontext() as ctx:
        ctx.prec = PREC + 10
        lat = _to_decimal_exact(lat_raw)
        lon = _to_decimal_exact(lon_raw)
        if lat == Decimal(90):
            return "1" + "0" * (precision - 1)
        if lat == Decimal(-90):
            return "5" + "0" * (precision - 1)
        if lon == Decimal(180):
            lon = Decimal(-180)
        if lon < Decimal(-90):
            q, lon_min = 0, Decimal(-180)
        elif lon < Decimal(0):
            q, lon_min = 1, Decimal(-90)
        elif lon < Decimal(90):
            q, lon_min = 2, Decimal(0)
        else:
            q, lon_min = 3, Decimal(90)
        octant = (5 if lat < Decimal(0) else 1) + q
        t = (lon - lon_min) / Decimal(90)
        if lat == Decimal(0):
            s = Decimal(1)
        else:
            colat_deg = Decimal(90) - abs(lat)
            s = _SQRT2 * _dec_sin(colat_deg * _COLAT_FACTOR)
        u = s * t
        v = s * (Decimal(1) - t)
        return str(octant) + _encode_subdigits_dec(u, v, precision - 1)


def oracle_from_xyz(x_raw: Any, y_raw: Any, z_raw: Any, precision: int) -> str:
    with localcontext() as ctx:
        ctx.prec = PREC + 10
        x = _to_decimal_exact(x_raw)
        y = _to_decimal_exact(y_raw)
        z = _to_decimal_exact(z_raw)
        if x == 0 and y == 0:
            return ("1" if z > 0 else "5") + "0" * (precision - 1)
        if x < 0 and y <= 0:
            q = 0
            t = Decimal(0) if y == 0 else _dec_atan2(abs(y), abs(x)) / _PI_HALF
        elif x >= 0 and y < 0:
            q = 1
            t = Decimal(0) if x == 0 else _dec_atan2(abs(x), abs(y)) / _PI_HALF
        elif x > 0 and y >= 0:
            q = 2
            t = Decimal(0) if y == 0 else _dec_atan2(abs(y), abs(x)) / _PI_HALF
        else:
            q = 3
            t = Decimal(0) if x == 0 else _dec_atan2(abs(x), abs(y)) / _PI_HALF
        octant = (5 if z < 0 else 1) + q
        if z == 0:
            s = Decimal(1)
        else:
            m = max(abs(x), abs(y), abs(z))
            xp, yp, zp = x / m, y / m, z / m
            r_xy = (xp * xp + yp * yp).sqrt()
            norm = (r_xy * r_xy + zp * zp).sqrt()
            s = (r_xy / norm) / (Decimal(1) + (abs(zp) / norm)).sqrt()
        u = s * t
        v = s * (Decimal(1) - t)
        return str(octant) + _encode_subdigits_dec(u, v, precision - 1)


def _decode_uv_exact(code: str, local_u: Fraction, local_v: Fraction) -> tuple[int, Fraction, Fraction, int]:
    octant = int(code[0])
    u, v = local_u, local_v
    inv = 0
    for ch in reversed(code[1:]):
        r, c = _digit_rc(int(ch, 16))
        i = c >> 1
        if (c & 1) == 0:
            j = r - i
            u, v = Fraction(i + u, 4), Fraction(j + v, 4)
        else:
            inv += 1
            j = r - 1 - i
            u, v = Fraction(i + 1 - v, 4), Fraction(j + 1 - u, 4)
    return octant, u, v, inv


def _frac_to_dec(f: Fraction) -> Decimal:
    return Decimal(f.numerator) / Decimal(f.denominator)


def oracle_uv_to_lat_lon(octant: int, u_f: Fraction, v_f: Fraction) -> tuple[Decimal, Decimal]:
    with localcontext() as ctx:
        ctx.prec = PREC + 10
        south = octant >= 5
        q = (octant - 5) if south else (octant - 1)
        lon_min = Decimal(-180 + 90 * q)
        s_f = min(Fraction(1), u_f + v_f)
        if s_f == 0:
            return (Decimal(-90 if south else 90), Decimal(0))
        s = _frac_to_dec(s_f)
        z_abs = Decimal(1) - s * s
        r = s * (Decimal(2) - s * s).sqrt()
        lon_deg = lon_min + Decimal(90) * _frac_to_dec(u_f / s_f)
        lat_abs = _dec_atan2(z_abs, r) * _RAD_TO_DEG
        lat = -lat_abs if south else lat_abs
        return (lat, lon_deg)


def oracle_uv_to_xyz(octant: int, u_f: Fraction, v_f: Fraction) -> tuple[Decimal, Decimal, Decimal]:
    with localcontext() as ctx:
        ctx.prec = PREC + 10
        south = octant >= 5
        q = (octant - 5) if south else (octant - 1)
        lon_min = Decimal(-180 + 90 * q)
        s_f = min(Fraction(1), u_f + v_f)
        if s_f == 0:
            return (Decimal(0), Decimal(0), Decimal(-1 if south else 1))
        s = _frac_to_dec(s_f)
        z_abs = Decimal(1) - s * s
        r = s * (Decimal(2) - s * s).sqrt()
        lon_deg = lon_min + Decimal(90) * _frac_to_dec(u_f / s_f)
        lon_rad = lon_deg * _DEG_TO_RAD
        x = r * _dec_cos(lon_rad)
        y = r * _dec_sin(lon_rad)
        z = -z_abs if south else z_abs
        return (x, y, z)


def _corner_uvs_exact(code: str) -> tuple[int, list[tuple[Fraction, Fraction]]]:
    c = _normalize_oracle(code)
    octant, au, av, inv = _decode_uv_exact(c, Fraction(0), Fraction(0))
    _, wu, wv, _ = _decode_uv_exact(c, Fraction(0), Fraction(1))
    _, eu, ev, _ = _decode_uv_exact(c, Fraction(1), Fraction(0))
    south = 1 if octant >= 5 else 0
    if (inv + south) % 2 == 0:
        return octant, [(au, av), (wu, wv), (eu, ev)]
    return octant, [(au, av), (eu, ev), (wu, wv)]


def _boundary_uvs_exact(code: str, n: int) -> tuple[int, list[tuple[Fraction, Fraction]]]:
    octant, corners = _corner_uvs_exact(code)
    pts: list[tuple[Fraction, Fraction]] = []
    for idx in range(3):
        a = corners[idx]
        b = corners[(idx + 1) % 3]
        pts.append(a)
        for k in range(1, n):
            pts.append(
                (
                    Fraction((n - k) * a[0] + k * b[0], n),
                    Fraction((n - k) * a[1] + k * b[1], n),
                )
            )
    return octant, pts


# ---------------------------------------------------------------------------
# Lightweight stdlib JSON Schema Draft 2020-12 validator
# ---------------------------------------------------------------------------


def _resolve_ref(ref: str, root_schema: dict[str, Any]) -> dict[str, Any]:
    if not ref.startswith("#/"):
        raise ValueError(f"Unsupported $ref: {ref}")
    cur: Any = root_schema
    for part in ref[2:].split("/"):
        cur = cur[part]
    return cur


def _json_type_matches(value: Any, expected: str) -> bool:
    if expected == "object":
        return isinstance(value, dict)
    if expected == "array":
        return isinstance(value, list)
    if expected == "string":
        return isinstance(value, str)
    if expected == "boolean":
        return isinstance(value, bool)
    if expected == "null":
        return value is None
    if expected == "integer":
        return isinstance(value, int) and not isinstance(value, bool)
    if expected == "number":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    return False


def _validate_schema(
    instance: Any,
    schema: dict[str, Any],
    root_schema: dict[str, Any],
    path: str = "$",
) -> list[str]:
    if "$ref" in schema:
        return _validate_schema(instance, _resolve_ref(schema["$ref"], root_schema), root_schema, path)

    errors: list[str] = []
    if "oneOf" in schema:
        matches = sum(
            1 for sub in schema["oneOf"] if not _validate_schema(instance, sub, root_schema, path)
        )
        if matches != 1:
            errors.append(f"{path}: expected exactly 1 oneOf match, got {matches}")
        return errors

    if "const" in schema and instance != schema["const"]:
        errors.append(f"{path}: expected const {schema['const']!r}, got {instance!r}")
    if "enum" in schema and instance not in schema["enum"]:
        errors.append(f"{path}: {instance!r} not in enum {schema['enum']!r}")
    if "type" in schema and not _json_type_matches(instance, schema["type"]):
        errors.append(f"{path}: expected type {schema['type']}, got {type(instance).__name__}")
        return errors

    if isinstance(instance, str):
        if "minLength" in schema and len(instance) < schema["minLength"]:
            errors.append(f"{path}: string length {len(instance)} < {schema['minLength']}")
        if "pattern" in schema and re.search(schema["pattern"], instance) is None:
            errors.append(f"{path}: {instance!r} does not match pattern {schema['pattern']!r}")

    if isinstance(instance, (int, float)) and not isinstance(instance, bool):
        if "minimum" in schema and instance < schema["minimum"]:
            errors.append(f"{path}: {instance} < minimum {schema['minimum']}")
        if "maximum" in schema and instance > schema["maximum"]:
            errors.append(f"{path}: {instance} > maximum {schema['maximum']}")
        if "exclusiveMinimum" in schema and instance <= schema["exclusiveMinimum"]:
            errors.append(f"{path}: {instance} <= exclusiveMinimum {schema['exclusiveMinimum']}")

    if isinstance(instance, list):
        if "minItems" in schema and len(instance) < schema["minItems"]:
            errors.append(f"{path}: array length {len(instance)} < {schema['minItems']}")
        if "maxItems" in schema and len(instance) > schema["maxItems"]:
            errors.append(f"{path}: array length {len(instance)} > {schema['maxItems']}")
        if "items" in schema:
            item_schema = schema["items"]
            for idx, item in enumerate(instance):
                errors.extend(_validate_schema(item, item_schema, root_schema, f"{path}[{idx}]"))

    if isinstance(instance, dict):
        for req in schema.get("required", ()):
            if req not in instance:
                errors.append(f"{path}: missing required key {req!r}")
        props = schema.get("properties", {})
        addl = schema.get("additionalProperties", True)
        for key, val in instance.items():
            if key in props:
                errors.extend(_validate_schema(val, props[key], root_schema, f"{path}.{key}"))
            elif addl is False:
                errors.append(f"{path}: unexpected additional property {key!r}")

    return errors


# ---------------------------------------------------------------------------
# Verification runner
# ---------------------------------------------------------------------------


def _load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


_SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$")


def _compare_values(committed: Any, generated: Any, path: str, *, root: bool = False) -> list[str]:
    if type(committed) is not type(generated):
        return [f"{path}: type {type(committed).__name__} != {type(generated).__name__}"]
    if isinstance(committed, float):
        if not math.isclose(committed, generated, rel_tol=1e-13, abs_tol=1e-15):
            return [f"{path}: float drift {committed!r} vs {generated!r}"]
        return []
    if isinstance(committed, list):
        if len(committed) != len(generated):
            return [f"{path}: length {len(committed)} != {len(generated)}"]
        errs: list[str] = []
        for idx, (a, b) in enumerate(zip(committed, generated)):
            errs.extend(_compare_values(a, b, f"{path}[{idx}]"))
        return errs
    if isinstance(committed, dict):
        if set(committed) != set(generated):
            return [f"{path}: keys {sorted(committed)} != {sorted(generated)}"]
        errs = []
        for key in committed:
            if root and key == "spec_version":
                continue
            errs.extend(_compare_values(committed[key], generated[key], f"{path}.{key}"))
        return errs
    if committed != generated:
        return [f"{path}: {committed!r} != {generated!r}"]
    return []


def main() -> int:
    compare_dir: Path | None = None
    args = sys.argv[1:]
    if len(args) == 2 and args[0] == "--compare-dir":
        compare_dir = Path(args[1])
    elif args:
        raise SystemExit("Usage: oracle.py [--compare-dir <path>]")

    expected_spec_version = (REPO_ROOT / "version.txt").read_text(encoding="utf-8").strip()
    vector_files = [
        ("coordinates.json", "coordinates.schema.json"),
        ("geometry.json", "geometry.schema.json"),
        ("neighbors.json", "neighbors.schema.json"),
        ("codec.json", "codec.schema.json"),
        ("invalid.json", "invalid.schema.json"),
    ]

    failures: list[str] = []
    checks = 0
    max_lat_delta = Decimal(0)
    max_lon_delta = Decimal(0)
    max_xyz_delta = Decimal(0)

    # 1. JSON Schema + envelope version validation
    docs: dict[str, dict[str, Any]] = {}
    for vec_name, schema_name in vector_files:
        doc = _load_json(HERE / vec_name)
        schema = _load_json(SCHEMAS_DIR / schema_name)
        docs[vec_name] = doc
        schema_errs = _validate_schema(doc, schema, schema)
        checks += 1
        if schema_errs:
            for e in schema_errs[:10]:
                failures.append(f"[schema:{vec_name}] {e}")
        checks += 1
        sv = doc.get("spec_version")
        if not isinstance(sv, str) or not _SEMVER_RE.fullmatch(sv):
            failures.append(
                f"[version:{vec_name}] spec_version={sv!r} is not a valid semver string"
            )
        if compare_dir is not None:
            checks += 1
            gen_doc = _load_json(compare_dir / vec_name)
            drift = _compare_values(doc, gen_doc, vec_name, root=True)
            if drift:
                for d in drift[:10]:
                    failures.append(f"[drift:{vec_name}] {d}")

    coords = docs["coordinates.json"]
    geom = docs["geometry.json"]
    lat_lon_tol = Decimal(str(coords["tolerances"]["lat_lon_deg"]))
    xyz_tol = Decimal(str(coords["tolerances"]["xyz"]))

    # 2. Forward coordinates (exact match against 60-digit Decimal oracle)
    for tc in coords["from_lat_lon"]:
        checks += 1
        got = oracle_from_lat_lon(tc["lat"], tc["lon"], tc["precision"])
        if got != tc["expected"]:
            failures.append(
                f"[coordinates:from_lat_lon] {tc['description']}: oracle={got!r}, vector={tc['expected']!r}"
            )

    for tc in coords["from_xyz"]:
        checks += 1
        got = oracle_from_xyz(tc["x"], tc["y"], tc["z"], tc["precision"])
        if got != tc["expected"]:
            failures.append(
                f"[coordinates:from_xyz] {tc['description']}: oracle={got!r}, vector={tc['expected']!r}"
            )

    # 3. Inverse centroids (exact rational decode + 60-digit Decimal projection)
    for tc in coords["to_lat_lon"]:
        checks += 1
        c = _normalize_oracle(tc["code"])
        octant, u_f, v_f, _ = _decode_uv_exact(c, Fraction(1, 3), Fraction(1, 3))
        o_lat, o_lon = oracle_uv_to_lat_lon(octant, u_f, v_f)
        d_lat = abs(o_lat - Decimal.from_float(float(tc["expected"][0])))
        d_lon = abs(o_lon - Decimal.from_float(float(tc["expected"][1])))
        max_lat_delta = max(max_lat_delta, d_lat)
        max_lon_delta = max(max_lon_delta, d_lon)
        if d_lat > lat_lon_tol or d_lon > lat_lon_tol:
            failures.append(
                f"[coordinates:to_lat_lon] {tc['description']}: delta=({d_lat:.3e}, {d_lon:.3e})"
            )

    for tc in coords["to_xyz"]:
        checks += 1
        c = _normalize_oracle(tc["code"])
        octant, u_f, v_f, _ = _decode_uv_exact(c, Fraction(1, 3), Fraction(1, 3))
        o_xyz = oracle_uv_to_xyz(octant, u_f, v_f)
        max_d = max(
            abs(o_xyz[i] - Decimal.from_float(float(tc["expected"][i]))) for i in range(3)
        )
        max_xyz_delta = max(max_xyz_delta, max_d)
        if max_d > xyz_tol:
            failures.append(f"[coordinates:to_xyz] {tc['description']}: max_delta={max_d:.3e}")

    # 4. Bounds & boundary geometry + outward CCW winding
    for tc in geom["bounds"]:
        octant, corners = _corner_uvs_exact(tc["code"])
        for idx, (u_f, v_f) in enumerate(corners):
            checks += 1
            o_lat, o_lon = oracle_uv_to_lat_lon(octant, u_f, v_f)
            d_lat = abs(o_lat - Decimal.from_float(float(tc["expected"][idx][0])))
            d_lon = abs(o_lon - Decimal.from_float(float(tc["expected"][idx][1])))
            max_lat_delta = max(max_lat_delta, d_lat)
            max_lon_delta = max(max_lon_delta, d_lon)
            if d_lat > lat_lon_tol or d_lon > lat_lon_tol:
                failures.append(
                    f"[geometry:bounds] {tc['description']} [v{idx}]: delta=({d_lat:.3e}, {d_lon:.3e})"
                )

    for tc in geom["bounds_xyz"]:
        c = _normalize_oracle(tc["code"])
        octant, corners = _corner_uvs_exact(c)
        pts: list[tuple[Decimal, Decimal, Decimal]] = []
        for idx, (u_f, v_f) in enumerate(corners):
            checks += 1
            o_xyz = oracle_uv_to_xyz(octant, u_f, v_f)
            pts.append(o_xyz)
            max_d = max(
                abs(o_xyz[i] - Decimal.from_float(float(tc["expected"][idx][i]))) for i in range(3)
            )
            max_xyz_delta = max(max_xyz_delta, max_d)
            if max_d > xyz_tol:
                failures.append(
                    f"[geometry:bounds_xyz] {tc['description']} [v{idx}]: max_delta={max_d:.3e}"
                )
        # Outward CCW winding check: ((v1 - v0) x (v2 - v0)) . centroid > 0
        checks += 1
        _, cu_f, cv_f, _ = _decode_uv_exact(c, Fraction(1, 3), Fraction(1, 3))
        cent = oracle_uv_to_xyz(octant, cu_f, cv_f)
        e1 = tuple(pts[1][i] - pts[0][i] for i in range(3))
        e2 = tuple(pts[2][i] - pts[0][i] for i in range(3))
        cross = (
            e1[1] * e2[2] - e1[2] * e2[1],
            e1[2] * e2[0] - e1[0] * e2[2],
            e1[0] * e2[1] - e1[1] * e2[0],
        )
        dot = sum(cross[i] * cent[i] for i in range(3))
        if dot <= 0:
            failures.append(
                f"[geometry:winding] {tc['description']}: non-outward winding dot={dot:.3e}"
            )

    for tc in geom["boundary"]:
        octant, uvs = _boundary_uvs_exact(tc["code"], tc["segments_per_edge"])
        for idx, (u_f, v_f) in enumerate(uvs):
            checks += 1
            o_lat, o_lon = oracle_uv_to_lat_lon(octant, u_f, v_f)
            d_lat = abs(o_lat - Decimal.from_float(float(tc["expected"][idx][0])))
            d_lon = abs(o_lon - Decimal.from_float(float(tc["expected"][idx][1])))
            max_lat_delta = max(max_lat_delta, d_lat)
            max_lon_delta = max(max_lon_delta, d_lon)
            if d_lat > lat_lon_tol or d_lon > lat_lon_tol:
                failures.append(
                    f"[geometry:boundary] {tc['description']} [v{idx}]: delta=({d_lat:.3e}, {d_lon:.3e})"
                )

    for tc in geom["boundary_xyz"]:
        octant, uvs = _boundary_uvs_exact(tc["code"], tc["segments_per_edge"])
        for idx, (u_f, v_f) in enumerate(uvs):
            checks += 1
            o_xyz = oracle_uv_to_xyz(octant, u_f, v_f)
            max_d = max(
                abs(o_xyz[i] - Decimal.from_float(float(tc["expected"][idx][i]))) for i in range(3)
            )
            max_xyz_delta = max(max_xyz_delta, max_d)
            if max_d > xyz_tol:
                failures.append(
                    f"[geometry:boundary_xyz] {tc['description']} [v{idx}]: max_delta={max_d:.3e}"
                )

    print(f"Hexzone Independent Arbitrary-Precision Oracle ({PREC} decimal digits)")
    print("=" * 68)
    print(f"Spec version     : {expected_spec_version}")
    print(f"JSON schemas     : {len(vector_files)} validated")
    print(f"Max |delta lat|  : {max_lat_delta:.3e} deg (tol {lat_lon_tol})")
    print(f"Max |delta lon|  : {max_lon_delta:.3e} deg (tol {lat_lon_tol})")
    print(f"Max |delta xyz|  : {max_xyz_delta:.3e} (tol {xyz_tol})")
    print(f"Total checks     : {checks} ({checks - len(failures)} passed, {len(failures)} failed)")

    if failures:
        print("=" * 68)
        print("FAILURES:")
        for msg in failures:
            print(f"  {msg}")
        return 1

    print("STATUS: ALL ORACLE AND SCHEMA CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
