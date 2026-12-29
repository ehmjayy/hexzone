import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { allNeighbors, fromLatLon } from "hexzone";
import {
  ALL_OCTANTS,
  autoPrecisionForZoom,
  computeViewportGrid,
  zoneIntersectsViewport,
} from "../src/viewportGrid.ts";

describe("autoPrecisionForZoom", () => {
  it("is monotonically non-decreasing across zoom 0..24 and clamped sensibly", () => {
    let prev = autoPrecisionForZoom(0);
    assert.equal(prev, 1);
    for (let z = 0; z <= 24; z += 0.25) {
      const curr = autoPrecisionForZoom(z);
      assert.ok(curr >= prev, `zoom ${z} dropped precision from ${prev} to ${curr}`);
      assert.ok(curr >= 1 && curr <= 12, `zoom ${z} precision ${curr} out of [1, 12]`);
      prev = curr;
    }
    assert.equal(autoPrecisionForZoom(22), 12);
    assert.equal(autoPrecisionForZoom(24), 12);
  });

  it("handles non-finite zoom gracefully", () => {
    assert.equal(autoPrecisionForZoom(Number.NaN), 1);
    assert.equal(autoPrecisionForZoom(Number.POSITIVE_INFINITY), 1);
  });
});

describe("computeViewportGrid", () => {
  it("returns all 8 octants at precision 1", () => {
    const res = computeViewportGrid({
      bounds: { west: -10, south: -10, east: 10, north: 10 },
      center: { lat: 0, lon: 0 },
      zoom: 1,
    });
    assert.equal(res.precision, 1);
    assert.equal(res.capped, false);
    assert.deepEqual(res.codes, [...ALL_OCTANTS]);
  });

  it("returns unique, BFS-connected zones including the center seed", () => {
    const res = computeViewportGrid({
      bounds: { west: -5, south: 35, east: 10, north: 48 },
      center: { lat: 41.5, lon: 2.5 },
      zoom: 5,
      precisionOverride: 3,
    });
    assert.equal(res.precision, 3);
    assert.equal(res.capped, false);

    const seed = fromLatLon(41.5, 2.5, 3);
    assert.equal(res.codes[0], seed);

    const unique = new Set(res.codes);
    assert.equal(unique.size, res.codes.length, "BFS output must contain no duplicates");

    // Verify graph connectivity from seed within the returned set
    const reached = new Set<string>([seed]);
    const queue = [seed];
    for (let i = 0; i < queue.length; i++) {
      for (const n of allNeighbors(queue[i])) {
        if (unique.has(n) && !reached.has(n)) {
          reached.add(n);
          queue.push(n);
        }
      }
    }
    assert.equal(reached.size, unique.size, "all returned zones must be connected to seed");
  });

  it("enforces maxCells cap cleanly when viewport exceeds limit", () => {
    const cap = 40;
    const res = computeViewportGrid({
      bounds: { west: -180, south: -85, east: 180, north: 85 },
      center: { lat: 0, lon: 0 },
      zoom: 1,
      precisionOverride: 6,
      maxCells: cap,
    });
    assert.equal(res.precision, 6);
    assert.equal(res.capped, true);
    assert.equal(res.codes.length, cap);
    assert.equal(new Set(res.codes).size, cap);
  });

  it("stays stable across the north and south poles", () => {
    const north = computeViewportGrid({
      bounds: { west: -180, south: 65, east: 180, north: 90 },
      center: { lat: 90, lon: 0 },
      zoom: 3,
      precisionOverride: 2,
    });
    assert.equal(north.capped, false);
    for (const polar of ["10", "20", "30", "40"]) {
      assert.ok(north.codes.includes(polar), `north polar view missing ${polar}`);
    }

    const south = computeViewportGrid({
      bounds: { west: -180, south: -90, east: 180, north: -65 },
      center: { lat: -90, lon: 0 },
      zoom: 3,
      precisionOverride: 2,
    });
    assert.equal(south.capped, false);
    for (const polar of ["50", "60", "70", "80"]) {
      assert.ok(south.codes.includes(polar), `south polar view missing ${polar}`);
    }
  });

  it("handles antimeridian-crossing and >180-degree viewports cleanly", () => {
    // Explicit west > east antimeridian wrap
    const crossing = computeViewportGrid({
      bounds: { west: 165, south: -15, east: -165, north: 15 },
      center: { lat: 0, lon: 179.5 },
      zoom: 4,
      precisionOverride: 2,
    });
    assert.equal(crossing.capped, false);
    assert.ok(crossing.codes.includes(fromLatLon(5, 175, 2)));
    assert.ok(crossing.codes.includes(fromLatLon(5, -175, 2)));
    assert.ok(crossing.codes.includes(fromLatLon(-5, 175, 2)));
    assert.ok(crossing.codes.includes(fromLatLon(-5, -175, 2)));

    // Unwrapped east > 180 viewport (common in MapLibre Mercator)
    assert.equal(
      zoneIntersectsViewport(fromLatLon(5, -175, 2), {
        west: 170,
        south: -10,
        east: 190,
        north: 10,
      }),
      true,
    );

    // Wide > 180-degree globe view
    const wide = computeViewportGrid({
      bounds: { west: -120, south: -60, east: 120, north: 60 },
      center: { lat: 0, lon: 0 },
      zoom: 2,
      precisionOverride: 2,
    });
    assert.equal(wide.capped, false);
    assert.ok(wide.codes.length > 20);
    assert.equal(new Set(wide.codes).size, wide.codes.length);
  });

  it("computes polar zone intersection using octant longitude span rather than apex lon 0", () => {
    // Zone "10" covers [-180, -90] in the northern hemisphere. Its apex tuple reports [90, 0].
    assert.equal(
      zoneIntersectsViewport("10", { west: -175, south: 60, east: -100, north: 85 }),
      true,
    );
    assert.equal(
      zoneIntersectsViewport("10", { west: 10, south: 60, east: 80, north: 85 }),
      false,
    );
  });
});
