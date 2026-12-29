# Hexzone: التطبيق المرجعي في Python

تطبيق مرجعي بدون تبعيات (مكتبة Python القياسية فقط) لـ [مواصفات Hexzone](../../../SPEC.md).

يتطلب Python 3.10+.

## الاستخدام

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

## الواجهة البرمجية العامة

- **تحويلات الإحداثيات:** `from_lat_lon` (`encode`)، `to_lat_lon` (`decode`)، `from_xyz`، `to_xyz`
- **الهندسة والعرض:** `bounds`، `bounds_xyz`، `boundary`، `boundary_xyz`
- **الهرمية والتجاور:** `parent`، `children`، `edge_neighbors`، `vertex_neighbors`، `all_neighbors`
- **أدوات الرموز وFR-12:** `normalize`، `is_valid`، `format`، `to_uri`، `to_int`، `from_int`

## ملاحظات الدقة

- **الحتمية عبر اللغات:** مضمونة للدقة `p = 1..16` باستخدام IEEE 754 `float64`.
- **دقة الإحداثيات `p > 16`:** بأفضل جهد (دون حد أعلى صارم). يبلغ السقف العملي لـ `float64` نحو **`~p = 26`** حيث يقترب `1 ULP` من خط الطول من عرض المنطقة.
- **عمليات السلاسل والهرمية:** دون حد أعلى صارم. تستخدم `edge_neighbors` و`vertex_neighbors` و`all_neighbors` تنفيذًا تكراريًا حتى لا تصطدم الدقات العالية بحد الاستدعاء الذاتي في Python.
- **الأعداد الصحيحة المدمجة (`to_int` / `from_int`):** محصورة بصرامة في `p = 1..16` (`uint64`).

## تشغيل الاختبارات

من جذر المستودع (أو باستخدام `just test` داخل `implementations/python/`):

```sh
just python::test
```

إذا لم يكن `python` على المسار `PATH`، مرّر المتغير `PYTHON`:

```sh
PYTHON=/path/to/python just python::test
```
