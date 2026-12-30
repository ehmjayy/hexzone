"""Validate the Python reference implementation against canonical test-vectors/."""

from __future__ import annotations

import json
import math
import re
import unittest
from pathlib import Path
from typing import Any

import hexzone

VECTORS_DIR = Path(__file__).resolve().parents[3] / "test-vectors"
_SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$")


def _load_json(name: str) -> dict[str, Any]:
    path = VECTORS_DIR / name
    return json.loads(path.read_text(encoding="utf-8"))


def _decode_float_input(value: Any) -> Any:
    if isinstance(value, dict) and set(value.keys()) == {"special"}:
        tag = value["special"]
        if tag == "nan":
            return math.nan
        if tag == "inf":
            return math.inf
        if tag == "-inf":
            return -math.inf
        if tag == "-0.0":
            return -0.0
        raise ValueError(f"unknown special float tag: {tag!r}")
    return value


def _decode_from_int_input(value: Any) -> Any:
    if isinstance(value, dict) and set(value.keys()) == {"bigint"}:
        return int(value["bigint"], 10)
    return value


def _expected_exc(label: str) -> type[Exception]:
    if label == "value_error":
        return ValueError
    if label == "type_error":
        return TypeError
    raise ValueError(f"unknown error label: {label!r}")


class TestCanonicalVectors(unittest.TestCase):
    def _assert_no_negative_zero(self, value: Any, msg: str) -> None:
        if isinstance(value, float):
            if value == 0.0:
                self.assertEqual(math.copysign(1.0, value), 1.0, msg=f"-0.0 in {msg}")
        elif isinstance(value, (list, tuple)):
            for item in value:
                self._assert_no_negative_zero(item, msg)

    def _assert_point_close(
        self,
        actual: tuple[float, ...],
        expected: list[float],
        tol: float,
        check_no_neg_zero: bool,
        msg: str,
    ) -> None:
        self.assertEqual(len(actual), len(expected), msg=msg)
        for a, e in zip(actual, expected):
            self.assertAlmostEqual(a, e, delta=tol, msg=msg)
        if check_no_neg_zero:
            self._assert_no_negative_zero(actual, msg)

    def _assert_ring_close(
        self,
        actual: list[tuple[float, ...]] | tuple[tuple[float, ...], ...],
        expected: list[list[float]],
        tol: float,
        check_no_neg_zero: bool,
        msg: str,
    ) -> None:
        self.assertEqual(len(actual), len(expected), msg=msg)
        for pt_a, pt_e in zip(actual, expected):
            self._assert_point_close(pt_a, pt_e, tol, check_no_neg_zero, msg)

    def test_expected_vector_files_present(self) -> None:
        actual = sorted(p.name for p in VECTORS_DIR.glob("*.json"))
        self.assertEqual(
            actual,
            [
                "codec.json",
                "coordinates.json",
                "geometry.json",
                "invalid.json",
                "neighbors.json",
            ],
        )

    def test_coordinates_vectors(self) -> None:
        data = _load_json("coordinates.json")
        self.assertEqual(data["schema_version"], "1.0")
        self.assertRegex(data["spec_version"], _SEMVER_RE)
        tol_ll = data["tolerances"]["lat_lon_deg"]
        tol_xyz = data["tolerances"]["xyz"]
        self.assertEqual(tol_ll, 1e-12)
        self.assertEqual(tol_xyz, 1e-14)

        seen_ll_p: set[int] = set()
        for case in data["from_lat_lon"]:
            lat = _decode_float_input(case["lat"])
            lon = _decode_float_input(case["lon"])
            p = case["precision"]
            seen_ll_p.add(p)
            with self.subTest(fn="from_lat_lon", desc=case["description"], p=p):
                self.assertEqual(hexzone.from_lat_lon(lat, lon, p), case["expected"])
                self.assertEqual(hexzone.encode(lat, lon, p), case["expected"])
        self.assertEqual(seen_ll_p, set(range(1, 17)))

        seen_xyz_p: set[int] = set()
        for case in data["from_xyz"]:
            x = _decode_float_input(case["x"])
            y = _decode_float_input(case["y"])
            z = _decode_float_input(case["z"])
            p = case["precision"]
            seen_xyz_p.add(p)
            with self.subTest(fn="from_xyz", desc=case["description"], p=p):
                self.assertEqual(hexzone.from_xyz(x, y, z, p), case["expected"])
        self.assertEqual(seen_xyz_p, set(range(1, 17)))

        for case in data["to_lat_lon"]:
            code = case["code"]
            check_nz = bool(case.get("assert_no_negative_zero", False))
            with self.subTest(fn="to_lat_lon", code=code):
                actual = hexzone.to_lat_lon(code)
                self._assert_point_close(actual, case["expected"], tol_ll, check_nz, code)
                self.assertEqual(hexzone.decode(code), actual)

        for case in data["to_xyz"]:
            code = case["code"]
            check_nz = bool(case.get("assert_no_negative_zero", False))
            with self.subTest(fn="to_xyz", code=code):
                actual = hexzone.to_xyz(code)
                self._assert_point_close(actual, case["expected"], tol_xyz, check_nz, code)

    def test_geometry_vectors(self) -> None:
        data = _load_json("geometry.json")
        self.assertEqual(data["schema_version"], "1.0")
        self.assertRegex(data["spec_version"], _SEMVER_RE)
        tol_ll = data["tolerances"]["lat_lon_deg"]
        tol_xyz = data["tolerances"]["xyz"]

        for case in data["bounds"]:
            code = case["code"]
            check_nz = bool(case.get("assert_no_negative_zero", False))
            with self.subTest(fn="bounds", code=code):
                actual = hexzone.bounds(code)
                self.assertIsInstance(actual, tuple)
                self._assert_ring_close(actual, case["expected"], tol_ll, check_nz, code)

        for case in data["bounds_xyz"]:
            code = case["code"]
            check_nz = bool(case.get("assert_no_negative_zero", False))
            with self.subTest(fn="bounds_xyz", code=code):
                actual = hexzone.bounds_xyz(code)
                self.assertIsInstance(actual, tuple)
                self._assert_ring_close(actual, case["expected"], tol_xyz, check_nz, code)

        for case in data["boundary"]:
            code = case["code"]
            n = case["segments_per_edge"]
            check_nz = bool(case.get("assert_no_negative_zero", False))
            with self.subTest(fn="boundary", code=code, n=n):
                actual = hexzone.boundary(code, n)
                self.assertIsInstance(actual, list)
                self._assert_ring_close(actual, case["expected"], tol_ll, check_nz, f"{code}:{n}")
                if n == 1:
                    self.assertEqual(actual, list(hexzone.bounds(code)))

        for case in data["boundary_xyz"]:
            code = case["code"]
            n = case["segments_per_edge"]
            check_nz = bool(case.get("assert_no_negative_zero", False))
            with self.subTest(fn="boundary_xyz", code=code, n=n):
                actual = hexzone.boundary_xyz(code, n)
                self.assertIsInstance(actual, list)
                self._assert_ring_close(actual, case["expected"], tol_xyz, check_nz, f"{code}:{n}")
                if n == 1:
                    self.assertEqual(actual, list(hexzone.bounds_xyz(code)))

        # Verify shared-edge opposite-direction vertex symmetry in 3D unit vectors
        def edge_sequences(code: str, n: int) -> list[list[tuple[float, float, float]]]:
            pts = hexzone.boundary_xyz(code, n)
            return [[pts[(i * n + k) % (3 * n)] for k in range(n + 1)] for i in range(3)]

        for pair in data["shared_edge_pairs"]:
            a, b, n = pair["a"], pair["b"], pair["segments_per_edge"]
            with self.subTest(fn="shared_edge", a=a, b=b, n=n):
                edges_a = edge_sequences(a, n)
                edges_b = edge_sequences(b, n)
                matches = 0
                for ea in edges_a:
                    for eb in edges_b:
                        eb_rev = list(reversed(eb))
                        if all(
                            all(abs(x - y) <= tol_xyz for x, y in zip(pa, pb))
                            for pa, pb in zip(ea, eb_rev)
                        ):
                            matches += 1
                self.assertEqual(matches, 1, msg=f"{a} <-> {b}")

    def test_neighbors_vectors(self) -> None:
        data = _load_json("neighbors.json")
        self.assertEqual(data["schema_version"], "1.0")
        self.assertRegex(data["spec_version"], _SEMVER_RE)

        for case in data["parent"]:
            with self.subTest(fn="parent", code=case["code"]):
                self.assertEqual(hexzone.parent(case["code"]), case["expected"])

        for case in data["children"]:
            with self.subTest(fn="children", code=case["code"]):
                actual = hexzone.children(case["code"])
                self.assertIsInstance(actual, tuple)
                self.assertEqual(list(actual), case["expected"])

        for case in data["neighbors"]:
            code = case["code"]
            with self.subTest(fn="neighbors", code=code):
                self.assertEqual(list(hexzone.edge_neighbors(code)), case["edge_neighbors"])
                self.assertEqual(list(hexzone.vertex_neighbors(code)), case["vertex_neighbors"])
                self.assertEqual(list(hexzone.all_neighbors(code)), case["all_neighbors"])

    def test_codec_vectors(self) -> None:
        data = _load_json("codec.json")
        self.assertEqual(data["schema_version"], "1.0")
        self.assertRegex(data["spec_version"], _SEMVER_RE)

        for case in data["normalize"]:
            with self.subTest(fn="normalize", raw=case["input"]):
                self.assertEqual(hexzone.normalize(case["input"]), case["expected"])

        for case in data["is_valid"]:
            with self.subTest(fn="is_valid", raw=case["input"]):
                self.assertIs(hexzone.is_valid(case["input"]), case["expected"])

        for case in data["format"]:
            with self.subTest(fn="format", raw=case["input"]):
                self.assertEqual(hexzone.format(case["input"]), case["expected"])

        for case in data["to_uri"]:
            with self.subTest(fn="to_uri", raw=case["input"]):
                self.assertEqual(hexzone.to_uri(case["input"]), case["expected"])

        seen_to_int_p: set[int] = set()
        for case in data["to_int"]:
            seen_to_int_p.add(case["precision"])
            expected_int = int(case["expected"], 10)
            self.assertEqual(expected_int, int(case["expected_hex"], 16))
            with self.subTest(fn="to_int", code=case["code"]):
                self.assertEqual(hexzone.to_int(case["code"]), expected_int)
        self.assertEqual(seen_to_int_p, set(range(1, 17)))

        seen_from_int_p: set[int] = set()
        for case in data["from_int"]:
            seen_from_int_p.add(case["precision"])
            n = int(case["input"], 10)
            self.assertEqual(n, int(case["input_hex"], 16))
            with self.subTest(fn="from_int", n=case["input_hex"]):
                self.assertEqual(hexzone.from_int(n), case["expected"])
        self.assertEqual(seen_from_int_p, set(range(1, 17)))

    def test_invalid_vectors(self) -> None:
        data = _load_json("invalid.json")
        self.assertEqual(data["schema_version"], "1.0")
        self.assertRegex(data["spec_version"], _SEMVER_RE)

        for case in data["from_lat_lon"]:
            lat = _decode_float_input(case["lat"])
            lon = _decode_float_input(case["lon"])
            p = case["precision"]
            exc = _expected_exc(case["error"])
            with self.subTest(fn="from_lat_lon", desc=case["description"]):
                with self.assertRaises(exc):
                    hexzone.from_lat_lon(lat, lon, p)
                with self.assertRaises(exc):
                    hexzone.encode(lat, lon, p)

        for case in data["from_xyz"]:
            x = _decode_float_input(case["x"])
            y = _decode_float_input(case["y"])
            z = _decode_float_input(case["z"])
            p = case["precision"]
            exc = _expected_exc(case["error"])
            with self.subTest(fn="from_xyz", desc=case["description"]):
                with self.assertRaises(exc):
                    hexzone.from_xyz(x, y, z, p)

        for case in data["boundary_segments"]:
            code = case["code"]
            segs = case["segments_per_edge"]
            exc = _expected_exc(case["error"])
            with self.subTest(fn="boundary_segments", desc=case["description"]):
                with self.assertRaises(exc):
                    hexzone.boundary(code, segs)
                with self.assertRaises(exc):
                    hexzone.boundary_xyz(code, segs)

        code_apis = [getattr(hexzone, name) for name in data["code_accepting_apis"]]
        for case in data["code_inputs"]:
            raw = case["code"]
            exc = _expected_exc(case["error"])
            for fn in code_apis:
                with self.subTest(fn=fn.__name__, desc=case["description"]):
                    with self.assertRaises(exc):
                        fn(raw)

        for case in data["to_int"]:
            exc = _expected_exc(case["error"])
            with self.subTest(fn="to_int", desc=case["description"]):
                with self.assertRaises(exc):
                    hexzone.to_int(case["code"])

        for case in data["from_int"]:
            val = _decode_from_int_input(case["input"])
            exc = _expected_exc(case["error"])
            with self.subTest(fn="from_int", desc=case["description"]):
                with self.assertRaises(exc):
                    hexzone.from_int(val)


if __name__ == "__main__":
    unittest.main()
