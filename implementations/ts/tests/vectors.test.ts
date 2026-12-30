import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import * as hexzone from "../src/index.ts";
import type { LatLon, Vec3 } from "../src/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VECTORS_DIR = path.resolve(__dirname, "../../../test-vectors");

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function loadJson<T>(filename: string): T {
  const data = JSON.parse(fs.readFileSync(path.join(VECTORS_DIR, filename), "utf8")) as Record<string, unknown>;
  assert.equal(data.schema_version, "1.0", `${filename}: unexpected schema_version`);
  assert.equal(typeof data.spec_version, "string", `${filename}: missing spec_version`);
  assert.match(data.spec_version as string, SEMVER_RE, `${filename}: invalid spec_version semver`);
  return data as T;
}

function decodeSpecialNumber(val: unknown): unknown {
  if (val !== null && typeof val === "object" && !Array.isArray(val) && "special" in val) {
    const tag = (val as { special: string }).special;
    switch (tag) {
      case "nan":
        return Number.NaN;
      case "inf":
        return Number.POSITIVE_INFINITY;
      case "-inf":
        return Number.NEGATIVE_INFINITY;
      case "-0.0":
        return -0.0;
      default:
        throw new Error(`Unknown special float tag: ${JSON.stringify(val)}`);
    }
  }
  return val;
}

function decodeBigIntTag(val: unknown): unknown {
  if (val !== null && typeof val === "object" && !Array.isArray(val) && "bigint" in val) {
    return BigInt((val as { bigint: string }).bigint);
  }
  return val;
}

function expectedErrorCtor(kind: "value_error" | "type_error"): TypeErrorConstructor | RangeErrorConstructor {
  return kind === "type_error" ? TypeError : RangeError;
}

function expectedPositiveIntErrorCtor(
  kind: "value_error" | "type_error",
  value: unknown,
): TypeErrorConstructor | RangeErrorConstructor {
  // JS has no separate int/float types: non-finite numbers and -0.0 throw RangeError.
  if (typeof value === "number" && (!Number.isFinite(value) || Object.is(value, -0))) {
    return RangeError;
  }
  return expectedErrorCtor(kind);
}

function assertNoNegativeZero(values: readonly number[], label: string): void {
  for (let i = 0; i < values.length; i++) {
    assert.equal(Object.is(values[i], -0), false, `${label}: component ${i} emitted -0`);
  }
}

function assertAllPrecisions(seen: Set<number>, label: string): void {
  const missing: number[] = [];
  for (let p = 1; p <= 16; p++) {
    if (!seen.has(p)) missing.push(p);
  }
  assert.deepEqual(missing, [], `${label} missing precisions`);
}

// Track maximum observed float deltas against the canonical vectors.
const stats = {
  maxLatDelta: 0.0,
  maxLatCase: "",
  maxLonDelta: 0.0,
  maxLonCase: "",
  maxXyzDelta: 0.0,
  maxXyzCase: "",
  nonZeroLatLon: 0,
  nonZeroXyz: 0,
};

function assertLatLonClose(
  actual: LatLon,
  expected: [number, number],
  tol: number,
  label: string,
  noNegZero?: boolean,
): void {
  const dLat = Math.abs(actual[0] - expected[0]);
  const dLon = Math.abs(actual[1] - expected[1]);
  if (dLat > 0 || dLon > 0) stats.nonZeroLatLon += 1;
  if (dLat > stats.maxLatDelta) {
    stats.maxLatDelta = dLat;
    stats.maxLatCase = label;
  }
  if (dLon > stats.maxLonDelta) {
    stats.maxLonDelta = dLon;
    stats.maxLonCase = label;
  }
  assert.ok(
    Number.isFinite(dLat) && dLat <= tol,
    `${label}: |dLat|=${dLat.toExponential(3)} > ${tol} (actual=${actual[0]}, expected=${expected[0]})`,
  );
  assert.ok(
    Number.isFinite(dLon) && dLon <= tol,
    `${label}: |dLon|=${dLon.toExponential(3)} > ${tol} (actual=${actual[1]}, expected=${expected[1]})`,
  );
  if (noNegZero) {
    assertNoNegativeZero(actual, label);
  }
}

