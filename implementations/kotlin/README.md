# Hexzone for Kotlin (JVM)

Zero-dependency Kotlin (JVM) implementation of the [Hexzone specification](https://github.com/ehmjayy/hexzone/blob/main/SPEC.md) with Java interoperability helpers.

- **Package / Maven coordinates:** `org.hexzone:hexzone-kotlin`
- **Spec version (`Hexzone.SPEC_VERSION`):** `1.0.0-rc.1`
- **Runtime requirements:** JVM 17+ (built with JDK 21 toolchain, Kotlin stdlib only)

## Quick Start

Use [`implementations/kotlin/justfile`](https://github.com/ehmjayy/hexzone/blob/main/implementations/kotlin/justfile) standalone or via the root [`justfile`](https://github.com/ehmjayy/hexzone/blob/main/justfile) module:

```sh
# From repo root
just kotlin::check   # Compile, build JARs, and run all tests
just kotlin::test    # Run JUnit 5 tests (vectors, interop, deep traversal)
just kotlin::build   # Assemble JAR and sources JAR

# Standalone from implementations/kotlin/
cd implementations/kotlin && just test
```

If invoking Gradle directly inside `implementations/kotlin/`, use `.\gradlew.bat check` on Windows or `./gradlew check` on Linux / macOS.

Build outputs are placed under `build/libs/` (`hexzone-kotlin-<version>.jar` and `-sources.jar`). Run `just kotlin::artifacts` (or `just artifacts` inside `implementations/kotlin/`) to copy them into `dist/`.

## Kotlin Usage

```kotlin
import org.hexzone.Hexzone

val code = Hexzone.fromLatLon(37.7749, -122.4194, 12)
val point = Hexzone.toLatLon(code)
val pretty = Hexzone.format(code)   // △ + 5-5-2 grouping, then -4 chunks
val uri = Hexzone.toUri(code)       // hexzone:<canonical>

// 3D unit-sphere Cartesian API
val vec = Hexzone.toXyz(code)
check(Hexzone.fromXyz(vec.x, vec.y, vec.z, 12) == code)

// Outward CCW zone geometry (unclosed rings)
val corners = Hexzone.bounds(code)
val ring = Hexzone.boundary(code, segmentsPerEdge = 4)

// Hierarchy and iterative adjacency
val parent = Hexzone.parent(code)
val kids = Hexzone.children(code)
val edges = Hexzone.edgeNeighbors(code)
val verts = Hexzone.vertexNeighbors(code)
val all = Hexzone.allNeighbors(code)

// Compact uint64 packing (precision 1..16 only)
val zoneId: ULong = Hexzone.toInt(code)
check(Hexzone.fromInt(zoneId) == code)
```

## Java Interop (`toIntUnsigned` / `fromIntUnsigned`)

Kotlin compiles `ULong` functions with mangled JVM names and inline value-class conventions. For Java callers, `Hexzone` exposes raw 64-bit unsigned bit-pattern helpers backed by JVM `long`:

```java
import org.hexzone.Hexzone;

String maxCode = "8fffffffffffffff";
long bits = Hexzone.toIntUnsigned(maxCode);
// Note: values above 2^63 - 1 are negative as signed Java long
assert maxCode.equals(Long.toUnsignedString(bits, 16));
assert maxCode.equals(Hexzone.fromIntUnsigned(bits));
```

When handling the returned `long` in Java, always use `Long.toUnsignedString`, `Long.parseUnsignedLong`, and `Long.compareUnsigned`.

## API Summary

| Function | Return Type | Notes |
| --- | --- | --- |
| `fromLatLon(lat, lon, precision)` | `String` | Alias: `encode`. Rejects non-finite, out-of-range, and `precision < 1`. |
| `toLatLon(code)` | `LatLon` | Alias: `decode`. Emits `+0.0` (never `-0.0`). |
| `fromXyz(x, y, z, precision)` | `String` | Rejects non-finite, `(0, 0, 0)`, and `precision < 1`. |
| `toXyz(code)` | `Vec3` | Unit-sphere centroid, `+0.0` on zero components. |
| `bounds(code)` / `boundsXyz(code)` | `Triangle<LatLon>` / `Triangle<Vec3>` | Unclosed, outward CCW, local apex first. |
| `boundary(code, segmentsPerEdge = 1)` | `List<LatLon>` | `3 * segmentsPerEdge` vertices sampled linearly in `(u, v)`. |
| `boundaryXyz(code, segmentsPerEdge = 1)` | `List<Vec3>` | Same sampled ring as unit-sphere vectors. |
| `parent(code)` | `String?` | `null` at precision 1. |
| `children(code)` | `List<String>` | 16 children in ascending `0..f` order. |
| `edgeNeighbors(code)` | `EdgeNeighbors` | `(west, east, base)` via iterative traversal. |
| `vertexNeighbors(code)` | `List<String>` | 3, 7, or 9 lexicographically sorted codes. |
| `allNeighbors(code)` | `List<String>` | 6, 10, or 12 lexicographically sorted codes. |
| `normalize(code)` | `String` | Strips single `hexzone:` or closed-set triangle prefix plus ASCII `' '` and `'-'`. |
| `isValid(code)` | `Boolean` | Accepts `String?`, returns `false` on `null` or invalid strings without throwing. |
| `format(code)` | `String` | Canonical `△` + `5-5-2` grouping and `-4` chunks beyond length 12. |
| `toUri(code)` | `String` | Canonical `hexzone:<canonical>` URI. |
| `toInt(code)` / `fromInt(value)` | `ULong` / `String` | Kotlin unsigned 64-bit packing for precisions `1..16`. |
| `toIntUnsigned(code)` / `fromIntUnsigned(bits)` | `Long` / `String` | Java-friendly unsigned 64-bit bit-pattern helpers. |

## Verification

JUnit 5 tests in `src/test/` validate all 5 canonical files in `../../test-vectors/` (`coordinates.json`, `geometry.json`, `neighbors.json`, `codec.json`, `invalid.json`) within `SPEC.md` section 5 tolerances, plus raw-bit `+0.0` checks, deep iterative `neighbor()` traversal, and Java interop tests (`HexzoneJavaInteropTest.java`).
