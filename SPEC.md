# Hexzone Specification (v1.0.0-rc.1) <!-- x-release-please-version -->

| Field | Value |
| --- | --- |
| **Version** | v1.0.0-rc.1 <!-- x-release-please-version --> |
| **Date** | 2026-12-29 |
| **Status** | Pre-1.0 freeze candidate (normative core hardened for `v1.0.0`) |
| **License** | Apache License 2.0 (copyright and patent grant per `LICENSE`) |

> **Status (non-normative):** v1.0.0-rc.1 <!-- x-release-please-version -->: all 11 v1 design decisions from [REQUIREMENTS.md](REQUIREMENTS.md) are resolved and reflected here. Implemented across 5 independent SDKs ([Python](implementations/python/README.md), [TypeScript](implementations/ts/README.md), [Rust](implementations/rust/README.md), [Go](implementations/go/README.md), and [Kotlin](implementations/kotlin/README.md)) with canonical test vectors in [test-vectors/](test-vectors/README.md). See [VERSIONING.md](VERSIONING.md) for SemVer and release-channel rules (`v1.0.0` is reserved until stability is proven across all 5 implementations after a release-candidate soak period).

*Copyright and Patent Notice:* This specification and the accompanying Hexzone reference artifacts are licensed under the Apache License, Version 2.0 (`LICENSE`). Use, reproduction, and distribution are subject to the copyright, patent grant, and warranty terms of that license.

## 1. Overview

Hexzone is a hierarchical, base-16 spherical zoning system (focused on Earth, applicable to any globe) designed to:

- Represent any point on a sphere or globe as a compact, prefix-hierarchical code.
- Increase spatial accuracy monotonically as hexadecimal characters are appended.
- Support fast mathematical conversion to and from standard coordinate systems (starting with latitude/longitude and unit-sphere Cartesian vectors).
- Remain simple enough to implement natively or generate cleanly across popular programming languages.

### 1.1 Conventions & Normative Language

The key words MUST, MUST NOT, REQUIRED, SHALL, SHALL NOT, SHOULD, SHOULD NOT, RECOMMENDED, NOT RECOMMENDED, MAY, and OPTIONAL in this document are to be interpreted as described in BCP 14 (RFC 2119, RFC 8174) when, and only when, they appear in all capitals, as shown here.

Text labeled *Note (non-normative)*, the Status banner, rationale explanations, and illustrative examples are informative only. All floating-point rules assume IEEE 754 binary64 (`float64`) semantics unless stated otherwise.

### 1.2 Terminology

- **Octant:** One of the 8 top-level spherical triangles forming the axis-aligned octahedron (`1–4` northern hemisphere, `5–8` southern hemisphere).
- **Zone:** A spherical triangle at any precision level represented by a Hexzone code (an octant at `p = 1`, or a recursively subdivided sub-triangle for `p >= 2`).
- **Precision (`p`):** Total count of hexadecimal digits in a canonical Hexzone code (`p >= 1`), representing `p - 1` subdivision steps below the octant.
- **Canonical code:** An unformatted lowercase ASCII string matching `^[1-8][0-9a-f]*$`.
- **Local frame:** A zone's triangular coordinate space `(u, v)` with `u >= 0`, `v >= 0`, `u + v <= 1`, apex at `(0, 0)`, west edge `u = 0`, east edge `v = 0`, and base `u + v = 1`.
- **Parity:** A zone's spherical orientation (`0` when north-pointing, `1` when south-pointing).
- **Centroid:** The deterministic representative point of a zone, decoded bottom-up from local `(u, v) = (1/3, 1/3)` through the inverse octant projection.

## 2. Geometry

### 2.1 Top-Level Octants (Precision 1)

The sphere is partitioned into **8 spherical-triangle octants** corresponding to an axis-aligned octahedron:

- **4 northern hemisphere octants**
- **4 southern hemisphere octants**

Vertices lie at the poles (`±90°` latitude) and on the equator at `0°`, `90°E`, `180°`, and `90°W`. In right-handed unit-sphere Cartesian coordinates (`+x` at `(0°, 0°)`, `+y` at `(0°, 90°E)`, `+z` at `+90°N`), each octant corresponds directly to one `(±x, ±y, ±z)` sign combination.

Octant identifiers are single digits **`1–8`**, ordered west-to-east from `−180°`:

- **Northern Hemisphere (`1–4`):** `1` `[−180°, −90°)`, `2` `[−90°, 0°)`, `3` `[0°, 90°)`, `4` `[90°, 180°)`
- **Southern Hemisphere (`5–8`):** `5` `[−180°, −90°)`, `6` `[−90°, 0°)`, `7` `[0°, 90°)`, `8` `[90°, 180°)`

*Note (non-normative):* Using `1–8` avoids leading zeros and makes `int(code, 16)` a lossless, self-delimiting `uint64` ID for precisions `1–16`.

### 2.2 Recursive Subdivision

