"""Hexzone hierarchy and neighbor operations (iterative, no recursion limit)."""

from __future__ import annotations

from ._codec import normalize
from ._geometry import _HEX, _RC, _parity

_OPPOSITE_EDGE = (1, 0, 2)
_CCW_EDGES = ((0, 2, 1), (1, 2, 0))


def _neighbor(code: str, edge: int) -> str:
    """Return the neighbor of canonical *code* across local *edge* (0=west, 1=east, 2=base).

    Implemented iteratively so arbitrarily high precisions never hit Python's
    recursion limit.
    """
    n = len(code)
    out = list(code)

    if edge == 0:  # west -> enters neighbor's east
        i = n - 1
        while i >= 1:
            d = int(out[i], 16)
            _, c = _RC[d]
            if c > 0:
                out[i] = _HEX[d - 1]
                for k in range(i + 1, n):
                    rk, _ = _RC[int(out[k], 16)]
                    nr = 3 - rk
                    out[k] = _HEX[nr * nr + 2 * nr]
                return "".join(out)
            i -= 1
        octant = int(out[0])
        out[0] = str(4 if octant == 1 else 8 if octant == 5 else octant - 1)
        for k in range(1, n):
            rk, _ = _RC[int(out[k], 16)]
            out[k] = _HEX[rk * rk + 2 * rk]
        return "".join(out)

    if edge == 1:  # east -> enters neighbor's west
        i = n - 1
        while i >= 1:
            d = int(out[i], 16)
            r, c = _RC[d]
            if c < 2 * r:
                out[i] = _HEX[d + 1]
                for k in range(i + 1, n):
                    rk, _ = _RC[int(out[k], 16)]
                    nr = 3 - rk
                    out[k] = _HEX[nr * nr]
                return "".join(out)
            i -= 1
        octant = int(out[0])
        out[0] = str(1 if octant == 4 else 5 if octant == 8 else octant + 1)
        for k in range(1, n):
            rk, _ = _RC[int(out[k], 16)]
            out[k] = _HEX[rk * rk]
        return "".join(out)

    # edge == 2: base -> enters neighbor's base
    i = n - 1
    while i >= 1:
        d = int(out[i], 16)
        r, c = _RC[d]
        if (c & 1) == 0:
            if r < 3:
                out[i] = _HEX[(r + 1) * (r + 1) + c + 1]
                return "".join(out)
            i -= 1
        else:
            out[i] = _HEX[(r - 1) * (r - 1) + c - 1]
            return "".join(out)
    octant = int(out[0])
    out[0] = str(octant + 4 if octant <= 4 else octant - 4)
    return "".join(out)


def _fan_neighbors(code: str) -> tuple[set[str], set[str]]:
    edge_set = {_neighbor(code, 0), _neighbor(code, 1), _neighbor(code, 2)}
    all_set: set[str] = set()
    for start_edge in (0, 1, 2):
        curr = code
        out_edge = start_edge
        while True:
            nxt = _neighbor(curr, out_edge)
            if nxt == code:
                break
            all_set.add(nxt)
            entered = _OPPOSITE_EDGE[out_edge]
            ring = _CCW_EDGES[_parity(nxt)]
            curr = nxt
            out_edge = ring[(ring.index(entered) + 1) % 3]
    return edge_set, all_set


def parent(code: str) -> str | None:
    """Return the parent code, or ``None`` for a top-level octant (precision 1)."""
    c = normalize(code)
    return None if len(c) == 1 else c[:-1]


def children(code: str) -> tuple[str, ...]:
    """Return the 16 child codes in ascending ``0..f`` order."""
    c = normalize(code)
    return tuple(c + h for h in _HEX)


def edge_neighbors(code: str) -> tuple[str, str, str]:
    """Return the 3 edge-adjacent neighbors in local ``(west, east, base)`` order."""
    c = normalize(code)
    return (_neighbor(c, 0), _neighbor(c, 1), _neighbor(c, 2))


def vertex_neighbors(code: str) -> tuple[str, ...]:
    """Return lexicographically sorted vertex-only neighbors (count: 3, 7, or 9)."""
    c = normalize(code)
    edge_set, all_set = _fan_neighbors(c)
    return tuple(sorted(all_set - edge_set))


def all_neighbors(code: str) -> tuple[str, ...]:
    """Return lexicographically sorted edge + vertex neighbors (count: 6, 10, or 12)."""
    c = normalize(code)
    _, all_set = _fan_neighbors(c)
    return tuple(sorted(all_set))
