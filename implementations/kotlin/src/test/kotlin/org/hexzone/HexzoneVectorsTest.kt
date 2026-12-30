package org.hexzone

import org.json.JSONArray
import org.json.JSONObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.math.BigInteger
import java.nio.file.Files
import java.nio.file.Path
import kotlin.math.abs
import kotlin.math.max

class HexzoneVectorsTest {
    private val vectorsDir: Path = resolveVectorsDir()

    private fun resolveVectorsDir(): Path {
        val candidates = listOf(
            Path.of("../../test-vectors"),
            Path.of("test-vectors"),
        )
        return candidates.firstOrNull { Files.isDirectory(it) }
            ?: error("Could not locate test-vectors directory from ${Path.of("").toAbsolutePath()}")
    }

    private val semverPattern = Regex("^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?$")

    private fun loadJson(name: String): JSONObject {
        val data = JSONObject(Files.readString(vectorsDir.resolve(name)))
        assertEquals("1.0", data.getString("schema_version"), "$name: unexpected schema_version")
        val specVersion = data.getString("spec_version")
        assertTrue(
            semverPattern.matches(specVersion),
            "$name: spec_version is not valid semver: $specVersion",
        )
        return data
    }

    private fun readDouble(value: Any?): Double = when (value) {
        is JSONObject -> when (val special = value.getString("special")) {
            "nan" -> Double.NaN
            "inf" -> Double.POSITIVE_INFINITY
            "-inf" -> Double.NEGATIVE_INFINITY
            "-0.0" -> -0.0
            else -> error("Unknown special float tag: $special")
        }
        is Number -> value.toDouble()
        else -> error("Expected number or special float object, got $value")
    }

    private fun assertPositiveZeroIfZero(actual: Double, label: String) {
        if (actual == 0.0) {
            assertEquals(
                0L,
                actual.toRawBits(),
                "$label expected +0.0 (raw bits 0) but got -0.0",
            )
        }
    }

    private fun assertClose(expected: Double, actual: Double, tol: Double, label: String): Double {
        val diff = abs(actual - expected)
        assertTrue(diff <= tol, "$label expected $expected, got $actual (diff=$diff > tol=$tol)")
        return diff
    }

    private fun JSONArray.toStringList(): List<String> =
        List(length()) { i -> getString(i) }

