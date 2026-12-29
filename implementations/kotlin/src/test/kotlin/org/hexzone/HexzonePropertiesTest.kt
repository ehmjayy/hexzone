package org.hexzone

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sqrt
import kotlin.random.Random

class HexzonePropertiesTest {
    private val hexDigits = "0123456789abcdef"

    private fun randomCode(rng: Random, precision: Int): String {
        val sb = StringBuilder(precision)
        sb.append(('1' + rng.nextInt(8)))
        repeat(precision - 1) {
            sb.append(hexDigits[rng.nextInt(16)])
        }
        return sb.toString()
    }

    @Test
    fun prefixContainmentAndMonotonicPrecision() {
        val rng = Random(42)
        repeat(200) {
            val lat = -89.9 + rng.nextDouble() * 179.8
            val lon = -180.0 + rng.nextDouble() * 360.0
            val full = Hexzone.fromLatLon(lat, lon, 16)
            for (p in 1..16) {
                val prefix = Hexzone.fromLatLon(lat, lon, p)
                assertEquals(full.substring(0, p), prefix, "FR-4 prefix mismatch at p=$p for ($lat, $lon)")
            }
            // FR-5: centroid error decreases strictly across coarse-to-fine jumps
            val cosLat = maxOf(0.05, cos(Math.toRadians(lat)))
            val dist = { code: String ->
                val c = Hexzone.toLatLon(code)
                hypot(c.lat - lat, (c.lon - lon) * cosLat)
            }
            val d1 = dist(full.substring(0, 1))
            val d6 = dist(full.substring(0, 6))
            val d12 = dist(full.substring(0, 12))
            assertTrue(
                d6 <= d1 + 1e-9 && d12 <= d6 + 1e-6,
                "FR-5 monotonic precision failed for ($lat, $lon): d1=$d1 d6=$d6 d12=$d12",
            )
        }
    }

    @Test
    fun randomizedCentroidRoundTripsP1ToP16() {
        val rng = Random(1337)
        for (p in 1..16) {
            repeat(20) {
                val code = randomCode(rng, p)
                val ll = Hexzone.toLatLon(code)
                assertEquals(code, Hexzone.fromLatLon(ll.lat, ll.lon, p), "lat/lon round-trip failed for $code")

                val v = Hexzone.toXyz(code)
                val norm = sqrt(v.x * v.x + v.y * v.y + v.z * v.z)
                assertTrue(abs(norm - 1.0) <= 1e-14, "toXyz($code) not unit length: $norm")
                assertEquals(code, Hexzone.fromXyz(v.x, v.y, v.z, p), "xyz round-trip failed for $code")
            }
        }
    }

    @Test
    fun exhaustiveP2NeighborDegreesAndReciprocity() {
        var cornerCount = 0
        var interiorCount = 0
        for (oct in '1'..'8') {
            for (code in Hexzone.children(oct.toString())) {
                val edges = Hexzone.edgeNeighbors(code)
                val edgeList = listOf(edges.west, edges.east, edges.base)
                val verts = Hexzone.vertexNeighbors(code)
                val all = Hexzone.allNeighbors(code)

                if (code.endsWith('0') || code.endsWith('9') || code.endsWith('f')) {
                    assertEquals(7, verts.size, "corner $code vertex count")
                    assertEquals(10, all.size, "corner $code all count")
                    cornerCount++
                } else {
                    assertEquals(9, verts.size, "interior $code vertex count")
                    assertEquals(12, all.size, "interior $code all count")
                    interiorCount++
                }

                for (nb in edgeList) {
                    val nbEdges = Hexzone.edgeNeighbors(nb)
                    assertTrue(
                        nbEdges.west == code || nbEdges.east == code || nbEdges.base == code,
                        "edge neighbor not reciprocal: $code <-> $nb",
                    )
                }
                for (nb in verts) {
                    assertTrue(Hexzone.vertexNeighbors(nb).contains(code), "vertex not reciprocal: $code <-> $nb")
                }
                for (nb in all) {
                    assertTrue(Hexzone.allNeighbors(nb).contains(code), "all not reciprocal: $code <-> $nb")
                }
            }
        }
        assertEquals(24, cornerCount)
        assertEquals(104, interiorCount)
    }

    @Test
    fun highPrecisionAndBoundarySafety() {
        for (p in listOf(17, 20, 24)) {
            val code = Hexzone.fromLatLon(37.7749, -122.4194, p)
            assertEquals(p, code.length)
            assertTrue(Hexzone.isValid(code))
            val ll = Hexzone.toLatLon(code)
            assertTrue(abs(ll.lat - 37.7749) < 1e-6)
            assertTrue(abs(ll.lon + 122.4194) < 1e-6)
            val v = Hexzone.toXyz(code)
            assertTrue(abs(sqrt(v.x * v.x + v.y * v.y + v.z * v.z) - 1.0) <= 1e-14)
            assertEquals(p, Hexzone.fromXyz(v.x, v.y, v.z, p).length)
        }

        // Guard 3 * segmentsPerEdge integer overflow
        assertThrows(IllegalArgumentException::class.java) { Hexzone.boundary("1", Int.MAX_VALUE) }
        assertThrows(IllegalArgumentException::class.java) { Hexzone.boundaryXyz("1", Int.MAX_VALUE) }
        assertThrows(IllegalArgumentException::class.java) { Hexzone.boundary("1", Int.MAX_VALUE / 3 + 1) }
        assertThrows(IllegalArgumentException::class.java) { Hexzone.boundaryXyz("1", Int.MAX_VALUE / 3 + 1) }

        // Invalid code is validated before segmentsPerEdge for cross-SDK consistency
        val err1 = assertThrows(IllegalArgumentException::class.java) { Hexzone.boundary("invalid", 0) }
        val err2 = assertThrows(IllegalArgumentException::class.java) { Hexzone.boundaryXyz("invalid", 0) }
        assertTrue(err1.message!!.contains("Invalid", ignoreCase = true) || err1.message!!.contains("code", ignoreCase = true))
        assertTrue(err2.message!!.contains("Invalid", ignoreCase = true) || err2.message!!.contains("code", ignoreCase = true))
    }

    @Test
    fun boundaryAndExtremeXyzStress() {
        val boundaryLons = listOf(-180.0, -90.0, 0.0, 90.0, 180.0)
        val deltas = listOf(-1e-15, -1e-12, 0.0, 1e-12, 1e-15)
        for (lon in boundaryLons) {
            for (delta in deltas) {
                val l = (lon + delta).coerceIn(-180.0, 180.0)
                for (lat in listOf(-90.0, -45.0, 0.0, 45.0, 90.0)) {
                    val code = Hexzone.fromLatLon(lat, l, 16)
                    assertEquals(16, code.length)
                    assertTrue(Hexzone.isValid(code))
                }
            }
        }

        val scales = listOf(Double.MIN_VALUE, 1e-300, 1e-150, 1.0, 1e150, 1e300, Double.MAX_VALUE / 2.0)
        for (s in scales) {
            val code = Hexzone.fromXyz(s, -s, s, 12)
            assertEquals(12, code.length)
            assertTrue(Hexzone.isValid(code))
            assertEquals("10000000", Hexzone.fromXyz(0.0, 0.0, s, 8))
            assertEquals("50000000", Hexzone.fromXyz(0.0, 0.0, -s, 8))
        }
    }
}
