# Hexzone Conceptual Examples

> **Illustrative / Non-Normative:** Sample codes in this document are **placeholders** to build intuition. The normative v0.1.0 specification lives in [SPEC.md](../SPEC.md) (check [SPEC.md](../SPEC.md) and [test-vectors/](../test-vectors/README.md) rather than these mock codes for exact vectors).

## 1. Precision 1: The 8 Octants

Hexzone starts with an axis-aligned octahedron on a **pure unit sphere** (applicable to any globe, Earth is shown below): 4 triangular octants in the Northern Hemisphere (`1–4`) and 4 in the Southern Hemisphere (`5–8`), ordered west-to-east from `180°W`:

```text
      /\      /\      /\      /\
     /  \    /  \    /  \    /  \      North Pole (+90°)
    / 1  \  / 2  \  / 3  \  / 4  \
   /______\/______\/______\/______\    Equator (0°)
   \      /\      /\      /\      /
    \ 5  /  \ 6  /  \ 7  /  \ 8  /
     \  /    \  /    \  /    \  /      South Pole (-90°)
      \/      \/      \/      \/
 180°W   90°W     0°     90°E   180°E
```

- Every octant has one vertex at a pole and two vertices on the equator, 90° apart.
- In unit-sphere Cartesian coordinates, each octant corresponds directly to one `(±x, ±y, ±z)` sign combination (ellipsoidal/authalic adapters such as WGS84 live outside the core spec).
- In a real implementation, the root digit cleanly encodes hemisphere and quadrant.

## 2. One Hex Digit = 16 Sub-Triangles

Each octant is mapped onto a flat triangle via a **closed-form equal-area octant projection** (Collignon triangular baseline: `s = sqrt(1 - |z|)`, `t = lon_local / (π/2)`, `u = s * t`, `v = s * (1 - t)`). That flat triangle subdivides uniformly into a **4×4 grid of 16 equal-area child triangles** in a single precision step (10 upright and 6 inverted across 4 rows, `1 + 3 + 5 + 7 = 16`):

```text
                /\
               /  \
              / 0  \          Row 1: 1 sub-triangle  (1 upright)
             /______\
            /\      /\
           /  \ 2  /  \
          / 1  \  / 3  \      Row 2: 3 sub-triangles (2 upright, 1 inverted)
         /______\/______\
        /\      /\      /\
       /  \ 5  /  \ 7  /  \
      / 4  \  / 6  \  / 8  \  Row 3: 5 sub-triangles (3 upright, 2 inverted)
     /______\/______\/______\
    /\      /\      /\      /\
   /  \ a  /  \ c  /  \ e  /  \
  / 9  \  / b  \  / d  \  / f  \  Row 4: 7 sub-triangles (4 upright, 3 inverted)
 /______\/______\/______\/______\
```

