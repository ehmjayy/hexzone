"""Unit tests for hexzone normalization, validation, formatting, and FR-12 int packing."""

from __future__ import annotations

import math
import unittest

import hexzone


class _IntSub(int):
    pass


class _FloatSub(float):
    pass


class TestNormalizationAndValidation(unittest.TestCase):
    def test_normalize_valid_cases(self) -> None:
        self.assertEqual(hexzone.normalize("1"), "1")
        self.assertEqual(hexzone.normalize("8"), "8")
        self.assertEqual(hexzone.normalize("1A4C9-E2B70-F3"), "1a4c9e2b70f3")
        self.assertEqual(hexzone.normalize("  1a 4c-9 -- e2b 70 f3  "), "1a4c9e2b70f3")
        self.assertEqual(hexzone.normalize("---- 1 - A - F ----"), "1af")
        self.assertEqual(hexzone.normalize("80123456789ABCDEF"), "80123456789abcdef")
        self.assertEqual(hexzone.normalize("hexzone:1a4c9e2b70f3"), "1a4c9e2b70f3")
        self.assertEqual(hexzone.normalize("HEXZONE:1A4C9-E2B70-F3"), "1a4c9e2b70f3")
        self.assertEqual(hexzone.normalize("  HexZone: 1a 4c-9  "), "1a4c9")
        self.assertEqual(hexzone.normalize("\u25b31a4c9-e2b70-f3"), "1a4c9e2b70f3")
        self.assertEqual(hexzone.normalize("\u25b3 1a4c9-e2b70-f3"), "1a4c9e2b70f3")
        self.assertEqual(hexzone.normalize("  \u0394 1A4C9-E2B70-F3  "), "1a4c9e2b70f3")

    def test_normalize_and_is_valid_reject_invalid(self) -> None:
        invalid_strings = [
            "",
            "   ",
            "---",
            " - - ",
            "0",
            "9",
            "a",
            "f",
            "0123",
            "9abc",
            "0x1a",
            "1a_2b",
            "1a.2b",
            "1a/2b",
            "1a\t2b",
            "1a\n2b",
            "1a\r2b",
            "1a\n",  # trailing newline must not pass regex $
            "\n1a",
            "1a\u20132b",  # en dash
            "1a\u20142b",  # em dash
            "1a\u22122b",  # minus sign
            "1a\u00a02b",  # non-breaking space
            "1a\u20032b",  # em space
            "1g",
            "1\uff41",  # fullwidth 'a'
            "1\u212a",  # Kelvin sign
            "hexzone:",
            "hexzone:   ---",
            "hexzone:0",
            "hexzone://1a",
            "hexzone:hexzone:1a",
            "hex-zone:1a",
            "hexzone :1a",
            "-hexzone:1a",
            "hz:1a",
            "geo:1a",
            "hexzone:1a?p=4",
            "hexzone:1a#top",
            "\nhexzone:1a",
            "hexzone:1a\n",
            "h\uff45xzone:1a",
            "\u25b3",
            "\u25b3\u25b3 1a",
            "hexzone:\u25b3 1a",
            "\u25b3 hexzone:1a",
            "1a\u25b32b",
            "^1a",
            "|>1a",
            ">1a",
            "<1a",
        ]
        for bad in invalid_strings:
            with self.subTest(bad=bad):
                self.assertFalse(hexzone.is_valid(bad))
                with self.assertRaises(ValueError):
                    hexzone.normalize(bad)

    def test_is_valid_accepts_normalizable_and_rejects_non_strings(self) -> None:
        for good in ["1", "8", "1A4C9-E2B70-F3", " 2 a b ", "5-0-0"]:
            with self.subTest(good=good):
                self.assertTrue(hexzone.is_valid(good))

        for non_str in [None, 1, 1.5, True, False, b"1a", ["1a"], {"code": "1a"}, object()]:
            with self.subTest(non_str=non_str):
                self.assertFalse(hexzone.is_valid(non_str))
                with self.assertRaises(TypeError):
                    hexzone.normalize(non_str)  # type: ignore[arg-type]

    def test_every_code_accepting_function_normalizes(self) -> None:
        canonical = "1a4c9e2b70f3"
        for messy in ("  1A4C9 - E2B70  F3 ", "  HexZone: 1A4C9 - E2B70  F3 "):
            with self.subTest(messy=messy):
                self.assertEqual(hexzone.to_lat_lon(messy), hexzone.to_lat_lon(canonical))
                self.assertEqual(hexzone.decode(messy), hexzone.decode(canonical))
                self.assertEqual(hexzone.to_xyz(messy), hexzone.to_xyz(canonical))
                self.assertEqual(hexzone.bounds(messy), hexzone.bounds(canonical))
                self.assertEqual(hexzone.bounds_xyz(messy), hexzone.bounds_xyz(canonical))
                self.assertEqual(hexzone.boundary(messy, 2), hexzone.boundary(canonical, 2))
                self.assertEqual(hexzone.boundary_xyz(messy, 2), hexzone.boundary_xyz(canonical, 2))
                self.assertEqual(hexzone.parent(messy), hexzone.parent(canonical))
                self.assertEqual(hexzone.children(messy), hexzone.children(canonical))
                self.assertEqual(hexzone.edge_neighbors(messy), hexzone.edge_neighbors(canonical))
                self.assertEqual(hexzone.vertex_neighbors(messy), hexzone.vertex_neighbors(canonical))
                self.assertEqual(hexzone.all_neighbors(messy), hexzone.all_neighbors(canonical))
                self.assertEqual(hexzone.format(messy), hexzone.format(canonical))
                self.assertEqual(hexzone.to_uri(messy), f"hexzone:{canonical}")
                self.assertEqual(hexzone.normalize(messy), canonical)
                self.assertEqual(hexzone.to_int(messy), hexzone.to_int(canonical))

        bad = "1a_2b"
        for fn in (
            hexzone.to_lat_lon,
            hexzone.decode,
            hexzone.to_xyz,
            hexzone.bounds,
            hexzone.bounds_xyz,
            hexzone.boundary,
            hexzone.boundary_xyz,
            hexzone.parent,
            hexzone.children,
            hexzone.edge_neighbors,
            hexzone.vertex_neighbors,
            hexzone.all_neighbors,
            hexzone.format,
            hexzone.to_uri,
            hexzone.normalize,
            hexzone.to_int,
        ):
            with self.subTest(fn=fn.__name__):
                with self.assertRaises(ValueError):
                    fn(bad)


