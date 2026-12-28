# Hexzone

A layered base-16 (hexadecimal) coordinate system built on a spherical octahedron, focused on Earth (WGS84) and usable on any globe or sphere.

- **Top level (precision 1):** 8 spherical triangles (4 northern hemisphere, 4 southern hemisphere).
- **Subdivision:** Each spherical triangle divides into 16 sub-triangles per level of precision.
- **Progressive precision:** Appending hexadecimal characters refines the zone and increases accuracy.

## Repository Layout

```text
hexzone/
├── README.md               # Project overview, quick start, and verification
├── REQUIREMENTS.md         # Functional/non-functional requirements and decisions log
├── SPEC.md                 # Formal v0.1.1 specification (geometry, encoding, conversions) <!-- x-release-please-version -->
├── VERSIONING.md           # Independent versioning, SemVer rules, and release channels
├── LICENSE                 # Apache License 2.0
├── docs/
│   ├── COMPARISONS.md      # Prior art (HTM, QTM, S2, H3, etc.) and scale estimates
│   └── CONCEPTS.md         # Illustrative diagrams and conceptual examples
├── test-vectors/           # Shared canonical JSON test vectors (schema 1.0)
├── apps/
│   ├── edge/               # Cloudflare Worker proxy for optional satellite tiles
│   └── web/                # Interactive globe/map explorer, docs, and resources site
└── implementations/
    ├── python/             # Zero-dependency Python 3.10+ reference implementation
    └── ts/                 # Zero-dependency, browser-safe TypeScript SDK
```

## Status

**Spec `v0.1.1` <!-- x-release-please-version -->, Python reference, TypeScript SDK, and interactive explorer complete.** *(Reserving `spec-v1.0.0` until stability is proven across additional independent implementations. See [VERSIONING.md](VERSIONING.md).)*

| Implementation | Package Version | Spec Version | Status |
| --- | --- | --- | --- |
| [Python (`hexzone`)](implementations/python/README.md) | `0.1.0` | `0.1.0` | Reference (39/39 `unittest` tests) |
| [TypeScript (`hexzone`)](implementations/ts/README.md) | `0.1.0` | `0.1.0` | Active (browser-safe, Node & bundler ready) |

- All 11 v1 design decisions are resolved in [REQUIREMENTS.md](REQUIREMENTS.md) and codified in [SPEC.md](SPEC.md).
- Canonical language-agnostic test vectors live in [test-vectors/](test-vectors/README.md).
- Independent cross-language verification (`node test-vectors/verify.mjs`, Node.js `v26.15.1`) passes **3672/3672** checks (0 failed, max deltas `7.105e-15°` lat, `0.000e+0°` lon, `1.110e-16` `xyz`).
- Licensed under the [Apache License 2.0](LICENSE).

## Quick Start (Python 3.10+)

From `implementations/python/` (see [implementations/python/README.md](implementations/python/README.md) for the full API reference and precision notes):

```python
import hexzone

code = hexzone.from_lat_lon(37.7749, -122.4194, 12)
lat, lon = hexzone.to_lat_lon(code)
pretty = hexzone.format(code)            # △ + 5-5-2 grouping, then -4 chunks
uri = hexzone.to_uri(code)               # hexzone:<canonical>

# 3D unit-sphere Cartesian API
x, y, z = hexzone.to_xyz(code)
assert hexzone.from_xyz(x, y, z, 12) == code

# Outward CCW zone geometry
corners = hexzone.bounds(code)           # 3-tuple of (lat, lon)
ring = hexzone.boundary(code, segments_per_edge=4)

# Hierarchy & neighbors
p = hexzone.parent(code)
kids = hexzone.children(code)            # 16-tuple in 0..f order
w, e, b = hexzone.edge_neighbors(code)
verts = hexzone.vertex_neighbors(code)   # 3, 7, or 9 sorted codes
all_n = hexzone.all_neighbors(code)      # 6, 10, or 12 sorted codes

# Compact uint64 packing (FR-12, precision 1..16 only)
zone_id = hexzone.to_int(code)
assert hexzone.from_int(zone_id) == code
```

## Verification

- **Python reference suite** (run from `implementations/python/`, verified 39/39 passing, including all canonical `test-vectors/`):

  ```sh
  python -m unittest discover -s tests -v
  ```

- **Cross-language verification (Phase 3)** (run from repository root, verified **3672/3672** passing, 0 failed on Node.js `v26.15.1`, with max deltas `7.105e-15°` lat vs `1e-12°` tol, `0.000e+0°` lon bit-for-bit, `1.110e-16` `xyz` vs `1e-14` tol):

  ```sh
  node test-vectors/verify.mjs
  ```

See [test-vectors/README.md](test-vectors/README.md) for vector schema details, JSON portability rules, and cross-language tolerances.