    @Test
    fun coordinatesVectors() {
        val data = loadJson("coordinates.json")
        val tolerances = data.getJSONObject("tolerances")
        val latLonTol = tolerances.getDouble("lat_lon_deg")
        val xyzTol = tolerances.getDouble("xyz")

        val fromLatLon = data.getJSONArray("from_lat_lon")
        val fromLatLonPrecisions = mutableSetOf<Int>()
        for (i in 0 until fromLatLon.length()) {
            val tc = fromLatLon.getJSONObject(i)
            val lat = readDouble(tc.get("lat"))
            val lon = readDouble(tc.get("lon"))
            val precision = tc.getInt("precision")
            val expected = tc.getString("expected")
            fromLatLonPrecisions.add(precision)
            assertEquals(
                expected,
                Hexzone.fromLatLon(lat, lon, precision),
                "from_lat_lon[$i] ${tc.getString("description")}",
            )
            assertEquals(
                expected,
                Hexzone.encode(lat, lon, precision),
                "encode[$i] ${tc.getString("description")}",
            )
        }
        assertEquals((1..16).toSet(), fromLatLonPrecisions)

        val fromXyz = data.getJSONArray("from_xyz")
        val fromXyzPrecisions = mutableSetOf<Int>()
        for (i in 0 until fromXyz.length()) {
            val tc = fromXyz.getJSONObject(i)
            val x = readDouble(tc.get("x"))
            val y = readDouble(tc.get("y"))
            val z = readDouble(tc.get("z"))
            val precision = tc.getInt("precision")
            val expected = tc.getString("expected")
            fromXyzPrecisions.add(precision)
            assertEquals(
                expected,
                Hexzone.fromXyz(x, y, z, precision),
                "from_xyz[$i] ${tc.getString("description")}",
            )
        }
        assertEquals((1..16).toSet(), fromXyzPrecisions)

        var maxLatLonDelta = 0.0
        val toLatLon = data.getJSONArray("to_lat_lon")
        for (i in 0 until toLatLon.length()) {
            val tc = toLatLon.getJSONObject(i)
            val code = tc.getString("code")
            val expected = tc.getJSONArray("expected")
            val actual = Hexzone.toLatLon(code)
            val desc = "to_lat_lon[$i] ${tc.getString("description")}"
            maxLatLonDelta = max(maxLatLonDelta, assertClose(expected.getDouble(0), actual.lat, latLonTol, "$desc lat"))
            maxLatLonDelta = max(maxLatLonDelta, assertClose(expected.getDouble(1), actual.lon, latLonTol, "$desc lon"))
            assertEquals(actual, Hexzone.decode(code), "$desc decode alias")
            if (tc.optBoolean("assert_no_negative_zero", false)) {
                assertPositiveZeroIfZero(actual.lat, "$desc lat")
                assertPositiveZeroIfZero(actual.lon, "$desc lon")
            }
        }

        var maxXyzDelta = 0.0
        val toXyz = data.getJSONArray("to_xyz")
        for (i in 0 until toXyz.length()) {
            val tc = toXyz.getJSONObject(i)
            val code = tc.getString("code")
            val expected = tc.getJSONArray("expected")
            val actual = Hexzone.toXyz(code)
            val desc = "to_xyz[$i] ${tc.getString("description")}"
            maxXyzDelta = max(maxXyzDelta, assertClose(expected.getDouble(0), actual.x, xyzTol, "$desc x"))
            maxXyzDelta = max(maxXyzDelta, assertClose(expected.getDouble(1), actual.y, xyzTol, "$desc y"))
            maxXyzDelta = max(maxXyzDelta, assertClose(expected.getDouble(2), actual.z, xyzTol, "$desc z"))
            if (tc.optBoolean("assert_no_negative_zero", false)) {
                assertPositiveZeroIfZero(actual.x, "$desc x")
                assertPositiveZeroIfZero(actual.y, "$desc y")
                assertPositiveZeroIfZero(actual.z, "$desc z")
            }
        }

        assertTrue(maxLatLonDelta <= latLonTol)
        assertTrue(maxXyzDelta <= xyzTol)
    }