function assertXyzClose(
  actual: Vec3,
  expected: [number, number, number],
  tol: number,
  label: string,
  noNegZero?: boolean,
): void {
  let maxD = 0.0;
  for (let i = 0; i < 3; i++) {
    const d = Math.abs(actual[i] - expected[i]);
    if (d > maxD) maxD = d;
  }
  if (maxD > 0) stats.nonZeroXyz += 1;
  if (maxD > stats.maxXyzDelta) {
    stats.maxXyzDelta = maxD;
    stats.maxXyzCase = label;
  }
  assert.ok(
    Number.isFinite(maxD) && maxD <= tol,
    `${label}: max |dXyz|=${maxD.toExponential(3)} > ${tol} (actual=${JSON.stringify(actual)}, expected=${JSON.stringify(expected)})`,
  );
  if (noNegZero) {
    assertNoNegativeZero(actual, label);
  }
}

const SNAKE_TO_CAMEL_CODE_APIS: Record<string, (code: string) => unknown> = {
  to_lat_lon: hexzone.toLatLon,
  decode: hexzone.decode,
  to_xyz: hexzone.toXyz,
  bounds: hexzone.bounds,
  bounds_xyz: hexzone.boundsXyz,
  boundary: hexzone.boundary,
  boundary_xyz: hexzone.boundaryXyz,
  parent: hexzone.parent,
  children: hexzone.children,
  edge_neighbors: hexzone.edgeNeighbors,
  vertex_neighbors: hexzone.vertexNeighbors,
  all_neighbors: hexzone.allNeighbors,
  format: hexzone.format,
  to_uri: hexzone.toUri,
  normalize: hexzone.normalize,
  to_int: hexzone.toInt,
};

interface CoordinatesFile {
  tolerances: { lat_lon_deg: number; xyz: number };
  from_lat_lon: Array<{
    lat: unknown;
    lon: unknown;
    precision: number;
    expected: string;
    description: string;
  }>;
  from_xyz: Array<{
    x: unknown;
    y: unknown;
    z: unknown;
    precision: number;
    expected: string;
    description: string;
  }>;
  to_lat_lon: Array<{
    code: string;
    expected: [number, number];
    assert_no_negative_zero?: boolean;
    description: string;
  }>;
  to_xyz: Array<{
    code: string;
    expected: [number, number, number];
    assert_no_negative_zero?: boolean;
    description: string;
  }>;
}

interface GeometryFile {
  tolerances: { lat_lon_deg: number; xyz: number };
  bounds: Array<{
    code: string;
    expected: [number, number][];
    assert_no_negative_zero?: boolean;
    description: string;
  }>;
  bounds_xyz: Array<{
    code: string;
    expected: [number, number, number][];
    assert_no_negative_zero?: boolean;
    description: string;
  }>;
  boundary: Array<{
    code: string;
    segments_per_edge: number;
    expected: [number, number][];
    assert_no_negative_zero?: boolean;
    description: string;
  }>;
  boundary_xyz: Array<{
    code: string;
    segments_per_edge: number;
    expected: [number, number, number][];
    assert_no_negative_zero?: boolean;
    description: string;
  }>;
  shared_edge_pairs: Array<{
    a: string;
    b: string;
    segments_per_edge: number;
    description: string;
  }>;
}

interface NeighborsFile {
  parent: Array<{ code: string; expected: string | null; description: string }>;
  children: Array<{ code: string; expected: string[]; description: string }>;
  neighbors: Array<{
    code: string;
    edge_neighbors: [string, string, string];
    vertex_neighbors: string[];
    all_neighbors: string[];
    description: string;
  }>;
}

interface CodecFile {
  normalize: Array<{ input: string; expected: string; description: string }>;
  is_valid: Array<{ input: unknown; expected: boolean; description: string }>;
  format: Array<{ input: string; expected: string; description: string }>;
  to_uri: Array<{ input: string; expected: string; description: string }>;
  to_int: Array<{
    code: string;
    precision: number;
    expected: string;
    expected_hex: string;
    description: string;
  }>;
  from_int: Array<{
    precision: number;
    input: string;
    input_hex: string;
    expected: string;
    description: string;
  }>;
}

