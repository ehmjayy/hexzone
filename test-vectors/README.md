# Hexzone Canonical Test Vectors

Shared, language-agnostic test vectors validating conformance with [SPEC.md](../SPEC.md) §5 and [REQUIREMENTS.md](../REQUIREMENTS.md) **V-2**.

- **Schema version:** `1.0`
- **Spec version:** Recorded in every vector envelope as `"spec_version"` (the spec release that generated the vectors, synced when regenerating via `just vectors::generate`)
- **JSON Schemas:** [schemas/](schemas/) (Draft 2020-12 schema for each vector file)
- **Generator:** [generate.py](generate.py) (Python standard library only, deterministic fixed seeds)
- **Independent Oracles:** [oracle.py](oracle.py) (60-digit `decimal` and exact `fractions` oracle plus schema validator) and [verify.mjs](verify.mjs) (zero-dependency Node.js verifier)

## File Layout

| File | Schema | Contents |
| --- | --- | --- |
| `coordinates.json` | `schemas/coordinates.schema.json` | `from_lat_lon`, `from_xyz`, `to_lat_lon`, `to_xyz`: poles, near-pole non-polar vectors, equator (`0.0` / `-0.0`), octant meridians, `+180` wrap, P0 quadrant and `hypot` overflow regressions, equatorial vertices and signed-zero axes, northern/southern/interior dyadic boundaries, landmarks, extreme finite `xyz` scales, and seeded random points across every precision `1..16`. |
| `geometry.json` | `schemas/geometry.schema.json` | `bounds`, `bounds_xyz`, `boundary`, `boundary_xyz`, and `shared_edge_pairs`: all 8 octants, upright and inverted zones, pole-touching apex `(±90.0, 0.0)` / `(0.0, 0.0, ±1.0)`, equator-touching `lat == +0.0`, closed antimeridian `[90, 180]` / `[-180, -90]`, `segments_per_edge` `1`/`2`/`3`/`4`/`5`, shared-edge opposite-direction symmetry, URI and triangle-prefixed inputs, and precisions `1..16`. |
| `neighbors.json` | `schemas/neighbors.schema.json` | `parent`, `children`, and `neighbors` (`edge_neighbors`, `vertex_neighbors`, `all_neighbors`): all 8 octants (`p = 1`), all 24 octahedral corner-touching zones (`p = 2`), representative corners (`p = 3..16`), interior upright/inverted/meridian/parent-edge/equator-crossing zones, extended precisions (`p = 17`, `p = 20`), and formatted/URI/triangle input normalization. |
| `codec.json` | `schemas/codec.schema.json` | `normalize` (all 16 closed-set triangle symbols and ABNF edge cases), `is_valid` (including Unicode lookalikes, control chars, emoji triangles, and JSON-native non-strings), `format` (every length `1..16`, extended `17`/`20`/`21`, formatted input), `to_uri` (including `p > 16`), and `to_int`/`from_int` (precisions `1..16` including the exact `2^53 - 1`, `2^53`, `2^53 + 1` boundaries at `p = 14` up to `0x8fffffffffffffff`). |
| `invalid.json` | `schemas/invalid.schema.json` | Error/rejection cases for `from_lat_lon` (including pole short-circuit validation order and non-finite precision), `from_xyz`, `boundary`/`boundary_xyz` (`segments_per_edge`), all 16 code-accepting APIs (`code_inputs`, including `SPEC.md §7` security and confusable inputs), `to_int` (`len > 16`), and `from_int` (`0`, negatives, `2^64`, `2^64 - 1`, all leading nibbles `9..f` across lengths `1..16`, leading nibbles `9..f` with nonzero trailing digits, and wrong JSON types). |

## JSON Portability Conventions

These rules ensure lossless parsing in both Python and JavaScript (`JSON.parse` / `BigInt`) without losing precision or conflating types:

### 1. Large integers (`to_int` / `from_int`)
JavaScript `Number` silently rounds integers outside `±(2^53 - 1)`, which breaks precisions `14–16` and `2^64`.
- In `codec.json`:
  - `to_int[].expected` and `from_int[].input` are **decimal strings** (for example, `"10376293541461622783"`).
  - Matching `expected_hex` / `input_hex` fields (for example, `"0x8fffffffffffffff"`) are provided for readability and cross-check.