    @Test
    fun geometryVectors() {
        val data = loadJson("geometry.json")
        val tolerances = data.getJSONObject("tolerances")
        val latLonTol = tolerances.getDouble("lat_lon_deg")
        val xyzTol = tolerances.getDouble("xyz")

        val bounds = data.getJSONArray("bounds")
        for (i in 0 until bounds.length()) {
            val tc = bounds.getJSONObject(i)
            val code = tc.getString("code")
            val expected = tc.getJSONArray("expected")
            val actual = Hexzone.bounds(code)
            val list = listOf(actual.v0, actual.v1, actual.v2)
            val checkPosZero = tc.optBoolean("assert_no_negative_zero", false)
            for (v in 0..2) {
                val exp = expected.getJSONArray(v)
                val desc = "bounds[$i] v$v ${tc.getString("description")}"
                assertClose(exp.getDouble(0), list[v].lat, latLonTol, "$desc lat")
                assertClose(exp.getDouble(1), list[v].lon, latLonTol, "$desc lon")
                if (checkPosZero) {
                    assertPositiveZeroIfZero(list[v].lat, "$desc lat")
                    assertPositiveZeroIfZero(list[v].lon, "$desc lon")
                }
            }
        }

        val boundsXyz = data.getJSONArray("bounds_xyz")
        for (i in 0 until boundsXyz.length()) {
            val tc = boundsXyz.getJSONObject(i)
            val code = tc.getString("code")
            val expected = tc.getJSONArray("expected")
            val actual = Hexzone.boundsXyz(code)
            val list = listOf(actual.v0, actual.v1, actual.v2)
            val checkPosZero = tc.optBoolean("assert_no_negative_zero", false)
            for (v in 0..2) {
                val exp = expected.getJSONArray(v)
                val desc = "bounds_xyz[$i] v$v ${tc.getString("description")}"
                assertClose(exp.getDouble(0), list[v].x, xyzTol, "$desc x")
                assertClose(exp.getDouble(1), list[v].y, xyzTol, "$desc y")
                assertClose(exp.getDouble(2), list[v].z, xyzTol, "$desc z")
                if (checkPosZero) {
                    assertPositiveZeroIfZero(list[v].x, "$desc x")
                    assertPositiveZeroIfZero(list[v].y, "$desc y")
                    assertPositiveZeroIfZero(list[v].z, "$desc z")
                }
            }
            // Outward CCW winding check: ((v1 - v0) x (v2 - v0)) dot centroid > 0
            val c = Hexzone.toXyz(code)
            val e1x = list[1].x - list[0].x
            val e1y = list[1].y - list[0].y
            val e1z = list[1].z - list[0].z
            val e2x = list[2].x - list[0].x
            val e2y = list[2].y - list[0].y
            val e2z = list[2].z - list[0].z
            val nx = e1y * e2z - e1z * e2y
            val ny = e1z * e2x - e1x * e2z
            val nz = e1x * e2y - e1y * e2x
            val dot = nx * c.x + ny * c.y + nz * c.z
            assertTrue(dot > 0.0, "bounds_xyz[$i] winding normal dot centroid must be > 0, got $dot")
        }

        val boundary = data.getJSONArray("boundary")
        for (i in 0 until boundary.length()) {
            val tc = boundary.getJSONObject(i)
            val code = tc.getString("code")
            val n = tc.getInt("segments_per_edge")
            val expected = tc.getJSONArray("expected")
            val actual = Hexzone.boundary(code, n)
            assertEquals(expected.length(), actual.size, "boundary[$i] length")
            val checkPosZero = tc.optBoolean("assert_no_negative_zero", false)
            for (v in 0 until expected.length()) {
                val exp = expected.getJSONArray(v)
                val desc = "boundary[$i] v$v ${tc.getString("description")}"
                assertClose(exp.getDouble(0), actual[v].lat, latLonTol, "$desc lat")
                assertClose(exp.getDouble(1), actual[v].lon, latLonTol, "$desc lon")
                if (checkPosZero) {
                    assertPositiveZeroIfZero(actual[v].lat, "$desc lat")
                    assertPositiveZeroIfZero(actual[v].lon, "$desc lon")
                }
            }
        }

        val boundaryXyz = data.getJSONArray("boundary_xyz")
        for (i in 0 until boundaryXyz.length()) {
            val tc = boundaryXyz.getJSONObject(i)
            val code = tc.getString("code")
            val n = tc.getInt("segments_per_edge")
            val expected = tc.getJSONArray("expected")
            val actual = Hexzone.boundaryXyz(code, n)
            assertEquals(expected.length(), actual.size, "boundary_xyz[$i] length")
            val checkPosZero = tc.optBoolean("assert_no_negative_zero", false)
            for (v in 0 until expected.length()) {
                val exp = expected.getJSONArray(v)
                val desc = "boundary_xyz[$i] v$v ${tc.getString("description")}"
                assertClose(exp.getDouble(0), actual[v].x, xyzTol, "$desc x")
                assertClose(exp.getDouble(1), actual[v].y, xyzTol, "$desc y")
                assertClose(exp.getDouble(2), actual[v].z, xyzTol, "$desc z")
                if (checkPosZero) {
                    assertPositiveZeroIfZero(actual[v].x, "$desc x")
                    assertPositiveZeroIfZero(actual[v].y, "$desc y")
                    assertPositiveZeroIfZero(actual[v].z, "$desc z")
                }
            }
        }

        val sharedPairs = data.getJSONArray("shared_edge_pairs")
        for (i in 0 until sharedPairs.length()) {
            val tc = sharedPairs.getJSONObject(i)
            val n = tc.getInt("segments_per_edge")
            val ringA = Hexzone.boundaryXyz(tc.getString("a"), n)
            val ringB = Hexzone.boundaryXyz(tc.getString("b"), n)
            var matches = 0
            for (ea in 0 until 3) {
                for (eb in 0 until 3) {
                    var ok = true
                    for (k in 0..n) {
                        val pa = ringA[(ea * n + k) % (3 * n)]
                        val pb = ringB[(eb * n + (n - k)) % (3 * n)]
                        if (abs(pa.x - pb.x) > xyzTol ||
                            abs(pa.y - pb.y) > xyzTol ||
                            abs(pa.z - pb.z) > xyzTol
                        ) {
                            ok = false
                            break
                        }
                    }
                    if (ok) {
                        matches++
                    }
                }
            }
            assertEquals(
                1,
                matches,
                "shared_edge_pairs[$i] ${tc.getString("description")} expected 1 contiguous opposite-direction shared edge",
            )
        }
    }

