# Hexzone Rust SDK

Zero-dependency Rust implementation of the [Hexzone specification](https://github.com/ehmjayy/hexzone/blob/main/SPEC.md) (`v1.0.0`), published on [crates.io](https://crates.io/crates/hexzone).

- Pure Rust using only the Rust standard library (`std`-only), with `#![forbid(unsafe_code)]` and zero runtime or dev dependencies.
- Native IEEE 754 `f64` math with non-negative zero normalization on outputs.
- Exact `u64` compact integer packing (`to_int` / `from_int`) for precisions `1..=16`.
- Iterative `neighbor()` traversal so arbitrary-length codes do not overflow the stack.
- Explicit typed `Result<T, HexzoneError>` error handling for all validation failures.
- Exposes `SPEC_VERSION` matching the implemented spec version.

## Quick Start

Add `hexzone` from [crates.io](https://crates.io/crates/hexzone) to your `Cargo.toml` (or run `cargo add hexzone`):

```toml
[dependencies]
hexzone = "1.0"
```

Example usage:

```rust
fn main() -> Result<(), hexzone::HexzoneError> {
    let code = hexzone::from_lat_lon(37.7749, -122.4194, 12)?;
    let (lat, lon) = hexzone::to_lat_lon(&code)?;
    let pretty = hexzone::format(&code)?;
    let uri = hexzone::to_uri(&code)?;

    let (x, y, z) = hexzone::to_xyz(&code)?;
    assert_eq!(hexzone::from_xyz(x, y, z, 12)?, code);

    let corners = hexzone::bounds(&code)?;
    let ring = hexzone::boundary(&code, 4)?;

    let parent = hexzone::parent(&code)?;
    let kids = hexzone::children(&code)?;
    let [west, east, base] = hexzone::edge_neighbors(&code)?;
    let verts = hexzone::vertex_neighbors(&code)?;
    let all = hexzone::all_neighbors(&code)?;

    let zone_id = hexzone::to_int(&code)?;
    assert_eq!(hexzone::from_int(zone_id)?, code);

    println!("{pretty} ({uri}) -> ({lat}, {lon}), corners={}", corners.len());
    println!(
        "ring={}, parent={parent:?}, kids={}, edges=[{west}, {east}, {base}], verts={}, all={}",
        ring.len(),
        kids.len(),
        verts.len(),
        all.len()
    );
    Ok(())
}
```

## API Reference

All code-accepting functions normalize and validate input per `SPEC.md` §3 (optional leading ASCII spaces, optional single `hexzone:` URI prefix or closed-set Unicode triangle symbol, ASCII space and hyphen stripping, strict ASCII `^[1-8][0-9a-fA-F]*$`).

| Function | Description |
| --- | --- |
| `SPEC_VERSION` | Constant string matching the implemented spec version (`"1.0.0-rc.1"`) |
| `from_lat_lon(lat, lon, precision)` / `encode` | Encodes spherical degrees to a canonical code (`precision >= 1`) |
| `to_lat_lon(code)` / `decode` | Decodes centroid to `(lat, lon)` with `lon` in `[-180, 180)` |
| `from_xyz(x, y, z, precision)` | Encodes a nonzero finite 3D vector to a canonical code |
| `to_xyz(code)` | Decodes centroid to a unit-sphere `(x, y, z)` vector |
| `bounds(code)` | 3 corner vertices `(lat, lon)` unclosed, CCW, apex first, `lon` in `[-180, 180]` |
| `bounds_xyz(code)` | Same 3 corner vertices as unit-sphere `(x, y, z)` vectors |
| `boundary(code, segments_per_edge)` | `3 * segments_per_edge` unclosed `(lat, lon)` vertices sampled in `(u, v)` space |
| `boundary_xyz(code, segments_per_edge)` | Same sampled boundary as unit-sphere `(x, y, z)` vectors |
| `parent(code)` | Returns `Ok(None)` at precision 1, otherwise `Ok(Some(parent))` |
| `children(code)` | Fixed `[String; 16]` in ascending `0..=f` order |
| `edge_neighbors(code)` | Fixed `[String; 3]` in local `[west, east, base]` order |
| `vertex_neighbors(code)` | Lexicographically sorted vertex-only neighbors (3, 7, or 9) |
| `all_neighbors(code)` | Lexicographically sorted union of edge and vertex neighbors (6, 10, or 12) |
| `normalize(code)` | Validates and returns canonical lowercase code |
| `is_valid(code)` | Returns `true` iff `normalize(code)` succeeds |
| `format(code)` | Display form using `△` (`U+25B3`) and `5-5-2` grouping, then `-4` chunks |
| `to_uri(code)` | Canonical `hexzone:<canonical>` URI string |
| `to_int(code)` | Lossless `u64` identifier for precisions `1..=16` |
| `from_int(value)` | Decodes `u64` identifier (rejects `0` and top hex nibbles `9..=f`) |

## Verification

Run Rust checks standalone from `implementations/rust/` via [`justfile`](https://github.com/ehmjayy/hexzone/blob/main/implementations/rust/justfile), or from the repo root using `just rust::<recipe>`:

```sh
# Standalone (from implementations/rust/)
just check            # Formatting, Clippy, tests, docs, and packaging list
just test             # Unit, property, and canonical vector tests
just clippy           # Clippy lints with warnings denied
just fmt-check        # Check rustfmt formatting
just doc              # Build API docs with warnings denied
just build            # Build the crate
just pack-dry         # List files included in the .crate archive

# From repository root
just rust::check
just rust::test
```

`tests/vectors.rs` validates all five canonical vector files in `test-vectors/` (`coordinates.json`, `geometry.json`, `neighbors.json`, `codec.json`, and `invalid.json`) within `SPEC.md` §5 tolerances using a zero-dependency JSON parser in `tests/support/mod.rs`. `tests/properties.rs` covers outward CCW normals, `u64` boundary round-trips, neighbor symmetry, and deep iterative traversal.

## Versioning

This crate is versioned independently as `rust-vX.Y.Z` via `release-please`. See [VERSIONING.md](https://github.com/ehmjayy/hexzone/blob/main/VERSIONING.md) for SemVer and release-channel rules.
