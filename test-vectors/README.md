# Hexzone v1 Canonical Test Vectors

Shared, language-agnostic test vectors validating conformance with [SPEC.md](../SPEC.md) §5 and [REQUIREMENTS.md](../REQUIREMENTS.md) **V-2**.

- **Schema version:** `1.0`
- **Generator:** [generate.py](generate.py) (Python standard library only, deterministic fixed seeds)

## File Layout

| File | Contents |
| --- | --- |
| `coordinates.json` | `from_lat_lon`, `from_xyz`, `to_lat_lon`, `to_xyz`: poles, equator (`0.0` / `-0.0`), octant meridians, `+180` wrap, exact dyadic / `u + v == 1` boundaries, landmarks, extreme finite `xyz` scales, and seeded random points across every precision `1..16`. |
| `geometry.json` | `bounds`, `bounds_xyz`, `boundary`, `boundary_xyz`, and `shared_edge_pairs`: all 8 octants, upright & inverted zones, pole-touching apex `(±90.0, 0.0)` / `(0.0, 0.0, ±1.0)`, equator-touching `lat == +0.0`, closed antimeridian `[90, 180]` / `[-180, -90]`, `segments_per_edge` `1`/`2`/`4`, shared-edge opposite-direction symmetry, and precisions `1..16`. |
| `neighbors.json` | `parent`, `children`, and `neighbors` (`edge_neighbors`, `vertex_neighbors`, `all_neighbors`): all 8 octants (`p = 1`), all 24 octahedral corner-touching zones (`p = 2`), representative corners (`p = 3..16`), interior upright/inverted/meridian/parent-edge/equator-crossing zones, and formatted input normalization. |
| `codec.json` | `normalize`, `is_valid` (including Unicode lookalikes and JSON-native non-strings), `format` (every length `1..16`, extended `17`/`20`/`21`, formatted input), and `to_int`/`from_int` (FR-12, precisions `1..16` including around and above `2^53` up to `0x8fffffffffffffff`). |
| `invalid.json` | Error/rejection cases for `from_lat_lon`, `from_xyz`, `boundary`/`boundary_xyz` (`segments_per_edge`), all 15 code-accepting APIs (`code_inputs`), `to_int` (`len > 16`), and `from_int` (`0`, negatives, `2^64`, `2^64 - 1`, all leading nibbles `9..f` across lengths `1..16`, and wrong JSON types). |

## JSON Portability Conventions

These rules ensure lossless parsing in both Python and JavaScript (`JSON.parse` / `BigInt`) without losing precision or conflating types:

### 1. Large integers (`to_int` / `from_int`)
JavaScript `Number` silently rounds integers outside `±(2^53 - 1)`, which breaks precisions `13–16` and `2^64`.
- In `codec.json`:
  - `to_int[].expected` and `from_int[].input` are **decimal strings** (e.g., `"10376293541461622783"`).
  - Matching `expected_hex` / `input_hex` fields (e.g., `"0x8fffffffffffffff"`) are provided for readability and cross-check.
- In `invalid.json` (`from_int`):
  - Integer inputs are **tagged objects**: `{"bigint": "<decimal>"}` (e.g., `{"bigint": "0"}`, `{"bigint": "18446744073709551616"}`).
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
Per [SPEC.md](../SPEC.md) §2.2, inverse formulas add `+ 0.0` to every output component so `-0.0` is never emitted (e.g., on the equator `lat == +0.0`, `z == +0.0`, or polar apex `lon == +0.0`). Cases marked `"assert_no_negative_zero": true` require consumers to assert positive sign for every zero-valued output component (Python: `math.copysign(1.0, v) > 0`, JavaScript: `!Object.is(v, -0)`).

### 4. Error categories in `invalid.json`
Each invalid case carries `"error": "value_error"` or `"error": "type_error"`. Python tests assert the exact exception class (`ValueError` vs `TypeError`). Other languages should assert that the call throws/returns an error (rejecting the input cleanly).

## Tolerances ([SPEC.md](../SPEC.md) §5)

| Output type | Requirement |
| --- | --- |
| Codes (`from_lat_lon`, `from_xyz`, `parent`, `children`, `*_neighbors`, `normalize`, `format`, `from_int`) | **Exact match** |
| Integers & booleans (`to_int`, `is_valid`) | **Exact match** |
| `(lat, lon)` (`to_lat_lon`, `bounds`, `boundary`) | **`<= 1e-12` degrees** per coordinate |
| Unit `(x, y, z)` (`to_xyz`, `bounds_xyz`, `boundary_xyz`) | **`<= 1e-14`** per component |

## Verifying Independently (Node.js)

[verify.mjs](verify.mjs) is a zero-dependency ES module verifier implemented directly from [SPEC.md](../SPEC.md) (without porting the Python reference implementation) to satisfy **NFR-1** and cross-check every canonical vector in a second runtime/`libm`:

```sh
just vectors::verify
```

It validates all five JSON files (`coordinates.json`, `geometry.json`, `neighbors.json`, `codec.json`, `invalid.json`), asserts `p = 1..16` coverage across `from_lat_lon`, `from_xyz`, `to_int`, and `from_int`, reports the maximum observed `(lat, lon)` and `(x, y, z)` deltas, and exits `0` iff every check passes.

## Regenerating

From `test-vectors/` using [`justfile`](justfile) (or from the repository root with `just vectors::generate`):

```sh
just generate
```

On Windows with the uv-managed interpreter used in this repo:

```powershell
$env:PYTHON = "C:\Users\txagg\AppData\Roaming\uv\python\cpython-3.14.7-windows-x86_64-none\python.exe"
just generate
```

`generate.py` uses fixed `random.Random` seeds, LF line endings, and ASCII-escaped Unicode, so re-running it produces byte-for-byte identical output.

> **Cross-language verification status:** All 5 canonical vector files have been independently cross-checked against [verify.mjs](verify.mjs) (Node.js `v26.15.1`), passing **3672/3672** checks with max observed deltas well inside [SPEC.md](../SPEC.md) §5 tolerances (`7.105e-15` deg latitude, `0.000e+0` deg longitude, `1.110e-16` Cartesian `xyz`).