    @Test
    fun neighborsVectors() {
        val data = loadJson("neighbors.json")

        val parents = data.getJSONArray("parent")
        for (i in 0 until parents.length()) {
            val tc = parents.getJSONObject(i)
            val expected = if (tc.isNull("expected")) null else tc.getString("expected")
            assertEquals(
                expected,
                Hexzone.parent(tc.getString("code")),
                "parent[$i] ${tc.getString("description")}",
            )
        }

        val children = data.getJSONArray("children")
        for (i in 0 until children.length()) {
            val tc = children.getJSONObject(i)
            assertEquals(
                tc.getJSONArray("expected").toStringList(),
                Hexzone.children(tc.getString("code")),
                "children[$i] ${tc.getString("description")}",
            )
        }

        val neighbors = data.getJSONArray("neighbors")
        for (i in 0 until neighbors.length()) {
            val tc = neighbors.getJSONObject(i)
            val code = tc.getString("code")
            val desc = "neighbors[$i] ${tc.getString("description")}"
            val expectedEdges = tc.getJSONArray("edge_neighbors").toStringList()
            val actualEdges = Hexzone.edgeNeighbors(code)
            assertEquals(
                expectedEdges,
                listOf(actualEdges.west, actualEdges.east, actualEdges.base),
                "$desc edge_neighbors",
            )
            assertEquals(
                tc.getJSONArray("vertex_neighbors").toStringList(),
                Hexzone.vertexNeighbors(code),
                "$desc vertex_neighbors",
            )
            assertEquals(
                tc.getJSONArray("all_neighbors").toStringList(),
                Hexzone.allNeighbors(code),
                "$desc all_neighbors",
            )
        }
    }

    @Test
    fun codecVectors() {
        val data = loadJson("codec.json")

        val normalizeCases = data.getJSONArray("normalize")
        for (i in 0 until normalizeCases.length()) {
            val tc = normalizeCases.getJSONObject(i)
            assertEquals(
                tc.getString("expected"),
                Hexzone.normalize(tc.getString("input")),
                "normalize[$i] ${tc.getString("description")}",
            )
        }

        val isValidCases = data.getJSONArray("is_valid")
        for (i in 0 until isValidCases.length()) {
            val tc = isValidCases.getJSONObject(i)
            val raw = tc.get("input")
            val expected = tc.getBoolean("expected")
            val actual = when (raw) {
                JSONObject.NULL -> Hexzone.isValid(null)
                is String -> Hexzone.isValid(raw)
                else -> false
            }
            assertEquals(expected, actual, "is_valid[$i] ${tc.getString("description")}")
        }

        val formatCases = data.getJSONArray("format")
        for (i in 0 until formatCases.length()) {
            val tc = formatCases.getJSONObject(i)
            assertEquals(
                tc.getString("expected"),
                Hexzone.format(tc.getString("input")),
                "format[$i] ${tc.getString("description")}",
            )
        }

        val toUriCases = data.getJSONArray("to_uri")
        for (i in 0 until toUriCases.length()) {
            val tc = toUriCases.getJSONObject(i)
            assertEquals(
                tc.getString("expected"),
                Hexzone.toUri(tc.getString("input")),
                "to_uri[$i] ${tc.getString("description")}",
            )
        }

        val toIntCases = data.getJSONArray("to_int")
        val toIntPrecisions = mutableSetOf<Int>()
        for (i in 0 until toIntCases.length()) {
            val tc = toIntCases.getJSONObject(i)
            val code = tc.getString("code")
            val expectedDecimal = tc.getString("expected")
            val expectedULong = expectedDecimal.toULong()
            toIntPrecisions.add(tc.getInt("precision"))
            val actualULong = Hexzone.toInt(code)
            assertEquals(expectedULong, actualULong, "to_int[$i] ${tc.getString("description")}")
            assertEquals(
                expectedDecimal,
                java.lang.Long.toUnsignedString(Hexzone.toIntUnsigned(code)),
                "toIntUnsigned[$i] ${tc.getString("description")}",
            )
        }
        assertEquals((1..16).toSet(), toIntPrecisions)

        val fromIntCases = data.getJSONArray("from_int")
        val fromIntPrecisions = mutableSetOf<Int>()
        for (i in 0 until fromIntCases.length()) {
            val tc = fromIntCases.getJSONObject(i)
            val inputDecimal = tc.getString("input")
            val inputULong = inputDecimal.toULong()
            val expected = tc.getString("expected")
            fromIntPrecisions.add(tc.getInt("precision"))
            assertEquals(expected, Hexzone.fromInt(inputULong), "from_int[$i] ${tc.getString("description")}")
            val unsignedBits = java.lang.Long.parseUnsignedLong(inputDecimal)
            assertEquals(
                expected,
                Hexzone.fromIntUnsigned(unsignedBits),
                "fromIntUnsigned[$i] ${tc.getString("description")}",
            )
        }
        assertEquals((1..16).toSet(), fromIntPrecisions)
    }