Each octant is projected onto a flat triangle via a **closed-form equal-area octant projection** (Collignon triangular baseline: `s = sqrt(1 - |z|)`, `t ∈ [0, 1)` running west-to-east across the octant's `90°` span, `u = s * t`, `v = s * (1 - t)`), then subdivided into a uniform **4×4 grid of 16 sub-triangles** per precision level (ordering and boundary clamping in §2.3).

To preserve binary-exact degree boundaries and avoid `float64` catastrophic cancellation or overflow/underflow near the poles, equator, and antimeridian, implementations use the following algebraically equivalent forms:

- **Forward (`from_lat_lon`):** After validating `lat ∈ [−90, 90]`, `lon ∈ [−180, 180]`, normalizing `lon == +180.0` to `−180.0`, and short-circuiting poles (`|lat| == 90.0` → `"1" + "0"*(p-1)` for `+90°`, `"5" + "0"*(p-1)` for `−90°`):
  - Select quadrant `q` with exact degree threshold comparisons (do **not** compute `floor((lon + 180.0) / 90.0)`):
    - `lon < -90.0`: `q = 0`, `lon_min = -180.0` *(octants `1` / `5`, `[−180°, −90°)`)*
    - `lon < 0.0`: `q = 1`, `lon_min = -90.0` *(octants `2` / `6`, `[−90°, 0°)`)*
    - `lon < 90.0`: `q = 2`, `lon_min = 0.0` *(octants `3` / `7`, `[0°, 90°)`)*
    - else: `q = 3`, `lon_min = 90.0` *(octants `4` / `8`, `[90°, 180°)`)*
  - `octant = (5 if lat < 0 else 1) + q`
  - `t = (lon - lon_min) / 90.0` *(computed in degrees so dyadic boundaries like `−168.75° → t = 0.125` stay exact)*
  - `s = sqrt(2.0) * sin((90.0 - |lat|) * (π / 360.0))` *(subtracting in degrees first is exact near `±90°`)*
  - `u = s * t`, `v = s * (1.0 - t)`
  - *Rationale (non-normative):* Adding `180.0` in `floor((lon + 180.0) / 90.0)` rounds the nearest `float64` just below `0.0°` or `90.0°` up to the next quadrant boundary (for example, `nextafter(0.0, -1.0) + 180.0 == 180.0`), which produces `lon - lon_min < 0` and negative hex digit indices. Direct threshold comparisons keep `lon >= lon_min` and `t ∈ [0, 1)` exact across all finite inputs.
- **Forward (`from_xyz`):** After rejecting non-finite components and `(0, 0, 0)`, and short-circuiting poles (`x == 0.0 and y == 0.0` → `"1" + "0"*(p-1)` if `z > 0`, `"5" + "0"*(p-1)` if `z < 0`):
  - Select quadrant `q` and local `t ∈ [0, 1)` directly from `(x, y)` (avoiding `atan2(y, x) → ±180°` seam rounding across octants):
    - `x < 0 and y <= 0`: `q = 0`, `t = atan2(|y|, |x|) / (π / 2.0)` *(octants `1` / `5`, `[−180°, −90°)`)*
    - `x >= 0 and y < 0`: `q = 1`, `t = atan2(|x|, |y|) / (π / 2.0)` *(octants `2` / `6`, `[−90°, 0°)`)*
    - `x > 0 and y >= 0`: `q = 2`, `t = atan2(|y|, |x|) / (π / 2.0)` *(octants `3` / `7`, `[0°, 90°)`)*
    - `x <= 0 and y > 0`: `q = 3`, `t = atan2(|x|, |y|) / (π / 2.0)` *(octants `4` / `8`, `[90°, 180°)`)*
  - `octant = (5 if z < 0 else 1) + q`
  - Prescale by the largest component magnitude before calling `hypot` so large finite vectors (near `DBL_MAX`) never overflow to `Infinity`/`NaN` and subnormal vectors preserve full precision:
    - `m = max(|x|, |y|, |z|)` *(strictly positive and finite after validation)*
    - `x' = x / m`, `y' = y / m`, `z' = z / m`
    - `r_xy = hypot(x', y')`, `norm = hypot(r_xy, z')`
    - `s = (r_xy / norm) / sqrt(1.0 + (|z'| / norm))`
  - `u = s * t`, `v = s * (1.0 - t)`
  - *Note (non-normative):* Dividing by positive `m` leaves all component signs and exact zeros unchanged, so the pole short-circuit and quadrant selection remain exact regardless of vector scale.
- **Inverse (`to_lat_lon`, `to_xyz`, `bounds*`, `boundary*`):** From octant-space `(u, v)`, let `south = (octant >= 5)`, `q = (octant - 5) if south else (octant - 1)`, `lon_min = −180.0 + 90.0 * q`, and `s = min(1.0, u + v)`:
  - If `s == 0.0` (pole vertex in `bounds*` / `boundary*`): return `(−90.0 if south else 90.0, 0.0)` or `(0.0, 0.0, −1.0 if south else +1.0)`.
  - `z_abs = 1.0 - s * s`, `r = s * sqrt(2.0 - s * s)`, `lon_deg = lon_min + 90.0 * (u / s)`
  - For `(lat, lon)`: `lat_abs = atan2(z_abs, r) * (180.0 / π)` *(matches `90° − deg(2 * asin(s / sqrt(2)))` near the poles while yielding exact `0.0°` on the equator `s = 1.0`)*, and `lat = (−lat_abs if south else lat_abs) + 0.0` *(avoiding `−0.0` on the equator)*.
  - For `(x, y, z)`: `lon_rad = lon_deg * (π / 180.0)`, return `(r * cos(lon_rad) + 0.0, r * sin(lon_rad) + 0.0, (−z_abs if south else z_abs) + 0.0)`.

### 2.3 Sub-Triangle Ordering

**Local frame.** Every zone has local coordinates `(u, v)` with `u >= 0`, `v >= 0`, `u + v <= 1`:

- Apex at `(0, 0)` (the pole, for an octant)
- West edge `u = 0`, east edge `v = 0`
- Base `u + v = 1` (the equator, for an octant)

Northern and southern octants share this frame, with the apex at their own pole and `t` increasing eastward in both. In an unfolded map, a southern octant is the vertical mirror of the northern octant above it.

**Digit layout: row-major `digit = r² + c`.** Rows `r = 0..3` run from apex to base. Row `r` holds `2r + 1` sub-triangles, with columns `c = 0..2r` running **west to east**. Even `c` is upright (apex-pointing) and odd `c` is inverted:

```text
row 0:  0
row 1:  1 2 3
row 2:  4 5 6 7 8
row 3:  9 a b c d e f
```

**Inverted sub-triangles use a vertical mirror.** Entering an inverted sub-triangle mirrors the local frame across its base, so its row `0` sits at the opposite vertex. West-to-east column order is preserved at every level, and no orientation state is carried between levels.

**Encode step (one digit):**

```text
U = 4u;  V = 4v
r = min(3, floor(U + V))
i = min(3, floor(U))
j = min(r - i, floor(V))
if i + j == r:   c = 2i;      (u, v) = (U - i, V - j)            # upright
else:            c = 2i + 1;  (u, v) = (1 - (V - j), 1 - (U - i))  # inverted (i + j == r - 1)
digit = r*r + c
```

**Boundary tie-breaking & floating-point rules (zero epsilon):**

- No magic tolerance constant is used. Comparisons follow exact IEEE 754 `float64` semantics with half-open `[a, b)` intervals.
- **Octants:** `lat >= 0` selects North (`1–4`), `lat < 0` selects South (`5–8`). `lon` maps via half-open `[−180, −90)`, `[−90, 0)`, `[0, 90)`, `[90, 180)`.
- **Poles (independent of `lon`):** `lat == +90°` (or `x == 0, y == 0, z > 0`) maps to `"1" + "0"*(p-1)`. `lat == −90°` (or `x == 0, y == 0, z < 0`) maps to `"5" + "0"*(p-1)`.
- **Base-edge clamping:** `r = min(3, floor(U + V))`, `i = min(3, floor(U))`, and `j = min(r - i, floor(V))` keep `i + j ∈ {r, r - 1}` and `(u, v)` in range on exact `u + v == 1` boundaries (including exact integer vertices like `(2, 2)`).
- **Test vectors:** Prefer binary-exact boundaries (`0.0`, `±90.0`, `−180.0`, `0.25`, `0.5`, `0.75`). Document 1–2 ULP `libm` sensitivity if testing trig-computed boundaries.

**Decode step (apply digits from last to first, starting from the final zone's local point):**

```text
r = floor(sqrt(digit));  c = digit - r*r;  i = c >> 1
if c is even:  j = r - i;      (u, v) = ((i + u) / 4,     (j + v) / 4)
else:          j = r - 1 - i;  (u, v) = ((i + 1 - v) / 4, (j + 1 - u) / 4)
```

**Neighbor quick reference (non-normative summary, normative algorithm and API in §4.2):**

Local edges are `west` (`u = 0`), `east` (`v = 0`), and `base` (`u + v = 1`). Every transition pairs `west ↔ east` or `base ↔ base`:

| Relationship | Rule |
| --- | --- |
| West / east, same parent | `digit − 1` / `digit + 1` (when `0 < c` / `c < 2r`) |
| Across base of upright child (even `c`), same parent | `(r + 1)² + c + 1` (when `r < 3`) |
| Across apex-side edge of inverted child (odd `c`), same parent | `(r − 1)² + c − 1` |
| Across a base edge between parents | **Same digit** (`9↔9`, `b↔b`, `d↔d`, `f↔f`) |
| East edge ↔ west edge between parents (opposite orientation) | `r² + 2r` ↔ `(3 − r)²`: `0↔9`, `3↔4`, `8↔1`, `f↔0` |
| Across an octant meridian (same hemisphere, same orientation) | east `r² + 2r` ↔ west `r²`: `0↔0`, `3↔1`, `8↔4`, `f↔9` |
| Across the equator | Swap octant `n ↔ n + 4`. All remaining digits are identical |

The octant-meridian rule applies when all subdivision digits of `parent` lie on that octant edge (`c == 0` for `west`, `c == 2r` for `east`). Otherwise the opposite-orientation rule applies. Zones touching an octant edge are always upright, so no mirroring occurs along octant boundaries.

## 3. Encoding Format

- **Octant identifier:** `1`–`8` (`1–4` North, `5–8` South, west-to-east from `−180°`).
- **Subdivision digits:** lowercase base-16 hexadecimal (`0`–`9`, `a`–`f`).
- **Canonical format:** unformatted string matching `^[1-8][0-9a-f]*$`, with no `0x` prefix, no separators, and no checksum.
- **Formal grammar (RFC 5234 / RFC 7405 ABNF):** The ABNF below is the primary syntax definition for canonical codes, display grouping, `hexzone:` URIs, and accepted input strings (the regexes and prose in this section summarize the same rules). Note that `%s"hexzone:"` is case-sensitive per RFC 7405 so canonical emitted URIs are strictly lowercase, whereas `"hexzone:"` in `input-code` is case-insensitive per RFC 5234.

```abnf
octant         = %x31-38                            ; ASCII '1'-'8'
hexdig-lower   = %x30-39 / %x61-66                  ; ASCII '0'-'9', 'a'-'f'
hexdig-any     = hexdig-lower / %x41-46             ; plus ASCII 'A'-'F'
sep            = %x20 / %x2D                        ; ASCII space ' ' or hyphen '-'

canonical-code = octant *hexdig-lower
hexzone-uri    = %s"hexzone:" canonical-code        ; strictly lowercase scheme

tri-symbol     = %x25B3 / %x0394 / %x2206 / %x25B2
               / %x25B5 / %x25B4 / %x25BD / %x25BC
               / %x25BF / %x25BE / %x25C1 / %x25C0
               / %x25B7 / %x25B6 / %x25EC / %x27C1

display-code   = %x25B3 display-body                ; U+25B3 '△', no space after
display-body   = octant *4hexdig-lower
               / octant 4hexdig-lower %x2D 1*5hexdig-lower
               / octant 4hexdig-lower %x2D 5hexdig-lower %x2D 1*2hexdig-lower
               / octant 4hexdig-lower %x2D 5hexdig-lower %x2D 2hexdig-lower
                 *( %x2D 4hexdig-lower ) %x2D 1*4hexdig-lower

input-code     = *%x20 [ "hexzone:" / tri-symbol ]
                 *sep octant *( *sep hexdig-any ) *sep
```

- **Input normalization:** *Every* implemented code-accepting function (`to_lat_lon`, `to_xyz`, `bounds`, `bounds_xyz`, `boundary`, `boundary_xyz`, `parent`, `children`, `edge_neighbors`, `vertex_neighbors`, `all_neighbors`, `format`, `normalize`, `to_uri`, `to_int`) MUST run the same normalization step first: optionally strip a single leading prefix (optionally preceded by ASCII spaces `' '`), where that prefix is either the ASCII URI scheme `hexzone:` (case-insensitive per RFC 3986) or one Unicode triangle symbol from the closed set `{△, Δ, ∆, ▲, ▵, ▴, ▽, ▼, ▿, ▾, ◁, ◀, ▷, ▶, ◬, ⟁}` (`U+25B3`, `U+0394`, `U+2206`, `U+25B2`, `U+25B5`, `U+25B4`, `U+25BD`, `U+25BC`, `U+25BF`, `U+25BE`, `U+25C1`, `U+25C0`, `U+25B7`, `U+25B6`, `U+25EC`, `U+27C1`). Then strip ASCII hyphens (`-`) and ASCII spaces (`' '`) anywhere in the remaining text, validate strictly against ASCII `^[1-8][0-9a-fA-F]*$`, and lowercase. All other characters (including `\t`, `\n`, `\r`, `0x`, `_`, dots, slashes, `hexzone://`, duplicate or combined prefixes such as `hexzone:△`, non-triangle ASCII approximations such as `^`, `<`, `>`, or `|>`, other URI schemes such as `hz:` or `geo:`, and other Unicode dashes/whitespace/lookalikes) MUST be rejected. Output codes MUST be canonical lowercase unformatted strings (except `format`, which emits the human-readable triangle + display grouping, and `to_uri`, which prepends `hexzone:`).
  - *Separator edge cases (normative consequence of the grammar above):* Because `*sep` allows ASCII spaces and hyphens anywhere after prefix stripping, inputs such as `"---1a4c---"`, `"hexzone:-1a4c"`, `"hexzone: 1a4c"`, and `"-1a4c"` MUST be accepted and normalize to `"1a4c"`. By contrast, `"-△1a4c"` MUST be rejected because prefix detection checks only optional leading ASCII spaces (`*%x20`), not hyphens, before the single optional `hexzone:` or `tri-symbol` prefix.
- **URI form (optional serialization, required input acceptance):** The canonical URI scheme is `hexzone` (without a `//` authority component, mirroring RFC 5870 `geo:` URIs). `to_uri(code)` normalizes `code` and MUST emit lowercase `hexzone:<canonical>` (e.g., `hexzone:1a4c9e2b70f3`). Hyphenated, spaced, and mixed-case `hexzone:` URIs (e.g., `hexzone:1a4c9-e2b70-f3`) MUST be accepted as valid non-canonical inputs and normalize identically to `hexzone:<canonical>`. Future URI protocol revisions may define optional query parameters or fragments, so decoders conforming to this version of the specification MUST reject any `?`, `#`, `/`, or extra `:` characters until formally specified.
- **Validation predicate:** `is_valid(code)` returns `true` iff `normalize(code)` succeeds (i.e., accepts formatted, triangle-prefixed, and `hexzone:`-prefixed inputs matching the normalization rule above, and returns `false` without raising on empty/separator-only/prefix-only strings, invalid characters, or, in dynamically typed languages, non-string inputs). Callers checking whether a string is already strictly canonical compare `code == normalize(code)`.
- **Display grouping (optional):** `△` (`U+25B3` WHITE UP-POINTING TRIANGLE, with no space after it) followed directly by `5-5-2` grouping for precisions `1–12` (e.g., `△1a4c9-e2b70-f3`), then `-4` chunks beyond 12 characters (e.g., `△1a4c9-e2b70-f3-84d2` at `p = 16`), emitting no trailing hyphens on partial lengths. `△` is the single canonical display symbol. Other triangle glyphs in the closed input set above (and optional spaces after them) are accepted on input only.
- **Compact integer form (optional):** For precisions `1–16` only, `to_int(code)` normalizes `code` (rejecting normalized codes with `len > 16`) and encodes directly as `uint64` (`int(code, 16)`) with no leading zeros, no cross-precision collisions, `parent = id >> 4`, and `precision = ceil(bit_length / 4)`. `from_int(n)` MUST reject booleans, non-integers, `n <= 0`, `n > 2⁶⁴ − 1`, and any integer whose most significant nonzero hex nibble is `9–f`.
  - *Sort-order caveat:* The `uint64` encoding is **precision-major**, not lexicographical or prefix-range ordered (for example, `0x10` at precision 2 sorts after `0x2` at precision 1, even though zone `"10"` is a descendant of `"1"` and not `"2"`). Databases and spatial indexes that need prefix-range queries MUST sort canonical strings, or shift/mask `uint64` values to a common precision before comparing.

### 3.1 URI Scheme Considerations (RFC 7595)

This subsection records the provisional URI scheme template metadata for `hexzone:` following the guidelines of RFC 7595:

- **Scheme name:** `hexzone`
- **Status:** Provisional (unregistered with IANA at this specification version)
- **Applications/protocols that use this scheme:** Spatial indexing libraries, mapping tools, APIs, and documents referencing hierarchical Hexzone spherical zones.
- **Contact / change controller:** Hexzone specification maintainers (`https://github.com/ehmjayy/hexzone`).
- **Scheme syntax:** Conforms to the RFC 3986 `URI` rule (`scheme ":" path-rootless`, with no `//` authority, no query `?`, and no fragment `#` in this version). Canonical form is `hexzone-uri = %s"hexzone:" canonical-code`. Input normalization rules are defined in §3.
- **Encoding considerations:** Canonical `hexzone:` URIs contain only lowercase US-ASCII characters (`h`, `e`, `x`, `z`, `o`, `n`, `e`, `:`, `0`-`9`, `a`-`f`). No percent-encoding is used or accepted in this version.
- **Security considerations:** See §7. In particular, parsers reject `?`, `#`, `/`, extra `:`, control characters, and non-ASCII characters inside the URI body to prevent authority confusion, path traversal, and parameter injection.
- **Comparison and normalization (RFC 3986 §6):** Two `hexzone:` URIs are equivalent if and only if they produce the identical canonical string after applying `normalize()` (§3) and prepending lowercase `hexzone:` (scheme-based normalization with case folding of the scheme and hex digits, plus removal of permitted ASCII spaces and hyphens). No percent-encoding normalization applies.

## 4. Coordinate Conversions

This section defines the language-neutral Reference API Profile built on the geometry (§2) and encoding format (§3). Function and parameter names adapt to each language's casing conventions.

- **Reference sphere/body model and Earth CRS default:** The core geometry operates on a **pure unit sphere** (input `(lat, lon)` treated directly as spherical coordinates). For Earth and bare `hexzone:` URIs without out-of-band CRS negotiation, `(lat, lon)` MUST be interpreted as **WGS84 geodetic coordinates** passed directly to the unit-sphere formulas (~±0.67% area variation, see Appendix A). Non-default celestial bodies or authalic/ellipsoidal adapters MUST NOT emit bare Earth `hexzone:` URIs without external CRS context.
- **Cross-platform `libm` boundary sensitivity:** Exact cross-language code identity holds on canonical test vectors and everywhere away from 1–2 ULP trig-computed cell seams. For arbitrary points whose `sin(...)` or `atan2(...)` evaluation lands within 1–2 ULP of a subdivision boundary, different IEEE 754 `libm` implementations MAY round into adjacent zones.
- **Conceptual error categories:** Conforming implementations SHOULD map invalid inputs to clear, idiomatic errors corresponding to these five categories (specific exception types, `Result` enums, or error values are language-specific):
  1. **Invalid code:** Empty, separator-only, prefix-only, non-ASCII, invalid character, malformed URI, or invalid octant/hex digit in any code-accepting function.
  2. **Invalid coordinate:** Non-finite (`NaN`/`±Infinity`), non-numeric, boolean, `lat ∉ [−90, 90]`, `lon ∉ [−180, 180]`, or zero vector `(0, 0, 0)`.
  3. **Invalid precision:** Non-integer, boolean, `precision < 1`, or above an implementation's documented cap (`>= 16`).
  4. **Invalid segments:** Non-integer, boolean, or `segments_per_edge < 1` (or above an application/SDK resource cap).
  5. **Integer range/format error:** Non-integer, boolean, `n <= 0`, `n > 2⁶⁴ − 1`, leading nonzero nibble `9–f` in `from_int`, or normalized code length `> 16` in `to_int`.
- Naming convention: `from_<system>(...) -> code` and `to_<system>(code) -> ...` (adapted to each language's casing convention), with `encode` / `decode` as aliases for `from_lat_lon` / `to_lat_lon`.
- `from_lat_lon(lat, lon, precision) -> code` *(alias: `encode`)*: `precision` MUST be a positive integer `>= 1` (rejecting `0`, negatives, booleans, and non-integers). Precisions `1–16` MUST be supported with deterministic `float64` results (`12` is the recommended everyday max on Earth). For `p > 16`, `float64` APIs MAY operate best-effort (noting `~p = 26` as the practical `float64` ceiling where `1 ULP` of longitude approaches zone width) or reject with a clear range error if imposing a cap `>= 16`. Rejects non-numbers, booleans, `NaN`/`±Infinity`, `lat ∉ [−90, 90]`, and `lon ∉ [−180, 180]`. Normalizes `lon = +180` to `−180` (`[0, 360)` east longitude is handled via an optional adapter/helper).
- `to_lat_lon(code) -> (lat, lon)` *(alias: `decode`)*: normalizes `code` per §3. Zone centroid decodes bottom-up starting at local `(u, v) = (1/3, 1/3)`, then applies the inverse octant projection. Returns `lat ∈ [−90, 90]`, `lon ∈ [−180, 180)`.
- `from_xyz(x, y, z, precision) -> code`: 3D vector with the same `precision` rules as `from_lat_lon`. Rejects `NaN`/`±Infinity` and zero vector `(0, 0, 0)`. Normalizes any nonzero vector to unit length.
- `to_xyz(code) -> (x, y, z)`: normalizes `code` per §3. Returns the same `(u, v) = (1/3, 1/3)` centroid as a unit-sphere vector.
- `bounds(code) -> ((lat, lon), (lat, lon), (lat, lon))`: fixed 3-tuple of corner vertices, unclosed, CCW viewed from outside, local apex first, `lon ∈ [−180, 180]` (see §4.1).
- `bounds_xyz(code) -> ((x, y, z), (x, y, z), (x, y, z))`: same 3 corners as unit-sphere Cartesian vectors (see §4.1).
- `boundary(code, segments_per_edge=1) -> list[(lat, lon)]`: `3 * segments_per_edge` unclosed vertices sampled linearly in `(u, v)` along each Collignon edge (see §4.1).
- `boundary_xyz(code, segments_per_edge=1) -> list[(x, y, z)]`: same sampled boundary as unit-sphere Cartesian vectors (see §4.1).
- Earth-specific formats, projections, and other spatial grids (e.g., UTM/MGRS, ECEF, Web Mercator, GeoJSON `(lon, lat)`, RA/Dec, Geohash/Plus Codes/S2/H3): out of core scope (convert via `(lat, lon)` or `(x, y, z)`).

### 4.1 Zone Bounds & Boundary Sampling

**API & return shapes.** Corner and sampled-boundary functions are split so statically typed languages can return a fixed 3-tuple for corners without polymorphic return shapes:

- `bounds(code) -> ((lat, lon), (lat, lon), (lat, lon))`
- `bounds_xyz(code) -> ((x, y, z), (x, y, z), (x, y, z))`
- `boundary(code, segments_per_edge=1) -> list[(lat, lon)]`
- `boundary_xyz(code, segments_per_edge=1) -> list[(x, y, z)]`

All four functions MUST normalize and validate `code` per §3. `boundary` and `boundary_xyz` additionally MUST require `segments_per_edge` to be a positive integer (`>= 1`, rejecting `0`, negative values, booleans, and non-integers). Return values are **unclosed** rings (the starting vertex is not repeated at the end). Adapters for formats requiring closed rings (e.g., GeoJSON, WKT) append `vertices[0]`.

**Starting vertex & global winding order.** Every zone at every precision has one unique-latitude vertex (its local apex `(0, 0)`) and two equal-latitude vertices (local `(0, 1)` and `(1, 0)`, connected by a constant-latitude parallel `u + v = const`).

- Start from the local corners `A = (0, 0)`, `W = (0, 1)`, `E = (1, 0)` and apply the bottom-up decode step (§2.3) from the last subdivision digit to the first to obtain octant-space corners.
- Let `inv` be the count of subdivision digits (excluding the leading octant digit) with odd column `c`, and let `south = 1` if `octant >= 5`, else `0`.
  - Each inverted digit reflects the local frame (Jacobian determinant `−1/16`), and southern octants mirror northern octants across the equator.
- Order the vertices **counter-clockwise (CCW) viewed from outside the sphere**, always starting at the **local apex `A`**:
  - `(inv + south) % 2 == 0` (north-pointing): `(v0, v1, v2) = (A, W, E)`: apex (north) → SW → SE.
  - `(inv + south) % 2 == 1` (south-pointing): `(v0, v1, v2) = (A, E, W)`: apex (south) → NE → NW.
- In `bounds_xyz` / `boundary_xyz`, this guarantees outward-facing normals: `((v1 − v0) × (v2 − v0)) · centroid > 0` for every zone at every precision.

**Curved edge sampling (`boundary` / `boundary_xyz`).** Two of every zone's three edges (`u = const` and `v = const`) are Collignon pseudo-meridians that curve in both `(lat, lon)` and 3D (unless `u == 0` or `v == 0` along an octant meridian), while the third (`u + v = const`) is a constant-latitude parallel (a small circle in 3D except on the equator). To match the true zone boundary, sample linearly in octant `(u, v)` space before inverse-projecting:

```text
n = segments_per_edge
for (a, b) in [(v0, v1), (v1, v2), (v2, v0)]:
    emit a
    for k in 1 .. n - 1:
        emit (
            ((n - k) * a.u + k * b.u) / n,
            ((n - k) * a.v + k * b.v) / n,
        )
```

This yields exactly `3 * n` unique vertices in CCW order starting at `v0` (for `n = 1`, it matches `bounds` / `bounds_xyz` identically). Using `((n - k) * a + k * b) / n` preserves symmetry across adjacent zones traversing a shared edge in opposite directions.

**Inverse projection edge cases:**

- **Poles (`s = u + v == 0`):** Only the apex of a pole-touching zone (`10…0`–`80…0`) has `s == 0`. The other two corners have `s = 1 / 4^(p−1) > 0` and well-defined longitudes.
  - `bounds_xyz` / `boundary_xyz`: no singularity. Return exact `(0.0, 0.0, +1.0)` (octants `1–4`) or `(0.0, 0.0, −1.0)` (octants `5–8`). For non-pole points, compute the cylindrical radius as `r = s * sqrt(2.0 − s * s)` rather than `sqrt(1.0 − z * z)` to avoid precision loss near the poles at high precision.
  - `bounds` / `boundary`: return `(90.0, 0.0)` (north pole) or `(−90.0, 0.0)` (south pole) so adjacent polar zones share an identical vertex tuple. *Note (non-normative): 2D planar/GeoJSON adapters rendering in equirectangular or Web Mercator projection should expand the polar apex across `[lon_min, lon_max]` as a 4-vertex quad rather than plotting the raw 3-vertex triangle.*
- **Antimeridian (`±180°`):** Do **not** wrap `+180.0` to `−180.0` in `bounds` or `boundary`. Preserve each octant's closed interval `[lon_min, lon_max]` (`1/5`: `[−180, −90]`, `2/6`: `[−90, 0]`, `3/7`: `[0, 90]`, `4/8`: `[90, 180]`), yielding `lon ∈ [−180, 180]` (closed, unlike `to_lat_lon`'s half-open `[−180, 180)`). Every zone lies strictly within a single octant, never crosses the antimeridian, and is directly valid under GeoJSON (RFC 7946) exterior-ring rules.
- **Floating-point output:** Keep raw IEEE 754 `float64` trig results with no special-case snapping (consistent with §2.3, noting 1–2 ULP `libm` sensitivity on trig-computed coordinates, e.g., `sin(±π)` in `xyz`).

### 4.2 Adjacency, Hierarchy & Code Utilities

All helpers below normalize and validate `code` per §3 and return canonical lowercase unformatted codes (except `format` and `to_uri`). Pure string/hierarchy operations SHOULD impose no hard precision cap, while `to_int` / `from_int` are strictly `1–16` (`uint64`).

- `parent(code) -> code | None`: returns `None` / null / empty option at `p = 1`, otherwise `code[:-1]`.
- `children(code) -> (c0, ..., cf)`: fixed 16-tuple of child codes in ascending `0–f` order.
- `edge_neighbors(code) -> (west, east, base)`: fixed 3-tuple of edge-adjacent neighbors in the zone's local `(u, v)` frame (`0 = west`, `1 = east`, `2 = base`).
- `vertex_neighbors(code) -> tuple[code, ...]`: vertex-only neighbors (sharing exactly one corner, excluding the 3 edge neighbors), **lexicographically sorted**. Count is `3` at `p = 1`, `7` at the 24 octahedral corner-touching zones for `p >= 2` (4 around each pole and equatorial corner), and `9` elsewhere.
- `all_neighbors(code) -> tuple[code, ...]`: union of `edge_neighbors` and `vertex_neighbors`, **lexicographically sorted**. Count is `6` at `p = 1`, `10` at corner-touching zones for `p >= 2`, and `12` elsewhere.
- `normalize(code) -> code`: applies the input normalization and validation rules defined in §3 and returns the canonical lowercase code (or raises an error).
- `is_valid(code) -> bool`: returns `true` iff `normalize(code)` succeeds.
- `format(code) -> str`: normalizes `code`, then joins non-empty slices `[0:5]`, `[5:10]`, `[10:12]`, and `[12 + 4k : 16 + 4k]` (`k >= 0`) with `'-'` and prepends `"△"` (e.g., `"△1a4c9"`, `"△1a4c9-e2b"`, `"△1a4c9-e2b70-f3"`, `"△1a4c9-e2b70-f3-84d2"`).
- `to_uri(code) -> str`: normalizes `code` and returns the canonical URI string `"hexzone:" + canonical` (e.g., `"hexzone:1a4c9e2b70f3"`).
- `to_int(code) -> uint64` / `from_int(n) -> code` *(optional)*: lossless integer packing for precisions `1–16`. `to_int` MUST reject normalized codes longer than 16 chars, and `from_int` MUST reject booleans, non-integers, `n <= 0`, `n > 2⁶⁴ − 1`, and values whose top nonzero hex nibble is `9–f`. Note that integer order is **precision-major** (`0x10 > 0x2`), not hierarchical prefix order (see §3).

**Edge-neighbor algorithm (`edge = 0: west, 1: east, 2: base`):**

```text
neighbor(code, edge):
    oct = int(code[0])
    if len(code) == 1:
        if edge == 0: return str(4 if oct == 1 else 8 if oct == 5 else oct - 1)
        if edge == 1: return str(1 if oct == 4 else 5 if oct == 8 else oct + 1)
        return str(oct + 4 if oct <= 4 else oct - 4)

    d = int(code[-1], 16);  r = floor(sqrt(d));  c = d - r*r
    parent = code[:-1]

    if edge == 0:  # west -> enters neighbor's east
        if c > 0: return parent + hex(d - 1)
        pn = neighbor(parent, 0)
        on_oct_w = all(c_k == 0 for each digit k in parent[1:])
        nr = r if on_oct_w else (3 - r)
        return pn + hex(nr*nr + 2*nr)

    if edge == 1:  # east -> enters neighbor's west
        if c < 2*r: return parent + hex(d + 1)
        pn = neighbor(parent, 1)
        on_oct_e = all(c_k == 2*r_k for each digit k in parent[1:])
        nr = r if on_oct_e else (3 - r)
        return pn + hex(nr*nr)

    # edge == 2: base -> enters neighbor's base
    if c is even:
        if r < 3: return parent + hex((r + 1)*(r + 1) + c + 1)
        return neighbor(parent, 2) + hex(d)
    return parent + hex((r - 1)*(r - 1) + c - 1)
```

**Vertex- and all-neighbor fan walk:**

Because every edge transition pairs `west ↔ east` (`0 ↔ 1`) or `base ↔ base` (`2 ↔ 2`), crossing `curr`'s CCW-outgoing edge `out_edge` enters `nxt` on edge `entered = (1, 0, 2)[out_edge]`. Using zone `parity` from §4.1 (`0` = north-pointing, `1` = south-pointing):

```text
ccw_edges(code) = (0, 2, 1) if parity(code) == 0 else (1, 2, 0)

edge_set = set(edge_neighbors(code))
all_set = set()
for start_edge in (0, 1, 2):
    curr = code
    out_edge = start_edge
    loop:
        nxt = neighbor(curr, out_edge)
        if nxt == code: break          # 4 steps at octahedral corners, 6 elsewhere
        all_set.add(nxt)
        entered = (1, 0, 2)[out_edge]
        ring = ccw_edges(nxt)
        curr = nxt
        out_edge = ring[(ring.index(entered) + 1) % 3]

vertex_neighbors(code) = tuple(sorted(all_set - edge_set))
all_neighbors(code)    = tuple(sorted(all_set))
```

No corner-degree special cases or lookup tables are required. The loop terminates naturally in 4 steps at the 6 octahedral vertices and 6 steps at every other vertex.

## 5. Test Vectors

Shared, language-agnostic test vectors live in `test-vectors/`. Every conforming implementation MUST validate against the canonical vectors for the Core requirements and for every optional profile it implements, covering poles, equator/meridian crossings, exact boundary points, random points across precisions `1–16`, `bounds`/`boundary` outward CCW winding, `edge_neighbors`/`vertex_neighbors`/`all_neighbors` (`p = 1`, corner-touching zones at `p >= 2`, interior zones, and symmetry), normalization/`is_valid` edge cases, invalid inputs, and optional `to_int`/`from_int` rejection cases (`0`, `> 2⁶⁴ − 1`, `len > 16`, and leading nibble `9–f`).

- **Code outputs** (`from_lat_lon`, `from_xyz`, `parent`, `children`, `*_neighbors`, `normalize`, `format`, `to_uri`, `from_int`) and integer/boolean outputs (`to_int`, `is_valid`) MUST match **identically** on the canonical vectors and away from 1–2 ULP trig-computed cell seams.
- **Floating-point outputs** (`to_lat_lon`, `to_xyz`, `bounds`, `bounds_xyz`, `boundary`, `boundary_xyz`) MUST match within **`1e-12` degrees** per coordinate for `(lat, lon)` and **`1e-14`** per component for unit `(x, y, z)` vectors (absorbing 1–2 ULP cross-`libm` trigonometric differences while remaining approximately 75,500× to 107,000× tighter than a precision-16 zone's latitude span, ~84,000× tighter than its equatorial longitude span, and ~146,000× tighter than its equatorial unit-sphere chord length).

## 6. Conformance

An implementation claims conformance with this version of the Hexzone specification by satisfying **Core** and, for any optional profile it exposes, satisfying that profile completely.

### 6.1 Core (Required)

- Implement the octant mapping, equal-area projection, subdivision ordering, and inverse math of §2.
- Emit canonical lowercase codes and implement the full input normalization and `is_valid` contract of §3 (including accepting `hexzone:` URI and closed-set triangle prefixes on input).
- Implement `from_lat_lon` / `to_lat_lon` (aliases `encode` / `decode` SHOULD be provided), `from_xyz` / `to_xyz`, `bounds` / `bounds_xyz`, `boundary` / `boundary_xyz`, `parent`, `children`, `edge_neighbors`, `vertex_neighbors`, `all_neighbors`, `normalize`, and `is_valid` per §4.
- Support precisions `1–16` with deterministic `float64` results and pass all corresponding canonical test vectors in §5.
- Expose a `SPEC_VERSION` constant or equivalent exported metadata (adapted to language naming conventions, matching the spec release version per [VERSIONING.md §2](VERSIONING.md#2-three-distinct-version-numbers)) so conformance is explicit and inspectable at runtime.

### 6.2 Optional Profiles

Any implementation providing an optional profile below MUST meet all normative rules for that profile and pass its corresponding canonical test vectors (§5):

- **Display formatting:** `format(code)` emitting `△` (`U+25B3`) with `5-5-2` grouping and `-4` chunks (§3, §4.2).
- **URI serialization:** `to_uri(code)` emitting canonical `hexzone:<canonical>` (§3, §4.2).
- **Compact integer packing:** `to_int(code)` and `from_int(n)` for precisions `1–16` as `uint64` (§3, §4.2).
- **Extended precision (`p > 16`):** Best-effort `float64` coordinate APIs (without cross-language determinism guarantees) or an explicit range error at a cap `>= 16` (§4).
- **Body and coordinate adapters:** Non-spherical body profiles (such as WGS84 authalic latitude), `[0, 360)` east longitude helpers, or converters for external grids and GIS formats (§4).

## 7. Security & Limits Considerations

- **Unbounded input length and recursion depth:** Because pure string and hierarchy operations (§4.2) SHOULD impose no hard precision cap, applications processing untrusted input SHOULD enforce an application-level maximum code length or precision limit to prevent memory exhaustion. Implementations of the recursive `neighbor()` algorithm (§4.2) SHOULD use an iterative formulation or bound recursion depth when accepting arbitrary lengths to avoid stack overflow.
- **Boundary sampling (`segments_per_edge`) resource limits:** `boundary` and `boundary_xyz` allocate `3 * segments_per_edge` vertices. Applications exposing `segments_per_edge` to untrusted input SHOULD enforce a sensible upper bound to prevent memory or CPU exhaustion (DoS). In statically typed languages, implementations SHOULD use checked arithmetic (or wider integer types) when computing `3 * n` to prevent signed/unsigned integer overflow on very large `n`.
- **Confusable and malformed input:** Restricting normalization to ASCII characters after removing a single prefix from the closed set (§3) prevents smuggling of control characters, Unicode dashes, non-breaking spaces, zero-width characters, and visually confusable non-triangle glyphs.
- **URI parsing:** Rejecting `?`, `#`, `/`, and extra `:` characters prevents authority/path confusion (such as `hexzone://`) and unstandardized parameter injection.
- **Integer overflow and precision loss:** Enforcing `1 <= n <= 2⁶⁴ − 1` and rejecting booleans, non-integers, and top nibbles `9–f` in `from_int` prevents silent overflow or truncation. Languages whose default numeric type lacks exact 64-bit unsigned integers (such as JavaScript `Number`) MUST use an exact integer representation (such as `BigInt`) for `to_int` / `from_int`.
- **Non-finite coordinates:** Rejecting `NaN`, `±Infinity`, out-of-range `(lat, lon)`, and `(0, 0, 0)` avoids undefined quadrant selection and non-terminating arithmetic.

## 8. References

### 8.1 Normative References

- **BCP 14 / RFC 2119:** Bradner, S., *Key words for use in RFCs to Indicate Requirement Levels*, March 1997.
- **BCP 14 / RFC 8174:** Leiba, B., *Ambiguity of Uppercase vs Lowercase in RFC 2119 Key Words*, May 2017.
- **RFC 3986:** Berners-Lee, T., Fielding, R., and L. Masinter, *Uniform Resource Identifier (URI): Generic Syntax*, January 2005.
- **RFC 5234:** Crocker, D., Ed., and P. Overell, *Augmented BNF for Syntax Specifications: ABNF*, January 2008.
- **RFC 7405:** Kyzivat, P., *Case-Sensitive String Support in ABNF*, December 2014.
- **IEEE 754-2019:** *IEEE Standard for Floating-Point Arithmetic*, July 2019.

### 8.2 Informative References

- **RFC 5870:** Mayrhofer, A., and C. Spanring, *A Uniform Resource Identifier for Geographic Locations ('geo' URI)*, June 2010.
- **RFC 7595:** Thaler, D., Ed., Hansen, T., and T. Hardie, *Guidelines and Registration Procedures for URI Schemes*, June 2015.
- **RFC 7946:** Butler, H., Daly, M., Doyle, A., Gillies, S., Hagen, S., and T. Schaub, *The GeoJSON Format*, August 2016.
- **Collignon projection:** Collignon, É., *Recherches sur la représentation plane de la surface du globe terrestre*, 1865.

## Appendix A. Mathematical Properties & Distortion (Informative)

This appendix summarizes the key analytical properties of the Hexzone projection and subdivision for implementers and reviewers.

### A.1 Exact Equal-Area Partition (Unit Sphere)

The surface area of the unit sphere is $4\pi$. Partitioning into 8 congruent octants yields an octant area of $\pi / 2$. Each subdivision digit splits its parent into 16 equal-area sub-triangles in $(u, v)$ space, and the Collignon octant projection has constant Jacobian determinant on the unit sphere, so every zone at precision $p \ge 1$ has exact spherical area:

$$A(p) = \frac{\pi / 2}{16^{p - 1}}$$

On a sphere of radius $R$, physical area is $R^2 \cdot A(p)$. Using the WGS84 authalic radius $R_{\text{auth}} \approx 6{,}371{,}007.18\text{ m}$, a precision-16 zone has area:

$$A_{\text{Earth}}(16) = \frac{\pi / 2}{16^{15}} \cdot R_{\text{auth}}^2 \approx 0.553\text{ cm}^2$$

### A.2 Collignon Projection & Distortion Bounds

In each octant, $(u, v)$ satisfies $u \ge 0$, $v \ge 0$, $u + v \le 1$, with $s = u + v = \sqrt{1 - |z|}$ and $t = u / s \in [0, 1)$. The constant area-preservation property means area distortion on the unit sphere is identically `1.00×` everywhere.

Angular (conformal) and edge-length distortion vary smoothly with latitude because the octant's `90°` longitudinal span converges toward the pole while remaining stretched near the equator:

- **Equatorial triangles** (`s` near `1`) are nearly flat-parallel strips of width $90^\circ / 4^{p-1}$ in longitude and height $\approx 2 / 4^{p-1}$ radians ($\approx 1.067 \times 10^{-7}$ deg at $p = 16$) in latitude.
- **Polar triangles** (`s` near `0`) have apex at the pole and opposite base at colatitude $2 \arcsin(s / \sqrt{2}) \approx \sqrt{2}\,s$ radians ($\approx 7.55 \times 10^{-8}$ deg at $p = 16$).
- Both bounds are approximately $75{,}500\times$ to $107{,}000\times$ larger than the `1e-12` deg cross-language test tolerance in §5.

### A.3 WGS84 Area Variation (~±0.67%)

Passing WGS84 geodetic $(\phi, \lambda)$ directly to the unit-sphere formulas treats the ellipsoid as a sphere of constant radius. On the WGS84 ellipsoid ($a = 6{,}378{,}137\text{ m}$, $f = 1/298.257223563$, $e^2 = 2f - f^2 \approx 0.00669438$), the local ellipsoidal area element relative to a sphere scales as:

$$\frac{dA_{\text{WGS84}}}{dA_{\text{sphere}}} \propto \frac{1 - e^2}{(1 - e^2 \sin^2 \phi)^2}$$

- At the **equator** ($\phi = 0$): factor is $1 - e^2 \approx 0.9933$ ($-0.669\%$ relative to $a^2$).
- At the **poles** ($\phi = \pm 90^\circ$): factor is $1 / (1 - e^2) \approx 1.0067$ ($+0.674\%$ relative to $a^2$).

This gives a total half-range variation of $\approx \pm 0.67\%$ across latitudes (relative to the WGS84 authalic sphere $R_{\text{auth}}$, the ratio runs from $-0.45\%$ at the equator to $+0.90\%$ at the poles). Applications needing exact ellipsoidal equal area use an optional authalic-latitude adapter outside core (§4, §6.2).

### A.4 Monotonic Precision (`FR-5`)

Appending one hexadecimal digit maps a zone's local triangle onto a similar sub-triangle scaled by $1/4$ in $(u, v)$ space:

- **Area** divides strictly by `16` at every step: $A(p + 1) = A(p) / 16 < A(p)$.
- **Centroid-to-boundary upper bound** in $(u, v)$ decreases strictly by a factor of `4` per digit. Because the inverse octant map is continuous and locally injective on the interior (and bijective on each octant), the maximum spherical distance from any point in a zone to its decoded centroid strictly decreases as precision increases.
