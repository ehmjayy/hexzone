"""Property tests across precisions 1..16 (and best-effort sanity above 16)."""

from __future__ import annotations

import math
import random
import unittest

import hexzone


def _sub(
    a: tuple[float, float, float], b: tuple[float, float, float]
) -> tuple[float, float, float]:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _cross(
    a: tuple[float, float, float], b: tuple[float, float, float]
) -> tuple[float, float, float]:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def _dot(
    a: tuple[float, float, float], b: tuple[float, float, float]
) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _dist(
    a: tuple[float, float, float], b: tuple[float, float, float]
) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _lat_lon_to_unit_xyz(lat: float, lon: float) -> tuple[float, float, float]:
    lat_r = math.radians(lat)
    lon_r = math.radians(lon)
    c = math.cos(lat_r)
    return (c * math.cos(lon_r), c * math.sin(lon_r), math.sin(lat_r))


def _triangle_area_proxy(
    verts: tuple[
        tuple[float, float, float],
        tuple[float, float, float],
        tuple[float, float, float],
    ],
) -> float:
    v0, v1, v2 = verts
    cp = _cross(_sub(v1, v0), _sub(v2, v0))
    return 0.5 * math.hypot(cp[0], cp[1], cp[2])


class TestProperties(unittest.TestCase):
    def test_prefix_containment_and_monotonic_precision(self) -> None:
        rng = random.Random(1337)
        for _ in range(100):
            # Sample uniformly on sphere
            u = rng.uniform(-1.0, 1.0)
            lat = math.degrees(math.asin(u))
            lon = rng.uniform(-180.0, 180.0)
            full_code = hexzone.from_lat_lon(lat, lon, 16)
            self.assertEqual(len(full_code), 16)

            prev_area = math.inf
            prev_max_r = math.inf
            for k in range(1, 17):
                prefix = full_code[:k]
                self.assertEqual(hexzone.from_lat_lon(lat, lon, k), prefix)
                if k > 1:
                    self.assertEqual(hexzone.parent(prefix), full_code[: k - 1])
                else:
                    self.assertIsNone(hexzone.parent(prefix))

                verts = hexzone.bounds_xyz(prefix)
                centroid = hexzone.to_xyz(prefix)
                area = _triangle_area_proxy(verts)
                max_r = max(_dist(v, centroid) for v in verts)
                self.assertLess(area, prev_area)
                self.assertLess(max_r, prev_max_r)
                prev_area = area
                prev_max_r = max_r

    def test_centroid_reencode_and_xyz_consistency(self) -> None:
        rng = random.Random(4242)
        hex_digits = "0123456789abcdef"
        for p in range(1, 17):
            for _ in range(25):
                code = str(rng.randint(1, 8)) + "".join(rng.choices(hex_digits, k=p - 1))
                lat, lon = hexzone.to_lat_lon(code)
                xyz = hexzone.to_xyz(code)

                self.assertGreaterEqual(lat, -90.0)
                self.assertLessEqual(lat, 90.0)
                self.assertGreaterEqual(lon, -180.0)
                self.assertLess(lon, 180.0)
                self.assertAlmostEqual(math.hypot(*xyz), 1.0, delta=1e-14)

                self.assertEqual(hexzone.from_lat_lon(lat, lon, p), code, msg=code)
                self.assertEqual(hexzone.from_xyz(*xyz, p), code, msg=code)

                expected_xyz = _lat_lon_to_unit_xyz(lat, lon)
                for a, b in zip(xyz, expected_xyz):
                    self.assertAlmostEqual(a, b, delta=1e-14, msg=code)

    def test_outward_ccw_winding(self) -> None:
        # Exhaustive p = 1 (8 octants)
        for o in "12345678":
            v0, v1, v2 = hexzone.bounds_xyz(o)
            centroid = hexzone.to_xyz(o)
            self.assertGreater(_dot(_cross(_sub(v1, v0), _sub(v2, v0)), centroid), 0.0)

        # Exhaustive p = 2 (128 zones)
        for o in "12345678":
            for child in hexzone.children(o):
                v0, v1, v2 = hexzone.bounds_xyz(child)
                centroid = hexzone.to_xyz(child)
                self.assertGreater(
                    _dot(_cross(_sub(v1, v0), _sub(v2, v0)), centroid), 0.0, msg=child
                )

        # Sampled p = 3..16
        rng = random.Random(2025)
        hex_digits = "0123456789abcdef"
        for p in range(3, 17):
            for _ in range(30):
                code = str(rng.randint(1, 8)) + "".join(rng.choices(hex_digits, k=p - 1))
                v0, v1, v2 = hexzone.bounds_xyz(code)
                centroid = hexzone.to_xyz(code)
                self.assertGreater(
                    _dot(_cross(_sub(v1, v0), _sub(v2, v0)), centroid), 0.0, msg=code
                )

    def test_boundary_counts_and_shared_edge_symmetry(self) -> None:
        rng = random.Random(777)
        hex_digits = "0123456789abcdef"
        for p in (1, 2, 4, 8, 12, 16):
            code = str(rng.randint(1, 8)) + "".join(rng.choices(hex_digits, k=p - 1))
            self.assertEqual(hexzone.boundary(code, 1), list(hexzone.bounds(code)))
            self.assertEqual(hexzone.boundary_xyz(code, 1), list(hexzone.bounds_xyz(code)))
            for n in (2, 3, 5, 8):
                ring = hexzone.boundary(code, n)
                ring_xyz = hexzone.boundary_xyz(code, n)
                self.assertEqual(len(ring), 3 * n)
                self.assertEqual(len(ring_xyz), 3 * n)
                # Ensure unclosed (first vertex not repeated at end)
                self.assertNotEqual(ring[0], ring[-1])
                self.assertNotEqual(ring_xyz[0], ring_xyz[-1])
                # Every unit vector stays normalized
                for v in ring_xyz:
                    self.assertAlmostEqual(math.hypot(*v), 1.0, delta=1e-14)

        # Shared-edge symmetry across opposite traversal directions (in 3D xyz to avoid ±180 seam)
        def edge_samples(code: str, n: int) -> list[frozenset[tuple[int, int, int]]]:
            pts = hexzone.boundary_xyz(code, n)
            edges: list[frozenset[tuple[int, int, int]]] = []
            for i in range(3):
                seg = [pts[(i * n + k) % (3 * n)] for k in range(n + 1)]
                edges.append(
                    frozenset((round(x * 1e12), round(y * 1e12), round(z * 1e12)) for x, y, z in seg)
                )
            return edges

        for code in ("1", "3a", "59", "7f", "2b5c"):
            n = 5
            my_edges = edge_samples(code, n)
            for nb in hexzone.edge_neighbors(code):
                nb_edges = edge_samples(nb, n)
                matches = [e for e in my_edges if e in nb_edges]
                self.assertEqual(len(matches), 1, msg=f"{code} <-> {nb}")

    def test_to_int_hierarchy_properties_p1_to_p16(self) -> None:
        rng = random.Random(31415)
        hex_digits = "0123456789abcdef"
        for p in range(1, 17):
            for _ in range(25):
                code = str(rng.randint(1, 8)) + "".join(rng.choices(hex_digits, k=p - 1))
                val = hexzone.to_int(code)
                self.assertEqual(hexzone.from_int(val), code)
                self.assertEqual((val.bit_length() + 3) // 4, p)
                par = hexzone.parent(code)
                if par is None:
                    self.assertEqual(val >> 4, 0)
                else:
                    self.assertEqual(val >> 4, hexzone.to_int(par))

    def test_high_precision_best_effort_coordinates(self) -> None:
        for p in (17, 20, 24):
            code = hexzone.from_lat_lon(37.7749, -122.4194, p)
            self.assertEqual(len(code), p)
            self.assertTrue(hexzone.is_valid(code))
            lat, lon = hexzone.to_lat_lon(code)
            self.assertAlmostEqual(lat, 37.7749, delta=1e-6)
            self.assertAlmostEqual(lon, -122.4194, delta=1e-6)
            xyz = hexzone.to_xyz(code)
            self.assertAlmostEqual(math.hypot(*xyz), 1.0, delta=1e-14)
            code_xyz = hexzone.from_xyz(*xyz, p)
            self.assertEqual(len(code_xyz), p)
            self.assertTrue(hexzone.is_valid(code_xyz))

    def test_boundary_and_extreme_xyz_stress(self) -> None:
        boundary_lons = (-180.0, -90.0, 0.0, 90.0, 180.0)
        deltas = (-1e-15, -1e-12, 0.0, 1e-12, 1e-15)
        for lon in boundary_lons:
            for delta in deltas:
                clamped_lon = max(-180.0, min(180.0, lon + delta))
                for lat in (-90.0, -45.0, 0.0, 45.0, 90.0):
                    code = hexzone.from_lat_lon(lat, clamped_lon, 16)
                    self.assertEqual(len(code), 16)
                    self.assertTrue(hexzone.is_valid(code))

        # Extreme finite xyz scales (near subnormal minimum up to half of float64 max)
        scales = (1e-320, 1e-300, 1e-150, 1.0, 1e150, 1e300, 1e307)
        for s in scales:
            code = hexzone.from_xyz(s, -s, s, 12)
            self.assertEqual(len(code), 12)
            self.assertTrue(hexzone.is_valid(code))
            self.assertEqual(hexzone.from_xyz(0.0, 0.0, s, 8), "10000000")
            self.assertEqual(hexzone.from_xyz(0.0, 0.0, -s, 8), "50000000")


if __name__ == "__main__":
    unittest.main()