interface InvalidFile {
  code_accepting_apis: string[];
  from_lat_lon: Array<{
    lat: unknown;
    lon: unknown;
    precision: unknown;
    error: "value_error" | "type_error";
    description: string;
  }>;
  from_xyz: Array<{
    x: unknown;
    y: unknown;
    z: unknown;
    precision: unknown;
    error: "value_error" | "type_error";
    description: string;
  }>;
  boundary_segments: Array<{
    code: string;
    segments_per_edge: unknown;
    error: "value_error" | "type_error";
    description: string;
  }>;
  code_inputs: Array<{
    code: unknown;
    error: "value_error" | "type_error";
    description: string;
  }>;
  to_int: Array<{
    code: string;
    error: "value_error" | "type_error";
    description: string;
  }>;
  from_int: Array<{
    input: unknown;
    error: "value_error" | "type_error";
    description: string;
  }>;
}

describe("Canonical test vectors (test-vectors/*.json)", () => {
  after(() => {
    console.log(
      `[vectors] max |delta lat|=${stats.maxLatDelta.toExponential(3)} deg` +
        `${stats.maxLatCase ? ` (${stats.maxLatCase})` : ""}, ` +
        `max |delta lon|=${stats.maxLonDelta.toExponential(3)} deg` +
        `${stats.maxLonCase ? ` (${stats.maxLonCase})` : ""}, ` +
        `max |delta xyz|=${stats.maxXyzDelta.toExponential(3)}` +
        `${stats.maxXyzCase ? ` (${stats.maxXyzCase})` : ""}, ` +
        `non-zero diffs: latLon=${stats.nonZeroLatLon}, xyz=${stats.nonZeroXyz}`,
    );
  });

  it("validates coordinates.json (with p = 1..16 coverage)", () => {
    const coords = loadJson<CoordinatesFile>("coordinates.json");
    const latLonTol = coords.tolerances.lat_lon_deg;
    const xyzTol = coords.tolerances.xyz;
    const latLonPrecs = new Set<number>();
    const xyzPrecs = new Set<number>();

    for (const tc of coords.from_lat_lon) {
      latLonPrecs.add(tc.precision);
      const lat = decodeSpecialNumber(tc.lat) as number;
      const lon = decodeSpecialNumber(tc.lon) as number;
      assert.equal(hexzone.fromLatLon(lat, lon, tc.precision), tc.expected, tc.description);
      assert.equal(hexzone.encode(lat, lon, tc.precision), tc.expected, `encode: ${tc.description}`);
    }

    for (const tc of coords.from_xyz) {
      xyzPrecs.add(tc.precision);
      const x = decodeSpecialNumber(tc.x) as number;
      const y = decodeSpecialNumber(tc.y) as number;
      const z = decodeSpecialNumber(tc.z) as number;
      assert.equal(hexzone.fromXyz(x, y, z, tc.precision), tc.expected, tc.description);
    }

    for (const tc of coords.to_lat_lon) {
      const actual = hexzone.toLatLon(tc.code);
      assertLatLonClose(
        actual,
        tc.expected,
        latLonTol,
        `coordinates.json:to_lat_lon:${tc.description}`,
        tc.assert_no_negative_zero,
      );
      assert.deepEqual(hexzone.decode(tc.code), actual, `decode alias: ${tc.description}`);
    }

    for (const tc of coords.to_xyz) {
      const actual = hexzone.toXyz(tc.code);
      assertXyzClose(
        actual,
        tc.expected,
        xyzTol,
        `coordinates.json:to_xyz:${tc.description}`,
        tc.assert_no_negative_zero,
      );
    }

    assertAllPrecisions(latLonPrecs, "fromLatLon");
    assertAllPrecisions(xyzPrecs, "fromXyz");
  });

  it("validates geometry.json (bounds, boundary, shared_edge_pairs)", () => {
    const geom = loadJson<GeometryFile>("geometry.json");
    const latLonTol = geom.tolerances.lat_lon_deg;
    const xyzTol = geom.tolerances.xyz;

    for (const tc of geom.bounds) {
      const actual = hexzone.bounds(tc.code);
      assert.equal(actual.length, tc.expected.length, tc.description);
      for (let i = 0; i < actual.length; i++) {
        assertLatLonClose(
          actual[i],
          tc.expected[i],
          latLonTol,
          `geometry.json:bounds:${tc.description}[v${i}]`,
          tc.assert_no_negative_zero,
        );
      }
    }

    for (const tc of geom.bounds_xyz) {
      const actual = hexzone.boundsXyz(tc.code);
      assert.equal(actual.length, tc.expected.length, tc.description);
      for (let i = 0; i < actual.length; i++) {
        assertXyzClose(
          actual[i],
          tc.expected[i],
          xyzTol,
          `geometry.json:bounds_xyz:${tc.description}[v${i}]`,
          tc.assert_no_negative_zero,
        );
      }
    }

    for (const tc of geom.boundary) {
      const actual = hexzone.boundary(tc.code, tc.segments_per_edge);
      assert.equal(actual.length, tc.expected.length, tc.description);
      for (let i = 0; i < actual.length; i++) {
        assertLatLonClose(
          actual[i],
          tc.expected[i],
          latLonTol,
          `geometry.json:boundary:${tc.description}[v${i}]`,
          tc.assert_no_negative_zero,
        );
      }
      if (tc.segments_per_edge === 1) {
        assert.deepEqual(actual, hexzone.bounds(tc.code), `boundary(1) == bounds: ${tc.description}`);
      }
    }

    for (const tc of geom.boundary_xyz) {
      const actual = hexzone.boundaryXyz(tc.code, tc.segments_per_edge);
      assert.equal(actual.length, tc.expected.length, tc.description);
      for (let i = 0; i < actual.length; i++) {
        assertXyzClose(
          actual[i],
          tc.expected[i],
          xyzTol,
          `geometry.json:boundary_xyz:${tc.description}[v${i}]`,
          tc.assert_no_negative_zero,
        );
      }
      if (tc.segments_per_edge === 1) {
        assert.deepEqual(
          actual,
          hexzone.boundsXyz(tc.code),
          `boundaryXyz(1) == boundsXyz: ${tc.description}`,
        );
      }
    }

    for (const tc of geom.shared_edge_pairs) {
      const n = tc.segments_per_edge;
      const ringA = hexzone.boundaryXyz(tc.a, n);
      const ringB = hexzone.boundaryXyz(tc.b, n);
      const len = ringA.length;

      let matched = false;
      for (let edgeA = 0; edgeA < 3 && !matched; edgeA++) {
        const seqA: Vec3[] = [];
        for (let k = 0; k <= n; k++) seqA.push(ringA[(edgeA * n + k) % len]);
        for (let edgeB = 0; edgeB < 3 && !matched; edgeB++) {
          let ok = true;
          for (let k = 0; k <= n; k++) {
            const pA = seqA[k];
            const pB = ringB[(edgeB * n + (n - k)) % len];
            const maxD = Math.max(
              Math.abs(pA[0] - pB[0]),
              Math.abs(pA[1] - pB[1]),
              Math.abs(pA[2] - pB[2]),
            );
            if (maxD > xyzTol) {
              ok = false;
              break;
            }
          }
          if (ok) matched = true;
        }
      }
      assert.equal(
        matched,
        true,
        `shared_edge_pairs: ${tc.description} (${tc.a} <-> ${tc.b}, n=${n})`,
      );
    }
  });

  it("validates neighbors.json (parent, children, edge/vertex/all neighbors)", () => {
    const nbrs = loadJson<NeighborsFile>("neighbors.json");

    for (const tc of nbrs.parent) {
      assert.equal(hexzone.parent(tc.code), tc.expected, tc.description);
    }

    for (const tc of nbrs.children) {
      assert.deepEqual(hexzone.children(tc.code), tc.expected, tc.description);
    }

    for (const tc of nbrs.neighbors) {
      assert.deepEqual(hexzone.edgeNeighbors(tc.code), tc.edge_neighbors, `edge: ${tc.description}`);
      assert.deepEqual(
        hexzone.vertexNeighbors(tc.code),
        tc.vertex_neighbors,
        `vertex: ${tc.description}`,
      );
      assert.deepEqual(hexzone.allNeighbors(tc.code), tc.all_neighbors, `all: ${tc.description}`);
    }
  });

  it("validates codec.json (normalize, isValid, format, toInt, fromInt with p = 1..16 coverage)", () => {
    const codec = loadJson<CodecFile>("codec.json");
    const toIntPrecs = new Set<number>();
    const fromIntPrecs = new Set<number>();

    for (const tc of codec.normalize) {
      assert.equal(hexzone.normalize(tc.input), tc.expected, tc.description);
    }

    for (const tc of codec.is_valid) {
      assert.equal(hexzone.isValid(tc.input), tc.expected, tc.description);
    }

    for (const tc of codec.format) {
      assert.equal(hexzone.format(tc.input), tc.expected, tc.description);
    }

    for (const tc of codec.to_uri) {
      assert.equal(hexzone.toUri(tc.input), tc.expected, tc.description);
    }

    for (const tc of codec.to_int) {
      toIntPrecs.add(tc.precision);
      const actual = hexzone.toInt(tc.code);
      assert.equal(actual, BigInt(tc.expected), `toInt decimal: ${tc.description}`);
      assert.equal(actual, BigInt(tc.expected_hex), `toInt hex: ${tc.description}`);
    }

    for (const tc of codec.from_int) {
      fromIntPrecs.add(tc.precision);
      assert.equal(hexzone.fromInt(BigInt(tc.input)), tc.expected, `fromInt decimal: ${tc.description}`);
      assert.equal(hexzone.fromInt(BigInt(tc.input_hex)), tc.expected, `fromInt hex: ${tc.description}`);
    }

    assertAllPrecisions(toIntPrecs, "toInt");
    assertAllPrecisions(fromIntPrecs, "fromInt");
  });

  it("validates invalid.json across all 16 code-accepting APIs and strict error classes", () => {
    const invalid = loadJson<InvalidFile>("invalid.json");

    for (const tc of invalid.from_lat_lon) {
      const lat = decodeSpecialNumber(tc.lat) as number;
      const lon = decodeSpecialNumber(tc.lon) as number;
      const prec = decodeSpecialNumber(tc.precision) as number;
      assert.throws(
        () => hexzone.fromLatLon(lat, lon, prec),
        expectedPositiveIntErrorCtor(tc.error, prec),
        `fromLatLon: ${tc.description}`,
      );
      assert.throws(
        () => hexzone.encode(lat, lon, prec),
        expectedPositiveIntErrorCtor(tc.error, prec),
        `encode: ${tc.description}`,
      );
    }

    for (const tc of invalid.from_xyz) {
      const x = decodeSpecialNumber(tc.x) as number;
      const y = decodeSpecialNumber(tc.y) as number;
      const z = decodeSpecialNumber(tc.z) as number;
      const prec = decodeSpecialNumber(tc.precision) as number;
      assert.throws(
        () => hexzone.fromXyz(x, y, z, prec),
        expectedPositiveIntErrorCtor(tc.error, prec),
        `fromXyz: ${tc.description}`,
      );
    }

    for (const tc of invalid.boundary_segments) {
      const seg = decodeSpecialNumber(tc.segments_per_edge) as number;
      assert.throws(
        () => hexzone.boundary(tc.code, seg),
        expectedPositiveIntErrorCtor(tc.error, seg),
        `boundary: ${tc.description}`,
      );
      assert.throws(
        () => hexzone.boundaryXyz(tc.code, seg),
        expectedPositiveIntErrorCtor(tc.error, seg),
        `boundaryXyz: ${tc.description}`,
      );
    }

    assert.equal(invalid.code_accepting_apis.length, 16, "expected 16 code-accepting APIs");
    for (const apiName of invalid.code_accepting_apis) {
      const fn = SNAKE_TO_CAMEL_CODE_APIS[apiName];
      assert.equal(typeof fn, "function", `missing mapping for ${apiName}`);
      for (const tc of invalid.code_inputs) {
        assert.throws(
          () => fn(tc.code as string),
          expectedErrorCtor(tc.error),
          `${apiName}: ${tc.description}`,
        );
      }
    }

    for (const tc of invalid.to_int) {
      assert.throws(
        () => hexzone.toInt(tc.code),
        expectedErrorCtor(tc.error),
        `toInt: ${tc.description}`,
      );
    }

    for (const tc of invalid.from_int) {
      const val = decodeBigIntTag(tc.input) as bigint;
      assert.throws(
        () => hexzone.fromInt(val),
        expectedErrorCtor(tc.error),
        `fromInt: ${tc.description}`,
      );
    }
  });
});
