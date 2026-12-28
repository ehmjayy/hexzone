# Hexzone Requirements

> **Status:** All 11 v1 design decisions resolved and reflected in [SPEC.md](SPEC.md).

Foundation document defining **what** Hexzone must satisfy before locking in the exact math, indexing, and formatting in [SPEC.md](SPEC.md). Background comparisons live in [docs/COMPARISONS.md](docs/COMPARISONS.md).

Requirement keywords (`MUST`, `SHOULD`, `MAY`) follow BCP 14 (RFC 2119, RFC 8174). Each item has a stable ID and traces forward to the corresponding section in [SPEC.md](SPEC.md) and verification artifact in `test-vectors/` or SDK tests.

## 1. Purpose & Scope

### Purpose
Provide an open, compact, hierarchical base-16 coordinate coding system built on a unit spherical octahedron, simple enough to specify unambiguously and implement natively across languages. Earth (WGS84) is the primary focus for v1, though the core geometry and codes apply equally to any globe or sphere (e.g., other planets, moons, celestial spheres, or virtual worlds).

### Non-Goals (Out of Scope for v1)
- Replacing specialized analytics grids (e.g., H3) or spoken-word addressing systems (e.g., what3words).
- Elevation / 3D coordinates (altitude, depth, indoor floors).
- Proprietary extensions, server/API dependencies, or heavy geometry libraries.
- Built-in checksums or human-language word mappings (unless explicitly added later).
- Mandatory separators in canonical stored codes (optional display grouping is allowed, see **FR-14b**).
- Built-in converters for Earth-specific projections/formats or other spatial grids (e.g., UTM/MGRS, WGS84 ECEF, Web Mercator, DMS/ISO 6709, GeoJSON, celestial RA/Dec, Geohash, Plus Codes, S2, H3). These belong in optional adapters built on top of `(lat, lon)` or `(x, y, z)`.

## 2. Terminology

- **Octant (Precision 1):** One of the 8 top-level spherical triangles forming the axis-aligned octahedron (4 northern, 4 southern, equivalent to the "root face" in HTM/QTM/S2 terminology).
- **Zone:** A spherical triangle at any precision level represented by a Hexzone code.
- **Precision (`p`):** Total number of hexadecimal digits in a canonical Hexzone code (`p = 1` is an octant. Each additional digit performs one recursive 16-way subdivision step, giving `p - 1` steps below the octant).
- **Code:** The string representation of a zone.
- **Canonical code:** The unformatted lowercase ASCII string representation of a zone (`SPEC.md §3`).
- **Local frame:** A zone's triangular coordinate space `(u, v)` with apex `(0, 0)`, west edge `u = 0`, east edge `v = 0`, and base `u + v = 1` (`SPEC.md §1.2`).
- **Parity:** A zone's spherical orientation (`0` north-pointing, `1` south-pointing, `SPEC.md §1.2`).
- **Centroid:** The deterministic representative point of a zone (`SPEC.md §1.2`).

## 3. Functional Requirements

