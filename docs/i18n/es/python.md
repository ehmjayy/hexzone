# Hexzone: Implementación de referencia en Python

Implementación de referencia sin dependencias (solo biblioteca estándar de Python) de la [especificación Hexzone](../../../SPEC.md).

Requiere Python 3.10+.

## Uso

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

## API pública

- **Conversiones de coordenadas:** `from_lat_lon` (`encode`), `to_lat_lon` (`decode`), `from_xyz`, `to_xyz`
- **Geometría y renderizado:** `bounds`, `bounds_xyz`, `boundary`, `boundary_xyz`
- **Jerarquía y adyacencia:** `parent`, `children`, `edge_neighbors`, `vertex_neighbors`, `all_neighbors`
- **Utilidades de código y FR-12:** `normalize`, `is_valid`, `format`, `to_uri`, `to_int`, `from_int`

## Notas de precisión

- **Determinismo entre lenguajes:** Garantizado para precisión `p = 1..16` con IEEE 754 `float64`.
- **Precisión de coordenadas `p > 16`:** Mejor esfuerzo (sin límite superior estricto). Alrededor de **`~p = 26`** es el techo práctico de `float64`, donde `1 ULP` de longitud se acerca al ancho de la zona.
- **Operaciones de cadenas y jerarquía:** Sin límite superior estricto. `edge_neighbors`, `vertex_neighbors` y `all_neighbors` usan una implementación iterativa para que las altas precisiones no alcancen el límite de recursión de Python.
- **Enteros compactos (`to_int` / `from_int`):** Estrictamente `p = 1..16` (`uint64`).

## Ejecutar las pruebas

Desde la raíz del repositorio (o usando `just test` dentro de `implementations/python/`):

```sh
just python::test
```

Si `python` no está en `PATH`, define la variable `PYTHON`:

```sh
PYTHON=/path/to/python just python::test
```
