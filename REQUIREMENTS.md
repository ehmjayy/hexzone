# Hexzone Requirements

Foundation document defining **what** Hexzone must satisfy before locking in the exact math, indexing, and formatting in [SPEC.md](SPEC.md). Background comparisons live in [docs/COMPARISONS.md](docs/COMPARISONS.md).

Requirement keywords (`MUST`, `SHOULD`, `MAY`) follow RFC 2119. Each item has a stable ID so decisions in [SPEC.md](SPEC.md) and test cases in `test-vectors/` can trace back to it.

## 1. Purpose & Scope

### Purpose
Provide an open, compact, hierarchical base-16 coordinate coding system built on a unit spherical octahedron, simple enough to specify unambiguously and implement natively across languages. Earth (WGS84) is the primary focus for v1, though the core geometry and codes apply equally to any globe or sphere (e.g., other planets, moons, celestial spheres, or virtual worlds).

### Non-Goals (Out of Scope for v1)
- Replacing specialized analytics grids (e.g., H3) or spoken-word addressing systems (e.g., what3words).
- Elevation / 3D coordinates (altitude, depth, indoor floors).
- Proprietary extensions, server/API dependencies, or heavy geometry libraries.
- Built-in checksums or human-language word mappings (unless explicitly added later).
- Mandatory separators in canonical stored codes (optional display grouping is allowed, see **FR-14**).
- Built-in converters for Earth-specific projections/formats or other spatial grids (e.g., UTM/MGRS, WGS84 ECEF, Web Mercator, DMS/ISO 6709, GeoJSON, celestial RA/Dec, Geohash, Plus Codes, S2, H3). These belong in optional adapters built on top of `(lat, lon)` or `(x, y, z)`.

## 2. Terminology

- **Octant (Precision 1):** One of the 8 top-level spherical triangles forming the axis-aligned octahedron (4 northern, 4 southern, equivalent to the "root face" in HTM/QTM/S2 terminology).
- **Zone:** A triangle at any precision level represented by a Hexzone code.
- **Precision (`p`):** Total number of hexadecimal digits in a canonical Hexzone code (`p = 1` is an octant. Each additional digit performs one recursive 16-way subdivision step, giving `p - 1` steps below the octant).
- **Code:** The string representation of a zone.

## 3. Functional Requirements

