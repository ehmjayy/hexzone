package org.hexzone

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/** Spherical latitude and longitude in degrees. */
public data class LatLon(public val lat: Double, public val lon: Double)

/** Unit-sphere Cartesian coordinates. */
public data class Vec3(public val x: Double, public val y: Double, public val z: Double)

/** Fixed 3-vertex triangle returned by [Hexzone.bounds] and [Hexzone.boundsXyz]. */
public data class Triangle<out T>(public val v0: T, public val v1: T, public val v2: T)

/** Edge-adjacent neighbors in the zone's local `(u, v)` frame. */
public data class EdgeNeighbors(
    public val west: String,
    public val east: String,
    public val base: String,
)

/**
 * Hexzone hierarchical base-16 spherical zoning implementation for Kotlin and Java.
 *
 * Implements SPEC.md v1.0.0-rc.1 Core plus optional formatting, URI, and compact uint64 profiles.
 * Zero third-party runtime dependencies.
 */
public object Hexzone {
    /** Specification version implemented by this library. */
    public const val SPEC_VERSION: String = "1.0.0-rc.1"

    private const val URI_PREFIX: String = "hexzone:"
    private const val DISPLAY_TRIANGLE: Char = '\u25B3'
    private const val MAX_INT_PRECISION: Int = 16
    private const val HALF_PI: Double = PI / 2.0
    private const val DEG_TO_RAD: Double = PI / 180.0
    private const val RAD_TO_DEG: Double = 180.0 / PI
    private const val S_SCALE_DEG: Double = PI / 360.0
    private val SQRT_2: Double = sqrt(2.0)

    private val HEX_DIGITS: CharArray = charArrayOf(
        '0', '1', '2', '3', '4', '5', '6', '7',
        '8', '9', 'a', 'b', 'c', 'd', 'e', 'f',
    )

    // Row r = floor(sqrt(d)) for each subdivision digit d in 0..15
    private val ROW_BY_DIGIT: IntArray = intArrayOf(
        0,
        1, 1, 1,
        2, 2, 2, 2, 2,
        3, 3, 3, 3, 3, 3, 3,
    )

    // True when column c = d - r*r is odd (inverted sub-triangle)
    private val INVERTED_BY_DIGIT: BooleanArray = BooleanArray(16) { d ->
        val r = ROW_BY_DIGIT[d]
        val c = d - r * r
        (c and 1) == 1
    }

    // Closed set of accepted input triangle prefixes (SPEC.md section 3)
    private val TRIANGLE_PREFIXES: CharArray = charArrayOf(
        '\u25B3', '\u0394', '\u2206', '\u25B2',
        '\u25B5', '\u25B4', '\u25BD', '\u25BC',
        '\u25BF', '\u25BE', '\u25C1', '\u25C0',
        '\u25B7', '\u25B6', '\u25EC', '\u27C1',
    )

    private val ENTERED_EDGE: IntArray = intArrayOf(1, 0, 2)
    private val CCW_NORTH: IntArray = intArrayOf(0, 2, 1)
    private val CCW_SOUTH: IntArray = intArrayOf(1, 2, 0)

    private class MutableUv(var u: Double, var v: Double)

    /**
     * Normalize and strictly validate a Hexzone code per SPEC.md section 3.
     *
     * Strips optional leading ASCII spaces and a single optional prefix (`hexzone:`
     * case-insensitively or one closed-set Unicode triangle glyph), removes ASCII
     * spaces and hyphens, validates `^[1-8][0-9a-fA-F]*$`, and lowercases.
     */
    @JvmStatic
    public fun normalize(code: String): String {
        val len = code.length
        var start = 0
        while (start < len && code[start] == ' ') {
            start++
        }
        if (start >= len) {
            throw IllegalArgumentException("Hexzone code must not be empty")
        }

        if (startsWithAsciiIgnoreCase(code, start, URI_PREFIX)) {
            start += URI_PREFIX.length
        } else if (isTrianglePrefix(code[start])) {
            start += 1
        }

        val sb = StringBuilder(len - start)
        for (i in start until len) {
            val ch = code[i]
            if (ch == ' ' || ch == '-') {
                continue
            }
            if (sb.isEmpty()) {
                if (ch !in '1'..'8') {
                    throw IllegalArgumentException("Invalid octant character in Hexzone code: '$ch'")
                }
                sb.append(ch)
            } else {
                when (ch) {
                    in '0'..'9', in 'a'..'f' -> sb.append(ch)
                    in 'A'..'F' -> sb.append((ch.code + 32).toChar())
                    else -> throw IllegalArgumentException("Invalid character in Hexzone code: '$ch'")
                }
            }
        }

        if (sb.isEmpty()) {
            throw IllegalArgumentException("Hexzone code contains no digits")
        }
        return sb.toString()
    }