*(Digits run row by row from the apex, west to east: `digit = r² + c`. Even columns are upright and odd columns are inverted. See [SPEC.md §2.3](../SPEC.md#23-sub-triangle-ordering).)*

### Inverted zones: vertical mirror

When a zone points the other way (for example, the inverted digits `2`, `5`, `7`, `a`, `c`, `e` above), its children are laid out as a **vertical mirror**. Row `0` sits at the bottom vertex, but columns still read **west to east**:

```text
 ________________________________
 \      /\      /\      /\      /
  \ 9  /  \ b  /  \ d  /  \ f  /
   \  / a  \  / c  \  / e  \  /
    \/______\/______\/______\/
     \      /\      /\      /
      \ 4  /  \ 6  /  \ 8  /
       \  / 5  \  / 7  \  /
        \/______\/______\/
         \      /\      /
          \ 1  /  \ 3  /
           \  / 2  \  /
            \/______\/
             \      /
              \ 0  /
               \  /
                \/
```

This makes neighbors easy to recognize:

- **East is always `+1`** within a row, in every zone at every precision.
- **Edge digits are fixed:** a zone ending in `0/1/4/9` is on its parent's west edge, `0/3/8/f` on its east edge, and `9/b/d/f` on its base edge.
- **Horizontal edges keep digits:** an upright zone's base children (`9, b, d, f`) touch the children with the **same digits** in the inverted zone across that edge. The same holds at the equator, where only the octant digit changes (`1↔5`, `2↔6`, …).
- **Slanted edges reverse rows:** one zone's east column meets the next zone's west column in reverse row order (`0↔9`, `3↔4`, `8↔1`, `f↔0`).

### Why 16 relates to HTM / QTM

Topologically, a 16-way triangular split is equivalent to **two rounds of 4-way splitting** (4 × 4 = 16), though Hexzone subdivides uniformly in flat equal-area `(u, v)` space rather than along great-circle midpoints (so it shares *topology*, not exact zone boundaries, with HTM/QTM):

```text
Round 1 (4 children)                   Round 2 (each splits into 4 again)
           /\                          4 × 4 = 16 children per hex digit
          /  \
         /    \                        (Hexzone numbers the 16 children in
        /______\                        row-major r² + c order, not as two
       /\      /\                       nested 2-bit rounds)
      /  \    /  \                     So precision n in Hexzone matches
     /    \  /    \                    depth 2(n-1) in HTM/QTM (~half length).
    /______\/______\
```

## 3. Progressive Zoom (Mock Code)

Appending one hexadecimal character narrows the zone by **16× in area** (roughly **4× in edge length**). Precision (`precision >= 1`) equals canonical code length: **`1–16` are guaranteed** in the spec with no hard upper format cap, and **`12` is the recommended everyday max on Earth**. Using a **fictional** code `1a4c9e2b70f3` (plus extended precision digits `84d2`) and the equal-area Earth scale estimates from [COMPARISONS.md](COMPARISONS.md#4-estimated-granularity-by-character-count) (on any other globe of radius $R$, area scales by $R^2$ and edge length by $R$):

| Mock Code | Precision | Approx. Area | Approx. Edge | Concept |
| --- | ---: | ---: | ---: | --- |
| `1` | 1 | 63.8M km² | ~10,008 km | Hemisphere quadrant |
| `1a` | 2 | 3.98M km² | ~3,034 km | Sub-continent / large country |
| `1a4` | 3 | 249,056 km² | ~758 km | Country / large state |
| `1a4c` | 4 | 15,566 km² | ~190 km | Region / small state |
| `1a4c9` | 5 | 973 km² | ~47.4 km | Large city / metro area |
| `1a4c9e` | 6 | 60.8 km² | ~11.9 km | Average city / large borough |
| `1a4c9e2` | 7 | 3.80 km² | ~2.96 km | Neighborhood / district |
| `1a4c9e2b` | 8 | 0.24 km² | ~741 m | Small neighborhood / several blocks |
| `1a4c9e2b7` | 9 | 14,845 m² | ~185 m | City block / large complex |
| `1a4c9e2b70` | 10 | 928 m² | ~46.3 m | Large building |
| `1a4c9e2b70f` | 11 | 58.0 m² | ~11.6 m | House / small building |
| `1a4c9e2b70f3` | 12 | 3.62 m² | ~2.89 m | Room / front door / parking spot *(everyday max)* |
| `1a4c9e2b70f38` | 13 | 0.23 m² | ~0.72 m | Sub-meter patch *(extended)* |
| `1a4c9e2b70f384` | 14 | 141.6 cm² | ~18.1 cm | Textbook / floor tile *(extended)* |
| `1a4c9e2b70f384d` | 15 | 8.85 cm² | ~4.52 cm | Cup / coaster *(extended)* |
| `1a4c9e2b70f384d2` | 16 | 0.55 cm² | ~1.13 cm | Fingertip / stamp *(extended)* |

Truncating characters always zooms out to the exact enclosing parent triangle:
- `1a4c9e2b70f` (a house) is strictly inside `1a4c9e2` (its neighborhood), which is strictly inside `1a4c9e` (its city), which is strictly inside `1` (its hemisphere quadrant).

## 4. Comparing Two Nearby Points (Mock)

```text
Front door A:  1a4c9e2b70f3
Front door B:  1a4c9e2b70f8   -> same house/plot (shares 11 chars)
Neighbor:      1a4c9e2b70a1   -> same large building / lot area (shares 10 chars)
Across town:   1a4c9e5180c2   -> same city (shares 6 chars), different neighborhood
Other side:    6f02a9114b3e   -> different hemisphere & quadrant (0 shared chars)
```

Note the boundary caveat: just like any hierarchical grid (including Geohash and S2), two points standing right across a **major zone edge** (for example, directly across the equator or prime meridian) can have completely different prefixes even though they are physically next to each other. Exact prefix containment guarantees *a shared prefix means nearby*, not *nearby always means a shared prefix*.

## 5. Display Grouping (`5-5-2`)

The canonical stored code is an unformatted lowercase string matching `^[1-8][0-9a-f]*$` (e.g., `1a4c9e2b70f3`), which keeps sorting, storage, and prefix matching simple. For human display and sharing, **`△` + `5-5-2`** grouping aligns cleanly with everyday scales (with `-4` chunks beyond 12 characters, e.g., `△1a4c9-e2b70-f3-84d2` at `p = 16`):

```text
△1a4c9 - e2b70 - f3
   │       │     └── 12 chars (~3.6 m², ~2.9 m edge): door / room / vehicle
   │       └──────── 10 chars (~928 m², ~46 m edge):  building / lot
   └────────────────  5 chars (~973 km², ~47 km edge): metro / large city
```

- **Partial codes stay natural:** `△1a4c9` (metro), `△1a4c9-e2b` (neighborhood/block), `△1a4c9-e2b70` (building), `△1a4c9-e2b70-f3` (door/vehicle).
- **House note:** A ~58 m² house zone is **11 chars** (`△1a4c9-e2b70-f`), sitting inside the final 2-char group, while 12 chars narrows to a room, front door, or parking spot.
- **Alternative uniform style (`4-4-4`):** `△1a4c-9e2b-70f3` gives even visual rhythm and 16-bit alignment, though its intermediate breaks (region / several blocks) are less practical for everyday sharing.
- **Human display prefix (`△`):** `format()` emits the canonical Unicode triangle symbol `△` (`U+25B3`) directly before `5-5-2` grouping with no space (e.g., `△1a4c9-e2b70-f3`). Decoders also accept other common Unicode triangle glyphs (such as `Δ`, `∆`, `▲`, `▽`, `▼`, `◁`, `▷`) and optional spaces on input, while rejecting non-triangle ASCII approximations like `^`, `<`, `>`, or `|>`.
- **URI prefix (`hexzone:`):** For sharing, deep links, and unambiguous parsing in free text, prepend the `hexzone:` URI scheme (e.g., `hexzone:1a4c9e2b70f3` canonical, or `hexzone:1a4c9-e2b70-f3` accepted on input). No `//` authority is used, mirroring `geo:` URIs (RFC 5870).
- **Decoding:** Decoders optionally strip a single leading ASCII `hexzone:` scheme prefix (case-insensitive) or a single leading Unicode triangle symbol from [SPEC.md §3](../SPEC.md#3-encoding-format) (optionally preceded by ASCII spaces), strip ASCII hyphens (`-`) and ASCII spaces (`' '`) anywhere in the remainder, validate strictly against ASCII `^[1-8][0-9a-fA-F]*$`, and lowercase (rejecting `0x`, `_`, `hexzone://`, `^`, `|>`, and other characters). Encoders emit the unformatted canonical string by default, with optional helpers for `△5-5-2` display formatting and `hexzone:<canonical>` URIs.
