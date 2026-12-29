"""Unit tests for hexzone hierarchy and neighbor operations."""

from __future__ import annotations

import math
import random
import unittest

import hexzone


def _ref_neighbor_recursive(code: str, edge: int) -> str:
    """Literal recursive translation of SPEC.md §4.2 for cross-checking."""
    octant = int(code[0])
    if len(code) == 1:
        if edge == 0:
            return str(4 if octant == 1 else 8 if octant == 5 else octant - 1)
        if edge == 1:
            return str(1 if octant == 4 else 5 if octant == 8 else octant + 1)
        return str(octant + 4 if octant <= 4 else octant - 4)

    d = int(code[-1], 16)
    r = math.isqrt(d)
    c = d - r * r
    parent = code[:-1]

    if edge == 0:
        if c > 0:
            return parent + f"{d - 1:x}"
        pn = _ref_neighbor_recursive(parent, 0)
        on_oct_w = all(
            (int(ch, 16) - math.isqrt(int(ch, 16)) ** 2) == 0 for ch in parent[1:]
        )
        nr = r if on_oct_w else (3 - r)
        return pn + f"{nr * nr + 2 * nr:x}"

    if edge == 1:
        if c < 2 * r:
            return parent + f"{d + 1:x}"
        pn = _ref_neighbor_recursive(parent, 1)
        on_oct_e = all(
            (int(ch, 16) - math.isqrt(int(ch, 16)) ** 2) == 2 * math.isqrt(int(ch, 16))
            for ch in parent[1:]
        )
        nr = r if on_oct_e else (3 - r)
        return pn + f"{nr * nr:x}"

    if c % 2 == 0:
        if r < 3:
            return parent + f"{(r + 1) ** 2 + c + 1:x}"
        return _ref_neighbor_recursive(parent, 2) + f"{d:x}"
    return parent + f"{(r - 1) ** 2 + c - 1:x}"


def _all_zones_at_precision(p: int) -> list[str]:
    zones = [str(o) for o in range(1, 9)]
    for _ in range(p - 1):
        nxt: list[str] = []
        for z in zones:
            nxt.extend(hexzone.children(z))
        zones = nxt
    return zones


def _quantize_xyz(v: tuple[float, float, float]) -> tuple[int, int, int]:
    return (round(v[0] * 1e12), round(v[1] * 1e12), round(v[2] * 1e12))


class TestHierarchy(unittest.TestCase):
    def test_parent_and_children(self) -> None:
        for octant in "12345678":
            self.assertIsNone(hexzone.parent(octant))
            kids = hexzone.children(octant)
            self.assertEqual(len(kids), 16)
            self.assertEqual(kids, tuple(octant + h for h in "0123456789abcdef"))
            for k in kids:
                self.assertEqual(hexzone.parent(k), octant)

        self.assertEqual(hexzone.parent("1a4c"), "1a4")
        self.assertEqual(hexzone.parent("1A-4C"), "1a4")


