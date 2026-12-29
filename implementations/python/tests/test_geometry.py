"""Unit tests for hexzone coordinate conversions, bounds, and boundaries."""

from __future__ import annotations

import math
import unittest

import hexzone


class TestCoordinateValidation(unittest.TestCase):
    def test_precision_validation(self) -> None:
        for bad in [0, -1, -10]:
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    hexzone.from_lat_lon(0.0, 0.0, bad)
                with self.assertRaises(ValueError):
                    hexzone.from_xyz(1.0, 0.0, 0.0, bad)
        for bad_type in [True, False, 1.0, 2.5, "4", None]:
            with self.subTest(bad_type=bad_type):
                with self.assertRaises(TypeError):
                    hexzone.from_lat_lon(0.0, 0.0, bad_type)  # type: ignore[arg-type]
                with self.assertRaises(TypeError):
                    hexzone.from_xyz(1.0, 0.0, 0.0, bad_type)  # type: ignore[arg-type]

    def test_segments_per_edge_validation(self) -> None:
        for bad in [0, -1, -5]:
            with self.assertRaises(ValueError):
                hexzone.boundary("1", bad)
            with self.assertRaises(ValueError):
                hexzone.boundary_xyz("1", bad)
        for bad_type in [True, False, 1.0, "2", None]:
            with self.assertRaises(TypeError):
                hexzone.boundary("1", bad_type)  # type: ignore[arg-type]
            with self.assertRaises(TypeError):
                hexzone.boundary_xyz("1", bad_type)  # type: ignore[arg-type]

    def test_from_lat_lon_rejects_bad_coords(self) -> None:
        for bad_type in [True, False, "0", None, 1j]:
            with self.assertRaises(TypeError):
                hexzone.from_lat_lon(bad_type, 0.0, 4)  # type: ignore[arg-type]
            with self.assertRaises(TypeError):
                hexzone.from_lat_lon(0.0, bad_type, 4)  # type: ignore[arg-type]

        bad_pairs = [
            (math.nan, 0.0),
            (0.0, math.nan),
            (math.inf, 0.0),
            (-math.inf, 0.0),
            (0.0, math.inf),
            (0.0, -math.inf),
            (90.0001, 0.0),
            (-90.0001, 0.0),
            (0.0, 180.0001),
            (0.0, -180.0001),
            (10**400, 0.0),
        ]
        for lat, lon in bad_pairs:
            with self.subTest(lat=lat, lon=lon):
                with self.assertRaises(ValueError):
                    hexzone.from_lat_lon(lat, lon, 4)

    def test_from_xyz_rejects_bad_vectors(self) -> None:
        for bad_type in [True, False, "1", None, 1j]:
            with self.assertRaises(TypeError):
                hexzone.from_xyz(bad_type, 0.0, 0.0, 4)  # type: ignore[arg-type]
            with self.assertRaises(TypeError):
                hexzone.from_xyz(0.0, bad_type, 0.0, 4)  # type: ignore[arg-type]
            with self.assertRaises(TypeError):
                hexzone.from_xyz(0.0, 0.0, bad_type, 4)  # type: ignore[arg-type]

        bad_vecs = [
            (0.0, 0.0, 0.0),
            (-0.0, -0.0, -0.0),
            (math.nan, 0.0, 0.0),
            (0.0, math.nan, 0.0),
            (0.0, 0.0, math.nan),
            (math.inf, 0.0, 0.0),
            (0.0, -math.inf, 0.0),
            (0.0, 0.0, math.inf),
            (10**400, 0.0, 0.0),
        ]
        for x, y, z in bad_vecs:
            with self.subTest(vec=(x, y, z)):
                with self.assertRaises(ValueError):
                    hexzone.from_xyz(x, y, z, 4)


