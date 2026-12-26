# Hexzone

A layered base-16 (hexadecimal) coordinate system built on a spherical octahedron — focused on Earth (WGS84), and usable on any globe or sphere.

- **Top level (precision 1):** 8 spherical triangles (4 northern hemisphere, 4 southern hemisphere).
- **Subdivision:** Each spherical triangle divides into 16 sub-triangles per level of precision.
- **Progressive precision:** Appending hexadecimal characters refines the zone and increases accuracy.

## Repository Layout

```text
hexzone/
├── README.md               # Project overview, quick start, and verification
├── REQUIREMENTS.md         # Functional/non-functional requirements and decisions log
├── SPEC.md                 # Formal v0.1.0 specification (geometry, encoding, conversions)
├── docs/
│   ├── COMPARISONS.md      # Prior art (HTM, QTM, S2, H3, etc.) and scale estimates
│   └── CONCEPTS.md         # Illustrative diagrams and conceptual examples
├── test-vectors/           # Shared canonical JSON test vectors (schema 1.0)
└── implementations/
    └── python/             # Zero-dependency Python 3.10+ reference implementation
```

## Status

**v0.1.0 specification and Python reference implementation complete.** *(Reserving `v1.0.0` until stability is proven.)*

- All 11 v1 design decisions are resolved in [REQUIREMENTS.md](REQUIREMENTS.md) and codified in [SPEC.md](SPEC.md).
- Canonical language-agnostic test vectors live in [test-vectors/](test-vectors/README.md).
- The zero-dependency Python 3.10+ reference implementation in [implementations/python/](implementations/python/README.md) passes 39/39 stdlib `unittest` tests, including all canonical `test-vectors/`.
- Independent cross-language verification (`node test-vectors/verify.mjs`, Node.js `v26.15.1`) passes **3672/3672** checks (0 failed; max deltas `7.105e-15°` lat, `0.000e+0°` lon, `1.110e-16` `xyz`).

## Quick Start (Python 3.10+)

From `implementations/python/` (see [implementations/python/README.md](implementations/python/README.md) for the full API reference and precision notes):

```python
import hexzone

code = hexzone.from_lat_lon(37.7749, -122.4194, 12)
lat, lon = hexzone.to_lat_lon(code)
pretty = hexzone.format(code)            # 5-5-2 grouping, then -4 chunks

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

- **Python reference suite** (run from `implementations/python/`; verified 39/39 passing, including all canonical `test-vectors/`):

  ```sh
  python -m unittest discover -s tests -v
  ```

- **Cross-language verification (Phase 3)** (run from repository root; verified **3672/3672** passing, 0 failed on Node.js `v26.15.1` — max deltas `7.105e-15°` lat vs `1e-12°` tol, `0.000e+0°` lon bit-for-bit, `1.110e-16` `xyz` vs `1e-14` tol):

  ```sh
  node test-vectors/verify.mjs
  ```

See [test-vectors/README.md](test-vectors/README.md) for vector schema details, JSON portability rules, and cross-language tolerances.
