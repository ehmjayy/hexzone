# Hexzone Specification (Draft)

> **Status:** Draft — core geometry and naming are agreed upon; exact projection math, indexing order, and string formatting are TBD.

## 1. Overview

Hexzone is a hierarchical, base-16 geographical zoning system designed to:

- Represent any point on Earth as a compact, prefix-hierarchical code.
- Increase spatial accuracy monotonically as hexadecimal characters are appended.
- Support fast mathematical conversion to and from standard coordinate systems (starting with WGS84 latitude/longitude).
- Remain simple enough to implement natively or generate cleanly across popular programming languages.

## 2. Geometry

### 2.1 Top-Level Faces (Depth 0)

The sphere is partitioned into **8 spherical triangles** corresponding to the faces of an octahedron:

- **4 northern hemisphere faces**
- **4 southern hemisphere faces**

Exact vertex alignment (e.g., prime meridian / equator orientation) and face identifiers are **TBD**.

### 2.2 Recursive Subdivision

Each spherical triangle subdivides into **16 sub-triangles** at the next depth level.

Subdivision scheme (e.g., 4×4 barycentric / geodesic split, orientation of inverted sub-triangles, and boundary tie-breaking rules) is **TBD**.

## 3. Encoding Format

- Root face identifier: **TBD**
- Subdivision digits: base-16 hexadecimal (`0`–`9`, `a`–`f` / case-insensitivity rules **TBD**)
- Optional separator / formatting / checksum: **TBD**

## 4. Coordinate Conversions

- Reference ellipsoid/sphere model (WGS84 vs. unit sphere): **TBD**
- `encode(lat, lon, depth) -> code`
- `decode(code) -> (lat, lon)` (center/centroid definition **TBD**)
- Bounds / polygon vertices of a zone: **TBD**

## 5. Test Vectors

Shared, language-agnostic test vectors live in `test-vectors/`. Every implementation under `implementations/` should validate against the same canonical vectors.
