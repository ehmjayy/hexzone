# Hexzone: Python Reference Implementation

Zero-dependency (Python standard library only) reference implementation of the [Hexzone specification](https://github.com/ehmjayy/hexzone/blob/main/SPEC.md).

Requires Python 3.10+.

## Installation

Install from [PyPI](https://pypi.org/project/hexzone/):

```sh
pip install hexzone
```

## Usage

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

# Hierarchy & neighbors (iterative, no recursion limit)
p = hexzone.parent(code)
kids = hexzone.children(code)            # 16-tuple in 0..f order
w, e, b = hexzone.edge_neighbors(code)
verts = hexzone.vertex_neighbors(code)   # 3, 7, or 9 sorted codes
all_n = hexzone.all_neighbors(code)      # 6, 10, or 12 sorted codes

# Compact uint64 packing (FR-12, precision 1..16 only)
zone_id = hexzone.to_int(code)
assert hexzone.from_int(zone_id) == code
```

## Public API

- **Coordinate conversions:** `from_lat_lon` (`encode`), `to_lat_lon` (`decode`), `from_xyz`, `to_xyz`
- **Geometry & rendering:** `bounds`, `bounds_xyz`, `boundary`, `boundary_xyz`
- **Hierarchy & adjacency:** `parent`, `children`, `edge_neighbors`, `vertex_neighbors`, `all_neighbors`
- **Code utilities & FR-12:** `normalize`, `is_valid`, `format`, `to_uri`, `to_int`, `from_int`

## Precision Notes

- **Cross-language determinism:** Guaranteed for precision `p = 1..16` with IEEE 754 `float64`.
- **Coordinate precision `p > 16`:** Best-effort (no hard upper cap). Around **`~p = 26`** is the practical `float64` ceiling where `1 ULP` of longitude approaches zone width.
- **String / hierarchy operations:** No hard upper cap. `edge_neighbors`, `vertex_neighbors`, and `all_neighbors` use an iterative implementation so high precisions do not hit Python's recursion limit.
- **Compact integers (`to_int` / `from_int`):** Strictly `p = 1..16` (`uint64`).

## Running Tests

From `implementations/python/` using [`justfile`](https://github.com/ehmjayy/hexzone/blob/main/implementations/python/justfile) (or from the repository root with `just python::test`):

```sh
just test
```

If `python` is not on your `PATH`, set `PYTHON`:

```sh
PYTHON=/path/to/python just test
```