class TestExactBoundaries(unittest.TestCase):
    def test_aliases(self) -> None:
        self.assertIs(hexzone.encode, hexzone.from_lat_lon)
        self.assertIs(hexzone.decode, hexzone.to_lat_lon)

    def test_poles_independent_of_longitude(self) -> None:
        for p in (1, 4, 8, 12, 16):
            north = "1" + "0" * (p - 1)
            south = "5" + "0" * (p - 1)
            for lon in (-180.0, -135.0, -90.0, -45.0, 0.0, 45.0, 90.0, 135.0, 180.0):
                self.assertEqual(hexzone.from_lat_lon(90.0, lon, p), north)
                self.assertEqual(hexzone.from_lat_lon(-90.0, lon, p), south)
            self.assertEqual(hexzone.from_xyz(0.0, 0.0, 1.0, p), north)
            self.assertEqual(hexzone.from_xyz(0.0, 0.0, 42.5, p), north)
            self.assertEqual(hexzone.from_xyz(0.0, 0.0, -1.0, p), south)
            self.assertEqual(hexzone.from_xyz(-0.0, -0.0, -1e-300, p), south)

    def test_polar_bounds_exact_tuple(self) -> None:
        for octant in range(1, 5):
            self.assertEqual(hexzone.bounds(str(octant))[0], (90.0, 0.0))
            self.assertEqual(hexzone.bounds_xyz(str(octant))[0], (0.0, 0.0, 1.0))
            self.assertEqual(hexzone.bounds(str(octant) + "000")[0], (90.0, 0.0))
            self.assertEqual(hexzone.bounds_xyz(str(octant) + "000")[0], (0.0, 0.0, 1.0))
        for octant in range(5, 9):
            self.assertEqual(hexzone.bounds(str(octant))[0], (-90.0, 0.0))
            self.assertEqual(hexzone.bounds_xyz(str(octant))[0], (0.0, 0.0, -1.0))
            self.assertEqual(hexzone.bounds(str(octant) + "000")[0], (-90.0, 0.0))
            self.assertEqual(hexzone.bounds_xyz(str(octant) + "000")[0], (0.0, 0.0, -1.0))

    def test_octant_meridians_and_equator(self) -> None:
        # Half-open longitude intervals: [-180, -90), [-90, 0), [0, 90), [90, 180)
        # +180 wraps to -180. Latitude >= 0 selects North (1-4), < 0 selects South (5-8).
        self.assertEqual(hexzone.from_lat_lon(0.0, -180.0, 1), "1")
        self.assertEqual(hexzone.from_lat_lon(0.0, -90.0, 1), "2")
        self.assertEqual(hexzone.from_lat_lon(0.0, 0.0, 1), "3")
        self.assertEqual(hexzone.from_lat_lon(0.0, 90.0, 1), "4")
        self.assertEqual(hexzone.from_lat_lon(0.0, 180.0, 1), "1")
        self.assertEqual(hexzone.from_lat_lon(-0.0, 0.0, 1), "3")

        self.assertEqual(hexzone.from_lat_lon(-0.1, -180.0, 1), "5")
        self.assertEqual(hexzone.from_lat_lon(-0.1, -90.0, 1), "6")
        self.assertEqual(hexzone.from_lat_lon(-0.1, 0.0, 1), "7")
        self.assertEqual(hexzone.from_lat_lon(-0.1, 90.0, 1), "8")
        self.assertEqual(hexzone.from_lat_lon(-0.1, 180.0, 1), "5")

        # Exact equator Cartesian vectors
        self.assertEqual(hexzone.from_xyz(-1.0, 0.0, 0.0, 1), "1")
        self.assertEqual(hexzone.from_xyz(0.0, -1.0, 0.0, 1), "2")
        self.assertEqual(hexzone.from_xyz(1.0, 0.0, 0.0, 1), "3")
        self.assertEqual(hexzone.from_xyz(0.0, 1.0, 0.0, 1), "4")
        self.assertEqual(hexzone.from_xyz(-1.0, 0.0, -0.0, 1), "1")
        self.assertEqual(hexzone.from_xyz(-1.0, 0.0, -1e-6, 1), "5")
        self.assertEqual(hexzone.from_xyz(0.0, -1.0, -1e-6, 1), "6")
        self.assertEqual(hexzone.from_xyz(1.0, 0.0, -1e-6, 1), "7")
        self.assertEqual(hexzone.from_xyz(0.0, 1.0, -1e-6, 1), "8")

        # Dyadic scaling invariance in from_xyz
        self.assertEqual(
            hexzone.from_xyz(1e300, -1e300, 1e300, 12),
            hexzone.from_xyz(1.0, -1.0, 1.0, 12),
        )
        self.assertEqual(
            hexzone.from_xyz(1e-300, -1e-300, 1e-300, 12),
            hexzone.from_xyz(1.0, -1.0, 1.0, 12),
        )

    def test_equator_no_negative_zero(self) -> None:
        # Southern octants' base vertices lie on the equator (lat = 0.0, z = 0.0)
        for octant in "5678":
            for code in (octant, octant + "b", octant + "9", octant + "f"):
                corners = hexzone.bounds(code)
                corners_xyz = hexzone.bounds_xyz(code)
                for lat, lon in corners[1:]:
                    self.assertEqual(lat, 0.0)
                    self.assertEqual(math.copysign(1.0, lat), 1.0)
                    if lon == 0.0:
                        self.assertEqual(math.copysign(1.0, lon), 1.0)
                for x, y, z in corners_xyz[1:]:
                    self.assertEqual(z, 0.0)
                    self.assertEqual(math.copysign(1.0, z), 1.0)
                    if x == 0.0:
                        self.assertEqual(math.copysign(1.0, x), 1.0)
                    if y == 0.0:
                        self.assertEqual(math.copysign(1.0, y), 1.0)

    def test_closed_antimeridian_in_bounds_and_boundary(self) -> None:
        # Octants 4 and 8 span [90, 180] closed (do NOT wrap +180.0 to -180.0).
        # The polar apex itself returns (±90.0, 0.0).
        for octant in ("4", "8"):
            corners = hexzone.bounds(octant)
            self.assertIsInstance(corners, tuple)
            self.assertEqual(len(corners), 3)
            lons = [lon for _, lon in corners]
            self.assertIn(90.0, lons)
            self.assertIn(180.0, lons)
            ring = hexzone.boundary(octant, 4)
            self.assertIsInstance(ring, list)
            ring_lons = [lon for _, lon in ring]
            self.assertIn(180.0, ring_lons)
            self.assertEqual(ring[0][1], 0.0)
            self.assertTrue(
                all(90.0 <= lon <= 180.0 for lat, lon in ring if abs(lat) != 90.0)
            )

        # Non-polar antimeridian-touching zones stay strictly within [90, 180]
        for code in ("4f", "8f", "4fff", "8fff"):
            ring = hexzone.boundary(code, 4)
            self.assertIn(180.0, [lon for _, lon in ring])
            self.assertTrue(all(90.0 <= lon <= 180.0 for _, lon in ring))

        # Octants 1 and 5 span [-180, -90]
        for octant in ("1", "5"):
            lons = [lon for _, lon in hexzone.bounds(octant)]
            self.assertIn(-180.0, lons)
            self.assertIn(-90.0, lons)

    def test_dyadic_boundary_and_exact_u_plus_v_equals_1(self) -> None:
        # -168.75° is exactly t = (-168.75 - (-180.0)) / 90.0 = 0.125 = 1/8
        # On the equator (s = 1.0): u = 0.125, v = 0.875 -> U = 0.5, V = 3.5 -> r=3, i=0, j=3 -> '9'
        # Next step: u = 0.5, v = 0.5 -> U = 2.0, V = 2.0 -> r=3, i=2, j=1 -> 'd' -> (0.0, 1.0) -> '9'
        code = hexzone.from_lat_lon(0.0, -168.75, 4)
        self.assertEqual(code, "19d9")
        # Also verify the exact (0.5, 0.5) base vertex directly in lat/lon -> octant 1, t=0.5, s=1.0
        self.assertEqual(hexzone.from_lat_lon(0.0, -135.0, 4), "1d99")
        self.assertEqual(hexzone.from_lat_lon(0.0, -135.0, 1), "1")
        self.assertEqual(hexzone.from_lat_lon(0.0, -135.0, 2), "1d")
        # Exact vertex u + v = 1 via t = 0.25, s = 1.0 -> U=1, V=3 -> r=3, i=1, j=2 -> 'b'
        self.assertEqual(hexzone.from_lat_lon(0.0, -157.5, 3), "1b9")
        # Exact vertex t = 0.75, s = 1.0 -> U=3, V=1 -> r=3, i=3, j=0 -> 'f'
        self.assertEqual(hexzone.from_lat_lon(0.0, -112.5, 3), "1f9")

    def test_from_lat_lon_and_from_xyz_exact_dyadic_vertex_agreement(self) -> None:
        # At equator (lat=0, z=0), t=0.5 -> lon=-135, x=-1, y=-1 -> u+v==1 exact
        self.assertEqual(
            hexzone.from_lat_lon(0.0, -135.0, 8),
            hexzone.from_xyz(-1.0, -1.0, 0.0, 8),
        )


if __name__ == "__main__":
    unittest.main()
