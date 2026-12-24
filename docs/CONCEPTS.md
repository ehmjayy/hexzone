# Hexzone Conceptual Examples

> **Illustrative / Non-Normative:** All face labels, digit orders, and sample codes in this document are **placeholders** to build intuition. Final vertex alignment, projection math, sub-triangle ordering, and formatting are still TBD in [SPEC.md](../SPEC.md). Do not use these examples as test vectors.

## 1. Depth 0: The 8-Face Octahedron

Hexzone starts with an octahedron wrapped around the globe: 4 triangular faces in the Northern Hemisphere and 4 in the Southern Hemisphere. Unfolded along the equator and meridians (using placeholder IDs `0–3` north, `4–7` south):

```text
      /\      /\      /\      /\
     /  \    /  \    /  \    /  \      North Pole (+90°)
    / 0  \  / 1  \  / 2  \  / 3  \
   /______\/______\/______\/______\    Equator (0°)
   \      /\      /\      /\      /
    \ 4  /  \ 5  /  \ 6  /  \ 7  /
     \  /    \  /    \  /    \  /      South Pole (-90°)
      \/      \/      \/      \/
 180°W   90°W     0°     90°E   180°E
```

- Every face has one vertex at a pole and two vertices on the equator, 90° apart.
- In a real implementation, the root digit cleanly encodes hemisphere and quadrant.

## 2. One Hex Digit = 16 Sub-Triangles

Each triangle subdivides into **16 child triangles** in a single depth step — 10 upright and 6 inverted across 4 rows (`1 + 3 + 5 + 7 = 16`):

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

*(Numbering above is left-to-right row order purely for illustration — the actual digit-to-triangle ordering is an open decision in [REQUIREMENTS.md](../REQUIREMENTS.md#7-open-decisions-to-resolve-in-specmd).)*

### Why 16 relates to HTM / QTM

A 16-way split is equivalent to **two rounds of 4-way midpoint splitting** (4 × 4 = 16):

```text
Round 1 (4 children = 2 bits)          Round 2 (each splits into 4 = 4 bits total)
           /\                          One hex digit (0–f) packs both rounds:
          /  \
         / 0  \                          digit = 4 * round1 + round2
        /______\
       /\      /\                      e.g. (round1 = 2, round2 = 3) -> 11 -> 'b'
      /  \ 3  /  \
     / 1  \  / 2  \                    So depth n in Hexzone matches
    /______\/______\                   depth 2n in HTM/QTM at half the length.
```

## 3. Progressive Zoom (Mock Code)

Appending one hexadecimal character narrows the zone by **16× in area** (roughly **4× in edge length**). Using a **fictional** code `1a4c9e2b70f3` and the equal-area scale estimates from [COMPARISONS.md](COMPARISONS.md#4-estimated-granularity-by-character-count):

| Mock Code | Chars | Depth | Approx. Area | Approx. Edge | Concept |
| --- | ---: | ---: | ---: | ---: | --- |
| `1` | 1 | 0 | 63.8M km² | ~10,008 km | Hemisphere quadrant |
| `1a` | 2 | 1 | 3.98M km² | ~3,034 km | Sub-continent / large country |
| `1a4` | 3 | 2 | 249,056 km² | ~758 km | Country / large state |
| `1a4c` | 4 | 3 | 15,566 km² | ~190 km | Region / small state |
| `1a4c9` | 5 | 4 | 973 km² | ~47.4 km | Large city / metro area |
| `1a4c9e` | 6 | 5 | 60.8 km² | ~11.9 km | Average city / large borough |
| `1a4c9e2` | 7 | 6 | 3.80 km² | ~2.96 km | Neighborhood / district |
| `1a4c9e2b` | 8 | 7 | 0.24 km² | ~741 m | Small neighborhood / several blocks |
| `1a4c9e2b7` | 9 | 8 | 14,845 m² | ~185 m | City block / large complex |
| `1a4c9e2b70` | 10 | 9 | 928 m² | ~46.3 m | Large building |
| `1a4c9e2b70f` | 11 | 10 | 58.0 m² | ~11.6 m | House / small building |
| `1a4c9e2b70f3` | 12 | 11 | 3.62 m² | ~2.89 m | Room / front door / parking spot |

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

Note the boundary caveat: just like any hierarchical grid (including Geohash and S2), two points standing right across a **major cell edge** (for example, directly across the equator or prime meridian) can have completely different prefixes even though they are physically next to each other. Exact prefix containment guarantees *a shared prefix means nearby*, not *nearby always means a shared prefix*.

## 5. Display Grouping (`5-5-2`)

The canonical stored code is an unformatted `0–9a–f` string (e.g., `1a4c9e2b70f3`), which keeps sorting, storage, and prefix matching simple. For human display and sharing, **`5-5-2`** grouping aligns cleanly with everyday scales:

```text
1a4c9 - e2b70 - f3
  │       │     └── 12 chars (~3.6 m², ~2.9 m edge): door / room / vehicle
  │       └──────── 10 chars (~928 m², ~46 m edge):  building / lot
  └────────────────  5 chars (~973 km², ~47 km edge): metro / large city
```

- **Partial codes stay natural:** `1a4c9` (metro), `1a4c9-e2b` (neighborhood/block), `1a4c9-e2b70` (building), `1a4c9-e2b70-f3` (door/vehicle).
- **House note:** A ~58 m² house cell is **11 chars** (`1a4c9-e2b70-f`), sitting inside the final 2-char group, while 12 chars narrows to a room, front door, or parking spot.
- **Alternative uniform style (`4-4-4`):** `1a4c-9e2b-70f3` gives even visual rhythm and 16-bit alignment, though its intermediate breaks (region / several blocks) are less practical for everyday sharing.
- **Decoding:** Decoders are expected to accept and strip optional visual separators (such as `-` or spaces), while encoders emit the unformatted canonical string by default (with an optional formatter for display).
