import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { boundary, format, toLatLon } from "hexzone";
import {
  isPolarZone,
  octantLonSpan,
  segmentsForPrecision,
  zoneToFeature,
  zoneToPolygon,
  zonesToFeatureCollection,
  zonesToLabelCollection,
} from "../src/hexzoneGeoJson.ts";

describe("segmentsForPrecision", () => {
  it("returns adaptive segment counts across precision tiers", () => {
    assert.equal(segmentsForPrecision(1), 8);
    assert.equal(segmentsForPrecision(2), 6);
    assert.equal(segmentsForPrecision(3), 4);
    assert.equal(segmentsForPrecision(4), 4);
    assert.equal(segmentsForPrecision(5), 2);
    assert.equal(segmentsForPrecision(6), 2);
    assert.equal(segmentsForPrecision(7), 2);
    assert.equal(segmentsForPrecision(8), 1);
    assert.equal(segmentsForPrecision(12), 1);
    assert.equal(segmentsForPrecision(16), 1);
  });

  it("rejects invalid precision values", () => {
    assert.throws(() => segmentsForPrecision(0), RangeError);
    assert.throws(() => segmentsForPrecision(-2), RangeError);
    assert.throws(() => segmentsForPrecision(1.5), RangeError);
  });
});

describe("isPolarZone and octantLonSpan", () => {
  it("identifies pole-touching zones accurately", () => {
    for (const code of ["1", "4", "5", "8", "10", "100", "40", "50", "80", "8000"]) {
      assert.equal(isPolarZone(code), true, `${code} should be polar`);
    }
    for (const code of ["11", "1a", "401", "5f", "802", "2b3"]) {
      assert.equal(isPolarZone(code), false, `${code} should not be polar`);
    }
  });

  it("returns closed 90-degree octant longitude intervals", () => {
    assert.deepEqual(octantLonSpan(1), [-180, -90]);
    assert.deepEqual(octantLonSpan(2), [-90, 0]);
    assert.deepEqual(octantLonSpan(3), [0, 90]);
    assert.deepEqual(octantLonSpan(4), [90, 180]);
    assert.deepEqual(octantLonSpan(5), [-180, -90]);
    assert.deepEqual(octantLonSpan(6), [-90, 0]);
    assert.deepEqual(octantLonSpan(7), [0, 90]);
    assert.deepEqual(octantLonSpan(8), [90, 180]);
  });
});