| ID | Level | Requirement | Spec Ref | Verified By |
| --- | --- | --- | --- | --- |
| **FR-1** | MUST | **Global coverage:** Every valid `(lat, lon)` coordinate on a sphere (including the equator, antimeridian, and both poles) maps to exactly one zone at any given precision. | [§2.1–2.2](SPEC.md#21-top-level-octants-precision-1) | `coordinates.json` |
| **FR-2** | MUST | **Axis-aligned octahedral base geometry:** Precision 1 consists of 8 spherical-triangle octants (4 northern, 4 southern), with vertices at the poles (±90° latitude) and along the equator at 0°, 90°E, 180°, and 90°W. | [§2.1](SPEC.md#21-top-level-octants-precision-1) | `coordinates.json`, `geometry.json` |
| **FR-3** | MUST | **Recursive 16-way subdivision:** Each zone subdivides into exactly 16 non-overlapping child zones per precision level, encoded with base-16 hexadecimal digits. | [§2.2–2.3](SPEC.md#22-recursive-subdivision) | `coordinates.json`, `neighbors.json` |
| **FR-4** | MUST | **Exact prefix containment:** Truncating a code to any shorter length produces a strict ancestor zone that contains the original zone. | [§2.3](SPEC.md#23-sub-triangle-ordering) | Python & TS property tests |
| **FR-5** | MUST | **Monotonic precision:** Appending a hexadecimal digit strictly decreases zone area and strictly decreases the worst-case distance (upper bound) between any point in the zone and its decoded centroid. | [§2.2–2.3](SPEC.md#22-recursive-subdivision) | Python & TS property tests |
| **FR-6** | MUST | **Encoding API:** Provide `from_lat_lon(lat, lon, precision) -> code` accepting spherical latitude/longitude degrees and a positive integer precision (`p >= 1`). Core math treats `(lat, lon)` directly on the unit sphere (WGS84 is the Earth reference scale, see §5 and Decision #2). Implementations SHOULD expose `encode` as an alias for `from_lat_lon`. | [§2.2](SPEC.md#22-recursive-subdivision), [§4](SPEC.md#4-coordinate-conversions) | `coordinates.json`, `invalid.json` |
| **FR-7** | MUST | **Decoding API:** Provide `to_lat_lon(code) -> (lat, lon)` returning the zone's deterministic centroid (strictly inside the zone). Implementations SHOULD expose `decode` as an alias for `to_lat_lon`. | [§2.2](SPEC.md#22-recursive-subdivision), [§4](SPEC.md#4-coordinate-conversions) | `coordinates.json` |
| **FR-8** | MUST | **Boundary determinism:** Points lying exactly on octant edges, subdivision edges, or poles follow explicit, unambiguous tie-breaking rules with no gaps or overlaps. | [§2.3](SPEC.md#23-sub-triangle-ordering) | `coordinates.json` |
| **FR-9** | MUST | **Validation:** Implementations reject out-of-range coordinates, invalid characters, and malformed or reserved codes with clear errors. *(See Decision #11 for normalization and `is_valid` scope.)* | [§3](SPEC.md#3-encoding-format), [§4](SPEC.md#4-coordinate-conversions), [§4.1](SPEC.md#41-zone-bounds--boundary-sampling) | `invalid.json`, `codec.json` |
| **FR-10** | MUST | **Zone bounds & boundary:** Provide corner-vertex functions (`bounds`, `bounds_xyz`) and sampled-edge functions (`boundary`, `boundary_xyz`) returning unclosed rings in fixed outward CCW winding order starting from the local apex, for map rendering and region selection. *(For the zone centroid, see **FR-7** and **FR-15**.)* | [§4.1](SPEC.md#41-zone-bounds--boundary-sampling) | `geometry.json`, `invalid.json` |
| **FR-11** | MUST | **Precision range:** Support precision levels `1–16` with deterministic `float64` results (~0.55 cm² / ~1.1 cm edge on Earth at `p = 16`), with no hard upper cap in the string format for applications that need higher precision. `12` is the recommended everyday max on Earth (see [SPEC.md §4](SPEC.md#4-coordinate-conversions)), and `p > 16` is best-effort or capped cleanly at `>= 16`. *(See Decision #10.)* | [§4](SPEC.md#4-coordinate-conversions), [§6.1](SPEC.md#61-core-required) | `coordinates.json`, `geometry.json`, `neighbors.json` |
| **FR-12** | MAY | **Compact integer form:** Allow a lossless 64-bit unsigned integer representation for precisions `1–16` with no leading zeros and no cross-precision collisions. Any reverse decoder (`from_int`) rejects `0`, out-of-range values, wrong types, and invalid leading octant nibbles (`9–f`). | [§3](SPEC.md#3-encoding-format), [§4.2](SPEC.md#42-adjacency-hierarchy--code-utilities), [§6.2](SPEC.md#62-optional-profiles) | `codec.json`, `invalid.json` |
| **FR-13** | MUST | **Adjacency & hierarchy helpers:** Provide `parent`, `children`, `edge_neighbors` (`(west, east, base)`), `vertex_neighbors`, `all_neighbors`, `normalize`, and `is_valid` with deterministic ordering to support hierarchy traversal, spillover, and regional smoothing queries. *(See Decision #9.)* | [§4.2](SPEC.md#42-adjacency-hierarchy--code-utilities), [§6.1](SPEC.md#61-core-required) | `neighbors.json`, `codec.json`, `invalid.json` |
| **FR-14a** | MUST | **Canonical format & input normalization:** Canonical stored/emitted codes are unformatted lowercase hexadecimal strings matching the [SPEC.md §3](SPEC.md#3-encoding-format) grammar. Every code-accepting function normalizes input per the single closed rule in [SPEC.md §3](SPEC.md#3-encoding-format) (accepting optional single `hexzone:` URI scheme or closed-set Unicode triangle prefix plus ASCII spaces/hyphens, rejecting all other characters and malformed URIs), and `is_valid` reports whether normalization succeeds. *(See Decision #11.)* | [§3](SPEC.md#3-encoding-format), [§4.2](SPEC.md#42-adjacency-hierarchy--code-utilities), [§6.1](SPEC.md#61-core-required) | `codec.json`, `invalid.json` |
| **FR-14b** | MAY | **Display formatting & URI serialization:** Provide optional `format(code)` emitting the canonical triangle-prefixed grouped display form (`△` + `5-5-2` + `-4` chunks) and optional `to_uri(code)` emitting the canonical `hexzone:<canonical>` URI without `//`. | [§3](SPEC.md#3-encoding-format), [§4.2](SPEC.md#42-adjacency-hierarchy--code-utilities), [§6.2](SPEC.md#62-optional-profiles) | `codec.json`, `invalid.json` |
| **FR-15** | MUST | **Unit Cartesian vector API:** Follow the `from_<system>()` / `to_<system>()` convention to support unit-sphere 3D vectors (`from_xyz`, `to_xyz`) in a right-handed frame (`+x` at `(0°, 0°)`, `+y` at `(0°, 90°E)`, `+z` at `+90°N`), avoiding polar singularities and antimeridian seams for non-Earth globes, graphics, robotics, and astronomy. | [§2.2](SPEC.md#22-recursive-subdivision), [§4](SPEC.md#4-coordinate-conversions), [§6.1](SPEC.md#61-core-required) | `coordinates.json`, `invalid.json` |

## 4. Non-Functional Requirements

| ID | Level | Requirement | Spec Ref | Verified By |
| --- | --- | --- | --- | --- |
| **NFR-1** | MUST | **Cross-language determinism:** Independent implementations following [SPEC.md](SPEC.md) produce identical codes for identical inputs on all canonical test vectors, and match floating-point outputs (`to_lat_lon`, `to_xyz`, `bounds`, `boundary`) within the documented tolerance (allowing minor `libm` rounding differences on trig-derived values). | [§5](SPEC.md#5-test-vectors) | `test-vectors/verify.mjs` |
| **NFR-2** | MUST | **Minimal implementation complexity:** Core encode/decode logic can be written cleanly in standard languages without external geometry dependencies. | [§2](SPEC.md#2-geometry), [§4](SPEC.md#4-coordinate-conversions) | Design review |
| **NFR-3** | MUST | **Open specification:** The algorithm, format, and test vectors are fully open and self-contained. | [§1–8](SPEC.md#1-overview) | Repo / `LICENSE` |
| **NFR-4** | SHOULD | **Fast conversion:** `from_<system>` and `to_<system>` conversions run in $O(\text{precision})$ time (or $O(1)$ per digit / closed-form) with constant memory and no heavy lookup tables. | [§2.2–2.3](SPEC.md#22-recursive-subdivision), [§4.2](SPEC.md#42-adjacency-hierarchy--code-utilities) | Algorithm inspection |
| **NFR-5** | SHOULD | **Area & shape consistency:** Avoid severe polar distortion (unlike flat lat/lon grids) so zones at the same precision support fair density comparison and visually consistent map selection (exact `1.00×` equal-area on the unit sphere, `~±0.67%` on WGS84). | [§2.2](SPEC.md#22-recursive-subdivision) | Analytical (Collignon) |
| **NFR-6** | SHOULD | **Compact everyday length:** Typical city (5–6 chars), neighborhood (7–8), building (9–10), and house (10–11) scales remain short and readable (see [docs/COMPARISONS.md](docs/COMPARISONS.md#4-estimated-granularity-by-character-count)). | [COMPARISONS.md §4](docs/COMPARISONS.md#4-estimated-granularity-by-character-count) | Scale table |

## 5. Constraints & Assumptions

- **Coordinate input:** Spherical latitude in `[-90, 90]` and longitude in `[-180, 180]` (degrees) treated directly as unit-sphere angles, and right-handed 3D Cartesian vectors (`+x` at `(0°, 0°)`, `+y` at `(0°, 90°E)`, `+z` at `+90°N`). Earth WGS84 is the reference scale for documentation and optional ellipsoidal/authalic adapters outside core (see Decision #2). For any globe of radius $R$, physical area scales with $R^2$ and edge length with $R$.
- **No runtime network:** All conversions are pure local computation.
- **Reference implementation:** Python serves as the reference implementation under `implementations/python/`, with other languages validating against the same spec and vectors.

## 6. Verification & Acceptance Criteria

[SPEC.md](SPEC.md) and every conforming implementation are considered ready for v1 when:

- **V-1:** *(Complete)* All core decisions in the Decisions Log (§7) and open questions (§8) are resolved and reflected in [SPEC.md](SPEC.md). *(All 11 decisions resolved, no open questions pending.)*
- **V-2:** *(Complete)* Shared, language-agnostic cases in [test-vectors/](test-vectors/README.md) cover poles, equator/meridian crossings, exact boundary points, random points across precision levels `1–16`, invalid inputs, and explicit tolerances for floating-point outputs.
- **V-3:** *(Complete)* [implementations/python/](implementations/python/README.md) and [implementations/ts/](implementations/ts/README.md) implement the full Core and Optional profile contract and pass the canonical test vectors and property checks (exact prefix containment, monotonic precision, decoded centroid inside its zone, outward CCW winding for `bounds`/`boundary`, and neighbor symmetry). Independent cross-language verification via `node test-vectors/verify.mjs` (Node.js `v26.15.1`) passes **3672/3672** checks (0 failed, max deltas `7.105e-15°` lat, `0.000e+0°` lon, `1.110e-16` `xyz`). All v1 pre-release criteria (**V-1**, **V-2**, **V-3**) are complete.

## 7. Decisions Log (Resolved for SPEC.md)

All v1 decisions (1–11) are resolved:

1. **Subdivision / projection model:** *(Resolved)* Closed-form equal-area octant projection (Collignon triangular baseline) mapped to a uniform `4×4` triangular grid per hex digit, delivering exact equal area (`1.00×` on the unit sphere) with no iteration or lookup tables. Exact cancellation-free `float64` formulas live in [SPEC.md §2.2](SPEC.md#22-recursive-subdivision). *(Impacts **NFR-1**, **NFR-4**, **NFR-5**. Note: shares topology, not boundaries, with HTM/QTM.)*
2. **Sphere / body model:** *(Resolved)* Pure unit-sphere core (treating input `(lat, lon)` directly as spherical coordinates, keeping Hexzone 100% body-agnostic with ~±0.67% area variation on WGS84 Earth). Ellipsoidal/authalic latitude conversion is kept outside core as an optional body-profile adapter for exact ellipsoidal equal-area work on Earth or oblate planets.
3. **Octant IDs:** *(Resolved)* Single hex digit `1–8`, ordered west-to-east from `−180°` (`1–4` Northern Hemisphere, `5–8` Southern Hemisphere: `1/5` = `[−180°, −90°)`, `2/6` = `[−90°, 0°)`, `3/7` = `[0°, 90°)`, `4/8` = `[90°, 180°)`). Prevents leading zeros and gives a lossless `int(code, 16)` ↔ `uint64` bijection for precisions `1–16`.
4. **Sub-triangle ordering:** *(Resolved)* Row-major `digit = r² + c` (rows apex-to-base, columns west-to-east, even `c` upright). Inverted sub-triangles use a **vertical mirror** across their base: west-to-east order holds at every level, digits match across horizontal edges, and the rule matches the north/south octant relationship. Closed-form, no lookup tables. See [SPEC.md §2.3](SPEC.md#23-sub-triangle-ordering).
5. **String format:** *(Resolved)* Canonical lowercase `^[1-8][0-9a-f]*$`, unformatted, no `0x` prefix, no checksum. Optional `hexzone:` URI scheme prefix (case-insensitive per RFC 3986, no `//` authority) is accepted on input (including hyphenated/spaced/mixed-case forms) and emitted by `to_uri(code)` as `hexzone:<canonical>`. Optional display formatter uses the canonical triangle symbol `△` (`U+25B3`) directly before `5-5-2` grouping through 12 chars, then `-4` chunks (e.g., `△1a4c9-e2b70-f3-84d2`). Input normalization accepts a single leading `hexzone:` or Unicode triangle symbol from the closed set in [SPEC.md §3](SPEC.md#3-encoding-format) (rejecting non-triangle ASCII like `^`, `<`, `>`, or `|>`).
6. **Centroid definition:** *(Resolved)* Projected planar centroid: bottom-up decode starts at local `(u, v) = (1/3, 1/3)` in the final zone's triangle before projecting back to `(lat, lon)` or `(x, y, z)`. Single-point decode, maximum margin (`1/3`) from all 3 zone edges, and exact equal-area center in `(u, v)` space.
7. **Longitude wrapping & antimeridian:** *(Resolved)* `from_lat_lon` validates `lat ∈ [−90, 90]` and `lon ∈ [−180, 180]` strictly (rejecting `NaN`, `±Infinity`, and out-of-range values, while `[0, 360)` planetary/astronomical longitudes belong in an adapter/helper). `lon = +180` normalizes to `−180` (canonical half-open `[−180, 180)`), and `from_xyz` rejects `NaN`, `±Infinity`, and `(0, 0, 0)` while normalizing any nonzero vector to unit length.
8. **Floating-point tolerance:** *(Resolved)* Zero epsilon: exact IEEE 754 `float64` comparisons with half-open `[a, b)` intervals, explicit pole short-circuiting (`+90° → "1" + "0"*(p-1)`, `−90° → "5" + "0"*(p-1)`), and upper-edge clamping (`r = min(3, floor(U + V))`, `i = min(3, floor(U))`, `j = min(r - i, floor(V))`). See [SPEC.md §2.3](SPEC.md#23-sub-triangle-ordering).
9. **Adjacency & hierarchy API (`OQ-1`):** *(Resolved)* Provide three fixed-order tuple neighbor functions: `edge_neighbors(code)` returning the **3 edge-adjacent neighbors** as a local-frame 3-tuple `(west, east, base)` (`u = 0`, `v = 0`, `u + v = 1`, matching the 7-row rule table in [SPEC.md §2.3](SPEC.md#23-sub-triangle-ordering)), `vertex_neighbors(code)` returning the **vertex-only neighbors** (`3` at `p = 1`, `7` at octahedral corner-touching zones for `p >= 2`, `9` elsewhere, lexicographically sorted), and `all_neighbors(code)` returning the combined **edge + vertex neighbors** (`6`, `10`, or `12`, lexicographically sorted). Both `vertex_neighbors` and `all_neighbors` derive cleanly via a CCW triangle-fan walk using `edge_neighbors` and zone `parity` with no corner-degree lookup tables. Standardize the v1 helper set: `parent(code) -> code | None` (returns `None`/null at `p = 1`), `children(code) -> tuple` (16 codes in `0–f` order), `format(code)`, `normalize(code)`, `is_valid(code)` (scope in Decision #11), and optional `FR-12` helpers `to_int(code)` / `from_int(n)`.
10. **Behavior above precision 16 (`OQ-2`):** *(Resolved)* Conforming implementations MUST support `precision` `1–16` across all APIs (including deterministic `float64` results). For `p > 16`, `float64` coordinate APIs MAY either operate best-effort (no cross-language determinism guarantee, document `~p = 26` as the practical `float64` ceiling) or reject with a clear range error if an implementation imposes a cap `>= 16`. Pure string/hierarchy ops (`parent`, `children`, `edge_neighbors`, `vertex_neighbors`, `all_neighbors`, `format`, `normalize`, `is_valid`) SHOULD have no hard cap, while `to_int`/`from_int` remain strictly `1–16` (`uint64`).
11. **Code normalization & `is_valid` scope (`OQ-3`):** *(Resolved)* Every implemented code-accepting function runs the single `normalize(code)` rule defined normatively in [SPEC.md §3](SPEC.md#3-encoding-format) (optional single `hexzone:` URI scheme or closed-set Unicode triangle prefix, ASCII `' '` and `'-'` stripping, strict ASCII validation, and lowercasing). `is_valid(code)` returns `true` iff `normalize(code)` succeeds (strict canonical checks compare `code == normalize(code)`). Output codes are always canonical lowercase unformatted strings except `format` and `to_uri`.

## 8. Open Questions (Pending for SPEC.md)

None. All v1 open questions (`OQ-1` through `OQ-3`) are resolved in §7.
