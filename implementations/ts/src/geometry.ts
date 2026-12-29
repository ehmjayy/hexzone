/**
 * Hexzone coordinate conversions, zone bounds, and curved boundary sampling.
 *
 * Implements SPEC.md §2.2, §2.3, §4, and §4.1 (FR-6, FR-7, FR-8, FR-10, FR-15).
 */

import { assertFiniteNumber, assertPositiveInt, normalize } from "./codec.ts";

/** Spherical coordinates `[lat, lon]` in degrees. */
export type LatLon = [lat: number, lon: number];

/** Right-handed unit-sphere Cartesian vector `[x, y, z]`. */
export type Vec3 = [x: number, y: number, z: number];

/** Fixed 3-tuple of triangle corner vertices in outward-CCW order, local apex first. */
export type Triangle<T> = [T, T, T];

export const HEX = "0123456789abcdef";

const HALF_PI = Math.PI / 2.0;
const DEG_TO_RAD = Math.PI / 180.0;
const RAD_TO_DEG = 180.0 / Math.PI;
const COLAT_FACTOR = Math.PI / 360.0;
const SQRT2 = Math.SQRT2;

/** Precomputed `(row, col)` coordinates for subdivision digits `0..15`. */
export const RC: readonly (readonly [r: number, c: number])[] = Array.from(
  { length: 16 },
  (_, d) => {
    const r = Math.floor(Math.sqrt(d));
    return [r, d - r * r] as const;
  },
);

function encodeOctant(octant: number, u: number, v: number, precision: number): string {
  let out = String(octant);
  for (let step = 1; step < precision; step++) {
    const bigU = 4.0 * u;
    const bigV = 4.0 * v;
    const r = Math.min(3, Math.floor(bigU + bigV));
    const i = Math.min(3, Math.floor(bigU));
    const j = Math.min(r - i, Math.floor(bigV));
    let c: number;
    if (i + j === r) {
      c = 2 * i;
      u = bigU - i;
      v = bigV - j;
    } else {
      c = 2 * i + 1;
      u = 1.0 - (bigV - j);
      v = 1.0 - (bigU - i);
    }
    out += HEX[r * r + c];
  }
  return out;
}

function decodeUv(
  code: string,
  localU: number,
  localV: number,
): { octant: number; u: number; v: number; inv: number } {
  const octant = code.charCodeAt(0) - 48; // '1'..'8' -> 1..8
  let u = localU;
  let v = localV;
  let inv = 0;
  for (let idx = code.length - 1; idx >= 1; idx--) {
    const d = parseInt(code[idx], 16);
    const [r, c] = RC[d];
    const i = c >> 1;
    if ((c & 1) === 0) {
      const j = r - i;
      u = (i + u) / 4.0;
      v = (j + v) / 4.0;
    } else {
      inv += 1;
      const j = r - 1 - i;
      const nextU = (i + 1.0 - v) / 4.0;
      const nextV = (j + 1.0 - u) / 4.0;
      u = nextU;
      v = nextV;
    }
  }
  return { octant, u, v, inv };
}

/**
 * Return zone winding parity for a normalized canonical code:
 * `0` = north-pointing, `1` = south-pointing.
 */
export function parityRaw(code: string): 0 | 1 {
  const south = code.charCodeAt(0) - 48 >= 5 ? 1 : 0;
  let inv = 0;
  for (let idx = 1; idx < code.length; idx++) {
    inv ^= RC[parseInt(code[idx], 16)][1] & 1;
  }
  return (inv ^ south) as 0 | 1;
}

function uvToLatLon(octant: number, u: number, v: number): LatLon {
  const south = octant >= 5;
  const q = south ? octant - 5 : octant - 1;
  const lonMin = -180.0 + 90.0 * q;
  const s = Math.min(1.0, u + v);
  if (s === 0.0) {
    return [south ? -90.0 : 90.0, 0.0];
  }
  const zAbs = 1.0 - s * s;
  const r = s * Math.sqrt(2.0 - s * s);
  const lonDeg = lonMin + 90.0 * (u / s) + 0.0;
  const latAbs = Math.atan2(zAbs, r) * RAD_TO_DEG;
  const lat = (south ? -latAbs : latAbs) + 0.0;
  return [lat, lonDeg];
}