    /**
     * Return true iff [code] is non-null and accepted by [normalize].
     *
     * Never throws on malformed or null input.
     */
    @JvmStatic
    public fun isValid(code: String?): Boolean {
        if (code == null) {
            return false
        }
        return try {
            normalize(code)
            true
        } catch (_: IllegalArgumentException) {
            false
        }
    }

    /** Format a valid code using canonical display grouping (`△` + `5-5-2` then `-4` chunks). */
    @JvmStatic
    public fun format(code: String): String {
        val canonical = normalize(code)
        val sb = StringBuilder(canonical.length + canonical.length / 4 + 2)
        sb.append(DISPLAY_TRIANGLE)

        var pos = 0
        val firstEnd = min(5, canonical.length)
        sb.append(canonical, pos, firstEnd)
        pos = firstEnd

        if (pos < canonical.length) {
            val secondEnd = min(10, canonical.length)
            sb.append('-').append(canonical, pos, secondEnd)
            pos = secondEnd
        }
        if (pos < canonical.length) {
            val thirdEnd = min(12, canonical.length)
            sb.append('-').append(canonical, pos, thirdEnd)
            pos = thirdEnd
        }
        while (pos < canonical.length) {
            val nextEnd = min(pos + 4, canonical.length)
            sb.append('-').append(canonical, pos, nextEnd)
            pos = nextEnd
        }
        return sb.toString()
    }

    /** Serialize a valid code to its canonical `hexzone:<canonical>` URI form. */
    @JvmStatic
    public fun toUri(code: String): String = URI_PREFIX + normalize(code)

    /**
     * Pack a code of precision `1..16` losslessly into an unsigned 64-bit Kotlin [ULong].
     *
     * For Java callers without [ULong] support, use [toIntUnsigned].
     */
    @JvmSynthetic
    public fun toInt(code: String): ULong {
        val canonical = normalize(code)
        if (canonical.length > MAX_INT_PRECISION) {
            throw IllegalArgumentException(
                "Hexzone code precision ${canonical.length} exceeds uint64 maximum of $MAX_INT_PRECISION",
            )
        }
        return canonical.toULong(16)
    }

    /**
     * Unpack an unsigned 64-bit Kotlin [ULong] into a canonical code of precision `1..16`.
     *
     * Rejects `0UL` and any integer whose most significant nonzero hex nibble is `9..f`.
     * For Java callers without [ULong] support, use [fromIntUnsigned].
     */
    @JvmSynthetic
    public fun fromInt(value: ULong): String {
        if (value == 0UL) {
            throw IllegalArgumentException("Hexzone integer ID must be greater than 0")
        }
        val bitLength = 64 - value.countLeadingZeroBits()
        val precision = (bitLength + 3) / 4
        val topNibble = (value shr ((precision - 1) * 4)).toInt()
        if (topNibble !in 1..8) {
            throw IllegalArgumentException(
                "Invalid leading Hexzone nibble '${HEX_DIGITS[topNibble]}' in integer ID",
            )
        }
        return value.toString(16)
    }

    /**
     * Java-interop helper for [toInt] returning raw unsigned 64-bit bits in a JVM `Long`.
     *
     * Values above `2^63 - 1` (up to `0x8fffffffffffffff`) appear negative when interpreted
     * as signed. Always use `java.lang.Long.toUnsignedString`, `Long.compareUnsigned`, and
     * `Long.parseUnsignedLong`.
     */
    @JvmStatic
    public fun toIntUnsigned(code: String): Long = toInt(code).toLong()

    /**
     * Java-interop helper for [fromInt] accepting raw unsigned 64-bit bits in a JVM `Long`.
     *
     * Values up to `0x8fffffffffffffff` (which are negative as signed Java `Long`) are
     * interpreted as unsigned via `toULong()`.
     */
    @JvmStatic
    public fun fromIntUnsigned(bits: Long): String = fromInt(bits.toULong())