class TestNeighbors(unittest.TestCase):
    def test_iterative_matches_recursive_spec(self) -> None:
        for p in (1, 2, 3):
            for z in _all_zones_at_precision(p):
                expected = tuple(_ref_neighbor_recursive(z, e) for e in (0, 1, 2))
                self.assertEqual(hexzone.edge_neighbors(z), expected, msg=z)

        rng = random.Random(20260401)
        hex_digits = "0123456789abcdef"
        for p in range(4, 17):
            for _ in range(30):
                z = str(rng.randint(1, 8)) + "".join(rng.choices(hex_digits, k=p - 1))
                expected = tuple(_ref_neighbor_recursive(z, e) for e in (0, 1, 2))
                self.assertEqual(hexzone.edge_neighbors(z), expected, msg=z)
            # Also exercise octant-edge and base-edge chains
            for edge_digit in ("0", "3", "8", "f", "9", "b", "d"):
                z = "3" + edge_digit * (p - 1)
                expected = tuple(_ref_neighbor_recursive(z, e) for e in (0, 1, 2))
                self.assertEqual(hexzone.edge_neighbors(z), expected, msg=z)

    def test_brute_force_p1_and_p2(self) -> None:
        for p in (1, 2):
            zones = _all_zones_at_precision(p)
            corner_map = {z: {_quantize_xyz(v) for v in hexzone.bounds_xyz(z)} for z in zones}
            for z in zones:
                zc = corner_map[z]
                brute_edge: set[str] = set()
                brute_vert: set[str] = set()
                for other in zones:
                    if other == z:
                        continue
                    shared = len(zc & corner_map[other])
                    if shared == 2:
                        brute_edge.add(other)
                    elif shared == 1:
                        brute_vert.add(other)
                edge_n = hexzone.edge_neighbors(z)
                vert_n = hexzone.vertex_neighbors(z)
                all_n = hexzone.all_neighbors(z)
                self.assertEqual(set(edge_n), brute_edge, msg=z)
                self.assertEqual(vert_n, tuple(sorted(brute_vert)), msg=z)
                self.assertEqual(all_n, tuple(sorted(brute_edge | brute_vert)), msg=z)

    def test_degree_counts_and_symmetry(self) -> None:
        # p = 1: all 8 octants have 3 vertex-only and 6 total neighbors
        for octant in "12345678":
            e = hexzone.edge_neighbors(octant)
            v = hexzone.vertex_neighbors(octant)
            a = hexzone.all_neighbors(octant)
            self.assertEqual(len(e), 3)
            self.assertEqual(len(v), 3)
            self.assertEqual(len(a), 6)
            self.assertTrue(set(e).isdisjoint(v))
            self.assertEqual(a, tuple(sorted(e + v)))

        # p >= 2: 24 corner-touching zones have 7 vertex / 10 total, all others 9 / 12
        for p in (2, 3, 5, 12):
            corners = {o + d * (p - 1) for o in "12345678" for d in "09f"}
            self.assertEqual(len(corners), 24)
            for z in corners:
                e = hexzone.edge_neighbors(z)
                v = hexzone.vertex_neighbors(z)
                a = hexzone.all_neighbors(z)
                self.assertEqual(len(v), 7, msg=z)
                self.assertEqual(len(a), 10, msg=z)
                self.assertTrue(set(e).isdisjoint(v))
                self.assertEqual(a, tuple(sorted(e + v)))
                for nb in e:
                    self.assertIn(z, hexzone.edge_neighbors(nb))
                for nb in v:
                    self.assertIn(z, hexzone.vertex_neighbors(nb))
                for nb in a:
                    self.assertIn(z, hexzone.all_neighbors(nb))

        # Interior zones (exhaustive at p=2, sampled through p=16)
        corners_p2 = {o + d for o in "12345678" for d in "09f"}
        for z in _all_zones_at_precision(2):
            expected_v = 7 if z in corners_p2 else 9
            expected_a = 10 if z in corners_p2 else 12
            self.assertEqual(len(hexzone.vertex_neighbors(z)), expected_v, msg=z)
            self.assertEqual(len(hexzone.all_neighbors(z)), expected_a, msg=z)

        rng = random.Random(99)
        hex_digits = "0123456789abcdef"
        for p in range(3, 17):
            corners = {o + d * (p - 1) for o in "12345678" for d in "09f"}
            for _ in range(25):
                z = str(rng.randint(1, 8)) + "".join(rng.choices(hex_digits, k=p - 1))
                e = hexzone.edge_neighbors(z)
                v = hexzone.vertex_neighbors(z)
                a = hexzone.all_neighbors(z)
                self.assertEqual(len(v), 7 if z in corners else 9, msg=z)
                self.assertEqual(len(a), 10 if z in corners else 12, msg=z)
                self.assertTrue(set(e).isdisjoint(v))
                self.assertEqual(a, tuple(sorted(e + v)))
                self.assertEqual(v, tuple(sorted(v)))
                self.assertEqual(a, tuple(sorted(a)))
                for nb in e:
                    self.assertIn(z, hexzone.edge_neighbors(nb))
                for nb in v:
                    self.assertIn(z, hexzone.vertex_neighbors(nb))
                for nb in a:
                    self.assertIn(z, hexzone.all_neighbors(nb))

    def test_high_precision_iterative_no_recursion_error(self) -> None:
        # Depth 2000 exceeds Python's default recursion limit (1000)
        p = 2000
        pole = "1" + "0" * (p - 1)
        equator_e = "4" + "f" * (p - 1)
        equator_b = "1" + "9" * (p - 1)
        mid = "3" + "6" * (p - 1)

        for code in (pole, equator_e, equator_b, mid):
            w, e, b = hexzone.edge_neighbors(code)
            self.assertEqual(len(w), p)
            self.assertEqual(len(e), p)
            self.assertEqual(len(b), p)
            self.assertIn(code, hexzone.edge_neighbors(w))
            self.assertIn(code, hexzone.edge_neighbors(e))
            self.assertIn(code, hexzone.edge_neighbors(b))
            self.assertEqual(len(hexzone.parent(code) or ""), p - 1)
            self.assertEqual(len(hexzone.children(code)), 16)
            formatted = hexzone.format(code)
            self.assertEqual(hexzone.normalize(formatted), code)
            self.assertFalse(formatted.endswith("-"))

        self.assertEqual(len(hexzone.vertex_neighbors(pole)), 7)
        self.assertEqual(len(hexzone.all_neighbors(pole)), 10)
        self.assertEqual(len(hexzone.vertex_neighbors(equator_e)), 7)
        self.assertEqual(len(hexzone.all_neighbors(equator_e)), 10)
        self.assertEqual(len(hexzone.vertex_neighbors(mid)), 9)
        self.assertEqual(len(hexzone.all_neighbors(mid)), 12)


if __name__ == "__main__":
    unittest.main()