function uvToXyz(octant: number, u: number, v: number): Vec3 {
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

function cornerUvs(code: string): {
  octant: number;
  corners: Triangle<readonly [number, number]>;
} {
  const a = decodeUv(code, 0.0, 0.0);
  const w = decodeUv(code, 0.0, 1.0);
  const e = decodeUv(code, 1.0, 0.0);
  const south = a.octant >= 5 ? 1 : 0;
  const ptA = [a.u, a.v] as const;
  const ptW = [w.u, w.v] as const;
  const ptE = [e.u, e.v] as const;
  if (((a.inv + south) & 1) === 0) {
    return { octant: a.octant, corners: [ptA, ptW, ptE] };
  }
  return { octant: a.octant, corners: [ptA, ptE, ptW] };
}

function sampleBoundaryUvs(
  code: string,
  segmentsPerEdge: number,
): { octant: number; points: (readonly [number, number])[] } {
  const c = normalize(code);
  const n = assertPositiveInt(segmentsPerEdge, "segmentsPerEdge");
  const { octant, corners } = cornerUvs(c);
  const points: (readonly [number, number])[] = [];
  for (let edge = 0; edge < 3; edge++) {
    const a = corners[edge];
    const b = corners[(edge + 1) % 3];
    points.push(a);
    for (let k = 1; k < n; k++) {
      points.push([((n - k) * a[0] + k * b[0]) / n, ((n - k) * a[1] + k * b[1]) / n]);
    }
  }
  return { octant, points };
}

/**
 * Encode spherical `(lat, lon)` degrees at `precision` (`>= 1`) into a canonical Hexzone code.
 *
 * Deterministic across IEEE 754 `float64` implementations for `precision = 1..16`;
 * above `16`, operates best-effort (practical `float64` ceiling is around `p = 26`).
 * Normalizes `lon === +180` to `-180`.
 */
export function fromLatLon(lat: number, lon: number, precision: number): string {
  const latF = assertFiniteNumber(lat, "lat");
  let lonF = assertFiniteNumber(lon, "lon");
  const p = assertPositiveInt(precision, "precision");
  if (latF < -90.0 || latF > 90.0) {
    throw new RangeError(`lat must be in [-90, 90], got ${latF}`);
  }
  if (lonF < -180.0 || lonF > 180.0) {
    throw new RangeError(`lon must be in [-180, 180], got ${lonF}`);
  }
  if (lonF === 180.0) {
    lonF = -180.0;
  }
  if (latF === 90.0) {
    return "1" + "0".repeat(p - 1);
  }
  if (latF === -90.0) {
    return "5" + "0".repeat(p - 1);
  }
  let q: number;
  let lonMin: number;
  if (lonF < -90.0) {
    q = 0;
    lonMin = -180.0;
  } else if (lonF < 0.0) {
    q = 1;
    lonMin = -90.0;
  } else if (lonF < 90.0) {
    q = 2;
    lonMin = 0.0;
  } else {
    q = 3;
    lonMin = 90.0;
  }
  const octant = (latF < 0.0 ? 5 : 1) + q;
  const t = (lonF - lonMin) / 90.0;
  const s = SQRT2 * Math.sin((90.0 - Math.abs(latF)) * COLAT_FACTOR);
  const u = s * t;
  const v = s * (1.0 - t);
  return encodeOctant(octant, u, v, p);
}

/** Alias for {@link fromLatLon}. */
export const encode = fromLatLon;

/**
 * Decode a Hexzone `code` to its zone centroid `[lat, lon]` in degrees (`lat ∈ [-90, 90]`, `lon ∈ [-180, 180)`).
 */
export function toLatLon(code: string): LatLon {
  const c = normalize(code);
  const { octant, u, v } = decodeUv(c, 1.0 / 3.0, 1.0 / 3.0);
  return uvToLatLon(octant, u, v);
}

/** Alias for {@link toLatLon}. */
export const decode = toLatLon;

/**
 * Encode a nonzero 3D Cartesian vector `(x, y, z)` at `precision` (`>= 1`) into a canonical Hexzone code.
 *
 * Normalizes any nonzero finite vector to unit length.
 */
export function fromXyz(x: number, y: number, z: number, precision: number): string {
  const xf = assertFiniteNumber(x, "x");
  const yf = assertFiniteNumber(y, "y");
  const zf = assertFiniteNumber(z, "z");
  const p = assertPositiveInt(precision, "precision");
  if (xf === 0.0 && yf === 0.0 && zf === 0.0) {
    throw new RangeError("zero vector (0, 0, 0) cannot be encoded");
  }
  if (xf === 0.0 && yf === 0.0) {
    return (zf > 0.0 ? "1" : "5") + "0".repeat(p - 1);
  }
  let q: number;
  let t: number;
  if (xf < 0.0 && yf <= 0.0) {
    q = 0;
    t = Math.atan2(Math.abs(yf), Math.abs(xf)) / HALF_PI;
  } else if (xf >= 0.0 && yf < 0.0) {
    q = 1;
    t = Math.atan2(Math.abs(xf), Math.abs(yf)) / HALF_PI;
  } else if (xf > 0.0 && yf >= 0.0) {
    q = 2;
    t = Math.atan2(Math.abs(yf), Math.abs(xf)) / HALF_PI;
  } else {
    q = 3;
    t = Math.atan2(Math.abs(xf), Math.abs(yf)) / HALF_PI;
  }
  const octant = (zf < 0.0 ? 5 : 1) + q;
  const m = Math.max(Math.abs(xf), Math.abs(yf), Math.abs(zf));
  const xp = xf / m;
  const yp = yf / m;
  const zp = zf / m;
  const rxy = Math.hypot(xp, yp);
  const norm = Math.hypot(rxy, zp);
  const s = (rxy / norm) / Math.sqrt(1.0 + Math.abs(zp) / norm);
  const u = s * t;
  const v = s * (1.0 - t);
  return encodeOctant(octant, u, v, p);
}

/**
 * Decode a Hexzone `code` to its zone centroid as a unit-sphere Cartesian vector `[x, y, z]`.
 */
export function toXyz(code: string): Vec3 {
  const c = normalize(code);
  const { octant, u, v } = decodeUv(c, 1.0 / 3.0, 1.0 / 3.0);
  return uvToXyz(octant, u, v);
}

/**
 * Return the zone's 3 corner vertices as unclosed outward-CCW `[lat, lon]` tuples, local apex first.
 *
 * Preserves closed `[lonMin, lonMax]` intervals (`lon ∈ [-180, 180]`) without wrapping `+180` to `-180`.
 * Polar apexes return `[±90, 0]`.
 */
export function bounds(code: string): Triangle<LatLon> {
  const c = normalize(code);
  const { octant, corners } = cornerUvs(c);
  return [
    uvToLatLon(octant, corners[0][0], corners[0][1]),
    uvToLatLon(octant, corners[1][0], corners[1][1]),
    uvToLatLon(octant, corners[2][0], corners[2][1]),
  ];
}

/**
 * Return the zone's 3 corner vertices as unclosed outward-CCW unit-sphere vectors, local apex first.
 *
 * Polar apexes return `[0, 0, ±1]`.
 */
export function boundsXyz(code: string): Triangle<Vec3> {
  const c = normalize(code);
  const { octant, corners } = cornerUvs(c);
  return [
    uvToXyz(octant, corners[0][0], corners[0][1]),
    uvToXyz(octant, corners[1][0], corners[1][1]),
    uvToXyz(octant, corners[2][0], corners[2][1]),
  ];
}

/**
 * Sample the zone's unclosed outward-CCW boundary as `3 * segmentsPerEdge` `[lat, lon]` vertices
 * linearly interpolated in octant `(u, v)` space.
 */
export function boundary(code: string, segmentsPerEdge = 1): LatLon[] {
  const { octant, points } = sampleBoundaryUvs(code, segmentsPerEdge);
  return points.map(([u, v]) => uvToLatLon(octant, u, v));
}

/**
 * Sample the zone's unclosed outward-CCW boundary as `3 * segmentsPerEdge` unit-sphere vectors
 * linearly interpolated in octant `(u, v)` space.
 */
export function boundaryXyz(code: string, segmentsPerEdge = 1): Vec3[] {
  const { octant, points } = sampleBoundaryUvs(code, segmentsPerEdge);
  return points.map(([u, v]) => uvToXyz(octant, u, v));
}
