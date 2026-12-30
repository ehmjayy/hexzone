#!/usr/bin/env node
/**
 * Independent Hexzone v1 cross-language verifier for Node.js (zero dependencies).
 *
 * Implements the Hexzone algorithms directly from SPEC.md and validates every
 * canonical test vector in test-vectors/*.json to satisfy NFR-1 and cross-check
 * both the specification and the generated vectors outside Python.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HEX = "0123456789abcdef";
const DISPLAY_SYMBOL = "\u25b3";
const TRIANGLE_CHARS = "\u0394\u2206\u25b2\u25b3\u25b4\u25b5\u25b6\u25b7\u25bc\u25bd\u25be\u25bf\u25c0\u25c1\u25ec\u27c1";
const PREFIX_RE = new RegExp(`^ *(?:[Hh][Ee][Xx][Zz][Oo][Nn][Ee]:|[${TRIANGLE_CHARS}])`);
const ASCII_CODE_RE = /^[1-8][0-9a-fA-F]*$/;
const URI_SCHEME = "hexzone:";
const MAX_UINT64 = (1n << 64n) - 1n;
const HALF_PI = Math.PI / 2.0;
const DEG_TO_RAD = Math.PI / 180.0;
const RAD_TO_DEG = 180.0 / Math.PI;
const DEG_TO_HALF_RAD = Math.PI / 360.0;

// ---------------------------------------------------------------------------
// Input validation helpers (SPEC.md §3, §4, §4.1)
// ---------------------------------------------------------------------------

function assertFiniteNumber(value, name) {
  if (typeof value !== "number") {
    throw new TypeError(`${name} must be a number`);
  }
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be finite`);
  }
}

function assertPositiveInt(value, name) {
  if (typeof value !== "number") {
    throw new TypeError(`${name} must be an integer`);
  }
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be a finite integer >= 1`);
  }
  if (!Number.isInteger(value)) {
    throw new TypeError(`${name} must be an integer`);
  }
  if (value < 1) {
    throw new RangeError(`${name} must be >= 1`);
  }
}

// ---------------------------------------------------------------------------
// Codec utilities (SPEC.md §3, §4.2)
// ---------------------------------------------------------------------------

function normalize(code) {
  if (typeof code !== "string") {
    throw new TypeError("code must be a string");
  }
  // Optionally strip a single leading hexzone: URI scheme or Unicode triangle symbol.
  const body = code.replace(PREFIX_RE, "");
  // Strip ASCII hyphen ('-') and ASCII space (' ') only.
  const stripped = body.replace(/[- ]/g, "");
  // Validate strict ASCII hex BEFORE lowercasing to reject Unicode case-fold lookalikes.
  if (!ASCII_CODE_RE.test(stripped)) {
    throw new RangeError(`invalid Hexzone code: ${JSON.stringify(code)}`);
  }
  return stripped.toLowerCase();
}

function is_valid(code) {
  try {
    normalize(code);
    return true;
  } catch {
    return false;
  }
}

function format(code) {
  const c = normalize(code);
  const parts = [];
  if (c.length > 0) parts.push(c.slice(0, 5));
  if (c.length > 5) parts.push(c.slice(5, 10));
  if (c.length > 10) parts.push(c.slice(10, 12));
  for (let i = 12; i < c.length; i += 4) {
    parts.push(c.slice(i, i + 4));
  }
  return `${DISPLAY_SYMBOL}${parts.join("-")}`;
}

function to_uri(code) {
  return URI_SCHEME + normalize(code);
}

function to_int(code) {
  const c = normalize(code);
  if (c.length > 16) {
    throw new RangeError(`code precision ${c.length} exceeds uint64 limit of 16`);
  }
  return BigInt("0x" + c);
}

function from_int(n) {
  if (typeof n !== "bigint") {
    throw new TypeError("n must be a BigInt");
  }
  if (n <= 0n || n > MAX_UINT64) {
    throw new RangeError(`integer out of valid Hexzone uint64 range: ${n}`);
  }
  const hex = n.toString(16);
  const lead = hex[0];
  if (lead < "1" || lead > "8") {
    throw new RangeError(`invalid leading octant nibble '${lead}' in 0x${hex}`);
  }
  return hex;
}

// ---------------------------------------------------------------------------
// Subdivision & octant projection (SPEC.md §2.2, §2.3)
// ---------------------------------------------------------------------------

function encodeSubDigits(u, v, steps) {
  let out = "";
  for (let step = 0; step < steps; step++) {
    const U = 4.0 * u;
    const V = 4.0 * v;
    const r = Math.min(3, Math.floor(U + V));
    const i = Math.min(3, Math.floor(U));
    const j = Math.min(r - i, Math.floor(V));
    let c;
    if (i + j === r) {
      c = 2 * i;
      u = U - i;
      v = V - j;
    } else {
      c = 2 * i + 1;
      u = 1.0 - (V - j);
      v = 1.0 - (U - i);
    }
    out += HEX[r * r + c];
  }
  return out;
}

function from_lat_lon(lat, lon, precision) {
  assertFiniteNumber(lat, "lat");
  assertFiniteNumber(lon, "lon");
  assertPositiveInt(precision, "precision");
  if (lat < -90.0 || lat > 90.0) {
    throw new RangeError(`lat out of range [-90, 90]: ${lat}`);
  }
  if (lon < -180.0 || lon > 180.0) {
    throw new RangeError(`lon out of range [-180, 180]: ${lon}`);
  }
  if (Math.abs(lat) === 90.0) {
    return (lat > 0.0 ? "1" : "5") + "0".repeat(precision - 1);
  }
  if (lon === 180.0) {
    lon = -180.0;
  }
  let q;
  let lonMin;
  if (lon < -90.0) {
    q = 0;
    lonMin = -180.0;
  } else if (lon < 0.0) {
    q = 1;
    lonMin = -90.0;
  } else if (lon < 90.0) {
    q = 2;
    lonMin = 0.0;
  } else {
    q = 3;
    lonMin = 90.0;
  }
  const octant = (lat < 0.0 ? 5 : 1) + q;
  const t = (lon - lonMin) / 90.0;
  const s = Math.SQRT2 * Math.sin((90.0 - Math.abs(lat)) * DEG_TO_HALF_RAD);
  const u = s * t;
  const v = s * (1.0 - t);
  return String(octant) + encodeSubDigits(u, v, precision - 1);
}

const encode = from_lat_lon;

function from_xyz(x, y, z, precision) {
  assertFiniteNumber(x, "x");
  assertFiniteNumber(y, "y");
  assertFiniteNumber(z, "z");
  assertPositiveInt(precision, "precision");
  if (x === 0.0 && y === 0.0 && z === 0.0) {
    throw new RangeError("zero vector cannot be encoded");
  }
  if (x === 0.0 && y === 0.0) {
    return (z > 0.0 ? "1" : "5") + "0".repeat(precision - 1);
  }
  let q;
  let t;
  if (x < 0.0 && y <= 0.0) {
    q = 0;
    t = Math.atan2(Math.abs(y), Math.abs(x)) / HALF_PI;
  } else if (x >= 0.0 && y < 0.0) {
    q = 1;
    t = Math.atan2(Math.abs(x), Math.abs(y)) / HALF_PI;
  } else if (x > 0.0 && y >= 0.0) {
    q = 2;
    t = Math.atan2(Math.abs(y), Math.abs(x)) / HALF_PI;
  } else {
    q = 3;
    t = Math.atan2(Math.abs(x), Math.abs(y)) / HALF_PI;
  }
  const octant = (z < 0.0 ? 5 : 1) + q;
  const m = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
  const xp = x / m;
  const yp = y / m;
  const zp = z / m;
  const rxy = Math.hypot(xp, yp);
  const norm = Math.hypot(rxy, zp);
  const s = (rxy / norm) / Math.sqrt(1.0 + Math.abs(zp) / norm);
  const u = s * t;
  const v = s * (1.0 - t);
  return String(octant) + encodeSubDigits(u, v, precision - 1);
}

function decodeDigitRC(digit) {
  const r = Math.floor(Math.sqrt(digit));
  const c = digit - r * r;
  return { r, c, i: c >> 1 };
}

function decodeToOctantUV(normCode, localU, localV) {
  let u = localU;
  let v = localV;
  let inv = 0;
  for (let idx = normCode.length - 1; idx >= 1; idx--) {
    const d = parseInt(normCode[idx], 16);
    const { r, c, i } = decodeDigitRC(d);
    if ((c & 1) === 0) {
      const j = r - i;
      u = (i + u) / 4.0;
      v = (j + v) / 4.0;
    } else {
      inv += 1;
      const j = r - 1 - i;
      const nu = (i + 1.0 - v) / 4.0;
      const nv = (j + 1.0 - u) / 4.0;
      u = nu;
      v = nv;
    }
  }
  return { octant: parseInt(normCode[0], 10), u, v, inv };
}

function uvToLatLon(octant, u, v) {
  const south = octant >= 5;
  const q = south ? octant - 5 : octant - 1;
  const lonMin = -180.0 + 90.0 * q;
  const s = Math.min(1.0, u + v);
  if (s === 0.0) {
    return [south ? -90.0 : 90.0, 0.0];
  }
  const zAbs = 1.0 - s * s;
  const r = s * Math.sqrt(2.0 - s * s);
  const lonDeg = (lonMin + 90.0 * (u / s)) + 0.0;
  const latAbs = Math.atan2(zAbs, r) * RAD_TO_DEG;
  const lat = (south ? -latAbs : latAbs) + 0.0;
  return [lat, lonDeg];
}

function uvToXYZ(octant, u, v) {
  const south = octant >= 5;
  const q = south ? octant - 5 : octant - 1;
  const lonMin = -180.0 + 90.0 * q;
  const s = Math.min(1.0, u + v);
  if (s === 0.0) {
    return [0.0, 0.0, south ? -1.0 : 1.0];
  }
  const zAbs = 1.0 - s * s;
  const r = s * Math.sqrt(2.0 - s * s);
  const lonDeg = lonMin + 90.0 * (u / s);
  const lonRad = lonDeg * DEG_TO_RAD;
  return [
    r * Math.cos(lonRad) + 0.0,
    r * Math.sin(lonRad) + 0.0,
    (south ? -zAbs : zAbs) + 0.0,
  ];
}

function to_lat_lon(code) {
  const c = normalize(code);
  const { octant, u, v } = decodeToOctantUV(c, 1.0 / 3.0, 1.0 / 3.0);
  return uvToLatLon(octant, u, v);
}

const decode = to_lat_lon;

function to_xyz(code) {
  const c = normalize(code);
  const { octant, u, v } = decodeToOctantUV(c, 1.0 / 3.0, 1.0 / 3.0);
  return uvToXYZ(octant, u, v);
}

// ---------------------------------------------------------------------------
// Zone bounds & boundary sampling (SPEC.md §4.1)
// ---------------------------------------------------------------------------

function cornerOctantUVs(normCode) {
  const a = decodeToOctantUV(normCode, 0.0, 0.0);
  const w = decodeToOctantUV(normCode, 0.0, 1.0);
  const e = decodeToOctantUV(normCode, 1.0, 0.0);
  const south = a.octant >= 5 ? 1 : 0;
  const parity = (a.inv + south) & 1;
  const ordered = parity === 0 ? [a, w, e] : [a, e, w];
  return { octant: a.octant, corners: ordered.map((pt) => [pt.u, pt.v]) };
}

function bounds(code) {
  const c = normalize(code);
  const { octant, corners } = cornerOctantUVs(c);
  return corners.map(([u, v]) => uvToLatLon(octant, u, v));
}

function bounds_xyz(code) {
  const c = normalize(code);
  const { octant, corners } = cornerOctantUVs(c);
  return corners.map(([u, v]) => uvToXYZ(octant, u, v));
}

function sampleBoundary(normCode, segmentsPerEdge) {
  assertPositiveInt(segmentsPerEdge, "segments_per_edge");
  const { octant, corners } = cornerOctantUVs(normCode);
  const n = segmentsPerEdge;
  const pts = [];
  for (let e = 0; e < 3; e++) {
    const a = corners[e];
    const b = corners[(e + 1) % 3];
    pts.push(a);
    for (let k = 1; k < n; k++) {
      pts.push([
        ((n - k) * a[0] + k * b[0]) / n,
        ((n - k) * a[1] + k * b[1]) / n,
      ]);
    }
  }
  return { octant, pts };
}

function boundary(code, segmentsPerEdge = 1) {
  const c = normalize(code);
  const { octant, pts } = sampleBoundary(c, segmentsPerEdge);
  return pts.map(([u, v]) => uvToLatLon(octant, u, v));
}

function boundary_xyz(code, segmentsPerEdge = 1) {
  const c = normalize(code);
  const { octant, pts } = sampleBoundary(c, segmentsPerEdge);
  return pts.map(([u, v]) => uvToXYZ(octant, u, v));
}

// ---------------------------------------------------------------------------
// Hierarchy & neighbors (SPEC.md §4.2)
// ---------------------------------------------------------------------------

function parent(code) {
  const c = normalize(code);
  return c.length === 1 ? null : c.slice(0, -1);
}

function children(code) {
  const c = normalize(code);
  const out = new Array(16);
  for (let d = 0; d < 16; d++) {
    out[d] = c + HEX[d];
  }
  return out;
}

function neighborRaw(code, edge) {
  const chars = code.split("");
  let len = chars.length;

  if (edge === 2) {
    while (len > 1) {
      const d = parseInt(chars[len - 1], 16);
      const { r, c } = decodeDigitRC(d);
      if ((c & 1) === 0) {
        if (r < 3) {
          chars[len - 1] = HEX[(r + 1) * (r + 1) + c + 1];
          return chars.join("");
        }
        len -= 1;
      } else {
        chars[len - 1] = HEX[(r - 1) * (r - 1) + c - 1];
        return chars.join("");
      }
    }
    const oct = parseInt(chars[0], 10);
    chars[0] = String(oct <= 4 ? oct + 4 : oct - 4);
    return chars.join("");
  }

  // Track depth where edge leaves parent (west: c === 0, east: c === 2*r)
  let crossedDepth = len;
  while (crossedDepth > 1) {
    const d = parseInt(chars[crossedDepth - 1], 16);
    const { r, c } = decodeDigitRC(d);
    if (edge === 0) {
      if (c > 0) {
        chars[crossedDepth - 1] = HEX[d - 1];
        break;
      }
    } else {
      if (c < 2 * r) {
        chars[crossedDepth - 1] = HEX[d + 1];
        break;
      }
    }
    crossedDepth -= 1;
  }

  const onOctEdge = crossedDepth === 1;
  if (onOctEdge) {
    const oct = parseInt(chars[0], 10);
    if (edge === 0) {
      chars[0] = String(oct === 1 ? 4 : oct === 5 ? 8 : oct - 1);
    } else {
      chars[0] = String(oct === 4 ? 1 : oct === 8 ? 5 : oct + 1);
    }
  }

  for (let k = crossedDepth; k < len; k++) {
    const d = parseInt(chars[k], 16);
    const { r } = decodeDigitRC(d);
    const nr = onOctEdge ? r : 3 - r;
    chars[k] = edge === 0 ? HEX[nr * nr + 2 * nr] : HEX[nr * nr];
  }
  return chars.join("");
}

function parityRaw(code) {
  const south = parseInt(code[0], 10) >= 5 ? 1 : 0;
  let inv = 0;
  for (let k = 1; k < code.length; k++) {
    if ((decodeDigitRC(parseInt(code[k], 16)).c & 1) === 1) {
      inv += 1;
    }
  }
  return (inv + south) & 1;
}

function edge_neighbors(code) {
  const c = normalize(code);
  return [neighborRaw(c, 0), neighborRaw(c, 1), neighborRaw(c, 2)];
}

const ENTERED_EDGE = [1, 0, 2];

function neighborSets(normCode) {
  const edges = [neighborRaw(normCode, 0), neighborRaw(normCode, 1), neighborRaw(normCode, 2)];
  const edgeSet = new Set(edges);
  const allSet = new Set();

  for (const startEdge of [0, 1, 2]) {
    let curr = normCode;
    let outEdge = startEdge;
    while (true) {
      const nxt = neighborRaw(curr, outEdge);
      if (nxt === normCode) break;
      allSet.add(nxt);
      const entered = ENTERED_EDGE[outEdge];
      const ring = parityRaw(nxt) === 0 ? [0, 2, 1] : [1, 2, 0];
      curr = nxt;
      outEdge = ring[(ring.indexOf(entered) + 1) % 3];
    }
  }

  const allSorted = Array.from(allSet).sort();
  const vertexSorted = allSorted.filter((x) => !edgeSet.has(x));
  return { edges, vertexSorted, allSorted };
}

function vertex_neighbors(code) {
  return neighborSets(normalize(code)).vertexSorted;
}

function all_neighbors(code) {
  return neighborSets(normalize(code)).allSorted;
}

const CODE_APIS = {
  to_lat_lon,
  decode,
  to_xyz,
  bounds,
  bounds_xyz,
  boundary,
  boundary_xyz,
  parent,
  children,
  edge_neighbors,
  vertex_neighbors,
  all_neighbors,
  format,
  to_uri,
  normalize,
  to_int,
};

// ---------------------------------------------------------------------------
// JSON decoding helpers (test-vectors/README.md)
// ---------------------------------------------------------------------------

function decodeSpecialNumber(val) {
  if (val !== null && typeof val === "object" && !Array.isArray(val) && "special" in val) {
    switch (val.special) {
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

function decodeBigIntTag(val) {
  if (val !== null && typeof val === "object" && !Array.isArray(val) && "bigint" in val) {
    return BigInt(val.bigint);
  }
  return val;
}

function loadJson(filename) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, filename), "utf8"));
}

// ---------------------------------------------------------------------------
// Verification runner
// ---------------------------------------------------------------------------

const failures = [];
let totalChecks = 0;
const stats = {
  maxLatDelta: 0.0,
  maxLatDeltaCase: "",
  maxLonDelta: 0.0,
  maxLonDeltaCase: "",
  maxXyzDelta: 0.0,
  maxXyzDeltaCase: "",
  nonZeroFloatDiffs: { latLon: 0, xyz: 0 },
};

function recordPass() {
  totalChecks += 1;
}

function recordFail(file, section, label, expected, actual, extra = "") {
  totalChecks += 1;
  failures.push({ file, section, label, expected, actual, extra });
}

function checkNoNegZero(values, file, section, label) {
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (Object.is(v, -0)) {
      recordFail(file, section, `${label} [component ${i}]`, "+0", "-0", "negative zero emitted");
      return;
    }
  }
  recordPass();
}

function checkLatLonPair(actual, expected, tol, file, section, label, noNegZero) {
  const dLat = Math.abs(actual[0] - expected[0]);
  const dLon = Math.abs(actual[1] - expected[1]);
  if (dLat > 0 || dLon > 0) stats.nonZeroFloatDiffs.latLon += 1;
  if (dLat > stats.maxLatDelta) {
    stats.maxLatDelta = dLat;
    stats.maxLatDeltaCase = `${file}:${section}:${label}`;
  }
  if (dLon > stats.maxLonDelta) {
    stats.maxLonDelta = dLon;
    stats.maxLonDeltaCase = `${file}:${section}:${label}`;
  }
  if (Number.isNaN(dLat) || Number.isNaN(dLon) || dLat > tol || dLon > tol) {
    recordFail(
      file,
      section,
      label,
      expected,
      actual,
      `delta=(${dLat.toExponential(3)}, ${dLon.toExponential(3)}) > ${tol}`
    );
  } else {
    recordPass();
  }
  if (noNegZero) {
    checkNoNegZero(actual, file, section, label);
  }
}

function checkXyzTriple(actual, expected, tol, file, section, label, noNegZero) {
  let maxD = 0.0;
  for (let i = 0; i < 3; i++) {
    const d = Math.abs(actual[i] - expected[i]);
    if (d > maxD) maxD = d;
  }
  if (maxD > 0) stats.nonZeroFloatDiffs.xyz += 1;
  if (maxD > stats.maxXyzDelta) {
    stats.maxXyzDelta = maxD;
    stats.maxXyzDeltaCase = `${file}:${section}:${label}`;
  }
  if (Number.isNaN(maxD) || maxD > tol) {
    recordFail(
      file,
      section,
      label,
      expected,
      actual,
      `maxDelta=${maxD.toExponential(3)} > ${tol}`
    );
  } else {
    recordPass();
  }
  if (noNegZero) {
    checkNoNegZero(actual, file, section, label);
  }
}

function checkExact(actual, expected, file, section, label) {
  try {
    assert.deepStrictEqual(actual, expected);
    recordPass();
  } catch {
    recordFail(file, section, label, expected, actual);
  }
}

function checkThrows(fn, file, section, label) {
  let threw = false;
  let result;
  try {
    result = fn();
  } catch {
    threw = true;
  }
  if (threw) {
    recordPass();
  } else {
    recordFail(file, section, label, "<throws>", result, "expected error but call succeeded");
  }
}

function assertAllPrecisions(precSet, label) {
  const missing = [];
  for (let p = 1; p <= 16; p++) {
    if (!precSet.has(p)) missing.push(p);
  }
  if (missing.length > 0) {
    recordFail("coverage", label, "precisions 1..16", "all 1..16", `missing ${JSON.stringify(missing)}`);
  } else {
    recordPass();
  }
}

const EXPECTED_SCHEMA_VERSION = "1.0";
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function checkEnvelope(doc, filename) {
  checkExact(doc.schema_version, EXPECTED_SCHEMA_VERSION, filename, "envelope", "schema_version");
  if (typeof doc.spec_version !== "string" || !SEMVER_RE.test(doc.spec_version)) {
    recordFail(filename, "envelope", "spec_version", "semver string", String(doc.spec_version));
  } else {
    recordPass();
  }
}

function checkOutwardWinding(verts, centroid, file, label) {
  const e1 = [verts[1][0] - verts[0][0], verts[1][1] - verts[0][1], verts[1][2] - verts[0][2]];
  const e2 = [verts[2][0] - verts[0][0], verts[2][1] - verts[0][1], verts[2][2] - verts[0][2]];
  const cross = [
    e1[1] * e2[2] - e1[2] * e2[1],
    e1[2] * e2[0] - e1[0] * e2[2],
    e1[0] * e2[1] - e1[1] * e2[0],
  ];
  const dot = cross[0] * centroid[0] + cross[1] * centroid[1] + cross[2] * centroid[2];
  if (dot > 0) {
    recordPass();
  } else {
    recordFail(file, "winding", label, "dot > 0", dot, "non-outward CCW winding");
  }
}

// ---------------------------------------------------------------------------
// 1. coordinates.json
// ---------------------------------------------------------------------------

const coords = loadJson("coordinates.json");
checkEnvelope(coords, "coordinates.json");
const latLonTol = coords.tolerances.lat_lon_deg;
const xyzTol = coords.tolerances.xyz;
const fromLatLonPrecs = new Set();
const fromXyzPrecs = new Set();

for (const tc of coords.from_lat_lon) {
  fromLatLonPrecs.add(tc.precision);
  const lat = decodeSpecialNumber(tc.lat);
  const lon = decodeSpecialNumber(tc.lon);
  const label = tc.description;
  checkExact(from_lat_lon(lat, lon, tc.precision), tc.expected, "coordinates.json", "from_lat_lon", label);
  checkExact(encode(lat, lon, tc.precision), tc.expected, "coordinates.json", "encode", label);
}

for (const tc of coords.from_xyz) {
  fromXyzPrecs.add(tc.precision);
  const x = decodeSpecialNumber(tc.x);
  const y = decodeSpecialNumber(tc.y);
  const z = decodeSpecialNumber(tc.z);
  checkExact(from_xyz(x, y, z, tc.precision), tc.expected, "coordinates.json", "from_xyz", tc.description);
}

for (const tc of coords.to_lat_lon) {
  const actual = to_lat_lon(tc.code);
  const decoded = decode(tc.code);
  checkLatLonPair(actual, tc.expected, latLonTol, "coordinates.json", "to_lat_lon", tc.description, tc.assert_no_negative_zero);
  checkExact(decoded, actual, "coordinates.json", "decode_alias", tc.description);
}

for (const tc of coords.to_xyz) {
  const actual = to_xyz(tc.code);
  checkXyzTriple(actual, tc.expected, xyzTol, "coordinates.json", "to_xyz", tc.description, tc.assert_no_negative_zero);
}

assertAllPrecisions(fromLatLonPrecs, "from_lat_lon");
assertAllPrecisions(fromXyzPrecs, "from_xyz");

// ---------------------------------------------------------------------------
// 2. geometry.json
// ---------------------------------------------------------------------------

const geom = loadJson("geometry.json");
checkEnvelope(geom, "geometry.json");
const geomLatLonTol = geom.tolerances.lat_lon_deg;
const geomXyzTol = geom.tolerances.xyz;

for (const tc of geom.bounds) {
  const actual = bounds(tc.code);
  if (actual.length !== tc.expected.length) {
    recordFail("geometry.json", "bounds", tc.description, tc.expected.length, actual.length, "vertex count mismatch");
    continue;
  }
  for (let i = 0; i < actual.length; i++) {
    checkLatLonPair(
      actual[i],
      tc.expected[i],
      geomLatLonTol,
      "geometry.json",
      "bounds",
      `${tc.description} [v${i}]`,
      tc.assert_no_negative_zero
    );
  }
}

for (const tc of geom.bounds_xyz) {
  const actual = bounds_xyz(tc.code);
  if (actual.length !== tc.expected.length) {
    recordFail("geometry.json", "bounds_xyz", tc.description, tc.expected.length, actual.length, "vertex count mismatch");
    continue;
  }
  for (let i = 0; i < actual.length; i++) {
    checkXyzTriple(
      actual[i],
      tc.expected[i],
      geomXyzTol,
      "geometry.json",
      "bounds_xyz",
      `${tc.description} [v${i}]`,
      tc.assert_no_negative_zero
    );
  }
  checkOutwardWinding(actual, to_xyz(tc.code), "geometry.json", tc.description);
}

for (const tc of geom.boundary) {
  const actual = boundary(tc.code, tc.segments_per_edge);
  if (actual.length !== tc.expected.length) {
    recordFail("geometry.json", "boundary", tc.description, tc.expected.length, actual.length, "vertex count mismatch");
    continue;
  }
  for (let i = 0; i < actual.length; i++) {
    checkLatLonPair(
      actual[i],
      tc.expected[i],
      geomLatLonTol,
      "geometry.json",
      "boundary",
      `${tc.description} [v${i}]`,
      tc.assert_no_negative_zero
    );
  }
  if (tc.segments_per_edge === 1) {
    checkExact(actual, bounds(tc.code), "geometry.json", "boundary_eq_bounds", tc.description);
  }
}

for (const tc of geom.boundary_xyz) {
  const actual = boundary_xyz(tc.code, tc.segments_per_edge);
  if (actual.length !== tc.expected.length) {
    recordFail("geometry.json", "boundary_xyz", tc.description, tc.expected.length, actual.length, "vertex count mismatch");
    continue;
  }
  for (let i = 0; i < actual.length; i++) {
    checkXyzTriple(
      actual[i],
      tc.expected[i],
      geomXyzTol,
      "geometry.json",
      "boundary_xyz",
      `${tc.description} [v${i}]`,
      tc.assert_no_negative_zero
    );
  }
  if (tc.segments_per_edge === 1) {
    checkExact(actual, bounds_xyz(tc.code), "geometry.json", "boundary_xyz_eq_bounds_xyz", tc.description);
  }
}

for (const tc of geom.shared_edge_pairs) {
  const n = tc.segments_per_edge;
  const ringA = boundary_xyz(tc.a, n);
  const ringB = boundary_xyz(tc.b, n);
  const len = ringA.length;

  let matched = false;
  for (let edgeA = 0; edgeA < 3 && !matched; edgeA++) {
    const seqA = [];
    for (let k = 0; k <= n; k++) seqA.push(ringA[(edgeA * n + k) % len]);
    for (let edgeB = 0; edgeB < 3 && !matched; edgeB++) {
      // Opposite-direction traversal means seqA[k] matches seqB[n - k].
      let ok = true;
      for (let k = 0; k <= n; k++) {
        const pA = seqA[k];
        const pB = ringB[(edgeB * n + (n - k)) % len];
        const maxD = Math.max(
          Math.abs(pA[0] - pB[0]),
          Math.abs(pA[1] - pB[1]),
          Math.abs(pA[2] - pB[2])
        );
        if (maxD > geomXyzTol) {
          ok = false;
          break;
        }
      }
      if (ok) matched = true;
    }
  }
  if (matched) {
    recordPass();
  } else {
    recordFail(
      "geometry.json",
      "shared_edge_pairs",
      `${tc.description} (${tc.a} <-> ${tc.b}, n=${n})`,
      "matching opposite-direction edge within 1e-14",
      "no matching reversed edge found"
    );
  }
}

// ---------------------------------------------------------------------------
// 3. neighbors.json
// ---------------------------------------------------------------------------

const nbrs = loadJson("neighbors.json");
checkEnvelope(nbrs, "neighbors.json");

for (const tc of nbrs.parent) {
  checkExact(parent(tc.code), tc.expected, "neighbors.json", "parent", tc.description);
}

for (const tc of nbrs.children) {
  checkExact(children(tc.code), tc.expected, "neighbors.json", "children", tc.description);
}

for (const tc of nbrs.neighbors) {
  const norm = normalize(tc.code);
  checkExact(edge_neighbors(tc.code), tc.edge_neighbors, "neighbors.json", "edge_neighbors", tc.description);
  checkExact(vertex_neighbors(tc.code), tc.vertex_neighbors, "neighbors.json", "vertex_neighbors", tc.description);
  checkExact(all_neighbors(tc.code), tc.all_neighbors, "neighbors.json", "all_neighbors", tc.description);
  // Reciprocity checks
  for (const nb of tc.edge_neighbors) {
    checkExact(edge_neighbors(nb).includes(norm), true, "neighbors.json", "edge_reciprocity", `${norm} <-> ${nb}`);
  }
  for (const nb of tc.vertex_neighbors) {
    checkExact(vertex_neighbors(nb).includes(norm), true, "neighbors.json", "vertex_reciprocity", `${norm} <-> ${nb}`);
  }
  for (const nb of tc.all_neighbors) {
    checkExact(all_neighbors(nb).includes(norm), true, "neighbors.json", "all_reciprocity", `${norm} <-> ${nb}`);
  }
}

// ---------------------------------------------------------------------------
// 4. codec.json
// ---------------------------------------------------------------------------

const codec = loadJson("codec.json");
checkEnvelope(codec, "codec.json");
const toIntPrecs = new Set();
const fromIntPrecs = new Set();

for (const tc of codec.normalize) {
  checkExact(normalize(tc.input), tc.expected, "codec.json", "normalize", tc.description);
}

for (const tc of codec.is_valid) {
  checkExact(is_valid(tc.input), tc.expected, "codec.json", "is_valid", tc.description);
}

for (const tc of codec.format) {
  checkExact(format(tc.input), tc.expected, "codec.json", "format", tc.description);
}

for (const tc of codec.to_uri) {
  checkExact(to_uri(tc.input), tc.expected, "codec.json", "to_uri", tc.description);
}

for (const tc of codec.to_int) {
  toIntPrecs.add(tc.precision);
  const actual = to_int(tc.code);
  const expectedDec = BigInt(tc.expected);
  const expectedHex = BigInt(tc.expected_hex);
  checkExact(actual, expectedDec, "codec.json", "to_int (decimal)", tc.description);
  checkExact(actual, expectedHex, "codec.json", "to_int (hex)", tc.description);
}

for (const tc of codec.from_int) {
  fromIntPrecs.add(tc.precision);
  const inputDec = BigInt(tc.input);
  const inputHex = BigInt(tc.input_hex);
  checkExact(from_int(inputDec), tc.expected, "codec.json", "from_int (decimal)", tc.description);
  checkExact(from_int(inputHex), tc.expected, "codec.json", "from_int (hex)", tc.description);
}

assertAllPrecisions(toIntPrecs, "to_int");
assertAllPrecisions(fromIntPrecs, "from_int");

// ---------------------------------------------------------------------------
// 5. invalid.json
// ---------------------------------------------------------------------------

const invalid = loadJson("invalid.json");
checkEnvelope(invalid, "invalid.json");

for (const tc of invalid.from_lat_lon) {
  const lat = decodeSpecialNumber(tc.lat);
  const lon = decodeSpecialNumber(tc.lon);
  const prec = decodeSpecialNumber(tc.precision);
  checkThrows(() => from_lat_lon(lat, lon, prec), "invalid.json", "from_lat_lon", tc.description);
}

for (const tc of invalid.from_xyz) {
  const x = decodeSpecialNumber(tc.x);
  const y = decodeSpecialNumber(tc.y);
  const z = decodeSpecialNumber(tc.z);
  const prec = decodeSpecialNumber(tc.precision);
  checkThrows(() => from_xyz(x, y, z, prec), "invalid.json", "from_xyz", tc.description);
}

for (const tc of invalid.boundary_segments) {
  const seg = decodeSpecialNumber(tc.segments_per_edge);
  checkThrows(() => boundary(tc.code, seg), "invalid.json", "boundary", tc.description);
  checkThrows(() => boundary_xyz(tc.code, seg), "invalid.json", "boundary_xyz", tc.description);
}

for (const apiName of invalid.code_accepting_apis) {
  const fn = CODE_APIS[apiName];
  if (typeof fn !== "function") {
    recordFail("invalid.json", "code_accepting_apis", apiName, "function", typeof fn, "missing API");
    continue;
  }
  for (const tc of invalid.code_inputs) {
    checkThrows(() => fn(tc.code), "invalid.json", `code_inputs:${apiName}`, tc.description);
  }
}

for (const tc of invalid.to_int) {
  checkThrows(() => to_int(tc.code), "invalid.json", "to_int", tc.description);
}

for (const tc of invalid.from_int) {
  const val = decodeBigIntTag(tc.input);
  checkThrows(() => from_int(val), "invalid.json", "from_int", tc.description);
}

// ---------------------------------------------------------------------------
// Summary report
// ---------------------------------------------------------------------------

console.log(`Hexzone Independent Node.js Verifier (Node ${process.version})`);
console.log("=".repeat(64));
console.log(`coordinates.json : from_lat_lon=${coords.from_lat_lon.length} (x2 w/ encode), from_xyz=${coords.from_xyz.length}, to_lat_lon=${coords.to_lat_lon.length} (x2 w/ decode), to_xyz=${coords.to_xyz.length}`);
console.log(`geometry.json    : bounds=${geom.bounds.length}, bounds_xyz=${geom.bounds_xyz.length}, boundary=${geom.boundary.length}, boundary_xyz=${geom.boundary_xyz.length}, shared_edge_pairs=${geom.shared_edge_pairs.length}`);
console.log(`neighbors.json   : parent=${nbrs.parent.length}, children=${nbrs.children.length}, neighbors=${nbrs.neighbors.length}`);
console.log(`codec.json       : normalize=${codec.normalize.length}, is_valid=${codec.is_valid.length}, format=${codec.format.length}, to_uri=${codec.to_uri.length}, to_int=${codec.to_int.length}, from_int=${codec.from_int.length}`);
console.log(`invalid.json     : from_lat_lon=${invalid.from_lat_lon.length}, from_xyz=${invalid.from_xyz.length}, boundary_segments=${invalid.boundary_segments.length}, code_inputs=${invalid.code_inputs.length}x${invalid.code_accepting_apis.length}, to_int=${invalid.to_int.length}, from_int=${invalid.from_int.length}`);
console.log("-".repeat(64));
console.log(`Max |delta lat|  : ${stats.maxLatDelta.toExponential(3)} deg (tol ${latLonTol})${stats.maxLatDeltaCase ? ` [${stats.maxLatDeltaCase}]` : ""}`);
console.log(`Max |delta lon|  : ${stats.maxLonDelta.toExponential(3)} deg (tol ${latLonTol})${stats.maxLonDeltaCase ? ` [${stats.maxLonDeltaCase}]` : ""}`);
console.log(`Max |delta xyz|  : ${stats.maxXyzDelta.toExponential(3)} (tol ${xyzTol})${stats.maxXyzDeltaCase ? ` [${stats.maxXyzDeltaCase}]` : ""}`);
console.log(`Non-zero diffs   : lat/lon=${stats.nonZeroFloatDiffs.latLon}, xyz=${stats.nonZeroFloatDiffs.xyz}`);
console.log(`Precision 1..16  : from_lat_lon, from_xyz, to_int, from_int checked`);
console.log(`Total checks     : ${totalChecks} (${totalChecks - failures.length} passed, ${failures.length} failed)`);

if (failures.length > 0) {
  console.log("=".repeat(64));
  console.log("FAILURES:");
  for (const f of failures) {
    const expStr = typeof f.expected === "bigint" ? `${f.expected}n` : JSON.stringify(f.expected);
    const actStr = typeof f.actual === "bigint" ? `${f.actual}n` : JSON.stringify(f.actual);
    console.log(`  [${f.file} :: ${f.section}] ${f.label}`);
    console.log(`    expected: ${expStr}`);
    console.log(`    actual  : ${actStr}${f.extra ? ` (${f.extra})` : ""}`);
  }
  process.exit(1);
}

console.log("STATUS: ALL CHECKS PASSED");