    @Test
    fun invalidVectors() {
        val data = loadJson("invalid.json")

        val fromLatLon = data.getJSONArray("from_lat_lon")
        for (i in 0 until fromLatLon.length()) {
            val tc = fromLatLon.getJSONObject(i)
            if (tc.getString("error") != "value_error") {
                continue
            }
            val lat = readDouble(tc.get("lat"))
            val lon = readDouble(tc.get("lon"))
            val precision = tc.getInt("precision")
            assertThrows(
                IllegalArgumentException::class.java,
                { Hexzone.fromLatLon(lat, lon, precision) },
                "invalid.from_lat_lon[$i] ${tc.getString("description")}",
            )
            assertThrows(
                IllegalArgumentException::class.java,
                { Hexzone.encode(lat, lon, precision) },
                "invalid.encode[$i] ${tc.getString("description")}",
            )
        }

        val fromXyz = data.getJSONArray("from_xyz")
        for (i in 0 until fromXyz.length()) {
            val tc = fromXyz.getJSONObject(i)
            if (tc.getString("error") != "value_error") {
                continue
            }
            val x = readDouble(tc.get("x"))
            val y = readDouble(tc.get("y"))
            val z = readDouble(tc.get("z"))
            val precision = tc.getInt("precision")
            assertThrows(
                IllegalArgumentException::class.java,
                { Hexzone.fromXyz(x, y, z, precision) },
                "invalid.from_xyz[$i] ${tc.getString("description")}",
            )
        }

        val boundarySegments = data.getJSONArray("boundary_segments")
        for (i in 0 until boundarySegments.length()) {
            val tc = boundarySegments.getJSONObject(i)
            if (tc.getString("error") != "value_error") {
                continue
            }
            val code = tc.getString("code")
            val segments = tc.getInt("segments_per_edge")
            assertThrows(
                IllegalArgumentException::class.java,
                { Hexzone.boundary(code, segments) },
                "invalid.boundary[$i] ${tc.getString("description")}",
            )
            assertThrows(
                IllegalArgumentException::class.java,
                { Hexzone.boundaryXyz(code, segments) },
                "invalid.boundary_xyz[$i] ${tc.getString("description")}",
            )
        }

        val codeInputs = data.getJSONArray("code_inputs")
        for (i in 0 until codeInputs.length()) {
            val tc = codeInputs.getJSONObject(i)
            val raw = tc.get("code")
            if (tc.getString("error") == "type_error") {
                if (raw === JSONObject.NULL) {
                    assertFalse(Hexzone.isValid(null))
                }
                continue
            }
            val code = raw as String
            val desc = "invalid.code_inputs[$i] ${tc.getString("description")}"
            assertFalse(Hexzone.isValid(code), "$desc isValid")
            val apis = data.getJSONArray("code_accepting_apis")
            for (j in 0 until apis.length()) {
                val api = apis.getString(j)
                assertThrows(
                    IllegalArgumentException::class.java,
                    {
                        when (api) {
                            "to_lat_lon" -> Hexzone.toLatLon(code)
                            "decode" -> Hexzone.decode(code)
                            "to_xyz" -> Hexzone.toXyz(code)
                            "bounds" -> Hexzone.bounds(code)
                            "bounds_xyz" -> Hexzone.boundsXyz(code)
                            "boundary" -> Hexzone.boundary(code)
                            "boundary_xyz" -> Hexzone.boundaryXyz(code)
                            "parent" -> Hexzone.parent(code)
                            "children" -> Hexzone.children(code)
                            "edge_neighbors" -> Hexzone.edgeNeighbors(code)
                            "vertex_neighbors" -> Hexzone.vertexNeighbors(code)
                            "all_neighbors" -> Hexzone.allNeighbors(code)
                            "format" -> Hexzone.format(code)
                            "to_uri" -> Hexzone.toUri(code)
                            "normalize" -> Hexzone.normalize(code)
                            "to_int" -> Hexzone.toInt(code)
                            else -> error("Unhandled API '$api' in invalid.json")
                        }
                    },
                    "$desc $api",
                )
            }
        }

        val toIntCases = data.getJSONArray("to_int")
        for (i in 0 until toIntCases.length()) {
            val tc = toIntCases.getJSONObject(i)
            val code = tc.getString("code")
            assertThrows(
                IllegalArgumentException::class.java,
                { Hexzone.toInt(code) },
                "invalid.to_int[$i] ${tc.getString("description")}",
            )
            assertThrows(
                IllegalArgumentException::class.java,
                { Hexzone.toIntUnsigned(code) },
                "invalid.toIntUnsigned[$i] ${tc.getString("description")}",
            )
        }

        val maxULong = BigInteger.ONE.shiftLeft(64).subtract(BigInteger.ONE)
        val fromIntCases = data.getJSONArray("from_int")
        for (i in 0 until fromIntCases.length()) {
            val tc = fromIntCases.getJSONObject(i)
            val input = tc.get("input")
            if (input !is JSONObject || !input.has("bigint")) {
                continue
            }
            val value = BigInteger(input.getString("bigint"))
            if (value < BigInteger.ZERO || value > maxULong) {
                // Out of uint64 range: verify string conversion to ULong is rejected
                assertThrows(
                    NumberFormatException::class.java,
                    { val ignored = value.toString().toULong() },
                    "invalid.from_int[$i] ${tc.getString("description")}",
                )
                continue
            }
            val uLongValue = value.toString().toULong()
            assertThrows(
                IllegalArgumentException::class.java,
                { Hexzone.fromInt(uLongValue) },
                "invalid.from_int[$i] ${tc.getString("description")}",
            )
            assertThrows(
                IllegalArgumentException::class.java,
                { Hexzone.fromIntUnsigned(uLongValue.toLong()) },
                "invalid.fromIntUnsigned[$i] ${tc.getString("description")}",
            )
        }
    }

    @Test
    fun specVersionMatchesImplementedSpec() {
        // Spec and SDKs release independently (see VERSIONING.md), so assert the implemented spec version directly.
        assertEquals("1.0.0-rc.1", Hexzone.SPEC_VERSION)
    }

    @Test
    fun iterativeNeighborHandlesDeepCodesWithoutStackOverflow() {
        val depth = 5000
        val westEdgeCode = "1" + "0".repeat(depth)
        val neighbors = Hexzone.edgeNeighbors(westEdgeCode)
        assertEquals("4" + "0".repeat(depth), neighbors.west)
        // Digit 0 has r=0, c=0 so east edge crosses into octant 2 with same r=0
        assertEquals("2" + "0".repeat(depth), neighbors.east)
        assertEquals("1" + "0".repeat(depth - 1) + "2", neighbors.base)

        val eastBaseCode = "3" + "f".repeat(depth)
        val eb = Hexzone.edgeNeighbors(eastBaseCode)
        assertEquals("3" + "f".repeat(depth - 1) + "e", eb.west)
        assertEquals("4" + "9".repeat(depth), eb.east)
        assertEquals("7" + "f".repeat(depth), eb.base)
    }
}