describe("zoneToPolygon", () => {
  it("swaps [lat, lon] to [lon, lat] and closes the ring", () => {
    const code = "2a5";
    const expected = boundary(code, 1);
    const poly = zoneToPolygon(code, { projection: "globe", segmentsPerEdge: 1 });
    assert.equal(poly.type, "Polygon");
    const ring = poly.coordinates[0];
    assert.equal(ring.length, expected.length + 1);
    for (let i = 0; i < expected.length; i++) {
      assert.deepEqual(ring[i], [expected[i][1], expected[i][0]]);
    }
    assert.deepEqual(ring[ring.length - 1], ring[0]);
  });

  it("uses adaptive segmentsPerEdge when omitted", () => {
    const p1 = zoneToPolygon("2", { projection: "globe" });
    assert.equal(p1.coordinates[0].length, 3 * 8 + 1);

    const p2 = zoneToPolygon("2a", { projection: "globe" });
    assert.equal(p2.coordinates[0].length, 3 * 6 + 1);

    const p4 = zoneToPolygon("2a5c", { projection: "globe" });
    assert.equal(p4.coordinates[0].length, 3 * 4 + 1);

    const p6 = zoneToPolygon("2a5c12", { projection: "globe" });
    assert.equal(p6.coordinates[0].length, 3 * 2 + 1);

    const p8 = zoneToPolygon("2a5c1234", { projection: "globe" });
    assert.equal(p8.coordinates[0].length, 3 * 1 + 1);
  });

  it("emits curved triangles natively for polar zones in globe mode", () => {
    for (const [code, poleLat] of [
      ["10", 90],
      ["40", 90],
      ["50", -90],
      ["80", -90],
    ] as const) {
      const segs = 4;
      const poly = zoneToPolygon(code, { projection: "globe", segmentsPerEdge: segs });
      const ring = poly.coordinates[0];
      assert.equal(ring.length, 3 * segs + 1);
      assert.deepEqual(ring[0], [0, poleLat]);
      assert.deepEqual(ring[ring.length - 1], ring[0]);
    }
  });

  it("expands polar apex into a closed CCW quad in mercator mode", () => {
    const cases: Array<{
      code: string;
      poleLat: number;
      lonMin: number;
      lonMax: number;
    }> = [
      { code: "10", poleLat: 90, lonMin: -180, lonMax: -90 },
      { code: "40", poleLat: 90, lonMin: 90, lonMax: 180 },
      { code: "50", poleLat: -90, lonMin: -180, lonMax: -90 },
      { code: "80", poleLat: -90, lonMin: 90, lonMax: 180 },
    ];

    for (const { code, poleLat, lonMin, lonMax } of cases) {
      const poly = zoneToPolygon(code, { projection: "mercator", segmentsPerEdge: 1 });
      const ring = poly.coordinates[0];
      // 4-vertex quad + closing coordinate = 5 positions
      assert.equal(ring.length, 5, `${code} mercator quad should have 5 coords`);
      assert.deepEqual(ring[ring.length - 1], ring[0]);

      // Two distinct vertices sit at the pole spanning [lonMin, lonMax]
      const poleVerts = ring.slice(0, 4).filter(([, lat]) => lat === poleLat);
      assert.equal(poleVerts.length, 2, `${code} should have 2 polar corners`);
      const poleLons = poleVerts.map(([lon]) => lon).sort((a, b) => a - b);
      assert.deepEqual(poleLons, [lonMin, lonMax]);

      // Verify CCW winding (positive signed area in lon-lat plane)
      let twiceArea = 0;
      for (let i = 0; i < ring.length - 1; i++) {
        twiceArea += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
      }
      assert.ok(twiceArea > 0, `${code} mercator quad should be CCW (area=${twiceArea})`);
    }
  });

  it("keeps sampled edges on expanded polar quads in mercator mode", () => {
    const segs = 4;
    const poly = zoneToPolygon("10", { projection: "mercator", segmentsPerEdge: segs });
    const ring = poly.coordinates[0];
    // Original 3*segs unclosed vertices, with 1 pole apex replaced by 2 pole corners, plus closing vertex
    assert.equal(ring.length, 3 * segs + 2);
    assert.deepEqual(ring[0], [-180, 90]);
    assert.deepEqual(ring[ring.length - 2], [-90, 90]);
    assert.deepEqual(ring[ring.length - 1], ring[0]);
  });

  it("keeps antimeridian-adjacent zones strictly inside [-180, 180]", () => {
    for (const code of ["1", "4", "5", "8", "19", "4f", "59", "8f", "4fff", "1999"]) {
      for (const projection of ["globe", "mercator"] as const) {
        const poly = zoneToPolygon(code, { projection });
        const ring = poly.coordinates[0];
        for (const [lon, lat] of ring) {
          assert.ok(lon >= -180 && lon <= 180, `${code} (${projection}) lon out of range: ${lon}`);
          assert.ok(lat >= -90 && lat <= 90, `${code} (${projection}) lat out of range: ${lat}`);
        }
        // Each zone stays inside a single 90-degree octant span (no ±180 wrap jumps).
        // In globe mode, a polar zone's apex reports dummy lon=0 while non-pole vertices span the octant.
        const lons = ring
          .filter(([, lat]) => !(projection === "globe" && isPolarZone(code) && Math.abs(lat) === 90))
          .map(([lon]) => lon);
        const span = Math.max(...lons) - Math.min(...lons);
        assert.ok(span <= 90 + 1e-9, `${code} (${projection}) span ${span} exceeds octant width`);
      }
    }
  });
});

describe("feature and label collection builders", () => {
  it("normalizes codes, attaches formatted metadata, and emits centroid points", () => {
    const feature = zoneToFeature("1A4C9-E2", { projection: "globe", role: "selected" });
    assert.equal(feature.id, "1a4c9e2");
    assert.equal(feature.properties.code, "1a4c9e2");
    assert.equal(feature.properties.formatted, format("1a4c9e2"));
    assert.equal(feature.properties.precision, 7);
    assert.equal(feature.properties.role, "selected");
    const [lat, lon] = toLatLon("1a4c9e2");
    assert.equal(feature.properties.centroidLat, lat);
    assert.equal(feature.properties.centroidLon, lon);

    const fc = zonesToFeatureCollection(["1a4", "50"], {
      projection: "mercator",
      roleForCode: (c) => (c === "50" ? "edge" : "grid"),
    });
    assert.equal(fc.features.length, 2);
    assert.equal(fc.features[1].properties.role, "edge");
    assert.equal(fc.features[1].properties.polar, true);

    const labels = zonesToLabelCollection(fc.features);
    assert.equal(labels.features.length, 2);
    assert.equal(labels.features[0].geometry.type, "Point");
    assert.deepEqual(labels.features[0].geometry.coordinates, [
      fc.features[0].properties.centroidLon,
      fc.features[0].properties.centroidLat,
    ]);
  });
});
