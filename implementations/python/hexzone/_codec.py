"""Hexzone validation, normalization, formatting, and compact integer helpers."""

from __future__ import annotations

import math
import re

_URI_PREFIX_RE = re.compile(r" *hexzone:", re.ASCII | re.IGNORECASE)
_VALID_UNCASED_RE = re.compile(r"[1-8][0-9a-fA-F]*", re.ASCII)
_URI_SCHEME = "hexzone:"
_OCTANT_CHARS = frozenset("12345678")
_MAX_UINT64 = (1 << 64) - 1


def _require_positive_int(value: object, name: str) -> int:
    """Validate that *value* is an exact ``int`` >= 1 (rejects ``bool`` and subclasses)."""
    if type(value) is not int:
        raise TypeError(f"{name} must be an int, got {type(value).__name__}")
    if value < 1:
        raise ValueError(f"{name} must be >= 1, got {value}")
    return value


def _require_finite_real(value: object, name: str) -> float:
    """Validate that *value* is a finite ``int`` or ``float`` (rejects ``bool`` and subclasses)."""
    if type(value) not in (int, float):
        raise TypeError(f"{name} must be a real number (int or float), got {type(value).__name__}")
    try:
        result = float(value)
    except OverflowError as exc:
        raise ValueError(f"{name} must be finite, got {value!r}") from exc
    if not math.isfinite(result):
        raise ValueError(f"{name} must be finite, got {value!r}")
    return result


def normalize(code: str) -> str:
    """Normalize and validate a Hexzone code or ``hexzone:`` URI.

    Optionally strips a leading ASCII ``hexzone:`` URI scheme prefix
    (case-insensitive, optionally preceded by ASCII spaces ``' '``), strips
    ASCII hyphens (``'-'``) and spaces (``' '``) anywhere in the remainder,
    validates strictly against ASCII ``^[1-8][0-9a-fA-F]*$``, and lowercases.
    """
    if not isinstance(code, str):
        raise TypeError(f"code must be a str, got {type(code).__name__}")
    match = _URI_PREFIX_RE.match(code)
    body = code[match.end() :] if match else code
    cleaned = body.replace("-", "").replace(" ", "")
    if not _VALID_UNCASED_RE.fullmatch(cleaned):
        raise ValueError(f"invalid hexzone code: {code!r}")
    return cleaned.lower()


def is_valid(code: object) -> bool:
    """Return ``True`` iff *code* passes :func:`normalize` without error."""
    try:
        normalize(code)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return False
    return True


def format(code: str) -> str:
    """Format a Hexzone code using ``5-5-2`` display grouping, then ``-4`` chunks."""
    c = normalize(code)
    n = len(c)
    if n <= 5:
        return c
    parts = [c[:5], c[5:10]]
    if n > 10:
        parts.append(c[10:12])
    if n > 12:
        for i in range(12, n, 4):
            parts.append(c[i : i + 4])
    return "-".join(parts)


def to_uri(code: str) -> str:
    """Return the canonical ``hexzone:<canonical>`` URI string for *code*."""
    return f"{_URI_SCHEME}{normalize(code)}"


def to_int(code: str) -> int:
    """Pack a normalized Hexzone code of precision 1..16 into a ``uint64`` integer."""
    c = normalize(code)
    if len(c) > 16:
        raise ValueError(f"to_int supports precision 1..16 only, got length {len(c)}")
    return int(c, 16)


def from_int(n: int) -> str:
    """Decode a packed ``uint64`` Hexzone integer (precision 1..16) to canonical form."""
    if type(n) is not int:
        raise TypeError(f"n must be an int, got {type(n).__name__}")
    if n <= 0 or n > _MAX_UINT64:
        raise ValueError(f"n must be in range 1..{_MAX_UINT64}, got {n}")
    code = f"{n:x}"
    if code[0] not in _OCTANT_CHARS:
        raise ValueError(
            f"invalid leading octant nibble {code[0]!r} in {n:#x}; expected 1..8"
        )
    return code
