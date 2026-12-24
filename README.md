# Hexzone

A layered base-16 (hexadecimal) geographical coordinate system built on a spherical octahedron.

- **Top level (depth 0):** 8 spherical triangles (4 northern hemisphere, 4 southern hemisphere).
- **Subdivision:** Each spherical triangle divides into 16 sub-triangles per level of depth.
- **Progressive precision:** Appending hexadecimal characters refines the zone and increases accuracy.

## Repository Layout

```text
hexzone/
├── SPEC.md                 # Formal specification (geometry, encoding, conversions)
├── test-vectors/           # Shared canonical test cases (lat/lon <-> hexzone)
└── implementations/
    └── python/             # Reference Python implementation
```

## Status

Early design stage. See [SPEC.md](SPEC.md) for the draft specification and open design decisions.
