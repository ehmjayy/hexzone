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
├── SPEC.md                 # Formal v1.0.0-rc.1 specification (geometry, encoding, conversions) <!-- x-release-please-version -->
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
    ├── go/                 # Zero-dependency Go implementation (stdlib only)
    ├── kotlin/             # Zero-dependency Kotlin (JVM) SDK with Java interop
    ├── python/             # Zero-dependency Python 3.10+ reference implementation
    ├── rust/               # Zero-dependency Rust implementation
    └── ts/                 # Zero-dependency, browser-safe TypeScript SDK
```

## Status

**Spec `v1.0.0-rc.1` <!-- x-release-please-version -->, 5 zero-dependency SDKs (Python, TypeScript, Rust, Go, Kotlin), and interactive explorer complete.** *(Reserving `spec-v1.0.0` until the release-candidate soak period completes. See [VERSIONING.md](VERSIONING.md).)*

| Implementation | Package Version | Spec Version | Status |
| --- | --- | --- | --- |
| [Python (`hexzone`)](implementations/python/README.md) | `1.0.0rc1` | `1.0.0-rc.1` | Reference (PEP 440 RC) |
| [TypeScript (`hexzone`)](implementations/ts/README.md) | `1.0.0-rc.1` | `1.0.0-rc.1` | Active (browser-safe, Node & bundler ready) |
| [Rust (`hexzone`)](implementations/rust/README.md) | `1.0.0-rc.1` | `1.0.0-rc.1` | Active (zero-dependency, iterative `neighbor()`, `u64` packing) |
| [Go (`hexzone`)](implementations/go/README.md) | `1.0.0-rc.1` | `1.0.0-rc.1` | Active (stdlib only, iterative neighbor traversal) |
| [Kotlin (`hexzone-kotlin`)](implementations/kotlin/README.md) | `1.0.0-rc.1` | `1.0.0-rc.1` | Active (JVM 17+, Gradle, Java interop) |

- All 11 v1 design decisions are resolved in [REQUIREMENTS.md](REQUIREMENTS.md) and codified in [SPEC.md](SPEC.md).
- Canonical language-agnostic test vectors live in [test-vectors/](test-vectors/README.md).
- Independent cross-language verification (`just vectors::verify`, Node.js `v26.15.1`) passes **7354/7354** checks (0 failed, max deltas `7.105e-15°` lat, `0.000e+0°` lon, `1.110e-16` `xyz`).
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

## Verification & Commands (`justfile`)

All frequently used development, testing, build, CI/CD, and maintenance commands MUST go through `just`. Domain-specific recipes live in per-domain `justfile`s (`implementations/python/justfile`, `implementations/rust/justfile`, `implementations/ts/justfile`, `implementations/go/justfile`, `implementations/kotlin/justfile`, `test-vectors/justfile`, `apps/web/justfile`, `apps/edge/justfile`) and are imported by the thin root [`justfile`](justfile) via `mod`. Run `just` (or `just --list --list-submodules`) to see every module and recipe.

```sh
just check                 # Run all tests, typechecks, and canonical vector verification
just python::test          # Python reference suite (39/39 unittest tests)
just rust::check           # Format, Clippy, test, doc, and package checks for the Rust SDK
just ts::build ts::test    # Build and test the TypeScript SDK
just go::vet go::test      # Vet and test the Go SDK
just kotlin::check         # Build and test the Kotlin (JVM) SDK
just vectors::verify       # Cross-language verification (7354/7354 checks on Node.js)
just web::dev              # Start the interactive explorer dev server
just web::build            # Build the static explorer and docs site
just edge::test            # Run Edge Worker tests
just clean                 # Remove build and artifact outputs across all domains
```

You can also run recipes standalone inside any domain directory (for example `cd test-vectors && just verify` or `cd apps/web && just dev`).

If `python` is not on your `PATH`, pass `PYTHON=/path/to/python` when running Python or vector-generation recipes (for example `PYTHON=/path/to/python just python::test`).

See [test-vectors/README.md](test-vectors/README.md) for vector schema details, JSON portability rules, and cross-language tolerances.