    /** Encode spherical `(lat, lon)` in degrees at [precision] (`>= 1`). */
    @JvmStatic
    public fun fromLatLon(lat: Double, lon: Double, precision: Int): String {
        validatePrecision(precision)
        if (!lat.isFinite() || lat < -90.0 || lat > 90.0) {
            throw IllegalArgumentException("Latitude must be finite and in [-90, 90], got $lat")
        }
        if (!lon.isFinite() || lon < -180.0 || lon > 180.0) {
            throw IllegalArgumentException("Longitude must be finite and in [-180, 180], got $lon")
        }
        if (abs(lat) == 90.0) {
            return poleCode(lat > 0.0, precision)
        }

        val normLon = if (lon == 180.0) -180.0 else lon
        val q: Int
        val lonMin: Double
        when {
            normLon < -90.0 -> {
                q = 0
                lonMin = -180.0
            }
            normLon < 0.0 -> {
                q = 1
                lonMin = -90.0
            }
            normLon < 90.0 -> {
                q = 2
                lonMin = 0.0
            }
            else -> {
                q = 3
                lonMin = 90.0
            }
        }
        val octant = (if (lat < 0.0) 5 else 1) + q
        val t = (normLon - lonMin) / 90.0
        val s = SQRT_2 * sin((90.0 - abs(lat)) * S_SCALE_DEG)
        return encodeFromOctantUv(octant, s * t, s * (1.0 - t), precision)
    }

    /** Alias for [fromLatLon]. */
    @JvmStatic
    public fun encode(lat: Double, lon: Double, precision: Int): String =
        fromLatLon(lat, lon, precision)

    /** Decode a valid code to its zone centroid `(lat, lon)` in degrees. */
    @JvmStatic
    public fun toLatLon(code: String): LatLon {
        val canonical = normalize(code)
        val uv = MutableUv(1.0 / 3.0, 1.0 / 3.0)
        decodeBottomUp(canonical, uv)
        return inverseLatLon(canonical[0] - '0', uv.u, uv.v)
    }

    /** Alias for [toLatLon]. */
    @JvmStatic
    public fun decode(code: String): LatLon = toLatLon(code)

    /** Encode a nonzero finite 3D Cartesian vector `(x, y, z)` at [precision] (`>= 1`). */
    @JvmStatic
    public fun fromXyz(x: Double, y: Double, z: Double, precision: Int): String {
        validatePrecision(precision)
        if (!x.isFinite() || !y.isFinite() || !z.isFinite()) {
            throw IllegalArgumentException("Cartesian coordinates must be finite, got ($x, $y, $z)")
        }
        if (x == 0.0 && y == 0.0 && z == 0.0) {
            throw IllegalArgumentException("Cartesian vector must not be (0, 0, 0)")
        }
        if (x == 0.0 && y == 0.0) {
            return poleCode(z > 0.0, precision)
        }

        val q: Int
        val t: Double
        if (x < 0.0 && y <= 0.0) {
            q = 0
            t = atan2(abs(y), abs(x)) / HALF_PI
        } else if (x >= 0.0 && y < 0.0) {
            q = 1
            t = atan2(abs(x), abs(y)) / HALF_PI
        } else if (x > 0.0 && y >= 0.0) {
            q = 2
            t = atan2(abs(y), abs(x)) / HALF_PI
        } else {
            q = 3
            t = atan2(abs(x), abs(y)) / HALF_PI
        }

        val octant = (if (z < 0.0) 5 else 1) + q
        val m = maxOf(abs(x), abs(y), abs(z))
        val xp = x / m
        val yp = y / m
        val zp = z / m
        val rXy = hypot(xp, yp)
        val norm = hypot(rXy, zp)
        val s = (rXy / norm) / sqrt(1.0 + (abs(zp) / norm))
        return encodeFromOctantUv(octant, s * t, s * (1.0 - t), precision)
    }

    /** Decode a valid code to its zone centroid as a unit-sphere Cartesian vector. */
    @JvmStatic
    public fun toXyz(code: String): Vec3 {
        val canonical = normalize(code)
        val uv = MutableUv(1.0 / 3.0, 1.0 / 3.0)
        decodeBottomUp(canonical, uv)
        return inverseXyz(canonical[0] - '0', uv.u, uv.v)
    }

    /** Return the 3 corner vertices of [code] in outward CCW order, local apex first. */
    @JvmStatic
    public fun bounds(code: String): Triangle<LatLon> {
        val canonical = normalize(code)
        val octant = canonical[0] - '0'
        val corners = orderedCorners(canonical)
        return Triangle(
            inverseLatLon(octant, corners.v0.u, corners.v0.v),
            inverseLatLon(octant, corners.v1.u, corners.v1.v),
            inverseLatLon(octant, corners.v2.u, corners.v2.v),
        )
    }

