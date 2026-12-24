# Hexzone Requirements

Foundation document defining **what** Hexzone must satisfy before locking in the exact math, indexing, and formatting in [SPEC.md](SPEC.md). Background comparisons live in [docs/COMPARISONS.md](docs/COMPARISONS.md).

Requirement keywords (`MUST`, `SHOULD`, `MAY`) follow RFC 2119. Each item has a stable ID so decisions in [SPEC.md](SPEC.md) and test cases in `test-vectors/` can trace back to it.

## 1. Purpose & Scope

### Purpose
Provide an open, compact, hierarchical base-16 geographic coding system built on a spherical octahedron, simple enough to specify unambiguously and implement natively across languages.

### Non-Goals (Out of Scope for v1)
- Replacing specialized analytics grids (e.g., H3) or spoken-word addressing systems (e.g., what3words).
- Elevation / 3D coordinates (altitude, depth, indoor floors).
- Proprietary extensions, server/API dependencies, or heavy geometry libraries.
- Built-in checksums or human-language word mappings (unless explicitly added later).
- Mandatory separators in canonical stored codes (optional display grouping is allowed; see **FR-14**).

## 2. Terminology

- **Face (Depth 0):** One of the 8 top-level spherical triangles forming the octahedron (4 northern, 4 southern).
- **Zone / Cell:** A triangle at any depth level represented by a Hexzone code.
- **Depth (`d`):** Number of recursive 16-way subdivision steps below a root face (`d = 0` is a top-level face; code length is `1 + d` digits excluding any optional formatting).
- **Code:** The string representation of a zone.

## 3. Functional Requirements

| ID | Level | Requirement |
| --- | --- | --- |
| **FR-1** | MUST | **Global coverage:** Every valid `(lat, lon)` coordinate on Earth (including the equator, antimeridian, and both poles) maps to exactly one zone at any given depth. |
| **FR-2** | MUST | **Octahedral base geometry:** Depth 0 consists of 8 spherical triangles (4 northern hemisphere, 4 southern hemisphere). |
| **FR-3** | MUST | **Recursive 16-way subdivision:** Each zone subdivides into exactly 16 non-overlapping child zones per depth level, encoded with base-16 hexadecimal digits. |
| **FR-4** | MUST | **Exact prefix containment:** Truncating a code to any shorter length produces a strict ancestor zone that contains the original zone. |
| **FR-5** | MUST | **Monotonic precision:** Appending a hexadecimal digit strictly decreases zone area and upper-bounds the distance between any point in the zone and its decoded representative point. |
| **FR-6** | MUST | **Encoding API:** Provide `encode(lat, lon, depth) -> code` accepting WGS84 latitude/longitude degrees and a non-negative integer depth. |
| **FR-7** | MUST | **Decoding API:** Provide `decode(code) -> (lat, lon)` returning a deterministic representative point (center/centroid) inside the zone. |
| **FR-8** | MUST | **Boundary determinism:** Points lying exactly on face edges, subdivision edges, or poles follow explicit, unambiguous tie-breaking rules with no gaps or overlaps. |
| **FR-9** | MUST | **Validation:** Implementations reject out-of-range coordinates, invalid characters, and malformed or reserved codes with clear errors. |
| **FR-10** | SHOULD | **Zone bounds:** Support computing the corner vertices / boundary of a zone from its code (`bounds(code)`). |
| **FR-11** | SHOULD | **Depth range:** Support depths from `0` through at least `12` (sub-meter resolution, ~0.23 m² average area). |
| **FR-12** | MAY | **Compact integer form:** Allow a canonical packed integer representation (e.g., fitting practical depths in a 64-bit unsigned integer). |
| **FR-13** | MAY | **Parent/children helpers:** Convenience operations for inspecting parent codes, child prefixes, or neighboring zones. |
| **FR-14** | SHOULD | **Display formatting:** Canonical codes remain unformatted hexadecimal strings; decoders SHOULD strip optional visual separators (e.g., `-` or spaces), and formatters MAY offer the recommended `5-5-2` display grouping (metro–building–door/vehicle up to 12 characters). |

## 4. Non-Functional Requirements

| ID | Level | Requirement |
| --- | --- | --- |
| **NFR-1** | MUST | **Cross-language determinism:** Independent implementations following [SPEC.md](SPEC.md) produce identical codes for identical inputs on all canonical test vectors. |
| **NFR-2** | MUST | **Minimal implementation complexity:** Core encode/decode logic can be written cleanly in standard languages without external geometry dependencies. |
| **NFR-3** | MUST | **Open specification:** The algorithm, format, and test vectors are fully open and self-contained. |
| **NFR-4** | SHOULD | **Fast conversion:** `encode` and `decode` run in $O(\text{depth})$ time (or $O(1)$ per digit / closed-form) with constant memory and no heavy lookup tables. |
| **NFR-5** | SHOULD | **Reasonable area consistency:** Avoid severe polar distortion (unlike flat lat/lon grids). Exact equal-area vs. geodesic-edge trade-off is tracked in Open Decisions. |
| **NFR-6** | SHOULD | **Compact everyday length:** Typical city (5–6 chars), neighborhood (7–8), building (9–10), and house (10–11) scales remain short and readable (see [docs/COMPARISONS.md](docs/COMPARISONS.md#4-estimated-granularity-by-character-count)). |

## 5. Constraints & Assumptions

- **Coordinate input:** Standard WGS84 latitude in `[-90, 90]` and longitude in `[-180, 180]` (degrees).
- **No runtime network:** All conversions are pure local computation.
- **Reference implementation:** Python serves as the reference implementation under `implementations/python/`, with other languages validating against the same spec and vectors.

## 6. Verification & Acceptance Criteria

[SPEC.md](SPEC.md) and every conforming implementation are considered ready for v1 when:

- **V-1:** All open decisions below are resolved and reflected in [SPEC.md](SPEC.md).
- **V-2:** Shared, language-agnostic cases in `test-vectors/` cover poles, equator/meridian crossings, exact boundary points, random points across depths `0–12`, and invalid inputs.
- **V-3:** Reference implementation passes all canonical test vectors and property checks (exact prefix containment, monotonic precision, and decoded point falling inside its own encoded zone).

## 7. Open Decisions (To Resolve in SPEC.md)

These intentionally remain open here so they can be decided explicitly with rationale:

1. **Subdivision / projection model:** Great-circle midpoint split (HTM/QTM-exact, ~2× area variation) vs. equal-area octahedral projection + grid. *(Impacts **NFR-1**, **NFR-4**, **NFR-5**.)*
2. **Earth model:** Treat WGS84 lat/lon directly on a unit sphere vs. authalic/ellipsoidal conversion.
3. **Top-level orientation & face IDs:** Vertex placement (e.g., poles + 0°/90°/180°/−90°) and root character encoding (e.g., `0–7` vs. `N0–N3`/`S0–S3`).
4. **Sub-triangle ordering:** Mapping of the 16 child triangles to digits `0–f` (and orientation of inverted sub-triangles).
5. **String format:** Finalize case rules (proposed: lowercase `0–9a–f` canonical, case-insensitive decode) and the exact set of ignored display separators (canonical unformatted; `5-5-2` recommended for display).
6. **Decoded representative point:** Exact centroid definition (spherical vs. projected planar centroid).
7. **Longitude wrapping & antimeridian:** Whether `lon = 180` normalizes to `-180` or is handled strictly by boundary rules.
8. **Precision tolerance:** Floating-point tie-breaking tolerance (if any) for non-integer boundaries.
