# Prior Art & System Comparisons

Internal design notes comparing Hexzone against related hierarchical spatial indexing systems, clarifying lineage from HTM and QTM, and estimating zone granularity by code length.

> **Note:** Summaries of prior systems are reference background and should be verified against primary papers/specifications before making formal claims in public documentation or `SPEC.md`.

## 1. Lineage: HTM and QTM

Hexzone shares the same core geometry concept as **HTM** (Hierarchical Triangular Mesh) and **QTM** (Quaternary Triangular Mesh, Geoffrey Dutton): an octahedron of 8 spherical triangles subdivided recursively into 4 child triangles from edge midpoints.

| Property | HTM | QTM (Dutton) | Hexzone (Draft) |
| --- | --- | --- | --- |
| Primary origin | Astronomy (SDSS sky survey) | Global geospatial data, geodesy, GIS | General-purpose global positioning |
| Base shape | Octahedron (8 spherical triangles) | Octahedron (8 spherical triangles) | Octahedron (8 spherical triangles) |
| Split per level | 4 children (edge midpoints) | 4 children (edge midpoints) | 16 children (two 4-way splits per digit) |
| Digit base | Base 4 | Base 4 | Base 16 (hexadecimal) |
| Child numbering | `0–2` corners, `3` center | `0` center, `1–3` corners | Row-major `r² + c`, vertical mirror |
| Root face / octant labels | `N0–N3`, `S0–S3` | `1–8` | `1–8` |
| Prefix containment | Exact | Exact | Exact |

### How to describe the relationship accurately

- **Sibling/variant, not an abstraction layer.** Hexzone does not sit on top of HTM/QTM; it uses the same octahedral-triangle idea and packs two subdivision rounds (`4 × 4 = 16`) into each hex digit, making a precision-$n$ Hexzone code the same resolution as a depth-$2(n-1)$ HTM/QTM code at roughly half the string length.
- **Avoid claiming QTM is for astronomy.** Contrasting "global positioning rather than astronomy" is accurate for HTM, but Dutton specifically created QTM for Earth/geospatial data.
- **Geometry caveat.** Because Hexzone uses a closed-form equal-area projection onto each octant rather than great-circle midpoint subdivision, it shares only the *topology* with HTM/QTM, not the exact zone boundaries or areas.
- **Specific framing over vague labels.** Instead of describing Hexzone simply as "more approachable," tie that claim to concrete properties: compact codes, exact prefix containment, progressive single-character refinement, and a minimal specification implementable across languages without heavy libraries.

## 2. Comparison with Broader Spatial Indexing Systems

| System | Base Geometry | Encoding / Base | Exact Parent–Child Containment | Polar & Antimeridian Behavior | Zone Area Uniformity | Implementation Complexity |
| --- | --- | --- | --- | --- | --- | --- |
| **Hexzone (Draft)** | Octahedron (triangles) | Base 16 (hex string) | Yes | Clean (poles are vertices; edges align with meridians) | Equal-area (closed-form unit sphere; ~±0.67% on WGS84) | Low (goal) |
| **HTM** | Octahedron (triangles) | Base 4 (or integer ID) | Yes | Clean | Unequal (~2× variation) | Low–medium |
| **QTM** | Octahedron (triangles) | Base 4 | Yes | Clean | Unequal (~2× variation, depending on variant) | Low–medium |
| **S2 (Google)** | Cube (quads) | Base 16 cell token (64-bit) | Yes | Clean | Very good (quadratic warp) | High (large reference library) |
| **H3 (Uber)** | Icosahedron (hexagons) | 64-bit hex ID | Approximate only | Clean (12 pentagons) | Very good | High |
| **Geohash** | Flat lat/lon grid | Base 32 | Yes (except seams) | Distorts toward poles; breaks at ±180° | Poor (shrinks with $\cos(\text{lat})$) | Very low |
| **Plus Codes (OLC)** | Flat lat/lon grid | Base 20 (with `+` separator) | Yes | Distorts toward poles; breaks at ±180° | Poor (shrinks with $\cos(\text{lat})$) | Very low |
| **what3words** | Flat lat/lon grid (fixed ~3m × 3m) | 3 dictionary words (per language) | No (deliberately shuffled) | Fixed-size squares (proprietary grid) | Good (nominal ~3m × 3m) | Proprietary / closed |

### Closest benchmark: S2

S2 is the system Hexzone is most likely to be compared against in practice: it also uses a polyhedral projection, exact hierarchical containment, and compact hexadecimal string tokens. S2's trade-off is implementation weight and complexity.

### Contrast: what3words

what3words is worth noting because people evaluating everyday location codes often bring it up alongside Plus Codes, even though it sits at the opposite end of almost every design axis:

- **No hierarchy or progressive precision:** adjacent squares have unrelated words (deliberately shuffled), and every square is a fixed ~3m × 3m (~9 m²) — closest to a **12-character Hexzone code** (~3.6 m²), compared to 11 characters at ~58 m².
- **Closed and language-dependent:** the algorithm is proprietary rather than an open math spec, and each language uses a separate word list. It also trades mathematical compactness for plural, homophone, and spelling ambiguity.
- **Fair acknowledgment:** three common words are easier to speak aloud or remember briefly than an 11–12 character hex string. Hexzone competes on hierarchy, openness, universality, and simplicity rather than spoken memorability.

### Other trade-offs to keep in mind

- **Hex step size:** Because base-16 divides zone area by **16** (and edge length by **4**) per character, resolution jumps are fairly coarse compared to base-4 (4× area) or base-2 (2× area)—for example, jumping directly from ~928 m² to ~58 m².
- **Inverted triangles:** Under an octahedral triangular grid, alternating sub-triangles are inverted; Hexzone handles this with a closed-form vertical-mirror rule per level rather than a lookup table or orientation state machine.

## 3. Where Hexzone Fits

If the goal were solely to adopt an existing production geo-index, S2, H3, or Plus Codes would already cover that need. Hexzone's niche is the specific intersection of:

1. **Simple, self-contained specification** — straightforward to implement natively across languages from canonical test vectors, without porting a large geometry library like S2 or H3.
2. **Global consistency and exact nesting** — no polar distortion or antimeridian seam (unlike Geohash/Plus Codes) and exact prefix-based parent–child containment (unlike H3).
3. **Natural spherical alignment** — an octahedron aligns its vertices with the poles and equator/meridian crossings, so the octant naturally encodes hemisphere and quadrant on Earth or any other globe.
4. **Compact, progressive hex codes** — shorter than base-4 HTM/QTM strings, with monotonic precision as hex digits are appended.

## 4. Estimated Granularity by Character Count

Assumes:
- Character 1 is the octant (`precision 1`), so `precision` equals the canonical character count.
- Earth mean radius $R = 6{,}371.0088\text{ km}$, surface area $4\pi R^2 \approx 510{,}065{,}881\text{ km}^2$, and octant area $A_1 \approx 63{,}758{,}235\text{ km}^2$. *(Earth values shown; for any other globe of radius $R$, area scales as $R^2$ and edge length as $R$.)*
- Roughly equal-area zones at each precision level ($A_p = A_1 / 16^{p-1}$).
- Edge length at precision 1 is the quarter-circumference $\frac{\pi}{2} R \approx 10{,}008\text{ km}$. For higher precision levels, edge length is approximated via a flat equilateral triangle of equivalent area: $s \approx \sqrt{4A / \sqrt{3}} \approx 1.52\sqrt{A}$.

| Precision (Chars) | Approx. Area | Approx. Edge Length | Typical Scale |
| ---: | ---: | ---: | --- |
| 1 | 63,758,235 km² | ~10,008 km | Hemisphere quadrant |
| 2 | 3,984,890 km² | ~3,034 km | Sub-continent / large country |
| 3 | 249,056 km² | ~758 km | Country / large state |
| 4 | 15,566 km² | ~190 km | Region / small state |
| 5 | 972.9 km² | ~47.4 km | **Large city / metro area** |
| 6 | 60.8 km² | ~11.9 km | **Average city / large borough** |
| 7 | 3.80 km² | ~2.96 km | **Neighborhood / district** |
| 8 | 0.24 km² (23.8 ha) | ~741 m | **Small neighborhood / several blocks** |
| 9 | 14,845 m² (1.48 ha) | ~185 m | City block / large complex |
| 10 | 928 m² | ~46.3 m | **Large building** (office, apartment, warehouse) |
| 11 | 58.0 m² | ~11.6 m | **House / small building** |
| 12 | 3.62 m² | ~2.89 m | Room / front door / parking spot |
| 13 | 0.23 m² | ~0.72 m | Sub-meter patch |
| 14 | 141.6 cm² | ~18.1 cm | Textbook / floor tile *(extended precision)* |
| 15 | 8.85 cm² | ~4.52 cm | Cup / coaster *(extended precision)* |
| 16 | 0.55 cm² | ~1.13 cm | Fingertip / stamp *(extended precision; `uint64` boundary)* |

### Rules of thumb

- **City:** 5–6 chars
- **Neighborhood:** 7–8 chars
- **Building:** 9–10 chars
- **House:** 10–11 chars (11 chars lands reliably inside a single house footprint; 10 chars covers a large house with yard or a commercial building)

*(If Hexzone uses great-circle midpoint subdivision instead of an equal-area projection, individual zone areas and edge lengths at a given precision will vary around these averages—up to roughly 2× in area—with equatorial and corner zones differing from central ones.)*