    /** Return the 3 unit-sphere corner vectors of [code] in outward CCW order, apex first. */
    @JvmStatic
    public fun boundsXyz(code: String): Triangle<Vec3> {
        val canonical = normalize(code)
        val octant = canonical[0] - '0'
        val corners = orderedCorners(canonical)
        return Triangle(
            inverseXyz(octant, corners.v0.u, corners.v0.v),
            inverseXyz(octant, corners.v1.u, corners.v1.v),
            inverseXyz(octant, corners.v2.u, corners.v2.v),
        )
    }

    /**
     * Return an unclosed outward CCW ring of `3 * segmentsPerEdge` `(lat, lon)` vertices
     * sampled linearly in octant `(u, v)` space.
     */
    @JvmStatic
    @JvmOverloads
    public fun boundary(code: String, segmentsPerEdge: Int = 1): List<LatLon> {
        val canonical = normalize(code)
        validateSegmentsPerEdge(segmentsPerEdge)
        val octant = canonical[0] - '0'
        return sampleBoundary(canonical, segmentsPerEdge) { u, v -> inverseLatLon(octant, u, v) }
    }

    /**
     * Return an unclosed outward CCW ring of `3 * segmentsPerEdge` unit-sphere vectors
     * sampled linearly in octant `(u, v)` space.
     */
    @JvmStatic
    @JvmOverloads
    public fun boundaryXyz(code: String, segmentsPerEdge: Int = 1): List<Vec3> {
        val canonical = normalize(code)
        validateSegmentsPerEdge(segmentsPerEdge)
        val octant = canonical[0] - '0'
        return sampleBoundary(canonical, segmentsPerEdge) { u, v -> inverseXyz(octant, u, v) }
    }

    /** Return the parent zone code, or `null` at precision 1. */
    @JvmStatic
    public fun parent(code: String): String? {
        val canonical = normalize(code)
        return if (canonical.length == 1) null else canonical.substring(0, canonical.length - 1)
    }

    /** Return all 16 child codes in ascending `0..f` order. */
    @JvmStatic
    public fun children(code: String): List<String> {
        val canonical = normalize(code)
        return List(16) { d -> canonical + HEX_DIGITS[d] }
    }

    /** Return the 3 edge-adjacent neighbors `(west, east, base)` in the zone's local frame. */
    @JvmStatic
    public fun edgeNeighbors(code: String): EdgeNeighbors {
        val canonical = normalize(code)
        return EdgeNeighbors(
            west = neighborIterative(canonical, 0),
            east = neighborIterative(canonical, 1),
            base = neighborIterative(canonical, 2),
        )
    }

    /**
     * Return lexicographically sorted vertex-only neighbors (3 at `p = 1`, 7 at octahedral
     * corner-touching zones for `p >= 2`, and 9 elsewhere).
     */
    @JvmStatic
    public fun vertexNeighbors(code: String): List<String> {
        val canonical = normalize(code)
        val edges = hashSetOf(
            neighborIterative(canonical, 0),
            neighborIterative(canonical, 1),
            neighborIterative(canonical, 2),
        )
        val all = fanWalkAllNeighbors(canonical)
        all.removeAll(edges)
        return all.sorted()
    }

    /**
     * Return lexicographically sorted union of edge and vertex neighbors (6 at `p = 1`,
     * 10 at octahedral corner-touching zones for `p >= 2`, and 12 elsewhere).
     */
    @JvmStatic
    public fun allNeighbors(code: String): List<String> {
        val canonical = normalize(code)
        return fanWalkAllNeighbors(canonical).sorted()
    }

    private fun fanWalkAllNeighbors(canonical: String): HashSet<String> {
        val all = HashSet<String>(12)
        for (startEdge in 0..2) {
            var curr = canonical
            var outEdge = startEdge
            while (true) {
                val nxt = neighborIterative(curr, outEdge)
                if (nxt == canonical) {
                    break
                }
                all.add(nxt)
                val entered = ENTERED_EDGE[outEdge]
                val ring = if (zoneParity(nxt) == 0) CCW_NORTH else CCW_SOUTH
                val enteredIdx = when (entered) {
                    ring[0] -> 0
                    ring[1] -> 1
                    else -> 2
                }
                curr = nxt
                outEdge = ring[(enteredIdx + 1) % 3]
            }
        }
        return all
    }