class TestFormat(unittest.TestCase):
    def test_format_grouping(self) -> None:
        cases = [
            ("1", "\u25b31"),
            ("1a4c", "\u25b31a4c"),
            ("1a4c9", "\u25b31a4c9"),
            ("1a4c9e", "\u25b31a4c9-e"),
            ("1a4c9e2b", "\u25b31a4c9-e2b"),
            ("1a4c9e2b70", "\u25b31a4c9-e2b70"),
            ("1a4c9e2b70f", "\u25b31a4c9-e2b70-f"),
            ("1a4c9e2b70f3", "\u25b31a4c9-e2b70-f3"),
            ("1a4c9e2b70f38", "\u25b31a4c9-e2b70-f3-8"),
            ("1a4c9e2b70f384d2", "\u25b31a4c9-e2b70-f3-84d2"),
            ("1a4c9e2b70f384d2a", "\u25b31a4c9-e2b70-f3-84d2-a"),
            ("1a4c9e2b70f384d2abcd", "\u25b31a4c9-e2b70-f3-84d2-abcd"),
            ("1A4C9 E2B70-F384D2", "\u25b31a4c9-e2b70-f3-84d2"),
            ("\u0394 1A4C9 E2B70-F384D2", "\u25b31a4c9-e2b70-f3-84d2"),
        ]
        for raw, expected in cases:
            with self.subTest(raw=raw):
                self.assertEqual(hexzone.format(raw), expected)


class TestCompactInt(unittest.TestCase):
    def test_to_int_and_from_int_basics(self) -> None:
        for octant in range(1, 9):
            code = str(octant)
            self.assertEqual(hexzone.to_int(code), octant)
            self.assertEqual(hexzone.from_int(octant), code)

        max_code = "8" + "f" * 15
        max_val = 0x8FFFFFFFFFFFFFFF
        self.assertEqual(hexzone.to_int(max_code), max_val)
        self.assertEqual(hexzone.from_int(max_val), max_code)
        self.assertEqual(hexzone.to_int("1A4C9-E2B70-F3-84D2"), 0x1A4C9E2B70F384D2)
        self.assertEqual(hexzone.from_int(0x1A4C9E2B70F384D2), "1a4c9e2b70f384d2")

    def test_to_int_rejects_above_precision_16(self) -> None:
        with self.assertRaises(ValueError):
            hexzone.to_int("1" + "0" * 16)
        with self.assertRaises(ValueError):
            hexzone.to_int("8" + "f" * 20)

    def test_from_int_rejects_invalid_values(self) -> None:
        for bad_type in [True, False, 1.0, "1", None]:
            with self.subTest(bad_type=bad_type):
                with self.assertRaises(TypeError):
                    hexzone.from_int(bad_type)  # type: ignore[arg-type]
        self.assertEqual(hexzone.from_int(_IntSub(1)), "1")

        bad_vals = [
            0,
            -1,
            -0x123,
            1 << 64,
            (1 << 64) - 1,  # leading nibble f
            0x9,
            0xA,
            0xB,
            0xC,
            0xD,
            0xE,
            0xF,
            0x90,
            0xF123456789ABCDEF,
            0x9000000000000000,
        ]
        for bad in bad_vals:
            with self.subTest(bad=hex(bad)):
                with self.assertRaises(ValueError):
                    hexzone.from_int(bad)

    def test_all_top_nibbles_9_to_f_rejected_across_lengths(self) -> None:
        for length in range(1, 17):
            shift = 4 * (length - 1)
            for nibble in range(0x9, 0x10):
                with self.assertRaises(ValueError):
                    hexzone.from_int(nibble << shift)

    def test_int_and_float_subclasses_accepted_and_bool_rejected(self) -> None:
        self.assertEqual(
            hexzone.from_lat_lon(_FloatSub(0.0), _FloatSub(0.0), _IntSub(4)),
            hexzone.from_lat_lon(0.0, 0.0, 4),
        )
        self.assertEqual(hexzone.boundary("1", _IntSub(2)), hexzone.boundary("1", 2))
        self.assertEqual(hexzone.boundary_xyz("1", _IntSub(2)), hexzone.boundary_xyz("1", 2))
        self.assertEqual(hexzone.from_int(_IntSub(0x1A)), "1a")

        for b in (True, False):
            with self.assertRaises(TypeError):
                hexzone.from_lat_lon(b, 0.0, 4)
            with self.assertRaises(TypeError):
                hexzone.from_lat_lon(0.0, b, 4)
            with self.assertRaises(TypeError):
                hexzone.from_lat_lon(0.0, 0.0, b)
            with self.assertRaises(TypeError):
                hexzone.boundary("1", b)
            with self.assertRaises(TypeError):
                hexzone.boundary_xyz("1", b)
            with self.assertRaises(TypeError):
                hexzone.from_int(b)


if __name__ == "__main__":
    unittest.main()
