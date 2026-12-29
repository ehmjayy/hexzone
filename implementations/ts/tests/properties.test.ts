import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import * as hexzone from "../src/index.ts";
import type { Triangle, Vec3 } from "../src/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.resolve(__dirname, "../src");
const HEX = "0123456789abcdef";

/** Deterministic Mulberry32 PRNG for reproducible property tests. */
function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomCode(rng: () => number, precision: number): string {
  let code = String(1 + Math.floor(rng() * 8));
  for (let i = 1; i < precision; i++) {
    code += HEX[Math.floor(rng() * 16)];
  }
  return code;
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function dist(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function latLonToUnitXyz(lat: number, lon: number): Vec3 {
  const latR = (lat * Math.PI) / 180.0;
  const lonR = (lon * Math.PI) / 180.0;
  const c = Math.cos(latR);
  return [c * Math.cos(lonR), c * Math.sin(lonR), Math.sin(latR)];
}

function triangleAreaProxy(verts: Triangle<Vec3>): number {
  const [v0, v1, v2] = verts;
  const cp = cross(sub(v1, v0), sub(v2, v0));
  return 0.5 * Math.hypot(cp[0], cp[1], cp[2]);
}

function bitLength(n: bigint): number {
  if (n === 0n) return 0;
  return n.toString(2).length;
}

describe("Property, unit, high-precision, and browser-safety tests", () => {
  it("enforces prefix containment and monotonic precision (p = 1..16)", () => {
    const rng = makeRng(1337);
    for (let sample = 0; sample < 100; sample++) {
      const u = rng() * 2.0 - 1.0;
      const lat = (Math.asin(u) * 180.0) / Math.PI;
      const lon = rng() * 360.0 - 180.0;
      const fullCode = hexzone.fromLatLon(lat, lon, 16);
      assert.equal(fullCode.length, 16);

      let prevArea = Number.POSITIVE_INFINITY;
      let prevMaxR = Number.POSITIVE_INFINITY;
      for (let k = 1; k <= 16; k++) {
        const prefix = fullCode.slice(0, k);
        assert.equal(hexzone.fromLatLon(lat, lon, k), prefix);
        if (k > 1) {
          assert.equal(hexzone.parent(prefix), fullCode.slice(0, k - 1));
        } else {
          assert.equal(hexzone.parent(prefix), null);
        }
        const verts = hexzone.boundsXyz(prefix);
        const centroid = hexzone.toXyz(prefix);
        const area = triangleAreaProxy(verts);
        const maxR = Math.max(
          dist(verts[0], centroid),
          dist(verts[1], centroid),
          dist(verts[2], centroid),
        );
        assert.ok(area < prevArea, `area not strictly decreasing at p=${k} (${prefix})`);
        assert.ok(maxR < prevMaxR, `maxR not strictly decreasing at p=${k} (${prefix})`);
        prevArea = area;
        prevMaxR = maxR;
      }
    }
  });

  it("satisfies centroid re-encode identity and toXyz/toLatLon consistency (1e-14)", () => {
    const rng = makeRng(4242);
    for (let p = 1; p <= 16; p++) {
      for (let sample = 0; sample < 25; sample++) {
        const code = randomCode(rng, p);
        const [lat, lon] = hexzone.toLatLon(code);
        const xyz = hexzone.toXyz(code);

        assert.ok(lat >= -90.0 && lat <= 90.0, code);
        assert.ok(lon >= -180.0 && lon < 180.0, code);
        assert.ok(Math.abs(Math.hypot(xyz[0], xyz[1], xyz[2]) - 1.0) <= 1e-14, code);
        assert.equal(Object.is(lat, -0), false, `${code}: lat is -0`);
        assert.equal(Object.is(lon, -0), false, `${code}: lon is -0`);
        assert.equal(Object.is(xyz[0], -0), false, `${code}: x is -0`);
        assert.equal(Object.is(xyz[1], -0), false, `${code}: y is -0`);
        assert.equal(Object.is(xyz[2], -0), false, `${code}: z is -0`);

        assert.equal(hexzone.fromLatLon(lat, lon, p), code, `fromLatLon mismatch for ${code}`);
        assert.equal(hexzone.fromXyz(xyz[0], xyz[1], xyz[2], p), code, `fromXyz mismatch for ${code}`);

        const expectedXyz = latLonToUnitXyz(lat, lon);
        for (let i = 0; i < 3; i++) {
          assert.ok(
            Math.abs(xyz[i] - expectedXyz[i]) <= 1e-14,
            `${code}[${i}]: ${xyz[i]} vs ${expectedXyz[i]}`,
          );
        }
      }
    }
  });

  it("maintains outward CCW winding (p = 1, 2 exhaustive; p = 3..16 sampled)", () => {
    const checkOutward = (code: string): void => {
      const [v0, v1, v2] = hexzone.boundsXyz(code);
      const centroid = hexzone.toXyz(code);
      assert.ok(dot(cross(sub(v1, v0), sub(v2, v0)), centroid) > 0.0, `inward winding: ${code}`);
    };

    for (const o of "12345678") {
      checkOutward(o);
      for (const child of hexzone.children(o)) {
        checkOutward(child);
      }
    }

    const rng = makeRng(2025);
    for (let p = 3; p <= 16; p++) {
      for (let sample = 0; sample < 30; sample++) {
        checkOutward(randomCode(rng, p));
      }
    }
  });

  it("produces correct boundary counts, defaults, unclosed rings, and shared-edge symmetry", () => {
    const rng = makeRng(777);
    for (const p of [1, 2, 4, 8, 12, 16]) {
      const code = randomCode(rng, p);
      assert.deepEqual(hexzone.boundary(code), [...hexzone.bounds(code)]);
      assert.deepEqual(hexzone.boundary(code, 1), [...hexzone.bounds(code)]);
      assert.deepEqual(hexzone.boundaryXyz(code), [...hexzone.boundsXyz(code)]);
      assert.deepEqual(hexzone.boundaryXyz(code, 1), [...hexzone.boundsXyz(code)]);

      for (const n of [2, 3, 5, 8]) {
        const ring = hexzone.boundary(code, n);
        const ringXyz = hexzone.boundaryXyz(code, n);
        assert.equal(ring.length, 3 * n);
        assert.equal(ringXyz.length, 3 * n);
        assert.notDeepEqual(ring[0], ring[ring.length - 1], `ring should be unclosed (${code})`);
        assert.notDeepEqual(
          ringXyz[0],
          ringXyz[ringXyz.length - 1],
          `ringXyz should be unclosed (${code})`,
        );
        for (const v of ringXyz) {
          assert.ok(Math.abs(Math.hypot(v[0], v[1], v[2]) - 1.0) <= 1e-14);
        }
      }
    }

    const edgeKeys = (code: string, n: number): Set<string>[] => {
      const pts = hexzone.boundaryXyz(code, n);
      const edges: Set<string>[] = [];
      for (let e = 0; e < 3; e++) {
        const s = new Set<string>();
        for (let k = 0; k <= n; k++) {
          const [x, y, z] = pts[(e * n + k) % (3 * n)];
          s.add(`${Math.round(x * 1e12)},${Math.round(y * 1e12)},${Math.round(z * 1e12)}`);
        }
        edges.push(s);
      }
      return edges;
    };

    const setsEqual = (a: Set<string>, b: Set<string>): boolean => {
      if (a.size !== b.size) return false;
      for (const item of a) {
        if (!b.has(item)) return false;
      }
      return true;
    };

    for (const code of ["1", "3a", "59", "7f", "2b5c"]) {
      const myEdges = edgeKeys(code, 5);
      for (const nb of hexzone.edgeNeighbors(code)) {
        const nbEdges = edgeKeys(nb, 5);
        const matches = myEdges.filter((e) => nbEdges.some((ne) => setsEqual(e, ne)));
        assert.equal(matches.length, 1, `shared edge mismatch for ${code} <-> ${nb}`);
      }
    }
  });

  it("satisfies neighbor degree counts (3/6, 7/10 at all 24 p=2 corners, 9/12) and reciprocity", () => {
    const assertReciprocal = (code: string): void => {
      const edges = hexzone.edgeNeighbors(code);
      const verts = hexzone.vertexNeighbors(code);
      const all = hexzone.allNeighbors(code);

      assert.equal(new Set(edges).size, 3, `duplicate edge neighbors for ${code}`);
      assert.equal(edges.includes(code), false, `self in edgeNeighbors for ${code}`);
      assert.equal(verts.includes(code), false, `self in vertexNeighbors for ${code}`);
      assert.equal(all.includes(code), false, `self in allNeighbors for ${code}`);
      assert.deepEqual(verts, [...verts].sort(), `vertexNeighbors not sorted for ${code}`);
      assert.deepEqual(all, [...all].sort(), `allNeighbors not sorted for ${code}`);
      assert.deepEqual(
        [...new Set([...edges, ...verts])].sort(),
        all,
        `union mismatch for ${code}`,
      );

      for (const nb of edges) {
        assert.ok(hexzone.edgeNeighbors(nb).includes(code), `edge not reciprocal: ${code} <-> ${nb}`);
      }
      for (const nb of verts) {
        assert.ok(
          hexzone.vertexNeighbors(nb).includes(code),
          `vertex not reciprocal: ${code} <-> ${nb}`,
        );
      }
      for (const nb of all) {
        assert.ok(hexzone.allNeighbors(nb).includes(code), `all not reciprocal: ${code} <-> ${nb}`);
      }
    };

    // All 8 octants (p = 1): 3 vertex / 6 all
    for (const o of "12345678") {
      assert.equal(hexzone.vertexNeighbors(o).length, 3, o);
      assert.equal(hexzone.allNeighbors(o).length, 6, o);
      assertReciprocal(o);
    }

    // Exhaustive p = 2 (128 zones): exactly 24 corner-touching (7/10), rest interior (9/12)
    let cornerCount = 0;
    let interiorCount = 0;
    for (const o of "12345678") {
      for (const code of hexzone.children(o)) {
        const vLen = hexzone.vertexNeighbors(code).length;
        const aLen = hexzone.allNeighbors(code).length;
        if (code.endsWith("0") || code.endsWith("9") || code.endsWith("f")) {
          assert.equal(vLen, 7, `expected 7 vertex neighbors at corner ${code}`);
          assert.equal(aLen, 10, `expected 10 all neighbors at corner ${code}`);
          cornerCount += 1;
        } else {
          assert.equal(vLen, 9, `expected 9 vertex neighbors at interior ${code}`);
          assert.equal(aLen, 12, `expected 12 all neighbors at interior ${code}`);
          interiorCount += 1;
        }
        assertReciprocal(code);
      }
    }
    assert.equal(cornerCount, 24);
    assert.equal(interiorCount, 104);

    // Sampled reciprocity across p = 3..16
    const rng = makeRng(9001);
    for (let p = 3; p <= 16; p++) {
      for (let i = 0; i < 10; i++) {
        const code = randomCode(rng, p);
        assertReciprocal(code);
      }
    }
  });

  it("enforces FR-12 BigInt round-trips, hierarchy invariants, and strict type/range rejection", () => {
    const rng = makeRng(31415);
    for (let p = 1; p <= 16; p++) {
      for (let i = 0; i < 25; i++) {
        const code = randomCode(rng, p);
        const id = hexzone.toInt(code);
        assert.equal(typeof id, "bigint");
        assert.equal(hexzone.fromInt(id), code);
        assert.equal(Math.ceil(bitLength(id) / 4), p);
        const par = hexzone.parent(code);
        if (par === null) {
          assert.equal(id >> 4n, 0n);
        } else {
          assert.equal(id >> 4n, hexzone.toInt(par));
        }
      }
    }

    // Strict type rejections for fromInt
    for (const bad of [1, 0, -1, 1.5, true, false, "1", "0x1", null, undefined, {}, []]) {
      assert.throws(() => hexzone.fromInt(bad as unknown as bigint), TypeError);
    }

    // Range & leading-nibble rejections for fromInt
    for (const bad of [0n, -1n, 1n << 64n, (1n << 64n) - 1n]) {
      assert.throws(() => hexzone.fromInt(bad), RangeError);
    }
    for (let lead = 9n; lead <= 15n; lead++) {
      assert.throws(() => hexzone.fromInt(lead), RangeError);
      assert.throws(() => hexzone.fromInt(lead << 60n), RangeError);
    }
  });

  it("supports best-effort coords above p=16 and iterative hierarchy/neighbors at p=2000", () => {
    for (const p of [17, 20, 24]) {
      const code = hexzone.fromLatLon(37.7749, -122.4194, p);
      assert.equal(code.length, p);
      assert.equal(hexzone.isValid(code), true);
      const [lat, lon] = hexzone.toLatLon(code);
      assert.ok(Math.abs(lat - 37.7749) < 1e-6);
      assert.ok(Math.abs(lon - -122.4194) < 1e-6);
      const xyz = hexzone.toXyz(code);
      assert.ok(Math.abs(Math.hypot(xyz[0], xyz[1], xyz[2]) - 1.0) <= 1e-14);
      const codeXyz = hexzone.fromXyz(xyz[0], xyz[1], xyz[2], p);
      assert.equal(codeXyz.length, p);
      assert.equal(hexzone.isValid(codeXyz), true);
    }

    // Deep iterative operations at p = 2000 (triggers full carry across all 1999 sub-digits)
    const p = 2000;
    const westEdge = "1" + "0".repeat(p - 1);
    const eastEdge = "4" + "f".repeat(p - 1);
    const baseEdge = "2" + "9".repeat(p - 1);

    const [w1, e1, b1] = hexzone.edgeNeighbors(westEdge);
    assert.equal(w1, "4" + "0".repeat(p - 1));
    assert.equal(e1.length, p);
    assert.equal(b1.length, p);
    assert.equal(hexzone.edgeNeighbors(w1)[1], westEdge);

    const [w2, e2, b2] = hexzone.edgeNeighbors(eastEdge);
    assert.equal(w2.length, p);
    assert.equal(e2, "1" + "9".repeat(p - 1));
    assert.equal(b2, "8" + "f".repeat(p - 1));
    assert.equal(hexzone.edgeNeighbors(e2)[0], eastEdge);
    assert.equal(hexzone.edgeNeighbors(b2)[2], eastEdge);

    assert.equal(hexzone.edgeNeighbors(baseEdge)[2], "6" + "9".repeat(p - 1));
    assert.equal(hexzone.vertexNeighbors(westEdge).length, 7);
    assert.equal(hexzone.allNeighbors(westEdge).length, 10);

    assert.equal(hexzone.parent(westEdge), "1" + "0".repeat(p - 2));
    assert.equal(hexzone.children(westEdge).length, 16);
    const formatted = hexzone.format(westEdge);
    assert.equal(hexzone.normalize(formatted), westEdge);
    assert.throws(() => hexzone.toInt(westEdge), RangeError);
  });

  it("ensures canonical format check and strict normalization rules", () => {
    const raw = "1A4C9-E2B70 F3";
    const norm = hexzone.normalize(raw);
    assert.equal(norm, "1a4c9e2b70f3");
    assert.notEqual(raw, norm);
    assert.equal(norm, hexzone.normalize(norm));
    assert.equal(hexzone.format(norm), "\u25b31a4c9-e2b70-f3");
    assert.equal(hexzone.isValid(raw), true);
    assert.equal(hexzone.isValid(norm), true);
    assert.equal(hexzone.isValid("1\t2"), false);
    assert.equal(hexzone.isValid("0x12"), false);
    assert.equal(hexzone.isValid(123), false);
    assert.equal(hexzone.isValid("12-"), true);
    assert.equal(hexzone.isValid("- -"), false);
  });

  it("keeps src/ strictly browser-safe (no node: imports, process, or Buffer)", () => {
    const files = fs.readdirSync(SRC_DIR).filter((name) => name.endsWith(".ts"));
    assert.ok(files.length >= 4, "expected src/*.ts files");
    for (const file of files) {
      const content = fs.readFileSync(path.join(SRC_DIR, file), "utf8");
      assert.doesNotMatch(content, /["']node:/, `${file} imports a node: builtin`);
      assert.doesNotMatch(content, /\bprocess\b/, `${file} references process`);
      assert.doesNotMatch(content, /\bBuffer\b/, `${file} references Buffer`);
    }
  });

  it("handles boundary longitudes, poles, extreme finite xyz vectors, and unsafe integers", () => {
    const boundaryLons = [-180.0, -90.0, 0.0, 90.0, 180.0];
    const deltas = [-1e-15, -1e-12, 0.0, 1e-12, 1e-15];
    for (const lon of boundaryLons) {
      for (const delta of deltas) {
        const clamped = Math.max(-180.0, Math.min(180.0, lon + delta));
        for (const lat of [-90.0, -45.0, 0.0, 45.0, 90.0]) {
          const code = hexzone.fromLatLon(lat, clamped, 16);
          assert.equal(code.length, 16);
          assert.equal(hexzone.isValid(code), true);
        }
      }
    }

    const scales = [Number.MIN_VALUE, 1e-300, 1e-150, 1.0, 1e150, 1e300, Number.MAX_VALUE / 2];
    for (const s of scales) {
      const code = hexzone.fromXyz(s, -s, s, 12);
      assert.equal(code.length, 12);
      assert.equal(hexzone.isValid(code), true);
      assert.equal(hexzone.fromXyz(0, 0, s, 8), "10000000");
      assert.equal(hexzone.fromXyz(0, 0, -s, 8), "50000000");
    }

    // assertPositiveInt must reject unsafe integers (> Number.MAX_SAFE_INTEGER)
    assert.throws(() => hexzone.fromLatLon(0, 0, Number.MAX_SAFE_INTEGER + 1), RangeError);
    assert.throws(() => hexzone.boundary("1", Number.MAX_SAFE_INTEGER + 1), RangeError);
  });
});