- In `invalid.json` (`from_int`):
  - Integer inputs are **tagged objects**: `{"bigint": "<decimal>"}` (for example, `{"bigint": "0"}`, `{"bigint": "18446744073709551616"}`).
  - A **raw JSON string** like `"1"` means an actual string input (wrong type, must be rejected), distinguishing it unambiguously from `{"bigint": "1"}`.
  - Non-integer float `1.5` is used to test float rejection. *(Note: `1.0` must also be rejected in Python and typed languages, but is omitted from JSON because `JSON.parse` cannot distinguish `1.0` from `1`.)*

### 2. Non-finite floats & signed zero inputs
JSON cannot encode `NaN`, `+Infinity`, or `-Infinity`, and some JSON serializers normalize `-0.0` to `0.0`. Wherever these appear as inputs, they are encoded as tagged objects:

| JSON object | Meaning |
| --- | --- |
| `{"special": "nan"}` | IEEE 754 `NaN` |
| `{"special": "inf"}` | IEEE 754 `+Infinity` |
| `{"special": "-inf"}` | IEEE 754 `-Infinity` |
| `{"special": "-0.0"}` | IEEE 754 `-0.0` |

### 3. Non-negative zero assertions on outputs
Per [SPEC.md](../SPEC.md) §2.2, inverse formulas add `+ 0.0` to every output component so `-0.0` is never emitted (for example, on the equator `lat == +0.0`, `z == +0.0`, or polar apex `lon == +0.0`). Cases marked `"assert_no_negative_zero": true` require consumers to assert positive sign for every zero-valued output component (Python: `math.copysign(1.0, v) > 0`, JavaScript: `!Object.is(v, -0)`).

### 4. Error categories in `invalid.json`
Each invalid case carries `"error": "value_error"` or `"error": "type_error"`. Python tests assert the exact exception class (`ValueError` vs `TypeError`). Other languages should assert that the call throws or returns an error (rejecting the input cleanly).

## Tolerances ([SPEC.md](../SPEC.md) §5)

| Output type | Requirement |
| --- | --- |
| Codes (`from_lat_lon`, `from_xyz`, `parent`, `children`, `*_neighbors`, `normalize`, `format`, `to_uri`, `from_int`) | **Exact match** |
| Integers & booleans (`to_int`, `is_valid`) | **Exact match** |
| `(lat, lon)` (`to_lat_lon`, `bounds`, `boundary`) | **`<= 1e-12` degrees** per coordinate |
| Unit `(x, y, z)` (`to_xyz`, `bounds_xyz`, `boundary_xyz`) | **`<= 1e-14`** per component |

## Verifying Independently

Run both independent verifiers from the repository root using `just`:

```sh
just vectors::oracle   # 60-digit Decimal + exact Fraction oracle and JSON schema validator
just vectors::verify   # Zero-dependency Node.js ES module verifier (iterative neighbor, winding, reciprocity)
```

Or run the full drift, oracle, and Node.js check together:

```sh
just vectors::check
```

`oracle.py` validates every JSON envelope against `schemas/*.schema.json`, checks `spec_version` against [version.txt](../version.txt), and recomputes coordinate and geometry vectors using arbitrary-precision arithmetic without importing the Python reference SDK.

`verify.mjs` validates all five JSON files against [SPEC.md](../SPEC.md) in a second runtime/`libm`, verifies `schema_version` and `spec_version`, checks outward CCW winding and neighbor reciprocity, asserts `p = 1..16` coverage across `from_lat_lon`, `from_xyz`, `to_int`, and `from_int`, and exits `0` iff every check passes.

## Regenerating

From the repository root (or inside `test-vectors/` with `just generate`):

```sh
just vectors::generate
```

If `python` is not your desired interpreter, set the `PYTHON` environment variable:

```sh
PYTHON=/path/to/python just vectors::generate
```

`generate.py` uses fixed `random.Random` seeds, LF line endings, and ASCII-escaped Unicode, so re-running it produces byte-for-byte identical output.
