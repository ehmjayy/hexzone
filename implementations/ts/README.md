# Hexzone: TypeScript SDK

Zero-dependency, browser-safe TypeScript implementation of the [Hexzone specification](https://github.com/ehmjayy/hexzone/blob/main/SPEC.md).

Uses erasable TypeScript syntax (`erasableSyntaxOnly: true`, explicit `.ts` relative imports) with **zero runtime dependencies** and **zero Node.js imports inside `src/`**, so it runs cleanly in browsers, Vite, Node.js (v22.18+ native type-stripping, verified on `v26.15.1`), Deno, and Bun.

> **Status:** Package version `1.0.1` <!-- x-release-please-version -->, conforming to Hexzone Spec `v1.0.0`. Licensed under Apache-2.0.

## Installation

Install from [npm](https://www.npmjs.com/package/hexzone):

```sh
npm install hexzone
```

## Usage

```ts
import {
  allNeighbors,
  boundary,
  bounds,
  children,
  decode,
  edgeNeighbors,
  encode,
  format,
  fromInt,
  fromLatLon,
  fromXyz,
  isValid,
  normalize,
  parent,
  toInt,
  toLatLon,
  toUri,
  toXyz,
  vertexNeighbors,
} from "hexzone";

const code = fromLatLon(37.7749, -122.4194, 12); // alias: encode
const [lat, lon] = toLatLon(code);               // alias: decode
const pretty = format(code);                     // △ + 5-5-2 grouping, then -4 chunks
const uri = toUri(code);                         // hexzone:<canonical>

// 3D unit-sphere Cartesian API
const xyz = toXyz(code);
const roundTripped = fromXyz(xyz[0], xyz[1], xyz[2], 12);

// Outward CCW zone geometry (unclosed, local apex first)
const corners = bounds(code);                    // Triangle<LatLon>
const ring = boundary(code, 4);                  // 3 * segmentsPerEdge vertices

// Hierarchy & neighbors (iterative, no recursion limit)
const par = parent(code);                        // string | null
const kids = children(code);                     // 16 codes in 0..f order
const [west, east, base] = edgeNeighbors(code);  // EdgeNeighbors
const verts = vertexNeighbors(code);             // 3, 7, or 9 sorted codes
const all = allNeighbors(code);                  // 6, 10, or 12 sorted codes

// Normalization & validation
const canonical = normalize("1A4C9-E2B70 F3");   // "1a4c9e2b70f3"
const ok = isValid(canonical);                   // true

// Compact uint64 packing (FR-12, precision 1..16 only)
const zoneId: bigint = toInt(code);
const back: string = fromInt(zoneId);
```

## Public API

- **Types:** `LatLon` (`[lat: number, lon: number]`), `Vec3` (`[x: number, y: number, z: number]`), `Triangle<T>` (`[T, T, T]`), `EdgeNeighbors` (`[west: string, east: string, base: string]`)
- **Coordinate conversions:** `fromLatLon` (`encode`), `toLatLon` (`decode`), `fromXyz`, `toXyz`
- **Geometry & rendering:** `bounds`, `boundsXyz`, `boundary(code, segmentsPerEdge = 1)`, `boundaryXyz(code, segmentsPerEdge = 1)`
- **Hierarchy & adjacency:** `parent`, `children`, `edgeNeighbors`, `vertexNeighbors`, `allNeighbors`
- **Code utilities & FR-12:** `normalize`, `isValid`, `format`, `toUri`, `toInt`, `fromInt`

## Validation & Error Conventions

- **`TypeError`** is thrown for wrong input types (e.g., non-string `code`, non-number coordinates, non-integer or boolean `precision` / `segmentsPerEdge`, non-`bigint` input to `fromInt`).
- **`RangeError`** is thrown for out-of-range or invalid values (e.g., `NaN`/`±Infinity`, `lat ∉ [-90, 90]`, `lon ∉ [-180, 180]`, zero vector `(0, 0, 0)`, `precision < 1`, `segmentsPerEdge < 1`, malformed codes, `toInt` with `len > 16`, or `fromInt` with `<= 0n`, `> (1n << 64n) - 1n`, or leading nibble `9..f`).
- Every code-accepting function calls `normalize(code)` first: optionally strips a single leading ASCII `hexzone:` URI scheme prefix (case-insensitive) or a single leading Unicode triangle symbol from the `SPEC.md` §3 set (optionally preceded by ASCII spaces), strips ASCII `"-"` and `" "` anywhere in the remainder, validates ASCII `/^[1-8][0-9a-fA-F]*$/` **before** lowercasing (rejecting Unicode lookalikes, tabs, newlines, `0x`, `_`, `^`, `|>`, etc.).
- Output components add `+ 0` where needed so `-0` is never emitted.

## `BigInt` & FR-12 Notes

JavaScript `Number` loses integer precision above `2^53 - 1`, which breaks Hexzone precisions `13–16` and `2^64 - 1`. Accordingly, `toInt(code)` returns a `bigint` and `fromInt(n)` **strictly requires a `bigint`** (rejecting `Number`, `Boolean`, `String`, and `null` with `TypeError`). Both are strictly restricted to precisions `1–16` (`uint64`).

## Precision & Browser-Safety Notes

- **Cross-language determinism:** Guaranteed for `p = 1..16` with IEEE 754 `float64` (matching `SPEC.md` §5 tolerances: `<= 1e-12°` for `(lat, lon)`, `<= 1e-14` for unit `(x, y, z)`).
- **Coordinate precision `p > 16`:** Best-effort with no hard upper cap. Around **`~p = 26`** is the practical `float64` ceiling where `1 ULP` of longitude approaches zone width.
- **Hierarchy & neighbor operations:** Iterative implementation with no hard upper cap and no recursion-depth risk at high precision.
- **Browser safety:** `src/` has zero runtime dependencies, zero `node:*` imports, and does not reference `process` or `Buffer`.

## Running Tests

From `implementations/ts/` using [`justfile`](https://github.com/ehmjayy/hexzone/blob/main/implementations/ts/justfile):

```sh
just test
```

Or to build and test together (from `implementations/ts/`):

```sh
just build test
```

From the repository root, run `just ts::build ts::test`.