    /**
     * Iterative edge-neighbor traversal (SPEC.md section 4.2 and section 7).
     *
     * Avoids recursion so arbitrarily long codes cannot overflow the JVM stack.
     */
    private fun neighborIterative(canonical: String, edge: Int): String {
        val chars = canonical.toCharArray()
        val len = chars.size

        if (len == 1) {
            val oct = chars[0] - '0'
            val newOct = octantNeighbor(oct, edge)
            return ('0' + newOct).toString()
        }

        // Precompute first index where the path leaves the octant west or east edge
        var firstNonOctEdge = len
        if (edge == 0) {
            for (k in 1 until len) {
                val d = hexValue(chars[k])
                val r = ROW_BY_DIGIT[d]
                val c = d - r * r
                if (c != 0) {
                    firstNonOctEdge = k
                    break
                }
            }
        } else if (edge == 1) {
            for (k in 1 until len) {
                val d = hexValue(chars[k])
                val r = ROW_BY_DIGIT[d]
                val c = d - r * r
                if (c != 2 * r) {
                    firstNonOctEdge = k
                    break
                }
            }
        }

        var idx = len - 1
        while (idx >= 1) {
            val d = hexValue(chars[idx])
            val r = ROW_BY_DIGIT[d]
            val c = d - r * r
            when (edge) {
                0 -> {
                    if (c > 0) {
                        chars[idx] = HEX_DIGITS[d - 1]
                        return String(chars)
                    }
                    val nr = if (idx <= firstNonOctEdge) r else 3 - r
                    chars[idx] = HEX_DIGITS[nr * nr + 2 * nr]
                }
                1 -> {
                    if (c < 2 * r) {
                        chars[idx] = HEX_DIGITS[d + 1]
                        return String(chars)
                    }
                    val nr = if (idx <= firstNonOctEdge) r else 3 - r
                    chars[idx] = HEX_DIGITS[nr * nr]
                }
                else -> {
                    if ((c and 1) == 0) {
                        if (r < 3) {
                            chars[idx] = HEX_DIGITS[(r + 1) * (r + 1) + c + 1]
                            return String(chars)
                        }
                        // Same digit when crossing a parent's base edge
                    } else {
                        chars[idx] = HEX_DIGITS[(r - 1) * (r - 1) + c - 1]
                        return String(chars)
                    }
                }
            }
            idx--
        }

        val oct = chars[0] - '0'
        chars[0] = ('0' + octantNeighbor(oct, edge))
        return String(chars)
    }

    private fun octantNeighbor(oct: Int, edge: Int): Int = when (edge) {
        0 -> when (oct) {
            1 -> 4
            5 -> 8
            else -> oct - 1
        }
        1 -> when (oct) {
            4 -> 1
            8 -> 5
            else -> oct + 1
        }
        else -> if (oct <= 4) oct + 4 else oct - 4
    }

    private fun zoneParity(canonical: String): Int {
        var inv = 0
        for (k in 1 until canonical.length) {
            if (INVERTED_BY_DIGIT[hexValue(canonical[k])]) {
                inv++
            }
        }
        val south = if (canonical[0] >= '5') 1 else 0
        return (inv + south) and 1
    }

    private fun orderedCorners(canonical: String): Triangle<MutableUv> {
        val apex = MutableUv(0.0, 0.0)
        val west = MutableUv(0.0, 1.0)
        val east = MutableUv(1.0, 0.0)
        decodeBottomUp(canonical, apex)
        decodeBottomUp(canonical, west)
        decodeBottomUp(canonical, east)
        return if (zoneParity(canonical) == 0) {
            Triangle(apex, west, east)
        } else {
            Triangle(apex, east, west)
        }
    }

    private inline fun <T> sampleBoundary(
        canonical: String,
        segmentsPerEdge: Int,
        project: (Double, Double) -> T,
    ): List<T> {
        val corners = orderedCorners(canonical)
        val out = ArrayList<T>(3 * segmentsPerEdge)
        val edges = arrayOf(
            corners.v0 to corners.v1,
            corners.v1 to corners.v2,
            corners.v2 to corners.v0,
        )
        for ((a, b) in edges) {
            out.add(project(a.u, a.v))
            for (k in 1 until segmentsPerEdge) {
                val u = ((segmentsPerEdge - k) * a.u + k * b.u) / segmentsPerEdge
                val v = ((segmentsPerEdge - k) * a.v + k * b.v) / segmentsPerEdge
                out.add(project(u, v))
            }
        }
        return out
    }