| ID | Level | Requirement |
| --- | --- | --- |
| **FR-1** | MUST | **Global coverage:** Every valid `(lat, lon)` coordinate on a sphere (including the equator, antimeridian, and both poles) maps to exactly one zone at any given precision. |
| **FR-2** | MUST | **Axis-aligned octahedral base geometry:** Precision 1 consists of 8 spherical-triangle octants (4 northern, 4 southern), with vertices at the poles (±90° latitude) and along the equator at 0°, 90°E, 180°, and 90°W. |
| **FR-3** | MUST | **Recursive 16-way subdivision:** Each zone subdivides into exactly 16 non-overlapping child zones per precision level, encoded with base-16 hexadecimal digits. |
| **FR-4** | MUST | **Exact prefix containment:** Truncating a code to any shorter length produces a strict ancestor zone that contains the original zone. |
| **FR-5** | MUST | **Monotonic precision:** Appending a hexadecimal digit strictly decreases zone area and strictly decreases the worst-case distance (upper bound) between any point in the zone and its decoded centroid. |
| **FR-6** | MUST | **Encoding API:** Provide `from_lat_lon(lat, lon, precision) -> code` accepting spherical latitude/longitude degrees and a positive integer precision (`p >= 1`). Core math treats `(lat, lon)` directly on the unit sphere (WGS84 is the Earth reference scale, see §5 and Decision #2). Implementations SHOULD expose `encode` as an alias for `from_lat_lon`. |
| **FR-7** | MUST | **Decoding API:** Provide `to_lat_lon(code) -> (lat, lon)` returning the zone's deterministic centroid (strictly inside the zone). Implementations SHOULD expose `decode` as an alias for `to_lat_lon`. |
| **FR-8** | MUST | **Boundary determinism:** Points lying exactly on octant edges, subdivision edges, or poles follow explicit, unambiguous tie-breaking rules with no gaps or overlaps. |
| **FR-9** | MUST | **Validation:** Implementations reject out-of-range coordinates, invalid characters, and malformed or reserved codes with clear errors. *(See Decision #11 for normalization and `is_valid` scope.)* |
| **FR-10** | SHOULD | **Zone bounds & boundary:** Provide `bounds(code)` and `bounds_xyz(code)` returning the zone's 3 corner vertices as a fixed 3-tuple, plus `boundary(code, segments_per_edge=1)` and `boundary_xyz(code, segments_per_edge=1)` returning `3 * segments_per_edge` unclosed vertices sampled along the zone's Collignon edges for map rendering and polygon/region selection. Vertices follow a fixed global CCW winding order (viewed from outside the sphere) starting from the local apex (see [SPEC.md §4.1](SPEC.md#41-zone-bounds--boundary-sampling)). *(For the zone centroid, use `to_lat_lon` / `to_xyz`. See **FR-7** and **FR-15**.)* |
| **FR-11** | SHOULD | **Precision range:** Support precision levels from `1` through at least `16` (~0.55 cm² / ~1.1 cm edge on Earth), with no hard upper cap in the string format for applications that need higher precision. `12` remains the recommended everyday max on Earth (see **FR-14**). Cross-language `float64` determinism is guaranteed through `16`, and `p > 16` is best-effort or capped cleanly at `>= 16`. *(See Decision #10.)* |
| **FR-12** | MAY | **Compact integer form:** Allow a canonical packed 64-bit unsigned integer representation (`int(code, 16)` directly fits precisions `1–16` in `uint64` with no leading zeros, no cross-precision collisions, `parent = id >> 4`, and `precision = ceil(bit_length / 4)`). Any reverse decoder (`from_int`) MUST reject `0` and any integer whose most significant nonzero hex nibble is `9–f` (valid octants are `1–8` only). |
| **FR-13** | SHOULD | **Adjacency & hierarchy helpers:** Convenience operations for inspecting parent codes (`parent(code) -> code \| None`, returning `None`/null at `p = 1`), child codes (`children(code) -> tuple` of 16 codes in `0–f` order), and neighbor queries returning fixed-order tuples: `edge_neighbors(code) -> (west, east, base)` (3 edge-adjacent zones in the local `(u, v)` frame), `vertex_neighbors(code) -> tuple` (3/7/9 vertex-only adjacent zones, lexicographically sorted), and `all_neighbors(code) -> tuple` (6/10/12 combined edge + vertex adjacent zones, lexicographically sorted) to support spillover and regional smoothing queries. Standardize helper names `format`, `normalize`, `is_valid`, and (for **FR-12**) `to_int` / `from_int`. *(See Decision #9.)* |
| **FR-14** | SHOULD | **Display formatting:** Canonical codes remain unformatted lowercase strings matching `^[1-8][0-9a-f]*$`. Every code-accepting function strips ASCII hyphens (`-`) and spaces (`' '`) anywhere in the input and lowercases before validating (rejecting all other characters including `\t`, `\n`, `\r`, `0x`, `_`, and Unicode dashes). Optional display formatters use `5-5-2` grouping through 12 characters, followed by `-4` chunks for extended precision (e.g., `1a4c9-e2b70-f3-84d2`). *(See Decision #11.)* |
| **FR-15** | SHOULD | **Unit Cartesian vector API:** Follow the `from_<system>()` / `to_<system>()` convention to support unit-sphere 3D vectors (`from_xyz(x, y, z, precision) -> code`, `to_xyz(code) -> (x, y, z)`) in a right-handed frame (`+x` at `(0°, 0°)`, `+y` at `(0°, 90°E)`, `+z` at `+90°N`), avoiding polar singularities and antimeridian seams and directly serving non-Earth globes, graphics, robotics, and astronomy. |

## 4. Non-Functional Requirements

| ID | Level | Requirement |
| --- | --- | --- |
| **NFR-1** | MUST | **Cross-language determinism:** Independent implementations following [SPEC.md](SPEC.md) produce identical codes for identical inputs on all canonical test vectors, and match floating-point outputs (`to_lat_lon`, `to_xyz`, `bounds`, `boundary`) within the documented tolerance (allowing minor `libm` rounding differences on trig-derived values). |
| **NFR-2** | MUST | **Minimal implementation complexity:** Core encode/decode logic can be written cleanly in standard languages without external geometry dependencies. |
| **NFR-3** | MUST | **Open specification:** The algorithm, format, and test vectors are fully open and self-contained. |
| **NFR-4** | SHOULD | **Fast conversion:** `from_<system>` and `to_<system>` conversions run in $O(\text{precision})$ time (or $O(1)$ per digit / closed-form) with constant memory and no heavy lookup tables. |
| **NFR-5** | SHOULD | **Area & shape consistency:** Avoid severe polar distortion (unlike flat lat/lon grids) so zones at the same precision support fair density comparison and visually consistent map selection (achieved via closed-form equal-area octant projection). |
| **NFR-6** | SHOULD | **Compact everyday length:** Typical city (5–6 chars), neighborhood (7–8), building (9–10), and house (10–11) scales remain short and readable (see [docs/COMPARISONS.md](docs/COMPARISONS.md#4-estimated-granularity-by-character-count)). |

## 5. Constraints & Assumptions

- **Coordinate input:** Spherical latitude in `[-90, 90]` and longitude in `[-180, 180]` (degrees) treated directly as unit-sphere angles, and right-handed 3D Cartesian vectors (`+x` at `(0°, 0°)`, `+y` at `(0°, 90°E)`, `+z` at `+90°N`). Earth WGS84 is the reference scale for documentation and optional ellipsoidal/authalic adapters outside core (see Decision #2). For any globe of radius $R$, physical area scales with $R^2$ and edge length with $R$.
- **No runtime network:** All conversions are pure local computation.
- **Reference implementation:** Python serves as the reference implementation under `implementations/python/`, with other languages validating against the same spec and vectors.

## 6. Verification & Acceptance Criteria

[SPEC.md](SPEC.md) and every conforming implementation are considered ready for v1 when:

- **V-1:** *(Complete)* All core decisions in the Decisions Log (§7) and open questions (§8) are resolved and reflected in [SPEC.md](SPEC.md). *(All 11 decisions resolved, no open questions pending.)*
- **V-2:** *(Complete)* Shared, language-agnostic cases in [test-vectors/](test-vectors/README.md) cover poles, equator/meridian crossings, exact boundary points, random points across precision levels `1–16`, invalid inputs, and explicit tolerances for floating-point outputs.
- **V-3:** *(Complete)* [implementations/python/](implementations/python/README.md) passes all canonical test vectors and property checks (39/39 stdlib `unittest` tests: exact prefix containment, monotonic precision, decoded point falling inside its own encoded zone, outward CCW winding for `bounds`/`boundary`, and neighbor symmetry). Independent cross-language verification via `node test-vectors/verify.mjs` (Node.js `v26.15.1`) passes **3672/3672** checks (0 failed, max deltas `7.105e-15°` lat, `0.000e+0°` lon, `1.110e-16` `xyz`). All v0.1.0 criteria (**V-1**, **V-2**, **V-3**) are complete.

## 7. Decisions Log (Resolved for SPEC.md)

All v1 decisions (1–11) are resolved:

1. **Subdivision / projection model:** *(Resolved)* Closed-form equal-area octant projection (Collignon triangular baseline: `s = sqrt(1 - |z|)`, `t = (lon - lon_min) / 90°`, `u = s * t`, `v = s * (1 - t)`) mapped to a uniform `4×4` triangular grid per hex digit. Gives exact equal area (`1.00×`) with closed-form forward/inverse math, no iteration, and no lookup tables. To avoid `float64` catastrophic cancellation near the poles and equator (and irrational `π` rounding on binary-exact degree boundaries), compute `t` directly in degrees in `(lat, lon)` APIs, colatitude as `(90° - |lat|) * (π / 360)` in `s = sqrt(2) * sin((90° - |lat|) * (π / 360))`, `s = (hypot(x, y) / norm) / sqrt(1 + |z| / norm)` with direct quadrant `atan2` in `from_xyz`, and `|lat| = deg(atan2(1 - s², s * sqrt(2 - s²)))` in inverse `(lat, lon)` APIs. *(Impacts **NFR-1**, **NFR-4**, **NFR-5**. Note: shares topology, not boundaries, with HTM/QTM.)*
2. **Sphere / body model:** *(Resolved)* Pure unit-sphere core (treating input `(lat, lon)` directly as spherical coordinates, keeping Hexzone 100% body-agnostic with ~±0.67% area variation on WGS84 Earth). Ellipsoidal/authalic latitude conversion is kept outside core as an optional body-profile adapter for exact ellipsoidal equal-area work on Earth or oblate planets.
3. **Octant IDs:** *(Resolved)* Single hex digit `1–8`, ordered west-to-east from `−180°` (`1–4` Northern Hemisphere, `5–8` Southern Hemisphere: `1/5` = `[−180°, −90°)`, `2/6` = `[−90°, 0°)`, `3/7` = `[0°, 90°)`, `4/8` = `[90°, 180°)`). Prevents leading zeros and gives a lossless `int(code, 16)` ↔ `uint64` bijection for precisions `1–16`.
4. **Sub-triangle ordering:** *(Resolved)* Row-major `digit = r² + c` (rows apex-to-base, columns west-to-east, even `c` upright). Inverted sub-triangles use a **vertical mirror** across their base: west-to-east order holds at every level, digits match across horizontal edges, and the rule matches the north/south octant relationship. Closed-form, no lookup tables. See [SPEC.md §2.3](SPEC.md#23-sub-triangle-ordering).
5. **String format:** *(Resolved)* Canonical lowercase `^[1-8][0-9a-f]*$`, unformatted, no `0x` prefix, no checksum. Input normalization strips ASCII `-` and `' '`, lowercases, then validates strictly. Optional display formatter uses `5-5-2` through 12 chars, then `-4` chunks (e.g., `1a4c9-e2b70-f3-84d2`).
6. **Centroid definition:** *(Resolved)* Projected planar centroid: bottom-up decode starts at local `(u, v) = (1/3, 1/3)` in the final zone's triangle before projecting back to `(lat, lon)` or `(x, y, z)`. Single-point decode, maximum margin (`1/3`) from all 3 zone edges, and exact equal-area center in `(u, v)` space.
7. **Longitude wrapping & antimeridian:** *(Resolved)* `from_lat_lon` validates `lat ∈ [−90, 90]` and `lon ∈ [−180, 180]` strictly (rejecting `NaN`, `±Infinity`, and out-of-range values, while `[0, 360)` planetary/astronomical longitudes belong in an adapter/helper). `lon = +180` normalizes to `−180` (canonical half-open `[−180, 180)`), and `from_xyz` rejects `NaN`, `±Infinity`, and `(0, 0, 0)` while normalizing any nonzero vector to unit length.
8. **Floating-point tolerance:** *(Resolved)* Zero epsilon: exact IEEE 754 `float64` comparisons with half-open `[a, b)` intervals, explicit pole short-circuiting (`+90° → "1" + "0"*(p-1)`, `−90° → "5" + "0"*(p-1)`), and upper-edge clamping (`r = min(3, floor(U + V))`, `i = min(3, floor(U))`, `j = min(r - i, floor(V))`). See [SPEC.md §2.3](SPEC.md#23-sub-triangle-ordering).
9. **Adjacency & hierarchy API (`OQ-1`):** *(Resolved)* Provide three fixed-order tuple neighbor functions: `edge_neighbors(code)` returning the **3 edge-adjacent neighbors** as a local-frame 3-tuple `(west, east, base)` (`u = 0`, `v = 0`, `u + v = 1`, matching the 7-row rule table in [SPEC.md §2.3](SPEC.md#23-sub-triangle-ordering)), `vertex_neighbors(code)` returning the **vertex-only neighbors** (`3` at `p = 1`, `7` at octahedral corner-touching zones for `p >= 2`, `9` elsewhere, lexicographically sorted), and `all_neighbors(code)` returning the combined **edge + vertex neighbors** (`6`, `10`, or `12`, lexicographically sorted). Both `vertex_neighbors` and `all_neighbors` derive cleanly via a CCW triangle-fan walk using `edge_neighbors` and zone `parity` with no corner-degree lookup tables. Standardize the v1 helper set: `parent(code) -> code | None` (returns `None`/null at `p = 1`), `children(code) -> tuple` (16 codes in `0–f` order), `format(code)`, `normalize(code)`, `is_valid(code)` (scope in Decision #11), and optional `FR-12` helpers `to_int(code)` / `from_int(n)`.
10. **Behavior above precision 16 (`OQ-2`):** *(Resolved)* Conforming implementations MUST support `precision` `1–16` across all APIs (including deterministic `float64` results). For `p > 16`, `float64` coordinate APIs MAY either operate best-effort (no cross-language determinism guarantee, document `~p = 26` as the practical `float64` ceiling) or reject with a clear range error if an implementation imposes a cap `>= 16`. Pure string/hierarchy ops (`parent`, `children`, `edge_neighbors`, `vertex_neighbors`, `all_neighbors`, `format`, `normalize`, `is_valid`) SHOULD have no hard cap, while `to_int`/`from_int` remain strictly `1–16` (`uint64`).
11. **Code normalization & `is_valid` scope (`OQ-3`):** *(Resolved)* Every code-accepting function (`to_lat_lon`, `to_xyz`, `bounds`, `bounds_xyz`, `boundary`, `boundary_xyz`, `parent`, `children`, `edge_neighbors`, `vertex_neighbors`, `all_neighbors`, `format`, `normalize`, `to_int`) runs the same `normalize(code)` step first: strip ASCII `'-'` and `' '` anywhere in the input, lowercase, and validate strictly against `^[1-8][0-9a-f]*$` (rejecting all other characters including `\t`, `\n`, `\r`, `0x`, `_`, dots, slashes, and Unicode dashes). `is_valid(code)` returns `true` iff `normalize(code)` succeeds (callers checking strict canonical form compare `code == normalize(code)`). Output codes are always canonical lowercase unformatted strings (except `format(code)`, which applies `5-5-2` + `-4` grouping).

## 8. Open Questions (Pending for SPEC.md)

None. All v1 open questions (`OQ-1` through `OQ-3`) are resolved in §7.