    private fun encodeFromOctantUv(octant: Int, uInit: Double, vInit: Double, precision: Int): String {
        val out = CharArray(precision)
        out[0] = ('0' + octant)
        var u = uInit
        var v = vInit
        for (step in 1 until precision) {
            val bigU = 4.0 * u
            val bigV = 4.0 * v
            val r = min(3, floor(bigU + bigV).toInt())
            val i = min(3, floor(bigU).toInt())
            val j = min(r - i, floor(bigV).toInt())
            val c: Int
            if (i + j == r) {
                c = 2 * i
                u = bigU - i
                v = bigV - j
            } else {
                c = 2 * i + 1
                u = 1.0 - (bigV - j)
                v = 1.0 - (bigU - i)
            }
            out[step] = HEX_DIGITS[r * r + c]
        }
        return String(out)
    }

    private fun decodeBottomUp(canonical: String, uv: MutableUv) {
        var u = uv.u
        var v = uv.v
        for (idx in canonical.length - 1 downTo 1) {
            val d = hexValue(canonical[idx])
            val r = ROW_BY_DIGIT[d]
            val c = d - r * r
            val i = c shr 1
            if ((c and 1) == 0) {
                val j = r - i
                u = (i + u) * 0.25
                v = (j + v) * 0.25
            } else {
                val j = r - 1 - i
                val nextU = (i + 1.0 - v) * 0.25
                val nextV = (j + 1.0 - u) * 0.25
                u = nextU
                v = nextV
            }
        }
        uv.u = u
        uv.v = v
    }

    private fun inverseLatLon(octant: Int, u: Double, v: Double): LatLon {
        val south = octant >= 5
        val q = if (south) octant - 5 else octant - 1
        val lonMin = -180.0 + 90.0 * q
        val s = min(1.0, u + v)
        if (s == 0.0) {
            return LatLon(if (south) -90.0 else 90.0, 0.0)
        }
        val zAbs = 1.0 - s * s
        val r = s * sqrt(2.0 - s * s)
        val lonDeg = lonMin + 90.0 * (u / s)
        val latAbs = atan2(zAbs, r) * RAD_TO_DEG
        val lat = (if (south) -latAbs else latAbs) + 0.0
        return LatLon(lat, lonDeg + 0.0)
    }

    private fun inverseXyz(octant: Int, u: Double, v: Double): Vec3 {
        val south = octant >= 5
        val q = if (south) octant - 5 else octant - 1
        val lonMin = -180.0 + 90.0 * q
        val s = min(1.0, u + v)
        if (s == 0.0) {
            return Vec3(0.0, 0.0, if (south) -1.0 else 1.0)
        }
        val zAbs = 1.0 - s * s
        val r = s * sqrt(2.0 - s * s)
        val lonDeg = lonMin + 90.0 * (u / s)
        val lonRad = lonDeg * DEG_TO_RAD
        return Vec3(
            r * cos(lonRad) + 0.0,
            r * sin(lonRad) + 0.0,
            (if (south) -zAbs else zAbs) + 0.0,
        )
    }

    private fun poleCode(north: Boolean, precision: Int): String {
        val out = CharArray(precision) { '0' }
        out[0] = if (north) '1' else '5'
        return String(out)
    }

    private fun validatePrecision(precision: Int) {
        if (precision < 1) {
            throw IllegalArgumentException("Precision must be >= 1, got $precision")
        }
    }

    private fun validateSegmentsPerEdge(segmentsPerEdge: Int) {
        if (segmentsPerEdge < 1 || segmentsPerEdge > Int.MAX_VALUE / 3) {
            throw IllegalArgumentException(
                "segmentsPerEdge must be in [1, ${Int.MAX_VALUE / 3}], got $segmentsPerEdge",
            )
        }
    }

    private fun startsWithAsciiIgnoreCase(text: String, offset: Int, prefix: String): Boolean {
        if (offset + prefix.length > text.length) {
            return false
        }
        for (i in prefix.indices) {
            val ch = text[offset + i]
            val lower = if (ch in 'A'..'Z') (ch.code + 32).toChar() else ch
            if (lower != prefix[i]) {
                return false
            }
        }
        return true
    }

    private fun isTrianglePrefix(ch: Char): Boolean {
        for (candidate in TRIANGLE_PREFIXES) {
            if (ch == candidate) {
                return true
            }
        }
        return false
    }

    private fun hexValue(ch: Char): Int = when (ch) {
        in '0'..'9' -> ch - '0'
        in 'a'..'f' -> ch - 'a' + 10
        else -> throw IllegalArgumentException("Expected lowercase hex digit, got '$ch'")
    }
}
